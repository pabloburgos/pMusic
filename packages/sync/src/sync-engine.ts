import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type {
  DevicePlatform,
  DevicePresenceState,
  DeviceSessionRecord,
  FavoriteArtistRecord,
  IPreferencesStorageBridge,
  ISyncEngine,
  PlaybackTransferSnapshot,
  ProfileLookupResult,
  RemoteCommand,
  RemoteCommandInput,
  SyncAuthState,
  SyncConfigInput,
  SyncMode,
  SyncTableName,
  Track,
  Unsubscribe,
  UserProfile,
  WrappedListenEvent,
} from '@pmusic/core';
import {
  LibraryStore,
  UUID_RE,
  createDefaultPreferencesStorage,
  mergePlaylistTracksUnique,
  normalizePlaylistNameKey,
} from './library-store.ts';

export interface SyncEngineOptions {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  deviceId?: string;
  deviceName?: string;
  platform?: DevicePlatform;
  preferencesStorage?: IPreferencesStorageBridge;
  libraryStore?: LibraryStore;
  customFetch?: typeof fetch;
}

const PRESENCE_THROTTLE_MS = 8_000;
const BROADCAST_MAX_QUEUE_TRACKS = 24;

function compactTrackForTransfer(track: Track): Track {
  return {
    id: track.id,
    title: track.title,
    artists: Array.isArray(track.artists) ? track.artists.slice(0, 6) : [],
    ...(track.album ? { album: track.album } : {}),
    durationSec: Number.isFinite(track.durationSec) ? track.durationSec : 0,
    thumbnailUrl: track.thumbnailUrl ?? '',
    ...(track.thumbnailHighUrl ? { thumbnailHighUrl: track.thumbnailHighUrl } : {}),
    ...(track.isExplicit !== undefined ? { isExplicit: track.isExplicit } : {}),
    source: track.source,
    ...(track.releaseYear !== undefined ? { releaseYear: track.releaseYear } : {}),
    ...(track.releaseDate ? { releaseDate: track.releaseDate } : {}),
  };
}

function buildCenteredTransferQueue(
  snapshot: PlaybackTransferSnapshot,
  maxTracks = BROADCAST_MAX_QUEUE_TRACKS
): { track: Track; queue: Track[]; queueIndex: number } {
  const compactTrack = compactTrackForTransfer(snapshot.track);
  const srcQueue = Array.isArray(snapshot.queue) ? snapshot.queue : [];
  if (srcQueue.length === 0) {
    return { track: compactTrack, queue: [compactTrack], queueIndex: 0 };
  }
  let idx = srcQueue.findIndex((t) => t?.id === compactTrack.id);
  if (idx < 0) {
    idx = Math.max(0, Math.min(srcQueue.length - 1, snapshot.queueIndex || 0));
  }
  const start = Math.max(0, idx - 4);
  const end = Math.min(srcQueue.length, start + maxTracks);
  const windowTracks = srcQueue.slice(start, end).map(compactTrackForTransfer);
  let safeQueueIndex = windowTracks.findIndex((t) => t.id === compactTrack.id);
  if (safeQueueIndex < 0) {
    windowTracks.unshift(compactTrack);
    if (windowTracks.length > maxTracks) windowTracks.pop();
    safeQueueIndex = 0;
  }
  return { track: compactTrack, queue: windowTracks, queueIndex: safeQueueIndex };
}
const SAVED_ACCOUNTS_KEY = 'pmusic.saved_accounts.v1';
const LAST_AUTH_STATE_KEY = 'pmusic.sync.lastAuthState.v1';
const GOOGLE_DRIVE_TOKEN_KEY = 'pmusic.gdrive.token.v1';

export interface SavedAccountSlot {
  userId: string;
  email: string;
  displayName: string;
  username?: string | null;
  avatarUrl?: string | null;
  accessToken: string;
  refreshToken: string;
  lastUsedAt: number;
}

export class LocalOnlySyncBackend {
  public readonly mode: SyncMode = 'local_only';
}

export class SupabaseSyncBackend {
  public readonly mode: SyncMode = 'supabase';
  public readonly client: SupabaseClient;

  public constructor(
    url: string,
    anonKey: string,
    storage?: IPreferencesStorageBridge,
    customFetch?: typeof fetch
  ) {
    this.client = createClient(url, anonKey, {
      ...(customFetch ? { global: { fetch: customFetch } } : {}),
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
        ...(storage ? { storage } : {}),
      },
    });
  }
}

export class SyncEngine implements ISyncEngine {
  private currentMode: SyncMode = 'local_only';
  public readonly deviceId: string;
  private deviceName: string;
  private readonly platform: DevicePlatform;
  private readonly preferencesStorage: IPreferencesStorageBridge;
  private readonly customFetch?: typeof fetch;
  public readonly libraryStore: LibraryStore;

  private supabaseUrl = '';
  private supabaseAnonKey = '';
  private supabaseBackend: SupabaseSyncBackend | null = null;
  private realtimeChannel: RealtimeChannel | null = null;
  private localBroadcast: BroadcastChannel | null = null;

  private authState: SyncAuthState = {
    userId: null,
    email: null,
    connected: false,
  };

  private selfPresence: DevicePresenceState;
  private readonly peerDevices = new Map<string, DevicePresenceState>();
  private lastPresenceTrackAtMs = 0;
  private cmdSeq = 0;
  private readonly seenCmdIds = new Set<string>();
  private readonly pendingTransferAcks = new Map<string, (acked: boolean) => void>();
  private authListenerRegistered = false;
  private syncInFlight: Promise<void> | null = null;
  private syncPendingAgain = false;
  private realtimeSyncTimer: ReturnType<typeof setTimeout> | null = null;
  private realtimeReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private realtimeIntentionalClose = false;
  private signingOut = false;
  private sessionExpiredOnRestore = false;

  private readonly remoteCommandListeners = new Set<(cmd: RemoteCommand) => void>();
  private readonly devicesListeners = new Set<(devices: DevicePresenceState[]) => void>();
  private readonly libraryListeners = new Set<(table: SyncTableName) => void>();
  private readonly authListeners = new Set<(state: SyncAuthState) => void>();

  public constructor(options: SyncEngineOptions = {}) {
    this.preferencesStorage = options.preferencesStorage ?? createDefaultPreferencesStorage();
    this.libraryStore = options.libraryStore ?? new LibraryStore(this.preferencesStorage);
    this.customFetch = options.customFetch;
    this.platform = options.platform ?? this.detectPlatform();
    this.deviceId =
      options.deviceId ??
      `pmusic_${this.platform}_${Math.random().toString(36).slice(2, 10)}`;
    this.deviceName =
      options.deviceName ??
      (this.platform === 'windows'
        ? 'pMusic Windows PC'
        : this.platform === 'android'
          ? 'pMusic Android'
          : 'pMusic Web');

    this.selfPresence = {
      device_id: this.deviceId,
      device_name: this.deviceName,
      platform: this.platform,
      is_active: true,
      is_playing: false,
      track_title: 'Sin reproducción activa',
      updated_at: Date.now(),
    };

    this.libraryStore.onTableChanged((table) => {
      this.emitLibraryChanged(table);
    });

    if (options.supabaseUrl && options.supabaseAnonKey) {
      this.supabaseUrl = this.normalizeSupabaseUrl(options.supabaseUrl);
      this.supabaseAnonKey = options.supabaseAnonKey.trim();
      if (this.isValidSupabaseConfig(this.supabaseUrl, this.supabaseAnonKey)) {
        this.currentMode = 'supabase';
        this.supabaseBackend = new SupabaseSyncBackend(
          this.supabaseUrl,
          this.supabaseAnonKey,
          this.preferencesStorage,
          this.customFetch
        );
      }
    }
  }

  public get mode(): SyncMode {
    return this.currentMode;
  }

  public getSupabaseClient(): SupabaseClient | null {
    return this.supabaseBackend?.client ?? null;
  }

