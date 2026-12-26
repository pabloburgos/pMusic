import type {
  AudioStreamQuality,
  DiscordPresenceState,
  DiscordRpcStatus,
  IOfflineStorageBridge,
  IPlatformBridge,
  IPreferencesStorageBridge,
  NativeFetchRequest,
  NativeFetchResponse,
  NativeMediaAction,
  NativeMediaSessionState,
  OfflineAudioEntry,
  OfflineAudioSaveResult,
  PlatformRuntime,
  Unsubscribe,
} from '@pmusic/core';
import { openDB, type IDBPDatabase } from 'idb';
import { createDefaultPreferencesStorage } from '@pmusic/sync';

const LARGE_IDB_PREF_KEYS = new Set<string>([
  'pmusic.lib.playlists',
  'pmusic.lib.liked',
  'pmusic.lib.history',
  'pmusic.lib.outbox',
  'pmusic.lib.affinity',
]);

let libraryKvDbPromise: Promise<IDBPDatabase> | null = null;
function getLibraryKvDb(): Promise<IDBPDatabase> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!libraryKvDbPromise) {
    libraryKvDbPromise = openDB('pmusic_library_kv_v1', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv');
        }
      },
    }).catch((err) => {
      libraryKvDbPromise = null;
      throw err;
    });
  }
  return libraryKvDbPromise;
}

/**
 * Persists large library JSON blobs (e.g. multi-thousand track playlists) in IndexedDB so
 * Android WebView & Web browsers never silently drop playlists at the 5 MB localStorage cap.
 */
function createIdbBackedPreferencesStorage(
  fallback: IPreferencesStorageBridge
): IPreferencesStorageBridge {
  return {
    async getItem(key: string): Promise<string | null> {
      if (!LARGE_IDB_PREF_KEYS.has(key)) {
        return fallback.getItem(key);
      }
      try {
        const db = await getLibraryKvDb();
        if (db) {
          const stored = await db.get('kv', key);
          if (typeof stored === 'string') {
            return stored;
          }
        }
      } catch {
        // fallback to localStorage
      }
      const legacyVal = await fallback.getItem(key);
      if (legacyVal !== null) {
        try {
          const db = await getLibraryKvDb();
          if (db) {
            await db.put('kv', legacyVal, key);
          }
        } catch {
          // ignore migration error
        }
      }
      return legacyVal;
    },
    async setItem(key: string, value: string): Promise<void> {
      if (!LARGE_IDB_PREF_KEYS.has(key)) {
        return fallback.setItem(key, value);
      }
      let wroteIdb = false;
      try {
        const db = await getLibraryKvDb();
        if (db) {
          await db.put('kv', value, key);
          wroteIdb = true;
        }
      } catch {
        wroteIdb = false;
      }
      if (!wroteIdb || value.length < 300_000) {
        try {
          await fallback.setItem(key, value);
        } catch {
          // quota exceeded in localStorage; safe when IDB succeeded
        }
      } else {
        // Free localStorage quota when multi-hundred-KB playlists already live in IDB
        await fallback.removeItem(key).catch(() => {});
      }
    },
    async removeItem(key: string): Promise<void> {
      if (LARGE_IDB_PREF_KEYS.has(key)) {
        try {
          const db = await getLibraryKvDb();
          if (db) {
            await db.delete('kv', key);
          }
        } catch {
          // ignore
        }
      }
      await fallback.removeItem(key);
    },
  };
}

interface StoredOfflineBlobRecord {
  trackId: string;
  mimeType: string;
  sizeBytes: number;
  data: ArrayBuffer;
}

interface ElectronDesktopWindowBridge {
  runtime?: 'electron';
  getApiBaseUrl?: () => Promise<string>;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  updateMediaSession?: (state: NativeMediaSessionState) => Promise<void>;
  updateDiscordPresence?: (state: DiscordPresenceState) => Promise<void>;
  configureDiscordRpc?: (clientId: string) => Promise<DiscordRpcStatus>;
  reconnectDiscordRpc?: () => Promise<DiscordRpcStatus>;
  getDiscordRpcStatus?: () => Promise<DiscordRpcStatus>;
  setTitleBarOverlay?: (opts: {
    color?: string;
    symbolColor?: string;
    height?: number;
  }) => Promise<void>;
  getDesktopTrayPrefs?: () => Promise<{
    minimizeToTrayOnClose: boolean;
    notifyOnTrackChange: boolean;
  }>;
  setDesktopTrayPrefs?: (patch: {
    minimizeToTrayOnClose?: boolean;
    notifyOnTrackChange?: boolean;
  }) => Promise<{
    minimizeToTrayOnClose: boolean;
    notifyOnTrackChange: boolean;
  }>;
  toggleFullscreen?: () => Promise<boolean>;
  getFullscreen?: () => Promise<boolean>;
  onFullscreenChange?: (cb: (isFs: boolean) => void) => Unsubscribe;
  onMediaShortcut?: (cb: (action: NativeMediaAction) => void) => Unsubscribe;
  onNavCommand?: (cb: (dir: 'back' | 'forward') => void) => Unsubscribe;
  vaultGet?: (key: string) => Promise<string | null>;
  vaultSet?: (key: string, value: string) => Promise<void>;
  vaultRemove?: (key: string) => Promise<void>;
  readPrefsFile?: () => Promise<string | null>;
  writePrefsFile?: (jsonText: string) => Promise<void>;
  clearAuthState?: () => Promise<void>;
  showDesktopNotification?: (title: string, body: string) => Promise<void>;
  openExternalUrl?: (url: string) => Promise<void>;
  toggleMiniPlayer?: () => Promise<{
    open: boolean;
    mode: 'bubble' | 'subtitle';
    clickThrough: boolean;
  }>;
  getMiniPlayerState?: () => Promise<{
    open: boolean;
    mode: 'bubble' | 'subtitle';
    clickThrough: boolean;
  }>;
  updateMiniPlayer?: (payload: DesktopMiniPlayerPayload) => Promise<void>;
  setMiniPlayerMode?: (mode: 'bubble' | 'subtitle') => Promise<{
    open: boolean;
    mode: 'bubble' | 'subtitle';
    clickThrough: boolean;
  }>;
  setMiniPlayerClickThrough?: (enabled: boolean) => Promise<boolean>;
  onMiniPlayerOpenChanged?: (cb: (open: boolean) => void) => Unsubscribe;
  minimizeWindow?: () => Promise<void>;
  toggleMaximizeWindow?: () => Promise<boolean>;
  closeWindow?: () => Promise<void>;
  isWindowMaximized?: () => Promise<boolean>;
  onWindowMaximizedChanged?: (cb: (maximized: boolean) => void) => Unsubscribe;
}

