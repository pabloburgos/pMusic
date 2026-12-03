import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Database,
  Download,
  Gamepad2,
  HardDrive,
  Info,
  Keyboard,
  Laptop,
  Lock,
  LogIn,
  LogOut,
  Palette,
  Play,
  RefreshCw,
  Search,
  Sliders,
  Upload,
  User,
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
import { isDesktopRuntime, openExternalUrl } from '../platform/web-bridge.ts';
import { APP_VERSION } from '../utils/app-updater.ts';
import { getAutoQualityStatusLabel } from '../utils/network-quality.ts';
import { UserAvatar } from './UserAvatar.tsx';

type SettingsCategoryId =
  | 'cuenta'
  | 'reproduccion'
  | 'audio'
  | 'atajos'
  | 'apariencia'
  | 'gdrive'
  | 'discord'
  | 'almacenamiento'
  | 'acerca';

interface CategoryMeta {
  id: SettingsCategoryId;
  group: 'top' | 'Reproductor' | 'Interfaz' | 'Integraciones' | 'Aplicación';
  label: string;
  shortLabel: string;
  subtitle: string;
  desktopOnly?: boolean;
  icon: React.ReactNode;
}

const CATEGORIES: ReadonlyArray<CategoryMeta> = [
  {
    id: 'cuenta',
    group: 'top',
    label: 'Cuenta',
    shortLabel: 'Cuenta',
    subtitle: 'Perfil de usuario, dispositivos conectados, privacidad social y bandeja.',
    icon: <User className="h-4 w-4" />,
  },
  {
    id: 'reproduccion',
    group: 'Reproductor',
    label: 'Reproducción',
    shortLabel: 'Reprod.',
    subtitle: 'Comportamiento de la cola, aleatorio, temporizador y letras sincronizadas.',
    icon: <Play className="h-4 w-4" />,
  },
  {
    id: 'audio',
    group: 'Reproductor',
    label: 'Audio y Calidad',
    shortLabel: 'Audio',
    subtitle: 'Calidad de streaming y descargas, normalización LUFS, crossfade y ecualizador.',
    icon: <Sliders className="h-4 w-4" />,
  },
  {
    id: 'atajos',
    group: 'Reproductor',
    label: 'Atajos',
    shortLabel: 'Atajos',
    subtitle: 'Atajos rápidos de teclado para controlar pMusic al instante en escritorio.',
    desktopOnly: true,
    icon: <Keyboard className="h-4 w-4" />,
  },
  {
    id: 'apariencia',
    group: 'Interfaz',
    label: 'Apariencia',
    shortLabel: 'Apariencia',
    subtitle: 'Material de cristal, tema visual, barra de reproducción inferior y color de acento.',
    icon: <Palette className="h-4 w-4" />,
  },
  {
    id: 'gdrive',
    group: 'Integraciones',
    label: 'Google Drive FLAC',
    shortLabel: 'Drive FLAC',
    subtitle: 'Conecta e indexa tu biblioteca lossless personal en Google Drive.',
    icon: <HardDrive className="h-4 w-4" />,
  },
  {
    id: 'discord',
    group: 'Integraciones',
    label: 'Discord RPC',
    shortLabel: 'Discord',
    subtitle: 'Muestra lo que escuchas en tiempo real en tu perfil de Discord Desktop.',
    desktopOnly: true,
    icon: <Gamepad2 className="h-4 w-4" />,
  },
  {
    id: 'almacenamiento',
    group: 'Aplicación',
    label: 'Caché y Almacenamiento',
    shortLabel: 'Almacén',
    subtitle: 'Descargas sin conexión, copias de seguridad JSON y exportación de catálogo.',
    icon: <Database className="h-4 w-4" />,
  },
  {
    id: 'acerca',
    group: 'Aplicación',
    label: 'Acerca de',
    shortLabel: 'Acerca de',
    subtitle: 'Versión instalada, plataforma de ejecución, privacidad y términos.',
    icon: <Info className="h-4 w-4" />,
  },
];

const GROUP_ORDER: ReadonlyArray<CategoryMeta['group']> = [
  'top',
  'Reproductor',
  'Interfaz',
  'Integraciones',
  'Aplicación',
];

const SettingCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  testId?: string;
}> = ({ children, className = '', testId }) => (
  <section
    data-surface="content"
    data-testid={testId}
    className={`rounded-[16px] border pm-border bg-[color-mix(in_srgb,var(--pm-text-primary)_3.5%,transparent)] px-5 divide-y divide-[color-mix(in_srgb,var(--pm-text-primary)_7%,transparent)] ${className}`}
  >
    {children}
  </section>
);

const SettingRow: React.FC<{
  title: React.ReactNode;
  description?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}> = ({ title, description, right, children, onClick, disabled, className = '' }) => (
  <div
    onClick={disabled ? undefined : onClick}
    className={`py-3.5 ${disabled ? 'opacity-55' : onClick ? 'cursor-pointer' : ''} ${className}`}
  >
    <div className="flex flex-wrap items-center justify-between gap-3 sm:flex-nowrap">
      <div className="min-w-[210px] flex-1">
        <div className="text-[13.5px] font-semibold leading-snug pm-text-primary">{title}</div>
        {description && (
          <div className="mt-0.5 text-[12px] leading-snug pm-text-secondary">{description}</div>
        )}
      </div>
      {right && <div className="max-w-full shrink-0">{right}</div>}
    </div>
    {children && <div className="mt-3">{children}</div>}
  </div>
);

const SwitchRow: React.FC<{
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  testId?: string;
  onToggle: () => void;
}> = ({ title, description, checked, disabled, testId, onToggle }) => (
  <SettingRow
    title={title}
    description={description}
    disabled={disabled}
    onClick={() => {
      if (!disabled) onToggle();
    }}
    right={
      <PMusicSwitch
        checked={checked}
        disabled={disabled}
        testId={testId}
        ariaLabel={title}
        onChange={onToggle}
      />
    }
  />
);