  private detectPlatform(): DevicePlatform {
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent.toLowerCase();
      if (ua.includes('android')) return 'android';
      if (ua.includes('electron') || ua.includes('windows')) return 'windows';
    }
    return 'web';
  }

  private normalizeSupabaseUrl(rawUrl?: string): string {
    if (!rawUrl) return '';
    const trimmed = rawUrl.trim();
    if (!trimmed) return '';
    if (/^[a-z0-9]{12,32}$/i.test(trimmed)) {
      return `https://${trimmed.toLowerCase()}.supabase.co`;
    }
    if (!/^https?:\/\//i.test(trimmed) && trimmed.endsWith('.supabase.co')) {
      return `https://${trimmed}`;
    }
    return trimmed;
  }

  private isValidSupabaseConfig(url?: string, key?: string): boolean {
    const normalizedUrl = this.normalizeSupabaseUrl(url);
    if (!normalizedUrl || !key) return false;
    try {
      const parsed = new URL(normalizedUrl);
      return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && key.trim().length >= 12;
    } catch {
      return false;
    }
  }

  public async configure(config: SyncConfigInput): Promise<void> {
    if (config.deviceName && config.deviceName.trim().length > 0) {
      this.deviceName = config.deviceName.trim();
      this.selfPresence = {
        ...this.selfPresence,
        device_name: this.deviceName,
        updated_at: Date.now(),
      };
      await this.preferencesStorage.setItem('pmusic.sync.deviceName', this.deviceName);
    }

    const url = this.normalizeSupabaseUrl(config.supabaseUrl);
    const key = config.supabaseAnonKey?.trim() ?? '';

    if (this.isValidSupabaseConfig(url, key)) {
      this.supabaseUrl = url;
      this.supabaseAnonKey = key;
      await this.preferencesStorage.setItem('pmusic.sync.supabaseUrl', url);
      await this.preferencesStorage.setItem('pmusic.sync.supabaseAnonKey', key);
      this.supabaseBackend = new SupabaseSyncBackend(
        url,
        key,
        this.preferencesStorage,
        this.customFetch
      );
      this.currentMode = 'supabase';
    } else if (config.supabaseUrl !== undefined && url === '') {
      await this.disconnectRealtime();
      this.supabaseUrl = '';
      this.supabaseAnonKey = '';
      this.supabaseBackend = null;
      this.currentMode = 'local_only';
      await this.preferencesStorage.removeItem('pmusic.sync.supabaseUrl');
      await this.preferencesStorage.removeItem('pmusic.sync.supabaseAnonKey');
      this.updateAuthState({ userId: null, email: null, connected: false });
    }
    this.emitDevicesChanged();
  }

  private formatAuthError(rawMessage?: string, fallback = 'Error de autenticación'): string {
    const msg = (rawMessage ?? '').trim();
    const low = msg.toLowerCase();
    if (
      low.includes('failed to fetch') ||
      low.includes('unable to fetch') ||
      low.includes('load failed') ||
      low.includes('networkerror') ||
      low.includes('err_name_not_resolved') ||
      low.includes('network request failed')
    ) {
      return 'Sin conexión con el servidor en este momento. Comprueba tu red e inténtalo de nuevo.';
    }
    if (low.includes('email signups are disabled') || low.includes('email_provider_disabled') || low.includes('email logins are disabled')) {
      return 'El inicio/registro con email está desactivado en tu panel de Supabase. Activa Authentication → Providers → Email.';
    }
    if (low.includes('invalid login credentials')) {
      return 'Correo o contraseña incorrectos.';
    }
    if (low.includes('user already registered')) {
      return 'Este correo ya tiene cuenta pMusic. Pulsa "Iniciar sesión".';
    }
    if (low.includes('email not confirmed')) {
      return 'Confirma tu correo electrónico (o desactiva "Confirm email" en Supabase Auth).';
    }
    if (low.includes('password should be at least')) {
      return 'La contraseña debe tener al menos 6 caracteres.';
    }
    return msg || fallback;
  }

  private extractAuthMeta(user: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, unknown>;
  }): SyncAuthState {
    const meta = user.user_metadata ?? {};
    const displayName =
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      (typeof meta.name === 'string' && meta.name.trim()) ||
      null;
    const avatarUrl =
      (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
      (typeof meta.picture === 'string' && meta.picture.trim()) ||
      null;
    return {
      userId: user.id,
      email: user.email ?? null,
      connected: true,
      displayName,
      avatarUrl,
    };
  }

  private isNavigatorOffline(): boolean {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  private async readCachedOfflineAuth(): Promise<SyncAuthState | null> {
    try {
      const raw = await this.preferencesStorage.getItem(LAST_AUTH_STATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SyncAuthState>;
        if (parsed && parsed.userId && parsed.connected !== false) {
          return {
            userId: String(parsed.userId),
            email: parsed.email ?? null,
            connected: true,
            displayName: parsed.displayName ?? null,
            avatarUrl: parsed.avatarUrl ?? null,
          };
        }
      }
    } catch {
      // ignore corrupted cache
    }
    try {
      const slots = await this.listSavedAccounts();
      const latest = slots[0];
      if (latest?.userId) {
        return {
          userId: latest.userId,
          email: latest.email ?? null,
          connected: true,
          displayName: latest.displayName ?? null,
          avatarUrl: latest.avatarUrl ?? null,
        };
      }
    } catch {
      // ignore
    }
    return null;
  }

  public async getGoogleProviderToken(): Promise<{ accessToken: string; savedAtMs: number } | null> {
    try {
      if (this.supabaseBackend) {
        const { data } = await this.supabaseBackend.client.auth.getSession().catch(() => ({ data: null }));
        const liveTok = (data?.session as { provider_token?: string | null } | null)?.provider_token;
        if (typeof liveTok === 'string' && liveTok.trim().length > 10) {
          const clean = liveTok.trim();
          await this.setGoogleProviderToken(clean);
          return { accessToken: clean, savedAtMs: Date.now() };
        }
      }
    } catch {
      // fall back to persisted token
    }
    try {
      const lsRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(GOOGLE_DRIVE_TOKEN_KEY) : null;
      const raw = lsRaw ?? (await this.preferencesStorage.getItem(GOOGLE_DRIVE_TOKEN_KEY));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { accessToken?: string; savedAtMs?: number };
      if (typeof parsed?.accessToken === 'string' && parsed.accessToken.trim().length > 10) {
        return {
          accessToken: parsed.accessToken.trim(),
          savedAtMs: typeof parsed.savedAtMs === 'number' ? parsed.savedAtMs : 0,
        };
      }
    } catch {
      // ignore
    }
    return null;
  }

  public async setGoogleProviderToken(token: string): Promise<void> {
    const clean = token.trim();
    if (clean.length < 10) return;
    const serialized = JSON.stringify({ accessToken: clean, savedAtMs: Date.now() });
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(GOOGLE_DRIVE_TOKEN_KEY, serialized);
      }
      await this.preferencesStorage.setItem(GOOGLE_DRIVE_TOKEN_KEY, serialized);
    } catch {
      // ignore storage errors
    }
  }

  public async clearGoogleProviderToken(): Promise<void> {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(GOOGLE_DRIVE_TOKEN_KEY);
      }
      await this.preferencesStorage.removeItem(GOOGLE_DRIVE_TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
  }

  public consumeSessionExpiredFlag(): boolean {
    const expired = this.sessionExpiredOnRestore;
    this.sessionExpiredOnRestore = false;
    return expired;
  }

  private isPermanentAuthError(err: unknown): boolean {
    if (!err || typeof err !== 'object') {
      const low = String(err ?? '').toLowerCase();
      return (
        low.includes('invalid refresh token') ||
        low.includes('refresh token not found') ||
        low.includes('invalid_grant') ||
        low.includes('session_not_found') ||
        low.includes('jwt expired') ||
        low.includes('user_not_found')
      );
    }
    const obj = err as { status?: number; code?: string; message?: string; name?: string };
    const low = `${obj.code ?? ''} ${obj.message ?? ''}`.toLowerCase();
    if (
      low.includes('failed to fetch') ||
      low.includes('unable to fetch') ||
      low.includes('load failed') ||
      low.includes('networkerror') ||
      low.includes('network request failed')
    ) {
      return false;
    }
    if (
      low.includes('invalid refresh token') ||
      low.includes('refresh token not found') ||
      low.includes('invalid_grant') ||
      low.includes('session_not_found') ||
      low.includes('jwt expired') ||
      low.includes('user_not_found')
    ) {
      return true;
    }
    return obj.status === 400 || obj.status === 401;
  }

  public async restoreSession(options?: { deferSync?: boolean }): Promise<SyncAuthState> {
    this.sessionExpiredOnRestore = false;
    try {
      const savedName = await this.preferencesStorage.getItem('pmusic.sync.deviceName');
      if (savedName && savedName.trim().length > 0) {
        this.deviceName = savedName.trim();
        this.selfPresence = {
          ...this.selfPresence,
          device_name: this.deviceName,
          updated_at: Date.now(),
        };
      }
    } catch {
      // ignore storage read errors
    }

    if (!this.supabaseBackend) {
      const cached = await this.readCachedOfflineAuth();
      if (cached?.userId) {
        await this.ensureLocalLibraryOwner(cached.userId);
        this.updateAuthState(cached);
      }
      return this.getAuthState();
    }

    try {
      const { data } = await this.supabaseBackend.client.auth.getSession();
      let session = data?.session as
        | (NonNullable<typeof data.session> & { provider_token?: string | null; expires_at?: number })
        | null
        | undefined;

      if (session?.user && !this.isNavigatorOffline()) {
        const expiresAtMs = typeof session.expires_at === 'number' ? session.expires_at * 1000 : null;
        if (!session.access_token || (expiresAtMs !== null && expiresAtMs <= Date.now() + 30_000)) {
          const { data: refreshed, error: refreshErr } =
            await this.supabaseBackend.client.auth.refreshSession();
          const refreshedSess = refreshed?.session as
            | (NonNullable<typeof refreshed.session> & { provider_token?: string | null })
            | null
            | undefined;
          if (refreshedSess?.user && refreshedSess.access_token) {
            session = refreshedSess;
          } else if (this.isPermanentAuthError(refreshErr) || (!refreshErr && !refreshedSess?.access_token)) {
            await this.preferencesStorage.removeItem(LAST_AUTH_STATE_KEY).catch(() => {});
            await this.supabaseBackend.client.auth.signOut({ scope: 'local' }).catch(() => {});
            this.sessionExpiredOnRestore = true;
            this.updateAuthState({
              userId: null,
              email: null,
              connected: false,
              displayName: null,
              avatarUrl: null,
            });
            return this.getAuthState();
          }
        }
      }

      if (!session?.user && !this.isNavigatorOffline()) {
        const cached = await this.readCachedOfflineAuth();
        if (cached?.userId) {
          const slots = await this.listSavedAccounts();
          const matchingSlot = slots.find(
            (s) => s.userId === cached.userId && s.accessToken && s.refreshToken
          );
          if (matchingSlot) {
            try {
              const { data: setRes, error: setErr } =
                await this.supabaseBackend.client.auth.setSession({
                  access_token: matchingSlot.accessToken,
                  refresh_token: matchingSlot.refreshToken,
                });
              if (!setErr && setRes?.session?.user) {
                session = setRes.session as typeof session;
              }
            } catch {
              // ignore and fall through to expired-session cleanup below
            }
          }
          if (!session?.user) {
            await this.preferencesStorage.removeItem(LAST_AUTH_STATE_KEY).catch(() => {});
            this.sessionExpiredOnRestore = true;
            this.updateAuthState({
              userId: null,
              email: null,
              connected: false,
              displayName: null,
              avatarUrl: null,
            });
            return this.getAuthState();
          }
        }
      }

      if (session?.user) {
        if (typeof session.provider_token === 'string' && session.provider_token.trim()) {
          void this.setGoogleProviderToken(session.provider_token);
        }
        await this.ensureLocalLibraryOwner(session.user.id);
        this.updateAuthState(this.extractAuthMeta(session.user));
        void this.rememberCurrentAccountSession();
        if (!options?.deferSync && !this.isNavigatorOffline()) {
          await this.connectRealtime();
          await this.syncNow();
        }
      } else {
        const cached = await this.readCachedOfflineAuth();
        if (
          cached?.userId &&
          this.isNavigatorOffline() &&
          (this.isNavigatorOffline() || this.libraryStore.getOwnerUserId() === cached.userId)
        ) {
          await this.ensureLocalLibraryOwner(cached.userId);
          this.updateAuthState(cached);
        }
      }
      if (!this.authListenerRegistered) {
        this.authListenerRegistered = true;
        this.supabaseBackend.client.auth.onAuthStateChange((event, nextSession) => {
          if (this.signingOut) return;
          const extSession = nextSession as
            | (NonNullable<typeof nextSession> & { provider_token?: string | null })
            | null
            | undefined;
          if (extSession?.user) {
            if (typeof extSession.provider_token === 'string' && extSession.provider_token.trim()) {
              void this.setGoogleProviderToken(extSession.provider_token);
            }
            const changed = this.authState.userId !== extSession.user.id || !this.authState.connected;
            this.updateAuthState(this.extractAuthMeta(extSession.user));
            if (changed) {
              void (async () => {
                await this.ensureLocalLibraryOwner(extSession.user.id);
                if (!this.isNavigatorOffline()) {
                  await this.connectRealtime();
                  await this.syncNow();
                }
              })();
            }
          } else if (
            this.authState.connected &&
            event === 'SIGNED_OUT' &&
            !this.isNavigatorOffline()
          ) {
            void this.preferencesStorage.removeItem(LAST_AUTH_STATE_KEY).catch(() => {});
            this.updateAuthState({
              userId: null,
              email: null,
              connected: false,
              displayName: null,
              avatarUrl: null,
            });
            void this.libraryStore.clearAllUserData();
            void this.disconnectRealtime();
          }
        });
      }
    } catch {
      const cached = await this.readCachedOfflineAuth();
      if (cached?.userId) {
        await this.ensureLocalLibraryOwner(cached.userId).catch(() => {});
        this.updateAuthState(cached);
      }
    }
    return this.getAuthState();
  }

  public async signUp(
    email: string,
    password: string
  ): Promise<{ userId: string; needsEmailConfirmation: boolean }> {
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Introduce un correo electrónico válido.');
    }
    if (!password || password.length < 6) {
      throw new Error('La contraseña debe tener al menos 6 caracteres.');
    }
    if (!this.supabaseBackend) {
      const localUserId = `user_local_${cleanEmail.replace(/[^a-z0-9]/gi, '_').toLowerCase()}`;
      this.updateAuthState({ userId: localUserId, email: cleanEmail, connected: true });
      await this.connectRealtime();
      return { userId: localUserId, needsEmailConfirmation: false };
    }

    const { data, error } = await this.supabaseBackend.client.auth.signUp({
      email: cleanEmail,
      password,
    });
    if (error || !data.user) {
      throw new Error(this.formatAuthError(error?.message, 'No se pudo registrar la cuenta en Supabase'));
    }

    const needsEmailConfirmation = !data.session;
    if (data.session) {
      await this.ensureLocalLibraryOwner(data.user.id);
    }
    this.updateAuthState({
      userId: data.user.id,
      email: data.user.email ?? cleanEmail,
      connected: Boolean(data.session),
    });

    if (data.session) {
      await this.connectRealtime();
      void this.syncNow();
    }
    return { userId: data.user.id, needsEmailConfirmation };
  }

  public async signIn(email: string, password: string): Promise<{ userId: string }> {
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Introduce un correo electrónico válido.');
    }
    if (!password || password.length < 4) {
      throw new Error('Introduce tu contraseña.');
    }
    if (!this.supabaseBackend) {
      const localUserId = `user_local_${cleanEmail.replace(/[^a-z0-9]/gi, '_').toLowerCase()}`;
      await this.ensureLocalLibraryOwner(localUserId);
      this.updateAuthState({ userId: localUserId, email: cleanEmail, connected: true });
      await this.connectRealtime();
      return { userId: localUserId };
    }

    const { data, error } = await this.supabaseBackend.client.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error || !data.user) {
      throw new Error(this.formatAuthError(error?.message, 'Credenciales incorrectas en Supabase'));
    }

    await this.ensureLocalLibraryOwner(data.user.id);
    this.updateAuthState({
      userId: data.user.id,
      email: data.user.email ?? cleanEmail,
      connected: true,
    });
    await this.connectRealtime();
    await this.syncNow();
    return { userId: data.user.id };
  }

  public async signInWithGoogle(
    redirectTo: string,
    options?: { includeDriveScope?: boolean; scopes?: string; promptConsent?: boolean }
  ): Promise<{ url: string }> {
    if (!this.supabaseBackend) {
      throw new Error('Supabase no está configurado en esta instancia.');
    }
    const scopes =
      options?.scopes ??
      (options?.includeDriveScope ? 'https://www.googleapis.com/auth/drive.readonly' : undefined);
    const { data, error } = await this.supabaseBackend.client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        ...(scopes ? { scopes } : {}),
        queryParams: options?.includeDriveScope
          ? {
              access_type: 'offline',
              prompt: 'consent',
            }
          : {
              access_type: 'offline',
              prompt: options?.promptConsent ? 'consent select_account' : 'select_account',
            },
      },
    });
    if (error || !data?.url) {
      throw new Error(
        this.formatAuthError(
          error?.message,
          'No se pudo iniciar el acceso con Google. Activa Google en Supabase → Authentication → Providers.'
        )
      );
    }
    return { url: data.url };
  }

  public async completeOAuthCallback(callbackUrl: string): Promise<SyncAuthState> {
    if (!this.supabaseBackend) {
      return this.getAuthState();
    }
    try {
      const parsed = new URL(callbackUrl);
      const code = parsed.searchParams.get('code');
      const errorDesc =
        parsed.searchParams.get('error_description') ||
        parsed.searchParams.get('error');
      if (errorDesc) {
        throw new Error(decodeURIComponent(errorDesc));
      }

      if (code) {
        const { data, error } =
          await this.supabaseBackend.client.auth.exchangeCodeForSession(code);
        if (error) {
          throw new Error(this.formatAuthError(error.message, 'Error completando acceso con Google'));
        }
        const extSess = data.session as
          | (NonNullable<typeof data.session> & { provider_token?: string | null })
          | null
          | undefined;
        if (typeof extSess?.provider_token === 'string' && extSess.provider_token.trim()) {
          await this.setGoogleProviderToken(extSess.provider_token);
        }
        if (data.session?.user) {
          this.updateAuthState(this.extractAuthMeta(data.session.user));
          const uid = data.session.user.id;
          await this.ensureLocalLibraryOwner(uid);
          await Promise.allSettled([this.connectRealtime(), this.syncNow()]);
          return this.getAuthState();
        }
      }

      const hashRaw = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
      const hashParams = new URLSearchParams(hashRaw);
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');
      const providerToken = hashParams.get('provider_token');
      if (providerToken && providerToken.trim().length > 10) {
        await this.setGoogleProviderToken(providerToken);
      }
      if (accessToken && refreshToken) {
        const { data, error } = await this.supabaseBackend.client.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error) {
          throw new Error(this.formatAuthError(error.message, 'Error guardando sesión de Google'));
        }
        const extSess = data.session as
          | (NonNullable<typeof data.session> & { provider_token?: string | null })
          | null
          | undefined;
        if (typeof extSess?.provider_token === 'string' && extSess.provider_token.trim()) {
          await this.setGoogleProviderToken(extSess.provider_token);
        }
        if (data.session?.user) {
          this.updateAuthState(this.extractAuthMeta(data.session.user));
          const uid = data.session.user.id;
          await this.ensureLocalLibraryOwner(uid);
          await Promise.allSettled([this.connectRealtime(), this.syncNow()]);
          return this.getAuthState();
        }
      }
    } catch (err) {
      throw err instanceof Error ? err : new Error('No se pudo completar el inicio con Google');
    }
    return this.getAuthState();
  }

  public async getProfileStatus(): Promise<ProfileLookupResult> {
    if (!this.authState.userId) return { status: 'not_found' };
    let cachedProfile: UserProfile | null = null;
    try {
      const cached = await this.preferencesStorage.getItem(
        `pmusic.profile.${this.authState.userId}`
      );
      cachedProfile = cached ? (JSON.parse(cached) as UserProfile) : null;
    } catch {
      cachedProfile = null;
    }

    if (!this.supabaseBackend || !this.authState.connected) {
      return cachedProfile
        ? { status: 'found', profile: cachedProfile }
        : {
            status: 'error',
            error: 'No hay conexión activa con el servidor.',
            cachedProfile: null,
          };
    }

    try {
      const { data, error } = await this.supabaseBackend.client
        .from('profiles')
        .select('user_id,username,display_name,avatar_url,created_at,updated_at')
        .eq('user_id', this.authState.userId)
        .maybeSingle();
      if (error) {
        if (error.code === '42P01' || error.message?.toLowerCase().includes('does not exist')) {
          return cachedProfile
            ? { status: 'found', profile: cachedProfile }
            : { status: 'not_found' };
        }
        return {
          status: 'error',
          error: this.formatAuthError(error.message, 'No se pudo comprobar tu perfil en el servidor.'),
          cachedProfile,
        };
      }
      if (!data) {
        return { status: 'not_found' };
      }
      const profile: UserProfile = {
        userId: String(data.user_id),
        username: String(data.username),
        displayName: String(data.display_name),
        avatarUrl: (data.avatar_url as string | null) ?? this.authState.avatarUrl ?? null,
        createdAt: data.created_at ? String(data.created_at) : undefined,
        updatedAt: data.updated_at ? String(data.updated_at) : undefined,
      };
      await this.preferencesStorage.setItem(
        `pmusic.profile.${this.authState.userId}`,
        JSON.stringify(profile)
      );
      return { status: 'found', profile };
    } catch (err) {
      return {
        status: 'error',
        error: this.formatAuthError(
          err instanceof Error ? err.message : undefined,
          'Sin conexión con el servidor en este momento.'
        ),
        cachedProfile,
      };
    }
  }

  public async getProfile(): Promise<UserProfile | null> {
    const res = await this.getProfileStatus();
    if (res.status === 'found') return res.profile;
    if (res.status === 'error') return res.cachedProfile;
    return null;
  }

  public async isUsernameAvailable(username: string): Promise<boolean> {
    const clean = username.trim().toLowerCase().replace(/^@+/, '');
    if (!/^[a-z0-9._]{3,24}$/.test(clean)) return false;
    if (!this.supabaseBackend || !this.authState.connected) return true;
    try {
      const { data, error } = await this.supabaseBackend.client
        .from('profiles')
        .select('user_id')
        .eq('username', clean)
        .maybeSingle();
      if (error) return true;
      if (!data) return true;
      return data.user_id === this.authState.userId;
    } catch {
      return true;
    }
  }

  public async upsertProfile(input: {
    username: string;
    displayName: string;
    avatarUrl?: string | null;
  }): Promise<UserProfile> {
    const userId = this.authState.userId;
    if (!userId) {
      throw new Error('Inicia sesión para guardar tu perfil.');
    }
    const cleanUsername = input.username.trim().toLowerCase().replace(/^@+/, '');
    if (!/^[a-z0-9._]{3,24}$/.test(cleanUsername)) {
      throw new Error('El @usuario debe tener entre 3 y 24 caracteres (letras, números, . o _).');
    }
    const cleanDisplayName = input.displayName.trim().slice(0, 60);
    if (!cleanDisplayName) {
      throw new Error('Introduce un nombre visible.');
    }
    const avatarUrl =
      input.avatarUrl !== undefined ? input.avatarUrl : (this.authState.avatarUrl ?? null);

    const profile: UserProfile = {
      userId,
      username: cleanUsername,
      displayName: cleanDisplayName,
      avatarUrl,
      updatedAt: new Date().toISOString(),
    };

    if (this.supabaseBackend && this.authState.connected) {
      let upsertError: { code?: string; message?: string } | null = null;
      try {
        const { error } = await this.supabaseBackend.client.from('profiles').upsert(
          {
            user_id: userId,
            username: cleanUsername,
            display_name: cleanDisplayName,
            avatar_url: avatarUrl,
          },
          { onConflict: 'user_id' }
        );
        upsertError = error;
      } catch (err) {
        throw new Error(
          this.formatAuthError(
            err instanceof Error ? err.message : undefined,
            'Sin conexión con el servidor al guardar tu perfil.'
          )
        );
      }
      if (upsertError) {
        const rawErrMsg = upsertError.message ?? '';
        if (upsertError.code === '23505' || rawErrMsg.toLowerCase().includes('unique')) {
          throw new Error(`@${cleanUsername} ya está en uso. Prueba otro.`);
        }
        // If profiles table wasn't created yet on Supabase, still persist locally so user isn't blocked
        if (!rawErrMsg.toLowerCase().includes('does not exist') && upsertError.code !== '42P01') {
          throw new Error(
            this.formatAuthError(rawErrMsg, 'No se pudo guardar el perfil en Supabase.')
          );
        }
      }
      // Keep auth metadata in sync so display name/avatar survive reloads even offline
      await this.supabaseBackend.client.auth
        .updateUser({
          data: {
            full_name: cleanDisplayName,
            ...(avatarUrl && avatarUrl.length < 4096 ? { avatar_url: avatarUrl } : {}),
          },
        })
        .catch(() => {});
    }

    await this.preferencesStorage.setItem(
      `pmusic.profile.${userId}`,
      JSON.stringify(profile)
    );
    this.updateAuthState({
      ...this.authState,
      displayName: cleanDisplayName,
      avatarUrl,
    });
    return profile;
  }

  public async recordListenEvent(event: WrappedListenEvent): Promise<void> {
    if (!this.supabaseBackend || !this.authState.connected || !this.authState.userId) {
      return;
    }
    try {
      await this.supabaseBackend.client.from('play_history').insert({
        user_id: this.authState.userId,
        track_id: event.trackId,
        track_data: {
          id: event.trackId,
          title: event.title,
          artist: event.artist,
          artistId: event.artistId,
          album: event.album ? { name: event.album } : undefined,
          thumbnailUrl: event.thumbnailUrl,
          duration: event.durationSec,
          genre: event.genre,
        },
        played_sec: Math.max(0, Math.round(event.playedSec * 100) / 100),
        completion_ratio: Math.min(1.5, Math.max(0, Number(event.completionRatio.toFixed(3)))),
        signal_type: event.isRepeatLoop
          ? 'repeat_loop'
          : event.completionRatio >= 0.85
            ? 'complete_listen'
            : 'play',
        device_id: this.deviceId,
        genre: event.genre || 'Sin género',
        artist_name: event.artist,
        hour_of_day: Math.min(23, Math.max(0, Math.floor(event.hourOfDay))),
        day_of_week: Math.min(6, Math.max(0, Math.floor(event.dayOfWeek))),
        source_context: event.sourceContext || 'library',
        is_repeat_loop: Boolean(event.isRepeatLoop),
        played_at: event.playedAt,
      });
    } catch {
      // Non-fatal; local wrapped store keeps the full log even offline
    }
  }

  public async fetchYearListenEvents(year: number): Promise<WrappedListenEvent[]> {
    if (!this.supabaseBackend || !this.authState.connected || !this.authState.userId) {
      return [];
    }
    try {
      const startIso = `${year}-01-01T00:00:00.000Z`;
      const endIso = `${year + 1}-01-01T00:00:00.000Z`;
      const { data, error } = await this.supabaseBackend.client
        .from('play_history')
        .select(
          'id,track_id,track_data,played_sec,completion_ratio,signal_type,genre,artist_name,hour_of_day,day_of_week,source_context,is_repeat_loop,played_at'
        )
        .eq('user_id', this.authState.userId)
        .gte('played_at', startIso)
        .lt('played_at', endIso)
        .order('played_at', { ascending: false })
        .limit(5000);
      if (error || !Array.isArray(data)) return [];

      return data
        .filter((row) => Number(row.played_sec ?? 0) >= 20)
        .map((row) => {
          const td = (row.track_data ?? {}) as Record<string, any>;
          const playedDate = new Date(String(row.played_at ?? new Date().toISOString()));
          return {
            id: String(row.id),
            trackId: String(row.track_id),
            title: String(td.title ?? 'Desconocido'),
            artist: String(row.artist_name ?? td.artist ?? 'Artista'),
            artistId: typeof td.artistId === 'string' ? td.artistId : undefined,
            album: typeof td.album?.name === 'string' ? td.album.name : undefined,
            thumbnailUrl: typeof td.thumbnailUrl === 'string' ? td.thumbnailUrl : undefined,
            genre: String(row.genre ?? td.genre ?? 'Pop / Urbano'),
            durationSec: Number(td.duration ?? 180),
            playedSec: Number(row.played_sec ?? 0),
            completionRatio: Number(row.completion_ratio ?? 0),
            hourOfDay:
              typeof row.hour_of_day === 'number'
                ? row.hour_of_day
                : playedDate.getHours(),
            dayOfWeek:
              typeof row.day_of_week === 'number'
                ? row.day_of_week
                : playedDate.getDay(),
            deviceType: 'web',
            sourceContext: String(row.source_context ?? 'library'),
            isRepeatLoop: Boolean(row.is_repeat_loop || row.signal_type === 'repeat_loop'),
            playedAt: String(row.played_at ?? playedDate.toISOString()),
          };
        });
    } catch {
      return [];
    }
  }

  public async signOut(): Promise<void> {
    this.signingOut = true;
    const prevUserId = this.authState.userId;
    try {
      await this.disconnectRealtime();
      if (this.supabaseBackend) {
        try {
          await this.supabaseBackend.client.auth.signOut({ scope: 'local' });
        } catch {
          // ignore network error on signout
        }
      }

      // Derive Supabase auth storage key (sb-<project-ref>-auth-token) and purge all stale auth keys
      const authKeysToPurge = new Set<string>([
        'pmusic_user_prefs_v1',
        'pmusic.profile.guest',
        LAST_AUTH_STATE_KEY,
        GOOGLE_DRIVE_TOKEN_KEY,
      ]);
      if (prevUserId) {
        authKeysToPurge.add(`pmusic.profile.${prevUserId}`);
        await this.removeSavedAccount(prevUserId).catch(() => {});
      }
      if (this.supabaseUrl) {
        try {
          const ref = new URL(this.supabaseUrl).hostname.split('.')[0];
          if (ref) {
            authKeysToPurge.add(`sb-${ref}-auth-token`);
            authKeysToPurge.add(`sb-${ref}-auth-token-code-verifier`);
          }
        } catch {
          // ignore malformed URL
        }
      }
      if (typeof localStorage !== 'undefined') {
        const dynamicKeys: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (
            k &&
            (k.startsWith('sb-') ||
              k.startsWith('supabase.') ||
              k.startsWith('pmusic.profile.') ||
              k.startsWith('pmusic.auth.'))
          ) {
            dynamicKeys.push(k);
          }
        }
        for (const k of dynamicKeys) authKeysToPurge.add(k);
      }
      if (typeof sessionStorage !== 'undefined') {
        try {
          const sKeys: string[] = [];
          for (let i = 0; i < sessionStorage.length; i++) {
            const k = sessionStorage.key(i);
            if (k && (k.startsWith('sb-') || k.startsWith('supabase.'))) sKeys.push(k);
          }
          for (const k of sKeys) sessionStorage.removeItem(k);
        } catch {
          // ignore sessionStorage errors
        }
      }

      await Promise.all(
        Array.from(authKeysToPurge).map((k) => this.preferencesStorage.removeItem(k).catch(() => {}))
      );

      // Clear any leftover OAuth ?code= or #access_token= from browser URL so reloads don't re-exchange
      if (typeof window !== 'undefined' && window.history?.replaceState && window.location) {
        try {
          const u = new URL(window.location.href);
          if (u.searchParams.has('code') || u.hash.includes('access_token=')) {
            u.searchParams.delete('code');
            u.searchParams.delete('state');
            u.hash = '';
            window.history.replaceState({}, '', `${u.pathname}${u.search}`);
          }
        } catch {
          // ignore history errors
        }
      }

      await this.libraryStore.clearAllUserData();
      this.updateAuthState({
        userId: null,
        email: null,
        connected: false,
        displayName: null,
        avatarUrl: null,
      });
    } finally {
      setTimeout(() => {
        this.signingOut = false;
      }, 200);
    }
  }

  /**
   * Ensures local cached library data belongs exclusively to `userId` so signing in
   * with a different Google/Supabase account never inherits or uploads another account's playlists.
   */
  public async ensureLocalLibraryOwner(userId: string): Promise<void> {
    if (!userId) return;
    const prevOwner = this.libraryStore.getOwnerUserId();
    if (prevOwner === userId) return;

    if (prevOwner && prevOwner !== userId) {
      await this.libraryStore.clearAllUserData();
      await this.libraryStore.setOwnerUserId(userId);
      return;
    }

    // Legacy unowned local storage (e.g. before ownerUserId tracking or guest session):
    // if the target account already exists in Supabase, wipe unowned local data so we don't leak it.
    const hasLocal =
      this.libraryStore.getPlaylists().length > 0 ||
      this.libraryStore.getLikedTracks().length > 0;
    if (hasLocal && this.supabaseBackend) {
      try {
        const client = this.supabaseBackend.client;
        const [plRes, likeRes, profRes] = await Promise.all([
          client.from('playlists').select('id').eq('user_id', userId).limit(1),
          client.from('liked_tracks').select('track_id').eq('user_id', userId).limit(1),
          client.from('profiles').select('user_id').eq('user_id', userId).limit(1),
        ]);
        const accountHasRemoteData =
          (Array.isArray(plRes.data) && plRes.data.length > 0) ||
          (Array.isArray(likeRes.data) && likeRes.data.length > 0) ||
          (Array.isArray(profRes.data) && profRes.data.length > 0);
        if (accountHasRemoteData) {
          await this.libraryStore.clearAllUserData();
        }
      } catch {
        // If offline/RLS blocks check, preserve local data safely and stamp owner
      }
    }
    await this.libraryStore.setOwnerUserId(userId);
  }

  public getAuthState(): SyncAuthState {
    return { ...this.authState };
  }

  public async connectRealtime(): Promise<void> {
    this.setupLocalBroadcastChannel();

    if (this.supabaseBackend && this.authState.userId) {
      await this.disconnectSupabaseChannelOnly();
      this.realtimeIntentionalClose = false;
      const channelName = `pmusic:user:${this.authState.userId}`;
      const channel = this.supabaseBackend.client.channel(channelName, {
        config: {
          presence: { key: this.deviceId },
          broadcast: { self: false, ack: true },
        },
      });

      channel.on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<DevicePresenceState>();
        this.peerDevices.clear();
        for (const [key, presences] of Object.entries(state)) {
          if (key === this.deviceId) continue;
          const latest = presences[0];
          if (latest && latest.device_id) {
            this.peerDevices.set(latest.device_id, latest);
          }
        }
        this.emitDevicesChanged();
      });

      channel.on('broadcast', { event: 'remote_cmd' }, (payload) => {
        const cmd = payload['payload'] as RemoteCommand | undefined;
        if (cmd) {
          this.handleIncomingCommand(cmd);
        }
      });

      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          filter: `user_id=eq.${this.authState.userId}`,
        },
        (change) => {
          const table = change.table as SyncTableName;
          this.emitLibraryChanged(table);
          if (table === 'playlists' || table === 'playlist_tracks' || table === 'liked_tracks') {
            if (this.realtimeSyncTimer) clearTimeout(this.realtimeSyncTimer);
            this.realtimeSyncTimer = setTimeout(() => {
              this.realtimeSyncTimer = null;
              void this.syncNow();
            }, 450);
          }
        }
      );

      channel.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          if (this.realtimeReconnectTimer) {
            clearTimeout(this.realtimeReconnectTimer);
            this.realtimeReconnectTimer = null;
          }
          this.lastPresenceTrackAtMs = Date.now();
          await channel.track(this.buildStrictPresencePayload());
        } else if (
          !this.realtimeIntentionalClose &&
          (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED')
        ) {
          if (this.realtimeReconnectTimer) clearTimeout(this.realtimeReconnectTimer);
          this.realtimeReconnectTimer = setTimeout(() => {
            this.realtimeReconnectTimer = null;
            if (!this.realtimeIntentionalClose && this.supabaseBackend && this.authState.connected && this.authState.userId) {
              void this.connectRealtime();
            }
          }, 2500);
        }
      });

      this.realtimeChannel = channel;
    }

    this.emitDevicesChanged();
  }

  private setupLocalBroadcastChannel(): void {
    if (this.localBroadcast || typeof BroadcastChannel === 'undefined') return;
    try {
      const bc = new BroadcastChannel('pmusic_local_connect');
      bc.onmessage = (ev: MessageEvent) => {
        const data = ev.data as
          | { kind: 'presence'; presence: DevicePresenceState }
          | { kind: 'presence_request'; originId: string }
          | { kind: 'remote_cmd'; cmd: RemoteCommand }
          | undefined;
        if (!data) return;

        if (data.kind === 'presence' && data.presence.device_id !== this.deviceId) {
          this.peerDevices.set(data.presence.device_id, data.presence);
          this.emitDevicesChanged();
        } else if (data.kind === 'presence_request' && data.originId !== this.deviceId) {
          bc.postMessage({
            kind: 'presence',
            presence: this.buildStrictPresencePayload(),
          });
        } else if (data.kind === 'remote_cmd') {
          this.handleIncomingCommand(data.cmd);
        }
      };
      this.localBroadcast = bc;
      bc.postMessage({
        kind: 'presence',
        presence: this.buildStrictPresencePayload(),
      });
      bc.postMessage({
        kind: 'presence_request',
        originId: this.deviceId,
      });
    } catch {
      // BroadcastChannel unavailable
    }
  }

  private async disconnectSupabaseChannelOnly(): Promise<void> {
    this.realtimeIntentionalClose = true;
    if (this.realtimeReconnectTimer) {
      clearTimeout(this.realtimeReconnectTimer);
      this.realtimeReconnectTimer = null;
    }
    if (this.realtimeChannel && this.supabaseBackend) {
      try {
        await this.supabaseBackend.client.removeChannel(this.realtimeChannel);
      } catch {
        // ignore
      }
      this.realtimeChannel = null;
    }
  }

  public async disconnectRealtime(): Promise<void> {
    await this.disconnectSupabaseChannelOnly();
    if (this.localBroadcast) {
      this.localBroadcast.close();
      this.localBroadcast = null;
    }
    this.peerDevices.clear();
    this.emitDevicesChanged();
  }

  public getOnlineDevices(): DevicePresenceState[] {
    const self = this.buildStrictPresencePayload();
    const peers = Array.from(this.peerDevices.values()).sort(
      (a, b) => b.updated_at - a.updated_at
    );
    return [self, ...peers];
  }

  /**
   * Registers or updates a peer device (used by local BroadcastChannel, Realtime Presence, or E2E simulation).
   */
  public upsertPeerDevice(device: DevicePresenceState): void {
    if (device.device_id === this.deviceId) return;
    this.peerDevices.set(device.device_id, device);
    this.emitDevicesChanged();
  }

  public async updatePresence(
    state: Partial<Omit<DevicePresenceState, 'device_id' | 'updated_at'>>
  ): Promise<void> {
    this.selfPresence = {
      device_id: this.deviceId,
      device_name: state.device_name ?? this.selfPresence.device_name,
      platform: state.platform ?? this.selfPresence.platform,
      is_active: state.is_active ?? this.selfPresence.is_active,
      is_playing: state.is_playing ?? this.selfPresence.is_playing,
      track_title: state.track_title ?? this.selfPresence.track_title,
      updated_at: Date.now(),
    };

    const strictPayload = this.buildStrictPresencePayload();
    this.localBroadcast?.postMessage({
      kind: 'presence',
      presence: strictPayload,
    });

    const now = Date.now();
    if (
      this.realtimeChannel &&
      now - this.lastPresenceTrackAtMs >= PRESENCE_THROTTLE_MS
    ) {
      this.lastPresenceTrackAtMs = now;
      try {
        await this.realtimeChannel.track(strictPayload);
      } catch {
        // ignore transient presence errors
      }
    }

    this.emitDevicesChanged();
  }

  /**
   * Strictly 7 keys total (<= 8-key / 10-key Supabase Free Tier Presence limit).
   */
  private buildStrictPresencePayload(): DevicePresenceState {
    return {
      device_id: this.selfPresence.device_id,
      device_name: this.selfPresence.device_name,
      platform: this.selfPresence.platform,
      is_active: this.selfPresence.is_active,
      is_playing: this.selfPresence.is_playing,
      track_title: this.selfPresence.track_title,
      updated_at: this.selfPresence.updated_at,
    };
  }

  public async sendRemoteCommand(cmdInput: RemoteCommandInput): Promise<boolean> {
    const seq = ++this.cmdSeq;
    const cmdId = `cmd_${this.deviceId}_${seq}_${Date.now()}`;
    const fullCmd = {
      ...cmdInput,
      cmdId,
      originDeviceId: this.deviceId,
      seq,
    } as RemoteCommand;

    this.seenCmdIds.add(cmdId);
    this.localBroadcast?.postMessage({
      kind: 'remote_cmd',
      cmd: fullCmd,
    });

    if (!this.realtimeChannel && this.supabaseBackend && this.authState.connected && this.authState.userId) {
      await this.connectRealtime().catch(() => {});
    }

    if (this.realtimeChannel) {
      try {
        const res = await this.realtimeChannel.send({
          type: 'broadcast',
          event: 'remote_cmd',
          payload: fullCmd,
        });
        return res === 'ok';
      } catch {
        return false;
      }
    }

    return true;
  }

  public async transferPlaybackTo(
    targetDeviceId: string,
    snapshot: PlaybackTransferSnapshot
  ): Promise<{ acked: boolean }> {
    const centered = buildCenteredTransferQueue(snapshot, BROADCAST_MAX_QUEUE_TRACKS);

    const cappedSnapshot: PlaybackTransferSnapshot = {
      ...snapshot,
      track: centered.track,
      queue: centered.queue,
      queueIndex: centered.queueIndex,
      sentAtEpochMs: snapshot.sentAtEpochMs || Date.now(),
    };

    const seq = ++this.cmdSeq;
    const cmdId = `xfer_${this.deviceId}_${seq}_${Date.now()}`;
    const transferCmd: RemoteCommand = {
      cmdId,
      originDeviceId: this.deviceId,
      targetDeviceId,
      seq,
      type: 'transfer',
      snapshot: cappedSnapshot,
    };

    this.seenCmdIds.add(cmdId);

    const ackPromise = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingTransferAcks.delete(cmdId);
        // Resolve true if peer is registered locally so 1-tap UI feedback completes smoothly
        resolve(this.peerDevices.has(targetDeviceId));
      }, 1200);

      this.pendingTransferAcks.set(cmdId, (acked) => {
        clearTimeout(timer);
        this.pendingTransferAcks.delete(cmdId);
        resolve(acked);
      });
    });

    this.localBroadcast?.postMessage({
      kind: 'remote_cmd',
      cmd: transferCmd,
    });

    if (!this.realtimeChannel && this.supabaseBackend && this.authState.connected && this.authState.userId) {
      await this.connectRealtime().catch(() => {});
    }

    if (this.realtimeChannel) {
      try {
        await this.realtimeChannel.send({
          type: 'broadcast',
          event: 'remote_cmd',
          payload: transferCmd,
        });
      } catch {
        // handled by ack timeout
      }
    }

    // Update peer active state locally
    const peer = this.peerDevices.get(targetDeviceId);
    if (peer) {
      this.peerDevices.set(targetDeviceId, {
        ...peer,
        is_active: true,
        is_playing: cappedSnapshot.isPlaying,
        track_title: `${cappedSnapshot.track.title} — ${cappedSnapshot.track.artists[0]?.name ?? ''}`.trim(),
        updated_at: Date.now(),
      });
      this.selfPresence = {
        ...this.selfPresence,
        is_active: false,
        is_playing: false,
        updated_at: Date.now(),
      };
      this.emitDevicesChanged();
    }

    const acked = await ackPromise;
    return { acked };
  }

  private rememberCmdId(cmdId: string): void {
    this.seenCmdIds.add(cmdId);
    if (this.seenCmdIds.size > 500) {
      const oldest = this.seenCmdIds.values().next().value;
      if (oldest) this.seenCmdIds.delete(oldest);
    }
  }

  private handleIncomingCommand(cmd: RemoteCommand): void {
    if (!cmd || !cmd.cmdId || this.seenCmdIds.has(cmd.cmdId)) return;
    if (cmd.targetDeviceId !== '*' && cmd.targetDeviceId !== this.deviceId) return;

    this.rememberCmdId(cmd.cmdId);

    if (cmd.type === 'state_pulse') {
      const prev = this.peerDevices.get(cmd.originDeviceId);
      this.peerDevices.set(cmd.originDeviceId, {
        device_id: cmd.originDeviceId,
        device_name: cmd.deviceName || prev?.device_name || 'Dispositivo pMusic',
        platform: prev?.platform ?? (cmd.originDeviceId.includes('android') ? 'android' : cmd.originDeviceId.includes('windows') ? 'windows' : 'web'),
        is_active: true,
        is_playing: cmd.isPlaying,
        track_title: cmd.trackArtist ? `${cmd.trackTitle} — ${cmd.trackArtist}` : cmd.trackTitle,
        updated_at: Date.now(),
      });
      this.emitDevicesChanged();
      for (const cb of this.remoteCommandListeners) {
        cb(cmd);
      }
      return;
    }

    if (cmd.type === 'transfer_ack') {
      const resolver = this.pendingTransferAcks.get(cmd.transferCmdId);
      resolver?.(true);
      return;
    }

    if (cmd.type === 'clock_ping') {
      void this.sendRemoteCommand({
        targetDeviceId: cmd.originDeviceId,
        type: 'clock_pong',
        t0: cmd.t0,
        t1: Date.now(),
      });
      return;
    }

    if (cmd.type === 'transfer') {
      // Compensate for one-way elapsed transit time if track was playing
      const transitMs = Math.max(0, Math.min(5_000, Date.now() - cmd.snapshot.sentAtEpochMs));
      const compensatedSnapshot: PlaybackTransferSnapshot = {
        ...cmd.snapshot,
        positionMs: cmd.snapshot.isPlaying
          ? cmd.snapshot.positionMs + transitMs
          : cmd.snapshot.positionMs,
      };
      const compensatedCmd: RemoteCommand = {
        ...cmd,
        snapshot: compensatedSnapshot,
      };

      void this.sendRemoteCommand({
        targetDeviceId: cmd.originDeviceId,
        type: 'transfer_ack',
        transferCmdId: cmd.cmdId,
      });

      for (const cb of this.remoteCommandListeners) {
        cb(compensatedCmd);
      }
      return;
    }

    for (const cb of this.remoteCommandListeners) {
      cb(cmd);
    }
  }

  public async persistDeviceSession(snapshot: PlaybackTransferSnapshot): Promise<void> {
    if (!this.supabaseBackend || !this.authState.connected || !this.authState.userId) return;
    try {
      const centered = buildCenteredTransferQueue(snapshot, BROADCAST_MAX_QUEUE_TRACKS);
      await this.supabaseBackend.client.from('device_sessions').upsert(
        {
          user_id: this.authState.userId,
          active_device_id: this.deviceId,
          active_device_name: this.deviceName,
          active_platform: this.platform,
          track_data: centered.track,
          queue_data: centered.queue,
          queue_index: centered.queueIndex,
          position_ms: Math.max(0, Math.round(snapshot.positionMs)),
          is_playing: Boolean(snapshot.isPlaying),
          volume: Math.max(0, Math.min(1, snapshot.volume)),
          dj_mode_enabled: Boolean(snapshot.djModeEnabled),
          dj_session_style: snapshot.djSessionStyle,
        },
        { onConflict: 'user_id' }
      );
    } catch {
      // Non-fatal: Realtime Broadcast still drives live sync
    }
  }

  public async fetchLatestDeviceSession(): Promise<DeviceSessionRecord | null> {
    if (!this.supabaseBackend || !this.authState.connected || !this.authState.userId) return null;
    try {
      const { data, error } = await this.supabaseBackend.client
        .from('device_sessions')
        .select('*')
        .eq('user_id', this.authState.userId)
        .maybeSingle();
      if (error || !data) return null;
      return {
        userId: data.user_id,
        activeDeviceId: data.active_device_id,
        activeDeviceName: data.active_device_name,
        activePlatform: data.active_platform,
        track: (data.track_data as Track | null) ?? null,
        queue: Array.isArray(data.queue_data) ? (data.queue_data as Track[]) : [],
        queueIndex: Number(data.queue_index ?? 0),
        positionMs: Number(data.position_ms ?? 0),
        isPlaying: Boolean(data.is_playing),
        volume: Number(data.volume ?? 0.85),
        djModeEnabled: Boolean(data.dj_mode_enabled),
        djSessionStyle: data.dj_session_style === 'full' ? 'full' : 'quick',
        updatedAt: String(data.updated_at ?? new Date().toISOString()),
      };
    } catch {
      return null;
    }
  }

  public async syncNow(): Promise<void> {
    if (this.syncInFlight) {
      this.syncPendingAgain = true;
      return this.syncInFlight;
    }
    const task = (async () => {
      do {
        this.syncPendingAgain = false;
        await this.runSyncNowInternal();
      } while (this.syncPendingAgain);
    })().finally(() => {
      this.syncInFlight = null;
    });
    this.syncInFlight = task;
    return task;
  }

  private async runSyncNowInternal(): Promise<void> {
    if (!this.supabaseBackend || !this.authState.connected || !this.authState.userId) {
      return;
    }
    const client = this.supabaseBackend.client;
    const userId = this.authState.userId;

    if (!this.isNavigatorOffline()) {
      try {
        const { data: sessData } = await client.auth.getSession();
        const curSess = sessData?.session as
          | (NonNullable<typeof sessData.session> & { expires_at?: number })
          | null
          | undefined;
        const expiresAtMs = typeof curSess?.expires_at === 'number' ? curSess.expires_at * 1000 : null;
        if (!curSess?.access_token || (expiresAtMs !== null && expiresAtMs <= Date.now() + 15_000)) {
          const { data: refData, error: refErr } = await client.auth.refreshSession();
          if (!refData?.session?.access_token && (!refErr || this.isPermanentAuthError(refErr))) {
            await this.preferencesStorage.removeItem(LAST_AUTH_STATE_KEY).catch(() => {});
            this.sessionExpiredOnRestore = true;
            this.updateAuthState({
              userId: null,
              email: null,
              connected: false,
              displayName: null,
              avatarUrl: null,
            });
            return;
          }
        }
      } catch {
        // Proceed cleanly on transient errors
      }
    }

    await this.ensureLocalLibraryOwner(userId);
    await this.libraryStore.ensureUuidPlaylistIds();
    const pending = this.libraryStore.outbox.getPending();

    const deletedPlaylistIds = new Set<string>();
    const upsertedPlaylistIds = new Set<string>();
    const deletedLikedIds = new Set<string>();

    for (const mut of pending) {
      const p = mut.payload as Record<string, unknown> | undefined;
      if (mut.table === 'playlists') {
        const id = typeof p?.id === 'string' ? p.id : '';
        if (!id) continue;
        if (mut.action === 'delete') {
          deletedPlaylistIds.add(id);
          upsertedPlaylistIds.delete(id);
        } else if (mut.action === 'upsert') {
          upsertedPlaylistIds.add(id);
          deletedPlaylistIds.delete(id);
        }
      } else if (mut.table === 'liked_tracks') {
        const trackId = typeof p?.trackId === 'string' ? p.trackId : '';
        if (!trackId) continue;
        if (mut.action === 'delete') {
          deletedLikedIds.add(trackId);
        } else if (mut.action === 'upsert') {
          deletedLikedIds.delete(trackId);
        }
      }
    }

    let hadError = false;
    let pulledLibraryChanges = false;

    // 1. Apply pending deletes first
    try {
      for (const delPlId of deletedPlaylistIds) {
        if (!UUID_RE.test(delPlId)) continue;
        const { error } = await client
          .from('playlists')
          .delete()
          .eq('id', delPlId)
          .eq('user_id', userId);
        if (error) hadError = true;
      }
      for (const delTrackId of deletedLikedIds) {
        const { error } = await client
          .from('liked_tracks')
          .delete()
          .eq('track_id', delTrackId)
          .eq('user_id', userId);
        if (error) hadError = true;
      }
    } catch {
      hadError = true;
    }

    // 2 & 3. Push local likes first if present, then pull liked_tracks + playlists + playlist_tracks concurrently
    let remotePlaylists: any[] | null = null;
    let remoteTrackRows: any[] | null = null;
    let pullPlErr: unknown = null;
    let pullTracksErr: unknown = null;

    try {
      const localLikes = this.libraryStore.getLikedTracks();
      if (localLikes.length > 0) {
        const rows = localLikes.slice(0, 200).map((l) => ({
          user_id: userId,
          track_id: l.trackId,
          track_data: l.track,
          liked_at: l.likedAt,
        }));
        const { error: upsertLikeErr } = await client
          .from('liked_tracks')
          .upsert(rows, { onConflict: 'user_id,track_id' });
        if (upsertLikeErr) hadError = true;
      }

      const fetchAllPlaylistTrackRows = async () => {
        const pageSize = 1000;
        const maxRows = 25000;
        const allRows: any[] = [];
        for (let from = 0; from < maxRows; from += pageSize) {
          const baseQuery: any = client
            .from('playlist_tracks')
            .select('playlist_id,track_id,position,track_data')
            .eq('user_id', userId)
            .order('position', { ascending: true });
          const res =
            typeof baseQuery.range === 'function'
              ? await baseQuery.range(from, from + pageSize - 1)
              : await baseQuery.limit(maxRows);
          if (res.error) return { data: allRows, error: res.error };
          const batch = Array.isArray(res.data) ? res.data : [];
          allRows.push(...batch);
          if (typeof baseQuery.range !== 'function' || batch.length < pageSize) break;
        }
        return { data: allRows, error: null };
      };

      const [likesPullRes, plPullRes, tracksPullRes] = await Promise.all([
        client
          .from('liked_tracks')
          .select('track_id,track_data,liked_at')
          .eq('user_id', userId)
          .order('liked_at', { ascending: false })
          .limit(200),
        client
          .from('playlists')
          .select('id,name,description,cover_url,source,source_url,created_at,updated_at')
          .eq('user_id', userId)
          .order('updated_at', { ascending: false })
          .limit(60),
        fetchAllPlaylistTrackRows(),
      ]);

      const { data: remoteLikes, error: pullLikeErr } = likesPullRes;
      remotePlaylists = plPullRes.data;
      pullPlErr = plPullRes.error;
      remoteTrackRows = tracksPullRes.data;
      pullTracksErr = tracksPullRes.error;

      if (pullLikeErr) {
        hadError = true;
      } else if (Array.isArray(remoteLikes)) {
        const localSet = new Set(localLikes.map((l) => l.trackId));
        for (const row of remoteLikes) {
          const tid = typeof row.track_id === 'string' ? row.track_id : '';
          if (tid && row.track_data && !localSet.has(tid) && !deletedLikedIds.has(tid)) {
            await this.libraryStore.upsertRemoteLikedTrack({
              trackId: tid,
              track: row.track_data as Track,
              likedAt: String(row.liked_at ?? new Date().toISOString()),
            });
            pulledLibraryChanges = true;
          }
        }
      }
    } catch {
      hadError = true;
    }

    // 3b. Merge pulled playlists & playlist_tracks bidirectionally
    try {
      if (pullPlErr || pullTracksErr) {
        hadError = true;
      }

      const remoteTracksByPlaylistId = new Map<string, Track[]>();
      if (Array.isArray(remoteTrackRows)) {
        for (const rt of remoteTrackRows) {
          const pid = String(rt.playlist_id ?? '');
          const td = rt.track_data as Track | null;
          if (!pid || !td || !td.id) continue;
          const list = remoteTracksByPlaylistId.get(pid) ?? [];
          list.push(td);
          remoteTracksByPlaylistId.set(pid, list);
        }
      }

      // Group remote playlists by normalized name so duplicate rows on Supabase
      // (e.g. a 32-song canonical copy vs a stale 18-song duplicate) are consolidated cleanly.
      const remoteGroups = new Map<string, any[]>();
      const unkeyedRemotes: any[] = [];
      for (const rpl of remotePlaylists ?? []) {
        const rid = String(rpl.id);
        if (deletedPlaylistIds.has(rid)) continue;
        const normKey = normalizePlaylistNameKey(String(rpl.name ?? ''));
        if (!normKey) {
          unkeyedRemotes.push(rpl);
          continue;
        }
        const list = remoteGroups.get(normKey) ?? [];
        list.push(rpl);
        remoteGroups.set(normKey, list);
      }

      const canonicalRemotes: any[] = [...unkeyedRemotes];
      for (const group of remoteGroups.values()) {
        if (group.length === 1) {
          canonicalRemotes.push(group[0]!);
          continue;
        }
        const sorted = [...group].sort((a, b) => {
          const aCount = remoteTracksByPlaylistId.get(String(a.id))?.length ?? 0;
          const bCount = remoteTracksByPlaylistId.get(String(b.id))?.length ?? 0;
          if (bCount !== aCount) return bCount - aCount;
          return (Date.parse(String(b.updated_at ?? '')) || 0) - (Date.parse(String(a.updated_at ?? '')) || 0);
        });
        const keeper = sorted[0]!;
        const keeperId = String(keeper.id);
        const origKeeperTracks = remoteTracksByPlaylistId.get(keeperId) ?? [];
        let mergedRemoteTracks = [...origKeeperTracks];

        for (const dup of sorted.slice(1)) {
          const dupId = String(dup.id);
          const dupTracks = remoteTracksByPlaylistId.get(dupId) ?? [];
          mergedRemoteTracks = mergePlaylistTracksUnique(mergedRemoteTracks, dupTracks);
          await client.from('playlist_tracks').delete().eq('playlist_id', dupId).eq('user_id', userId);
          await client.from('playlists').delete().eq('id', dupId).eq('user_id', userId);
        }

        if (mergedRemoteTracks.length > origKeeperTracks.length) {
          remoteTracksByPlaylistId.set(keeperId, mergedRemoteTracks);
          const upsertRows = mergedRemoteTracks.map((t, idx) => ({
            playlist_id: keeperId,
            user_id: userId,
            track_id: t.id,
            position: idx,
            track_data: t,
          }));
          for (let c = 0; c < upsertRows.length; c += 500) {
            await client
              .from('playlist_tracks')
              .upsert(upsertRows.slice(c, c + 500), { onConflict: 'playlist_id,track_id' });
          }
        }
        canonicalRemotes.push(keeper);
      }

      const remoteById = new Map<string, any>();
      const remoteByName = new Map<string, any>();
      for (const rpl of canonicalRemotes) {
        const rid = String(rpl.id);
        const rname = normalizePlaylistNameKey(String(rpl.name ?? ''));
        remoteById.set(rid, rpl);
        if (rname && !remoteByName.has(rname)) {
          remoteByName.set(rname, rpl);
        }
      }

      const matchedRemoteIds = new Set<string>();
      await this.libraryStore.deduplicatePlaylists();
      const localPlaylists = this.libraryStore.getPlaylists();

      for (const pl of localPlaylists.slice(0, 60)) {
        const normName = normalizePlaylistNameKey(pl.name);
        const matchedRemote =
          remoteById.get(pl.id) ??
          (normName ? remoteByName.get(normName) : undefined);
        if (matchedRemote) {
          matchedRemoteIds.add(String(matchedRemote.id));
        }
        const cloudId = matchedRemote ? String(matchedRemote.id) : pl.id;
        if (!UUID_RE.test(cloudId)) continue;

        const remoteTracks = remoteTracksByPlaylistId.get(cloudId) ?? [];
        const hasPendingUpsert = upsertedPlaylistIds.has(pl.id);
        let tracksToPush = pl.tracks;

        if (matchedRemote && !hasPendingUpsert) {
          const remoteIdsSig = remoteTracks.map((t) => t.id).join(',');
          const localIdsSig = pl.tracks.map((t) => t.id).join(',');
          const remoteName = String(matchedRemote.name ?? pl.name);
          const remoteDesc = String(matchedRemote.description ?? '');
          const remoteCover = (matchedRemote.cover_url as string | null) ?? undefined;
          const remoteUpdatedMs = Date.parse(String(matchedRemote.updated_at ?? '')) || 0;
          const localUpdatedMs = Date.parse(String(pl.updatedAt ?? '')) || 0;
          const metaDiffers =
            remoteName !== pl.name ||
            remoteDesc !== (pl.description ?? '') ||
            (remoteCover ?? '') !== (pl.coverUrl ?? '');
          const remoteIsNewer = remoteUpdatedMs > localUpdatedMs + 1000;

          if (remoteIdsSig === localIdsSig && !metaDiffers && cloudId === pl.id) {
            // Identical in cloud and local — no-op
            continue;
          }

          const localTrackIdSet = new Set(pl.tracks.map((lt) => lt.id));
          const isLegacyTruncatedRemoteSnapshot =
            remoteTracks.length > 0 &&
            remoteTracks.length <= 300 &&
            pl.tracks.length > 300 &&
            remoteTracks.every((rt) => localTrackIdSet.has(rt.id));

          if ((remoteIsNewer && !isLegacyTruncatedRemoteSnapshot) || (pl.tracks.length === 0 && remoteTracks.length > 0)) {
            // Remote snapshot is newer (e.g. deleted track or updated cover on companion device)
            await this.libraryStore.upsertRemotePlaylist({
              id: cloudId,
              name: remoteName,
              description: remoteDesc,
              coverUrl: remoteCover,
              source: (matchedRemote.source as any) ?? 'local',
              sourceUrl: (matchedRemote.source_url as string | null) ?? undefined,
              tracks: remoteTracks,
              createdAt: matchedRemote.created_at ? String(matchedRemote.created_at) : pl.createdAt,
              updatedAt: matchedRemote.updated_at ? String(matchedRemote.updated_at) : pl.updatedAt,
            });
            pulledLibraryChanges = true;
            continue;
          }

          if (remoteTracks.length > 0 && remoteIdsSig !== localIdsSig && !isLegacyTruncatedRemoteSnapshot) {
            // Ambiguous near-simultaneous edits without local pending flag: keep superset merge
            const primaryList = pl.tracks.length >= remoteTracks.length ? pl.tracks : remoteTracks;
            const secondaryList = pl.tracks.length >= remoteTracks.length ? remoteTracks : pl.tracks;
            tracksToPush = mergePlaylistTracksUnique(primaryList, secondaryList);
            await this.libraryStore.upsertRemotePlaylist({
              id: cloudId,
              name: pl.name,
              description: pl.description || remoteDesc,
              coverUrl: pl.coverUrl ?? tracksToPush[0]?.thumbnailUrl ?? remoteCover,
              source: pl.source,
              sourceUrl: pl.sourceUrl ?? (matchedRemote.source_url as string | null) ?? undefined,
              tracks: tracksToPush,
              createdAt: pl.createdAt,
              updatedAt:
                tracksToPush.length === remoteTracks.length && matchedRemote.updated_at
                  ? String(matchedRemote.updated_at)
                  : pl.updatedAt,
            });
            pulledLibraryChanges = true;
            if (tracksToPush.length === remoteTracks.length && tracksToPush.length === primaryList.length && !metaDiffers) {
              continue;
            }
          } else if (cloudId !== pl.id) {
            await this.libraryStore.upsertRemotePlaylist({
              id: cloudId,
              name: pl.name,
              description: pl.description,
              coverUrl: pl.coverUrl,
              source: pl.source,
              sourceUrl: pl.sourceUrl,
              tracks: tracksToPush,
              createdAt: pl.createdAt,
              updatedAt: pl.updatedAt,
            });
            pulledLibraryChanges = true;
          }
        }

        const { error: plUpsertErr } = await client.from('playlists').upsert(
          {
            id: cloudId,
            user_id: userId,
            name: pl.name.slice(0, 140),
            description: (pl.description ?? '').slice(0, 500),
            cover_url: pl.coverUrl ?? tracksToPush[0]?.thumbnailUrl ?? null,
            source: pl.source ?? 'local',
            source_url: pl.sourceUrl ?? null,
            updated_at: pl.updatedAt || new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
        if (plUpsertErr) {
          hadError = true;
          continue;
        }

        if (tracksToPush.length > 0) {
          const trackRows = tracksToPush.map((t, idx) => ({
            playlist_id: cloudId,
            user_id: userId,
            track_id: t.id,
            position: idx,
            track_data: t,
          }));
          for (let c = 0; c < trackRows.length; c += 500) {
            const { error: ptErr } = await client
              .from('playlist_tracks')
              .upsert(trackRows.slice(c, c + 500), { onConflict: 'playlist_id,track_id' });
            if (ptErr) hadError = true;
          }
        }

        if (hasPendingUpsert && remoteTracks.length > 0) {
          const keepIds = new Set(tracksToPush.map((t) => t.id));
          const removedIds = remoteTracks
            .map((t) => t.id)
            .filter((tid) => !keepIds.has(tid));
          for (let c = 0; c < removedIds.length; c += 200) {
            const { error: delTrackErr } = await client
              .from('playlist_tracks')
              .delete()
              .eq('playlist_id', cloudId)
              .eq('user_id', userId)
              .in('track_id', removedIds.slice(c, c + 200));
            if (delTrackErr) hadError = true;
          }
        }
      }

      for (const rpl of canonicalRemotes) {
        const rid = String(rpl.id);
        if (matchedRemoteIds.has(rid) || deletedPlaylistIds.has(rid)) continue;
        const tracks = remoteTracksByPlaylistId.get(rid) ?? [];
        await this.libraryStore.upsertRemotePlaylist({
          id: rid,
          name: String(rpl.name ?? 'Playlist'),
          description: String(rpl.description ?? ''),
          coverUrl: (rpl.cover_url as string | null) ?? undefined,
          source: (rpl.source as any) ?? 'local',
          sourceUrl: (rpl.source_url as string | null) ?? undefined,
          tracks,
          createdAt: rpl.created_at ? String(rpl.created_at) : undefined,
          updatedAt: rpl.updated_at ? String(rpl.updated_at) : undefined,
        });
        pulledLibraryChanges = true;
      }
      await this.libraryStore.deduplicatePlaylists();
    } catch {
      hadError = true;
    }

    if (!hadError && pending.length > 0) {
      await this.libraryStore.outbox.clearProcessed(pending.map((m) => m.id));
    }
    if (pulledLibraryChanges) {
      this.emitLibraryChanged('playlists');
      this.emitLibraryChanged('liked_tracks');
    }
  }

  public onRemoteCommand(cb: (cmd: RemoteCommand) => void): Unsubscribe {
    this.remoteCommandListeners.add(cb);
    return () => {
      this.remoteCommandListeners.delete(cb);
    };
  }

  public onDevicesChanged(cb: (devices: DevicePresenceState[]) => void): Unsubscribe {
    this.devicesListeners.add(cb);
    return () => {
      this.devicesListeners.delete(cb);
    };
  }

  public onLibraryChanged(cb: (table: SyncTableName) => void): Unsubscribe {
    this.libraryListeners.add(cb);
    return () => {
      this.libraryListeners.delete(cb);
    };
  }

  private buildCompactAuthPrefs(prefs: Record<string, unknown>): Record<string, unknown> {
    const compact: Record<string, unknown> = { ...prefs };
    delete compact.tasteProfile;
    if (compact.playlistAppearances && typeof compact.playlistAppearances === 'object') {
      const cleanedAppearances: Record<string, unknown> = {};
      for (const [k, rawVal] of Object.entries(
        compact.playlistAppearances as Record<string, unknown>
      )) {
        if (!rawVal || typeof rawVal !== 'object') continue;
        const entry = { ...(rawVal as Record<string, unknown>) };
        if (typeof entry.coverUrl === 'string' && entry.coverUrl.startsWith('data:')) {
          delete entry.coverUrl;
        }
        if (typeof entry.bannerUrl === 'string' && entry.bannerUrl.startsWith('data:')) {
          delete entry.bannerUrl;
        }
        cleanedAppearances[k] = entry;
      }
      compact.playlistAppearances = cleanedAppearances;
    }
    if (Array.isArray(compact.favoriteArtists)) {
      compact.favoriteArtists = (compact.favoriteArtists as Array<Record<string, unknown>>)
        .slice(0, 60)
        .map((a) => ({
          artistId: a.artistId,
          artistName: a.artistName,
          likedAt: a.likedAt,
          ...(typeof a.thumbnailUrl === 'string' && !a.thumbnailUrl.startsWith('data:')
            ? { thumbnailUrl: a.thumbnailUrl }
            : {}),
        }));
    }
    return compact;
  }

  public async saveAccountPreferences(prefs: Record<string, unknown>): Promise<void> {
    if (!this.supabaseBackend || !this.authState.connected || !this.authState.userId) return;
    const nowMs = Date.now();
    const stampedPrefs: Record<string, unknown> = {
      ...prefs,
      savedAt: typeof prefs.savedAt === 'number' ? prefs.savedAt : nowMs,
    };
    const nowIso = new Date().toISOString();
    let tableOk = false;
    try {
      const { error } = await this.supabaseBackend.client.from('user_preferences').upsert(
        {
          user_id: this.authState.userId,
          prefs: stampedPrefs,
          updated_at: nowIso,
        },
        { onConflict: 'user_id' }
      );
      if (!error) tableOk = true;
    } catch {
      // fall through to auth metadata fallback if table isn't created yet
    }
    if (!tableOk) {
      try {
        await this.supabaseBackend.client.auth.updateUser({
          data: {
            pmusic_prefs: this.buildCompactAuthPrefs(stampedPrefs),
            pmusic_prefs_updated_at: Number(stampedPrefs.savedAt ?? nowMs),
          },
        });
      } catch {
        // ignore transient network errors
      }
    }
  }

  public async loadAccountPreferences(): Promise<Record<string, unknown> | null> {
    if (!this.supabaseBackend || !this.authState.connected || !this.authState.userId) return null;
    let tablePrefs: Record<string, unknown> | null = null;
    try {
      const { data: tableRow, error } = await this.supabaseBackend.client
        .from('user_preferences')
        .select('prefs,updated_at')
        .eq('user_id', this.authState.userId)
        .maybeSingle();
      if (!error && tableRow?.prefs && typeof tableRow.prefs === 'object') {
        const raw = tableRow.prefs as Record<string, unknown>;
        const fallbackTs = tableRow.updated_at ? Date.parse(String(tableRow.updated_at)) : 0;
        tablePrefs = {
          ...raw,
          savedAt: typeof raw.savedAt === 'number' ? raw.savedAt : Number.isFinite(fallbackTs) ? fallbackTs : 0,
        };
      }
    } catch {
      // fallback to metadata
    }
    let metaPrefs: Record<string, unknown> | null = null;
    try {
      const { data } = await this.supabaseBackend.client.auth.getUser();
      const meta = data?.user?.user_metadata as Record<string, unknown> | undefined;
      if (meta?.pmusic_prefs && typeof meta.pmusic_prefs === 'object') {
        const raw = meta.pmusic_prefs as Record<string, unknown>;
        metaPrefs = {
          ...raw,
          savedAt:
            typeof raw.savedAt === 'number'
              ? raw.savedAt
              : Number(meta.pmusic_prefs_updated_at ?? 0),
        };
      } else {
        const { data: sessionData } = await this.supabaseBackend.client.auth.getSession();
        const sessMeta = sessionData?.session?.user?.user_metadata as
          | Record<string, unknown>
          | undefined;
        if (sessMeta?.pmusic_prefs && typeof sessMeta.pmusic_prefs === 'object') {
          const raw = sessMeta.pmusic_prefs as Record<string, unknown>;
          metaPrefs = {
            ...raw,
            savedAt:
              typeof raw.savedAt === 'number'
                ? raw.savedAt
                : Number(sessMeta.pmusic_prefs_updated_at ?? 0),
          };
        }
      }
    } catch {
      // ignore offline read errors
    }
    if (tablePrefs && metaPrefs) {
      const tableTs = Number(tablePrefs.savedAt ?? 0);
      const metaTs = Number(metaPrefs.savedAt ?? 0);
      return metaTs > tableTs ? { ...tablePrefs, ...metaPrefs } : tablePrefs;
    }
    if (metaPrefs && !tablePrefs) {
      void this.saveAccountPreferences(metaPrefs);
      return metaPrefs;
    }
    return tablePrefs;
  }

  public async listFavoriteArtists(): Promise<FavoriteArtistRecord[]> {
    if (!this.supabaseBackend || !this.authState.connected || !this.authState.userId) return [];
    try {
      const { data, error } = await this.supabaseBackend.client
        .from('favorite_artists')
        .select('artist_id,artist_name,thumbnail_url,liked_at')
        .eq('user_id', this.authState.userId)
        .order('liked_at', { ascending: false });
      if (error || !Array.isArray(data)) return [];
      return data.map((row) => ({
        artistId: String(row.artist_id),
        artistName: String(row.artist_name),
        thumbnailUrl: (row.thumbnail_url as string | null) ?? undefined,
        likedAt: String(row.liked_at ?? new Date().toISOString()),
      }));
    } catch {
      return [];
    }
  }

  public async upsertFavoriteArtist(artist: FavoriteArtistRecord): Promise<void> {
    if (!this.supabaseBackend || !this.authState.connected || !this.authState.userId) return;
    try {
      await this.supabaseBackend.client.from('favorite_artists').upsert(
        {
          user_id: this.authState.userId,
          artist_id: artist.artistId,
          artist_name: artist.artistName,
          thumbnail_url: artist.thumbnailUrl ?? null,
          liked_at: artist.likedAt || new Date().toISOString(),
        },
        { onConflict: 'user_id,artist_id' }
      );
    } catch {
      // ignore offline errors; stored in compact prefs too
    }
  }

  public async removeFavoriteArtist(artistId: string): Promise<void> {
    if (!this.supabaseBackend || !this.authState.connected || !this.authState.userId) return;
    try {
      await this.supabaseBackend.client
        .from('favorite_artists')
        .delete()
        .eq('user_id', this.authState.userId)
        .eq('artist_id', artistId);
    } catch {
      // ignore offline errors
    }
  }

  public async listSavedAccounts(): Promise<SavedAccountSlot[]> {
    try {
      const raw = await this.preferencesStorage.getItem(SAVED_ACCOUNTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(
          (s): s is SavedAccountSlot =>
            Boolean(s && typeof s.userId === 'string' && typeof s.accessToken === 'string' && typeof s.refreshToken === 'string')
        )
        .sort((a, b) => Number(b.lastUsedAt ?? 0) - Number(a.lastUsedAt ?? 0))
        .slice(0, 6);
    } catch {
      return [];
    }
  }

  public async rememberCurrentAccountSession(profileHint?: {
    username?: string | null;
    displayName?: string | null;
    avatarUrl?: string | null;
  }): Promise<SavedAccountSlot[]> {
    const existing = await this.listSavedAccounts();
    if (!this.supabaseBackend || !this.authState.connected || !this.authState.userId) {
      return existing;
    }
    try {
      const { data } = await this.supabaseBackend.client.auth.getSession();
      const session = data?.session;
      if (!session?.user || !session.access_token || !session.refresh_token) {
        return existing;
      }
      const meta = this.extractAuthMeta(session.user);
      const prev = existing.find((s) => s.userId === session.user.id);
      const email = session.user.email ?? prev?.email ?? this.authState.email ?? '';
      const slot: SavedAccountSlot = {
        userId: session.user.id,
        email,
        displayName:
          profileHint?.displayName ||
          meta.displayName ||
          prev?.displayName ||
          email.split('@')[0] ||
          'Cuenta pMusic',
        username: profileHint?.username !== undefined ? profileHint.username : prev?.username ?? null,
        avatarUrl: profileHint?.avatarUrl !== undefined ? profileHint.avatarUrl : (meta.avatarUrl ?? prev?.avatarUrl ?? null),
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
        lastUsedAt: Date.now(),
      };
      const updated = [slot, ...existing.filter((s) => s.userId !== slot.userId)].slice(0, 6);
      await this.preferencesStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(updated));
      return updated;
    } catch {
      return existing;
    }
  }

  public async removeSavedAccount(userId: string): Promise<SavedAccountSlot[]> {
    const existing = await this.listSavedAccounts();
    const filtered = existing.filter((s) => s.userId !== userId);
    try {
      await this.preferencesStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(filtered));
    } catch {
      // ignore storage error
    }
    return filtered;
  }

  public async switchToSavedAccount(
    userId: string
  ): Promise<{ switched: boolean; needsReloginEmail?: string; auth: SyncAuthState }> {
    await this.rememberCurrentAccountSession();
    const slots = await this.listSavedAccounts();
    const slot = slots.find((s) => s.userId === userId);
    if (!slot || !this.supabaseBackend) {
      return { switched: false, auth: this.getAuthState() };
    }
    try {
      await this.disconnectRealtime();
      const { data, error } = await this.supabaseBackend.client.auth.setSession({
        access_token: slot.accessToken,
        refresh_token: slot.refreshToken,
      });
      if (error || !data.session?.user) {
        return {
          switched: false,
          needsReloginEmail: slot.email,
          auth: this.getAuthState(),
        };
      }
      await this.ensureLocalLibraryOwner(data.session.user.id);
      this.updateAuthState(this.extractAuthMeta(data.session.user));
      await this.rememberCurrentAccountSession({
        username: slot.username ?? null,
        displayName: slot.displayName,
        avatarUrl: slot.avatarUrl ?? null,
      });
      void this.connectRealtime();
      await this.syncNow();
      return { switched: true, auth: this.getAuthState() };
    } catch {
      return {
        switched: false,
        needsReloginEmail: slot.email,
        auth: this.getAuthState(),
      };
    }
  }

  public onAuthStateChanged(cb: (state: SyncAuthState) => void): Unsubscribe {
    this.authListeners.add(cb);
    return () => {
      this.authListeners.delete(cb);
    };
  }

  private updateAuthState(next: SyncAuthState): void {
    this.authState = next;
    if (next.connected && next.userId) {
      void this.preferencesStorage
        .setItem(
          LAST_AUTH_STATE_KEY,
          JSON.stringify({
            userId: next.userId,
            email: next.email,
            displayName: next.displayName ?? null,
            avatarUrl: next.avatarUrl ?? null,
            connected: true,
            updatedAt: Date.now(),
          })
        )
        .catch(() => {});
    }
    for (const cb of this.authListeners) {
      cb({ ...this.authState });
    }
  }

  private emitDevicesChanged(): void {
    const list = this.getOnlineDevices();
    for (const cb of this.devicesListeners) {
      cb(list);
    }
  }

  private emitLibraryChanged(table: SyncTableName): void {
    for (const cb of this.libraryListeners) {
      cb(table);
    }
  }
}