export interface DesktopMiniPlayerState {
  open: boolean;
  mode: 'bubble' | 'subtitle';
  clickThrough: boolean;
}

export interface DesktopMiniPlayerPayload {
  trackId: string;
  title: string;
  artist: string;
  coverUrl: string;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  lyricLine: string;
  surfaceStyle?: string;
}

function createElectronVaultPreferencesStorage(
  fallback: IPreferencesStorageBridge,
  desktopBridge?: ElectronDesktopWindowBridge
): IPreferencesStorageBridge {
  const hasTauriVault = isTauriDesktopRuntime();
  if (!desktopBridge?.vaultGet && !hasTauriVault) return fallback;
  return {
    async getItem(key: string): Promise<string | null> {
      const localVal = await fallback.getItem(key);
      if (localVal !== null) return localVal;
      try {
        const tauriInvoke = getTauriInvoke();
        const diskVal = desktopBridge?.vaultGet
          ? await desktopBridge.vaultGet(key)
          : tauriInvoke
            ? await tauriInvoke<string | null>('vault_get', { key })
            : null;
        if (typeof diskVal === 'string') {
          await fallback.setItem(key, diskVal);
          return diskVal;
        }
      } catch {
        // ignore vault read error
      }
      return null;
    },
    async setItem(key: string, value: string): Promise<void> {
      await fallback.setItem(key, value);
      try {
        if (desktopBridge?.vaultSet) {
          await desktopBridge.vaultSet(key, value);
        } else {
          const tauriInvoke = getTauriInvoke();
          await tauriInvoke?.('vault_set', { key, value });
        }
      } catch {
        // ignore vault write error
      }
    },
    async removeItem(key: string): Promise<void> {
      await fallback.removeItem(key);
      try {
        if (desktopBridge?.vaultRemove) {
          await desktopBridge.vaultRemove(key);
        } else {
          const tauriInvoke = getTauriInvoke();
          await tauriInvoke?.('vault_remove', { key });
        }
      } catch {
        // ignore vault remove error
      }
    },
  };
}

interface TauriInternalsBridge {
  invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInvoke(): TauriInternalsBridge['invoke'] | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { __TAURI_INTERNALS__?: TauriInternalsBridge };
  return typeof win.__TAURI_INTERNALS__?.invoke === 'function'
    ? win.__TAURI_INTERNALS__.invoke.bind(win.__TAURI_INTERNALS__)
    : null;
}

let cachedTauriApiBase = '';
let tauriApiBaseInflight: Promise<string> | null = null;
let localApiReady = false;
let localApiReadyInflight: Promise<boolean> | null = null;
let localApiProbeFailedUntilMs = 0;

export function getCachedTauriApiBaseUrl(): string {
  if (cachedTauriApiBase) return cachedTauriApiBase;
  return isTauriDesktopRuntime() ? 'http://127.0.0.1:47820' : '';
}

function resolveAndroidStreamBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  const nativeBridge = (
    window as unknown as { PMusicNative?: { getStreamBaseUrl?: () => string } }
  ).PMusicNative;
  const nativeBase = nativeBridge?.getStreamBaseUrl?.();
  return typeof nativeBase === 'string' && nativeBase.startsWith('http://127.0.0.1:')
    ? nativeBase
    : '';
}

/**
 * Waits until the local Desktop sidecar or Android loopback proxy responds 200 on `/api/health`
 * during cold starts, preventing "song unavailable" errors on the first track after app launch/update.
 * Returns immediately (0 ms) once ready or in non-local-proxy runtimes.
 */
export async function waitForLocalApiReady(timeoutMs = 1500): Promise<boolean> {
  if (localApiReady || typeof window === 'undefined' || typeof fetch !== 'function') {
    return true;
  }
  const tauriInvoke = getTauriInvoke();
  const androidBaseInitial = resolveAndroidStreamBaseUrl();
  if (!tauriInvoke && !androidBaseInitial) {
    localApiReady = true;
    return true;
  }
  // If a recent probe already timed out (e.g. mixed-content fetch restriction or busy proxy),
  // avoid stalling every single track play behind another multi-second health-check loop.
  if (localApiProbeFailedUntilMs > Date.now()) {
    return false;
  }
  if (localApiReadyInflight) {
    return localApiReadyInflight;
  }

  localApiReadyInflight = (async (): Promise<boolean> => {
    // On Android, PMusicStreamProxy is already bound before getStreamBaseUrl() returns a port;
    // keep the health probe ultra-brief so playback fires immediately.
    const effectiveTimeout = !tauriInvoke && androidBaseInitial ? Math.min(timeoutMs, 500) : timeoutMs;
    const deadline = Date.now() + Math.max(250, effectiveTimeout);
    while (Date.now() < deadline) {
      let base = '';
      if (tauriInvoke) {
        cachedTauriApiBase = '';
        base = await resolveTauriApiBaseUrl();
      } else {
        base = resolveAndroidStreamBaseUrl();
      }
      if (base) {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const probeTimer = setTimeout(() => ctrl?.abort(), 400);
        try {
          const res = await fetch(`${base.replace(/\/+$/, '')}/api/health`, {
            method: 'GET',
            cache: 'no-store',
            signal: ctrl?.signal,
          });
          clearTimeout(probeTimer);
          if (res.ok) {
            localApiReady = true;
            localApiProbeFailedUntilMs = 0;
            return true;
          }
        } catch {
          clearTimeout(probeTimer);
        }
      }
      await new Promise((r) => setTimeout(r, 80));
    }
    localApiProbeFailedUntilMs = Date.now() + 12_000;
    return false;
  })().finally(() => {
    localApiReadyInflight = null;
  });

  return localApiReadyInflight;
}

function resolveTauriApiBaseUrl(): Promise<string> {
  if (cachedTauriApiBase) return Promise.resolve(cachedTauriApiBase);
  const tauriInvoke = getTauriInvoke();
  if (!tauriInvoke) return Promise.resolve('');
  if (tauriApiBaseInflight) return tauriApiBaseInflight;
  tauriApiBaseInflight = (async () => {
    try {
      const base = await tauriInvoke<string>('get_api_base_url');
      if (typeof base === 'string' && base.startsWith('http://127.0.0.1:')) {
        cachedTauriApiBase = base;
        return base;
      }
    } catch {
      // fall back to default sidecar port
    } finally {
      tauriApiBaseInflight = null;
    }
    return getCachedTauriApiBaseUrl();
  })();
  return tauriApiBaseInflight;
}

export function isTauriDesktopRuntime(): boolean {
  return Boolean(getTauriInvoke());
}

