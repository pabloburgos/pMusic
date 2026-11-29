import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Database,
  Disc3,
  Download,
  Gamepad2,
  Laptop,
  Lock,
  Palette,
  RefreshCw,
  Settings,
  Sliders,
  Timer,
  Upload,
  X,
} from 'lucide-react';
import {
  USER_EQ_FREQUENCIES_HZ,
  USER_EQ_PRESETS,
  formatDurationSec,
  type AudioDownloadQuality,
} from '@pmusic/core';
import { DEFAULT_DISCORD_CLIENT_ID, usePMusicStore } from '../store/usePMusicStore.ts';
import {
  DEFAULT_GDRIVE_FLAC_FOLDER_ID,
  extractGoogleDriveFolderId,
} from '../services/google-drive-flac.ts';
import {
  PMUSIC_ACCENT_PRESETS,
  PMUSIC_THEMES,
} from '../utils/themes.ts';
import { PMusicSwitch } from './PMusicSwitch.tsx';
import { isElectronDesktopRuntime } from '../platform/web-bridge.ts';
import { APP_VERSION } from '../utils/app-updater.ts';
import { getAutoQualityStatusLabel } from '../utils/network-quality.ts';
import { UserAvatar } from './UserAvatar.tsx';

type SettingsCategoryId =
  | 'apariencia'
  | 'audio'
  | 'dj'
  | 'discord'
  | 'reproduccion'
  | 'cuenta';

const CATEGORIES: ReadonlyArray<{
  id: SettingsCategoryId;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}> = [
  { id: 'apariencia', label: 'Apariencia y Temas', shortLabel: 'Temas', icon: <Palette className="h-4 w-4" /> },
  { id: 'audio', label: 'Audio y EQ', shortLabel: 'Audio', icon: <Sliders className="h-4 w-4" /> },
  { id: 'dj', label: 'Sesión DJ', shortLabel: 'DJ', icon: <Disc3 className="h-4 w-4" /> },
  { id: 'discord', label: 'Discord RPC', shortLabel: 'Discord', icon: <Gamepad2 className="h-4 w-4" /> },
  { id: 'reproduccion', label: 'Reproducción', shortLabel: 'Reprod.', icon: <Timer className="h-4 w-4" /> },
  { id: 'cuenta', label: 'Cuenta y Datos', shortLabel: 'Cuenta', icon: <Database className="h-4 w-4" /> },
];