function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  testIdPrefix,
  ariaLabel,
}: {
  options: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  testIdPrefix?: string;
  ariaLabel?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex flex-wrap items-center gap-0.5 rounded-[11px] border pm-border bg-[color-mix(in_srgb,var(--pm-text-primary)_5%,transparent)] p-1"
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            data-testid={testIdPrefix ? `${testIdPrefix}-${opt.id}` : undefined}
            aria-pressed={active}
            onClick={(e) => {
              e.stopPropagation();
              onChange(opt.id);
            }}
            className={`rounded-[8px] px-3 py-1.5 text-[12px] font-semibold transition-all whitespace-nowrap ${
              active
                ? 'bg-[color-mix(in_srgb,var(--pm-text-primary)_14%,transparent)] pm-text-primary shadow-sm'
                : 'pm-text-secondary hover:bg-[color-mix(in_srgb,var(--pm-text-primary)_6%,transparent)] hover:pm-text-primary'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

interface SearchableSettingEntry {
  id: string;
  category: SettingsCategoryId;
  categoryLabel: string;
  title: string;
  description: string;
  keywords: string;
  desktopOnly?: boolean;
}

const SEARCH_INDEX: ReadonlyArray<SearchableSettingEntry> = [
  { id: 'account-auth', category: 'cuenta', categoryLabel: 'Cuenta', title: 'Sesión y Perfil pMusic', description: 'Google, correo, avatar, @usuario y dispositivos conectados', keywords: 'login sesion perfil avatar usuario google dispositivos connect' },
  { id: 'account-social', category: 'cuenta', categoryLabel: 'Cuenta', title: 'Actividad con amigos y lanzamientos', description: 'Compartir lo que escuchas, Mi Top y alertas de artistas', keywords: 'amigos social privacidad notificaciones lanzamientos radar top' },
  { id: 'account-tray', category: 'cuenta', categoryLabel: 'Cuenta', title: 'Bandeja del sistema (Windows)', description: 'Minimizar a la bandeja al cerrar y avisos al cambiar de pista', keywords: 'tray bandeja cerrar minimizar windows segundo plano', desktopOnly: true },
  { id: 'playback-autoplay', category: 'reproduccion', categoryLabel: 'Reproducción', title: 'Reproducir canciones similares automáticamente', description: 'Añade recomendaciones al terminar la cola o playlist', keywords: 'autoplay cola similares continuar musica' },
  { id: 'playback-shuffle', category: 'reproduccion', categoryLabel: 'Reproducción', title: 'Aleatorio siempre activo', description: 'Mantiene activado el orden aleatorio en playlists y colas nuevas', keywords: 'shuffle aleatorio orden' },
  { id: 'playback-remaining', category: 'reproduccion', categoryLabel: 'Reproducción', title: 'Mostrar tiempo restante', description: 'Cuenta regresiva en lugar de duración total en la barra', keywords: 'tiempo restante duracion contador' },
  { id: 'playback-sleep', category: 'reproduccion', categoryLabel: 'Reproducción', title: 'Temporizador de sueño', description: 'Pausa la música en 15, 30, 45, 60 min o al fin de canción', keywords: 'temporizador sueno dormir apagar timer' },
  { id: 'playback-lyrics', category: 'reproduccion', categoryLabel: 'Reproducción', title: 'Tamaño y desenfoque de Letras Sing', description: 'Compacto, grande, gigante y foco en versos inactivos', keywords: 'letras sing blur fuente tamano' },
  { id: 'audio-stream', category: 'audio', categoryLabel: 'Audio y Calidad', title: 'Calidad de streaming y descargas', description: 'Auto adaptativo, Alta Opus, Equilibrada AAC o Sin pérdida FLAC', keywords: 'calidad streaming descarga opus aac flac wifi' },
  { id: 'audio-norm', category: 'audio', categoryLabel: 'Audio y Calidad', title: 'Normalización automática LUFS', description: 'Equilibra el volumen entre canciones sin saturar', keywords: 'volumen normalizacion lufs suave potente' },
  { id: 'audio-eq', category: 'audio', categoryLabel: 'Audio y Calidad', title: 'Ecualizador gráfico de 5 bandas y Crossfade', description: 'Preajustes, sliders dB por frecuencia y encadenado suave', keywords: 'eq ecualizador bajos agudos crossfade mezcla' },
  { id: 'audio-speed', category: 'audio', categoryLabel: 'Audio y Calidad', title: 'Velocidad, tono, balance estéreo y Mono', description: 'Velocidad 0.75x-1.5x, conservar afinación y audio mono', keywords: 'velocidad pitch afinacion estereo balance mono' },
  { id: 'shortcuts-list', category: 'atajos', categoryLabel: 'Atajos', title: 'Atajos de teclado y Mini-Reproductor', description: 'Espacio, Ctrl+K, flechas, volumen, L, Q, M y Ctrl+Shift+M', keywords: 'atajos teclado shortcuts espacio volumen mini reproductor', desktopOnly: true },
  { id: 'look-surface', category: 'apariencia', categoryLabel: 'Apariencia', title: 'Material de la interfaz', description: 'Full Liquid Glass, Full Frosted Glass o Sencillo', keywords: 'cristal liquid glass frosted sencillo rendimiento blur' },
  { id: 'look-themes', category: 'apariencia', categoryLabel: 'Apariencia', title: 'Temas, acento y barra inferior', description: 'Paleta de colores, tipografía, estilo de dock y animaciones', keywords: 'tema oscuro claro acento dock barra animaciones ahorro visualizador' },
  { id: 'gdrive-flac', category: 'gdrive', categoryLabel: 'Google Drive FLAC', title: 'Biblioteca FLAC / Hi-Res en Google Drive', description: 'Conectar OAuth, carpeta compartida y sincronizar archivos FLAC', keywords: 'google drive flac lossless hi-res carpeta oauth sync' },
  { id: 'discord-rpc', category: 'discord', categoryLabel: 'Discord RPC', title: 'Discord Rich Presence', description: 'Carátula, tiempos en directo y estado en tu perfil de Discord', keywords: 'discord rpc estado actividad caratula', desktopOnly: true },
  { id: 'storage-backup', category: 'almacenamiento', categoryLabel: 'Caché y Almacenamiento', title: 'Copia de seguridad JSON y lista TXT', description: 'Exportar e importar biblioteca, playlists y canciones', keywords: 'backup copia json txt exportar importar playlists' },
  { id: 'storage-offline', category: 'almacenamiento', categoryLabel: 'Caché y Almacenamiento', title: 'Caché offline y descargas por Wi-Fi', description: 'Espacio usado sin conexión, vaciar caché y descarga automática', keywords: 'offline cache almacenamiento mb vaciar borrar wifi' },
  { id: 'about-version', category: 'acerca', categoryLabel: 'Acerca de', title: 'Versión y enlaces legales', description: 'Versión de pMusic, plataforma, privacidad y términos de servicio', keywords: 'version acerca de privacidad terminos plataforma' },
];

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
    openFriendProfile,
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

  void djMode;
  const isGuestInJam = Boolean(activeJamSession?.active && activeJamRole === 'guest');
  const isDesktopEnv = isDesktopRuntime();

  const resolveMappedCategory = (
    initial: typeof settingsInitialCategory,
    mobile: boolean
  ): SettingsCategoryId => {
    if (!initial) return 'apariencia';
    if (initial === 'dj') return 'audio';
    if (mobile && initial === 'discord') return 'apariencia';
    return initial;
  };

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>(() =>
    resolveMappedCategory(settingsInitialCategory, typeof window !== 'undefined' ? window.innerWidth < 768 : false)
  );
  const [settingsSearch, setSettingsSearch] = useState('');
  const [manageGdriveExpanded, setManageGdriveExpanded] = useState(false);
  const [manageOfflineExpanded, setManageOfflineExpanded] = useState(false);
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
  const [showAvatarUrlInput, setShowAvatarUrlInput] = useState(false);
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
  }, [
    userProfile?.displayName,
    userProfile?.username,
    userProfile?.avatarUrl,
    authState.displayName,
    authState.avatarUrl,
  ]);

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
      setSettingsSearch('');
      setActiveCategory(resolveMappedCategory(settingsInitialCategory, isMobileViewport));
      void refreshDiscordRpcStatus();
    }
  }, [settingsOpen, settingsInitialCategory, isMobileViewport, refreshDiscordRpcStatus]);

  useEffect(() => {
    if (isMobileViewport && (activeCategory === 'discord' || activeCategory === 'atajos')) {
      setActiveCategory('apariencia');
    }
  }, [isMobileViewport, activeCategory]);

  const visibleCategories = useMemo(
    () => CATEGORIES.filter((cat) => (!cat.desktopOnly || !isMobileViewport)),
    [isMobileViewport]
  );

  const normalizedSearch = settingsSearch.trim().toLowerCase();
  const searchMatches = useMemo(() => {
    if (!normalizedSearch) return [];
    return SEARCH_INDEX.filter((item) => {
      if (item.desktopOnly && isMobileViewport) return false;
      return (
        item.title.toLowerCase().includes(normalizedSearch) ||
        item.description.toLowerCase().includes(normalizedSearch) ||
        item.categoryLabel.toLowerCase().includes(normalizedSearch) ||
        item.keywords.toLowerCase().includes(normalizedSearch)
      );
    });
  }, [normalizedSearch, isMobileViewport]);

  if (!settingsOpen) return null;

  const activeCategoryMeta =
    CATEGORIES.find((c) => c.id === activeCategory) ?? CATEGORIES[0]!;

  const totalOfflineBytes = offlineEntries.reduce((s, e) => s + e.sizeBytes, 0);
  const offlineFormattedSize =
    totalOfflineBytes >= 1024 * 100
      ? `${(totalOfflineBytes / (1024 * 1024)).toFixed(1)} MB`
      : `${(totalOfflineBytes / 1024).toFixed(0)} KB`;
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
            ? 'Disponible en la app pMusic Escritorio'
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

    const allPlaylists = [...playlists, ...sharedPlaylists];
    lines.push(`PLAYLISTS (${allPlaylists.length})`);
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

    const shelves = homeShelves ?? [];
    if (shelves.length > 0) {
      lines.push('');
      lines.push(`SHELVES EDITORIALES (${shelves.length} listas)`);
      lines.push('─'.repeat(40));
      shelves.forEach((shelf) => {
        const shelfTracks =
          (shelf as { tracks?: { artists?: { name: string }[]; title?: string }[]; title?: string })
            .tracks ?? [];
        lines.push(
          `▸ ${(shelf as { title?: string }).title ?? shelf.kind} · ${shelfTracks.length} canciones`
        );
        shelfTracks.forEach((t, i) => {
          const artists = t.artists?.map((a) => a.name).join(', ') ?? '';
          lines.push(`   ${i + 1}. ${artists} – ${t.title ?? ''}`);
        });
        lines.push('');
      });
    }

    const liked = likedTracks ?? [];
    if (liked.length > 0) {
      lines.push('');
      lines.push(`CANCIONES QUE TE GUSTAN (${liked.length})`);
      lines.push('─'.repeat(40));
      liked.forEach((lt, i) => {
        const t = (lt as { track?: { artists?: { name: string }[]; title?: string } }).track ?? lt;
        const artists =
          (t as { artists?: { name: string }[] }).artists?.map((a) => a.name).join(', ') ?? '';
        lines.push(`   ${i + 1}. ${artists} – ${(t as { title?: string }).title ?? ''}`);
      });
      lines.push('');
    }

    const catSeen = new Set<string>();
    const catalog: string[] = [];
    type MiniTrack = { id?: string; artists?: { name: string }[]; title?: string };
    const addTrackToCatalog = (t: MiniTrack) => {
      if (!t) return;
      const id = t.id ?? `${t.artists?.[0]?.name ?? ''}::${t.title ?? ''}`;
      if (!id || catSeen.has(id)) return;
      catSeen.add(id);
      const artists = t.artists?.map((a) => a.name).join(', ') ?? '';
      catalog.push(`${artists} – ${t.title ?? ''}`);
    };
    shelves.forEach((shelf) => {
      ((shelf as { tracks?: MiniTrack[] }).tracks ?? []).forEach(addTrackToCatalog);
    });
    liked.forEach((lt) => {
      addTrackToCatalog(((lt as { track?: MiniTrack }).track ?? lt) as MiniTrack);
    });
    (playHistory ?? []).forEach((h) => {
      addTrackToCatalog(((h as { track?: MiniTrack }).track ?? h) as MiniTrack);
    });
    (recommendedQueue ?? []).forEach((t) => addTrackToCatalog(t as MiniTrack));
    allPlaylists.forEach((pl) => pl.tracks.forEach((t) => addTrackToCatalog(t as MiniTrack)));

    const catalog1000 = catalog.slice(0, 1000);
    lines.push('');
    lines.push(`CATÁLOGO RECOMENDADO (${catalog1000.length} canciones únicas)`);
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
    : isDesktopEnv
      ? 'Windows'
      : 'Web';
  const versionSummary =
    nativeVersion && nativeVersion !== APP_VERSION
      ? `v${APP_VERSION} · Nativa v${nativeVersion}`
      : `v${APP_VERSION}`;

  const renderSectionContent = () => {
    if (normalizedSearch) {
      return (
        <div className="space-y-4">
          <SettingCard>
            {searchMatches.length === 0 ? (
              <div className="py-10 text-center text-[13px] pm-text-secondary">
                No se encontraron ajustes para «{settingsSearch}».
              </div>
            ) : (
              searchMatches.map((item) => (
                <SettingRow
                  key={item.id}
                  title={item.title}
                  description={`${item.categoryLabel} · ${item.description}`}
                  onClick={() => {
                    setActiveCategory(item.category);
                    setSettingsSearch('');
                  }}
                  right={
                    <span className="inline-flex items-center gap-1 rounded-[9px] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold pm-text-primary">
                      <span>Abrir</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  }
                />
              ))
            )}
          </SettingCard>
        </div>
      );
    }

    switch (activeCategory) {
      case 'cuenta':
        return (
          <div className="space-y-4">
            <h4 className="sr-only">Tu cuenta pMusic</h4>
            <SettingCard>
              <SettingRow
                title="Dispositivos conectados"
                description="Controla la reproducción en directo entre tu PC, móvil o web"
                right={
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      setDevicesSheetOpen(true);
                    }}
                    className="rounded-[9px] bg-white/[0.08] px-3.5 py-1.5 text-xs font-semibold text-emerald-400 transition-colors hover:bg-white/[0.14]"
                  >
                    Gestionar ({onlineDevices.length})
                  </button>
                }
              />
              <SettingRow
                title="Resumen de escucha"
                description={`${userProfile?.username ? `@${userProfile.username} · ` : ''}Estadísticas de 7 días, 30 días y todo el año`}
                right={
                  <button
                    type="button"
                    data-testid="settings-open-my-top-btn"
                    onClick={() => {
                      setSettingsOpen(false);
                      setActiveTab('Social');
                      setSocialSubTab('top');
                    }}
                    className="rounded-[9px] bg-white/[0.08] px-3.5 py-1.5 text-xs font-semibold pm-text-primary transition-colors hover:bg-white/[0.14]"
                  >
                    Abrir Mi Top
                  </button>
                }
              />
              <SwitchRow
                title="Compartir lo que escucho con amigos"
                description="Muestra en tiempo real qué canción escuchas a tus amigos aceptados"
                checked={shareListeningActivity}
                testId="settings-share-listening-toggle"
                onToggle={() => setShareListeningActivity(!shareListeningActivity)}
              />
              <SettingRow
                title="Avisos de nuevos lanzamientos"
                description="Notifica cuando tus artistas favoritos sacan música nueva"
                right={
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setNotificationsPanelOpen(true)}
                      className="rounded-[9px] bg-white/[0.07] px-3 py-1.5 text-xs font-semibold pm-text-secondary hover:bg-white/[0.12] hover:pm-text-primary"
                    >
                      Bandeja
                    </button>
                    <PMusicSwitch
                      checked={releaseNotificationsEnabled}
                      onChange={() => setReleaseNotificationsEnabled(!releaseNotificationsEnabled)}
                      ariaLabel="Avisos de nuevos lanzamientos"
                      testId="settings-release-notifications-toggle"
                    />
                  </div>
                }
              />
            </SettingCard>

            <SettingCard testId="settings-offline-storage-card">
              <SwitchRow
                title="Descargar solo con Wi-Fi"
                description="Evita descargas offline automáticas o manuales bajo red móvil."
                checked={wifiOnlyDownloads}
                testId="settings-wifi-only-toggle"
                onToggle={() => setWifiOnlyDownloads(!wifiOnlyDownloads)}
              />
              <SettingRow
                title={`Almacenamiento sin conexión (${offlineFormattedSize})`}
                description={`${offlineEntries.length} ${
                  offlineEntries.length === 1 ? 'canción guardada' : 'canciones guardadas'
                } en este dispositivo.`}
                right={
                  <button
                    type="button"
                    onClick={() => void clearOfflineCache()}
                    className="rounded-[9px] bg-rose-500/15 px-3.5 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/25"
                  >
                    Vaciar caché
                  </button>
                }
              >
                {offlineAutoPlaylistIds.length > 0 && (
                  <div className="space-y-1.5 rounded-[11px] border pm-border bg-black/20 p-2.5">
                    {offlineAutoPlaylistIds.map((plId) => {
                      const pl =
                        playlists.find((p) => p.id === plId) ??
                        sharedPlaylists.find((p) => p.id === plId);
                      if (!pl) return null;
                      return (
                        <div
                          key={plId}
                          className="flex items-center justify-between gap-2 rounded-[8px] px-2 py-1 text-xs"
                        >
                          <span className="truncate font-medium pm-text-primary">
                            {pl.name}{' '}
                            <span className="pm-text-tertiary">({pl.tracks.length})</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => void removePlaylistOffline(plId)}
                            className="shrink-0 rounded-[8px] bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25"
                          >
                            Quitar
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </SettingRow>
            </SettingCard>

            {isDesktopEnv && (
              <SettingCard testId="settings-desktop-tray-section">
                <SwitchRow
                  title="Minimizar a la bandeja al cerrar (X)"
                  description="Mantiene pMusic reproduciendo en segundo plano en la barra de tareas"
                  checked={minimizeToTrayOnClose}
                  testId="settings-minimize-to-tray-toggle"
                  onToggle={() => setMinimizeToTrayOnClose(!minimizeToTrayOnClose)}
                />
                <SwitchRow
                  title="Notificar al cambiar de canción minimizado"
                  description="Muestra un aviso silencioso de Windows al pasar a otra pista"
                  checked={desktopTrackNotifications}
                  testId="settings-tray-notifications-toggle"
                  onToggle={() => setDesktopTrackNotifications(!desktopTrackNotifications)}
                />
              </SettingCard>
            )}

            <SettingCard>
              {authState.connected ? (
                <>
                  <SettingRow
                    title="Tu perfil pMusic"
                    description="Personaliza tu foto, nombre visible y @usuario, o mira cómo te ven en pMusic"
                    right={
                      authState.userId ? (
                        <button
                          type="button"
                          data-testid="settings-view-own-profile-btn"
                          onClick={() => {
                            const uid = authState.userId;
                            setSettingsOpen(false);
                            if (uid) void openFriendProfile(uid);
                          }}
                          className="pm-btn-primary inline-flex items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-xs font-bold"
                        >
                          <User className="h-3.5 w-3.5" />
                          <span>Ver mi perfil</span>
                        </button>
                      ) : undefined
                    }
                  >
                    <div className="space-y-3 rounded-[12px] border pm-border bg-black/20 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <UserAvatar
                            src={profileAvatarDraft}
                            name={profileNameDraft || authState.email || 'P'}
                            size="lg"
                            showRing
                          />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold pm-text-primary">
                              {profileNameDraft.trim() || authState.displayName || 'Tu cuenta pMusic'}
                            </div>
                            <div className="truncate text-xs pm-text-secondary">
                              {profileUsernameDraft.trim()
                                ? `@${profileUsernameDraft.trim().replace(/^@+/, '')}`
                                : authState.email}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => avatarFileInputRef.current?.click()}
                            className="rounded-[9px] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold pm-text-primary hover:bg-white/[0.14]"
                          >
                            Subir imagen
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowAvatarUrlInput((v) => !v)}
                            className="rounded-[9px] bg-white/[0.06] px-3 py-1.5 text-xs font-medium pm-text-secondary hover:bg-white/[0.12]"
                          >
                            {showAvatarUrlInput ? 'Ocultar enlace' : 'Usar enlace'}
                          </button>
                          {profileAvatarDraft && (
                            <button
                              type="button"
                              onClick={() => setProfileAvatarDraft('')}
                              className="rounded-[9px] bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/15"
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
                          className="pm-input rounded-[9px] px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          aria-label="Nombre de usuario"
                          value={profileUsernameDraft}
                          onChange={(e) => setProfileUsernameDraft(e.target.value)}
                          placeholder="@usuario"
                          className="pm-input rounded-[9px] px-3 py-2 text-xs"
                        />
                      </div>

                      {showAvatarUrlInput && (
                        <input
                          type="url"
                          aria-label="URL de avatar (opcional)"
                          value={profileAvatarDraft.startsWith('data:') ? '' : profileAvatarDraft}
                          onChange={(e) => setProfileAvatarDraft(e.target.value)}
                          placeholder="Pega URL de foto de perfil (https://...)"
                          className="pm-input w-full rounded-[9px] px-3 py-2 text-xs"
                        />
                      )}

                      <div className="flex justify-end">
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
                          className="pm-btn-primary rounded-[9px] px-4 py-2 text-xs font-bold disabled:opacity-50"
                        >
                          {profileSaving ? 'Guardando...' : 'Guardar perfil'}
                        </button>
                      </div>
                    </div>
                  </SettingRow>
                  <SettingRow
                    title="Sesión en la nube activa"
                    description={authState.email ?? 'Cuenta conectada con sincronización automática'}
                    right={
                      <button
                        type="button"
                        onClick={() => void signOutSupabase()}
                        className="rounded-[9px] bg-rose-500/15 px-3.5 py-1.5 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/25"
                      >
                        Cerrar sesión
                      </button>
                    }
                  />
                  <SettingRow
                    title="Nombre de este dispositivo"
                    description="Así aparecerá este equipo en la lista de dispositivos conectados"
                    right={
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          aria-label="Nombre de este dispositivo"
                          value={deviceNameDraft}
                          onChange={(e) => setDeviceNameDraft(e.target.value)}
                          placeholder="Ej: Mi PC"
                          className="pm-input w-40 rounded-[9px] px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void setDeviceName(deviceNameDraft)}
                          className="pm-btn-primary rounded-[9px] px-3 py-1.5 text-xs font-semibold"
                        >
                          Guardar
                        </button>
                      </div>
                    }
                  />
                </>
              ) : (
                <SettingRow
                  title="Conectar cuenta pMusic"
                  description="Sincroniza playlists, historial y controla PC y móvil en directo"
                  right={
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
                      className="rounded-[9px] bg-white px-3.5 py-1.5 text-xs font-bold text-zinc-900 transition hover:bg-zinc-100 disabled:opacity-60"
                    >
                      Continuar con Google
                    </button>
                  }
                >
                  <div className="space-y-3 pt-1">
                    <SegmentedControl
                      ariaLabel="Modo de cuenta"
                      value={authTab}
                      onChange={(v) => {
                        setAuthTab(v);
                        setAuthNotice(null);
                      }}
                      options={[
                        { id: 'signup', label: 'Crear cuenta' },
                        { id: 'signin', label: 'Iniciar sesión' },
                      ]}
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="email"
                        aria-label="Correo electrónico"
                        placeholder="tu@email.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="pm-input rounded-[9px] px-3.5 py-2 text-xs"
                      />
                      <input
                        type="password"
                        aria-label="Contraseña"
                        placeholder="Contraseña (mín. 6 caracteres)"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pm-input rounded-[9px] px-3.5 py-2 text-xs"
                      />
                    </div>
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
                      className="pm-btn-primary rounded-[9px] px-4 py-2 text-xs font-bold disabled:opacity-60"
                    >
                      {authBusy
                        ? 'Conectando…'
                        : authTab === 'signup'
                          ? 'Crear cuenta pMusic'
                          : 'Iniciar sesión'}
                    </button>
                  </div>
                </SettingRow>
              )}
              {authNotice && (
                <div className="py-2.5">
                  <p
                    className={`text-xs font-medium ${
                      authNotice.kind === 'err' ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {authNotice.text}
                  </p>
                </div>
              )}
            </SettingCard>
          </div>
        );

      case 'reproduccion':
        return (
          <div className="space-y-4">
            <SettingCard>
              <SwitchRow
                title="Reproducir canciones similares automáticamente"
                description="Añade canciones similares de forma automática cuando finalice la cola."
                checked={autoplayEnabled}
                onToggle={() => setAutoplayEnabled(!autoplayEnabled)}
              />
              <SwitchRow
                testId="settings-always-shuffle-switch"
                title="Aleatorio siempre activo"
                description="Mantiene activado el orden aleatorio al abrir playlists y colas nuevas."
                checked={alwaysShuffle}
                onToggle={() => setAlwaysShuffle(!alwaysShuffle)}
              />
              <SwitchRow
                testId="settings-remaining-time-switch"
                title="Mostrar tiempo restante"
                description="Cuenta regresiva en lugar de duración total en la barra de reproducción."
                checked={showRemainingTime}
                onToggle={() => setShowRemainingTime(!showRemainingTime)}
              />
              <SwitchRow
                testId="settings-same-album-skip-switch"
                title="Omitir transición en el mismo álbum"
                description="Deja fija la portada cuando coincida entre pistas consecutivas."
                checked={skipSameAlbumCoverTransition}
                onToggle={() => setSkipSameAlbumCoverTransition(!skipSameAlbumCoverTransition)}
              />
              <SwitchRow
                testId="settings-marquee-switch"
                title="Texto deslizante si no cabe"
                description="Desplaza títulos y artistas largos en la barra inferior."
                checked={marqueeTextEnabled}
                onToggle={() => setMarqueeTextEnabled(!marqueeTextEnabled)}
              />
            </SettingCard>

            <SettingCard>
              <SettingRow
                title="Temporizador de sueño"
                description={
                  sleepTimerMode === 'minutes'
                    ? `Pausa automática en ${formatDurationSec(sleepTimerRemainingSec)}`
                    : sleepTimerMode === 'end_of_track'
                      ? 'Se pausará al terminar esta canción'
                      : 'Detiene la música automáticamente pasado un tiempo'
                }
                right={
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[15, 30, 45, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSleepTimer(m)}
                        className="rounded-[9px] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold pm-text-primary transition hover:bg-white/[0.15]"
                      >
                        {m}m
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSleepTimer('end_of_track')}
                      className={`rounded-[9px] px-3 py-1.5 text-xs font-semibold transition ${
                        sleepTimerMode === 'end_of_track'
                          ? 'bg-white/[0.18] pm-text-primary'
                          : 'bg-white/[0.08] pm-text-secondary hover:pm-text-primary'
                      }`}
                    >
                      Fin
                    </button>
                    {sleepTimerMode !== 'off' && (
                      <button
                        type="button"
                        onClick={() => cancelSleepTimer()}
                        className="rounded-[9px] bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                }
              />
              <SettingRow
                title="Tamaño de fuente en Letras Sing"
                description="Ajusta el tamaño del texto sincronizado en pantalla completa."
                right={
                  <SegmentedControl
                    ariaLabel="Tamaño de letras"
                    value={lyricsSize}
                    onChange={(sz) => setLyricsSize(sz)}
                    options={[
                      { id: 'normal', label: 'Compacto' },
                      { id: 'large', label: 'Grande' },
                      { id: 'xl', label: 'Gigante' },
                    ]}
                  />
                }
              />
              <SwitchRow
                title="Desenfoque de profundidad en versos inactivos"
                description="Mantiene el foco visual sobre la frase exacta que está sonando."
                checked={lyricsBlurEnabled}
                onToggle={() => setLyricsBlurEnabled(!lyricsBlurEnabled)}
              />
            </SettingCard>
          </div>
        );

      case 'audio':
        return (
          <div className="space-y-4">
            {isGuestInJam && (
              <div
                data-testid="settings-jam-audio-locked"
                className="flex items-center gap-2.5 rounded-[14px] border border-amber-400/30 bg-amber-500/12 px-4 py-3 text-xs font-semibold text-amber-200"
              >
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  Solo el jefe de la Jam puede cambiar esto (Ecualizador, Crossfade y Calidad)
                </span>
              </div>
            )}

            <div
              aria-disabled={isGuestInJam || undefined}
              className={
                isGuestInJam ? 'pointer-events-none select-none space-y-4 opacity-45' : 'space-y-4'
              }
            >
              <SettingCard>
                <SettingRow
                  title="Calidad de streaming"
                  description={
                    streamQuality === 'auto'
                      ? 'Se adapta automáticamente a tu señal para evitar cortes'
                      : streamQuality === 'high'
                        ? 'Hasta Opus 160 kbps · 48 kHz (máxima fidelidad)'
                        : streamQuality === 'medium'
                          ? 'AAC ~128 kbps · 44.1 kHz (equilibrada)'
                          : 'Ahorro de datos (~32–64 kbps)'
                  }
                  right={
                    <SegmentedControl
                      ariaLabel="Calidad de streaming"
                      testIdPrefix="settings-stream-quality"
                      value={streamQuality}
                      onChange={(q) => setStreamQuality(q)}
                      options={[
                        { id: 'auto', label: 'Auto' },
                        { id: 'high', label: 'Alta' },
                        { id: 'medium', label: 'Media' },
                        { id: 'low', label: 'Ahorro' },
                      ]}
                    />
                  }
                >
                  {streamQuality === 'auto' && (
                    <div
                      data-testid="settings-auto-quality-status"
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-semibold pm-text-primary"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      <span>{getAutoQualityStatusLabel()}</span>
                    </div>
                  )}
                </SettingRow>

                <SettingRow
                  title="Calidad de descargas"
                  description={
                    downloadQuality === 'lossless'
                      ? 'FLAC desde Google Drive (con respaldo en Alta)'
                      : downloadQuality === 'high'
                        ? 'Opus ~160 kbps · 48 kHz'
                        : downloadQuality === 'medium'
                          ? 'AAC ~128 kbps · 44.1 kHz'
                          : 'Ahorro ~64 kbps'
                  }
                  right={
                    <SegmentedControl<AudioDownloadQuality>
                      ariaLabel="Calidad de descargas"
                      testIdPrefix="settings-download-quality"
                      value={downloadQuality}
                      onChange={(q) => setDownloadQuality(q)}
                      options={[
                        { id: 'lossless', label: 'FLAC' },
                        { id: 'high', label: 'Alta' },
                        { id: 'medium', label: 'Media' },
                        { id: 'low', label: 'Ahorro' },
                      ]}
                    />
                  }
                />

                <SwitchRow
                  title="Normalización automática de volumen (LUFS)"
                  description="Mantiene un nivel estable entre pistas sin distorsionar."
                  checked={audioNormalization}
                  onToggle={() => setAudioNormalization(!audioNormalization)}
                />

                {audioNormalization && (
                  <SettingRow
                    title="Nivel objetivo de volumen"
                    description="Ajusta la intensidad final de la normalización."
                    right={
                      <SegmentedControl
                        ariaLabel="Nivel objetivo LUFS"
                        value={normalizationTarget}
                        onChange={(lvl) => setNormalizationTarget(lvl)}
                        options={[
                          { id: 'quiet', label: 'Suave' },
                          { id: 'normal', label: 'Estándar' },
                          { id: 'loud', label: 'Potente' },
                        ]}
                      />
                    }
                  />
                )}
              </SettingCard>

              <SettingCard>
                <SettingRow
                  title="Ecualizador gráfico de 5 bandas"
                  description="Ajusta bajos, presencia vocal y brillo en vivo sobre Web Audio 64-bit."
                  right={
                    <PMusicSwitch
                      checked={userEq.enabled}
                      ariaLabel="Ecualizador gráfico de 5 bandas"
                      onChange={() => setEqEnabled(!userEq.enabled)}
                    />
                  }
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {USER_EQ_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setEqPreset(preset.id)}
                          className={`rounded-[9px] px-3 py-1 text-xs font-semibold transition ${
                            userEq.preset === preset.id
                              ? 'pm-btn-primary'
                              : 'bg-white/[0.07] pm-text-secondary hover:bg-white/[0.12] hover:pm-text-primary'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                      {USER_EQ_FREQUENCIES_HZ.map((freq, idx) => {
                        const val = userEq.bandsDb[idx] ?? 0;
                        const pct = Math.round(((val + 12) / 24) * 100);
                        const label = freq >= 1000 ? `${(freq / 1000).toFixed(1)}k` : `${freq}`;
                        return (
                          <div
                            key={freq}
                            className="flex items-center gap-3 rounded-[11px] border pm-border bg-black/20 px-3 py-2 sm:flex-col sm:items-stretch sm:gap-1.5 sm:text-center"
                          >
                            <div className="w-12 shrink-0 text-left text-[11px] font-semibold pm-text-tertiary sm:w-auto sm:text-center">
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
                  </div>
                </SettingRow>

                <SettingRow
                  title="Crossfade seguro (0–12 s)"
                  description="Encadena canciones suavemente al finalizar cada pista."
                  right={
                    <PMusicSwitch
                      checked={safeCrossfade.enabled}
                      ariaLabel="Crossfade seguro"
                      onChange={() => setSafeCrossfade({ enabled: !safeCrossfade.enabled })}
                    />
                  }
                >
                  <div className="flex items-center gap-3">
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
                    <span className="tabular-nums w-10 text-right text-xs font-semibold pm-text-primary">
                      {safeCrossfade.durationSec} s
                    </span>
                  </div>
                </SettingRow>
              </SettingCard>

              <SettingCard>
                <SettingRow
                  title="Velocidad de reproducción"
                  description="Modifica el tempo de escucha en directo."
                  right={
                    <div className="flex flex-wrap items-center gap-1">
                      {[0.75, 0.85, 1, 1.15, 1.25, 1.5].map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => setPlaybackRate(rate)}
                          className={`tabular-nums rounded-[8px] px-2.5 py-1 text-xs font-semibold transition ${
                            Math.abs(playbackRate - rate) < 0.01
                              ? 'bg-white/[0.16] pm-text-primary'
                              : 'bg-white/[0.06] pm-text-secondary hover:pm-text-primary'
                          }`}
                        >
                          {rate}×
                        </button>
                      ))}
                    </div>
                  }
                />
                <SwitchRow
                  title="Conservar afinación al cambiar velocidad"
                  description="Evita distorsión de voz al acelerar o ralentizar pistas."
                  checked={preservesPitch}
                  onToggle={() => setPreservesPitch(!preservesPitch)}
                />
                <SettingRow
                  title="Balance estéreo (L / R)"
                  description={
                    stereoBalance === 0
                      ? 'Centrado equilibrado'
                      : stereoBalance < 0
                        ? `Canal izquierdo ${Math.abs(Math.round(stereoBalance * 100))}%`
                        : `Canal derecho ${Math.round(stereoBalance * 100)}%`
                  }
                  right={
                    stereoBalance !== 0 ? (
                      <button
                        type="button"
                        onClick={() => setStereoBalance(0)}
                        className="rounded-[9px] bg-white/[0.08] px-3 py-1 text-xs font-semibold pm-text-primary hover:bg-white/[0.14]"
                      >
                        Centrar
                      </button>
                    ) : null
                  }
                >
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
                </SettingRow>
                <SwitchRow
                  title="Audio Mono"
                  description="Une los canales izquierdo y derecho en uno solo."
                  checked={monoAudio}
                  onToggle={() => setMonoAudio(!monoAudio)}
                />
              </SettingCard>
            </div>
          </div>
        );

      case 'atajos':
        return (
          <div className="space-y-4">
            <SettingCard>
              {[
                ['Espacio', 'Play / Pausa', 'Controla la reproducción actual'],
                ['Ctrl + K  o  /', 'Buscador rápido', 'Abre Spotlight en cualquier pantalla'],
                ['← / →', 'Pista anterior / siguiente', 'Cambia de canción en la cola'],
                ['Shift + ← / →', 'Retroceder / Avanzar 5 s', 'Salto rápido dentro de la pista'],
                ['↑ / ↓', 'Subir / Bajar volumen', 'Ajusta el volumen maestro'],
                ['L', 'Letras Sing', 'Abre o cierra la vista de letras'],
                ['Q', 'Cola de reproducción', 'Abre o cierra el panel derecho'],
                ['Alt + ← / →', 'Atrás / Adelante', 'Navegación entre vistas recientes'],
                ['S / R', 'Aleatorio / Repetir', 'Alterna shuffle y bucle'],
                ['M', 'Silenciar audio', 'Mute / Unmute instantáneo'],
                ['Ctrl + Shift + M', 'Mini-Reproductor flotante', 'Abre o cierra la burbuja de escritorio'],
                ['Ctrl + Shift + L', 'Bloquear clics (Subtítulo)', 'Modo pasante en modo subtítulo'],
              ].map(([shortcut, title, desc]) => (
                <SettingRow
                  key={shortcut}
                  title={title}
                  description={desc}
                  right={
                    <kbd className="rounded-[8px] border pm-border bg-white/[0.06] px-2.5 py-1 font-mono text-[11.5px] font-semibold pm-text-primary">
                      {shortcut}
                    </kbd>
                  }
                />
              ))}
            </SettingCard>
          </div>
        );

      case 'apariencia':
        return (
          <div className="space-y-4">
            <SettingCard>
              <SettingRow
                title="Material de cristal"
                description="Elige el nivel de transparencia y reflejos en paneles y tarjetas."
                right={
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      data-testid="liquid-glass-toggle"
                      aria-checked={liquidGlassMode}
                      aria-label="Modo Liquid Glass integral"
                      onClick={() => setLiquidGlassMode(!liquidGlassMode)}
                      className="sr-only"
                    />
                    <SegmentedControl
                      ariaLabel="Material de cristal"
                      testIdPrefix="surface-style"
                      value={surfaceStyle}
                      onChange={(st) => setSurfaceStyle(st)}
                      options={[
                        { id: 'liquid-glass', label: 'Liquid Glass' },
                        { id: 'frosted-glass', label: 'Frosted' },
                        { id: 'simple', label: 'Sencillo' },
                      ]}
                    />
                  </div>
                }
              />
              <SwitchRow
                title="Fondo fluido vivo en Reproductor"
                description="Mueve suavemente los brillos de la portada al ritmo de los graves."
                checked={ambientMotionEnabled}
                testId="ambient-motion-toggle"
                onToggle={() => setAmbientMotionEnabled(!ambientMotionEnabled)}
              />
              <SwitchRow
                title="Visualizador espectral en vivo"
                description="Muestra barras animadas reactivas al audio en la vista de canción."
                checked={visualizerEnabled}
                onToggle={() => setVisualizerEnabled(!visualizerEnabled)}
              />
              <SwitchRow
                title="Modo ahorro gráfico"
                description="Sustituye paneles translúcidos por superficies sólidas para máximo FPS."
                checked={graphicSaverMode}
                onToggle={() => setGraphicSaverMode(!graphicSaverMode)}
              />
              <SwitchRow
                title="Reducir animaciones"
                description="Desactiva transiciones y animaciones cinemáticas en toda la app."
                checked={reducedMotionPref}
                onToggle={() => setReducedMotionPref(!reducedMotionPref)}
              />
            </SettingCard>

            <SettingCard>
              <SettingRow
                title="Tema visual"
                description="Paleta de colores, contraste y tipografía editorial."
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {PMUSIC_THEMES.map((theme) => {
                    const selected = themeId === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        data-testid={`theme-card-${theme.id}`}
                        aria-pressed={selected}
                        onClick={() => setTheme(theme.id)}
                        className={`flex flex-col justify-between gap-2 rounded-[13px] border p-3 text-left transition-all ${
                          selected
                            ? 'border-[var(--pm-accent-primary)] bg-white/[0.08] ring-1 ring-[var(--pm-accent-primary)]'
                            : 'pm-border bg-black/20 hover:bg-white/[0.05]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {theme.swatches.map((hex, i) => (
                              <span
                                key={`${theme.id}-${i}`}
                                className="h-3.5 w-3.5 rounded-full border border-black/30"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          {selected && (
                            <span className="pm-btn-primary inline-flex h-4 w-4 items-center justify-center rounded-full">
                              <Check className="h-2.5 w-2.5" />
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="text-[13px] font-bold pm-text-primary">{theme.name}</div>
                          <div className="text-[11px] pm-text-secondary">{theme.fontLabel}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </SettingRow>

              <SettingRow
                title="Color de acento personalizado"
                description="Aplica color a los controles activos, indicadores y botones."
              >
                <div className="flex flex-wrap gap-1.5">
                  {PMUSIC_ACCENT_PRESETS.map((preset) => {
                    const active = accentPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`accent-preset-${preset.id}`}
                        aria-pressed={active}
                        onClick={() => setAccentPreset(preset.id)}
                        className={`inline-flex items-center gap-2 rounded-[10px] border px-3 py-1.5 text-xs font-semibold transition-all ${
                          active
                            ? 'border-[var(--pm-accent-primary)] bg-white/[0.12] pm-text-primary'
                            : 'pm-border bg-black/20 pm-text-secondary hover:bg-white/[0.06] hover:pm-text-primary'
                        }`}
                      >
                        <span
                          className="h-3 w-3 rounded-full border border-black/30"
                          style={{ background: preset.swatchHex }}
                        />
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </SettingRow>

              {!isMobileViewport && (
                <SettingRow
                  title="Barra de reproducción inferior (PC)"
                  description="Diseño de los controles y línea de progreso en el reproductor de escritorio."
                >
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        { id: 'classic-center', label: 'Clásica Central' },
                        { id: 'ambient-dock', label: 'Ambiental Fluida' },
                        { id: 'floating-island', label: 'Isla Flotante' },
                        { id: 'minimal-wave', label: 'Minimalista' },
                      ] as const
                    ).map((dock) => {
                      const active = playerBarStyle === dock.id;
                      return (
                        <button
                          key={dock.id}
                          type="button"
                          data-testid={`dock-style-${dock.id}`}
                          aria-pressed={active}
                          onClick={() => setPlayerBarStyle(dock.id)}
                          className={`flex items-center justify-between gap-2 rounded-[11px] border px-3 py-2.5 text-left text-xs font-semibold transition-all ${
                            active
                              ? 'border-[var(--pm-accent-primary)] bg-white/[0.10] pm-text-primary'
                              : 'pm-border bg-black/20 pm-text-secondary hover:bg-white/[0.05] hover:pm-text-primary'
                          }`}
                        >
                          <span className="truncate">{dock.label}</span>
                          {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--pm-accent-primary)]" />}
                        </button>
                      );
                    })}
                  </div>
                </SettingRow>
              )}
            </SettingCard>
          </div>
        );

      case 'gdrive':
        return (
          <div className="space-y-4">
            <SettingCard testId="settings-gdrive-flac-section">
              <SettingRow
                title={
                  <span className="flex items-center gap-2">
                    <span>Biblioteca FLAC / Hi-Res en Google Drive</span>
                    {gdriveIndex.length > 0 && (
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10.5px] font-bold text-emerald-300">
                        {gdriveIndex.length} FLAC
                      </span>
                    )}
                  </span>
                }
                description="Reproduce y descarga pistas FLAC desde tu carpeta privada o compartida."
                right={
                  <PMusicSwitch
                    checked={gdriveFlacEnabled}
                    ariaLabel="Activar biblioteca FLAC en Google Drive"
                    onChange={() => setGdriveConfig({ enabled: !gdriveFlacEnabled })}
                  />
                }
              />
              <SettingRow
                title="Cuenta de Google Drive (OAuth)"
                description={
                  gdriveConnected
                    ? 'Conectado correctamente a Google Drive.'
                    : 'Conecta tu cuenta para acceder a carpetas privadas sin API Key.'
                }
                right={
                  <div className="flex items-center gap-2">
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
                      className="pm-btn-primary rounded-[9px] px-3.5 py-1.5 text-xs font-semibold"
                    >
                      {gdriveConnected ? 'Reconectar OAuth' : 'Conectar OAuth'}
                    </button>
                    {gdriveConnected && (
                      <button
                        type="button"
                        onClick={() => void disconnectGoogleDriveFlac()}
                        className="rounded-[9px] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/15"
                      >
                        Desconectar
                      </button>
                    )}
                  </div>
                }
              />
              <SettingRow
                title="Carpeta de música FLAC"
                description="Pega el enlace o ID de tu carpeta («Artista - Título.flac») y sincronízala."
                right={
                  <button
                    type="button"
                    onClick={() => setManageGdriveExpanded((v) => !v)}
                    className="rounded-[9px] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold pm-text-primary hover:bg-white/[0.14]"
                  >
                    {manageGdriveExpanded ? 'Ocultar' : 'Configurar'}
                  </button>
                }
              >
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={gdriveFolderInput}
                    onChange={(e) => setGdriveFolderInput(e.target.value)}
                    onBlur={() => setGdriveConfig({ folderUrlOrId: gdriveFolderInput })}
                    placeholder="https://drive.google.com/drive/folders/..."
                    className="pm-input flex-1 rounded-[9px] px-3 py-2 text-xs"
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
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[9px] bg-white/[0.10] px-3.5 py-2 text-xs font-semibold pm-text-primary hover:bg-white/[0.16] disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${gdriveSyncing ? 'animate-spin' : ''}`} />
                    <span>{gdriveSyncing ? 'Indexando...' : 'Sincronizar carpeta'}</span>
                  </button>
                </div>
                {manageGdriveExpanded && (
                  <div className="mt-3 space-y-1.5">
                    <label className="block text-[11px] font-semibold pm-text-secondary">
                      API Key opcional (si la carpeta es pública con lectura por enlace)
                    </label>
                    <input
                      type="password"
                      value={gdriveApiKeyInput}
                      onChange={(e) => setGdriveApiKeyInput(e.target.value)}
                      onBlur={() => setGdriveConfig({ apiKey: gdriveApiKeyInput })}
                      placeholder="AIza... (opcional si ya conectaste por OAuth)"
                      className="pm-input w-full rounded-[9px] px-3 py-1.5 text-xs"
                    />
                  </div>
                )}
                {gdriveLastError && (
                  <div className="mt-2.5 rounded-[9px] border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-200">
                    {gdriveLastError}
                  </div>
                )}
              </SettingRow>
            </SettingCard>
          </div>
        );

      case 'discord':
        return (
          <div className="space-y-4">
            <SettingCard>
              <SettingRow
                title="Estado de conexión"
                description={statusBadgeText}
                right={
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        discordRpcStatus.connected
                          ? 'bg-emerald-400'
                          : discordRpcStatus.status === 'needs_client_id'
                            ? 'bg-amber-400'
                            : 'bg-zinc-500'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await reconnectDiscordRpc();
                        showToast('Reconectando Discord RPC...');
                      }}
                      className="rounded-[9px] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold pm-text-primary hover:bg-white/[0.14]"
                    >
                      Reconectar
                    </button>
                  </div>
                }
              />
              <SettingRow title="Vista previa en tu perfil">
                <div className="rounded-[12px] border pm-border bg-black/25 p-3.5">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-[#99AAFF]">
                    <span>
                      Escuchando{' '}
                      {discordRpcConfig.displayMode === 'artist'
                        ? currentTrack.artists[0]?.name ?? 'pMusic'
                        : discordRpcConfig.displayMode === 'song'
                          ? currentTrack.title
                          : 'pMusic'}
                    </span>
                    <span className="rounded-full bg-[#5865F2]/20 px-2 py-0.5 text-[10px] text-[#C7D0FF]">
                      Rich Presence
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {discordRpcConfig.showArtwork && (
                      <div className="relative h-14 w-14 shrink-0">
                        <img
                          src={currentTrack.thumbnailHighUrl ?? currentTrack.thumbnailUrl}
                          alt={currentTrack.title}
                          className="h-14 w-14 rounded-[9px] object-cover"
                        />
                        <img
                          src="/pmusic-icon.png"
                          alt="pMusic"
                          className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full border-2 border-[#111116] bg-[#060608] object-cover"
                        />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="truncate text-[13px] font-bold pm-text-primary">
                        {currentTrack.title}
                      </div>
                      <div className="truncate text-xs pm-text-secondary">
                        {currentTrack.artists.map((a) => a.name).join(', ')}
                      </div>
                      {discordRpcConfig.showTimestamps && (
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
                      )}
                    </div>
                  </div>
                </div>
              </SettingRow>
            </SettingCard>

            <SettingCard>
              <SwitchRow
                title="Activar Discord Rich Presence"
                description="Sincroniza automáticamente cuando Discord Desktop está abierto en Windows."
                checked={discordRpcEnabled}
                onToggle={() => setDiscordRpcEnabled(!discordRpcEnabled)}
              />
              <SettingRow
                title='Qué mostrar junto a "Escuchando..."'
                description="Elige el título principal en tu estado de Discord."
                right={
                  <SegmentedControl
                    ariaLabel="Modo de texto Discord"
                    value={discordRpcConfig.displayMode}
                    onChange={(mode) => void setDiscordRpcConfig({ displayMode: mode })}
                    options={[
                      { id: 'song', label: 'Canción' },
                      { id: 'artist', label: 'Artista' },
                      { id: 'app', label: 'pMusic' },
                    ]}
                  />
                }
              />
              <SwitchRow
                title="Mostrar carátula del álbum"
                description="Envía la portada de la canción a tu tarjeta de Discord."
                checked={discordRpcConfig.showArtwork}
                onToggle={() =>
                  void setDiscordRpcConfig({ showArtwork: !discordRpcConfig.showArtwork })
                }
              />
              <SwitchRow
                title="Mostrar barra de progreso en directo"
                description="Muestra el minuto actual y la duración total de la canción."
                checked={discordRpcConfig.showTimestamps}
                onToggle={() =>
                  void setDiscordRpcConfig({ showTimestamps: !discordRpcConfig.showTimestamps })
                }
              />
              <SwitchRow
                title="Mantener presencia al pausar"
                description="Si se desactiva, limpia tu estado de Discord al pulsar Pausa."
                checked={discordRpcConfig.showWhenPaused}
                onToggle={() =>
                  void setDiscordRpcConfig({ showWhenPaused: !discordRpcConfig.showWhenPaused })
                }
              />
              <SettingRow
                title="Discord Application Client ID"
                description={`Oficial integrado: ${DEFAULT_DISCORD_CLIENT_ID}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="discord-client-id"
                    type="text"
                    placeholder={DEFAULT_DISCORD_CLIENT_ID}
                    value={clientIdInput}
                    onChange={(e) => setClientIdInput(e.target.value)}
                    className="pm-input tabular-nums min-w-[200px] flex-1 rounded-[9px] px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const targetId = clientIdInput.trim() || DEFAULT_DISCORD_CLIENT_ID;
                      setClientIdInput(targetId);
                      await setDiscordRpcConfig({ clientId: targetId }, true);
                      showToast('Configuración de Discord guardada');
                    }}
                    className="pm-btn-primary rounded-[9px] px-3.5 py-1.5 text-xs font-semibold"
                  >
                    Guardar
                  </button>
                  {clientIdInput.trim() !== DEFAULT_DISCORD_CLIENT_ID && (
                    <button
                      type="button"
                      onClick={async () => {
                        setClientIdInput(DEFAULT_DISCORD_CLIENT_ID);
                        await setDiscordRpcConfig({ clientId: DEFAULT_DISCORD_CLIENT_ID }, true);
                        showToast('ID oficial de pMusic restaurado');
                      }}
                      className="rounded-[9px] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold pm-text-secondary hover:pm-text-primary"
                    >
                      Restaurar oficial
                    </button>
                  )}
                </div>
                {discordRpcStatus.lastError && (
                  <p className="mt-2 text-xs text-rose-400">Detalle: {discordRpcStatus.lastError}</p>
                )}
              </SettingRow>
            </SettingCard>
          </div>
        );

      case 'almacenamiento':
        return (
          <div className="space-y-4">
            <SettingCard testId="settings-offline-storage-card">
              <SwitchRow
                title="Descargar solo con Wi-Fi"
                description="Evita descargas offline automáticas o manuales bajo red móvil."
                checked={wifiOnlyDownloads}
                testId="settings-wifi-only-toggle"
                onToggle={() => setWifiOnlyDownloads(!wifiOnlyDownloads)}
              />
              <SettingRow
                title={`Almacenamiento sin conexión (${offlineFormattedSize})`}
                description={`${offlineEntries.length} ${
                  offlineEntries.length === 1 ? 'canción guardada' : 'canciones guardadas'
                } en este dispositivo.`}
                right={
                  <div className="flex items-center gap-2">
                    {offlineAutoPlaylistIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setManageOfflineExpanded((v) => !v)}
                        className="rounded-[9px] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold pm-text-primary hover:bg-white/[0.14]"
                      >
                        {manageOfflineExpanded ? 'Ocultar' : `Listas (${offlineAutoPlaylistIds.length})`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void clearOfflineCache()}
                      className="rounded-[9px] bg-rose-500/15 px-3.5 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/25"
                    >
                      Vaciar caché
                    </button>
                  </div>
                }
              >
                {manageOfflineExpanded && offlineAutoPlaylistIds.length > 0 && (
                  <div className="space-y-1.5 rounded-[11px] border pm-border bg-black/20 p-2.5">
                    {offlineAutoPlaylistIds.map((plId) => {
                      const pl =
                        playlists.find((p) => p.id === plId) ??
                        sharedPlaylists.find((p) => p.id === plId);
                      if (!pl) return null;
                      return (
                        <div
                          key={plId}
                          className="flex items-center justify-between gap-2 rounded-[8px] px-2 py-1 text-xs"
                        >
                          <span className="truncate font-medium pm-text-primary">
                            {pl.name}{' '}
                            <span className="pm-text-tertiary">({pl.tracks.length})</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => void removePlaylistOffline(plId)}
                            className="shrink-0 rounded-[8px] bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25"
                          >
                            Quitar
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </SettingRow>
            </SettingCard>

            <SettingCard>
              <SettingRow
                title="Copia de seguridad portátil (JSON)"
                description="Exporta o restaura tus playlists locales y canciones favoritas."
                right={
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadJsonBackup}
                      className="pm-btn-primary inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-xs font-semibold"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Exportar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-[9px] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold pm-text-primary hover:bg-white/[0.14]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Restaurar</span>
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
                }
              />
              <SettingRow
                title="Exportar catálogo legible (TXT)"
                description="Descarga un listado en texto de todas tus playlists, Me gusta e historial."
                right={
                  <button
                    type="button"
                    data-testid="settings-export-playlists-list"
                    onClick={handleDownloadPlaylistsList}
                    className="inline-flex items-center gap-1.5 rounded-[9px] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold pm-text-primary hover:bg-white/[0.14]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Descargar TXT</span>
                  </button>
                }
              />
            </SettingCard>
          </div>
        );

      case 'acerca':
        return (
          <div className="space-y-4">
            <SettingCard>
              <SettingRow
                title="Versión de pMusic"
                description={`Ejecutándose en ${platformLabel}`}
                right={
                  <span className="rounded-[9px] border pm-border bg-white/[0.06] px-3 py-1 text-xs font-bold pm-text-primary">
                    pMusic {versionSummary}
                  </span>
                }
              />
              <SettingRow
                title="Política de privacidad"
                description="Cómo gestiona pMusic tus sesiones, biblioteca y caché."
                right={
                  <button
                    type="button"
                    onClick={() => void openExternalUrl('https://pmusic-olive.vercel.app/privacy')}
                    className="rounded-[9px] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold pm-text-primary hover:bg-white/[0.14]"
                  >
                    Abrir enlace
                  </button>
                }
              />
              <SettingRow
                title="Términos de servicio"
                description="Condiciones de uso de pMusic Web, Windows y Android."
                right={
                  <button
                    type="button"
                    onClick={() => void openExternalUrl('https://pmusic-olive.vercel.app/terms')}
                    className="rounded-[9px] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold pm-text-primary hover:bg-white/[0.14]"
                  >
                    Abrir enlace
                  </button>
                }
              />
            </SettingCard>
          </div>
        );
    }
  };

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
            aria-label="Volver"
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

        <div className="px-4 pt-2 pb-1">
          <div className="flex items-center gap-2 rounded-[11px] border pm-border bg-white/[0.05] px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 pm-text-tertiary" />
            <input
              type="text"
              value={settingsSearch}
              onChange={(e) => setSettingsSearch(e.target.value)}
              placeholder="Buscar ajustes..."
              aria-label="Buscar ajustes"
              className="w-full bg-transparent text-xs pm-text-primary placeholder:pm-text-tertiary focus:outline-none"
            />
          </div>
        </div>

        <nav
          role="tablist"
          aria-label="Categorías de ajustes"
          className="flex shrink-0 gap-1.5 overflow-x-auto border-b pm-border px-4 py-2.5 pm-no-scrollbar"
        >
          {visibleCategories.map((cat) => {
            const active = activeCategory === cat.id && !normalizedSearch;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                data-testid={`settings-category-${cat.id}`}
                aria-selected={active}
                onClick={() => {
                  setSettingsSearch('');
                  setActiveCategory(cat.id);
                }}
                className={`pm-pressable flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  active ? 'bg-white/[0.14] pm-text-primary shadow-sm' : 'pm-text-secondary bg-white/[0.04]'
                }`}
              >
                {cat.icon}
                <span className="whitespace-nowrap">{cat.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        <div
          key={`mobile-${activeCategory}-${normalizedSearch ? 'search' : 'view'}`}
          className="pm-tab-enter min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-[max(2.25rem,var(--pm-safe-bottom,env(safe-area-inset-bottom)))]"
        >
          <div className="mx-auto max-w-lg space-y-4">
            {renderSectionContent()}
          </div>
        </div>
      </div>
    );
  }

  const isLightTheme = themeId === 'nordic-light';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        onClick={() => setSettingsOpen(false)}
        className="pm-spotlight-backdrop absolute inset-0 bg-black/72"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ajustes de pMusic"
        data-testid="settings-view"
        className={`pm-modal-pop relative z-10 flex h-[84dvh] max-h-[730px] w-full max-w-[960px] overflow-hidden rounded-[22px] border pm-border shadow-[0_32px_90px_rgba(0,0,0,0.86)] ${
          isLightTheme ? 'bg-[#ECEEF2]' : 'bg-[#060608]'
        }`}
      >
        {/* Left Liner-style grouped navigation sidebar */}
        <aside
          className={`flex w-[236px] shrink-0 flex-col p-3 ${
            isLightTheme ? 'bg-[#ECEEF2]' : 'bg-[#060608]'
          }`}
        >
          {/* Top Search Input */}
          <div
            className={`mb-2 flex items-center gap-2 rounded-[11px] border px-3 py-2 ${
              isLightTheme
                ? 'border-black/10 bg-black/[0.04]'
                : 'border-white/[0.06] bg-white/[0.05]'
            }`}
          >
            <Search
              className={`h-3.5 w-3.5 shrink-0 ${isLightTheme ? 'text-black/45' : 'text-white/40'}`}
            />
            <input
              type="text"
              value={settingsSearch}
              onChange={(e) => setSettingsSearch(e.target.value)}
              placeholder="Buscar ajustes..."
              aria-label="Buscar ajustes"
              className={`w-full bg-transparent text-[12.5px] focus:outline-none ${
                isLightTheme
                  ? 'text-zinc-900 placeholder:text-zinc-400'
                  : 'text-white placeholder:text-white/40'
              }`}
            />
            {settingsSearch && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setSettingsSearch('')}
                className={
                  isLightTheme ? 'text-black/45 hover:text-black' : 'text-white/40 hover:text-white'
                }
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Grouped Category List */}
          <nav
            role="tablist"
            aria-label="Categorías de ajustes"
            className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-0.5 pm-no-scrollbar"
          >
            {GROUP_ORDER.map((groupName) => {
              const items = visibleCategories.filter((c) => c.group === groupName);
              if (items.length === 0) return null;
              return (
                <div key={groupName} className={groupName === 'top' ? 'pt-1 pb-1' : 'pt-3 pb-0.5'}>
                  {groupName !== 'top' && (
                    <div
                      className={`px-2.5 pb-1.5 text-[11px] font-medium ${
                        isLightTheme ? 'text-zinc-500' : 'text-white/40'
                      }`}
                    >
                      {groupName}
                    </div>
                  )}
                  <div className="space-y-0.5">
                    {items.map((cat) => {
                      const active = activeCategory === cat.id && !normalizedSearch;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          role="tab"
                          data-testid={`settings-category-${cat.id}`}
                          aria-selected={active}
                          onClick={() => {
                            setSettingsSearch('');
                            setActiveCategory(cat.id);
                          }}
                          className={`flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] transition-colors ${
                            active
                              ? isLightTheme
                                ? 'bg-black/[0.08] font-semibold text-zinc-950'
                                : 'bg-white/[0.11] font-semibold text-white'
                              : isLightTheme
                                ? 'font-medium text-zinc-600 hover:bg-black/[0.04] hover:text-zinc-950'
                                : 'font-medium text-white/65 hover:bg-white/[0.05] hover:text-white'
                          }`}
                        >
                          <span
                            className={
                              active
                                ? isLightTheme
                                  ? 'text-zinc-950'
                                  : 'text-white'
                                : isLightTheme
                                  ? 'text-zinc-500'
                                  : 'text-white/55'
                            }
                          >
                            {cat.icon}
                          </span>
                          <span className="truncate">{cat.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>

          <div
            data-testid="settings-app-version"
            className={`mt-1.5 flex items-center justify-between px-2.5 py-1 text-[10.5px] font-medium ${
              isLightTheme ? 'text-zinc-500' : 'text-white/35'
            }`}
          >
            <span>pMusic {versionSummary}</span>
            <span>{platformLabel}</span>
          </div>

          {/* Pinned Bottom User Account Card (Liner-inspired) */}
          <div
            className={`mt-1 flex items-center justify-between gap-2 rounded-[14px] border p-2.5 ${
              isLightTheme
                ? 'border-black/[0.08] bg-white/75'
                : 'border-white/[0.06] bg-white/[0.04]'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setSettingsSearch('');
                setActiveCategory('cuenta');
              }}
              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
            >
              <div className="relative shrink-0">
                <UserAvatar
                  src={userProfile?.avatarUrl || authState.avatarUrl}
                  name={
                    authState.connected
                      ? userProfile?.displayName || authState.email || 'P'
                      : 'P'
                  }
                  size="sm"
                  className="!h-8 !w-8 !rounded-[10px]"
                />
                {authState.connected && (
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 bg-emerald-400 ${
                      isLightTheme ? 'border-white' : 'border-[#060608]'
                    }`}
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div
                  className={`truncate text-[12.5px] font-semibold ${
                    isLightTheme ? 'text-zinc-900' : 'text-white'
                  }`}
                >
                  {authState.connected
                    ? userProfile?.displayName || authState.email?.split('@')[0] || 'Tu cuenta'
                    : 'Invitado'}
                </div>
                <div
                  className={`truncate text-[11px] ${
                    isLightTheme ? 'text-zinc-500' : 'text-white/45'
                  }`}
                >
                  {authState.connected
                    ? userProfile?.username
                      ? `@${userProfile.username}`
                      : authState.email || 'Conectado'
                    : 'Sin sesión'}
                </div>
              </div>
            </button>
            <button
              type="button"
              aria-label={authState.connected ? 'Cerrar sesión' : 'Iniciar sesión'}
              title={authState.connected ? 'Cerrar sesión' : 'Iniciar sesión'}
              onClick={() => {
                if (authState.connected) {
                  void signOutSupabase();
                } else {
                  setSettingsSearch('');
                  setActiveCategory('cuenta');
                }
              }}
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] transition ${
                isLightTheme
                  ? 'text-zinc-500 hover:bg-black/[0.06] hover:text-zinc-900'
                  : 'text-white/50 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              {authState.connected ? (
                <LogOut className="h-3.5 w-3.5" />
              ) : (
                <LogIn className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </aside>

        {/* Right Rounded Content Pane */}
        <main
          className={`m-2 ml-0 flex min-w-0 flex-1 flex-col overflow-hidden rounded-[18px] border ${
            isLightTheme
              ? 'border-black/[0.08] bg-white'
              : 'border-white/[0.06] bg-[#101014]'
          }`}
        >
          <header className="flex shrink-0 items-start justify-between gap-4 px-6 pt-5 pb-4">
            <div className="min-w-0">
              <h2 className="text-[21px] font-bold tracking-tight pm-text-primary">
                {normalizedSearch
                  ? `Resultados para «${settingsSearch.trim()}»`
                  : activeCategoryMeta.label}
              </h2>
              <p className="mt-0.5 text-[12.5px] pm-text-secondary">
                {normalizedSearch
                  ? `${searchMatches.length} coincidencia${searchMatches.length === 1 ? '' : 's'} encontrada${searchMatches.length === 1 ? '' : 's'}`
                  : activeCategoryMeta.subtitle}
              </p>
            </div>
            <button
              type="button"
              aria-label="Cerrar ajustes"
              onClick={() => setSettingsOpen(false)}
              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] transition ${
                isLightTheme
                  ? 'text-zinc-500 hover:bg-black/[0.06] hover:text-zinc-900'
                  : 'text-white/50 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div
            key={`${activeCategory}-${normalizedSearch ? 'search' : 'view'}`}
            className="pm-tab-enter min-h-0 flex-1 overflow-y-auto px-6 pb-6"
          >
            {renderSectionContent()}
          </div>
        </main>
      </div>
    </div>
  );
};