export function isElectronDesktopRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  return win.pmusicDesktop?.runtime === 'electron';
}

export function isDesktopRuntime(): boolean {
  return isElectronDesktopRuntime() || isTauriDesktopRuntime();
}

export function supportsCustomDesktopWindowControls(): boolean {
  if (typeof window === 'undefined') return false;
  if (isTauriDesktopRuntime()) return true;
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  return (
    win.pmusicDesktop?.runtime === 'electron' &&
    typeof win.pmusicDesktop?.minimizeWindow === 'function'
  );
}

export async function setDesktopTitleBarOverlay(opts: {
  color?: string;
  symbolColor?: string;
  height?: number;
}): Promise<void> {
  if (typeof window === 'undefined') return;
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  await win.pmusicDesktop?.setTitleBarOverlay?.(opts);
}

export async function getDesktopTrayPrefs(): Promise<{
  minimizeToTrayOnClose: boolean;
  notifyOnTrackChange: boolean;
} | null> {
  if (typeof window === 'undefined') return null;
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    return tauriInvoke<{
      minimizeToTrayOnClose: boolean;
      notifyOnTrackChange: boolean;
    }>('get_desktop_tray_prefs').catch(() => null);
  }
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  if (!win.pmusicDesktop?.getDesktopTrayPrefs) return null;
  return win.pmusicDesktop.getDesktopTrayPrefs();
}

export async function setDesktopTrayPrefs(patch: {
  minimizeToTrayOnClose?: boolean;
  notifyOnTrackChange?: boolean;
}): Promise<{
  minimizeToTrayOnClose: boolean;
  notifyOnTrackChange: boolean;
} | null> {
  if (typeof window === 'undefined') return null;
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    return tauriInvoke<{
      minimizeToTrayOnClose: boolean;
      notifyOnTrackChange: boolean;
    }>('set_desktop_tray_prefs', { patch }).catch(() => null);
  }
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  if (!win.pmusicDesktop?.setDesktopTrayPrefs) return null;
  return win.pmusicDesktop.setDesktopTrayPrefs(patch);
}

export async function startDesktopOAuthLoopback(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    pmusicDesktop?: ElectronDesktopWindowBridge & {
      getOAuthRedirectUrl?: () => Promise<string>;
    };
  };
  if (win.pmusicDesktop?.getOAuthRedirectUrl) {
    try {
      const url = await win.pmusicDesktop.getOAuthRedirectUrl();
      if (typeof url === 'string' && url.length > 0) return url;
    } catch {
      // fall through
    }
  }
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    try {
      const url = await tauriInvoke<string>('start_oauth_loopback');
      if (typeof url === 'string' && url.length > 0) return url;
    } catch {
      return null;
    }
  }
  return null;
}

export async function consumeDesktopPendingAuthCallback(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    pmusicDesktop?: ElectronDesktopWindowBridge & {
      consumePendingAuthCallback?: () => Promise<string | null>;
    };
  };
  if (win.pmusicDesktop?.consumePendingAuthCallback) {
    return win.pmusicDesktop.consumePendingAuthCallback().catch(() => null);
  }
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    return tauriInvoke<string | null>('consume_pending_auth_callback').catch(() => null);
  }
  return null;
}

export async function openExternalUrl(url: string): Promise<void> {
  if (typeof window === 'undefined' || !/^https?:\/\//i.test(url)) return;
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    try {
      await tauriInvoke('open_external_url', { url });
      return;
    } catch {
      // fall through to window.open
    }
  }
  const win = window as unknown as {
    pmusicDesktop?: ElectronDesktopWindowBridge;
    PMusicNative?: { openExternalUrl?: (u: string) => void };
  };
  if (win.pmusicDesktop?.openExternalUrl) {
    await win.pmusicDesktop.openExternalUrl(url);
    return;
  }
  if (win.PMusicNative?.openExternalUrl) {
    try {
      win.PMusicNative.openExternalUrl(url);
      return;
    } catch {
      // fall back to window.open
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function syncAndroidReleaseArtists(payload: {
  enabled: boolean;
  artists: Array<{ name: string; artistId?: string }>;
  seenIds: string[];
}): void {
  if (typeof window === 'undefined') return;
  const win = window as unknown as {
    PMusicNative?: {
      syncFavoriteArtistsForReleases?: (json: string) => void;
    };
  };
  try {
    win.PMusicNative?.syncFavoriteArtistsForReleases?.(JSON.stringify(payload));
  } catch {
    // ignore non-Android platforms
  }
}

export function clearNativeAppNotifications(): void {
  if (typeof window === 'undefined') return;
  const win = window as unknown as {
    PMusicNative?: {
      clearAppNotifications?: () => void;
    };
  };
  try {
    win.PMusicNative?.clearAppNotifications?.();
  } catch {
    // ignore non-Android platforms
  }
}

export function showNativeReleaseNotification(
  title: string,
  body: string,
  trackId?: string,
  meta?: { artist?: string; albumId?: string; coverUrl?: string }
): void {
  if (typeof window === 'undefined') return;
  const win = window as unknown as {
    pmusicDesktop?: ElectronDesktopWindowBridge;
    PMusicNative?: {
      showReleaseNotificationDetailed?: (
        title: string,
        artist: string,
        trackId: string,
        albumId: string,
        coverUrl: string
      ) => void;
      showReleaseNotification?: (t: string, b: string, tid: string) => void;
    };
  };
  if (win.PMusicNative?.showReleaseNotificationDetailed) {
    try {
      win.PMusicNative.showReleaseNotificationDetailed(
        title,
        meta?.artist ?? body,
        trackId ?? '',
        meta?.albumId ?? '',
        meta?.coverUrl ?? ''
      );
      return;
    } catch {
      // fall through
    }
  }
  if (win.PMusicNative?.showReleaseNotification) {
    try {
      win.PMusicNative.showReleaseNotification(title, body, trackId ?? '');
      return;
    } catch {
      // fall through
    }
  }
  if (win.pmusicDesktop?.showDesktopNotification) {
    void win.pmusicDesktop.showDesktopNotification(title, body).catch(() => {});
    return;
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, { body });
    } catch {
      // ignore Notification constructor restrictions
    }
  }
}

let androidFullscreenState = false;
const androidFsListeners = new Set<(isFs: boolean) => void>();

export async function toggleRealFullscreen(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    return Boolean(await tauriInvoke<boolean>('toggle_fullscreen').catch(() => false));
  }
  const win = window as unknown as {
    pmusicDesktop?: ElectronDesktopWindowBridge;
    PMusicNative?: { setImmersiveFullscreen?: (enabled: boolean) => void };
  };
  if (win.pmusicDesktop?.toggleFullscreen) {
    return win.pmusicDesktop.toggleFullscreen();
  }
  if (win.PMusicNative?.setImmersiveFullscreen) {
    androidFullscreenState = !androidFullscreenState;
    try {
      win.PMusicNative.setImmersiveFullscreen(androidFullscreenState);
    } catch {
      // ignore native toggle error
    }
    for (const cb of androidFsListeners) cb(androidFullscreenState);
    return androidFullscreenState;
  }
  if (typeof document !== 'undefined') {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.();
        return false;
      }
      if (typeof document.documentElement?.requestFullscreen === 'function') {
        await document.documentElement.requestFullscreen();
        return Boolean(document.fullscreenElement);
      }
    } catch {
      return Boolean(document.fullscreenElement);
    }
  }
  return false;
}