const SwitchRow: React.FC<{
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  testId?: string;
  onToggle: () => void;
}> = ({ title, description, checked, disabled, testId, onToggle }) => (
  <div
    onClick={() => {
      if (!disabled) onToggle();
    }}
    className={`flex items-center justify-between gap-4 py-3 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}
  >
    <div className="min-w-0 flex-1">
      <div className="text-[13.5px] font-bold leading-snug pm-text-primary">{title}</div>
      <div className="mt-0.5 text-xs leading-snug pm-text-secondary">{description}</div>
    </div>
    <PMusicSwitch
      checked={checked}
      disabled={disabled}
      testId={testId}
      ariaLabel={title}
      onChange={onToggle}
    />
  </div>
);

export const SettingsModal: React.FC = React.memo(() => {
  const settingsOpen = usePMusicStore((s) => s.settingsOpen);
  if (!settingsOpen) return null;
  return <SettingsModalInner />;
});
SettingsModal.displayName = 'SettingsModal';

const SettingsModalInner: React.FC = () => {
  const {
    settingsOpen,
    settingsInitialCategory,
    setSettingsOpen,
    currentTrack,
    positionSec,
    durationSec,
    themeId,
    playerBarStyle,
    accentPreset,
    surfaceStyle,
    liquidGlassMode,
    ambientMotionEnabled,
    alwaysShuffle,
    marqueeTextEnabled,
    skipSameAlbumCoverTransition,
    showRemainingTime,
    visualizerEnabled,
    graphicSaverMode,
    reducedMotionPref,
    lyricsSize,
    lyricsBlurEnabled,
    userEq,
    safeCrossfade,
    playbackRate,
    preservesPitch,
    audioNormalization,
    normalizationTarget,
    stereoBalance,
    monoAudio,
    streamQuality,
    downloadQuality,
    gdriveFlacEnabled,
    gdriveFolderId,
    gdriveApiKey,
    gdriveConnected,
    gdriveSyncing,
    gdriveIndex,
    gdriveLastError,
    autoplayEnabled,
    djMode,
    discordRpcEnabled,
    discordRpcConfig,
    discordRpcStatus,
    sleepTimerMode,
    sleepTimerRemainingSec,
    authState,
    userProfile,
    onlineDevices,
    deviceName,
    offlineEntries,
    wifiOnlyDownloads,
    offlineAutoPlaylistIds,
    playlists,
    sharedPlaylists,
    shareListeningActivity,
    minimizeToTrayOnClose,
    desktopTrackNotifications,
    releaseNotificationsEnabled,
    setDevicesSheetOpen,
    setDeviceName,
    signInWithGoogle,
    setTheme,
    setPlayerBarStyle,
    setAccentPreset,
    setSurfaceStyle,
    setLiquidGlassMode,
    setAmbientMotionEnabled,
    setAlwaysShuffle,
    setMarqueeTextEnabled,
    setSkipSameAlbumCoverTransition,
    setShowRemainingTime,
    setVisualizerEnabled,
    setGraphicSaverMode,
    setReducedMotionPref,
    setLyricsSize,
    setLyricsBlurEnabled,
    setEqEnabled,
    setEqPreset,
    setEqBandGain,
    setSafeCrossfade,
    setPlaybackRate,
    setPreservesPitch,
    setAudioNormalization,
    setNormalizationTarget,
    setStereoBalance,
    setMonoAudio,
    setStreamQuality,
    setDownloadQuality,
    setGdriveConfig,
    connectGoogleDriveFlac,
    syncGoogleDriveFlacIndex,
    disconnectGoogleDriveFlac,
    setAutoplayEnabled,
    toggleDjMode,
    setDjSessionStyle,
    toggleDjFx,
    setDjStemSculpting,
    setDjVocalClashProtection,
    setDjAutoReorder,
    setDiscordRpcEnabled,
    setDiscordRpcConfig,
    reconnectDiscordRpc,
    refreshDiscordRpcStatus,
    setSleepTimer,
    cancelSleepTimer,
    signInSupabase,
    signUpSupabase,
    signOutSupabase,
    updateUserProfile,
    clearOfflineCache,
    removePlaylistOffline,
    setWifiOnlyDownloads,
    setShareListeningActivity,
    setMinimizeToTrayOnClose,
    setDesktopTrackNotifications,
    setReleaseNotificationsEnabled,
    setNotificationsPanelOpen,
    setActiveTab,
    setSocialSubTab,
    exportLibraryJson,
    importLibraryJson,
    showToast,
    activeJamSession,
    activeJamRole,
    homeShelves,
    likedTracks,
    playHistory,
    recommendedQueue,
  } = usePMusicStore();

  const isGuestInJam = Boolean(activeJamSession?.active && activeJamRole === 'guest');

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>('apariencia');
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [deviceNameDraft, setDeviceNameDraft] = useState(deviceName);
  const [clientIdInput, setClientIdInput] = useState(discordRpcConfig.clientId);
  const [profileNameDraft, setProfileNameDraft] = useState(
    userProfile?.displayName ?? authState.displayName ?? ''
  );
  const [profileUsernameDraft, setProfileUsernameDraft] = useState(userProfile?.username ?? '');
  const [profileAvatarDraft, setProfileAvatarDraft] = useState<string>(
    userProfile?.avatarUrl ?? authState.avatarUrl ?? ''
  );
  const [profileSaving, setProfileSaving] = useState(false);
  const [gdriveFolderInput, setGdriveFolderInput] = useState(
    gdriveFolderId || DEFAULT_GDRIVE_FLAC_FOLDER_ID
  );
  const [gdriveApiKeyInput, setGdriveApiKeyInput] = useState(gdriveApiKey);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setGdriveFolderInput(gdriveFolderId || DEFAULT_GDRIVE_FLAC_FOLDER_ID);
  }, [gdriveFolderId]);

  useEffect(() => {
    setGdriveApiKeyInput(gdriveApiKey);
  }, [gdriveApiKey]);

  useEffect(() => {
    setProfileNameDraft(userProfile?.displayName ?? authState.displayName ?? '');
    setProfileUsernameDraft(userProfile?.username ?? '');
    setProfileAvatarDraft(userProfile?.avatarUrl ?? authState.avatarUrl ?? '');
  }, [userProfile?.displayName, userProfile?.username, userProfile?.avatarUrl, authState.displayName, authState.avatarUrl]);

  useEffect(() => {
    setDeviceNameDraft(deviceName);
  }, [deviceName]);

  useEffect(() => {
    setClientIdInput(discordRpcConfig.clientId);
  }, [discordRpcConfig.clientId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncVp = () => setIsMobileViewport(window.innerWidth < 768);
    window.addEventListener('resize', syncVp);
    return () => window.removeEventListener('resize', syncVp);
  }, []);

  useEffect(() => {
    if (settingsOpen) {
      if (settingsInitialCategory) {
        setActiveCategory(
          isMobileViewport && settingsInitialCategory === 'discord'
            ? 'apariencia'
            : settingsInitialCategory
        );
      }
      void refreshDiscordRpcStatus();
    }
  }, [settingsOpen, settingsInitialCategory, isMobileViewport, refreshDiscordRpcStatus]);

  useEffect(() => {
    if (isMobileViewport && activeCategory === 'discord') {
      setActiveCategory('apariencia');
    }
  }, [isMobileViewport, activeCategory]);

  if (!settingsOpen) return null;

  const activeCategoryMeta =
    CATEGORIES.find((c) => c.id === activeCategory) ?? CATEGORIES[0]!;

  const totalOfflineBytes = offlineEntries.reduce((s, e) => s + e.sizeBytes, 0);
  const enabledFx = djMode.enabledTransitions ?? {
    eq_swap: true,
    filter_sweep: true,
    echo_out: true,
  };
  const crossfadePct = Math.round((safeCrossfade.durationSec / 12) * 100);
  const balancePct = Math.round(((stereoBalance + 1) / 2) * 100);

  const statusBadgeText =
    discordRpcStatus.status === 'connected'
      ? `Conectado${discordRpcStatus.username ? ` como ${discordRpcStatus.username}` : ''}`
      : discordRpcStatus.status === 'connecting'
        ? 'Conectando con Discord...'
        : discordRpcStatus.status === 'needs_client_id'
          ? 'Falta Client ID de aplicación Discord'
          : discordRpcStatus.status === 'web_only'
            ? 'Disponible en la app pMusic Windows (.exe)'
            : discordRpcStatus.status === 'disabled'
              ? 'Desactivado'
              : 'Discord no detectado (reintento automático cada 15 s)';

  const handleDownloadPlaylistsList = () => {
    const today = new Date().toISOString().slice(0, 10);
    const lines: string[] = [
      `pMusic · Catálogo completo (${today})`,
      '═'.repeat(60),
      '',
    ];

    // ── 1. Playlists locales ──────────────────────────────────────
    const allPlaylists = [...playlists, ...sharedPlaylists];
    lines.push(`📁 PLAYLISTS (${allPlaylists.length})`);
    lines.push('─'.repeat(40));
    if (allPlaylists.length === 0) {
      lines.push('  (sin playlists)');
    } else {
      allPlaylists.forEach((pl, idx) => {
        lines.push(`${idx + 1}. ${pl.name} · ${pl.tracks.length} canciones`);
        pl.tracks.forEach((t, i) => {
          lines.push(`   ${i + 1}. ${t.artists.map((a) => a.name).join(', ')} – ${t.title}`);
        });
        lines.push('');
      });
    }

    // ── 2. Shelves editoriales (Daily Mix, Discover, etc.) ────────
    const shelves = homeShelves ?? [];
    if (shelves.length > 0) {
      lines.push('');
      lines.push(`🎶 SHELVES EDITORIALES (${shelves.length} listas)`);
      lines.push('─'.repeat(40));
      shelves.forEach((shelf) => {
        const shelfTracks = (shelf as { tracks?: { artists?: { name: string }[]; title?: string }[]; title?: string }).tracks ?? [];
        lines.push(`▸ ${(shelf as { title?: string }).title ?? shelf.kind} · ${shelfTracks.length} canciones`);
        shelfTracks.forEach((t, i) => {
          const artists = t.artists?.map((a) => a.name).join(', ') ?? '';
          lines.push(`   ${i + 1}. ${artists} – ${t.title ?? ''}`);
        });
        lines.push('');
      });
    }

    // ── 3. Canciones que te gustan ────────────────────────────────
    const liked = likedTracks ?? [];
    if (liked.length > 0) {
      lines.push('');
      lines.push(`❤️  CANCIONES QUE TE GUSTAN (${liked.length})`);
      lines.push('─'.repeat(40));
      liked.forEach((lt, i) => {
        const t = (lt as { track?: { artists?: { name: string }[]; title?: string } }).track ?? lt;
        const artists = (t as { artists?: { name: string }[] }).artists?.map((a: { name: string }) => a.name).join(', ') ?? '';
        lines.push(`   ${i + 1}. ${artists} – ${(t as { title?: string }).title ?? ''}`);
      });
      lines.push('');
    }

    // ── 4. Historial reciente (deduplicado) ───────────────────────
    const histSeen = new Set<string>();
    const histUniq: string[] = [];
    (playHistory ?? []).forEach((h) => {
      const t = (h as { track?: { id?: string; artists?: { name: string }[]; title?: string } }).track ?? h;
      const id: string = (t as { id?: string }).id ?? '';
      if (!id || histSeen.has(id)) return;
      histSeen.add(id);
      const artists = (t as { artists?: { name: string }[] }).artists?.map((a: { name: string }) => a.name).join(', ') ?? '';
      histUniq.push(`${artists} – ${(t as { title?: string }).title ?? ''}`);
    });
    if (histUniq.length > 0) {
      lines.push('');
      lines.push(`🕓 HISTORIAL RECIENTE (${histUniq.length} únicas)`);
      lines.push('─'.repeat(40));
      histUniq.forEach((s, i) => lines.push(`   ${i + 1}. ${s}`));
      lines.push('');
    }

    // ── 5. Cola recomendada actual ────────────────────────────────
    const rq = recommendedQueue ?? [];
    if (rq.length > 0) {
      lines.push('');
      lines.push(`🤖 COLA RECOMENDADA ACTUAL (${rq.length})`);
      lines.push('─'.repeat(40));
      rq.forEach((t, i) => {
        const artists = (t as { artists?: { name: string }[] }).artists?.map((a: { name: string }) => a.name).join(', ') ?? '';
        lines.push(`   ${i + 1}. ${artists} – ${(t as { title?: string }).title ?? ''}`);
      });
      lines.push('');
    }

    // ── 6. Catálogo algorítmico ~1000 canciones (deduplicado global) ──
    type MiniTrack = { id?: string; artists?: { name: string }[]; title?: string };
    const catSeen = new Set<string>();
    const catalog: string[] = [];

    const addTrackToCatalog = (t: MiniTrack) => {
      if (!t) return;
      const id = t.id ?? `${t.artists?.[0]?.name ?? ''}::${t.title ?? ''}`;
      if (!id || catSeen.has(id)) return;
      catSeen.add(id);
      const artists = t.artists?.map((a) => a.name).join(', ') ?? '';
      catalog.push(`${artists} – ${t.title ?? ''}`);
    };

    // Prioridad: shelves editoriales → liked → historial → cola
    shelves.forEach((shelf) => {
      ((shelf as { tracks?: MiniTrack[] }).tracks ?? []).forEach(addTrackToCatalog);
    });
    liked.forEach((lt) => {
      addTrackToCatalog(((lt as { track?: MiniTrack }).track ?? lt) as MiniTrack);
    });
    histUniq.slice(0, 500).forEach((s) => {
      // ya añadidos como string; re-buscar en historial original
    });
    (playHistory ?? []).forEach((h) => {
      addTrackToCatalog(((h as { track?: MiniTrack }).track ?? h) as MiniTrack);
    });
    rq.forEach((t) => addTrackToCatalog(t as MiniTrack));
    // también playlists
    allPlaylists.forEach((pl) => pl.tracks.forEach((t) => addTrackToCatalog(t as MiniTrack)));

    const catalog1000 = catalog.slice(0, 1000);
    lines.push('');
    lines.push(`🎵 CATÁLOGO RECOMENDADO (${catalog1000.length} canciones únicas)`);
    lines.push('─'.repeat(40));
    catalog1000.forEach((s, i) => lines.push(`   ${i + 1}. ${s}`));
    lines.push('');
    lines.push('─'.repeat(60));
    lines.push(`Total canciones únicas en catálogo: ${catalog1000.length}`);

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pmusic-catalogo-${today}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Catálogo exportado: ${catalog1000.length} canciones únicas`);
  };

  const handleDownloadJsonBackup = () => {
    const json = exportLibraryJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pmusic-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Copia de seguridad descargada');
  };

  const nativeBridge =
    typeof window !== 'undefined'
      ? (window as unknown as { PMusicNative?: { getAppVersion?: () => string } }).PMusicNative
      : undefined;
  const nativeVersion =
    typeof nativeBridge?.getAppVersion === 'function' ? nativeBridge.getAppVersion() : undefined;
  const platformLabel = nativeBridge
    ? 'Android'
    : isElectronDesktopRuntime()
      ? 'Windows'
      : 'Web';
  const versionSummary =
    nativeVersion && nativeVersion !== APP_VERSION
      ? `v${APP_VERSION} · Nativa v${nativeVersion}`
      : `v${APP_VERSION}`;

  const settingsSections = (
    <>
            {/* 1. APARIENCIA Y TEMAS */}
            {activeCategory === 'apariencia' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xl font-bold pm-text-primary">
                    Apariencia, Cristal y Temas
                  </h3>
                  <p className="text-xs pm-text-secondary">
                    Personaliza al instante el material de la interfaz, la paleta, la barra inferior y el acento visual
                  </p>
                </div>

                {/* Interactive Material Selector FIRST: Full Liquid Glass vs Full Frosted Glass vs Sencillo */}
                <section
                  data-surface="content"
                  className="pm-surface-card space-y-3 rounded-[16px] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold pm-text-primary">
                        Material de la interfaz
                      </div>
                      <p className="text-xs pm-text-secondary">
                        Unifica toda la app en un mismo acabado: cristal líquido, cristal esmerilado o sencillo
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      data-testid="liquid-glass-toggle"
                      aria-checked={liquidGlassMode}
                      aria-label="Modo Liquid Glass integral"
                      onClick={() => setLiquidGlassMode(!liquidGlassMode)}
                      className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition-all ${
                        liquidGlassMode ? 'pm-btn-primary' : 'pm-btn-secondary'
                      }`}
                    >
                      {surfaceStyle === 'liquid-glass'
                        ? 'Full Liquid Glass'
                        : surfaceStyle === 'frosted-glass'
                          ? 'Full Frosted Glass'
                          : 'Sencillo'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <button
                      type="button"
                      data-testid="surface-style-liquid-glass"
                      aria-pressed={surfaceStyle === 'liquid-glass'}
                      onClick={() => setSurfaceStyle('liquid-glass')}
                      className={`pm-surface-card pm-card-lift flex flex-col gap-2 rounded-[14px] p-3.5 text-left ${
                        surfaceStyle === 'liquid-glass' ? 'ring-2 ring-[var(--pm-accent-primary)]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold pm-text-primary">
                          Full Liquid Glass
                        </span>
                        {surfaceStyle === 'liquid-glass' && (
                          <span className="pm-btn-primary inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="relative flex h-11 items-center gap-2 overflow-hidden rounded-lg border border-white/25 bg-gradient-to-br from-white/20 via-sky-500/20 to-purple-500/25 px-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]">
                        <span className="h-5 w-10 rounded-full border border-white/35 bg-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]" />
                        <span className="h-2 flex-1 rounded-full bg-white/35" />
                      </div>
                      <p className="text-[11px] pm-text-secondary">
                        Cristal óptico translúcido con brillos especulares y desenfoque en botones, tarjetas y menús
                      </p>
                    </button>

                    <button
                      type="button"
                      data-testid="surface-style-frosted-glass"
                      aria-pressed={surfaceStyle === 'frosted-glass'}
                      onClick={() => setSurfaceStyle('frosted-glass')}
                      className={`pm-surface-card pm-card-lift flex flex-col gap-2 rounded-[14px] p-3.5 text-left ${
                        surfaceStyle === 'frosted-glass' ? 'ring-2 ring-[var(--pm-accent-primary)]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold pm-text-primary">
                          Full Frosted Glass
                        </span>
                        {surfaceStyle === 'frosted-glass' && (
                          <span className="pm-btn-primary inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="relative flex h-11 items-center gap-2 overflow-hidden rounded-lg border border-white/12 bg-white/10 px-3 backdrop-blur-md">
                        <span className="h-5 w-10 rounded-full border border-white/15 bg-white/15" />
                        <span className="h-2 flex-1 rounded-full bg-white/22" />
                      </div>
                      <p className="text-[11px] pm-text-secondary">
                        Acabado esmerilado mate uniforme sin reflejos brillantes ni bordes luminosos
                      </p>
                    </button>

                    <button
                      type="button"
                      data-testid="surface-style-simple"
                      aria-pressed={surfaceStyle === 'simple'}
                      onClick={() => setSurfaceStyle('simple')}
                      className={`pm-surface-card pm-card-lift flex flex-col gap-2 rounded-[14px] p-3.5 text-left ${
                        surfaceStyle === 'simple' ? 'ring-2 ring-[var(--pm-accent-primary)]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold pm-text-primary">
                          Sencillo
                        </span>
                        {surfaceStyle === 'simple' && (
                          <span className="pm-btn-primary inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="pm-elevated flex h-11 items-center gap-2 rounded-lg border pm-border px-3">
                        <span className="h-5 w-10 rounded-full border pm-border bg-[var(--pm-bg-surface)]" />
                        <span className="h-2 flex-1 rounded-full bg-current opacity-20" />
                      </div>
                      <p className="text-[11px] pm-text-secondary">
                        Superficies sólidas limpias y planas, cero transparencia y máximo rendimiento
                      </p>
                    </button>
                  </div>

                  <div className="border-t pm-border pt-2">
                    <SwitchRow
                      title="Fondo fluido vivo en Reproductor"
                      description="Desplaza y respira el desenfoque de la portada al ritmo de los graves"
                      checked={ambientMotionEnabled}
                      testId="ambient-motion-toggle"
                      onToggle={() => setAmbientMotionEnabled(!ambientMotionEnabled)}
                    />
                  </div>
                </section>

                <div className="space-y-2">
                  <div>
                    <div className="text-sm font-bold pm-text-primary">
                      Temas y personalidad visual
                    </div>
                    <p className="text-xs pm-text-secondary">
                      Paleta cromática, contraste y tipografía editorial para toda la interfaz
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {PMUSIC_THEMES.map((theme) => {
                    const selected = themeId === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        data-testid={`theme-card-${theme.id}`}
                        aria-pressed={selected}
                        onClick={() => setTheme(theme.id)}
                        className={`pm-surface-card pm-card-lift relative flex flex-col justify-between gap-3 rounded-[16px] p-4 text-left ${
                          selected ? 'ring-2 ring-[var(--pm-accent-primary)]' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {theme.swatches.map((hex, i) => (
                              <span
                                key={`${theme.id}-${i}`}
                                className="h-4 w-4 rounded-full border border-black/25 shadow-sm"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          {selected && (
                            <span className="pm-btn-primary inline-flex h-5 w-5 items-center justify-center rounded-full">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="text-[14.5px] font-bold pm-text-primary">
                            {theme.name}
                          </div>
                          <div className="mt-0.5 text-[11px] font-semibold pm-text-tertiary">
                            {theme.fontLabel}
                          </div>
                          <p className="mt-1.5 text-[11.5px] leading-snug pm-text-secondary">
                            {theme.tagline}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                  </div>
                </div>

                {/* Customizable Dock Style (Desktop only) */}
                <section
                  data-surface="content"
                  className="pm-surface-card hidden space-y-3 rounded-[16px] p-4 md:block"
                >
                  <div>
                    <div className="text-sm font-bold pm-text-primary">
                      Estilo de barra inferior (Reproductor PC)
                    </div>
                    <p className="text-xs pm-text-secondary">
                      Elige cómo se presentan los controles y la barra de progreso en escritorio
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      data-testid="dock-style-classic-center"
                      aria-pressed={playerBarStyle === 'classic-center'}
                      onClick={() => setPlayerBarStyle('classic-center')}
                      className={`pm-surface-card pm-card-lift flex flex-col gap-2.5 rounded-[14px] p-3.5 text-left ${
                        playerBarStyle === 'classic-center'
                          ? 'ring-2 ring-[var(--pm-accent-primary)]'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold pm-text-primary">
                          Barra Clásica Central
                        </span>
                        {playerBarStyle === 'classic-center' && (
                          <span className="pm-btn-primary inline-flex h-4 w-4 items-center justify-center rounded-full">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="pm-elevated flex flex-col items-center gap-1.5 rounded-lg border pm-border px-3 py-2">
                        <div className="flex items-center gap-2 opacity-80">
                          <span className="h-1.5 w-1.5 rounded-full bg-current pm-text-tertiary" />
                          <span className="h-2 w-2 rounded-full bg-current pm-text-secondary" />
                          <span className="h-3.5 w-3.5 rounded-full bg-[var(--pm-accent-primary)]" />
                          <span className="h-2 w-2 rounded-full bg-current pm-text-secondary" />
                          <span className="h-1.5 w-1.5 rounded-full bg-current pm-text-tertiary" />
                        </div>
                        <div className="flex w-full items-center gap-1.5">
                          <span className="h-1 w-4 rounded-full pm-text-tertiary bg-current opacity-40" />
                          <div className="h-1 flex-1 overflow-hidden rounded-full bg-current/15">
                            <div className="h-full w-2/5 rounded-full bg-[var(--pm-accent-primary)]" />
                          </div>
                          <span className="h-1 w-4 rounded-full pm-text-tertiary bg-current opacity-40" />
                        </div>
                      </div>
                      <p className="text-[11px] pm-text-secondary">
                        Controles centrados con barra temporal interactiva y tiempos simétricos
                      </p>
                    </button>

                    <button
                      type="button"
                      data-testid="dock-style-ambient-dock"
                      aria-pressed={playerBarStyle === 'ambient-dock'}
                      onClick={() => setPlayerBarStyle('ambient-dock')}
                      className={`pm-surface-card pm-card-lift flex flex-col gap-2.5 rounded-[14px] p-3.5 text-left ${
                        playerBarStyle === 'ambient-dock'
                          ? 'ring-2 ring-[var(--pm-accent-primary)]'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold pm-text-primary">
                          Barra Ambiental Fluida
                        </span>
                        {playerBarStyle === 'ambient-dock' && (
                          <span className="pm-btn-primary inline-flex h-4 w-4 items-center justify-center rounded-full">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="pm-elevated relative flex flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border pm-border px-3 py-2.5">
                        <div
                          className="pointer-events-none absolute inset-y-0 left-0 w-3/5"
                          style={{
                            background:
                              'linear-gradient(90deg, color-mix(in srgb, var(--pm-accent-primary) 28%, transparent) 0%, color-mix(in srgb, var(--pm-accent-primary) 12%, transparent) 78%, transparent 100%)',
                          }}
                        />
                        <div className="relative z-10 flex items-center gap-2">
                          <span className="h-1.5 w-1.5 rounded-full bg-current pm-text-tertiary" />
                          <span className="h-2 w-2 rounded-full bg-current pm-text-secondary" />
                          <span className="h-3.5 w-3.5 rounded-full bg-[var(--pm-accent-primary)]" />
                          <span className="h-2 w-2 rounded-full bg-current pm-text-secondary" />
                          <span className="h-1.5 w-1.5 rounded-full bg-current pm-text-tertiary" />
                        </div>
                        <span className="relative z-10 text-[9px] font-bold pm-text-tertiary">
                          0:23 · 4:18
                        </span>
                      </div>
                      <p className="text-[11px] pm-text-secondary">
                        Degradado suave del color del álbum sin cortes bruscos en toda la cápsula
                      </p>
                    </button>

                    <button
                      type="button"
                      data-testid="dock-style-floating-island"
                      aria-pressed={playerBarStyle === 'floating-island'}
                      onClick={() => setPlayerBarStyle('floating-island')}
                      className={`pm-surface-card pm-card-lift flex flex-col gap-2.5 rounded-[14px] p-3.5 text-left ${
                        playerBarStyle === 'floating-island'
                          ? 'ring-2 ring-[var(--pm-accent-primary)]'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold pm-text-primary">
                          Isla Flotante Frost
                        </span>
                        {playerBarStyle === 'floating-island' && (
                          <span className="pm-btn-primary inline-flex h-4 w-4 items-center justify-center rounded-full">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-center py-1">
                        <div className="pm-elevated relative flex w-4/5 flex-col items-center gap-1 overflow-hidden rounded-full border pm-border px-3 py-2">
                          <div className="flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-current pm-text-secondary" />
                            <span className="h-3.5 w-3.5 rounded-full bg-[var(--pm-accent-primary)]" />
                            <span className="h-2 w-2 rounded-full bg-current pm-text-secondary" />
                          </div>
                          <div className="pointer-events-none absolute inset-x-4 bottom-0 h-[2.5px] rounded-full bg-current/15">
                            <div className="h-full w-1/2 rounded-full bg-[var(--pm-accent-primary)]" />
                          </div>
                        </div>
                      </div>
                      <p className="text-[11px] pm-text-secondary">
                        Cápsula compacta centrada estilo Dynamic Island con línea inferior de progreso
                      </p>
                    </button>

                    <button
                      type="button"
                      data-testid="dock-style-minimal-wave"
                      aria-pressed={playerBarStyle === 'minimal-wave'}
                      onClick={() => setPlayerBarStyle('minimal-wave')}
                      className={`pm-surface-card pm-card-lift flex flex-col gap-2.5 rounded-[14px] p-3.5 text-left ${
                        playerBarStyle === 'minimal-wave'
                          ? 'ring-2 ring-[var(--pm-accent-primary)]'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold pm-text-primary">
                          Minimalista Studio
                        </span>
                        {playerBarStyle === 'minimal-wave' && (
                          <span className="pm-btn-primary inline-flex h-4 w-4 items-center justify-center rounded-full">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="pm-elevated relative flex flex-col items-center justify-center gap-1.5 overflow-hidden rounded-lg border pm-border px-3 py-2.5">
                        <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-current/15">
                          <div className="h-full w-2/3 rounded-r-full bg-[var(--pm-accent-primary)]" />
                        </div>
                        <div className="flex w-full items-center justify-between pt-0.5">
                          <span className="inline-flex items-end gap-0.5">
                            <span className="h-2 w-0.5 rounded-full bg-[var(--pm-accent-primary)]" />
                            <span className="h-3 w-0.5 rounded-full bg-[var(--pm-accent-primary)]" />
                            <span className="h-1.5 w-0.5 rounded-full bg-[var(--pm-accent-primary)]" />
                          </span>
                          <span className="h-3 w-3 rounded-full bg-[var(--pm-accent-primary)]" />
                          <span className="h-1.5 w-6 rounded-full bg-current/25" />
                        </div>
                      </div>
                      <p className="text-[11px] pm-text-secondary">
                        Filamento luminoso superior interactivo e indicador espectral minimalista
                      </p>
                    </button>
                  </div>
                </section>

                {/* Accent Color Swatches */}
                <section
                  data-surface="content"
                  className="pm-surface-card space-y-3 rounded-[16px] p-4"
                >
                  <div>
                    <div className="text-sm font-bold pm-text-primary">
                      Color de acento personalizado
                    </div>
                    <p className="text-xs pm-text-secondary">
                      Personaliza botones principales, indicadores activos y resaltes de navegación
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {PMUSIC_ACCENT_PRESETS.map((preset) => {
                      const active = accentPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`accent-preset-${preset.id}`}
                          aria-pressed={active}
                          onClick={() => setAccentPreset(preset.id)}
                          className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
                            active ? 'pm-btn-primary' : 'pm-btn-secondary'
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-black/25 shadow-sm"
                            style={{ background: preset.swatchHex }}
                          />
                          <span>{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section
                  data-surface="content"
                  className="pm-surface-card divide-y pm-border rounded-[16px] px-4 py-2"
                >
                  <SwitchRow
                    title="Visualizador espectral en vivo"
                    description="Muestra barras animadas reactivas al audio en la vista de canción"
                    checked={visualizerEnabled}
                    onToggle={() => setVisualizerEnabled(!visualizerEnabled)}
                  />
                  <SwitchRow
                    testId="settings-always-shuffle-switch"
                    title="Aleatorio siempre activo"
                    description="Mantiene el modo aleatorio al abrir playlists y colas nuevas"
                    checked={alwaysShuffle}
                    onToggle={() => setAlwaysShuffle(!alwaysShuffle)}
                  />
                  <SwitchRow
                    testId="settings-marquee-switch"
                    title="Texto deslizante si no cabe"
                    description="Desplaza títulos y artistas largos en la barra inferior y el reproductor"
                    checked={marqueeTextEnabled}
                    onToggle={() => setMarqueeTextEnabled(!marqueeTextEnabled)}
                  />
                  <SwitchRow
                    testId="settings-same-album-skip-switch"
                    title="Omitir transición en mismo álbum"
                    description="Deja fija la portada si coincide entre canciones seguidas"
                    checked={skipSameAlbumCoverTransition}
                    onToggle={() => setSkipSameAlbumCoverTransition(!skipSameAlbumCoverTransition)}
                  />
                  <SwitchRow
                    testId="settings-remaining-time-switch"
                    title="Mostrar tiempo restante"
                    description="Cuenta regresiva en lugar de duración total en la barra de tiempo"
                    checked={showRemainingTime}
                    onToggle={() => setShowRemainingTime(!showRemainingTime)}
                  />
                  <SwitchRow
                    title="Modo ahorro gráfico (Reducir transparencias)"
                    description="Sustituye los paneles translúcidos por superficies sólidas opacas"
                    checked={graphicSaverMode}
                    onToggle={() => setGraphicSaverMode(!graphicSaverMode)}
                  />
                  <SwitchRow
                    title="Reducir animaciones"
                    description="Desactiva transiciones y animaciones cinemáticas en toda la app"
                    checked={reducedMotionPref}
                    onToggle={() => setReducedMotionPref(!reducedMotionPref)}
                  />
                </section>
              </div>
            )}

            {/* 2. AUDIO Y EQ */}
            {activeCategory === 'audio' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xl font-bold pm-text-primary">
                    Audio Hi-Fi, Ecualizador y Mezcla
                  </h3>
                  <p className="text-xs pm-text-secondary">
                    Controles acústicos en tiempo real sobre Web Audio API de 64 bits
                  </p>
                </div>

                {isGuestInJam && (
                  <div
                    data-testid="settings-jam-audio-locked"
                    className="flex items-center gap-2.5 rounded-[14px] border border-amber-400/30 bg-amber-500/12 px-4 py-3 text-xs font-semibold text-amber-200"
                  >
                    <Lock className="h-4 w-4 shrink-0" />
                    <span>Solo el jefe de la Jam puede cambiar esto (Ecualizador, Crossfade y Calidad)</span>
                  </div>
                )}

                <div
                  aria-disabled={isGuestInJam || undefined}
                  className={isGuestInJam ? 'pointer-events-none select-none space-y-5 opacity-45' : 'space-y-5'}
                >

                {/* Quality & Normalization */}
                <section
                  data-surface="content"
                  className="pm-surface-card space-y-4 rounded-[16px] p-4"
                >
                  <div className="space-y-2">
                    <div className="text-sm font-bold pm-text-primary">
                      Calidad de streaming
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          { id: 'auto', label: 'Auto' },
                          { id: 'high', label: 'Alta (Máxima)' },
                          { id: 'medium', label: 'Equilibrada' },
                          { id: 'low', label: 'Ahorro datos' },
                        ] as const
                      ).map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          data-testid={`settings-stream-quality-${q.id}`}
                          onClick={() => setStreamQuality(q.id)}
                          className={`rounded-[12px] py-2 text-xs font-bold ${
                            streamQuality === q.id ? 'pm-btn-primary' : 'pm-btn-secondary'
                          }`}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                    <div className="space-y-1 text-[11px] pm-text-secondary">
                      <div>
                        {streamQuality === 'auto'
                          ? 'Se adapta automáticamente a tu señal y prioriza reproducir al instante sin cortes'
                          : streamQuality === 'high'
                            ? 'Hasta Opus 160 kbps · 48 kHz (máximo disponible sin pérdida de rango dinámico)'
                            : streamQuality === 'medium'
                              ? 'AAC ~128 kbps · 44.1 kHz (equilibrio entre fidelidad y datos)'
                              : 'Modo 3G / E · Audio ultraligero (~32–64 kbps), portadas mínimas y sin precargas'}
                      </div>
                      {streamQuality === 'auto' && (
                        <div
                          data-testid="settings-auto-quality-status"
                          className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[10.5px] font-semibold pm-text-primary"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          <span>{getAutoQualityStatusLabel()}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 border-t pm-border pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-bold pm-text-primary">
                        Calidad de descargas
                      </div>
                      <span className="text-[11px] pm-text-secondary">
                        {downloadQuality === 'lossless'
                          ? 'FLAC desde Google Drive (con respaldo Alta)'
                          : downloadQuality === 'high'
                            ? 'Opus ~160 kbps · 48 kHz'
                            : downloadQuality === 'medium'
                              ? 'AAC ~128 kbps · 44.1 kHz'
                              : 'Ahorro ~64 kbps'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          { id: 'lossless', label: 'Sin pérdida (FLAC)' },
                          { id: 'high', label: 'Alta (Máxima)' },
                          { id: 'medium', label: 'Equilibrada' },
                          { id: 'low', label: 'Ahorro datos' },
                        ] as ReadonlyArray<{ id: AudioDownloadQuality; label: string }>
                      ).map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          data-testid={`settings-download-quality-${q.id}`}
                          onClick={() => setDownloadQuality(q.id)}
                          className={`rounded-[12px] py-2 text-xs font-bold ${
                            downloadQuality === q.id ? 'pm-btn-primary' : 'pm-btn-secondary'
                          }`}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                    <SwitchRow
                      title="Descargar solo con Wi-Fi"
                      description="Evita descargas offline automáticas o manuales bajo red móvil"
                      checked={wifiOnlyDownloads}
                      onToggle={() => setWifiOnlyDownloads(!wifiOnlyDownloads)}
                    />
                  </div>

                  {/* Google Drive FLAC / Hi-Res Library Connector */}
                  <div
                    data-testid="settings-gdrive-flac-section"
                    className="space-y-3 border-t pm-border pt-3"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-sm font-bold pm-text-primary">
                          <span>Biblioteca FLAC / Hi-Res en Google Drive</span>
                          {gdriveIndex.length > 0 && (
                            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10.5px] font-bold text-emerald-300">
                              {gdriveIndex.length} FLAC
                            </span>
                          )}
                        </div>
                        <p className="text-xs pm-text-secondary">
                          Más fácil: comparte tu carpeta en Google Drive como <strong>«Cualquier persona con el enlace (Lector)»</strong> y pulsa <strong>Sincronizar carpeta</strong> (o conecta por OAuth). Nombra los archivos «Artista - Título.flac».
                        </p>
                      </div>
                      <PMusicSwitch
                        checked={gdriveFlacEnabled}
                        ariaLabel="Activar biblioteca FLAC en Google Drive"
                        onChange={() => setGdriveConfig({ enabled: !gdriveFlacEnabled })}
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="block text-[11px] font-semibold pm-text-secondary">
                        Enlace o ID de carpeta de Google Drive
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={gdriveFolderInput}
                          onChange={(e) => setGdriveFolderInput(e.target.value)}
                          onBlur={() => setGdriveConfig({ folderUrlOrId: gdriveFolderInput })}
                          placeholder="https://drive.google.com/drive/folders/..."
                          className="pm-input flex-1 px-3 py-2 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const parsed = extractGoogleDriveFolderId(gdriveFolderInput) ?? gdriveFolderInput;
                            setGdriveConfig({ folderUrlOrId: parsed });
                            void syncGoogleDriveFlacIndex();
                          }}
                          disabled={gdriveSyncing}
                          data-testid="settings-gdrive-sync-btn"
                          className="pm-btn-secondary inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[10px] px-3.5 py-2 text-xs font-bold disabled:opacity-60"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${gdriveSyncing ? 'animate-spin' : ''}`} />
                          <span>{gdriveSyncing ? 'Indexando...' : 'Sincronizar carpeta'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="settings-gdrive-connect-btn"
                        onClick={() => {
                          setGdriveConfig({
                            folderUrlOrId: gdriveFolderInput,
                            apiKey: gdriveApiKeyInput,
                          });
                          void connectGoogleDriveFlac();
                        }}
                        className="pm-btn-primary rounded-[10px] px-3.5 py-1.5 text-xs font-bold"
                      >
                        {gdriveConnected ? 'Reconectar Google Drive (OAuth)' : 'Conectar Google Drive (OAuth)'}
                      </button>
                      {gdriveConnected && (
                        <button
                          type="button"
                          onClick={() => void disconnectGoogleDriveFlac()}
                          className="pm-btn-secondary rounded-[10px] px-3 py-1.5 text-xs font-semibold"
                        >
                          Desconectar
                        </button>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold pm-text-secondary">
                        API Key opcional (si la carpeta es pública con lectura por enlace)
                      </label>
                      <input
                        type="password"
                        value={gdriveApiKeyInput}
                        onChange={(e) => setGdriveApiKeyInput(e.target.value)}
                        onBlur={() => setGdriveConfig({ apiKey: gdriveApiKeyInput })}
                        placeholder="AIza... (opcional si ya conectaste por OAuth)"
                        className="pm-input w-full px-3 py-1.5 text-xs"
                      />
                    </div>

                    {gdriveLastError && (
                      <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                        {gdriveLastError}
                      </div>
                    )}
                  </div>

                  <div className="border-t pm-border pt-3">
                    <SwitchRow
                      title="Normalización automática de volumen (LUFS)"
                      description="Iguala el nivel sonoro entre álbumes antiguos y lanzamientos actuales"
                      checked={audioNormalization}
                      onToggle={() => setAudioNormalization(!audioNormalization)}
                    />
                    {audioNormalization && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: 'quiet', label: 'Suave (-14 dB)' },
                            { id: 'normal', label: 'Estándar (-11 dB)' },
                            { id: 'loud', label: 'Potente (-8 dB)' },
                          ] as const
                        ).map((lvl) => (
                          <button
                            key={lvl.id}
                            type="button"
                            onClick={() => setNormalizationTarget(lvl.id)}
                            className={`rounded-full px-3.5 py-1 text-[11px] font-bold ${
                              normalizationTarget === lvl.id
                                ? 'pm-btn-primary'
                                : 'pm-btn-secondary'
                            }`}
                          >
                            {lvl.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </section>

                {/* Embedded 5-Band EQ & Crossfade */}
                <section
                  data-surface="content"
                  className="pm-surface-card space-y-4 rounded-[16px] p-4"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold pm-text-primary">
                        Ecualizador gráfico de 5 bandas
                      </div>
                      <div className="text-xs pm-text-secondary">
                        Ajusta bajos, presencia vocal y brillo en vivo
                      </div>
                    </div>
                    <PMusicSwitch
                      checked={userEq.enabled}
                      ariaLabel="Ecualizador gráfico de 5 bandas"
                      onChange={() => setEqEnabled(!userEq.enabled)}
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {USER_EQ_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setEqPreset(preset.id)}
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          userEq.preset === preset.id
                            ? 'pm-btn-primary'
                            : 'pm-btn-secondary'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col gap-2 pt-1 sm:grid sm:grid-cols-5 sm:gap-2.5">
                    {USER_EQ_FREQUENCIES_HZ.map((freq, idx) => {
                      const val = userEq.bandsDb[idx] ?? 0;
                      const pct = Math.round(((val + 12) / 24) * 100);
                      const label = freq >= 1000 ? `${(freq / 1000).toFixed(1)}k` : `${freq}`;
                      return (
                        <div
                          key={freq}
                          className="pm-panel flex items-center gap-3 rounded-[12px] px-3 py-2 sm:flex-col sm:items-stretch sm:gap-1.5 sm:p-2.5 sm:text-center"
                        >
                          <div className="w-12 shrink-0 text-left text-[11px] font-bold pm-text-tertiary sm:w-auto sm:text-center">
                            {label}Hz
                          </div>
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            aria-label={`Banda EQ ${label}Hz`}
                            value={val}
                            onChange={(e) => setEqBandGain(idx, Number(e.target.value))}
                            style={{ '--pm-fill': `${pct}%` } as React.CSSProperties}
                            className="flex-1 sm:w-full"
                          />
                          <div className="tabular-nums w-12 shrink-0 text-right text-[11px] font-bold pm-text-primary sm:w-auto sm:text-center">
                            {val > 0 ? `+${val}` : val} dB
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="border-t pm-border pt-3">
                    <SwitchRow
                      title="Crossfade seguro (0–12 s)"
                      description={
                        djMode.enabled
                          ? 'Pausado automáticamente mientras Sesión DJ está activa'
                          : 'Encadena canciones suavemente al finalizar cada pista'
                      }
                      checked={safeCrossfade.enabled && !djMode.enabled}
                      disabled={djMode.enabled}
                      onToggle={() => setSafeCrossfade({ enabled: !safeCrossfade.enabled })}
                    />
                    <div className="mt-2 flex items-center gap-3">
                      <input
                        type="range"
                        min={0}
                        max={12}
                        step={1}
                        aria-label="Segundos de crossfade"
                        value={safeCrossfade.durationSec}
                        onChange={(e) => setSafeCrossfade({ durationSec: Number(e.target.value) })}
                        style={{ '--pm-fill': `${crossfadePct}%` } as React.CSSProperties}
                        className="flex-1"
                      />
                      <span className="tabular-nums w-10 text-right text-xs font-bold pm-text-primary">
                        {safeCrossfade.durationSec} s
                      </span>
                    </div>
                  </div>
                </section>

                {/* Speed, Pitch, Stereo Balance & Mono */}
                <section
                  data-surface="content"
                  className="pm-surface-card space-y-4 rounded-[16px] p-4"
                >
                  <div>
                    <div className="text-sm font-bold pm-text-primary">
                      Velocidad de reproducción
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[0.75, 0.85, 1, 1.15, 1.25, 1.5].map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => setPlaybackRate(rate)}
                          className={`tabular-nums rounded-full px-3.5 py-1.5 text-xs font-bold ${
                            Math.abs(playbackRate - rate) < 0.01
                              ? 'pm-btn-primary'
                              : 'pm-btn-secondary'
                          }`}
                        >
                          {rate}×
                        </button>
                      ))}
                    </div>
                  </div>

                  <SwitchRow
                    title="Conservar afinación al cambiar velocidad"
                    description="Evita distorsión de voz cuando escuchas música más rápida o más lenta"
                    checked={preservesPitch}
                    onToggle={() => setPreservesPitch(!preservesPitch)}
                  />

                  <div className="space-y-2 border-t pm-border pt-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold pm-text-primary">Balance estéreo (L / R)</span>
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums pm-text-secondary">
                          {stereoBalance === 0
                            ? 'Centro'
                            : stereoBalance < 0
                              ? `Izq ${Math.abs(Math.round(stereoBalance * 100))}%`
                              : `Der ${Math.round(stereoBalance * 100)}%`}
                        </span>
                        {stereoBalance !== 0 && (
                          <button
                            type="button"
                            onClick={() => setStereoBalance(0)}
                            className="pm-btn-secondary rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                          >
                            Centrar
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      aria-label="Balance estéreo"
                      value={stereoBalance}
                      onChange={(e) => setStereoBalance(Number(e.target.value))}
                      style={{ '--pm-fill': `${balancePct}%` } as React.CSSProperties}
                      className="w-full"
                    />
                  </div>

                  <div className="border-t pm-border pt-2">
                    <SwitchRow
                      title="Audio Mono"
                      description="Une los canales izquierdo y derecho (ideal para un solo auricular)"
                      checked={monoAudio}
                      onToggle={() => setMonoAudio(!monoAudio)}
                    />
                    <SwitchRow
                      title="Reproducción automática continua"
                      description="Sigue enlazando recomendaciones al terminar la cola o playlist"
                      checked={autoplayEnabled}
                      onToggle={() => setAutoplayEnabled(!autoplayEnabled)}
                    />
                  </div>
                </section>
                </div>
              </div>
            )}

            {/* 3. SESIÓN DJ */}
            {activeCategory === 'dj' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xl font-bold pm-text-primary">
                    Motor inteligente DJ AutoMix y 3-Stems
                  </h3>
                  <p className="text-xs pm-text-secondary">
                    Estudia BPM, fase rítmica, energía vocal y curva de graves para esculpir cada mezcla entre 2 temas
                  </p>
                </div>

                {isGuestInJam && (
                  <div
                    data-testid="settings-jam-dj-locked"
                    className="flex items-center gap-2.5 rounded-[14px] border border-amber-400/30 bg-amber-500/12 px-4 py-3 text-xs font-semibold text-amber-200"
                  >
                    <Lock className="h-4 w-4 shrink-0" />
                    <span>Solo el jefe de la Jam puede cambiar esto (Sesión DJ y Crossfade)</span>
                  </div>
                )}

                <section
                  data-surface="content"
                  aria-disabled={isGuestInJam || undefined}
                  className={`pm-surface-card space-y-4 rounded-[16px] p-4 ${
                    isGuestInJam ? 'pointer-events-none select-none opacity-45' : ''
                  }`}
                >
                  <SwitchRow
                    title="Activar Modo Sesión DJ"
                    description="Mezclas automáticas sincronizadas sin silencios ni cortes bruscos"
                    checked={djMode.enabled}
                    onToggle={() => void toggleDjMode()}
                  />

                  <div className="grid grid-cols-1 gap-2.5 border-t pm-border pt-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => void setDjSessionStyle('quick')}
                      className={`rounded-[14px] p-3.5 text-left ${
                        djMode.style === 'quick' ? 'pm-btn-primary' : 'pm-btn-secondary'
                      }`}
                    >
                      <div className="text-sm font-bold">Sesión rápida (45–90 s)</div>
                      <div className="mt-0.5 text-xs opacity-80">
                        Busca el mejor estribillo/drop y encadena temas con ritmo de set
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void setDjSessionStyle('full')}
                      className={`rounded-[14px] p-3.5 text-left ${
                        djMode.style === 'full' ? 'pm-btn-primary' : 'pm-btn-secondary'
                      }`}
                    >
                      <div className="text-sm font-bold">Sesión completa</div>
                      <div className="mt-0.5 text-xs opacity-80">
                        Respeta el tema íntegro y busca la ventana limpia al final
                      </div>
                    </button>
                  </div>

                  <div className="divide-y pm-border border-t pm-border pt-2">
                    <SwitchRow
                      title="Esculpido inteligente 3-Stems (Bajos / Voces / Agudos)"
                      description="Intercambia graves, abre platillos y ajusta sonoridad según la pareja de pistas"
                      checked={djMode.stemSculpting !== false}
                      onToggle={() => setDjStemSculpting(djMode.stemSculpting === false)}
                    />
                    <SwitchRow
                      title="Protección anti-choque vocal"
                      description="Recorta la presencia vocal saliente (-8 a -18 dB) cuando dos cantantes coinciden"
                      checked={djMode.vocalClashProtection !== false}
                      onToggle={() =>
                        setDjVocalClashProtection(djMode.vocalClashProtection === false)
                      }
                    />
                    <SwitchRow
                      title="Beatmatch de tempo (±4%)"
                      description="Alinea suavemente los BPM de canciones cercanas durante la transición"
                      checked={djMode.tempoMatching}
                      onToggle={() => toggleDjFx('eq_swap')}
                    />
                    <SwitchRow
                      title="Reordenación armónica automática"
                      description="Ordena la cola por compatibilidad Camelot, energía y BPM al activar DJ"
                      checked={djMode.autoReorderQueue}
                      onToggle={() => setDjAutoReorder(!djMode.autoReorderQueue)}
                    />
                  </div>
                </section>
              </div>
            )}

            {/* 4. DISCORD RICH PRESENCE (solo Escritorio) */}
            {activeCategory === 'discord' && !isMobileViewport && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xl font-bold pm-text-primary">
                      Discord Rich Presence
                    </h3>
                    <p className="text-xs pm-text-secondary">
                      Muestra lo que escuchas en tu perfil de Discord con carátula real y barra de progreso
                    </p>
                  </div>
                  <span className="pm-panel inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-bold">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        discordRpcStatus.connected
                          ? 'bg-[#34D399]'
                          : discordRpcStatus.status === 'needs_client_id'
                            ? 'bg-[#FBBF24]'
                            : 'bg-[#8E8E98]'
                      }`}
                    />
                    <span>{statusBadgeText}</span>
                  </span>
                </div>

                {/* Live Discord Activity Card Preview */}
                <section
                  data-surface="content"
                  className="pm-surface-card space-y-3 rounded-[16px] p-4"
                >
                  <div className="text-[11px] font-bold tracking-wider pm-text-tertiary">
                    VISTA PREVIA EN TU PERFIL DE DISCORD
                  </div>
                  <div className="pm-panel space-y-3 rounded-[14px] p-3.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wide text-[#99AAFF]">
                      <span>
                        Escuchando{' '}
                        {discordRpcConfig.displayMode === 'artist'
                          ? currentTrack.artists[0]?.name ?? 'pMusic'
                          : discordRpcConfig.displayMode === 'song'
                            ? currentTrack.title
                            : 'pMusic'}
                      </span>
                      <span className="rounded-full bg-[#5865F2]/20 px-2 py-0.5 text-[10px] font-semibold text-[#C7D0FF]">
                        Rich Presence
                      </span>
                    </div>
                    <div className="flex items-center gap-3.5">
                      {discordRpcConfig.showArtwork && (
                        <div className="relative h-16 w-16 shrink-0">
                          <img
                            src={currentTrack.thumbnailHighUrl ?? currentTrack.thumbnailUrl}
                            alt={currentTrack.title}
                            className="h-16 w-16 rounded-[10px] object-cover shadow-md"
                          />
                          <img
                            src="/pmusic-icon.png"
                            alt="pMusic"
                            className="absolute -bottom-1.5 -right-1.5 h-6 w-6 rounded-full border-2 border-[#111116] bg-[#060608] object-cover shadow"
                          />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="truncate text-sm font-bold pm-text-primary">
                          {currentTrack.title}
                        </div>
                        <div className="truncate text-xs pm-text-secondary">
                          {currentTrack.artists.map((a) => a.name).join(', ')}
                        </div>
                        {discordRpcConfig.showTimestamps && (
                          <div className="space-y-1 pt-0.5">
                            <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full bg-[#5865F2]"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    Math.max(8, Math.round((positionSec / Math.max(1, durationSec)) * 100))
                                  )}%`,
                                }}
                              />
                            </div>
                            <div className="flex justify-between tabular-nums text-[10.5px] pm-text-tertiary">
                              <span>{formatDurationSec(positionSec)}</span>
                              <span>{formatDurationSec(durationSec)}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-white/[0.05] py-1.5 text-center text-[11px] font-semibold pm-text-primary">
                      Escuchar en pMusic
                    </div>
                  </div>
                </section>

                <section
                  data-surface="content"
                  className="pm-surface-card space-y-4 rounded-[16px] p-4"
                >
                  <SwitchRow
                    title="Activar Discord Rich Presence"
                    description="Siempre activo automáticamente con Discord Desktop abierto en Windows"
                    checked={discordRpcEnabled}
                    onToggle={() => setDiscordRpcEnabled(!discordRpcEnabled)}
                  />

                  <div className="space-y-3 border-t pm-border pt-3">
                    <div className="rounded-[12px] border border-emerald-400/25 bg-emerald-500/[0.07] p-3.5 text-xs space-y-1">
                      <div className="font-bold text-emerald-300">
                        Discord RPC configurado oficialmente
                      </div>
                      <p className="text-[11.5px] pm-text-secondary">
                        pMusic usa su aplicación oficial de Discord (<code className="pm-panel rounded px-1 py-0.5 tabular-nums">{DEFAULT_DISCORD_CLIENT_ID}</code>) de forma automática en Windows: no necesitas configurar nada.
                      </p>
                    </div>
                    <label
                      htmlFor="discord-client-id"
                      className="block text-xs font-bold pm-text-primary"
                    >
                      Discord Application Client ID (opcional / avanzado)
                    </label>
                    <p className="text-[11.5px] pm-text-secondary">
                      Por defecto usa el ID oficial integrado. Solo cámbialo si quieres probar una aplicación propia.
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="discord-client-id"
                        type="text"
                        placeholder={DEFAULT_DISCORD_CLIENT_ID}
                        value={clientIdInput}
                        onChange={(e) => setClientIdInput(e.target.value)}
                        className="pm-input tabular-nums flex-1 rounded-full px-4 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const targetId = clientIdInput.trim() || DEFAULT_DISCORD_CLIENT_ID;
                          setClientIdInput(targetId);
                          await setDiscordRpcConfig({ clientId: targetId }, true);
                          showToast('Configuración de Discord guardada');
                        }}
                        className="pm-btn-primary inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Guardar y reconectar</span>
                      </button>
                      {clientIdInput.trim() !== DEFAULT_DISCORD_CLIENT_ID && (
                        <button
                          type="button"
                          onClick={async () => {
                            setClientIdInput(DEFAULT_DISCORD_CLIENT_ID);
                            await setDiscordRpcConfig({ clientId: DEFAULT_DISCORD_CLIENT_ID }, true);
                            showToast('ID oficial de pMusic restaurado');
                          }}
                          className="pm-btn-secondary rounded-full px-4 py-2 text-xs font-semibold"
                        >
                          Restaurar oficial
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await reconnectDiscordRpc();
                          showToast('Reconectando Discord RPC...');
                        }}
                        className="pm-btn-secondary rounded-full px-4 py-2 text-xs font-semibold"
                      >
                        Probar conexión
                      </button>
                    </div>
                    {discordRpcStatus.lastError && (
                      <p className="text-[11px] font-medium text-[#F87171]">
                        Detalle: {discordRpcStatus.lastError}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2 border-t pm-border pt-3">
                    <div className="text-xs font-bold pm-text-primary">
                      Qué mostrar junto a "Escuchando..."
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'song', label: 'Título de la canción' },
                          { id: 'artist', label: 'Nombre del artista' },
                          { id: 'app', label: 'Nombre pMusic' },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => void setDiscordRpcConfig({ displayMode: mode.id })}
                          className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                            discordRpcConfig.displayMode === mode.id
                              ? 'pm-btn-primary'
                              : 'pm-btn-secondary'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="divide-y pm-border border-t pm-border pt-2">
                    <SwitchRow
                      title="Mostrar carátula del álbum"
                      description="Envía la portada oficial de la canción en la tarjeta de Discord"
                      checked={discordRpcConfig.showArtwork}
                      onToggle={() =>
                        void setDiscordRpcConfig({ showArtwork: !discordRpcConfig.showArtwork })
                      }
                    />
                    <SwitchRow
                      title="Mostrar barra de tiempo y duración"
                      description="Calcula inicio y fin en directo en Discord"
                      checked={discordRpcConfig.showTimestamps}
                      onToggle={() =>
                        void setDiscordRpcConfig({
                          showTimestamps: !discordRpcConfig.showTimestamps,
                        })
                      }
                    />
                    <SwitchRow
                      title="Mantener presencia al pausar"
                      description="Si se desactiva, limpia tu estado de Discord al pulsar Pausa"
                      checked={discordRpcConfig.showWhenPaused}
                      onToggle={() =>
                        void setDiscordRpcConfig({
                          showWhenPaused: !discordRpcConfig.showWhenPaused,
                        })
                      }
                    />
                  </div>
                </section>
              </div>
            )}

            {/* 5. REPRODUCCIÓN Y SUEÑO */}
            {activeCategory === 'reproduccion' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xl font-bold pm-text-primary">
                    Temporizador y Letras sincronizadas
                  </h3>
                  <p className="text-xs pm-text-secondary">
                    Detén la música automáticamente y personaliza cómo lees las letras
                  </p>
                </div>

                <section
                  data-surface="content"
                  className="pm-surface-card space-y-3 rounded-[16px] p-4"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-bold pm-text-primary">
                        Temporizador de sueño
                      </div>
                      <div className="text-xs pm-text-secondary">
                        {sleepTimerMode === 'minutes'
                          ? `Pausa automática en ${formatDurationSec(sleepTimerRemainingSec)}`
                          : sleepTimerMode === 'end_of_track'
                            ? 'Se pausará al terminar esta canción'
                            : 'Elige cuándo detener la música automáticamente'}
                      </div>
                    </div>
                    {sleepTimerMode !== 'off' && (
                      <button
                        type="button"
                        onClick={() => cancelSleepTimer()}
                        className="pm-btn-secondary rounded-full px-3.5 py-1.5 text-xs font-bold text-[#F87171]"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {[15, 30, 45, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSleepTimer(m)}
                        className="pm-btn-secondary rounded-full px-4 py-1.5 text-xs font-bold"
                      >
                        {m} min
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSleepTimer('end_of_track')}
                      className={`rounded-full px-4 py-1.5 text-xs font-bold ${
                        sleepTimerMode === 'end_of_track' ? 'pm-btn-primary' : 'pm-btn-secondary'
                      }`}
                    >
                      Fin de canción
                    </button>
                  </div>
                </section>

                <section
                  data-surface="content"
                  className="pm-surface-card space-y-4 rounded-[16px] p-4"
                >
                  <div className="space-y-2">
                    <div className="text-sm font-bold pm-text-primary">
                      Tamaño de fuente en Letras Sing
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'normal', label: 'Compacto' },
                          { id: 'large', label: 'Grande' },
                          { id: 'xl', label: 'Gigante' },
                        ] as const
                      ).map((sz) => (
                        <button
                          key={sz.id}
                          type="button"
                          onClick={() => setLyricsSize(sz.id)}
                          className={`rounded-[12px] py-2 text-xs font-bold ${
                            lyricsSize === sz.id ? 'pm-btn-primary' : 'pm-btn-secondary'
                          }`}
                        >
                          {sz.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t pm-border pt-2">
                    <SwitchRow
                      title="Desenfoque de profundidad en versos inactivos"
                      description="Mantiene el foco visual sobre la frase exacta que está sonando"
                      checked={lyricsBlurEnabled}
                      onToggle={() => setLyricsBlurEnabled(!lyricsBlurEnabled)}
                    />
                  </div>
                </section>
              </div>
            )}

            {/* 6. CUENTA Y DATOS */}
            {activeCategory === 'cuenta' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xl font-bold pm-text-primary">
                    Cuenta pMusic, Copia JSON y Almacenamiento
                  </h3>
                  <p className="text-xs pm-text-secondary">
                    Guarda tu biblioteca en la nube con tu cuenta pMusic para escuchar desde cualquier dispositivo o exporta tus listas
                  </p>
                </div>

                <section
                  data-surface="content"
                  className="pm-surface-card space-y-4 rounded-[18px] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold pm-text-primary">
                        Tu cuenta pMusic
                      </h4>
                      <p className="text-xs pm-text-secondary">
                        Sincroniza tu biblioteca y controla PC y móvil en vivo como Spotify Connect
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        setDevicesSheetOpen(true);
                      }}
                      className="pm-btn-secondary rounded-full px-3.5 py-1.5 text-xs font-bold text-emerald-400"
                    >
                      Dispositivos ({onlineDevices.length})
                    </button>
                  </div>

                  <div>
                    {authState.connected ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
                          <div className="space-y-0.5">
                            <div className="text-xs font-bold text-[#34D399]">
                              Sesión iniciada · Sincronización en la nube activa
                            </div>
                            <div className="text-xs pm-text-primary">
                              {authState.email}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void signOutSupabase()}
                            className="pm-btn-secondary rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#F87171]"
                          >
                            Cerrar sesión
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            aria-label="Nombre de este dispositivo"
                            value={deviceNameDraft}
                            onChange={(e) => setDeviceNameDraft(e.target.value)}
                            placeholder="Ej: Mi PC / Mi Móvil"
                            className="pm-input min-w-[180px] flex-1 rounded-xl px-3.5 py-2 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void setDeviceName(deviceNameDraft)}
                            className="pm-btn-primary rounded-full px-4 py-2 text-xs font-bold"
                          >
                            Guardar nombre
                          </button>
                        </div>

                        {/* Profile Customization Card */}
                        <div className="space-y-3 rounded-2xl border pm-border bg-white/[0.03] p-3.5">
                          <div className="text-xs font-bold pm-text-primary">
                            Tu perfil pMusic
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <UserAvatar
                              src={profileAvatarDraft}
                              name={profileNameDraft || authState.email || 'P'}
                              size="xl"
                              showRing
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => avatarFileInputRef.current?.click()}
                                className="pm-btn-secondary rounded-full px-3.5 py-1.5 text-xs font-semibold"
                              >
                                Subir avatar
                              </button>
                              {profileAvatarDraft && (
                                <button
                                  type="button"
                                  onClick={() => setProfileAvatarDraft('')}
                                  className="pm-btn-secondary rounded-full px-3 py-1.5 text-xs text-rose-300"
                                >
                                  Quitar
                                </button>
                              )}
                              <input
                                ref={avatarFileInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (!file) return;
                                  const reader = new FileReader();
                                  reader.onload = () => {
                                    const img = new Image();
                                    img.onload = () => {
                                      const size = 256;
                                      const canvas = document.createElement('canvas');
                                      canvas.width = size;
                                      canvas.height = size;
                                      const ctx = canvas.getContext('2d');
                                      if (!ctx) return;
                                      const minSide = Math.min(img.width, img.height);
                                      const sx = (img.width - minSide) / 2;
                                      const sy = (img.height - minSide) / 2;
                                      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
                                      setProfileAvatarDraft(canvas.toDataURL('image/jpeg', 0.82));
                                    };
                                    img.src = String(reader.result ?? '');
                                  };
                                  reader.readAsDataURL(file);
                                  e.target.value = '';
                                }}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <input
                              type="text"
                              aria-label="Nombre visible"
                              value={profileNameDraft}
                              onChange={(e) => setProfileNameDraft(e.target.value)}
                              placeholder="Tu nombre visible"
                              className="pm-input rounded-xl px-3.5 py-2 text-xs"
                            />
                            <input
                              type="text"
                              aria-label="Nombre de usuario"
                              value={profileUsernameDraft}
                              onChange={(e) => setProfileUsernameDraft(e.target.value)}
                              placeholder="@usuario"
                              className="pm-input rounded-xl px-3.5 py-2 text-xs"
                            />
                          </div>

                          <input
                            type="url"
                            aria-label="URL de avatar (opcional)"
                            value={profileAvatarDraft.startsWith('data:') ? '' : profileAvatarDraft}
                            onChange={(e) => setProfileAvatarDraft(e.target.value)}
                            placeholder="O pega URL de foto de perfil (https://...)"
                            className="pm-input w-full rounded-xl px-3.5 py-2 text-xs"
                          />

                          <button
                            type="button"
                            disabled={profileSaving || !profileNameDraft.trim()}
                            onClick={async () => {
                              setProfileSaving(true);
                              setAuthNotice(null);
                              try {
                                await updateUserProfile({
                                  displayName: profileNameDraft.trim(),
                                  username: profileUsernameDraft.trim() || undefined,
                                  avatarUrl: profileAvatarDraft.trim() || null,
                                });
                                setAuthNotice({ kind: 'ok', text: 'Perfil guardado y sincronizado.' });
                              } catch (err) {
                                setAuthNotice({
                                  kind: 'err',
                                  text: err instanceof Error ? err.message : 'No se pudo guardar el perfil',
                                });
                              } finally {
                                setProfileSaving(false);
                              }
                            }}
                            className="pm-btn-primary rounded-full px-4 py-2 text-xs font-bold disabled:opacity-50"
                          >
                            {profileSaving ? 'Guardando perfil...' : 'Guardar perfil'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <button
                          type="button"
                          disabled={authBusy}
                          onClick={async () => {
                            setAuthNotice(null);
                            setAuthBusy(true);
                            try {
                              await signInWithGoogle();
                              setAuthNotice({
                                kind: 'ok',
                                text: 'Se abrió Google en tu navegador. Al terminar volverás a pMusic automáticamente.',
                              });
                            } catch (err) {
                              setAuthNotice({
                                kind: 'err',
                                text: err instanceof Error ? err.message : 'No se pudo iniciar con Google',
                              });
                            } finally {
                              setAuthBusy(false);
                            }
                          }}
                          className="flex w-full items-center justify-center gap-2.5 rounded-full bg-white px-4 py-2.5 text-xs font-bold text-zinc-900 shadow-sm transition hover:bg-zinc-100 disabled:opacity-60"
                        >
                          <span>Continuar con Google</span>
                        </button>

                        <div className="inline-flex rounded-full bg-black/15 p-1 text-xs font-bold">
                          <button
                            type="button"
                            onClick={() => {
                              setAuthTab('signup');
                              setAuthNotice(null);
                            }}
                            className={`rounded-full px-4 py-1.5 transition-colors ${
                              authTab === 'signup' ? 'pm-btn-primary' : 'pm-text-secondary'
                            }`}
                          >
                            Crear cuenta
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAuthTab('signin');
                              setAuthNotice(null);
                            }}
                            className={`rounded-full px-4 py-1.5 transition-colors ${
                              authTab === 'signin' ? 'pm-btn-primary' : 'pm-text-secondary'
                            }`}
                          >
                            Iniciar sesión
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            type="email"
                            aria-label="Correo electrónico"
                            placeholder="tu@email.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="pm-input rounded-xl px-4 py-2.5 text-xs"
                          />
                          <input
                            type="password"
                            aria-label="Contraseña"
                            placeholder="Contraseña (mín. 6 caracteres)"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="pm-input rounded-xl px-4 py-2.5 text-xs"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={authBusy}
                            onClick={async () => {
                              setAuthNotice(null);
                              setAuthBusy(true);
                              try {
                                if (authTab === 'signup') {
                                  const res = await signUpSupabase(email, password);
                                  setAuthNotice({
                                    kind: 'ok',
                                    text: res.needsEmailConfirmation
                                      ? 'Cuenta creada. Confirma el enlace en tu correo para sincronizar.'
                                      : '¡Cuenta pMusic creada y conectada!',
                                  });
                                } else {
                                  await signInSupabase(email, password);
                                  setAuthNotice({
                                    kind: 'ok',
                                    text: '¡Sesión iniciada! Conectando tus dispositivos…',
                                  });
                                }
                              } catch (err) {
                                setAuthNotice({
                                  kind: 'err',
                                  text: err instanceof Error ? err.message : 'Error de acceso',
                                });
                              } finally {
                                setAuthBusy(false);
                              }
                            }}
                            className="pm-btn-primary rounded-full px-5 py-2.5 text-xs font-bold disabled:opacity-60"
                          >
                            {authBusy
                              ? 'Conectando…'
                              : authTab === 'signup'
                                ? 'Crear cuenta pMusic'
                                : 'Iniciar sesión'}
                          </button>
                        </div>
                      </div>
                    )}
                    {authNotice && (
                      <p
                        className={`mt-2.5 text-xs font-medium ${
                          authNotice.kind === 'err' ? 'text-[#F87171]' : 'text-[#34D399]'
                        }`}
                      >
                        {authNotice.text}
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pm-border pt-3">
                      <div>
                        <div className="text-xs font-bold pm-text-primary">
                          Resumen de escucha
                        </div>
                        <div className="text-[11px] pm-text-secondary">
                          {userProfile?.username ? `@${userProfile.username} · ` : ''}Estadísticas de 7 días, 30 días y de todo el año
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid="settings-open-my-top-btn"
                        onClick={() => {
                          setSettingsOpen(false);
                          setActiveTab('Social');
                          setSocialSubTab('top');
                        }}
                        className="pm-btn-secondary rounded-full px-3.5 py-1.5 text-[11px] font-semibold"
                      >
                        Mi Top
                      </button>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-3 border-t pm-border pt-3">
                      <div>
                        <div className="text-xs font-bold pm-text-primary">
                          Compartir lo que escucho con amigos
                        </div>
                        <div className="text-[11px] pm-text-secondary">
                          Muestra en tiempo real qué canción escuchas a tus amigos aceptados
                        </div>
                      </div>
                      <PMusicSwitch
                        checked={shareListeningActivity}
                        onChange={() => setShareListeningActivity(!shareListeningActivity)}
                        ariaLabel="Compartir lo que escucho con amigos"
                        testId="settings-share-listening-toggle"
                      />
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-3 border-t pm-border pt-3">
                      <div>
                        <div className="text-xs font-bold pm-text-primary">
                          Avisos de nuevos lanzamientos
                        </div>
                        <div className="text-[11px] pm-text-secondary">
                          Notifica cuando tus artistas con Me gusta o más escuchados sacan música nueva
                        </div>
                        <button
                          type="button"
                          onClick={() => setNotificationsPanelOpen(true)}
                          className="mt-1 text-[11px] font-bold pm-text-primary underline opacity-85 hover:opacity-100"
                        >
                          Ver bandeja de novedades
                        </button>
                      </div>
                      <PMusicSwitch
                        checked={releaseNotificationsEnabled}
                        onChange={() => setReleaseNotificationsEnabled(!releaseNotificationsEnabled)}
                        ariaLabel="Avisos de nuevos lanzamientos"
                        testId="settings-release-notifications-toggle"
                      />
                    </div>

                    {isElectronDesktopRuntime() && (
                      <div
                        data-testid="settings-desktop-tray-section"
                        className="mt-3 space-y-2.5 border-t pm-border pt-3"
                      >
                        <div className="text-xs font-bold pm-text-primary">
                          Bandeja del sistema (Windows)
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className="text-xs font-semibold pm-text-primary">
                              Minimizar a la bandeja al cerrar (X)
                            </div>
                            <div className="text-[11px] pm-text-secondary">
                              Mantiene la música sonando en segundo plano en la barra de tareas
                            </div>
                          </div>
                          <PMusicSwitch
                            checked={minimizeToTrayOnClose}
                            onChange={() => setMinimizeToTrayOnClose(!minimizeToTrayOnClose)}
                            ariaLabel="Minimizar a la bandeja al cerrar"
                            testId="settings-minimize-to-tray-toggle"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className="text-xs font-semibold pm-text-primary">
                              Notificar al cambiar de canción minimizado
                            </div>
                            <div className="text-[11px] pm-text-secondary">
                              Muestra un aviso silencioso de Windows al pasar de pista
                            </div>
                          </div>
                          <PMusicSwitch
                            checked={desktopTrackNotifications}
                            onChange={() => setDesktopTrackNotifications(!desktopTrackNotifications)}
                            ariaLabel="Notificar al cambiar de canción minimizado"
                            testId="settings-tray-notifications-toggle"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                {/* Backup & Offline */}
                <section
                  data-surface="content"
                  className="pm-surface-card space-y-3 rounded-[16px] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold pm-text-primary">
                        Copia de seguridad portátil (JSON)
                      </div>
                      <div className="text-xs pm-text-secondary">
                        Guarda o restaura tus playlists locales y canciones que te gustan
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadJsonBackup}
                        className="pm-btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Exportar JSON</span>
                      </button>
                      <button
                        type="button"
                        data-testid="settings-export-playlists-list"
                        onClick={handleDownloadPlaylistsList}
                        className="pm-btn-secondary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Exportar lista (TXT)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="pm-btn-secondary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>Restaurar JSON</span>
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const text = await file.text();
                          await importLibraryJson(text);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </div>

                  <div
                    data-testid="settings-offline-storage-card"
                    className="space-y-3 border-t pm-border pt-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold pm-text-primary">
                          Solo descargar por Wi-Fi
                        </div>
                        <div className="text-xs pm-text-secondary">
                          Pausa descargas nuevas al usar datos móviles (desactivado por defecto)
                        </div>
                      </div>
                      <PMusicSwitch
                        checked={wifiOnlyDownloads}
                        onChange={() => setWifiOnlyDownloads(!wifiOnlyDownloads)}
                        ariaLabel="Solo descargar por Wi-Fi"
                        testId="settings-wifi-only-toggle"
                      />
                    </div>

                    <div className="pm-surface-card space-y-2.5 rounded-[14px] p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold pm-text-primary">
                            Almacenamiento offline (
                            {totalOfflineBytes >= 1024 * 100
                              ? `${(totalOfflineBytes / (1024 * 1024)).toFixed(1)} MB`
                              : `${(totalOfflineBytes / 1024).toFixed(0)} KB`}
                            )
                          </div>
                          <div className="text-xs pm-text-secondary">
                            {offlineEntries.length}{' '}
                            {offlineEntries.length === 1 ? 'canción descargada' : 'canciones descargadas'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void clearOfflineCache()}
                          className="pm-btn-secondary rounded-full px-4 py-1.5 text-xs font-semibold text-[#F87171]"
                        >
                          Vaciar caché
                        </button>
                      </div>

                      {offlineAutoPlaylistIds.length > 0 && (
                        <div className="space-y-1.5 border-t pm-border pt-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wide pm-text-tertiary">
                            Playlists con descarga automática
                          </div>
                          {offlineAutoPlaylistIds.map((plId) => {
                            const pl =
                              playlists.find((p) => p.id === plId) ??
                              sharedPlaylists.find((p) => p.id === plId);
                            if (!pl) return null;
                            return (
                              <div
                                key={plId}
                                className="flex items-center justify-between gap-2 rounded-[10px] px-2 py-1.5 text-xs pm-hover"
                              >
                                <span className="truncate font-medium pm-text-primary">
                                  {pl.name}{' '}
                                  <span className="pm-text-tertiary">
                                    ({pl.tracks.length})
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void removePlaylistOffline(plId)}
                                  className="shrink-0 rounded-full border pm-border px-2.5 py-0.5 text-[11px] font-semibold text-[#F87171] hover:bg-rose-500/10"
                                >
                                  Quitar
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="hidden border-t pm-border pt-3 md:block">
                    <div className="mb-2 text-xs font-bold pm-text-primary">
                      Atajos de teclado
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11.5px] sm:grid-cols-3">
                      {[
                        ['Espacio', 'Play / Pausa'],
                        ['Ctrl+K / /', 'Buscador Spotlight'],
                        ['← / →', 'Canción anterior / siguiente'],
                        ['Shift + ← / →', 'Retroceder / Avanzar 5 s'],
                        ['↑ / ↓', 'Subir / Bajar volumen'],
                        ['L', 'Abrir Letras Sing'],
                        ['Q', 'Abrir Cola DJ'],
                        ['D', 'Activar / Pausar DJ'],
                        ['S / R', 'Aleatorio / Repetir'],
                        ['M', 'Silenciar'],
                      ].map(([key, desc]) => (
                        <div key={key} className="pm-panel flex items-center justify-between rounded-lg px-2.5 py-1.5">
                          <kbd className="font-bold pm-text-primary">{key}</kbd>
                          <span className="pm-text-secondary">{desc}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t pm-border pt-3 text-[11.5px] pm-text-secondary">
                    <span>pMusic {versionSummary} · {platformLabel}</span>
                    <div className="flex items-center gap-3">
                      <a
                        href="https://pmusic-olive.vercel.app/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold underline decoration-white/25 underline-offset-4 hover:pm-text-primary"
                      >
                        Política de privacidad
                      </a>
                      <a
                        href="https://pmusic-olive.vercel.app/terms"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold underline decoration-white/25 underline-offset-4 hover:pm-text-primary"
                      >
                        Términos de servicio
                      </a>
                    </div>
                  </div>
                </section>
              </div>
            )}
    </>
  );

  if (isMobileViewport) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Ajustes — ${activeCategoryMeta.label}`}
        data-testid="settings-view"
        className="pm-canvas pm-page-enter fixed inset-0 z-[95] flex flex-col overflow-hidden"
      >
        <header className="pm-mobile-glass-header sticky top-0 z-20 flex shrink-0 items-center justify-between gap-3 px-4 pt-[max(0.85rem,var(--pm-safe-top,env(safe-area-inset-top)))] pb-3">
          <button
            type="button"
            aria-label="Volver a Preajustes"
            data-testid="settings-mobile-back-btn"
            onClick={() => setSettingsOpen(false)}
            className="pm-pressable inline-flex h-10 items-center gap-2 rounded-full px-2 text-sm font-semibold pm-text-primary hover:bg-white/[0.08]"
          >
            <ArrowLeft className="h-5 w-5" />
            <span>{activeCategoryMeta.label}</span>
          </button>

          <div className="flex items-center gap-2">
            <span
              data-testid="settings-app-version"
              className="rounded-full bg-white/[0.07] px-2.5 py-1 text-[11px] font-bold tracking-tight pm-text-secondary"
            >
              pMusic {versionSummary}
            </span>
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setDevicesSheetOpen(true);
              }}
              className="pm-btn-secondary inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold"
            >
              <Laptop className="h-3.5 w-3.5 text-emerald-400" />
              <span>{onlineDevices.length}</span>
            </button>
          </div>
        </header>

        <nav
          role="tablist"
          aria-label="Categorías de ajustes"
          className="flex shrink-0 gap-1.5 overflow-x-auto border-b pm-border px-4 py-2.5 pm-no-scrollbar"
        >
          {CATEGORIES.filter((cat) => cat.id !== 'discord').map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                data-testid={`settings-category-${cat.id}`}
                aria-selected={active}
                onClick={() => setActiveCategory(cat.id)}
                className={`pm-pressable flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
                  active ? 'pm-btn-primary shadow-sm' : 'pm-surface-card pm-text-secondary'
                }`}
              >
                {cat.icon}
                <span className="whitespace-nowrap">{cat.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        <div
          key={`mobile-${activeCategory}`}
          className="pm-tab-enter min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-[max(2.25rem,var(--pm-safe-bottom,env(safe-area-inset-bottom)))]"
        >
          <div className="mx-auto max-w-lg space-y-4">
            {settingsSections}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-5">
      <div
        aria-hidden="true"
        onClick={() => setSettingsOpen(false)}
        className="pm-spotlight-backdrop absolute inset-0 bg-black/65"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ajustes de pMusic"
        data-testid="settings-view"
        className="pm-glass-regular pm-modal-pop relative z-10 flex h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] sm:h-[86dvh] sm:w-[95vw] sm:max-w-4xl sm:rounded-[24px]"
      >
        <header className="flex shrink-0 items-center justify-between border-b pm-border px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2.5">
            <Settings className="h-5 w-5 pm-text-primary" />
            <div>
              <h2 className="text-[17px] font-bold leading-tight pm-text-primary sm:text-lg">
                Configuración de pMusic
              </h2>
              <p className="hidden text-[11.5px] pm-text-tertiary sm:block">
                Temas, motor acústico DSP, Sesión DJ, Discord RPC y sincronización
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Cerrar ajustes"
              onClick={() => setSettingsOpen(false)}
              className="pm-btn-secondary inline-flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold sm:h-auto sm:w-auto sm:gap-1.5 sm:px-3.5 sm:py-1.5"
            >
              <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Cerrar</span>
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <nav
            role="tablist"
            aria-label="Categorías de ajustes"
            className="flex shrink-0 gap-1.5 overflow-x-auto border-b pm-border px-3.5 py-2.5 md:w-[232px] md:flex-col md:gap-1 md:border-r md:border-b-0 md:p-3 pm-no-scrollbar"
          >
            <div className="flex shrink-0 flex-row gap-1.5 overflow-x-auto md:flex-1 md:flex-col md:gap-1 pm-no-scrollbar">
              {CATEGORIES.map((cat) => {
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    data-testid={`settings-category-${cat.id}`}
                    aria-selected={active}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-left text-xs font-bold transition-all md:rounded-[12px] md:px-3 md:py-2.5 ${
                      active ? 'pm-btn-primary shadow-sm' : 'pm-text-secondary pm-hover'
                    }`}
                  >
                    {cat.icon}
                    <span className="whitespace-nowrap">{cat.label}</span>
                  </button>
                );
              })}
            </div>
            <div
              data-testid="settings-app-version"
              className="hidden items-center justify-between gap-2 rounded-[12px] border pm-border bg-white/[0.03] px-3 py-2 text-[11px] md:flex"
            >
              <span className="font-bold pm-text-primary">pMusic {versionSummary}</span>
              <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold pm-text-secondary">
                {platformLabel}
              </span>
            </div>
          </nav>

          <div
            key={activeCategory}
            className="pm-tab-enter min-h-0 flex-1 space-y-5 overflow-y-auto p-6"
          >
            {settingsSections}
          </div>
        </div>
      </div>
    </div>
  );
};