export async function exitRealFullscreen(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const currentlyFs = await getRealFullscreen();
  if (!currentlyFs) return false;
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    await tauriInvoke<boolean>('toggle_fullscreen').catch(() => false);
    return false;
  }
  const win = window as unknown as {
    pmusicDesktop?: ElectronDesktopWindowBridge;
    PMusicNative?: { setImmersiveFullscreen?: (enabled: boolean) => void };
  };
  if (win.pmusicDesktop?.toggleFullscreen) {
    await win.pmusicDesktop.toggleFullscreen().catch(() => false);
    return false;
  }
  if (win.PMusicNative?.setImmersiveFullscreen) {
    androidFullscreenState = false;
    try {
      win.PMusicNative.setImmersiveFullscreen(false);
    } catch {
      // ignore native toggle error
    }
    for (const cb of androidFsListeners) cb(false);
    return false;
  }
  if (typeof document !== 'undefined' && document.fullscreenElement) {
    try {
      await document.exitFullscreen?.();
    } catch {
      // ignore web exitFullscreen error
    }
  }
  return false;
}

export async function getRealFullscreen(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    return Boolean(await tauriInvoke<boolean>('get_fullscreen').catch(() => false));
  }
  const win = window as unknown as {
    pmusicDesktop?: ElectronDesktopWindowBridge;
    PMusicNative?: { setImmersiveFullscreen?: (enabled: boolean) => void };
  };
  if (win.pmusicDesktop?.getFullscreen) {
    return win.pmusicDesktop.getFullscreen();
  }
  if (win.PMusicNative?.setImmersiveFullscreen) {
    return androidFullscreenState;
  }
  if (typeof document !== 'undefined') {
    return Boolean(document.fullscreenElement);
  }
  return false;
}

export function onRealFullscreenChange(cb: (isFs: boolean) => void): Unsubscribe {
  if (typeof window === 'undefined') return () => {};
  const win = window as unknown as {
    pmusicDesktop?: ElectronDesktopWindowBridge;
    PMusicNative?: { setImmersiveFullscreen?: (enabled: boolean) => void };
  };
  if (win.pmusicDesktop?.onFullscreenChange) {
    return win.pmusicDesktop.onFullscreenChange(cb);
  }
  if (win.PMusicNative?.setImmersiveFullscreen) {
    androidFsListeners.add(cb);
    return () => {
      androidFsListeners.delete(cb);
    };
  }
  if (typeof document !== 'undefined') {
    const handler = () => cb(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }
  return () => {};
}

export function supportsDesktopMiniPlayer(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  return win.pmusicDesktop?.runtime === 'electron' && Boolean(win.pmusicDesktop?.toggleMiniPlayer);
}

export async function getDesktopMiniPlayerState(): Promise<DesktopMiniPlayerState | null> {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  if (!win.pmusicDesktop?.getMiniPlayerState) return null;
  return win.pmusicDesktop.getMiniPlayerState();
}

export async function toggleDesktopMiniPlayer(): Promise<DesktopMiniPlayerState | null> {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  if (!win.pmusicDesktop?.toggleMiniPlayer) return null;
  return win.pmusicDesktop.toggleMiniPlayer();
}

export async function updateDesktopMiniPlayer(payload: DesktopMiniPlayerPayload): Promise<void> {
  if (typeof window === 'undefined') return;
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  await win.pmusicDesktop?.updateMiniPlayer?.(payload);
}

export function onDesktopMiniPlayerOpenChanged(cb: (open: boolean) => void): Unsubscribe {
  if (typeof window === 'undefined') return () => {};
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  if (!win.pmusicDesktop?.onMiniPlayerOpenChanged) return () => {};
  return win.pmusicDesktop.onMiniPlayerOpenChanged(cb);
}

export async function minimizeDesktopWindow(): Promise<void> {
  if (typeof window === 'undefined') return;
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    await tauriInvoke('window_minimize').catch(() => undefined);
    return;
  }
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  await win.pmusicDesktop?.minimizeWindow?.();
}

export async function toggleMaximizeDesktopWindow(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    return Boolean(await tauriInvoke<boolean>('window_toggle_maximize').catch(() => false));
  }
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  return (await win.pmusicDesktop?.toggleMaximizeWindow?.()) ?? false;
}

export async function closeDesktopWindow(): Promise<void> {
  if (typeof window === 'undefined') return;
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    await tauriInvoke('window_close').catch(() => undefined);
    return;
  }
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  await win.pmusicDesktop?.closeWindow?.();
}

export async function isDesktopWindowMaximized(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    return Boolean(await tauriInvoke<boolean>('window_is_maximized').catch(() => false));
  }
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  return (await win.pmusicDesktop?.isWindowMaximized?.()) ?? false;
}

export async function downloadTauriUpdateNative(
  url: string,
  version: string
): Promise<string | null> {
  if (typeof window === 'undefined' || !url) return null;
  const tauriInvoke = getTauriInvoke();
  if (!tauriInvoke) return null;
  try {
    const path = await tauriInvoke<string>('download_tauri_update', { url, version });
    return typeof path === 'string' && path.trim().length > 0 ? path.trim() : null;
  } catch {
    return null;
  }
}

export async function launchTauriInstallerAndExit(installerPath: string): Promise<boolean> {
  if (typeof window === 'undefined' || !installerPath) return false;
  const tauriInvoke = getTauriInvoke();
  if (!tauriInvoke) return false;
  try {
    return Boolean(await tauriInvoke<boolean>('launch_installer_and_exit', { installerPath }));
  } catch {
    return false;
  }
}

export function onTauriWindowRestored(cb: () => void): Unsubscribe {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb();
  window.addEventListener('pmusic:window-restored', handler);
  window.addEventListener('focus', handler);
  return () => {
    window.removeEventListener('pmusic:window-restored', handler);
    window.removeEventListener('focus', handler);
  };
}

export async function readDesktopPrefsFile(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  if (win.pmusicDesktop?.readPrefsFile) {
    return win.pmusicDesktop.readPrefsFile();
  }
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    return tauriInvoke<string | null>('read_prefs_file').catch(() => null);
  }
  return null;
}

export async function writeDesktopPrefsFile(jsonText: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  if (win.pmusicDesktop?.writePrefsFile) {
    await win.pmusicDesktop.writePrefsFile(jsonText);
    return;
  }
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    await tauriInvoke('write_prefs_file', { jsonText }).catch(() => {});
  }
}

export async function readDesktopVaultItem(key: string): Promise<string | null> {
  if (typeof window === 'undefined' || !key) return null;
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  if (win.pmusicDesktop?.vaultGet) {
    return win.pmusicDesktop.vaultGet(key).catch(() => null);
  }
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    return tauriInvoke<string | null>('vault_get', { key }).catch(() => null);
  }
  return null;
}

export async function writeDesktopVaultItem(key: string, value: string): Promise<void> {
  if (typeof window === 'undefined' || !key) return;
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  if (win.pmusicDesktop?.vaultSet) {
    await win.pmusicDesktop.vaultSet(key, value).catch(() => {});
    return;
  }
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    await tauriInvoke('vault_set', { key, value }).catch(() => {});
  }
}

export async function clearDesktopAuthState(): Promise<void> {
  if (typeof window === 'undefined') return;
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  if (win.pmusicDesktop?.clearAuthState) {
    await win.pmusicDesktop.clearAuthState();
    return;
  }
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    await tauriInvoke('clear_auth_state').catch(() => {});
  }
}

export function onDesktopWindowMaximizedChanged(cb: (maximized: boolean) => void): Unsubscribe {
  if (typeof window === 'undefined') return () => {};
  if (isTauriDesktopRuntime()) {
    const onResize = () => {
      void isDesktopWindowMaximized().then((m) => cb(m));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }
  const win = window as unknown as { pmusicDesktop?: ElectronDesktopWindowBridge };
  if (!win.pmusicDesktop?.onWindowMaximizedChanged) return () => {};
  return win.pmusicDesktop.onWindowMaximizedChanged(cb);
}

const OFFLINE_IDB_NAME = 'pmusic_offline_audio_v1';
const OFFLINE_IDB_STORE = 'audio_blobs';

function openOfflineAudioDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(OFFLINE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OFFLINE_IDB_STORE)) {
          db.createObjectStore(OFFLINE_IDB_STORE, { keyPath: 'trackId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const nativeOfflineTrackIds = new Set<string>();
let nativeOfflineLoaded = false;

export function isAndroidAppAssetsHost(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.location?.hostname === 'appassets.pmusic.local'
  );
}

export async function downloadNativeAndroidOffline(
  trackId: string,
  sourceUrl: string
): Promise<{ sizeBytes: number; mimeType: string } | null> {
  if (!isAndroidAppAssetsHost() || !sourceUrl) return null;
  try {
    const endpoint = `https://appassets.pmusic.local/api/offline/download?trackId=${encodeURIComponent(trackId)}&sourceUrl=${encodeURIComponent(sourceUrl)}`;
    const res = await fetch(endpoint, { method: 'GET' });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      sizeBytes?: number;
      mimeType?: string;
    };
    if (!data?.ok || typeof data.sizeBytes !== 'number' || data.sizeBytes < 32_768) {
      return null;
    }
    nativeOfflineTrackIds.add(trackId);
    nativeOfflineLoaded = true;
    return {
      sizeBytes: data.sizeBytes,
      mimeType: data.mimeType || 'audio/mp4',
    };
  } catch {
    return null;
  }
}

class BrowserOfflineStorageBridge implements IOfflineStorageBridge {
  private static readonly MAX_ACTIVE_AUDIO_BLOB_URLS = 3;
  private readonly memoryStore = new Map<string, StoredOfflineBlobRecord>();
  private readonly objectUrls = new Map<string, string>();
  private readonly indexStorageKey = 'pmusic.offline.entries';
  private readonly prefs: IPreferencesStorageBridge;
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  public constructor(prefs: IPreferencesStorageBridge) {
    this.prefs = prefs;
  }

  private putObjectUrl(trackId: string, url: string): void {
    const existing = this.objectUrls.get(trackId);
    if (existing && existing !== url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(existing);
      } catch {
        // ignore
      }
    }
    this.objectUrls.delete(trackId);
    this.objectUrls.set(trackId, url);
    while (this.objectUrls.size > BrowserOfflineStorageBridge.MAX_ACTIVE_AUDIO_BLOB_URLS) {
      const oldest = this.objectUrls.entries().next().value as [string, string] | undefined;
      if (!oldest) break;
      const [oldestId, oldestUrl] = oldest;
      this.objectUrls.delete(oldestId);
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(oldestUrl);
        } catch {
          // ignore
        }
      }
    }
  }

  public trimMemoryCache(keepTrackIds?: Iterable<string>): void {
    const keep = new Set<string>(keepTrackIds ?? []);
    if (typeof indexedDB !== 'undefined') {
      for (const id of Array.from(this.memoryStore.keys())) {
        if (!keep.has(id)) {
          this.memoryStore.delete(id);
        }
      }
    }
    for (const [id, url] of Array.from(this.objectUrls.entries())) {
      if (!keep.has(id)) {
        this.objectUrls.delete(id);
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          try {
            URL.revokeObjectURL(url);
          } catch {
            // ignore
          }
        }
      }
    }
  }

  private getDb(): Promise<IDBDatabase | null> {
    if (!this.dbPromise) {
      this.dbPromise = openOfflineAudioDb();
    }
    return this.dbPromise;
  }

  private async idbPut(record: StoredOfflineBlobRecord): Promise<boolean> {
    const db = await this.getDb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
        tx.objectStore(OFFLINE_IDB_STORE).put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }

  private async idbGet(trackId: string): Promise<StoredOfflineBlobRecord | null> {
    const db = await this.getDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(OFFLINE_IDB_STORE, 'readonly');
        const req = tx.objectStore(OFFLINE_IDB_STORE).get(trackId);
        req.onsuccess = () => resolve((req.result as StoredOfflineBlobRecord | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private async idbDelete(trackId: string): Promise<void> {
    const db = await this.getDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
        tx.objectStore(OFFLINE_IDB_STORE).delete(trackId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  private async idbClear(): Promise<void> {
    const db = await this.getDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
        tx.objectStore(OFFLINE_IDB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  private async idbListKeys(): Promise<string[] | null> {
    const db = await this.getDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(OFFLINE_IDB_STORE, 'readonly');
        const req = tx.objectStore(OFFLINE_IDB_STORE).getAllKeys();
        req.onsuccess = () => {
          const keys = Array.isArray(req.result) ? req.result : [];
          resolve(keys.filter((k): k is string => typeof k === 'string' && k.length > 0));
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async saveAudio(
    trackId: string,
    data: ArrayBuffer,
    mimeType = 'audio/mp4'
  ): Promise<OfflineAudioSaveResult> {
    const sizeBytes = data.byteLength;
    const record: StoredOfflineBlobRecord = {
      trackId,
      mimeType,
      sizeBytes,
      data,
    };
    const storedInIdb = await this.idbPut(record);
    if (storedInIdb) {
      this.memoryStore.delete(trackId);
    } else {
      this.memoryStore.set(trackId, record);
    }

    let uri = `/api/stream/${encodeURIComponent(trackId)}?offline=1`;
    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const blob = new Blob([data], { type: mimeType });
      uri = URL.createObjectURL(blob);
      this.putObjectUrl(trackId, uri);
    }

    const entries = await this.listOfflineIds();
    const filtered = entries.filter((e) => e.trackId !== trackId);
    filtered.push({ trackId, sizeBytes });
    await this.prefs.setItem(this.indexStorageKey, JSON.stringify(filtered));

    return { uri, sizeBytes };
  }

  public async getAudioUrl(trackId: string): Promise<string | null> {
    if (isAndroidAppAssetsHost()) {
      if (!nativeOfflineLoaded && !nativeOfflineTrackIds.has(trackId)) {
        await this.listOfflineIds();
      }
      if (nativeOfflineTrackIds.has(trackId)) {
        const nativeBridge = (
          window as unknown as { PMusicNative?: { getStreamBaseUrl?: () => string } }
        ).PMusicNative;
        const nativeBase = nativeBridge?.getStreamBaseUrl?.();
        if (typeof nativeBase === 'string' && nativeBase.startsWith('http://127.0.0.1:')) {
          return `${nativeBase}/api/offline/audio/${encodeURIComponent(trackId)}`;
        }
      }
    }

    const cachedUrl = this.objectUrls.get(trackId);
    if (cachedUrl) {
      this.objectUrls.delete(trackId);
      this.objectUrls.set(trackId, cachedUrl);
      return cachedUrl;
    }

    const record = this.memoryStore.get(trackId) ?? (await this.idbGet(trackId));
    if (record && record.data && record.data.byteLength > 0) {
      if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const blobUrl = URL.createObjectURL(
          new Blob([record.data], { type: record.mimeType || 'audio/mp4' })
        );
        this.putObjectUrl(trackId, blobUrl);
        return blobUrl;
      }
      return `/api/stream/${encodeURIComponent(trackId)}?offline=1`;
    }
    return null;
  }

  public async deleteAudio(trackId: string): Promise<void> {
    if (isAndroidAppAssetsHost()) {
      nativeOfflineTrackIds.delete(trackId);
      try {
        await fetch(
          `https://appassets.pmusic.local/api/offline/delete?trackId=${encodeURIComponent(trackId)}`
        );
      } catch {
        // ignore native delete failure
      }
    }
    this.memoryStore.delete(trackId);
    await this.idbDelete(trackId);
    const existingUrl = this.objectUrls.get(trackId);
    if (existingUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(existingUrl);
    }
    this.objectUrls.delete(trackId);

    const entries = await this.listOfflineIds();
    const filtered = entries.filter((e) => e.trackId !== trackId);
    await this.prefs.setItem(this.indexStorageKey, JSON.stringify(filtered));
  }

  public async listOfflineIds(): Promise<OfflineAudioEntry[]> {
    const nativeEntries: OfflineAudioEntry[] = [];
    if (isAndroidAppAssetsHost()) {
      try {
        const res = await fetch('https://appassets.pmusic.local/api/offline/list');
        if (res.ok) {
          const rows = (await res.json()) as Array<{
            trackId?: string;
            sizeBytes?: number;
          }>;
          if (Array.isArray(rows)) {
            nativeOfflineTrackIds.clear();
            for (const row of rows) {
              if (row?.trackId && typeof row.sizeBytes === 'number' && row.sizeBytes >= 32_768) {
                nativeOfflineTrackIds.add(row.trackId);
                nativeEntries.push({ trackId: row.trackId, sizeBytes: row.sizeBytes });
              }
            }
            nativeOfflineLoaded = true;
          }
        }
      } catch {
        // ignore native offline list fetch failure
      }
    }

    const [idbKeys, rawIndex] = await Promise.all([
      this.idbListKeys(),
      this.prefs.getItem(this.indexStorageKey).catch(() => null),
    ]);
    const indexedSizes = new Map<string, number>();
    if (rawIndex) {
      try {
        const parsed = JSON.parse(rawIndex);
        if (Array.isArray(parsed)) {
          for (const item of parsed as OfflineAudioEntry[]) {
            if (item?.trackId && typeof item.sizeBytes === 'number' && item.sizeBytes > 0) {
              indexedSizes.set(item.trackId, item.sizeBytes);
            }
          }
        }
      } catch {
        // ignore malformed index
      }
    }

    if (idbKeys !== null || nativeEntries.length > 0) {
      const map = new Map<string, OfflineAudioEntry>();
      for (const ne of nativeEntries) {
        map.set(ne.trackId, ne);
      }
      for (const trackId of idbKeys ?? []) {
        if (map.has(trackId)) continue;
        const memSize = this.memoryStore.get(trackId)?.sizeBytes ?? 0;
        let sizeBytes = memSize > 0 ? memSize : (indexedSizes.get(trackId) ?? 0);
        if (sizeBytes <= 0) {
          // One-time size backfill for legacy IDB rows not yet in prefs index
          const rec = await this.idbGet(trackId);
          sizeBytes = rec?.sizeBytes ?? 0;
        }
        if (sizeBytes > 0) {
          map.set(trackId, { trackId, sizeBytes });
        }
      }
      for (const [id, rec] of this.memoryStore.entries()) {
        if (!map.has(id) && rec.sizeBytes > 0) {
          map.set(id, { trackId: id, sizeBytes: rec.sizeBytes });
        }
      }
      const combined = Array.from(map.values());
      await this.prefs.setItem(this.indexStorageKey, JSON.stringify(combined));
      return combined;
    }

    if (!rawIndex) {
      return Array.from(this.memoryStore.values()).map((r) => ({
        trackId: r.trackId,
        sizeBytes: r.sizeBytes,
      }));
    }
    try {
      const parsed = JSON.parse(rawIndex);
      return Array.isArray(parsed) ? (parsed as OfflineAudioEntry[]) : [];
    } catch {
      return [];
    }
  }

  public async clearAll(): Promise<void> {
    if (isAndroidAppAssetsHost()) {
      nativeOfflineTrackIds.clear();
      try {
        await fetch('https://appassets.pmusic.local/api/offline/clear');
      } catch {
        // ignore
      }
    }
    this.memoryStore.clear();
    await this.idbClear();
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const u of this.objectUrls.values()) {
        URL.revokeObjectURL(u);
      }
    }
    this.objectUrls.clear();
    await this.prefs.removeItem(this.indexStorageKey);
  }
}

export function createPlatformBridge(): IPlatformBridge {
  const win = typeof window !== 'undefined' ? (window as unknown as {
    pmusicDesktop?: ElectronDesktopWindowBridge;
    Capacitor?: { isNativePlatform?: () => boolean };
  }) : undefined;

  const desktopBridge = win?.pmusicDesktop;
  const isElectron = Boolean(desktopBridge);
  const isTauri = isTauriDesktopRuntime();
  const isAndroid = Boolean(win?.Capacitor?.isNativePlatform?.());

  const runtime: PlatformRuntime = isElectron || isTauri
    ? 'electron'
    : isAndroid
      ? 'android'
      : 'web';

  const preferencesStorage = createElectronVaultPreferencesStorage(
    createIdbBackedPreferencesStorage(createDefaultPreferencesStorage()),
    desktopBridge
  );
  const offlineStorage = new BrowserOfflineStorageBridge(preferencesStorage);

  return {
    runtime,
    offlineStorage,
    preferencesStorage,
    async getApiBaseUrl(): Promise<string> {
      if (desktopBridge?.getApiBaseUrl) {
        return desktopBridge.getApiBaseUrl();
      }
      if (isTauri) {
        return resolveTauriApiBaseUrl();
      }
      return '';
    },
    async getAuthHeaders(): Promise<Record<string, string>> {
      if (desktopBridge?.getAuthHeaders) {
        return desktopBridge.getAuthHeaders();
      }
      return {};
    },
    async buildStreamUrl(videoId: string, quality: AudioStreamQuality = 'high'): Promise<string> {
      const offlineUrl = await offlineStorage.getAudioUrl(videoId);
      if (offlineUrl) return offlineUrl;
      let base = desktopBridge?.getApiBaseUrl
        ? await desktopBridge.getApiBaseUrl()
        : isTauri
          ? await resolveTauriApiBaseUrl()
          : '';
      if (!base && typeof window !== 'undefined') {
        const nativeBridge = (window as unknown as { PMusicNative?: { getStreamBaseUrl?: () => string } }).PMusicNative;
        const nativeBase = nativeBridge?.getStreamBaseUrl?.();
        if (typeof nativeBase === 'string' && nativeBase.startsWith('http://127.0.0.1:')) {
          base = nativeBase;
        }
      }
      const authHeaders = desktopBridge?.getAuthHeaders ? await desktopBridge.getAuthHeaders() : {};
      const token = authHeaders['X-PMusic-Token'] ?? authHeaders['x-pmusic-token'];
      const tokenQuery = token ? `&token=${encodeURIComponent(token)}` : '';
      return `${base.replace(/\/+$/, '')}/api/stream/${encodeURIComponent(videoId)}?quality=${quality}${tokenQuery}`;
    },
    async nativeFetch(url: string, init?: NativeFetchRequest): Promise<NativeFetchResponse> {
      const res = await fetch(url, {
        method: init?.method ?? 'GET',
        headers: init?.headers,
        body: init?.body,
        signal: init?.signal,
      });
      const headers: Record<string, string> = {};
      res.headers.forEach((v, k) => {
        headers[k] = v;
      });
      const text = await res.text();
      return {
        status: res.status,
        headers,
        text,
        url: res.url,
      };
    },
    async updateDiscordPresence(state: DiscordPresenceState): Promise<void> {
      if (desktopBridge?.updateDiscordPresence) {
        await desktopBridge.updateDiscordPresence(state);
      }
    },
    async configureDiscordRpc(clientId: string): Promise<DiscordRpcStatus> {
      if (desktopBridge?.configureDiscordRpc) {
        return desktopBridge.configureDiscordRpc(clientId);
      }
      return {
        connected: false,
        status: 'web_only',
        clientId,
      };
    },
    async reconnectDiscordRpc(): Promise<DiscordRpcStatus> {
      if (desktopBridge?.reconnectDiscordRpc) {
        return desktopBridge.reconnectDiscordRpc();
      }
      return {
        connected: false,
        status: 'web_only',
        clientId: '',
      };
    },
    async getDiscordRpcStatus(): Promise<DiscordRpcStatus> {
      if (desktopBridge?.getDiscordRpcStatus) {
        return desktopBridge.getDiscordRpcStatus();
      }
      return {
        connected: false,
        status: 'web_only',
        clientId: '',
      };
    },
    async updateNativeMediaSession(state: NativeMediaSessionState): Promise<void> {
      if (desktopBridge?.updateMediaSession) {
        await desktopBridge.updateMediaSession(state);
      }
      const tauriInvoke = getTauriInvoke();
      if (tauriInvoke) {
        void tauriInvoke('update_media_session', {
          payload: {
            title: state.track?.title ?? '',
            artist: state.track?.artists.map((a) => a.name).join(', ') ?? '',
            album: state.track?.album?.name ?? 'pMusic',
            coverUrl: state.track?.thumbnailHighUrl ?? state.track?.thumbnailUrl ?? '',
            isPlaying: state.isPlaying,
            positionSec: Math.max(0, Number(state.positionSec) || 0),
            durationSec: Math.max(0, Number(state.durationSec) || 0),
          },
        }).catch(() => {});
      }
      if (typeof window !== 'undefined') {
        const androidNative = (window as unknown as {
          PMusicNative?: { updateMediaSession?: (json: string) => void };
        }).PMusicNative;
        if (androidNative?.updateMediaSession) {
          try {
            androidNative.updateMediaSession(
              JSON.stringify({
                trackId: state.track?.id ?? '',
                title: state.track?.title ?? 'pMusic',
                artist: state.track?.artists.map((a) => a.name).join(', ') ?? '',
                album: state.track?.album?.name ?? 'pMusic',
                artworkUrl: state.track?.thumbnailHighUrl ?? state.track?.thumbnailUrl ?? '',
                isPlaying: state.isPlaying,
                positionMs: Math.round(state.positionSec * 1000),
                durationMs: Math.round(Math.max(1, state.durationSec) * 1000),
                shuffleEnabled: Boolean(state.shuffleEnabled),
                repeatMode: state.repeatMode ?? 'off',
              })
            );
          } catch {
            // ignore Android native media session bridge errors
          }
        }
      }
    },
    onNativeMediaAction(cb: (action: NativeMediaAction) => void): Unsubscribe {
      const desktopUnsub = desktopBridge?.onMediaShortcut ? desktopBridge.onMediaShortcut(cb) : null;
      if (typeof window === 'undefined') {
        return desktopUnsub ?? (() => {});
      }
      const win = window as unknown as {
        __pmusicMediaActionListeners?: Set<(action: NativeMediaAction) => void>;
        __pmusicNativeMediaAction?: (type: string, seekTimeSec?: number) => void;
      };
      if (!win.__pmusicMediaActionListeners) {
        win.__pmusicMediaActionListeners = new Set();
      }
      win.__pmusicMediaActionListeners.add(cb);
      win.__pmusicNativeMediaAction = (type: string, seekTimeSec?: number) => {
        const action: NativeMediaAction = {
          type: (type as NativeMediaAction['type']) || 'toggle',
          ...(typeof seekTimeSec === 'number' && seekTimeSec >= 0 ? { seekTimeSec } : {}),
        };
        for (const listener of win.__pmusicMediaActionListeners ?? []) {
          listener(action);
        }
      };
      return () => {
        desktopUnsub?.();
        win.__pmusicMediaActionListeners?.delete(cb);
      };
    },
  };
}

export const defaultPlatformBridge = createPlatformBridge();

export function trimOfflineAudioMemory(keepTrackIds?: Iterable<string>): void {
  const storage = defaultPlatformBridge.offlineStorage as unknown as {
    trimMemoryCache?: (ids?: Iterable<string>) => void;
  };
  storage?.trimMemoryCache?.(keepTrackIds);
}

function isResilientFetchNetworkError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return false;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err ?? '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('network request failed') ||
    msg.includes('fetch')
  );
}

const CLOUD_SUPABASE_PROXY_BASE = 'https://pmusic-olive.vercel.app';
let preferCloudSupabaseProxyUntilMs = 0;

/**
 * Wrapper resiliente de `fetch` para clientes Supabase:
 * 1) Intenta fetch directo (rápido sin esperas cuando Cloudflare/Supabase es accesible).
 * 2) En escritorio, si falla por red/CORS, intenta el sidecar local `/api/supabase-proxy`.
 * 3) Como red de seguridad multiplataforma (PC, Android y Web), si también falla o estamos en
 *    móvil/navegador con bloqueo ISP/firewall a Cloudflare Supabase, reintenta por el relay
 *    de Vercel `/api/supabase-proxy` y lo memoriza 5 min para no bloquear llamadas seguidas.
 */
export function createResilientSupabaseFetch(): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const isSupabaseTarget = /^https:\/\/[a-z0-9-]+\.supabase\.co\b/i.test(rawUrl);

    const clonedReq =
      typeof Request !== 'undefined' && input instanceof Request && !init?.body
        ? input.clone()
        : null;

    const buildForwardPayload = async () => {
      const supabaseHeaders = new Headers();
      if (clonedReq) {
        clonedReq.headers.forEach((v, k) => supabaseHeaders.set(k, v));
      }
      if (init?.headers) {
        new Headers(init.headers).forEach((v, k) => supabaseHeaders.set(k, v));
      }
      const method = (init?.method ?? (clonedReq ? clonedReq.method : 'GET')).toUpperCase();
      let bodyToSend: BodyInit | undefined = init?.body ?? undefined;
      if (bodyToSend === undefined && clonedReq && method !== 'GET' && method !== 'HEAD') {
        const buf = await clonedReq.arrayBuffer().catch(() => new ArrayBuffer(0));
        if (buf.byteLength > 0) bodyToSend = buf;
      }
      return { supabaseHeaders, method, bodyToSend };
    };

    const callCloudRelay = async (
      supabaseHeaders: Headers,
      method: string,
      bodyToSend: BodyInit | undefined
    ): Promise<Response> => {
      const cloudUrl = `${CLOUD_SUPABASE_PROXY_BASE}/api/supabase-proxy?target=${encodeURIComponent(rawUrl)}`;
      return fetch(cloudUrl, {
        method,
        headers: supabaseHeaders,
        body: bodyToSend,
        signal: init?.signal,
      });
    };

    if (isSupabaseTarget && Date.now() < preferCloudSupabaseProxyUntilMs) {
      try {
        const { supabaseHeaders, method, bodyToSend } = await buildForwardPayload();
        const relayRes = await callCloudRelay(supabaseHeaders, method, bodyToSend);
        if (relayRes.status !== 502) {
          return relayRes;
        }
      } catch {
        // Cloud relay cache expired or transient glitch; fall back to normal direct attempt below
        preferCloudSupabaseProxyUntilMs = 0;
      }
    }

    let directErr: unknown = null;
    try {
      return await fetch(input, init);
    } catch (err) {
      directErr = err;
    }

    if (!isResilientFetchNetworkError(directErr) || !isSupabaseTarget) {
      throw directErr;
    }

    const { supabaseHeaders, method, bodyToSend } = await buildForwardPayload();

    if (isDesktopRuntime()) {
      try {
        const [baseUrl, bridgeHeaders] = await Promise.all([
          defaultPlatformBridge.getApiBaseUrl(),
          defaultPlatformBridge.getAuthHeaders(),
        ]);
        if (baseUrl && /^https?:\/\//i.test(baseUrl)) {
          const desktopHeaders = new Headers(supabaseHeaders);
          for (const [hk, hv] of Object.entries(bridgeHeaders)) {
            desktopHeaders.set(hk, hv);
          }
          const proxyUrl = `${baseUrl}/api/supabase-proxy?target=${encodeURIComponent(rawUrl)}`;
          const localRes = await fetch(proxyUrl, {
            method,
            headers: desktopHeaders,
            body: bodyToSend,
            signal: init?.signal,
          });
          if (localRes.status !== 502) {
            return localRes;
          }
        }
      } catch {
        // Local sidecar unreachable or also blocked — fall through to Vercel relay
      }
    }

    try {
      const cloudRes = await callCloudRelay(supabaseHeaders, method, bodyToSend);
      if (cloudRes.status !== 502) {
        preferCloudSupabaseProxyUntilMs = Date.now() + 5 * 60 * 1000;
      }
      return cloudRes;
    } catch {
      throw directErr;
    }
  };
}
