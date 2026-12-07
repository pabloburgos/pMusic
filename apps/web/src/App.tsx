import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Download,
  Heart,
  Home,
  Library,
  ListMusic,
  ListStart,
  Loader2,
  Lock,
  Maximize2,
  Mic2,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  QrCode,
  Radio,
  Repeat,
  Repeat1,
  Search,
  Settings,
  Sliders,
  SlidersHorizontal,
  Timer,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import {
  AnimatedShuffleIcon,
  AnimatedSkipBackIcon,
  AnimatedSkipForwardIcon,
  RoundedPauseIcon,
  RoundedPlayIcon,
} from './components/TransportIcons.tsx';
import { formatDurationSec, type Track } from '@pmusic/core';
import {
  getLivePlaybackPosition,
  usePMusicStore,
  type MainNavTab,
} from './store/usePMusicStore.ts';
import {
  closeDesktopWindow,
  exitRealFullscreen,
  getRealFullscreen,
  isDesktopRuntime,
  isDesktopWindowMaximized,
  isElectronDesktopRuntime,
  isTauriDesktopRuntime,
  minimizeDesktopWindow,
  onDesktopWindowMaximizedChanged,
  onRealFullscreenChange,
  onTauriWindowRestored,
  supportsCustomDesktopWindowControls,
  toggleMaximizeDesktopWindow,
  toggleRealFullscreen,
} from './platform/web-bridge.ts';
import { PMusicLogo } from './components/PMusicLogo.tsx';
import { MarqueeText } from './components/MarqueeText.tsx';
import { OverlayScrollbar } from './components/OverlayScrollbar.tsx';
import { useDelayedBuffering } from './hooks/useDelayedBuffering.ts';
import { TrackArtwork } from './components/TrackArtwork.tsx';
import { runSplashAutoUpdateCheck } from './utils/app-updater.ts';
import { SpotlightSearchModal } from './components/SpotlightSearchModal.tsx';
import { AppToast, TrackContextMenu } from './components/TrackMenu.tsx';
import { PlaylistOptionsMenu } from './components/PlaylistOptionsMenu.tsx';
import { LiquidHeartIcon } from './components/LiquidHeartIcon.tsx';
import { PlaylistCoverArt } from './components/PlaylistCoverArt.tsx';
import { resolvePlaylistCoverInfo } from './utils/playlist-artwork.ts';
import { ArtistLinks } from './components/ArtistLinks.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { MobileHubPage } from './components/MobileHubPage.tsx';
import { TrackInfoModal } from './components/TrackInfoModal.tsx';
import { AuthOnboardingModal } from './components/AuthOnboardingModal.tsx';
import { AddToPlaylistModal } from './components/AddToPlaylistModal.tsx';
import { CreatePlaylistModal } from './components/CreatePlaylistModal.tsx';
import { UserAvatar } from './components/UserAvatar.tsx';
import { ReleaseNotificationsModal } from './components/ReleaseNotificationsModal.tsx';
import { VolumeHoverPopover } from './components/VolumeHoverPopover.tsx';
import { useRotatingSearchPlaceholder } from './utils/search-placeholders.ts';
import { syncNativeSystemBars } from './utils/system-bars.ts';
import { FreeTrackDragOverlay } from './components/FreeTrackDragOverlay.tsx';
import {
  endFreeTrackDrag,
  hitTestTrackDropTarget,
  startFreeTrackDrag,
  subscribeFreeTrackDrag,
  updateFreeTrackDrag,
} from './utils/free-track-drag.ts';

const PlaylistAppearanceModal = lazy(() =>
  import('./components/PlaylistAppearanceModal.tsx').then((m) => ({
    default: m.PlaylistAppearanceModal,
  }))
);
const CarModeView = lazy(() =>
  import('./components/CarModeView.tsx').then((m) => ({
    default: m.CarModeView,
  }))
);
const PMusicRecapModal = lazy(() =>
  import('./components/recap/PMusicRecapModal.tsx').then((m) => ({
    default: m.PMusicRecapModal,
  }))
);
const SocialScreen = lazy(() =>
  import('./components/SocialScreen.tsx').then((m) => ({
    default: m.SocialScreen,
  }))
);
const PublicJamGuestPage = lazy(() =>
  import('./components/PublicJamGuestPage.tsx').then((m) => ({
    default: m.PublicJamGuestPage,
  }))
);
const SharedPlaylistLinkModal = lazy(() =>
  import('./components/SharedPlaylistLinkModal.tsx').then((m) => ({
    default: m.SharedPlaylistLinkModal,
  }))
);
import {
  clearDraggedPlaylistId,
  clearDraggedTrack,
  getDraggedPlaylistId,
  getDraggedTrack,
  PLAYLIST_DRAG_MIME,
  readDraggedPlaylistId,
  readTracksFromDropEvent,
  setDraggedPlaylistId,
  setDraggedTrack,
} from './utils/track-dnd.ts';
import { TrackMarqueeSelector } from './components/TrackMarqueeSelector.tsx';
import {
  DetailViewPanel,
  HomeScreen,
  LibraryScreen,
  SearchScreen,
} from './components/Screens.tsx';
import {
  DevicesConnectSheet,
  DjPopover,
  EqAndCrossfadeSheet,
  ImportPlaylistModal,
  JamInviteModal,
  JamJoinAudioModal,
  NowPlayingSheet,
} from './components/Overlays.tsx';
import { AudioQualityBadge } from './components/AudioQualityBadge.tsx';

export function dismissBootSplashElement(): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('pm-boot-splash');
  if (!el || el.classList.contains('pm-splash-hide')) return;
  el.classList.add('pm-splash-hide');
  setTimeout(() => el.remove(), 360);
}

const TabPageSkeleton: React.FC = () => (
  <div aria-hidden="true" data-testid="tab-page-skeleton" className="space-y-6 py-2">
    <div className="pm-skeleton-shimmer h-8 w-44 rounded-lg" />
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="space-y-2">
          <div className="pm-skeleton-shimmer aspect-square w-full rounded-[14px]" />
          <div className="pm-skeleton-shimmer h-3.5 w-3/4 rounded" />
          <div className="pm-skeleton-shimmer h-2.5 w-1/2 rounded" />
        </div>
      ))}
    </div>
    <div className="space-y-2 pt-2">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex h-14 items-center gap-3 rounded-[10px] px-2">
          <div className="pm-skeleton-shimmer h-10 w-10 shrink-0 rounded-[8px]" />
          <div className="flex-1 space-y-1.5">
            <div className="pm-skeleton-shimmer h-3.5 w-48 max-w-[65%] rounded" />
            <div className="pm-skeleton-shimmer h-2.5 w-28 max-w-[40%] rounded" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

function resolvePublicJamCodeFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const pathMatch = window.location.pathname.match(/^\/jam\/([A-Za-z0-9]{4,12})\/?$/);
  if (pathMatch?.[1]) return pathMatch[1].toUpperCase();
  const qp = new URLSearchParams(window.location.search).get('jam');
  if (qp && /^[A-Za-z0-9]{4,12}$/.test(qp.trim())) return qp.trim().toUpperCase();
  return null;
}

function hasStoredBrowserAuthSession(): boolean {
  if (typeof window === 'undefined') return false;
  if (isElectronDesktopRuntime() || window.location?.hostname === 'appassets.pmusic.local') {
    return true;
  }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && /^sb-.*-auth-token$/.test(k)) {
        const val = localStorage.getItem(k);
        if (val && val.includes('access_token')) return true;
      }
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

export const App: React.FC = () => {
  const publicJamCode = resolvePublicJamCodeFromLocation();

  useEffect(() => {
    if (publicJamCode && !hasStoredBrowserAuthSession()) {
      dismissBootSplashElement();
    }
  }, [publicJamCode]);

  if (publicJamCode) {
    if (hasStoredBrowserAuthSession()) {
      return <PMusicMainApp initialJamCode={publicJamCode} />;
    }
    return <PublicJamGuestPage code={publicJamCode} />;
  }

  return <PMusicMainApp />;
};

const SidebarDjTransitionBar: React.FC = React.memo(() => {
  const active = usePMusicStore((s) => s.isTransitioning && !s.nowPlayingOpen && !s.isAppHidden);
  const fillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!active || typeof requestAnimationFrame !== 'function') return;
    let rafId = 0;
    const tick = () => {
      const p = Math.max(0, Math.min(1, getLivePlaybackPosition().transitionProgress01));
      if (fillRef.current) {
        fillRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
    };
  }, [active]);

  if (!active) return null;
  return (
    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-purple-500/20">
      <div
        ref={fillRef}
        className="h-full w-full origin-left rounded-full bg-purple-500 will-change-transform"
        style={{
          transform: `scaleX(${Math.max(0, Math.min(1, getLivePlaybackPosition().transitionProgress01)).toFixed(4)})`,
        }}
      />
    </div>
  );
});
SidebarDjTransitionBar.displayName = 'SidebarDjTransitionBar';

const MobileMiniProgressBar: React.FC = React.memo(() => {
  const { posSec, durSec } = usePMusicStore(
    useShallow((s) => ({
      posSec: s.nowPlayingOpen ? 0 : s.positionSec,
      durSec: Math.max(1, s.durationSec),
    }))
  );
  const pct = Math.max(0, Math.min(100, (posSec / durSec) * 100));
  return (
    <div className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-[var(--pm-slider-track)]">
      <div
        className="h-full w-full rounded-full will-change-transform"
        style={{
          transform: `translate3d(${(pct - 100).toFixed(4)}%, 0, 0)`,
          backgroundColor: 'var(--pm-slider-active)',
        }}
      />
    </div>
  );
});
MobileMiniProgressBar.displayName = 'MobileMiniProgressBar';

const SleepTimerCountdownLabel: React.FC<{ mode: string }> = React.memo(({ mode }) => {
  const remainingSec = usePMusicStore((s) =>
    mode === 'end_of_track' ? 0 : s.sleepTimerRemainingSec
  );
  return (
    <span className="tabular-nums">
      {mode === 'end_of_track' ? 'Fin de pista' : formatDurationSec(remainingSec)}
    </span>
  );
});
SleepTimerCountdownLabel.displayName = 'SleepTimerCountdownLabel';

const PMusicMainApp: React.FC<{ initialJamCode?: string | null }> = ({ initialJamCode = null }) => {
  const {
    initApp,
    appReady,
    homeFeedReady,
    activeTab,
    libraryCategory,
    sidebarCollapsed: storedSidebarCollapsed,
    rightPanelOpen,
    socialSubTab,
    activeDetailView,
    canGoBack,
    canGoForward,
    currentTrack,
    queue,
    queueIndex,
    shuffleEnabled,
    repeatMode,
    isPlaying,
    isBuffering,
    durationSec,
    volume,
    djMode,
    isTransitioning,
    activeTransitionType,
    transitionDurationSec,
    activeTransitionPlan,
    trackAnalyses,
    likedTracks,
    offlineDownloads,
    offlineEntries,
    playlists,
    playlistAppearances,
    playlistAppearanceModal,
    carModeOpen,
    wrappedModalOpen,
    nowPlayingOpen,
    eqSheetOpen,
    djPopoverOpen,
    audioPanelTab,
    outgoingTransitionTrack,
    incomingTransitionTrack,
    devicesSheetOpen,
    remoteControlledDeviceId,
    remoteDeviceSnapshot,
    onlineDevices,
    importModalOpen,
    settingsOpen,
    mobileHubOpen,
    spotlightOpen,
    themeId,
    playerBarStyle,
    currentAudioQuality,
    reducedMotionPref,
    isAppHidden,
    marqueeTextEnabled,
    sleepTimerMode,
    authState,
    userProfile,
    sharedPlaylists,
    friendActivities,
    unreadDmCounts,
    activeJamSession,
    activeJamRole,
    globalActiveJams,
    releaseNotifications,
    setAuthOnboardingOpen,
    setActiveTab,
    setSidebarCollapsed,
    setRightPanelOpen,
    setNowPlayingOpen,
    setNowPlayingTab,
    setEqSheetOpen,
    setDjPopoverOpen,
    setDevicesSheetOpen,
    setImportModalOpen,
    setCreatePlaylistModalOpen,
    setSettingsOpen,
    setMobileHubOpen,
    setSpotlightOpen,
    playFromVoiceQuery,
    setLibraryCategory,
    openLocalPlaylistDetail,
    openSharedPlaylistDetail,
    openFriendProfile,
    openPlaylistContextMenu,
    closeDetailView,
    navigateBack,
    navigateForward,
    selectAllTracks,
    clearTrackSelection,
    addTracksToPlaylistBatch,
    reorderPlaylists,
    playTrack,
    togglePlayPause,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeatMode,
    seekTo,
    setVolume,
    toggleMute,
    toggleLike,
    likeTrackIfNeeded,
    addTrackToPlaylist,
    moveQueueItem,
    removeQueueItem,
    addToQueue,
    playNextInQueue,
    insertTracksIntoQueueAt,
    addTrackToActiveJam,
    modifyJamQueueAsGuest,
    joinJamInApp,
    openJamJoinPrompt,
    setJamInviteModalOpen,
    setNotificationsPanelOpen,
    searchTracksForPlaylist,
    openTrackMenu,
    showToast,
    downloadTrackOffline,
    toggleDjMode,
  } = usePMusicStore(
    useShallow((s) => ({
      initApp: s.initApp,
      appReady: s.appReady,
      homeFeedReady: s.homeFeedReady,
      activeTab: s.activeTab,
      libraryCategory: s.libraryCategory,
      sidebarCollapsed: s.sidebarCollapsed,
      rightPanelOpen: s.rightPanelOpen,
      socialSubTab: s.socialSubTab,
      activeDetailView: s.activeDetailView,
      canGoBack: s.canGoBack,
      canGoForward: s.canGoForward,
      currentTrack: s.currentTrack,
      queue: s.queue,
      queueIndex: s.queueIndex,
      shuffleEnabled: s.shuffleEnabled,
      repeatMode: s.repeatMode,
      isPlaying: s.isPlaying,
      isBuffering: s.isBuffering,
      durationSec: s.durationSec,
      volume: s.volume,
      djMode: s.djMode,
      isTransitioning: s.isTransitioning,
      activeTransitionType: s.activeTransitionType,
      transitionDurationSec: s.transitionDurationSec,
      activeTransitionPlan: s.activeTransitionPlan,
      trackAnalyses: s.trackAnalyses,
      likedTracks: s.likedTracks,
      offlineDownloads: s.offlineDownloads,
      offlineEntries: s.offlineEntries,
      playlists: s.playlists,
      playlistAppearances: s.playlistAppearances,
      playlistAppearanceModal: s.playlistAppearanceModal,
      carModeOpen: s.carModeOpen,
      wrappedModalOpen: s.wrappedModalOpen,
      nowPlayingOpen: s.nowPlayingOpen,
      eqSheetOpen: s.eqSheetOpen,
      djPopoverOpen: s.djPopoverOpen,
      audioPanelTab: s.audioPanelTab,
      outgoingTransitionTrack: s.outgoingTransitionTrack,
      incomingTransitionTrack: s.incomingTransitionTrack,
      devicesSheetOpen: s.devicesSheetOpen,
      remoteControlledDeviceId: s.remoteControlledDeviceId,
      remoteDeviceSnapshot: s.remoteDeviceSnapshot,
      onlineDevices: s.onlineDevices,
      importModalOpen: s.importModalOpen,
      settingsOpen: s.settingsOpen,
      mobileHubOpen: s.mobileHubOpen,
      spotlightOpen: s.spotlightOpen,
      themeId: s.themeId,
      playerBarStyle: s.playerBarStyle,
      currentAudioQuality: s.currentAudioQuality,
      reducedMotionPref: s.reducedMotionPref,
      isAppHidden: s.isAppHidden,
      marqueeTextEnabled: s.marqueeTextEnabled,
      sleepTimerMode: s.sleepTimerMode,
      authState: s.authState,
      userProfile: s.userProfile,
      sharedPlaylists: s.sharedPlaylists,
      friendActivities: s.friendActivities,
      unreadDmCounts: s.unreadDmCounts,
      activeJamSession: s.activeJamSession,
      activeJamRole: s.activeJamRole,
      globalActiveJams: s.globalActiveJams,
      releaseNotifications: s.releaseNotifications,
      setAuthOnboardingOpen: s.setAuthOnboardingOpen,
      setActiveTab: s.setActiveTab,
      setSidebarCollapsed: s.setSidebarCollapsed,
      setRightPanelOpen: s.setRightPanelOpen,
      setNowPlayingOpen: s.setNowPlayingOpen,
      setNowPlayingTab: s.setNowPlayingTab,
      setEqSheetOpen: s.setEqSheetOpen,
      setDjPopoverOpen: s.setDjPopoverOpen,
      setDevicesSheetOpen: s.setDevicesSheetOpen,
      setImportModalOpen: s.setImportModalOpen,
      setCreatePlaylistModalOpen: s.setCreatePlaylistModalOpen,
      setSettingsOpen: s.setSettingsOpen,
      setMobileHubOpen: s.setMobileHubOpen,
      setSpotlightOpen: s.setSpotlightOpen,
      playFromVoiceQuery: s.playFromVoiceQuery,
      setLibraryCategory: s.setLibraryCategory,
      openLocalPlaylistDetail: s.openLocalPlaylistDetail,
      openSharedPlaylistDetail: s.openSharedPlaylistDetail,
      openFriendProfile: s.openFriendProfile,
      openPlaylistContextMenu: s.openPlaylistContextMenu,
      closeDetailView: s.closeDetailView,
      navigateBack: s.navigateBack,
      navigateForward: s.navigateForward,
      selectAllTracks: s.selectAllTracks,
      clearTrackSelection: s.clearTrackSelection,
      addTracksToPlaylistBatch: s.addTracksToPlaylistBatch,
      reorderPlaylists: s.reorderPlaylists,
      playTrack: s.playTrack,
      togglePlayPause: s.togglePlayPause,
      nextTrack: s.nextTrack,
      prevTrack: s.prevTrack,
      toggleShuffle: s.toggleShuffle,
      cycleRepeatMode: s.cycleRepeatMode,
      seekTo: s.seekTo,
      setVolume: s.setVolume,
      toggleMute: s.toggleMute,
      toggleLike: s.toggleLike,
      likeTrackIfNeeded: s.likeTrackIfNeeded,
      addTrackToPlaylist: s.addTrackToPlaylist,
      moveQueueItem: s.moveQueueItem,
      removeQueueItem: s.removeQueueItem,
      addToQueue: s.addToQueue,
      playNextInQueue: s.playNextInQueue,
      insertTracksIntoQueueAt: s.insertTracksIntoQueueAt,
      addTrackToActiveJam: s.addTrackToActiveJam,
      modifyJamQueueAsGuest: s.modifyJamQueueAsGuest,
      joinJamInApp: s.joinJamInApp,
      openJamJoinPrompt: s.openJamJoinPrompt,
      setJamInviteModalOpen: s.setJamInviteModalOpen,
      setNotificationsPanelOpen: s.setNotificationsPanelOpen,
      searchTracksForPlaylist: s.searchTracksForPlaylist,
      openTrackMenu: s.openTrackMenu,
      showToast: s.showToast,
      downloadTrackOffline: s.downloadTrackOffline,
      toggleDjMode: s.toggleDjMode,
    }))
  );
  const initialDockPosSec = usePMusicStore.getState().positionSec;
  const { abLoop, trackBookmarksById, trackTrimById } = usePMusicStore(
    useShallow((s) => ({
      abLoop: s.abLoop,
      trackBookmarksById: s.trackBookmarksById,
      trackTrimById: s.trackTrimById,
    }))
  );

  const isElectronDesktop = isDesktopRuntime();
  const hasCustomWindowControls = supportsCustomDesktopWindowControls();
  const [isWindowMaximized, setIsWindowMaximized] = useState(false);

  useEffect(() => {
    if (!hasCustomWindowControls) return;
    let active = true;
    void isDesktopWindowMaximized().then((m) => {
      if (active) setIsWindowMaximized(Boolean(m));
    });
    const unsub = onDesktopWindowMaximizedChanged((m) => setIsWindowMaximized(m));
    return () => {
      active = false;
      unsub();
    };
  }, [hasCustomWindowControls]);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(() =>
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1280, height: 800 }
  );
  const isDesktopWindowApp = isDesktopRuntime();
  const isMobileViewport = !isDesktopWindowApp && viewportSize.width < 768;
  const isExtraSmallDesktop = !isMobileViewport && viewportSize.width < 680;
  const isShortViewport = !isMobileViewport && viewportSize.height <= 740;
  const autoCollapseLeftSidebar = !isMobileViewport && viewportSize.width < 1260;
  const [manualSidebarExpandedBelow1260, setManualSidebarExpandedBelow1260] = useState(false);
  const sidebarCollapsed =
    isExtraSmallDesktop ||
    storedSidebarCollapsed ||
    (autoCollapseLeftSidebar && !manualSidebarExpandedBelow1260);
  const wasBelow1260Ref = useRef(autoCollapseLeftSidebar);
  const topSearchPlaceholder = useRotatingSearchPlaceholder({ paused: spotlightOpen });
  const [sidebarDropTargetId, setSidebarDropTargetId] = useState<string | null>(null);
  const [sidebarReorderTargetId, setSidebarReorderTargetId] = useState<string | null>(null);
  const [freeDragHoverTarget, setFreeDragHoverTarget] = useState<{
    playlistId: string | null;
    liked: boolean;
  }>({ playlistId: null, liked: false });
  useEffect(() => {
    return subscribeFreeTrackDrag((snap) => {
      setFreeDragHoverTarget({
        playlistId: snap?.dropPlaylistId ?? null,
        liked: Boolean(snap?.dropLiked),
      });
    });
  }, []);
  const [dockHoverVisible, setDockHoverVisible] = useState<boolean>(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const [dockHeartBurstKey, setDockHeartBurstKey] = useState(0);
  const [dockHeartPhase, setDockHeartPhase] = useState<'idle' | 'fading-in'>('idle');
  const [sidebarDragOverIdx, setSidebarDragOverIdx] = useState<number | null>(null);
  const [sidebarPointerDragShift, setSidebarPointerDragShift] = useState<{
    key: string;
    fromIdx: number;
    targetIdx: number;
    rowHeight: number;
    insideList: boolean;
  } | null>(null);
  const sidebarQueueRef = useRef<HTMLDivElement | null>(null);
  const [sidebarQueueDropPos, setSidebarQueueDropPos] = useState<{
    idx: number;
    edge: 'top' | 'bottom';
  } | null>(null);
  const [sidebarQueueHeaderDrop, setSidebarQueueHeaderDrop] = useState(false);
  const [sidebarQueueEndDrop, setSidebarQueueEndDrop] = useState(false);
  const [sidebarSearchQuery, setSidebarSearchQuery] = useState('');
  const [sidebarSearchResults, setSidebarSearchResults] = useState<Track[]>([]);
  const [sidebarSearchLoading, setSidebarSearchLoading] = useState(false);
  const [sidebarAddedIds, setSidebarAddedIds] = useState<Record<string, boolean>>({});
  const [dockTransportAnim, setDockTransportAnim] = useState<
    'prev' | 'next' | 'play' | 'shuffle' | 'repeat' | null
  >(null);
  const [smoothDockPosSec, setSmoothDockPosSec] = useState<number>(initialDockPosSec);
  const [dockDisplayDurSec, setDockDisplayDurSec] = useState<number>(durationSec);
  const [islandMenuOpen, setIslandMenuOpen] = useState(false);
  const [isDockReceding, setIsDockReceding] = useState(false);
  const [isRealFullscreen, setIsRealFullscreen] = useState(false);
  const [sharedLinkCode, setSharedLinkCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const qp = new URLSearchParams(window.location.search).get('playlist');
    if (qp) return qp.trim().toUpperCase();
    const pm = window.location.pathname.match(/^\/playlist\/([A-Za-z0-9]{4,16})\/?$/);
    return pm ? pm[1]!.toUpperCase() : null;
  });
  const initialJamHandledRef = useRef(false);

  useEffect(() => {
    if (!initialJamCode || !appReady || initialJamHandledRef.current) return;
    if (authState.connected) {
      initialJamHandledRef.current = true;
      openJamJoinPrompt(initialJamCode);
    }
  }, [initialJamCode, appReady, authState.connected, openJamJoinPrompt]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onWidgetOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<{ kind?: string; id?: string }>).detail;
      if (!detail?.id) return;
      const st = usePMusicStore.getState();
      if (detail.kind === 'playlist') {
        st.openLocalPlaylistDetail(detail.id);
        const pl = st.playlists.find((p) => p.id === detail.id);
        if (pl && pl.tracks.length > 0) {
          st.recordPlaylistPlay(pl);
          void st.playCollection(pl.tracks, { isPlaylist: true });
        }
      } else if (detail.kind === 'shared_playlist') {
        st.openSharedPlaylistDetail(detail.id);
        const spl = st.sharedPlaylists.find((p) => p.id === detail.id);
        if (spl && spl.tracks.length > 0) {
          void st.playCollection(spl.tracks, { isPlaylist: true });
        }
      } else {
        const allPool = [
          ...st.playHistory.map((h) => h.track),
          ...st.playlists.flatMap((p) => p.tracks),
          ...st.likedTracks.map((l) => l.track),
        ];
        const found = allPool.find((t) => t.id === detail.id);
        if (found) {
          void st.playTrack(found);
        }
      }
    };
    window.addEventListener('pmusic:widget-open-item', onWidgetOpen);
    return () => window.removeEventListener('pmusic:widget-open-item', onWidgetOpen);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOpenShared = (ev: Event) => {
      const code = (ev as CustomEvent<string>).detail;
      if (typeof code === 'string' && code.trim()) {
        setSharedLinkCode(code.trim().toUpperCase());
      }
    };
    window.addEventListener('pmusic:open-shared-playlist', onOpenShared);
    return () => window.removeEventListener('pmusic:open-shared-playlist', onOpenShared);
  }, []);
  const [dockColorWave, setDockColorWave] = useState<{ key: string; prevColor: string } | null>(
    null
  );
  const showBuffering = useDelayedBuffering(isBuffering, 500);
  const joinableGlobalJamCount = globalActiveJams.filter(
    (j) => j.active && j.code !== activeJamSession?.code && j.hostUserId !== authState.userId
  ).length;
  const unreadReleaseCount =
    releaseNotifications.filter((n) => !n.read).length + joinableGlobalJamCount;

  useEffect(() => {
    let active = true;
    void getRealFullscreen().then((fs) => {
      if (active) setIsRealFullscreen(fs);
    });
    const unsub = onRealFullscreenChange((fs) => {
      setIsRealFullscreen(fs);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const swipeStartXRef = useRef<number | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const heartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dockBarRef = useRef<HTMLElement | null>(null);
  const ambientFillRef = useRef<HTMLDivElement | null>(null);
  const islandFillRef = useRef<HTMLDivElement | null>(null);
  const waveFillRef = useRef<HTMLDivElement | null>(null);
  const classicFillRef = useRef<HTMLDivElement | null>(null);
  const classicRangeRef = useRef<HTMLInputElement | null>(null);
  const dockSrRangeRef = useRef<HTMLInputElement | null>(null);
  const dockTimeRef = useRef<HTMLSpanElement | null>(null);
  const dockDurRef = useRef<HTMLSpanElement | null>(null);
  const classicTimeRef = useRef<HTMLSpanElement | null>(null);
  const classicDurRef = useRef<HTMLSpanElement | null>(null);
  const islandMenuRef = useRef<HTMLDivElement | null>(null);
  const scrubDraggingRef = useRef(false);
  const dockScrubPreviewSecRef = useRef<number | null>(null);
  const classicScrubbingRef = useRef(false);
  const classicPreviewSecRef = useRef<number | null>(null);
  const dockHoverVisibleRef = useRef(false);
  const dockHoverHairlineRef = useRef<HTMLDivElement | null>(null);
  const dockHoverPillRef = useRef<HTMLSpanElement | null>(null);
  const dockHoverPillTextRef = useRef<HTMLSpanElement | null>(null);
  const dockHoverLastTextRef = useRef('');
  const dockHoverLastPctRef = useRef<number | null>(null);
  const manualSeekAtMsRef = useRef<number>(0);
  const dockDurationSecRef = useRef<number>(durationSec);
  dockDurationSecRef.current = durationSec;
  const dockIsPlayingRef = useRef<boolean>(isPlaying);
  dockIsPlayingRef.current = isPlaying;
  const dockReducedMotionRef = useRef<boolean>(reducedMotionPref);
  dockReducedMotionRef.current = reducedMotionPref;
  const dockDisplayDurSecRef = useRef<number>(durationSec);
  const lastRenderedPctRef = useRef<number>(0);
  const dockRecedeRef = useRef<{ fromPct: number; startMs: number; durationMs: number } | null>(
    null
  );
  const dockColorWaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dockRecedePrevTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastDockCrossfadeIdRef = useRef<string | null>(null);
  const dockHeartPhaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dockAnimTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dockClockRef = useRef({
    posSec: initialDockPosSec,
    renderedPosSec: initialDockPosSec,
    trackId: currentTrack.id,
    atMs: typeof performance !== 'undefined' ? performance.now() : 0,
  });
  const dockExtrapRef = useRef({
    lastRawPos: initialDockPosSec,
    lastWallMs: typeof performance !== 'undefined' ? performance.now() : 0,
    smoothedPos: initialDockPosSec,
    trackId: currentTrack.id,
  });
  const dockMobileViewportRef = useRef<boolean>(isMobileViewport);
  dockMobileViewportRef.current = isMobileViewport;
  const dockAppHiddenRef = useRef<boolean>(isAppHidden);
  dockAppHiddenRef.current = isAppHidden;
  const dockNowPlayingOpenRef = useRef<boolean>(nowPlayingOpen);
  dockNowPlayingOpenRef.current = nowPlayingOpen;

  const applyDockFillTransform = (pct: number) => {
    const tx = `translate3d(${(Math.max(0, Math.min(100, pct)) - 100).toFixed(4)}%, 0, 0)`;
    if (ambientFillRef.current) ambientFillRef.current.style.transform = tx;
    if (islandFillRef.current) islandFillRef.current.style.transform = tx;
    if (waveFillRef.current) waveFillRef.current.style.transform = tx;
    if (classicFillRef.current) classicFillRef.current.style.transform = tx;
  };

  useEffect(() => {
    if (playerBarStyle !== 'floating-island') {
      setIslandMenuOpen(false);
    }
  }, [playerBarStyle]);

  useEffect(() => {
    if (!islandMenuOpen || typeof document === 'undefined') return;
    const handlePointerDown = (e: PointerEvent) => {
      if (islandMenuRef.current && !islandMenuRef.current.contains(e.target as Node)) {
        setIslandMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIslandMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [islandMenuOpen]);

  useEffect(() => {
    return () => {
      if (dockColorWaveTimerRef.current) clearTimeout(dockColorWaveTimerRef.current);
      if (dockRecedePrevTimerRef.current) clearTimeout(dockRecedePrevTimerRef.current);
      if (dockHeartPhaseTimerRef.current) clearTimeout(dockHeartPhaseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isAppHidden) {
      if (dockHeartPhaseTimerRef.current) clearTimeout(dockHeartPhaseTimerRef.current);
      setDockHeartPhase('idle');
      return;
    }
    const cfNow = Boolean(
      isTransitioning &&
        outgoingTransitionTrack &&
        incomingTransitionTrack &&
        outgoingTransitionTrack.id !== incomingTransitionTrack.id
    );
    if (cfNow && incomingTransitionTrack) {
      lastDockCrossfadeIdRef.current = incomingTransitionTrack.id;
      if (dockHeartPhaseTimerRef.current) clearTimeout(dockHeartPhaseTimerRef.current);
      setDockHeartPhase('idle');
      return;
    }
    if (lastDockCrossfadeIdRef.current === currentTrack.id && !reducedMotionPref) {
      lastDockCrossfadeIdRef.current = null;
      setDockHeartPhase('fading-in');
      if (dockHeartPhaseTimerRef.current) clearTimeout(dockHeartPhaseTimerRef.current);
      dockHeartPhaseTimerRef.current = setTimeout(() => {
        setDockHeartPhase('idle');
      }, 820);
    } else if (lastDockCrossfadeIdRef.current && lastDockCrossfadeIdRef.current !== currentTrack.id) {
      lastDockCrossfadeIdRef.current = null;
    }
  }, [isTransitioning, outgoingTransitionTrack, incomingTransitionTrack, currentTrack.id, reducedMotionPref, isAppHidden]);

  useEffect(() => {
    const q = sidebarSearchQuery.trim();
    if (!q) {
      setSidebarSearchResults([]);
      setSidebarSearchLoading(false);
      return;
    }
    let cancelled = false;
    setSidebarSearchLoading(true);
    const timer = setTimeout(() => {
      void searchTracksForPlaylist(q)
        .then((tracks) => {
          if (!cancelled) {
            setSidebarSearchResults(tracks.slice(0, 5));
            setSidebarSearchLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSidebarSearchResults([]);
            setSidebarSearchLoading(false);
          }
        });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sidebarSearchQuery, searchTracksForPlaylist]);

  // Sync dock clock imperatively via Zustand subscribe (ZERO 1Hz React re-renders of PMusicMainApp!)
  useEffect(() => {
    const syncDockSnapshot = (
      posVal: number,
      trackIdVal: string,
      playingVal: boolean,
      durVal: number
    ) => {
      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      const trackChanged = dockClockRef.current.trackId !== trackIdVal;
      const curLive = getLivePlaybackPosition();
      if (playingVal && !dockMobileViewportRef.current && curLive.isTransitioning && !trackChanged) {
        return;
      }
      const seekJumped = Math.abs(posVal - dockClockRef.current.renderedPosSec) > 0.85;
      const usingIncoming = Boolean(
        curLive.isTransitioning &&
          curLive.transitionProgress01 >= 0.5 &&
          typeof curLive.incomingPositionSec === 'number' &&
          typeof curLive.incomingDurationSec === 'number' &&
          curLive.incomingDurationSec > 0
      );
      const effDur = usingIncoming ? curLive.incomingDurationSec! : Math.max(1, durVal);
      if (Math.abs(dockDisplayDurSecRef.current - effDur) > 0.5) {
        dockDisplayDurSecRef.current = effDur;
        setDockDisplayDurSec(effDur);
      }
      const basePos = usingIncoming ? curLive.incomingPositionSec! : posVal;
      const clampedPos = Math.max(0, Math.min(effDur, basePos));
      const targetPct = Math.max(0, Math.min(100, (clampedPos / effDur) * 100));

      dockClockRef.current.posSec = clampedPos;
      dockClockRef.current.atMs = now;
      dockClockRef.current.trackId = trackIdVal;

      if (trackChanged) {
        dockExtrapRef.current = {
          lastRawPos: clampedPos,
          lastWallMs: now,
          smoothedPos: clampedPos,
          trackId: trackIdVal,
        };
        if (dockAppHiddenRef.current || dockNowPlayingOpenRef.current) {
          if (dockColorWaveTimerRef.current) clearTimeout(dockColorWaveTimerRef.current);
          dockRecedeRef.current = null;
          setIsDockReceding(false);
          setDockColorWave(null);
          dockClockRef.current.renderedPosSec = clampedPos;
          lastRenderedPctRef.current = targetPct;
          applyDockFillTransform(targetPct);
          if (!dockNowPlayingOpenRef.current) setSmoothDockPosSec(clampedPos);
          return;
        }
        if (typeof document !== 'undefined' && !dockReducedMotionRef.current) {
          const prevColor = getComputedStyle(document.documentElement)
            .getPropertyValue('--pm-ambient-1')
            .trim();
          if (prevColor) {
            if (dockColorWaveTimerRef.current) clearTimeout(dockColorWaveTimerRef.current);
            setDockColorWave({ key: `cw-${trackIdVal}-${Math.round(now)}`, prevColor });
            dockColorWaveTimerRef.current = setTimeout(() => {
              setDockColorWave(null);
            }, 1680);
          }
        }

        if (dockRecedeRef.current) {
          dockClockRef.current.renderedPosSec = clampedPos;
          setSmoothDockPosSec(clampedPos);
          return;
        }

        if (
          !dockReducedMotionRef.current &&
          !scrubDraggingRef.current &&
          now - manualSeekAtMsRef.current > 350 &&
          lastRenderedPctRef.current - targetPct > 8
        ) {
          dockRecedeRef.current = {
            fromPct: lastRenderedPctRef.current,
            startMs: now,
            durationMs: 850,
          };
          setIsDockReceding(true);
          dockClockRef.current.renderedPosSec = clampedPos;
          setSmoothDockPosSec(clampedPos);
          return;
        }

        dockRecedeRef.current = null;
        setIsDockReceding(false);
        dockClockRef.current.renderedPosSec = clampedPos;
        setSmoothDockPosSec(clampedPos);
        lastRenderedPctRef.current = targetPct;
        applyDockFillTransform(targetPct);
      } else if (seekJumped || !playingVal) {
        dockExtrapRef.current = {
          lastRawPos: clampedPos,
          lastWallMs: now,
          smoothedPos: clampedPos,
          trackId: trackIdVal,
        };
        dockClockRef.current.renderedPosSec = clampedPos;
        if (!dockNowPlayingOpenRef.current) {
          setSmoothDockPosSec(clampedPos);
        }
        if (!dockRecedeRef.current && !scrubDraggingRef.current && !classicScrubbingRef.current) {
          lastRenderedPctRef.current = targetPct;
          applyDockFillTransform(targetPct);
          const posLabel = formatDurationSec(clampedPos);
          if (dockTimeRef.current && dockTimeRef.current.textContent !== posLabel) {
            dockTimeRef.current.textContent = posLabel;
          }
          if (classicTimeRef.current && classicTimeRef.current.textContent !== posLabel) {
            classicTimeRef.current.textContent = posLabel;
          }
        }
      }
    };

    const stInit = usePMusicStore.getState();
    syncDockSnapshot(stInit.positionSec, stInit.currentTrack.id, stInit.isPlaying, stInit.durationSec);

    return usePMusicStore.subscribe((state, prevState) => {
      if (
        state.positionSec !== prevState.positionSec ||
        state.currentTrack.id !== prevState.currentTrack.id ||
        state.isPlaying !== prevState.isPlaying ||
        state.durationSec !== prevState.durationSec
      ) {
        syncDockSnapshot(
          state.positionSec,
          state.currentTrack.id,
          state.isPlaying,
          state.durationSec
        );
      }
    });
  }, []);

  const prevAppHiddenRef = useRef(isAppHidden);
  useEffect(() => {
    const wasHidden = prevAppHiddenRef.current;
    prevAppHiddenRef.current = isAppHidden;
    if (isAppHidden) {
      if (dockColorWaveTimerRef.current) clearTimeout(dockColorWaveTimerRef.current);
      if (dockHeartPhaseTimerRef.current) clearTimeout(dockHeartPhaseTimerRef.current);
      dockRecedeRef.current = null;
      setIsDockReceding(false);
      setDockColorWave(null);
      setDockHeartPhase('idle');
      lastDockCrossfadeIdRef.current = null;
      return;
    }
    if (wasHidden && !isAppHidden) {
      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      if (dockColorWaveTimerRef.current) clearTimeout(dockColorWaveTimerRef.current);
      if (dockHeartPhaseTimerRef.current) clearTimeout(dockHeartPhaseTimerRef.current);
      dockRecedeRef.current = null;
      setIsDockReceding(false);
      setDockColorWave(null);
      setDockHeartPhase('idle');
      lastDockCrossfadeIdRef.current = null;

      const live = getLivePlaybackPosition();
      const stNow = usePMusicStore.getState();
      const useIncoming = Boolean(
        live.isTransitioning &&
          live.transitionProgress01 >= 0.5 &&
          typeof live.incomingPositionSec === 'number' &&
          typeof live.incomingDurationSec === 'number' &&
          live.incomingDurationSec > 0
      );
      const effDur = useIncoming
        ? live.incomingDurationSec!
        : Math.max(1, live.durationSec || stNow.durationSec || 1);
      const rawPos = useIncoming
        ? live.incomingPositionSec!
        : Number.isFinite(live.positionSec)
          ? live.positionSec
          : stNow.positionSec;
      const clampedPos = Math.max(0, Math.min(effDur, rawPos));
      const pct = Math.max(0, Math.min(100, (clampedPos / effDur) * 100));

      dockDisplayDurSecRef.current = effDur;
      setDockDisplayDurSec(effDur);
      dockClockRef.current = {
        posSec: clampedPos,
        renderedPosSec: clampedPos,
        trackId: stNow.currentTrack.id,
        atMs: now,
      };
      dockExtrapRef.current = {
        lastRawPos: clampedPos,
        lastWallMs: now,
        smoothedPos: clampedPos,
        trackId: stNow.currentTrack.id,
      };
      lastRenderedPctRef.current = pct;
      applyDockFillTransform(pct);
      setSmoothDockPosSec(clampedPos);
      const posLabel = formatDurationSec(clampedPos);
      const durLabel = formatDurationSec(effDur);
      if (dockTimeRef.current) dockTimeRef.current.textContent = posLabel;
      if (classicTimeRef.current) classicTimeRef.current.textContent = posLabel;
      if (dockDurRef.current) dockDurRef.current.textContent = durLabel;
      if (classicDurRef.current) classicDurRef.current.textContent = durLabel;
    }
  }, [isAppHidden]);

  // Snap dock progress & time immediately when closing NowPlayingSheet (while dock RAF was paused)
  const prevNowPlayingOpenRef = useRef(nowPlayingOpen);
  useEffect(() => {
    const wasOpen = prevNowPlayingOpenRef.current;
    prevNowPlayingOpenRef.current = nowPlayingOpen;
    if (wasOpen && !nowPlayingOpen) {
      void exitRealFullscreen();
    }
    if (wasOpen && !nowPlayingOpen && !isAppHidden) {
      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      const live = getLivePlaybackPosition();
      const stNow = usePMusicStore.getState();
      const effDur = Math.max(1, live.durationSec || stNow.durationSec || 1);
      const rawPos = Number.isFinite(live.positionSec) ? live.positionSec : stNow.positionSec;
      const clampedPos = Math.max(0, Math.min(effDur, rawPos));
      const pct = Math.max(0, Math.min(100, (clampedPos / effDur) * 100));
      dockClockRef.current = { posSec: clampedPos, renderedPosSec: clampedPos, trackId: stNow.currentTrack.id, atMs: now };
      dockExtrapRef.current = { lastRawPos: clampedPos, lastWallMs: now, smoothedPos: clampedPos, trackId: stNow.currentTrack.id };
      lastRenderedPctRef.current = pct;
      applyDockFillTransform(pct);
      setSmoothDockPosSec(clampedPos);
      const posLabel = formatDurationSec(clampedPos);
      if (dockTimeRef.current) dockTimeRef.current.textContent = posLabel;
      if (classicTimeRef.current) classicTimeRef.current.textContent = posLabel;
    }
  }, [nowPlayingOpen, isAppHidden]);

  useEffect(() => {
    if (
      (!isPlaying && !dockRecedeRef.current) ||
      isMobileViewport ||
      isAppHidden ||
      nowPlayingOpen ||
      typeof requestAnimationFrame !== 'function'
    ) {
      return;
    }
    let rafId = 0;
    let lastFrameMs = typeof performance !== 'undefined' ? performance.now() : 0;

    const step = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastFrameMs) / 1000));
      lastFrameMs = now;

      const live = getLivePlaybackPosition();
      const useIncoming = Boolean(
        live.isTransitioning &&
          live.transitionProgress01 >= 0.5 &&
          typeof live.incomingPositionSec === 'number' &&
          typeof live.incomingDurationSec === 'number' &&
          live.incomingDurationSec > 0
      );
      const effDur = useIncoming
        ? live.incomingDurationSec!
        : Math.max(1, live.durationSec || dockDurationSecRef.current);
      const rawPos = useIncoming
        ? live.incomingPositionSec!
        : Number.isFinite(live.positionSec)
          ? live.positionSec
          : dockClockRef.current.posSec;

      const storeSt = usePMusicStore.getState();
      const activeId = storeSt.currentTrack.id;
      const rate = storeSt.playbackRate || 1.0;
      const dEx = dockExtrapRef.current;

      let extrapolatedPos: number;
      if (!dockIsPlayingRef.current) {
        extrapolatedPos = rawPos;
        dEx.lastRawPos = rawPos;
        dEx.lastWallMs = now;
        dEx.smoothedPos = rawPos;
        dEx.trackId = activeId;
      } else if (dEx.trackId !== activeId || Math.abs(rawPos - dEx.smoothedPos) > 0.55) {
        dEx.trackId = activeId;
        dEx.lastRawPos = rawPos;
        dEx.lastWallMs = now;
        dEx.smoothedPos = rawPos;
        extrapolatedPos = rawPos;
      } else {
        if (Math.abs(rawPos - dEx.lastRawPos) > 0.0005) {
          dEx.lastRawPos = rawPos;
          dEx.lastWallMs = now;
        }
        const candidate =
          rawPos + Math.min(0.22, Math.max(0, (now - dEx.lastWallMs) / 1000)) * rate;
        if (candidate >= dEx.smoothedPos) {
          dEx.smoothedPos = candidate;
        }
        extrapolatedPos = dEx.smoothedPos;
      }

      const rendered = Math.max(0, Math.min(effDur, extrapolatedPos));
      dockClockRef.current.renderedPosSec = rendered;

      if (Math.abs(dockDisplayDurSecRef.current - effDur) > 0.5) {
        dockDisplayDurSecRef.current = effDur;
        setDockDisplayDurSec(effDur);
      }

      const liveTargetPct = Math.max(0, Math.min(100, (rendered / effDur) * 100));
      if (
        !dockReducedMotionRef.current &&
        !scrubDraggingRef.current &&
        now - manualSeekAtMsRef.current > 350 &&
        !dockRecedeRef.current &&
        lastRenderedPctRef.current - liveTargetPct > 8
      ) {
        dockRecedeRef.current = {
          fromPct: lastRenderedPctRef.current,
          startMs: now,
          durationMs: 850,
        };
        setIsDockReceding(true);
      }

      let visualPct = liveTargetPct;
      if (dockRecedeRef.current) {
        const elapsed = now - dockRecedeRef.current.startMs;
        const t = Math.max(0, Math.min(1, elapsed / dockRecedeRef.current.durationMs));
        const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        visualPct =
          dockRecedeRef.current.fromPct +
          (liveTargetPct - dockRecedeRef.current.fromPct) * ease;
        if (t >= 1) {
          dockRecedeRef.current = null;
          visualPct = liveTargetPct;
          setIsDockReceding(false);
        }
      } else if (!scrubDraggingRef.current) {
        const prevPct = lastRenderedPctRef.current;
        if (Math.abs(liveTargetPct - prevPct) > 4 || Math.abs(liveTargetPct - prevPct) < 0.002) {
          visualPct = liveTargetPct;
        } else {
          visualPct = prevPct + (liveTargetPct - prevPct) * (1 - Math.exp(-dtSec * 22));
        }
      }

      if (!scrubDraggingRef.current && !classicScrubbingRef.current) {
        lastRenderedPctRef.current = visualPct;
        applyDockFillTransform(visualPct);

        const posLabel = formatDurationSec(rendered);
        if (dockTimeRef.current && dockTimeRef.current.textContent !== posLabel) {
          dockTimeRef.current.textContent = posLabel;
        }
        if (classicTimeRef.current && classicTimeRef.current.textContent !== posLabel) {
          classicTimeRef.current.textContent = posLabel;
        }
      }
      const durLabel = formatDurationSec(effDur);
      if (dockDurRef.current && dockDurRef.current.textContent !== durLabel) {
        dockDurRef.current.textContent = durLabel;
      }
      if (classicDurRef.current && classicDurRef.current.textContent !== durLabel) {
        classicDurRef.current.textContent = durLabel;
      }

      if (!dockRecedeRef.current && !scrubDraggingRef.current && !classicScrubbingRef.current) {
        const rangeVal = String(Number(Math.min(effDur, Math.round(rendered * 10) / 10).toFixed(1)));
        const rangeMax = String(Math.max(1, Math.round(effDur)));
        if (classicRangeRef.current) {
          if (classicRangeRef.current.max !== rangeMax) classicRangeRef.current.max = rangeMax;
          if (classicRangeRef.current.value !== rangeVal) classicRangeRef.current.value = rangeVal;
        }
        if (dockSrRangeRef.current) {
          if (dockSrRangeRef.current.max !== rangeMax) dockSrRangeRef.current.max = rangeMax;
          if (dockSrRangeRef.current.value !== rangeVal) dockSrRangeRef.current.value = rangeVal;
        }
      }

      if (dockIsPlayingRef.current || dockRecedeRef.current) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, isMobileViewport, isAppHidden, nowPlayingOpen]);

  const triggerDockTransportAnim = (
    kind: 'prev' | 'next' | 'play' | 'shuffle' | 'repeat'
  ) => {
    setDockTransportAnim(null);
    if (dockAnimTimerRef.current) clearTimeout(dockAnimTimerRef.current);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        setDockTransportAnim(kind);
        dockAnimTimerRef.current = setTimeout(() => setDockTransportAnim(null), 660);
      });
    } else {
      setDockTransportAnim(kind);
      dockAnimTimerRef.current = setTimeout(() => setDockTransportAnim(null), 660);
    }
  };

  const triggerHeartBurst = () => {
    setHeartBurst(false);
    if (heartTimerRef.current) clearTimeout(heartTimerRef.current);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        setHeartBurst(true);
        if (!reducedMotionPref) setDockHeartBurstKey((k) => k + 1);
        heartTimerRef.current = setTimeout(() => setHeartBurst(false), 520);
      });
    } else {
      setHeartBurst(true);
      if (!reducedMotionPref) setDockHeartBurstKey((k) => k + 1);
      heartTimerRef.current = setTimeout(() => setHeartBurst(false), 520);
    }
  };

  const [splashUpdating, setSplashUpdating] = useState(false);
  const [desktopUpdateBanner, setDesktopUpdateBanner] = useState<{
    message: string;
    percent: number;
  } | null>(null);

  useEffect(() => onTauriWindowRestored(() => {
    usePMusicStore.getState().setAppHidden(false);
  }), []);

  useEffect(() => {
    void initApp();
    if (
      typeof window !== 'undefined' &&
      !Boolean((import.meta as any).vitest) &&
      (import.meta as any).env?.MODE !== 'test'
    ) {
      const isTauri = isTauriDesktopRuntime();
      // Run update check post-first-paint so cold startup never blocks splash dismissal
      const timer = setTimeout(() => {
        void runSplashAutoUpdateCheck((stUp) => {
          if (stUp.updating) {
            setSplashUpdating(true);
            setDesktopUpdateBanner({
              message: stUp.message || 'Descargando actualización de pMusic…',
              percent: typeof stUp.percent === 'number' ? stUp.percent : 8,
            });
          }
        })
          .then((res) => {
            if (!res.updating) {
              setSplashUpdating(false);
              setDesktopUpdateBanner(null);
            }
          });
      }, isTauri ? 1200 : 1500);
      return () => {
        clearTimeout(timer);
      };
    }
  }, [initApp]);

  const [visitedTabs, setVisitedTabs] = useState<Record<MainNavTab, boolean>>(() => ({
    Inicio: true,
    Explorar: false,
    Buscar: activeTab === 'Buscar',
    Biblioteca: activeTab === 'Biblioteca',
    Social: activeTab === 'Social',
  }));
  const [hydratingTab, setHydratingTab] = useState<MainNavTab | null>(null);

  useEffect(() => {
    if (visitedTabs[activeTab]) {
      setHydratingTab(null);
      return;
    }
    setHydratingTab(activeTab);
    const raf = window.requestAnimationFrame(() => {
      setVisitedTabs((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
      setHydratingTab(null);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeTab, visitedTabs]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isTestEnv =
      Boolean((import.meta as any).vitest) || (import.meta as any).env?.MODE === 'test';
    let cancelled = false;
    const dismissSplash = () => {
      if (cancelled || splashUpdating) return;
      const el = document.getElementById('pm-boot-splash');
      if (!el || el.classList.contains('pm-splash-hide')) return;
      el.classList.add('pm-splash-hide');
      setTimeout(() => el.remove(), 160);
    };
    const isOfflineStart = typeof navigator !== 'undefined' && navigator.onLine === false;
    const isJamBoot = Boolean(initialJamCode);
    const maxCapMs = isTestEnv
      ? 0
      : isJamBoot
        ? 400
        : isOfflineStart
          ? 250
          : 450;
    const safetyTimer = splashUpdating ? null : setTimeout(dismissSplash, maxCapMs);
    if (!appReady || (!homeFeedReady && !isJamBoot) || splashUpdating) {
      return () => {
        cancelled = true;
        if (safetyTimer) clearTimeout(safetyTimer);
      };
    }
    if (isTestEnv || (isJamBoot && !authState.connected)) {
      const hideNow = setTimeout(dismissSplash, 0);
      return () => {
        cancelled = true;
        if (safetyTimer) clearTimeout(safetyTimer);
        clearTimeout(hideNow);
      };
    }

    const rafId = requestAnimationFrame(() => {
      dismissSplash();
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (safetyTimer) clearTimeout(safetyTimer);
    };
  }, [appReady, homeFeedReady, splashUpdating]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const win = window as Window & {
      __pmusicHandleAndroidBack?: () => boolean;
      __pmusicVoiceSearchResult?: (text: string) => void;
    };
    win.__pmusicVoiceSearchResult = (text: string) => {
      if (text?.trim()) void playFromVoiceQuery(text.trim());
    };
    win.__pmusicHandleAndroidBack = () => {
      const st = usePMusicStore.getState();
      if (st.carModeOpen) {
        st.setCarModeOpen(false);
        return true;
      }
      if (st.trackMenu) {
        st.closeTrackMenu();
        return true;
      }
      if (st.trackInfoModalTrack) {
        st.setTrackInfoModalTrack(null);
        return true;
      }
      if (st.djPopoverOpen) {
        st.setDjPopoverOpen(false);
        return true;
      }
      if (st.eqSheetOpen) {
        st.setEqSheetOpen(false);
        return true;
      }
      if (st.spotlightOpen) {
        st.setSpotlightOpen(false);
        return true;
      }
      if (st.settingsOpen) {
        st.setSettingsOpen(false);
        return true;
      }
      if (st.mobileHubOpen) {
        st.setMobileHubOpen(false);
        return true;
      }
      if (st.devicesSheetOpen) {
        st.setDevicesSheetOpen(false);
        return true;
      }
      if (st.importModalOpen) {
        st.setImportModalOpen(false);
        return true;
      }
      if (st.nowPlayingOpen) {
        st.setNowPlayingOpen(false);
        return true;
      }
      if (st.activeDetailView) {
        st.closeDetailView();
        return true;
      }
      if (st.activeTab !== 'Inicio') {
        st.setActiveTab('Inicio');
        return true;
      }
      return false;
    };
    return () => {
      delete win.__pmusicHandleAndroidBack;
      delete win.__pmusicVoiceSearchResult;
    };
  }, [playFromVoiceQuery]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      setViewportSize({ width: nextW, height: nextH });
      const nowBelow1260 = (isElectronDesktop || nextW >= 768) && nextW < 1260;
      if (nowBelow1260 !== wasBelow1260Ref.current) {
        wasBelow1260Ref.current = nowBelow1260;
        setManualSidebarExpandedBelow1260(false);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isElectronDesktop]);

  // Global keyboard shortcuts (strictly guarded when typing in text inputs or Wrapped modal is open)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (usePMusicStore.getState().wrappedModalOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isTextInput =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSpotlightOpen(!spotlightOpen);
        return;
      }

      if (e.key === 'F11') {
        e.preventDefault();
        void toggleRealFullscreen().then(setIsRealFullscreen);
        return;
      }

      if (e.key === 'Escape') {
        if (isRealFullscreen) {
          void toggleRealFullscreen().then(setIsRealFullscreen);
          return;
        }
        if (spotlightOpen) setSpotlightOpen(false);
        else if (djPopoverOpen) setDjPopoverOpen(false);
        else if (eqSheetOpen) setEqSheetOpen(false);
        else if (nowPlayingOpen) setNowPlayingOpen(false);
        else if (devicesSheetOpen) setDevicesSheetOpen(false);
        else if (usePMusicStore.getState().createPlaylistModalOpen) setCreatePlaylistModalOpen(false);
        else if (importModalOpen) setImportModalOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (mobileHubOpen) setMobileHubOpen(false);
        else if (usePMusicStore.getState().notificationsPanelOpen) {
          setNotificationsPanelOpen(false);
        } else if (usePMusicStore.getState().selectedTrackIds.length > 0) {
          clearTrackSelection();
        }
        return;
      }

      if (isTextInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        const stNow = usePMusicStore.getState();
        const dv = stNow.activeDetailView;
        let pool: Track[] = [];
        let plId: string | null = null;
        if (dv?.kind === 'local_playlist') {
          plId = dv.playlistId;
          pool = stNow.playlists.find((p) => p.id === dv.playlistId)?.tracks ?? [];
        } else if (dv?.kind === 'shared_playlist') {
          pool = stNow.sharedPlaylists.find((p) => p.id === dv.sharedId)?.tracks ?? [];
        } else if (dv?.kind === 'playlist') {
          pool = dv.data.tracks ?? [];
        } else if (dv?.kind === 'album') {
          pool = dv.data.tracks ?? [];
        } else if (dv?.kind === 'artist') {
          pool = dv.data.topSongs ?? [];
        } else if (stNow.activeTab === 'Biblioteca') {
          pool = stNow.likedTracks.map((l) => l.track);
        }
        if (pool.length > 0) {
          e.preventDefault();
          selectAllTracks(pool, plId);
        }
        return;
      }

      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        navigateBack();
        return;
      }
      if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        navigateForward();
        return;
      }

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        triggerDockTransportAnim('play');
        void togglePlayPause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (e.shiftKey) {
          const curPos = usePMusicStore.getState().positionSec;
          seekTo(Math.min(durationSec, curPos + 5));
        } else {
          triggerDockTransportAnim('next');
          void nextTrack();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (e.shiftKey) {
          const curPos = usePMusicStore.getState().positionSec;
          seekTo(Math.max(0, curPos - 5));
        } else {
          triggerDockTransportAnim('prev');
          void prevTrack();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setVolume(Math.min(1, Number((volume + 0.03).toFixed(2))));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume(Math.max(0, Number((volume - 0.03).toFixed(2))));
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setNowPlayingOpen(true);
        setNowPlayingTab('Letras');
      } else if (e.key.toLowerCase() === 'q') {
        e.preventDefault();
        setNowPlayingOpen(true);
        setNowPlayingTab('Cola');
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        triggerDockTransportAnim('shuffle');
        toggleShuffle();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        triggerDockTransportAnim('repeat');
        cycleRepeatMode();
      } else if (e.key === '/') {
        e.preventDefault();
        setSpotlightOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    const handleMouseNav = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        navigateBack();
      } else if (e.button === 4) {
        e.preventDefault();
        navigateForward();
      }
    };
    window.addEventListener('mouseup', handleMouseNav);
    const desktopNavUnsub =
      typeof window !== 'undefined' && (window as any).pmusicDesktop?.onNavCommand
        ? (window as any).pmusicDesktop.onNavCommand((dir: 'back' | 'forward') => {
            if (dir === 'back') navigateBack();
            else navigateForward();
          })
        : null;
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mouseup', handleMouseNav);
      if (typeof desktopNavUnsub === 'function') desktopNavUnsub();
    };
  }, [
    spotlightOpen,
    nowPlayingOpen,
    eqSheetOpen,
    djPopoverOpen,
    audioPanelTab,
    outgoingTransitionTrack,
    incomingTransitionTrack,
    devicesSheetOpen,
    remoteControlledDeviceId,
    remoteDeviceSnapshot,
    onlineDevices,
    importModalOpen,
    settingsOpen,
    isRealFullscreen,
    durationSec,
    volume,
    setSpotlightOpen,
    setNowPlayingOpen,
    setNowPlayingTab,
    setEqSheetOpen,
    setDjPopoverOpen,
    setDevicesSheetOpen,
    setImportModalOpen,
    setCreatePlaylistModalOpen,
    setSettingsOpen,
    togglePlayPause,
    toggleShuffle,
    cycleRepeatMode,
    seekTo,
    nextTrack,
    prevTrack,
    setVolume,
    toggleMute,
    toggleDjMode,
    setActiveTab,
  ]);

  const isLiked = likedTracks.some((l) => l.trackId === currentTrack.id);
  const dlStatus = offlineDownloads[currentTrack.id] ?? 'idle';
  const activeDockDurSec = Math.max(1, dockDisplayDurSec || durationSec);
  const liveDockPosSec = Math.max(
    0,
    Math.min(
      activeDockDurSec,
      Number.isFinite(dockClockRef.current.renderedPosSec)
        ? dockClockRef.current.renderedPosSec
        : smoothDockPosSec
    )
  );
  const progressPct = Math.max(
    0,
    Math.min(100, (liveDockPosSec / activeDockDurSec) * 100)
  );
  const activeFillPct = dockRecedeRef.current ? lastRenderedPctRef.current : progressPct;
  const volumePct = Math.round(volume * 100);
  const upNextQueue = queue.slice(queueIndex + 1, queueIndex + 25);
  const cueStartPct: number | null = null;
  const cueWidthPct = 0;
  const unplayedDockCueStartPct = null;
  const unplayedDockCueWidthPct = 0;
  const crossfadePairActive = Boolean(
    !isAppHidden &&
      !nowPlayingOpen &&
      isTransitioning &&
      outgoingTransitionTrack &&
      incomingTransitionTrack &&
      outgoingTransitionTrack.id !== incomingTransitionTrack.id
  );
  const cfAnimDurationSec = Math.max(1.2, transitionDurationSec || 4);
  const currentBpm = trackAnalyses[currentTrack.id]?.bpm;
  const repeatLabel =
    repeatMode === 'one'
      ? 'Repetir esta canción (activar siguiente: desactivar)'
      : repeatMode === 'all'
        ? 'Repetir cola o playlist (siguiente: repetir una)'
        : 'Activar repetición de playlist';

  const isFullBleedHeroView = Boolean(
    (!activeDetailView &&
      activeTab === 'Biblioteca' &&
      (libraryCategory === 'Me gusta' ||
        libraryCategory === 'Descargas' ||
        libraryCategory === 'Historial')) ||
      (activeDetailView &&
        (activeDetailView.kind === 'artist' ||
          activeDetailView.kind === 'album' ||
          activeDetailView.kind === 'playlist' ||
          activeDetailView.kind === 'friend_profile' ||
          activeDetailView.kind === 'friend_playlist' ||
          (activeDetailView.kind === 'local_playlist' &&
            (playlistAppearances[activeDetailView.playlistId]?.bannerEnabled ??
              playlists.find((p) => p.id === activeDetailView.playlistId)?.bannerEnabled ??
              true)) ||
          (activeDetailView.kind === 'shared_playlist' &&
            (playlistAppearances[activeDetailView.sharedId]?.bannerEnabled ?? true))))
  );

  useEffect(() => {
    if (!nowPlayingOpen && !isFullBleedHeroView) {
      syncNativeSystemBars({ nowPlayingOpen: false, isLightBackdrop: false, themeId });
    } else if (!nowPlayingOpen && isFullBleedHeroView) {
      const isLightTheme = themeId === 'nordic-light';
      syncNativeSystemBars({
        nowPlayingOpen: false,
        isLightBackdrop: false,
        transparentStatusBar: true,
        isLightStatusBar: isLightTheme,
        themeId,
      });
    }
  }, [nowPlayingOpen, themeId, isFullBleedHeroView]);

  const viewTransitionKey = activeDetailView
    ? activeDetailView.kind === 'artist'
      ? `artist:${activeDetailView.transitionKey ?? activeDetailView.data.artist.id}`
      : activeDetailView.kind === 'album'
        ? `album:${activeDetailView.transitionKey ?? activeDetailView.data.album.id}`
        : activeDetailView.kind === 'playlist'
          ? `playlist:${activeDetailView.data.playlist.id}`
          : activeDetailView.kind === 'shared_playlist'
            ? `shared:${activeDetailView.sharedId}`
            : activeDetailView.kind === 'friend_profile'
              ? `friend:${activeDetailView.userId}`
              : activeDetailView.kind === 'friend_playlist'
                ? `friend-pl:${activeDetailView.playlist.id}`
                : `local:${activeDetailView.playlistId}`
    : `tab:${activeTab}`;

  const isDesktopChatView =
    !isMobileViewport && !activeDetailView && activeTab === 'Social' && socialSubTab === 'mensajes';

  useEffect(() => {
    if (isMobileViewport) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } else if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [viewTransitionKey, isMobileViewport]);

  const navTabs: Array<{ id: MainNavTab; label: string; icon: React.ReactNode }> = [
    { id: 'Inicio', label: 'Inicio', icon: <Home className="h-[18px] w-[18px]" /> },
    { id: 'Buscar', label: 'Buscar', icon: <Search className="h-[18px] w-[18px]" /> },
    { id: 'Biblioteca', label: 'Biblioteca', icon: <Library className="h-[18px] w-[18px]" /> },
    { id: 'Social', label: 'Social', icon: <Users className="h-[18px] w-[18px]" /> },
  ];
  const mobileNavTabs = navTabs;

  useEffect(() => {
    if (activeTab === 'Explorar') {
      setActiveTab('Inicio');
    }
  }, [activeTab, setActiveTab]);

  const clearDockHover = () => {
    dockHoverLastPctRef.current = null;
    if (dockHoverVisibleRef.current) {
      dockHoverVisibleRef.current = false;
      setDockHoverVisible(false);
    }
  };

  const updateDockHoverPosition = (clientX: number) => {
    if (!Number.isFinite(clientX)) return;
    const el = dockBarRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const xPx = Math.max(0, Math.min(width, clientX - rect.left));
    const pct = (xPx / width) * 100;
    dockHoverLastPctRef.current = pct;
    const pillX = Math.max(28, Math.min(width - 28, xPx));
    if (dockHoverHairlineRef.current) {
      dockHoverHairlineRef.current.style.transform = `translate3d(${xPx.toFixed(1)}px, 0, 0)`;
    }
    if (dockHoverPillRef.current) {
      dockHoverPillRef.current.style.transform = `translate3d(${pillX.toFixed(1)}px, 0, 0) translateX(-50%)`;
    }
    const sec = (pct / 100) * activeDockDurSec;
    const label = formatDurationSec(sec);
    if (dockHoverPillTextRef.current && dockHoverLastTextRef.current !== label) {
      dockHoverLastTextRef.current = label;
      dockHoverPillTextRef.current.textContent = label;
    }
    if (!dockHoverVisibleRef.current) {
      dockHoverVisibleRef.current = true;
      setDockHoverVisible(true);
    }
  };

  const handleDockPointerHoverMove = (clientX: number, target: HTMLElement | null) => {
    if (playerBarStyle === 'classic-center') return;
    if (scrubDraggingRef.current) {
      previewDockScrubAtClientX(clientX);
      updateDockHoverPosition(clientX);
      return;
    }
    if (target?.closest('button, input, a, [role="link"], .pm-dock-interactive')) {
      clearDockHover();
      return;
    }
    updateDockHoverPosition(clientX);
  };

  const previewDockScrubAtClientX = (clientX: number) => {
    if (!Number.isFinite(clientX)) return;
    const el = dockBarRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const nextSec = Math.round(pct * activeDockDurSec);
    dockScrubPreviewSecRef.current = nextSec;
    dockRecedeRef.current = null;
    setIsDockReceding(false);
    lastRenderedPctRef.current = pct * 100;
    applyDockFillTransform(pct * 100);
    const txt = formatDurationSec(nextSec);
    if (dockTimeRef.current) dockTimeRef.current.textContent = txt;
    if (classicTimeRef.current) classicTimeRef.current.textContent = txt;
  };

  const commitDockSeekSec = (nextSec: number) => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    dockClockRef.current = {
      posSec: nextSec,
      renderedPosSec: nextSec,
      trackId: currentTrack.id,
      atMs: now,
    };
    dockExtrapRef.current = {
      lastRawPos: nextSec,
      lastWallMs: now,
      smoothedPos: nextSec,
      trackId: currentTrack.id,
    };
    manualSeekAtMsRef.current = now;
    dockRecedeRef.current = null;
    setIsDockReceding(false);
    const pct = activeDockDurSec > 0 ? Math.max(0, Math.min(100, (nextSec / activeDockDurSec) * 100)) : 0;
    lastRenderedPctRef.current = pct;
    applyDockFillTransform(pct);
    const txt = formatDurationSec(nextSec);
    if (dockTimeRef.current) dockTimeRef.current.textContent = txt;
    if (classicTimeRef.current) classicTimeRef.current.textContent = txt;
    setSmoothDockPosSec(nextSec);
    seekTo(nextSec);
  };

  const seekFromClientX = (clientX: number) => {
    if (!Number.isFinite(clientX)) return;
    const el = dockBarRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    commitDockSeekSec(Math.round(pct * activeDockDurSec));
  };

  const handleMiniPlayerSwipeStart = (clientX: number) => {
    swipeStartXRef.current = clientX;
  };

  const handleMiniPlayerSwipeEnd = (clientX: number) => {
    if (swipeStartXRef.current === null) return;
    const deltaX = clientX - swipeStartXRef.current;
    swipeStartXRef.current = null;
    if (deltaX <= -40) {
      void nextTrack();
    } else if (deltaX >= 40) {
      void prevTrack();
    }
  };

  const isGuestInJam = Boolean(activeJamSession?.active && activeJamRole === 'guest');
  const lockGuestPlayback = isGuestInJam && !activeJamSession?.allowGuestPlaybackControls;

  if (initialJamCode && appReady && !authState.connected) {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-[#050507]" />}>
        <PublicJamGuestPage code={initialJamCode} />
      </Suspense>
    );
  }

  return (
    <div
      className={`relative flex w-full flex-col ${
        isMobileViewport ? 'pm-canvas min-h-dvh' : 'pm-canvas h-dvh overflow-hidden'
      }`}
    >
      {/* Unified Desktop Header & Integrated Frameless Windows Drag Bar (borderless unified canvas) */}
      {!isMobileViewport && (
        <header
          data-testid="desktop-top-header"
          data-tauri-drag-region
          className={`pm-canvas pm-drag-region relative z-30 flex h-10 w-full shrink-0 items-center justify-between gap-1.5 pl-2.5 ${
            isElectronDesktop && !hasCustomWindowControls && !isRealFullscreen
              ? 'pr-[142px]'
              : 'pr-1.5'
          } ${nowPlayingOpen ? 'pm-behind-nowplaying' : ''}`}
        >
          <div className="pm-no-drag relative z-20 flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              aria-label="Ir al inicio"
              title="Inicio"
              onClick={() => setActiveTab('Inicio')}
              className="pm-no-drag pointer-events-auto relative z-20 flex items-center bg-transparent px-1 py-1 opacity-95 transition-opacity hover:opacity-100"
            >
              <PMusicLogo
                size={isExtraSmallDesktop ? 20 : 25}
                variant={isExtraSmallDesktop ? 'mark' : 'wordmark-only'}
              />
            </button>

            <div className="pm-no-drag flex items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                aria-label="Atrás"
                title="Atrás (Alt+← o botón lateral)"
                data-testid="back-detail-btn"
                disabled={!canGoBack && !activeDetailView}
                onClick={() => navigateBack()}
                className="pm-no-drag pm-icon-btn pm-pressable pointer-events-auto inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center disabled:cursor-default disabled:opacity-25"
              >
                <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </button>
              <button
                type="button"
                aria-label="Adelante"
                title="Adelante (Alt+→ o botón lateral)"
                data-testid="forward-nav-btn"
                disabled={!canGoForward}
                onClick={() => navigateForward()}
                className="pm-no-drag pm-icon-btn pm-pressable pointer-events-auto hidden h-8 w-8 items-center justify-center disabled:cursor-default disabled:opacity-25 min-[540px]:inline-flex"
              >
                <ChevronRight className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </button>
            </div>
          </div>

          <div
            data-tauri-drag-region
            className="pm-drag-region flex min-w-0 flex-1 items-center justify-center px-0.5 sm:px-1 lg:px-3"
          >
            <button
              type="button"
              data-testid="top-center-search-btn"
              aria-label="Buscar canciones, artistas o álbumes"
              onClick={() => setSpotlightOpen(true)}
              className="pm-no-drag pm-input pm-text-tertiary pointer-events-auto flex w-full min-w-[84px] max-w-[380px] items-center justify-between gap-2 rounded-full px-2.5 sm:px-3 py-1 sm:py-1.5 text-xs transition-colors hover:border-[var(--pm-border-strong)] hover:text-[var(--pm-text-primary)]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Search className="h-3.5 w-3.5 shrink-0 pm-text-secondary" />
                <span className="truncate">{topSearchPlaceholder}</span>
              </span>
              <kbd className="pm-elevated hidden shrink-0 rounded border pm-border px-1.5 py-0.5 text-[11px] font-semibold pm-text-secondary lg:inline-block">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="pm-no-drag relative z-20 flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="desktop-notifications-btn"
              aria-label="Novedades de tus artistas"
              title="Novedades de tus artistas"
              onClick={() => setNotificationsPanelOpen(true)}
              className="pm-no-drag pm-icon-btn pm-pressable relative inline-flex h-8 w-8 items-center justify-center"
            >
              <Bell className="h-[17px] w-[17px]" strokeWidth={1.85} />
              {unreadReleaseCount > 0 && (
                <span
                  data-testid="desktop-notifications-badge"
                  className="absolute -right-0.5 -top-0.5 inline-flex min-w-[15px] items-center justify-center rounded-full bg-white px-1 text-[9px] font-black leading-[15px] text-[#070709] shadow"
                >
                  {unreadReleaseCount > 9 ? '9+' : unreadReleaseCount}
                </span>
              )}
            </button>

            {sleepTimerMode !== 'off' && (
              <button
                type="button"
                aria-label="Temporizador de apagado activo"
                onClick={() => setSettingsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-500"
              >
                <Timer className="h-3.5 w-3.5" />
                <SleepTimerCountdownLabel mode={sleepTimerMode} />
              </button>
            )}

            {authState.connected ? (
              <button
                type="button"
                data-testid="desktop-profile-btn"
                aria-label={userProfile?.username ? `@${userProfile.username}` : 'Tu perfil pMusic'}
                onClick={() => {
                  if (authState.userId) {
                    void openFriendProfile(authState.userId);
                  } else {
                    setSettingsOpen(true);
                  }
                }}
                className="pm-no-drag pm-pressable inline-flex h-8 w-8 items-center justify-center rounded-full bg-transparent transition-transform hover:scale-105 active:scale-90"
                title={
                  userProfile?.username
                    ? `@${userProfile.username} · Ver tu perfil`
                    : authState.email ?? 'Tu perfil pMusic'
                }
              >
                <UserAvatar
                  src={userProfile?.avatarUrl || authState.avatarUrl}
                  name={userProfile?.displayName || authState.email || 'P'}
                  size="sm"
                  className="!h-6 !w-6 !text-[10px]"
                />
              </button>
            ) : (
              <button
                type="button"
                data-testid="desktop-signin-btn"
                aria-label="Iniciar sesión"
                title="Iniciar sesión"
                onClick={() => setAuthOnboardingOpen(true)}
                className="pm-no-drag pm-btn-primary pm-pressable inline-flex h-8 w-8 items-center justify-center rounded-full shadow-sm"
              >
                <UserAvatar name="?" size="sm" className="!h-6 !w-6 !text-[11px]" />
              </button>
            )}

            {hasCustomWindowControls && !isRealFullscreen && (
              <div
                data-testid="desktop-window-controls"
                className="pm-no-drag ml-0.5 flex items-center gap-0.5"
              >
                <button
                  type="button"
                  data-testid="win-ctrl-minimize"
                  aria-label="Minimizar ventana"
                  title="Minimizar"
                  onClick={() => void minimizeDesktopWindow()}
                  className="pm-no-drag pm-icon-btn inline-flex h-7 w-8 items-center justify-center"
                >
                  <svg
                    className="h-[15px] w-[15px]"
                    viewBox="0 0 24 24"
                    fill="none"
                    shapeRendering="geometricPrecision"
                    aria-hidden="true"
                  >
                    <path
                      d="M5.5 12.25H18.5"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  data-testid="win-ctrl-maximize"
                  aria-label={isWindowMaximized ? 'Restaurar tamaño' : 'Maximizar ventana'}
                  title={isWindowMaximized ? 'Restaurar ventana' : 'Maximizar'}
                  onClick={() =>
                    void toggleMaximizeDesktopWindow().then((m) => setIsWindowMaximized(m))
                  }
                  className="pm-no-drag pm-icon-btn inline-flex h-7 w-8 items-center justify-center"
                >
                  {isWindowMaximized ? (
                    <svg
                      className="h-[15px] w-[15px]"
                      viewBox="0 0 24 24"
                      fill="none"
                      shapeRendering="geometricPrecision"
                      aria-hidden="true"
                    >
                      <rect
                        x="4.5"
                        y="7.75"
                        width="11.25"
                        height="11.25"
                        rx="3"
                        stroke="currentColor"
                        strokeWidth="1.85"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M8.5 7.75V6.5C8.5 5.12 9.62 4 11 4H17.25C18.63 4 19.75 5.12 19.75 6.5V12.75C19.75 14.13 18.63 15.25 17.25 15.25H15.75"
                        stroke="currentColor"
                        strokeWidth="1.85"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : (
                    <svg
                      className="h-[15px] w-[15px]"
                      viewBox="0 0 24 24"
                      fill="none"
                      shapeRendering="geometricPrecision"
                      aria-hidden="true"
                    >
                      <rect
                        x="5"
                        y="5"
                        width="14"
                        height="14"
                        rx="3.5"
                        stroke="currentColor"
                        strokeWidth="1.85"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  data-testid="win-ctrl-close"
                  aria-label="Cerrar pMusic"
                  title="Cerrar"
                  onClick={() => void closeDesktopWindow()}
                  className="pm-no-drag pm-icon-btn inline-flex h-7 w-8 items-center justify-center hover:!text-[#F43F5E]"
                >
                  <svg
                    className="h-[15px] w-[15px]"
                    viewBox="0 0 24 24"
                    fill="none"
                    shapeRendering="geometricPrecision"
                    aria-hidden="true"
                  >
                    <path
                      d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5"
                      stroke="currentColor"
                      strokeWidth="1.95"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </header>
      )}

      {/* Solid Top Status-Bar Shield when browsing app on mobile so scrolled content never collides behind OS clock */}
      {isMobileViewport && !nowPlayingOpen && !isFullBleedHeroView && (
        <div
          data-testid="mobile-status-bar-shield"
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-[55]"
          style={{
            height: 'calc(var(--pm-safe-top, env(safe-area-inset-top, 0px)) + 1px)',
            backgroundColor: 'var(--pm-bg-canvas)',
          }}
        />
      )}

      {/* Pinned Mobile Top Command Bar (sticky across scrolling pages; borderless large profile photo) */}
      {isMobileViewport && (
        <div
          data-testid="mobile-top-header"
          className={`${nowPlayingOpen ? 'pm-behind-nowplaying ' : ''}${
            isFullBleedHeroView
              ? 'fixed inset-x-0 top-0 z-40 flex items-center justify-between gap-3 bg-transparent px-4 pt-[calc(var(--pm-safe-top,env(safe-area-inset-top,0px))+0.65rem)] pb-3'
              : 'pm-mobile-glass-header sticky top-0 z-40 flex shrink-0 items-center justify-between gap-3 px-4 pt-[calc(var(--pm-safe-top,env(safe-area-inset-top,0px))+0.65rem)] pb-3'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {activeDetailView ? (
              <button
                type="button"
                aria-label="Volver"
                onClick={() => closeDetailView()}
                className={`pm-pressable inline-flex h-9 items-center gap-1.5 bg-transparent px-0.5 text-xs font-semibold transition-all ${
                  isFullBleedHeroView
                    ? 'pm-icon-btn-hero'
                    : 'pm-icon-btn !text-[var(--pm-text-primary)]'
                }`}
              >
                <ArrowLeft className="h-4.5 w-4.5" />
                <span>Volver</span>
              </button>
            ) : (
              <button
                type="button"
                aria-label="Ir al inicio"
                onClick={() => setActiveTab('Inicio')}
                className="pm-pressable py-0.5 text-left"
              >
                <PMusicLogo size={28} variant="wordmark-only" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="mobile-notifications-btn"
              aria-label="Novedades de tus artistas"
              onClick={() => setNotificationsPanelOpen(true)}
              className={`pm-pressable relative inline-flex h-9 w-9 items-center justify-center ${
                isFullBleedHeroView
                  ? 'pm-icon-btn-hero'
                  : 'pm-icon-btn !text-[var(--pm-text-primary)]'
              }`}
            >
              <Bell className="h-4.5 w-4.5" />
              {unreadReleaseCount > 0 && (
                <span
                  data-testid="mobile-notifications-badge"
                  className="absolute right-0.5 top-0.5 inline-flex min-w-[15px] items-center justify-center rounded-full bg-white px-1 text-[9px] font-black leading-[15px] text-[#070709] shadow"
                >
                  {unreadReleaseCount > 9 ? '9+' : unreadReleaseCount}
                </span>
              )}
            </button>
            <button
              type="button"
              data-testid="mobile-profile-btn"
              aria-label="Tu cuenta y preajustes"
              onClick={() => setMobileHubOpen(true)}
              className="pm-pressable relative flex items-center justify-center rounded-full bg-transparent p-0 transition-transform duration-150 hover:scale-105 active:scale-90 focus:outline-none drop-shadow-[0_4px_14px_rgba(0,0,0,0.45)]"
            >
              <UserAvatar
                src={userProfile?.avatarUrl || authState.avatarUrl}
                name={userProfile?.displayName || authState.email || 'pMusic'}
                size="md"
                className="!h-10 !w-10 !text-sm"
              />
            </button>
          </div>
        </div>
      )}

      <div
        className={`relative z-10 flex min-h-0 flex-1 ${nowPlayingOpen ? 'pm-behind-nowplaying ' : ''}${
          !isMobileViewport
            ? playerBarStyle === 'floating-island'
              ? 'gap-1.5 px-1.5 pt-1.5 pb-2 sm:gap-3 sm:px-3 sm:pt-3 sm:pb-3'
              : playerBarStyle === 'classic-center'
                ? 'gap-1.5 px-1.5 pt-1.5 pb-[78px] sm:gap-3 sm:px-3 sm:pt-3 sm:pb-[104px]'
                : 'gap-1.5 px-1.5 pt-1.5 pb-[76px] sm:gap-3 sm:px-3 sm:pt-3 sm:pb-[98px]'
            : ''
        }`}
      >
        {/* Desktop Liner-Style Compressed Rail & Epic Expanded pMusic Sidebar */}
        {!isMobileViewport && (() => {
          const sidebarProfileLabel = (
            userProfile?.displayName ||
            userProfile?.username ||
            authState.email ||
            'pMusic'
          ).trim();
          const sidebarProfileInitial = (sidebarProfileLabel.charAt(0) || 'P').toUpperCase();

          return (
          <aside
            aria-label="Navegación principal"
            data-testid="desktop-sidebar"
            data-collapsed={sidebarCollapsed ? 'true' : 'false'}
            className={`pm-glass-regular pm-sidebar-shell pm-sidebar-liner z-30 flex h-full shrink-0 flex-col justify-between overflow-hidden rounded-[14px] sm:rounded-[20px] ${
              sidebarCollapsed
                ? 'w-[56px] items-center px-1.5 py-2.5 sm:w-[66px] sm:px-1.5 sm:py-3'
                : 'w-[222px] p-3 lg:w-[244px] xl:w-[254px]'
            }`}
          >
            <div className={`flex w-full min-h-0 flex-1 flex-col overflow-y-auto pm-no-scrollbar ${sidebarCollapsed ? 'gap-2' : 'gap-3'}`}>
              {/* Top Collapse/Expand Toggle Header (No redundant logo — logo is in top bar) */}
              <div
                className={`flex shrink-0 items-center ${
                  sidebarCollapsed ? 'justify-center py-0.5' : 'justify-between px-1.5 pt-0.5'
                }`}
              >
                {sidebarCollapsed ? (
                  <button
                    type="button"
                    data-testid="sidebar-toggle-btn"
                    title="Expandir barra lateral"
                    aria-label="Expandir barra lateral"
                    onClick={() => {
                      if (autoCollapseLeftSidebar) {
                        setManualSidebarExpandedBelow1260(true);
                        setSidebarCollapsed(false);
                      } else {
                        setSidebarCollapsed(false);
                      }
                    }}
                    className="pm-icon-btn pm-pressable inline-flex h-9 w-9 items-center justify-center rounded-[12px]"
                  >
                    <PanelLeftOpen className="h-[18px] w-[18px] transition-transform duration-200" />
                  </button>
                ) : (
                  <>
                    <span className="px-1 text-[10.5px] font-bold uppercase tracking-[0.14em] pm-text-tertiary">
                      Menú
                    </span>
                    <button
                      type="button"
                      data-testid="sidebar-toggle-btn"
                      title="Colapsar barra lateral"
                      aria-label="Colapsar barra lateral"
                      onClick={() => {
                        if (autoCollapseLeftSidebar) {
                          setManualSidebarExpandedBelow1260(false);
                          setSidebarCollapsed(true);
                        } else {
                          setSidebarCollapsed(true);
                        }
                      }}
                      className="pm-icon-btn pm-pressable inline-flex h-7 w-7 shrink-0 items-center justify-center"
                    >
                      <PanelLeftClose className="h-[17px] w-[17px] transition-transform duration-200" />
                    </button>
                  </>
                )}
              </div>

              {/* Primary Navigation */}
              <nav
                role="tablist"
                aria-label="Secciones principales"
                className={`flex shrink-0 flex-col ${sidebarCollapsed ? 'items-center gap-1' : 'gap-0.5'}`}
              >
                {navTabs.map((item) => {
                  const active =
                    item.id === 'Buscar'
                      ? spotlightOpen || (activeTab === 'Buscar' && !activeDetailView)
                      : !spotlightOpen && activeTab === item.id && !activeDetailView;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      title={item.label}
                      aria-selected={active}
                      aria-label={item.label}
                      onClick={() => {
                        if (item.id === 'Buscar') {
                          setSpotlightOpen(true);
                        } else {
                          setActiveTab(item.id);
                        }
                      }}
                      className={
                        sidebarCollapsed
                          ? 'pm-sidebar-nav-item pm-pressable relative mx-auto flex h-10 w-10 shrink-0 items-center justify-center gap-0'
                          : 'pm-sidebar-nav-item pm-pressable flex w-full shrink-0 items-center gap-3 px-3.5 py-2.5 text-[13.5px] font-semibold'
                      }
                    >
                      <span className="shrink-0">{item.icon}</span>
                      <span className="pm-sidebar-label flex-1 truncate text-left">{item.label}</span>
                      {item.id === 'Social' && Object.keys(friendActivities).length > 0 && (
                        <span
                          data-testid="social-live-friends-dot"
                          className={
                            sidebarCollapsed
                              ? 'absolute right-1.5 top-1.5 inline-flex h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#070709]'
                              : 'inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400'
                          }
                        >
                          {!sidebarCollapsed && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                          {!sidebarCollapsed && Object.keys(friendActivities).length}
                        </span>
                      )}
                      {item.id === 'Social' &&
                        Object.values(unreadDmCounts).reduce((a, b) => a + b, 0) > 0 && (
                          <span
                            data-testid="social-unread-dms-dot"
                            className={
                              sidebarCollapsed
                                ? 'absolute left-1.5 top-1.5 inline-flex h-2 w-2 rounded-full bg-white ring-2 ring-[#070709]'
                                : 'tabular-nums inline-flex min-w-[16px] items-center justify-center rounded-full bg-white px-1 text-[10px] font-black leading-[16px] text-[#070709]'
                            }
                          >
                            {!sidebarCollapsed &&
                              Object.values(unreadDmCounts).reduce((a, b) => a + b, 0)}
                          </span>
                        )}
                    </button>
                  );
                })}
              </nav>

              {/* Compact Collapsed Collection (Playlists FIRST, Likes/Downloads atmospheric blurred squircles, Right-Click Enabled) */}
              {sidebarCollapsed && (
                <div
                  data-testid="sidebar-collapsed-collection"
                  className="pm-sidebar-section-enter flex w-full shrink-0 flex-col items-center gap-2 pt-1.5"
                >
                  <div aria-hidden="true" className="mx-auto mb-0.5 h-px w-6 bg-white/[0.12]" />
                  {playlists.map((pl) => {
                    const coverInfo = resolvePlaylistCoverInfo(pl, playlistAppearances[pl.id]);
                    const isDropActive =
                      sidebarDropTargetId === pl.id || freeDragHoverTarget.playlistId === pl.id;
                    const isReorderTarget = sidebarReorderTargetId === pl.id;
                    return (
                      <div
                        key={pl.id}
                        role="button"
                        tabIndex={0}
                        draggable
                        data-testid={`sidebar-collapsed-playlist-${pl.id}`}
                        data-track-drop-playlist-id={pl.id}
                        data-track-drop-playlist-name={pl.name}
                        title={pl.name}
                        aria-label={`Playlist ${pl.name}`}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openLocalPlaylistDetail(pl.id);
                          }
                        }}
                        onDragStart={(e) => {
                          if (e.dataTransfer.types.includes('application/x-pmusic-track')) return;
                          setDraggedPlaylistId(e, pl.id);
                        }}
                        onDragEnd={() => {
                          setSidebarReorderTargetId(null);
                          clearDraggedPlaylistId();
                        }}
                        onDragEnter={(e) => {
                          e.preventDefault();
                          if (getDraggedPlaylistId() || e.dataTransfer.types.includes(PLAYLIST_DRAG_MIME)) {
                            setSidebarReorderTargetId(pl.id);
                          }
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (getDraggedPlaylistId() || e.dataTransfer.types.includes(PLAYLIST_DRAG_MIME)) {
                            e.dataTransfer.dropEffect = 'move';
                            setSidebarReorderTargetId(pl.id);
                            if (sidebarDropTargetId === pl.id) setSidebarDropTargetId(null);
                          } else {
                            e.dataTransfer.dropEffect = 'copy';
                            setSidebarDropTargetId(pl.id);
                          }
                        }}
                        onDragLeave={(e) => {
                          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                          if (sidebarDropTargetId === pl.id) setSidebarDropTargetId(null);
                          if (sidebarReorderTargetId === pl.id) setSidebarReorderTargetId(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          setSidebarDropTargetId(null);
                          setSidebarReorderTargetId(null);
                          const srcPlId = readDraggedPlaylistId(e);
                          if (srcPlId) {
                            clearDraggedPlaylistId();
                            if (srcPlId !== pl.id) reorderPlaylists(srcPlId, pl.id);
                            return;
                          }
                          const dropped = readTracksFromDropEvent(e);
                          if (dropped.length > 0) void addTracksToPlaylistBatch(pl.id, dropped);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openPlaylistContextMenu('local', pl.id, e.clientX, e.clientY);
                        }}
                        onClick={() => openLocalPlaylistDetail(pl.id)}
                        className={`pm-sidebar-squircle-tile mx-auto h-10 w-10 cursor-pointer select-none ring-1 ring-inset ring-white/[0.12] ${
                          isReorderTarget
                            ? '!ring-white/60 bg-white/[0.12]'
                            : isDropActive
                              ? '!ring-white/50 bg-white/[0.11]'
                              : ''
                        }`}
                      >
                        <div className="pointer-events-none h-full w-full">
                          <PlaylistCoverArt
                            coverInfo={coverInfo}
                            title={pl.name}
                            artistName={pl.tracks[0]?.artists[0]?.name}
                            variant="list"
                            iconClassName="h-4 w-4"
                          />
                        </div>
                      </div>
                    );
                  })}

                  {sharedPlaylists
                    .filter(
                      (sp) =>
                        !sp.shareCode ||
                        !playlists.some(
                          (lp) => lp.shareCode?.toUpperCase() === sp.shareCode?.toUpperCase()
                        )
                    )
                    .map((sp) => {
                      const spCover = resolvePlaylistCoverInfo(sp, playlistAppearances[sp.id]);
                      return (
                        <button
                          key={`sb-collapsed-sp-${sp.id}`}
                          type="button"
                          data-testid={`sidebar-collapsed-shared-${sp.id}`}
                          title={sp.name}
                          aria-label={`Playlist compartida ${sp.name}`}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            openPlaylistContextMenu('shared', sp.id, e.clientX, e.clientY);
                          }}
                          onClick={() => openSharedPlaylistDetail(sp.id)}
                          className="pm-sidebar-squircle-tile mx-auto h-10 w-10 ring-1 ring-inset ring-white/[0.12]"
                        >
                          <PlaylistCoverArt
                            coverInfo={spCover}
                            title={sp.name}
                            artistName={sp.tracks[0]?.artists[0]?.name}
                            variant="list"
                            iconClassName="h-4 w-4"
                          />
                        </button>
                      );
                    })}

                  <button
                    type="button"
                    data-testid="sidebar-collapsed-likes-btn"
                    data-track-drop-liked="true"
                    title="Canciones que te gustan"
                    aria-label="Canciones que te gustan"
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      setSidebarDropTargetId('liked');
                    }}
                    onDragLeave={() => {
                      if (sidebarDropTargetId === 'liked') setSidebarDropTargetId(null);
                    }}
                    onDrop={async (e) => {
                      e.preventDefault();
                      setSidebarDropTargetId(null);
                      const dropped = readTracksFromDropEvent(e);
                      for (const tr of dropped) {
                        await likeTrackIfNeeded(tr);
                      }
                    }}
                    onClick={() => {
                      setActiveTab('Biblioteca');
                      setLibraryCategory('Me gusta');
                    }}
                    style={{
                      background:
                        'radial-gradient(circle at 28% 22%, rgba(88, 86, 214, 0.72) 0%, transparent 56%), radial-gradient(circle at 80% 78%, rgba(67, 56, 202, 0.78) 0%, transparent 62%), linear-gradient(145deg, #1b1742 0%, #100e26 52%, #1d1a4c 100%)',
                    }}
                    className={`pm-sidebar-squircle-tile mx-auto h-10 w-10 text-[#E5E5EC] ${
                      sidebarDropTargetId === 'liked' || freeDragHoverTarget.liked
                        ? 'scale-105 brightness-125'
                        : ''
                    }`}
                  >
                    <Heart className="relative z-10 h-[19px] w-[19px] fill-current drop-shadow" />
                  </button>

                  <button
                    type="button"
                    data-testid="sidebar-collapsed-downloads-btn"
                    title="En este dispositivo"
                    aria-label="En este dispositivo"
                    onClick={() => {
                      setActiveTab('Biblioteca');
                      setLibraryCategory('Descargas');
                    }}
                    style={{
                      background:
                        'radial-gradient(circle at 28% 24%, rgba(34, 138, 132, 0.68) 0%, transparent 56%), radial-gradient(circle at 78% 76%, rgba(22, 102, 98, 0.74) 0%, transparent 62%), linear-gradient(145deg, #0b2b29 0%, #071918 52%, #113e3b 100%)',
                    }}
                    className="pm-sidebar-squircle-tile mx-auto h-10 w-10 text-[#E5E5EC]"
                  >
                    <Download strokeWidth={2.2} className="relative z-10 h-[19px] w-[19px] drop-shadow" />
                  </button>
                </div>
              )}

              {/* Solid Collection Shortcuts (Playlists FIRST, then Likes & Downloads) */}
              {!sidebarCollapsed && (
                <div
                  data-testid="sidebar-expanded-collection"
                  className="pm-sidebar-section-enter space-y-1.5 border-t pm-border pt-3"
                >
                  <div className="flex items-center justify-between px-2">
                    <span className="text-[11px] font-semibold tracking-wider pm-text-tertiary">
                      TU COLECCIÓN
                    </span>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label="Crear nueva playlist"
                        onClick={() => setCreatePlaylistModalOpen(true)}
                        className="pm-icon-btn inline-flex h-7 w-7 items-center justify-center"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Importar playlist"
                        onClick={() => setImportModalOpen(true)}
                        className="pm-icon-btn inline-flex h-7 w-7 items-center justify-center"
                      >
                        <ListMusic className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {playlists.map((pl) => {
                    const coverInfo = resolvePlaylistCoverInfo(pl, playlistAppearances[pl.id]);
                    const isDropActive =
                      sidebarDropTargetId === pl.id || freeDragHoverTarget.playlistId === pl.id;
                    const isReorderTarget = sidebarReorderTargetId === pl.id;
                    return (
                      <div
                        key={pl.id}
                        role="button"
                        tabIndex={0}
                        draggable
                        data-testid={`sidebar-playlist-${pl.id}`}
                        data-track-drop-playlist-id={pl.id}
                        data-track-drop-playlist-name={pl.name}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openLocalPlaylistDetail(pl.id);
                          }
                        }}
                        onDragStart={(e) => {
                          if (e.dataTransfer.types.includes('application/x-pmusic-track')) return;
                          setDraggedPlaylistId(e, pl.id);
                        }}
                        onDragEnd={() => {
                          setSidebarReorderTargetId(null);
                          clearDraggedPlaylistId();
                        }}
                        onDragEnter={(e) => {
                          e.preventDefault();
                          if (getDraggedPlaylistId() || e.dataTransfer.types.includes(PLAYLIST_DRAG_MIME)) {
                            setSidebarReorderTargetId(pl.id);
                          }
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (getDraggedPlaylistId() || e.dataTransfer.types.includes(PLAYLIST_DRAG_MIME)) {
                            e.dataTransfer.dropEffect = 'move';
                            setSidebarReorderTargetId(pl.id);
                            if (sidebarDropTargetId === pl.id) setSidebarDropTargetId(null);
                          } else {
                            e.dataTransfer.dropEffect = 'copy';
                            setSidebarDropTargetId(pl.id);
                          }
                        }}
                        onDragLeave={(e) => {
                          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                          if (sidebarDropTargetId === pl.id) setSidebarDropTargetId(null);
                          if (sidebarReorderTargetId === pl.id) setSidebarReorderTargetId(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          setSidebarDropTargetId(null);
                          setSidebarReorderTargetId(null);
                          const srcPlId = readDraggedPlaylistId(e);
                          if (srcPlId) {
                            clearDraggedPlaylistId();
                            if (srcPlId !== pl.id) reorderPlaylists(srcPlId, pl.id);
                            return;
                          }
                          const dropped = readTracksFromDropEvent(e);
                          if (dropped.length > 0) void addTracksToPlaylistBatch(pl.id, dropped);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openPlaylistContextMenu('local', pl.id, e.clientX, e.clientY);
                        }}
                        onClick={() => openLocalPlaylistDetail(pl.id)}
                        className={`flex w-full cursor-pointer select-none items-center gap-3 rounded-[10px] px-2 py-1.5 text-left transition-colors ${
                          isReorderTarget
                            ? 'shadow-[inset_0_2px_0_0_rgba(255,255,255,0.65)] bg-white/[0.06]'
                            : isDropActive
                              ? 'bg-white/[0.11] ring-1 ring-inset ring-white/35'
                              : 'pm-hover'
                        }`}
                      >
                        <div className="pointer-events-none relative h-8 w-8 shrink-0 overflow-hidden rounded-[7px]">
                          <PlaylistCoverArt
                            coverInfo={coverInfo}
                            title={pl.name}
                            artistName={pl.tracks[0]?.artists[0]?.name}
                            variant="list"
                            iconClassName="h-3.5 w-3.5"
                          />
                        </div>
                        <div className="pointer-events-none min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[13px] pm-text-primary">
                              {pl.name}
                            </span>
                            {pl.isCollaborative && (
                              <Users className="h-3 w-3 shrink-0 text-emerald-400" />
                            )}
                          </div>
                          <div className="truncate text-[11px] pm-text-tertiary">
                            {isDropActive ? '+ Soltar para añadir' : `${pl.tracks.length} canciones`}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {sharedPlaylists
                    .filter(
                      (sp) =>
                        !sp.shareCode ||
                        !playlists.some(
                          (lp) => lp.shareCode?.toUpperCase() === sp.shareCode?.toUpperCase()
                        )
                    )
                    .slice(0, 8)
                    .map((sp) => {
                      const spCover = resolvePlaylistCoverInfo(sp, playlistAppearances[sp.id]);
                      return (
                      <button
                        key={`sb-sp-${sp.id}`}
                        type="button"
                        data-testid={`sidebar-shared-${sp.id}`}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openPlaylistContextMenu('shared', sp.id, e.clientX, e.clientY);
                        }}
                        onClick={() => openSharedPlaylistDetail(sp.id)}
                        className="pm-hover flex w-full items-center gap-3 rounded-[10px] px-2 py-1.5 text-left transition-all"
                      >
                        <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-[7px]">
                          <PlaylistCoverArt
                            coverInfo={spCover}
                            title={sp.name}
                            artistName={sp.tracks[0]?.artists[0]?.name}
                            variant="list"
                            iconClassName="h-3.5 w-3.5"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[13px] pm-text-primary">{sp.name}</span>
                            <Users className="h-3 w-3 shrink-0 text-emerald-400" />
                          </div>
                          <div className="truncate text-[11px] pm-text-tertiary">
                            {sp.kind === 'blend' ? 'Blend' : 'Colaborativa'} · {sp.tracks.length}
                          </div>
                        </div>
                      </button>
                      );
                    })}

                  <button
                    type="button"
                    data-testid="sidebar-expanded-likes-btn"
                    data-track-drop-liked="true"
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      setSidebarDropTargetId('liked');
                    }}
                    onDragLeave={() => {
                      if (sidebarDropTargetId === 'liked') setSidebarDropTargetId(null);
                    }}
                    onDrop={async (e) => {
                      e.preventDefault();
                      setSidebarDropTargetId(null);
                      const dropped = readTracksFromDropEvent(e);
                      for (const tr of dropped) {
                        await likeTrackIfNeeded(tr);
                      }
                    }}
                    onClick={() => {
                      setActiveTab('Biblioteca');
                      setLibraryCategory('Me gusta');
                    }}
                    className={`flex w-full items-center gap-3 rounded-[12px] px-2 py-1.5 text-left transition-colors ${
                      sidebarDropTargetId === 'liked' || freeDragHoverTarget.liked
                        ? 'bg-white/[0.12]'
                        : 'pm-hover'
                    }`}
                  >
                    <div
                      className="pm-sidebar-squircle-tile h-9 w-9 text-[#E5E5EC]"
                      style={{
                        background:
                          'radial-gradient(circle at 28% 22%, rgba(88, 86, 214, 0.72) 0%, transparent 56%), radial-gradient(circle at 80% 78%, rgba(67, 56, 202, 0.78) 0%, transparent 62%), linear-gradient(145deg, #1b1742 0%, #100e26 52%, #1d1a4c 100%)',
                      }}
                    >
                      <Heart className="relative z-10 h-[18px] w-[18px] fill-current drop-shadow" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold pm-text-primary">
                        Canciones que te gustan
                      </div>
                      <div className="text-[11px] pm-text-tertiary">
                        {sidebarDropTargetId === 'liked' || freeDragHoverTarget.liked
                          ? 'Suelta para guardar'
                          : `${likedTracks.length} pistas`}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    data-testid="sidebar-expanded-downloads-btn"
                    onClick={() => {
                      setActiveTab('Biblioteca');
                      setLibraryCategory('Descargas');
                    }}
                    className="pm-hover flex w-full items-center gap-3 rounded-[12px] px-2 py-1.5 text-left"
                  >
                    <div
                      className="pm-sidebar-squircle-tile h-9 w-9 text-[#E5E5EC]"
                      style={{
                        background:
                          'radial-gradient(circle at 28% 24%, rgba(34, 138, 132, 0.68) 0%, transparent 56%), radial-gradient(circle at 78% 76%, rgba(22, 102, 98, 0.74) 0%, transparent 62%), linear-gradient(145deg, #0b2b29 0%, #071918 52%, #113e3b 100%)',
                      }}
                    >
                      <Download strokeWidth={2.2} className="relative z-10 h-[18px] w-[18px] drop-shadow" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold pm-text-primary">
                        En este dispositivo
                      </div>
                      <div className="text-[11px] pm-text-tertiary">
                        {offlineEntries.length} descargadas
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Bottom Sidebar Utilities & User Profile Squircle */}
            <div
              className={`flex w-full shrink-0 flex-col border-t pm-border pt-2.5 ${
                sidebarCollapsed ? 'items-center gap-1.5 border-transparent pt-1.5' : 'gap-2'
              }`}
            >
              {sidebarCollapsed ? (
                <>
                  <button
                    type="button"
                    data-testid="sidebar-devices-btn"
                    title="Dispositivos"
                    aria-label="Dispositivos"
                    onClick={() => setDevicesSheetOpen(true)}
                    className="pm-icon-btn pm-pressable mx-auto flex h-9 w-9 items-center justify-center !text-emerald-400"
                  >
                    <Wifi className="h-4 w-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    title="Ajustes"
                    aria-label="Ajustes"
                    onClick={() => setSettingsOpen(true)}
                    className="pm-icon-btn pm-pressable mx-auto flex h-9 w-9 items-center justify-center"
                  >
                    <Settings className="h-4 w-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    data-testid="sidebar-profile-squircle"
                    title={sidebarProfileLabel}
                    aria-label={authState.connected ? `Perfil de ${sidebarProfileLabel}` : 'Tu cuenta'}
                    onClick={() => {
                      if (authState.connected && authState.userId) {
                        void openFriendProfile(authState.userId);
                      } else if (authState.connected) {
                        setSettingsOpen(true);
                      } else {
                        setAuthOnboardingOpen(true);
                      }
                    }}
                    className="pm-pressable mx-auto mt-1 flex h-10 w-10 items-center justify-center overflow-hidden rounded-[12px] bg-white/[0.11] text-[14px] font-black pm-text-primary ring-1 ring-inset ring-white/[0.14] transition-transform duration-200 hover:scale-105 hover:bg-white/[0.18]"
                  >
                    {(userProfile?.avatarUrl || authState.avatarUrl) ? (
                      <img
                        src={userProfile?.avatarUrl || authState.avatarUrl || ''}
                        alt={sidebarProfileLabel}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span>{sidebarProfileInitial}</span>
                    )}
                  </button>
                </>
              ) : (
                <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
                  <button
                    type="button"
                    data-testid="sidebar-profile-squircle"
                    title={sidebarProfileLabel}
                    aria-label={authState.connected ? `Perfil de ${sidebarProfileLabel}` : 'Tu cuenta'}
                    onClick={() => {
                      if (authState.connected && authState.userId) {
                        void openFriendProfile(authState.userId);
                      } else if (authState.connected) {
                        setSettingsOpen(true);
                      } else {
                        setAuthOnboardingOpen(true);
                      }
                    }}
                    className="pm-pressable flex min-w-0 flex-1 items-center gap-2.5 rounded-[12px] p-1 text-left transition-colors hover:bg-white/[0.06]"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-white/[0.11] text-xs font-black pm-text-primary ring-1 ring-inset ring-white/[0.14]">
                      {(userProfile?.avatarUrl || authState.avatarUrl) ? (
                        <img
                          src={userProfile?.avatarUrl || authState.avatarUrl || ''}
                          alt={sidebarProfileLabel}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span>{sidebarProfileInitial}</span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-bold pm-text-primary">
                        {authState.connected ? sidebarProfileLabel : 'Iniciar sesión'}
                      </span>
                      <span className="block truncate text-[10.5px] pm-text-tertiary">
                        {authState.connected ? 'Tu cuenta' : 'Sincroniza tu música'}
                      </span>
                    </span>
                  </button>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      data-testid="sidebar-devices-btn"
                      title="Dispositivos"
                      aria-label="Dispositivos"
                      onClick={() => setDevicesSheetOpen(true)}
                      className="pm-icon-btn pm-pressable inline-flex h-8 w-8 items-center justify-center !text-emerald-400"
                    >
                      <Wifi className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Importar playlist"
                      aria-label="Importar playlist"
                      onClick={() => setImportModalOpen(true)}
                      className="pm-icon-btn pm-pressable inline-flex h-8 w-8 items-center justify-center"
                    >
                      <ListMusic className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Ajustes"
                      aria-label="Ajustes"
                      onClick={() => setSettingsOpen(true)}
                      className="pm-icon-btn pm-pressable inline-flex h-8 w-8 items-center justify-center"
                    >
                      <Settings className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </aside>
          );
        })()}

        {/* Center Main Canvas (Rounded Framed Container with floating inset overlay scrollbar) */}
        {isMobileViewport ? (
          <main
            ref={mainScrollRef}
            data-surface="content"
            data-testid="main-content-frame"
            className={`min-w-0 flex-1 overflow-y-auto px-4 pb-48 ${
              isFullBleedHeroView ? 'pt-0' : 'pt-3'
            }`}
          >
            <div className={!activeDetailView && activeTab === 'Inicio' ? 'pm-view-transition' : 'hidden'}>
              <HomeScreen />
            </div>
            {visitedTabs.Buscar && (
              <div className={!activeDetailView && activeTab === 'Buscar' ? 'pm-view-transition' : 'hidden'}>
                <SearchScreen />
              </div>
            )}
            {visitedTabs.Biblioteca && (
              <div className={!activeDetailView && activeTab === 'Biblioteca' ? 'pm-view-transition' : 'hidden'}>
                <LibraryScreen />
              </div>
            )}
            {visitedTabs.Social && (
              <div className={!activeDetailView && activeTab === 'Social' ? 'pm-view-transition' : 'hidden'}>
                <Suspense fallback={<TabPageSkeleton />}>
                  <SocialScreen />
                </Suspense>
              </div>
            )}
            {!activeDetailView && hydratingTab === activeTab && !visitedTabs[activeTab] && (
              <div className="pm-view-transition">
                <TabPageSkeleton />
              </div>
            )}
            {activeDetailView && (
              <div className="pm-view-transition">
                <DetailViewPanel />
              </div>
            )}
          </main>
        ) : (
          <div
            data-testid="main-content-frame"
            className="pm-stage-surface relative h-full min-w-0 flex-1 overflow-hidden rounded-[14px] sm:rounded-[20px]"
          >
            <main
              ref={mainScrollRef}
              data-surface="content"
              className={
                isDesktopChatView
                  ? 'flex h-full w-full flex-col overflow-hidden bg-transparent px-2.5 sm:px-4 md:px-5 xl:px-7 pt-3 sm:pt-4 pb-3'
                  : `pm-no-scrollbar h-full w-full overflow-y-auto overflow-x-hidden bg-transparent px-2.5 sm:px-4 md:px-5 xl:px-7 ${
                      isFullBleedHeroView ? 'pt-0' : 'pt-3 sm:pt-5'
                    } ${playerBarStyle === 'floating-island' ? 'pb-24 sm:pb-28' : 'pb-6 sm:pb-8'}`
              }
            >
              <div className={!activeDetailView && activeTab === 'Inicio' ? 'pm-view-transition' : 'hidden'}>
                <HomeScreen />
              </div>
              {visitedTabs.Buscar && (
                <div className={!activeDetailView && activeTab === 'Buscar' ? 'pm-view-transition' : 'hidden'}>
                  <SearchScreen />
                </div>
              )}
              {visitedTabs.Biblioteca && (
                <div className={!activeDetailView && activeTab === 'Biblioteca' ? 'pm-view-transition' : 'hidden'}>
                  <LibraryScreen />
                </div>
              )}
              {visitedTabs.Social && (
                <div
                  className={
                    !activeDetailView && activeTab === 'Social'
                      ? isDesktopChatView
                        ? 'pm-view-transition flex h-full min-h-0 flex-col'
                        : 'pm-view-transition'
                      : 'hidden'
                  }
                >
                  <Suspense fallback={<TabPageSkeleton />}>
                    <SocialScreen />
                  </Suspense>
                </div>
              )}
              {!activeDetailView && hydratingTab === activeTab && !visitedTabs[activeTab] && (
                <div className="pm-view-transition">
                  <TabPageSkeleton />
                </div>
              )}
              {activeDetailView && (
                <div className="pm-view-transition">
                  <DetailViewPanel />
                </div>
              )}
            </main>
            {!isDesktopChatView && (
              <OverlayScrollbar
                scrollRef={mainScrollRef}
                insetClassName={
                  playerBarStyle === 'floating-island'
                    ? 'top-4 bottom-24 right-1.5'
                    : 'top-4 bottom-4 right-1.5'
                }
              />
            )}
          </div>
        )}

        {/* Desktop Collapsible Right "En Reproducción" Panel (>= 920px, pure black docked symmetrically with left sidebar) */}
        {!isMobileViewport && (
          <aside
            data-testid="desktop-right-panel"
            data-panel-open={rightPanelOpen ? 'true' : 'false'}
            aria-hidden={!rightPanelOpen}
            aria-label="En reproducción y siguiente"
            className={`pm-right-panel-liner pm-right-panel-shell hidden h-full shrink-0 flex-col pm-no-scrollbar min-[920px]:flex ${
              rightPanelOpen
                ? `w-[264px] xl:w-[304px] opacity-100 translate-x-0 px-2.5 py-2 lg:px-3 lg:py-2.5 overflow-y-auto ${
                    playerBarStyle === 'floating-island' ? 'pb-24' : ''
                  }`
                : 'w-0 min-w-0 opacity-0 translate-x-4 p-0 pointer-events-none overflow-hidden -ml-1.5 sm:-ml-3'
            }`}
          >
            <div className="pm-right-panel-inner flex w-full flex-col gap-4">
              <div className="flex shrink-0 items-center justify-between">
                <span className="text-xs font-bold tracking-wide pm-text-secondary">
                  EN REPRODUCCIÓN
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Expandir reproductor"
                    onClick={() => setNowPlayingOpen(true)}
                    tabIndex={rightPanelOpen ? undefined : -1}
                    className="pm-icon-btn pm-pressable inline-flex h-7 w-7 items-center justify-center"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Ocultar panel derecho"
                    onClick={() => setRightPanelOpen(false)}
                    tabIndex={rightPanelOpen ? undefined : -1}
                    className="pm-icon-btn pm-pressable inline-flex h-7 w-7 items-center justify-center"
                  >
                    <PanelRightClose className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

            {isShortViewport ? (
              <div
                data-testid="right-panel-compact-nowplaying"
                className="flex shrink-0 items-center justify-between gap-2.5 rounded-[12px] bg-[#141414] p-2"
              >
                <button
                  type="button"
                  aria-label="Abrir vista de canción"
                  onClick={() => setNowPlayingOpen(true)}
                  className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[9px]"
                >
                  <TrackArtwork
                    trackId={currentTrack.id}
                    src={currentTrack.thumbnailUrl}
                    title={currentTrack.title}
                    artistName={currentTrack.artists[0]?.name}
                    artistId={currentTrack.artists[0]?.id}
                    alt={currentTrack.title}
                    variant="mini"
                    loading="eager"
                    imgClassName="h-full w-full object-cover"
                  />
                </button>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setNowPlayingOpen(true)}
                    className="block max-w-full truncate text-left text-[13px] font-bold pm-text-primary hover:underline"
                  >
                    {currentTrack.title}
                  </button>
                  <div className="truncate text-[11.5px] pm-text-secondary">
                    <ArtistLinks
                      artists={currentTrack.artists}
                      className="inline-flex whitespace-nowrap !py-0"
                      linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                    />
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={isLiked ? 'Quitar de Me gusta' : 'Añadir a Me gusta'}
                    onClick={() => void toggleLike(currentTrack)}
                    className={`pm-icon-btn inline-flex h-7 w-7 items-center justify-center ${
                      isLiked ? '!text-rose-500' : ''
                    }`}
                  >
                    <LiquidHeartIcon liked={isLiked} className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Más opciones para ${currentTrack.title}`}
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      openTrackMenu(currentTrack, r.left - 220, r.bottom + 6);
                    }}
                    className="pm-icon-btn inline-flex h-7 w-7 items-center justify-center"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Clean Artwork Card Docked on Pure Black */}
                <div data-surface="content" className="shrink-0 space-y-3">
                  <div
                    draggable
                    onDragStart={(e) => setDraggedTrack(e, currentTrack)}
                    onDragEnd={() => clearDraggedTrack()}
                    className="relative cursor-grab overflow-hidden rounded-[14px] active:cursor-grabbing"
                  >
                    <button
                      type="button"
                      aria-label="Abrir vista de canción"
                      onClick={() => setNowPlayingOpen(true)}
                      tabIndex={rightPanelOpen ? undefined : -1}
                      className="relative block aspect-square w-full overflow-hidden rounded-[14px] shadow-xl"
                    >
                      <TrackArtwork
                        trackId={currentTrack.id}
                        src={currentTrack.thumbnailHighUrl ?? currentTrack.thumbnailUrl}
                        title={currentTrack.title}
                        artistName={currentTrack.artists[0]?.name}
                        artistId={currentTrack.artists[0]?.id}
                        alt={currentTrack.title}
                        variant="card"
                        loading="eager"
                        draggable={false}
                        imgClassName="pointer-events-none h-full w-full select-none object-cover"
                      />
                    </button>
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <div
                      draggable
                      onDragStart={(e) => setDraggedTrack(e, currentTrack)}
                      onDragEnd={() => clearDraggedTrack()}
                      className="min-w-0 flex-1 cursor-grab active:cursor-grabbing"
                    >
                      <MarqueeText
                        disabled={!marqueeTextEnabled || reducedMotionPref || crossfadePairActive}
                        testId="right-title-marquee"
                        className="w-full"
                      >
                        <button
                          type="button"
                          onClick={() => setNowPlayingOpen(true)}
                          tabIndex={rightPanelOpen ? undefined : -1}
                          className="block text-left text-[17px] font-bold pm-text-primary hover:underline"
                        >
                          {currentTrack.title}
                        </button>
                      </MarqueeText>
                      <MarqueeText
                        disabled={!marqueeTextEnabled || reducedMotionPref || crossfadePairActive}
                        testId="right-artist-marquee"
                        className="mt-0.5 w-full text-[13px] pm-text-secondary"
                      >
                        <ArtistLinks
                          artists={currentTrack.artists}
                          className="inline-flex whitespace-nowrap !py-0"
                          linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                        />
                      </MarqueeText>
                    </div>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={isLiked ? 'Quitar de Me gusta' : 'Añadir a Me gusta'}
                        onClick={() => void toggleLike(currentTrack)}
                        tabIndex={rightPanelOpen ? undefined : -1}
                        className={`pm-icon-btn inline-flex h-8 w-8 items-center justify-center ${
                          isLiked ? '!text-rose-500' : ''
                        }`}
                      >
                        <LiquidHeartIcon liked={isLiked} className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Descargar canción offline"
                        onClick={() => void downloadTrackOffline(currentTrack)}
                        tabIndex={rightPanelOpen ? undefined : -1}
                        className="pm-icon-btn inline-flex h-8 w-8 items-center justify-center"
                      >
                        {dlStatus === 'downloading' ? (
                          <Loader2 className="h-4 w-4 animate-spin pm-text-primary" />
                        ) : dlStatus === 'downloaded' ? (
                          <Check className="h-4 w-4 text-emerald-500" />
                        ) : (
                          <Download className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label={`Más opciones para ${currentTrack.title}`}
                        onClick={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          openTrackMenu(currentTrack, r.left - 220, r.bottom + 6);
                        }}
                        tabIndex={rightPanelOpen ? undefined : -1}
                        className="pm-icon-btn inline-flex h-8 w-8 items-center justify-center"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setNowPlayingOpen(true);
                      setNowPlayingTab('Letras');
                    }}
                    tabIndex={rightPanelOpen ? undefined : -1}
                    className="group/lyr pm-pressable flex w-full items-center justify-between rounded-[10px] bg-[#141414] px-3 py-2.5 text-xs font-semibold pm-text-secondary transition-colors hover:bg-[#222222] hover:text-[var(--pm-text-primary)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Mic2 className="h-3.5 w-3.5" />
                      <span>Ver letras sincronizadas</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 opacity-60 transition-transform duration-200 group-hover/lyr:translate-x-0.5" />
                  </button>
                </div>
              </>
            )}

            {/* Next in Queue Preview with Live Jam Queue + Free Liner Drag Reorder & Playlist Drop */}
            <div className="space-y-2.5 pt-2">
              <div
                onDragOver={(e) => {
                  const hasExtTrack =
                    Boolean(getDraggedTrack()) ||
                    e.dataTransfer.types.includes('application/x-pmusic-track') ||
                    e.dataTransfer.types.includes('application/x-pmusic-tracks');
                  if (!hasExtTrack) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                  setSidebarQueueHeaderDrop(true);
                  setSidebarQueueDropPos(null);
                  setSidebarQueueEndDrop(false);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setSidebarQueueHeaderDrop(false);
                  }
                }}
                onDrop={(e) => {
                  setSidebarQueueHeaderDrop(false);
                  const dropped = readTracksFromDropEvent(e);
                  if (dropped.length === 0) return;
                  e.preventDefault();
                  if (isGuestInJam) {
                    if (!activeJamSession?.allowGuestDirectAdd) {
                      showToast('Solo el anfitrión permite añadir temas');
                      return;
                    }
                    for (const tr of dropped) void addTrackToActiveJam(tr, true);
                  } else {
                    insertTracksIntoQueueAt(dropped, queueIndex + 1);
                    clearTrackSelection();
                  }
                }}
                className={`flex items-center justify-between gap-2 rounded-[8px] transition-colors ${
                  sidebarQueueHeaderDrop
                    ? 'shadow-[inset_0_-2px_0_0_rgba(255,255,255,0.85)] bg-white/[0.08] px-1.5 py-1'
                    : ''
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-xs font-bold pm-text-primary">
                    {activeJamSession?.active
                      ? `Cola de Jam · ${activeJamSession.code}`
                      : 'A continuación'}
                  </span>
                  {activeJamSession?.active && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {activeJamSession?.active && (
                    <button
                      type="button"
                      onClick={() => setJamInviteModalOpen(true)}
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10.5px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                      title="Invitar amigos o mostrar QR"
                    >
                      <QrCode className="h-3 w-3" />
                      Invitar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setNowPlayingOpen(true);
                      setNowPlayingTab('Cola');
                    }}
                    className="text-[11px] font-semibold pm-text-secondary hover:text-[var(--pm-text-primary)]"
                  >
                    Abrir cola
                  </button>
                </div>
              </div>

              {/* Compact Quick Search to Add Songs Straight to Queue or Active Jam */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 pm-text-tertiary" />
                <input
                  type="text"
                  data-testid="sidebar-queue-search-input"
                  value={sidebarSearchQuery}
                  onChange={(e) => setSidebarSearchQuery(e.target.value)}
                  placeholder={
                    activeJamSession?.active
                      ? 'Añadir tema a la Jam…'
                      : 'Añadir canción a la cola…'
                  }
                  aria-label="Buscar canción para añadir a la cola"
                  className="w-full rounded-[10px] border-none bg-[#181818] py-1.5 pl-8 pr-7 text-[12px] pm-text-primary placeholder:pm-text-tertiary focus:bg-[#222222] focus:outline-none"
                />
                {sidebarSearchQuery.length > 0 && (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda de cola"
                    onClick={() => setSidebarSearchQuery('')}
                    className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full pm-text-tertiary hover:bg-white/10 hover:text-[var(--pm-text-primary)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {sidebarSearchQuery.trim().length > 0 && (
                <div
                  data-testid="sidebar-queue-search-results"
                  className="space-y-1 rounded-[12px] bg-[#141414] p-1.5"
                >
                  {sidebarSearchLoading ? (
                    <div className="flex items-center justify-center py-3">
                      <Loader2 className="h-4 w-4 animate-spin pm-text-tertiary" />
                    </div>
                  ) : sidebarSearchResults.length === 0 ? (
                    <div className="py-2 text-center text-[11px] pm-text-tertiary">
                      Sin resultados
                    </div>
                  ) : (
                    sidebarSearchResults.map((resTrack) => {
                      const wasAdded = Boolean(sidebarAddedIds[resTrack.id]);
                      return (
                        <div
                          key={`sb-search-${resTrack.id}`}
                          data-testid={`sidebar-queue-search-result-${resTrack.id}`}
                          className="pm-hover flex items-center gap-2 rounded-[8px] p-1"
                        >
                          <div className="h-8 w-8 shrink-0 overflow-hidden rounded-[5px]">
                            <TrackArtwork
                              trackId={resTrack.id}
                              src={resTrack.thumbnailUrl}
                              title={resTrack.title}
                              artistName={resTrack.artists[0]?.name}
                              artistId={resTrack.artists[0]?.id}
                              alt={resTrack.title}
                              variant="mini"
                              imgClassName="h-full w-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[12px] font-medium pm-text-primary">
                              {resTrack.title}
                            </div>
                            <div className="truncate text-[10.5px] pm-text-tertiary">
                              {resTrack.artists.map((a) => a.name).join(', ')}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5">
                            {(!isGuestInJam || activeJamSession?.allowGuestDirectAdd) && (
                              <button
                                type="button"
                                title="Reproducir a continuación"
                                aria-label={`Poner ${resTrack.title} a continuación`}
                                onClick={() => {
                                  void addTrackToActiveJam(resTrack, true);
                                  setSidebarAddedIds((p) => ({ ...p, [resTrack.id]: true }));
                                }}
                                className="pm-pressable flex h-6 w-6 items-center justify-center rounded-full pm-text-secondary hover:bg-white/15 hover:text-[var(--pm-text-primary)]"
                              >
                                <ListStart className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              title={activeJamSession?.active ? 'Añadir a la Jam' : 'Añadir al final de la cola'}
                              aria-label={`Añadir ${resTrack.title} a la cola`}
                              onClick={() => {
                                void addTrackToActiveJam(resTrack, false);
                                setSidebarAddedIds((p) => ({ ...p, [resTrack.id]: true }));
                              }}
                              className="pm-pressable flex h-6 w-6 items-center justify-center rounded-full pm-text-secondary hover:bg-white/15 hover:text-[var(--pm-text-primary)]"
                            >
                              {wasAdded ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Plus className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              <div ref={sidebarQueueRef} className="space-y-1">
                {(isGuestInJam
                  ? activeJamSession!.queue.filter((t) => t.id !== (activeJamSession?.currentTrack?.id ?? '')).slice(0, 24)
                  : upNextQueue
                ).map((track, offset, arr) => {
                  const realIdx = queueIndex + 1 + offset;
                  const rowKey = `${track.id}#${realIdx}`;
                  const isDropTarget = false;
                  const isSidebarPtrDragging = sidebarPointerDragShift?.key === rowKey;
                  const sidebarShiftY = (() => {
                    if (!sidebarPointerDragShift || isSidebarPtrDragging || !sidebarPointerDragShift.insideList) {
                      return 0;
                    }
                    const { fromIdx, targetIdx, rowHeight } = sidebarPointerDragShift;
                    if (fromIdx < targetIdx && realIdx > fromIdx && realIdx <= targetIdx) return -rowHeight;
                    if (fromIdx > targetIdx && realIdx >= targetIdx && realIdx < fromIdx) return rowHeight;
                    return 0;
                  })();
                  const extDropEdge =
                    sidebarQueueDropPos?.idx === realIdx
                      ? sidebarQueueDropPos.edge
                      : null;
                  return (
                    <div
                      key={`${track.id}-${realIdx}`}
                      data-testid={`sidebar-queue-item-${track.id}`}
                      data-sidebar-q-idx={realIdx}
                      style={
                        isSidebarPtrDragging
                          ? { opacity: 0.2, transition: 'opacity 140ms ease' }
                          : sidebarPointerDragShift
                            ? {
                                transform: `translate3d(0, ${sidebarShiftY}px, 0)`,
                                transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }
                            : undefined
                      }
                      onDragOver={(e) => {
                        const hasExtTrack =
                          Boolean(getDraggedTrack()) ||
                          e.dataTransfer.types.includes('application/x-pmusic-track') ||
                          e.dataTransfer.types.includes('application/x-pmusic-tracks');
                        if (!hasExtTrack) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'copy';
                        const r = e.currentTarget.getBoundingClientRect();
                        const edge: 'top' | 'bottom' =
                          e.clientY - r.top < r.height * 0.5 ? 'top' : 'bottom';
                        if (
                          sidebarQueueDropPos?.idx !== realIdx ||
                          sidebarQueueDropPos?.edge !== edge
                        ) {
                          setSidebarQueueDropPos({ idx: realIdx, edge });
                        }
                        if (sidebarQueueHeaderDrop) setSidebarQueueHeaderDrop(false);
                        if (sidebarQueueEndDrop) setSidebarQueueEndDrop(false);
                      }}
                      onDragLeave={(e) => {
                        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                        if (sidebarDragOverIdx === realIdx) setSidebarDragOverIdx(null);
                        if (sidebarQueueDropPos?.idx === realIdx) setSidebarQueueDropPos(null);
                      }}
                      onDrop={(e) => {
                        setSidebarQueueDropPos(null);
                        setSidebarQueueHeaderDrop(false);
                        setSidebarQueueEndDrop(false);
                        const dropped = readTracksFromDropEvent(e);
                        if (dropped.length === 0) return;
                        e.preventDefault();
                        const r = e.currentTarget.getBoundingClientRect();
                        const edge: 'top' | 'bottom' =
                          e.clientY - r.top < r.height * 0.5 ? 'top' : 'bottom';
                        const targetIdx = edge === 'top' ? realIdx : realIdx + 1;
                        if (isGuestInJam) {
                          if (!activeJamSession?.allowGuestDirectAdd) {
                            showToast('Solo el anfitrión permite añadir temas');
                            return;
                          }
                          for (const tr of dropped) {
                            void addTrackToActiveJam(tr, offset === 0 && edge === 'top');
                          }
                        } else {
                          insertTracksIntoQueueAt(dropped, targetIdx);
                          clearTrackSelection();
                        }
                      }}
                        onPointerDown={(e) => {
                          if (e.pointerType === 'mouse' && e.button !== 0) return;
                          const el = e.target as HTMLElement | null;
                          if (el?.closest('[data-queue-remove-btn="true"]')) return;
                          const rowHost = e.currentTarget;
                          const activeKey = rowKey;
                          const startX = e.clientX;
                          const startY = e.clientY;
                          let activated = false;
                          let targetIdx = realIdx;
                          let insideList = true;
                          let rowHeight = 52;
                          let scrollTopAtStart = 0;
                          let scrollHost: HTMLElement | null = null;
                          let rowMidpoints: Array<{ idx: number; midY: number; height: number }> = [];

                          const beginDrag = (curX: number, curY: number) => {
                            if (activated) return;
                            activated = true;
                            rowHost.dataset.dragActivated = '1';
                            const listEl = sidebarQueueRef.current;
                            scrollHost = listEl?.closest('aside') ?? null;
                            scrollTopAtStart = scrollHost?.scrollTop ?? 0;
                            if (listEl) {
                              const nodes = Array.from(listEl.querySelectorAll<HTMLElement>('[data-sidebar-q-idx]'));
                              rowMidpoints = nodes
                                .map((n) => {
                                  const idxVal = Number(n.dataset.sidebarQIdx);
                                  const r = n.getBoundingClientRect();
                                  return { idx: idxVal, midY: r.top + r.height * 0.5, height: r.height };
                                })
                                .filter((item) => Number.isFinite(item.idx) && item.idx > queueIndex)
                                .sort((a, b) => a.idx - b.idx);
                              rowHeight = rowMidpoints.find((r) => r.idx === realIdx)?.height ?? 52;
                            }
                            setSidebarPointerDragShift({
                              key: activeKey,
                              fromIdx: realIdx,
                              targetIdx: realIdx,
                              rowHeight,
                              insideList: true,
                            });
                            startFreeTrackDrag({ tracks: [track], x: curX, y: curY });
                            document.body.style.cursor = 'grabbing';
                          };

                          let holdTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
                            holdTimer = null;
                            beginDrag(startX, startY);
                          }, 160);

                          const onMove = (ev: PointerEvent) => {
                            if (!activated) {
                              if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
                              if (holdTimer) {
                                clearTimeout(holdTimer);
                                holdTimer = null;
                              }
                              beginDrag(ev.clientX, ev.clientY);
                            }
                            ev.preventDefault();
                            const hit = updateFreeTrackDrag(ev.clientX, ev.clientY);
                            const listEl = sidebarQueueRef.current;
                            const listRect = listEl?.getBoundingClientRect();
                            const nextInside =
                              !hit.playlistId &&
                              !hit.liked &&
                              Boolean(
                                listRect &&
                                  ev.clientX >= listRect.left - 48 &&
                                  ev.clientX <= listRect.right + 48 &&
                                  ev.clientY >= listRect.top - 40 &&
                                  ev.clientY <= listRect.bottom + 40
                              );

                            let nextTarget = realIdx;
                            if (nextInside && rowMidpoints.length > 0) {
                              const curScrollTop = scrollHost?.scrollTop ?? 0;
                              const yAdjusted = ev.clientY + (curScrollTop - scrollTopAtStart);
                              let bestDist = Infinity;
                              for (const r of rowMidpoints) {
                                const d = Math.abs(yAdjusted - r.midY);
                                if (d < bestDist) {
                                  bestDist = d;
                                  nextTarget = r.idx;
                                }
                              }
                            }

                            if (nextInside !== insideList || nextTarget !== targetIdx) {
                              insideList = nextInside;
                              targetIdx = nextTarget;
                              setSidebarPointerDragShift({
                                key: activeKey,
                                fromIdx: realIdx,
                                targetIdx: insideList ? targetIdx : realIdx,
                                rowHeight,
                                insideList,
                              });
                            }
                          };
                          const onEnd = (ev?: PointerEvent | Event) => {
                            if (holdTimer) {
                              clearTimeout(holdTimer);
                              holdTimer = null;
                            }
                            window.removeEventListener('pointermove', onMove);
                            window.removeEventListener('pointerup', onEnd);
                            window.removeEventListener('pointercancel', onEnd);
                            if (activated) {
                              document.body.style.cursor = '';
                              setSidebarPointerDragShift(null);
                              endFreeTrackDrag();
                              const dropHit =
                                ev instanceof PointerEvent
                                  ? hitTestTrackDropTarget(ev.clientX, ev.clientY)
                                  : { playlistId: null, playlistName: null, liked: false };
                              if (dropHit.playlistId) {
                                void addTracksToPlaylistBatch(dropHit.playlistId, [track]);
                              } else if (dropHit.liked) {
                                void likeTrackIfNeeded(track);
                              } else if (insideList && targetIdx !== realIdx && targetIdx > queueIndex) {
                                if (isGuestInJam) {
                                  const fromOff = realIdx - (queueIndex + 1);
                                  const toOff = targetIdx - (queueIndex + 1);
                                  const item = arr[fromOff];
                                  if (item) void modifyJamQueueAsGuest('move', item.id, Math.max(0, toOff));
                                } else {
                                  moveQueueItem(realIdx, targetIdx);
                                }
                              }
                            }
                          };
                          window.addEventListener('pointermove', onMove, { passive: false });
                          window.addEventListener('pointerup', onEnd, { once: true });
                          window.addEventListener('pointercancel', onEnd, { once: true });
                        }}
                        onClickCapture={(e) => {
                          if (e.currentTarget.dataset.dragActivated === '1') {
                            e.preventDefault();
                            e.stopPropagation();
                            delete e.currentTarget.dataset.dragActivated;
                          }
                        }}
                      className={`pm-hover group/q flex w-full cursor-grab active:cursor-grabbing items-center gap-2 rounded-[8px] p-1.5 transition-colors ${
                        extDropEdge === 'top'
                          ? 'shadow-[inset_0_2px_0_0_rgba(255,255,255,0.85)] bg-white/[0.08]'
                          : extDropEdge === 'bottom'
                            ? 'shadow-[inset_0_-2px_0_0_rgba(255,255,255,0.85)] bg-white/[0.08]'
                            : isDropTarget
                              ? 'shadow-[inset_0_2px_0_0_rgba(255,255,255,0.8)] bg-white/[0.06]'
                              : ''
                      }`}
                    >
                      <button
                        type="button"
                        aria-label={`Reproducir ${track.title}`}
                        onClick={() => {
                          if (isGuestInJam) {
                            showToast('Solo el jefe de la Jam controla la reproducción');
                            return;
                          }
                          void playTrack(track, queue);
                        }}
                        className="h-9 w-9 shrink-0 overflow-hidden rounded-[6px]"
                      >
                        <TrackArtwork
                          trackId={track.id}
                          src={track.thumbnailUrl}
                          title={track.title}
                          artistName={track.artists[0]?.name}
                          artistId={track.artists[0]?.id}
                          alt={track.title}
                          variant="mini"
                          draggable={false}
                          imgClassName="pointer-events-none h-full w-full select-none object-cover"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (isGuestInJam) {
                              showToast('Solo el jefe de la Jam controla la reproducción');
                              return;
                            }
                            void playTrack(track, queue);
                          }}
                          className="block max-w-full truncate text-left text-[12.5px] font-medium pm-text-primary hover:underline"
                        >
                          {track.title}
                        </button>
                        <div className="flex items-center gap-1 truncate text-[11px] pm-text-tertiary">
                          <ArtistLinks
                            artists={track.artists}
                            className="flex !py-0 !leading-[1.25]"
                            linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                          />
                          {activeJamSession?.active && track.addedBy?.displayName && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/[0.08] px-1.5 py-0.5 text-[9.5px] font-semibold pm-text-secondary">
                              <UserAvatar
                                src={track.addedBy.avatarUrl}
                                name={track.addedBy.displayName}
                                size="xs"
                                className="!h-3.5 !w-3.5 !text-[8px]"
                              />
                              <span className="max-w-[58px] truncate">
                                {track.addedBy.displayName}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-queue-remove-btn="true"
                        aria-label={`Quitar ${track.title} de la cola`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isGuestInJam) {
                            void modifyJamQueueAsGuest('remove', track.id);
                          } else {
                            removeQueueItem(realIdx);
                          }
                        }}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full pm-text-tertiary opacity-0 transition-opacity hover:bg-white/10 hover:text-[var(--pm-text-primary)] group-hover/q:opacity-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
                <div
                  onDragOver={(e) => {
                    const hasExtTrack =
                      Boolean(getDraggedTrack()) ||
                      e.dataTransfer.types.includes('application/x-pmusic-track') ||
                      e.dataTransfer.types.includes('application/x-pmusic-tracks');
                    if (!hasExtTrack) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    setSidebarQueueEndDrop(true);
                    setSidebarQueueDropPos(null);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setSidebarQueueEndDrop(false);
                    }
                  }}
                  onDrop={(e) => {
                    setSidebarQueueEndDrop(false);
                    const dropped = readTracksFromDropEvent(e);
                    if (dropped.length === 0) return;
                    e.preventDefault();
                    if (isGuestInJam) {
                      for (const tr of dropped) void addTrackToActiveJam(tr, false);
                    } else {
                      insertTracksIntoQueueAt(dropped, queue.length);
                      clearTrackSelection();
                    }
                  }}
                  className={`rounded-[8px] px-2 py-2 text-center text-[11px] transition-colors ${
                    sidebarQueueEndDrop
                      ? 'bg-white/[0.10] ring-1 ring-inset ring-white/35 text-white font-semibold'
                      : 'text-transparent h-7'
                  }`}
                >
                  {sidebarQueueEndDrop ? '+ Soltar al final de la cola' : ''}
                </div>
              </div>
            </div>
            </div>
          </aside>
        )}
      </div>

      {/* Desktop Customizable Floating Frosted/Liquid Glass Player Bar (>= 768px) */}
      {!isMobileViewport && (
        <footer
          ref={dockBarRef}
          aria-label="Reproductor de escritorio"
          data-testid="desktop-player-bar"
          data-dock-style={playerBarStyle}
          onPointerDown={(e) => {
            if (playerBarStyle === 'classic-center') return;
            const target = e.target as HTMLElement | null;
            if (
              target?.closest(
                'button, input, a, [role="link"], .pm-dock-interactive'
              )
            ) {
              return;
            }
            scrubDraggingRef.current = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            previewDockScrubAtClientX(e.clientX);
            updateDockHoverPosition(e.clientX);
          }}
          onPointerMove={(e) => {
            handleDockPointerHoverMove(e.clientX, e.target as HTMLElement | null);
          }}
          onMouseMove={(e) => {
            handleDockPointerHoverMove(e.clientX, e.target as HTMLElement | null);
          }}
          onPointerUp={(e) => {
            if (scrubDraggingRef.current) {
              const preview = dockScrubPreviewSecRef.current;
              scrubDraggingRef.current = false;
              dockScrubPreviewSecRef.current = null;
              if (Number.isFinite(e.clientX) && e.clientX > 0) {
                seekFromClientX(e.clientX);
              } else if (preview !== null) {
                commitDockSeekSec(preview);
              }
            }
          }}
          onPointerCancel={() => {
            scrubDraggingRef.current = false;
            dockScrubPreviewSecRef.current = null;
            clearDockHover();
          }}
          onPointerLeave={() => {
            if (!scrubDraggingRef.current) {
              clearDockHover();
            }
          }}
          onMouseLeave={() => {
            if (!scrubDraggingRef.current) {
              clearDockHover();
            }
          }}
          className={`pm-glass-regular fixed z-40 grid select-none items-center gap-2 min-[700px]:gap-3 lg:gap-4 overflow-visible ${nowPlayingOpen ? 'pm-behind-nowplaying ' : ''}${
            playerBarStyle === 'floating-island'
              ? 'left-1/2 bottom-2.5 min-[700px]:bottom-3.5 h-[66px] min-[700px]:h-[72px] w-[min(880px,calc(100%-14px))] min-[700px]:w-[min(880px,calc(100%-20px))] -translate-x-1/2 cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] min-[700px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] rounded-full px-2.5 min-[700px]:px-5'
              : playerBarStyle === 'minimal-wave'
                ? 'inset-x-1.5 min-[700px]:inset-x-2.5 lg:inset-x-3 bottom-1.5 min-[700px]:bottom-2.5 lg:bottom-3 h-[68px] min-[700px]:h-[76px] cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] min-[700px]:grid-cols-[minmax(120px,1fr)_minmax(210px,340px)_minmax(112px,auto)] min-[980px]:grid-cols-[minmax(190px,1fr)_minmax(290px,460px)_minmax(190px,1fr)] xl:grid-cols-[minmax(210px,1fr)_minmax(320px,540px)_minmax(210px,1fr)] rounded-[16px] min-[700px]:rounded-[18px] px-2.5 min-[700px]:px-3 lg:px-5'
                : playerBarStyle === 'ambient-dock'
                  ? 'inset-x-1.5 min-[700px]:inset-x-2.5 lg:inset-x-3 bottom-1.5 min-[700px]:bottom-2.5 lg:bottom-3 h-[70px] min-[700px]:h-[80px] cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] min-[700px]:grid-cols-[minmax(120px,1fr)_minmax(210px,340px)_minmax(112px,auto)] min-[980px]:grid-cols-[minmax(190px,1fr)_minmax(290px,460px)_minmax(190px,1fr)] xl:grid-cols-[minmax(210px,1fr)_minmax(320px,540px)_minmax(210px,1fr)] rounded-[18px] min-[700px]:rounded-[20px] px-2.5 min-[700px]:px-3 lg:px-5'
                  : 'inset-x-1.5 min-[700px]:inset-x-2.5 lg:inset-x-3 bottom-1.5 min-[700px]:bottom-2.5 lg:bottom-3 h-[72px] min-[700px]:h-[84px] grid-cols-[minmax(0,1fr)_auto_auto] min-[700px]:grid-cols-[minmax(120px,1fr)_minmax(210px,340px)_minmax(112px,auto)] min-[980px]:grid-cols-[minmax(190px,1fr)_minmax(290px,460px)_minmax(190px,1fr)] xl:grid-cols-[minmax(210px,1fr)_minmax(320px,540px)_minmax(210px,1fr)] rounded-[18px] min-[700px]:rounded-[20px] px-2.5 min-[700px]:px-3 lg:px-5'
          }`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
          >
            {/* Ambient Progress Fill with Smooth Color Collapse + Liquid Water-Recede (GPU translate3d) */}
            {playerBarStyle === 'ambient-dock' && (
              <div
                ref={ambientFillRef}
                aria-hidden="true"
                data-testid="ambient-progress-fill"
                className="pointer-events-none absolute inset-0 z-0 w-full overflow-hidden will-change-transform transition-[background-color] duration-700"
                style={{
                  transform: `translate3d(${(activeFillPct - 100).toFixed(4)}%, 0, 0)`,
                  backgroundColor:
                    'color-mix(in srgb, var(--pm-ambient-1) 36%, rgba(255, 255, 255, 0.08))',
                }}
              >
                {dockColorWave && !reducedMotionPref && (
                  <span
                    key={dockColorWave.key}
                    aria-hidden="true"
                    className="pm-dock-color-collapse"
                    style={
                      {
                        '--pm-dock-prev-color': dockColorWave.prevColor,
                      } as React.CSSProperties
                    }
                  />
                )}
                {isDockReceding && !reducedMotionPref && (
                  <>
                    <span aria-hidden="true" className="pm-dock-water-recede-sheen" />
                    <span aria-hidden="true" className="pm-dock-water-recede-crest" />
                  </>
                )}
              </div>
            )}

            {/* Dynamic Floating Island Bottom Curve Progress Hairline (GPU translate3d) */}
            {playerBarStyle === 'floating-island' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-7 bottom-0 z-10 h-[3px] overflow-hidden rounded-full bg-white/12"
              >
                <div
                  ref={islandFillRef}
                  className="h-full w-full rounded-full will-change-transform"
                  style={{
                    transform: `translate3d(${(activeFillPct - 100).toFixed(4)}%, 0, 0)`,
                    background:
                      'linear-gradient(90deg, color-mix(in srgb, var(--pm-ambient-1) 80%, var(--pm-accent-primary)) 0%, var(--pm-accent-primary) 100%)',
                    boxShadow:
                      '0 0 12px color-mix(in srgb, var(--pm-ambient-1) 70%, transparent)',
                  }}
                />
              </div>
            )}

            {/* Minimal Studio Top Edge Glowing Progress Line (GPU translate3d) */}
            {playerBarStyle === 'minimal-wave' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[3px] overflow-hidden bg-white/10"
              >
                <div
                  ref={waveFillRef}
                  className="h-full w-full rounded-r-full will-change-transform"
                  style={{
                    transform: `translate3d(${(activeFillPct - 100).toFixed(4)}%, 0, 0)`,
                    background:
                      'linear-gradient(90deg, color-mix(in srgb, var(--pm-ambient-2) 70%, var(--pm-accent-primary)) 0%, color-mix(in srgb, var(--pm-ambient-1) 85%, white) 100%)',
                    boxShadow:
                      '0 0 16px color-mix(in srgb, var(--pm-ambient-1) 65%, transparent)',
                  }}
                />
              </div>
            )}

            {/* DJ Cue Overlay */}
            {playerBarStyle !== 'classic-center' && cueStartPct !== null && cueWidthPct > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 z-0 h-[2.5px] rounded-full bg-purple-500/85"
                style={{
                  left: `${cueStartPct}%`,
                  width: `${cueWidthPct}%`,
                }}
              />
            )}

            {/* Read-only A-B Loop, Intro/Outro Trim & Bookmark Cues */}
            {playerBarStyle !== 'classic-center' &&
              (() => {
                const dur = Math.max(1, activeDockDurSec);
                const trim = trackTrimById[currentTrack.id];
                const trimStartPct =
                  trim?.startSec !== undefined && trim.startSec > 0
                    ? Math.max(0, Math.min(100, (trim.startSec / dur) * 100))
                    : null;
                const trimEndPct =
                  trim?.endSec !== undefined && trim.endSec < dur
                    ? Math.max(0, Math.min(100, (trim.endSec / dur) * 100))
                    : null;
                const activeLoop = abLoop && abLoop.trackId === currentTrack.id ? abLoop : null;
                const loopStartPct = activeLoop
                  ? Math.max(0, Math.min(100, (activeLoop.startSec / dur) * 100))
                  : null;
                const loopEndPct =
                  activeLoop && activeLoop.endSec !== null
                    ? Math.max(0, Math.min(100, (activeLoop.endSec / dur) * 100))
                    : null;
                const bookmarks = trackBookmarksById[currentTrack.id] ?? [];
                if (
                  trimStartPct === null &&
                  trimEndPct === null &&
                  loopStartPct === null &&
                  bookmarks.length === 0
                ) {
                  return null;
                }
                return (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[3px]"
                  >
                    {trimStartPct !== null && (
                      <span
                        className="absolute bottom-0 h-1.5 w-[2px] -translate-x-1/2 rounded-full bg-amber-300/80"
                        style={{ left: `${trimStartPct}%` }}
                      />
                    )}
                    {trimEndPct !== null && (
                      <span
                        className="absolute bottom-0 h-1.5 w-[2px] -translate-x-1/2 rounded-full bg-amber-300/80"
                        style={{ left: `${trimEndPct}%` }}
                      />
                    )}
                    {loopStartPct !== null && loopEndPct !== null && loopEndPct > loopStartPct && (
                      <span
                        className="absolute bottom-0 h-[3px] rounded-full bg-sky-300/85"
                        style={{
                          left: `${loopStartPct}%`,
                          width: `${loopEndPct - loopStartPct}%`,
                        }}
                      />
                    )}
                    {bookmarks.map((bm) => (
                      <span
                        key={bm.id}
                        className="absolute bottom-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-white/90 shadow-sm"
                        style={{
                          left: `${Math.max(0.5, Math.min(99.5, (bm.timeSec / dur) * 100))}%`,
                        }}
                      />
                    ))}
                  </div>
                );
              })()}
          </div>

          {/* Dedicated Composited Hover Scrub Hairline + Time Pill (outside backdrop fill layer) */}
          {playerBarStyle !== 'classic-center' && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 z-30 overflow-hidden rounded-[inherit] transition-opacity duration-100 ${
                dockHoverVisible ? 'opacity-100' : 'invisible opacity-0'
              }`}
            >
              <div
                ref={dockHoverHairlineRef}
                data-testid="dock-hover-hairline"
                className="pointer-events-none absolute bottom-0 left-0 top-0 z-10 w-[1px] bg-white/40 will-change-transform"
              />
              <span
                ref={dockHoverPillRef}
                data-testid="dock-hover-time"
                className="tabular-nums pm-btn-primary pointer-events-none absolute left-0 top-1.5 z-20 rounded-full px-2 py-0.5 text-[11px] font-semibold shadow-sm will-change-transform"
              >
                <span ref={dockHoverPillTextRef}>0:00</span>
              </span>
            </div>
          )}

          {playerBarStyle !== 'classic-center' && (
            <input
              ref={dockSrRangeRef}
              type="range"
              role="slider"
              aria-label="Posición de reproducción"
              min={0}
              max={Math.max(1, Math.round(activeDockDurSec))}
              step={0.1}
              value={Number(
                Math.min(activeDockDurSec, Math.round(liveDockPosSec * 10) / 10).toFixed(1)
              )}
              onChange={(e) => {
                const next = Number(e.target.value);
                const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
                manualSeekAtMsRef.current = now;
                dockExtrapRef.current = {
                  lastRawPos: next,
                  lastWallMs: now,
                  smoothedPos: next,
                  trackId: currentTrack.id,
                };
                dockRecedeRef.current = null;
                setIsDockReceding(false);
                const pct = Math.max(0, Math.min(100, (next / activeDockDurSec) * 100));
                lastRenderedPctRef.current = pct;
                applyDockFillTransform(pct);
                const txt = formatDurationSec(next);
                if (dockTimeRef.current) dockTimeRef.current.textContent = txt;
                setSmoothDockPosSec(next);
                seekTo(next);
              }}
              className="sr-only"
            />
          )}

          {/* Left: Unified GPU 3D Track Prism (Cover + Title + Explicit + Artists + Heart) */}
          <div className="pointer-events-none relative z-10 flex min-w-0 items-center">
            {crossfadePairActive && outgoingTransitionTrack && incomingTransitionTrack && !reducedMotionPref ? (
              <div
                key={`dock-prism-${outgoingTransitionTrack.id}-${incomingTransitionTrack.id}`}
                data-testid="dock-prism-viewport"
                className="pm-dock-prism-viewport pointer-events-auto relative -ml-2.5 -my-[2px] inline-grid max-w-[min(100%,388px)] items-center"
              >
                {/* Invisible sizers force the shared prism width to match the LONGER track + symmetrical margins */}
                {[outgoingTransitionTrack, incomingTransitionTrack].map((sizerTrack, sIdx) => (
                  <div
                    key={`sizer-${sIdx}-${sizerTrack.id}`}
                    aria-hidden="true"
                    className="pointer-events-none invisible col-start-1 row-start-1 flex h-[56px] select-none items-center gap-3 px-2.5 py-1.5"
                  >
                    <div className="h-11 w-11 shrink-0" />
                    <div className="min-w-0 max-w-[200px] xl:max-w-[240px]">
                      <div className="truncate text-[14px] font-semibold leading-[1.15]">
                        {sizerTrack.title}
                      </div>
                      <div className="mt-[2px] flex items-center gap-1.5 truncate text-[12px] leading-[1.2]">
                        {sizerTrack.isExplicit && <span className="inline-block h-[14px] w-[14px] shrink-0" />}
                        <span className="truncate">
                          {sizerTrack.artists.map((a) => a.name).join(', ')}
                        </span>
                      </div>
                    </div>
                    <span className="inline-block h-8 w-8 shrink-0" />
                  </div>
                ))}

                <div
                  className="pm-cube-prism col-start-1 row-start-1 h-[56px] w-full"
                  style={{
                    animation: `pmDockPrismRoll ${cfAnimDurationSec}s cubic-bezier(0.32, 0.05, 0.22, 1) forwards`,
                  }}
                >
                  {[
                    { trackItem: outgoingTransitionTrack, faceClass: 'pm-dock-face-front', isIncoming: false },
                    { trackItem: incomingTransitionTrack, faceClass: 'pm-dock-face-top', isIncoming: true },
                  ].map(({ trackItem, faceClass, isIncoming }) => {
                    const faceLiked = likedTracks.some((l) => l.trackId === trackItem.id);
                    return (
                      <div
                        key={faceClass}
                        className={`${faceClass} flex h-[56px] w-full items-center overflow-hidden`}
                      >
                        <div className="relative flex h-full w-full items-center gap-3 rounded-[14px] px-2.5 py-1.5">
                          <button
                            type="button"
                            aria-label="Abrir reproductor a pantalla completa"
                            onClick={() => setNowPlayingOpen(true)}
                            className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[10px] shadow-md"
                          >
                            <TrackArtwork
                              trackId={trackItem.id}
                              src={trackItem.thumbnailUrl}
                              title={trackItem.title}
                              artistName={trackItem.artists[0]?.name}
                              artistId={trackItem.artists[0]?.id}
                              alt={trackItem.title}
                              variant="mini"
                              draggable={false}
                              imgClassName="pointer-events-none h-full w-full select-none object-cover"
                            />
                          </button>
                          <div className="min-w-0 flex-1 max-w-[200px] xl:max-w-[240px]">
                            <div className="flex h-[17px] items-center">
                              <div className="block max-w-full truncate text-left text-[14px] font-semibold leading-[1.15] pm-text-primary">
                                {trackItem.title}
                              </div>
                            </div>
                            <div className="mt-[2px] flex h-[15px] items-center gap-1.5 truncate">
                              {trackItem.isExplicit && (
                                <span
                                  aria-label="Explícita"
                                  className="inline-flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[3px] bg-[var(--pm-text-secondary)]/20 text-[9px] font-extrabold leading-none pm-text-secondary"
                                >
                                  E
                                </span>
                              )}
                              <div className="flex min-w-0 items-center truncate text-[12px] leading-[1.2] pm-text-secondary">
                                {trackItem.artists.map((a) => a.name).join(', ')}
                              </div>
                            </div>
                          </div>
                          {!isIncoming ? (
                            <span
                              aria-hidden="true"
                              className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                                faceLiked ? 'text-rose-500' : 'pm-text-secondary'
                              } pm-dock-heart-out`}
                            >
                              <LiquidHeartIcon liked={faceLiked} className="h-4 w-4" />
                            </span>
                          ) : (
                            <span aria-hidden="true" className="inline-block h-8 w-8 shrink-0" />
                          )}
                          {isIncoming ? (
                            <span
                              aria-hidden="true"
                              className="pm-cube-light-in absolute inset-0 rounded-[14px]"
                              style={{ animationDuration: `${cfAnimDurationSec}s` }}
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="pm-cube-shade-out absolute inset-0 rounded-[14px]"
                              style={{ animationDuration: `${cfAnimDurationSec}s` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
            <div
              draggable
              onDragStart={(e) => setDraggedTrack(e, currentTrack)}
              onDragEnd={() => clearDraggedTrack()}
              className="pm-dock-interactive pointer-events-auto inline-flex h-[48px] min-w-0 max-w-full cursor-grab items-center gap-2.5 active:cursor-grabbing"
            >
              <button
                type="button"
                aria-label="Abrir reproductor a pantalla completa"
                onClick={() => setNowPlayingOpen(true)}
                className="group relative h-[46px] w-[46px] shrink-0 overflow-hidden rounded-[8px] shadow-md"
              >
                <TrackArtwork
                  trackId={currentTrack.id}
                  src={currentTrack.thumbnailUrl}
                  title={currentTrack.title}
                  artistName={currentTrack.artists[0]?.name}
                  artistId={currentTrack.artists[0]?.id}
                  alt={currentTrack.title}
                  variant="mini"
                  draggable={false}
                  imgClassName="pointer-events-none h-full w-full select-none object-cover transition-transform duration-200 group-hover:scale-105"
                />
                {playerBarStyle === 'minimal-wave' && isPlaying && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1 bottom-1 flex h-4 items-end gap-[2px] rounded bg-black/65 px-1 py-0.5"
                  >
                    <span
                      className="pm-eq-bar w-[2px] rounded-full bg-white"
                      style={{ height: '70%', animationDelay: '0ms' }}
                    />
                    <span
                      className="pm-eq-bar w-[2px] rounded-full bg-white"
                      style={{ height: '100%', animationDelay: '160ms' }}
                    />
                    <span
                      className="pm-eq-bar w-[2px] rounded-full bg-white"
                      style={{ height: '55%', animationDelay: '320ms' }}
                    />
                  </span>
                )}
              </button>

              <div className="min-w-0 max-w-[205px] xl:max-w-[245px]">
                <div className="flex h-[16px] items-center">
                  <MarqueeText
                    disabled={!marqueeTextEnabled || reducedMotionPref || crossfadePairActive}
                    testId="dock-title-marquee"
                    className="w-full"
                  >
                    <button
                      type="button"
                      onClick={() => setNowPlayingOpen(true)}
                      className="pm-text-btn block text-left text-[13.5px] font-bold leading-[1.15] pm-text-primary hover:underline"
                    >
                      {currentTrack.title}
                    </button>
                  </MarqueeText>
                </div>
                <div className="mt-[1px] flex h-[15px] items-center gap-1.5">
                  {currentTrack.isExplicit && (
                    <span
                      aria-label="Explícita"
                      className="inline-flex h-[13px] w-[13px] shrink-0 items-center justify-center rounded-[3px] bg-[var(--pm-text-secondary)]/20 text-[8.5px] font-extrabold leading-none pm-text-secondary"
                    >
                      E
                    </span>
                  )}
                  <MarqueeText
                    disabled={!marqueeTextEnabled || reducedMotionPref || crossfadePairActive}
                    testId="dock-artist-marquee"
                    className="min-w-0 flex-1 text-[11.5px] leading-[1.2] pm-text-secondary"
                  >
                    <ArtistLinks
                      artists={currentTrack.artists}
                      className="inline-flex whitespace-nowrap !py-0 !leading-[1.2]"
                      linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                    />
                  </MarqueeText>
                </div>
              </div>

              <button
                type="button"
                aria-label={isLiked ? 'Quitar de Me gusta' : 'Añadir a Me gusta'}
                aria-pressed={isLiked}
                onClick={() => {
                  if (!isLiked) triggerHeartBurst();
                  void toggleLike(currentTrack);
                }}
                className={`pm-icon-btn pm-pressable relative inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-visible ${
                  heartBurst && !reducedMotionPref ? 'pm-heart-burst-epic' : ''
                } ${
                  dockHeartPhase === 'fading-in' && !reducedMotionPref ? 'pm-dock-heart-in' : ''
                } ${
                  isLiked ? '!text-rose-500' : ''
                }`}
              >
                <LiquidHeartIcon liked={isLiked} className="h-4 w-4" />
                {isLiked &&
                  dockHeartBurstKey > 0 &&
                  !reducedMotionPref &&
                  [
                    { sx: '0px', sy: '-17px', c: '#FB7185' },
                    { sx: '15px', sy: '-9px', c: '#F9A8D4' },
                    { sx: '15px', sy: '9px', c: '#FDE047' },
                    { sx: '0px', sy: '17px', c: '#FB7185' },
                    { sx: '-15px', sy: '9px', c: '#F9A8D4' },
                    { sx: '-15px', sy: '-9px', c: '#FDE047' },
                  ].map((sp, spIdx) => (
                    <span
                      key={`dock-sp-${dockHeartBurstKey}-${spIdx}`}
                      aria-hidden="true"
                      className="pm-sparkle-dot pointer-events-none absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full"
                      style={
                        {
                          backgroundColor: sp.c,
                          '--sx': sp.sx,
                          '--sy': sp.sy,
                        } as React.CSSProperties
                      }
                    />
                  ))}
              </button>
            </div>
            )}
          </div>

          {/* Center: Symmetrical Clean Transport [Shuffle · Prev · Play · Next · Repeat] + Centered Timeline/Time */}
          <div className="pointer-events-none relative z-10 flex min-w-0 w-full flex-col items-center justify-center gap-1 justify-self-center">
            <div className="pm-dock-interactive pointer-events-auto inline-flex items-center justify-center gap-1 sm:gap-2 lg:gap-3">
              <button
                type="button"
                disabled={isGuestInJam}
                title={isGuestInJam ? 'Solo el jefe de la Jam controla la reproducción' : undefined}
                aria-label={
                  shuffleEnabled
                    ? 'Desactivar reproducción aleatoria'
                    : 'Activar reproducción aleatoria'
                }
                aria-pressed={shuffleEnabled}
                onClick={() => {
                  triggerDockTransportAnim('shuffle');
                  toggleShuffle();
                }}
                className={`pm-icon-btn pm-pressable relative hidden min-[700px]:inline-flex h-8 w-8 items-center justify-center overflow-visible ${
                  isGuestInJam ? 'cursor-not-allowed opacity-40' : ''
                } ${
                  shuffleEnabled ? '!text-[var(--pm-text-primary)]' : ''
                }`}
              >
                <AnimatedShuffleIcon
                  className="h-4 w-4"
                  animate={dockTransportAnim === 'shuffle' && !reducedMotionPref}
                />
                {shuffleEnabled && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0.5 h-1 w-1 rounded-full"
                    style={{ backgroundColor: 'var(--pm-accent-primary)' }}
                  />
                )}
              </button>

              <button
                type="button"
                disabled={lockGuestPlayback}
                title={lockGuestPlayback ? 'Solo el jefe de la Jam controla la reproducción' : undefined}
                aria-label="Anterior"
                onClick={() => {
                  triggerDockTransportAnim('prev');
                  void prevTrack();
                }}
                className={`pm-icon-btn pm-pressable relative inline-flex h-10 w-10 items-center justify-center overflow-visible !text-[var(--pm-text-primary)] ${
                  lockGuestPlayback ? 'cursor-not-allowed opacity-40' : 'active:scale-90'
                }`}
              >
                <AnimatedSkipBackIcon
                  className="h-[21px] w-[21px]"
                  animate={dockTransportAnim === 'prev' && !reducedMotionPref}
                />
              </button>

              <button
                type="button"
                disabled={lockGuestPlayback}
                title={lockGuestPlayback ? 'Solo el jefe de la Jam controla la reproducción' : undefined}
                data-testid="dock-play-btn"
                aria-label={showBuffering ? 'Cargando canción' : isPlaying ? 'Pausar' : 'Reproducir'}
                onClick={() => {
                  triggerDockTransportAnim('play');
                  void togglePlayPause();
                }}
                className={`pm-btn-primary pm-pressable relative flex h-[42px] w-[42px] items-center justify-center overflow-visible rounded-full shadow-lg transition-transform duration-200 ${
                  lockGuestPlayback ? 'cursor-not-allowed opacity-45' : 'hover:scale-105 active:scale-90'
                }`}
              >
                {showBuffering ? (
                  <Loader2 data-testid="dock-play-loader" className="h-5 w-5 animate-spin" />
                ) : (
                  <>
                    <RoundedPauseIcon
                      className={`absolute h-[22px] w-[22px] transition-all duration-200 ease-out ${
                        isPlaying
                          ? 'scale-100 rotate-0 opacity-100 blur-0'
                          : 'scale-50 rotate-90 opacity-0 blur-[1px]'
                      }`}
                    />
                    <RoundedPlayIcon
                      className={`absolute h-[22px] w-[22px] translate-x-[1px] transition-all duration-200 ease-out ${
                        !isPlaying
                          ? 'scale-100 rotate-0 opacity-100 blur-0'
                          : 'scale-50 -rotate-90 opacity-0 blur-[1px]'
                      }`}
                    />
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={lockGuestPlayback}
                title={lockGuestPlayback ? 'Solo el jefe de la Jam controla la reproducción' : undefined}
                aria-label="Siguiente"
                onClick={() => {
                  triggerDockTransportAnim('next');
                  void nextTrack();
                }}
                className={`pm-icon-btn pm-pressable relative inline-flex h-10 w-10 items-center justify-center overflow-visible !text-[var(--pm-text-primary)] ${
                  lockGuestPlayback ? 'cursor-not-allowed opacity-40' : 'active:scale-90'
                }`}
              >
                <AnimatedSkipForwardIcon
                  className="h-[21px] w-[21px]"
                  animate={dockTransportAnim === 'next' && !reducedMotionPref}
                />
              </button>

              <button
                type="button"
                disabled={isGuestInJam}
                title={isGuestInJam ? 'Solo el jefe de la Jam controla la reproducción' : undefined}
                aria-label={repeatLabel}
                aria-pressed={repeatMode !== 'off'}
                onClick={() => {
                  triggerDockTransportAnim('repeat');
                  cycleRepeatMode();
                }}
                className={`pm-icon-btn pm-pressable relative hidden min-[700px]:inline-flex h-8 w-8 items-center justify-center ${
                  isGuestInJam ? 'cursor-not-allowed opacity-40' : ''
                } ${
                  repeatMode !== 'off' ? '!text-[var(--pm-text-primary)]' : ''
                }`}
              >
                <span
                  className={`inline-flex ${
                    dockTransportAnim === 'repeat' && !reducedMotionPref
                      ? 'pm-repeat-spin-epic'
                      : ''
                  }`}
                >
                  {repeatMode === 'one' ? (
                    <Repeat1 className="h-4 w-4" />
                  ) : (
                    <Repeat className="h-4 w-4" />
                  )}
                </span>
                {repeatMode !== 'off' && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0.5 h-1 w-1 rounded-full"
                    style={{ backgroundColor: 'var(--pm-accent-primary)' }}
                  />
                )}
              </button>
              {lockGuestPlayback && (
                <span
                  title="Solo el jefe de la Jam controla la reproducción"
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold pm-text-secondary"
                >
                  <Lock className="h-2.5 w-2.5" /> Jam
                </span>
              )}
            </div>

            {playerBarStyle === 'classic-center' ? (
              <div className="pm-dock-interactive pointer-events-auto hidden w-full max-w-[500px] items-center gap-2.5 min-[700px]:flex">
                <span
                  ref={classicTimeRef}
                  className="tabular-nums w-9 shrink-0 select-none text-right text-[11px] font-medium pm-text-tertiary"
                >
                  {formatDurationSec(liveDockPosSec)}
                </span>
                <div className="group relative flex flex-1 items-center">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-1/2 h-[4px] -translate-y-1/2 overflow-hidden rounded-full bg-[var(--pm-slider-track)] transition-[height] duration-150 group-hover:h-[5px]"
                  >
                    <div
                      ref={classicFillRef}
                      className="h-full w-full rounded-full will-change-transform"
                      style={{
                        transform: `translate3d(${(activeFillPct - 100).toFixed(4)}%, 0, 0)`,
                        backgroundColor:
                          'color-mix(in srgb, var(--pm-ambient-1) 62%, var(--pm-accent-primary))',
                      }}
                    />
                  </div>
                  {unplayedDockCueStartPct !== null && unplayedDockCueWidthPct > 0 && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-purple-500/75"
                      style={{
                        left: `${unplayedDockCueStartPct}%`,
                        width: `${unplayedDockCueWidthPct}%`,
                      }}
                    />
                  )}
                  <input
                    ref={classicRangeRef}
                    type="range"
                    role="slider"
                    aria-label="Posición de reproducción"
                    disabled={lockGuestPlayback}
                    min={0}
                    max={Math.max(1, Math.round(activeDockDurSec))}
                    step={0.1}
                    value={Number(
                      Math.min(activeDockDurSec, Math.round(liveDockPosSec * 10) / 10).toFixed(1)
                    )}
                    onPointerDown={() => {
                      if (!lockGuestPlayback) classicScrubbingRef.current = true;
                    }}
                    onTouchStart={() => {
                      if (!lockGuestPlayback) classicScrubbingRef.current = true;
                    }}
                    onChange={(e) => {
                      if (lockGuestPlayback) return;
                      const next = Number(e.target.value);
                      const pct = Math.max(0, Math.min(100, (next / activeDockDurSec) * 100));
                      lastRenderedPctRef.current = pct;
                      applyDockFillTransform(pct);
                      if (classicTimeRef.current) {
                        classicTimeRef.current.textContent = formatDurationSec(next);
                      }
                      classicPreviewSecRef.current = next;
                      if (!classicScrubbingRef.current) {
                        commitDockSeekSec(next);
                      }
                    }}
                    onPointerUp={() => {
                      if (classicScrubbingRef.current) {
                        classicScrubbingRef.current = false;
                        const pending = classicPreviewSecRef.current;
                        classicPreviewSecRef.current = null;
                        if (pending !== null) commitDockSeekSec(pending);
                      }
                    }}
                    onTouchEnd={() => {
                      if (classicScrubbingRef.current) {
                        classicScrubbingRef.current = false;
                        const pending = classicPreviewSecRef.current;
                        classicPreviewSecRef.current = null;
                        if (pending !== null) commitDockSeekSec(pending);
                      }
                    }}
                    onBlur={() => {
                      if (classicScrubbingRef.current) {
                        classicScrubbingRef.current = false;
                        const pending = classicPreviewSecRef.current;
                        classicPreviewSecRef.current = null;
                        if (pending !== null) commitDockSeekSec(pending);
                      }
                    }}
                    className="pm-range-gpu-thumb-only relative z-10 w-full cursor-pointer"
                  />
                </div>
                <span
                  ref={classicDurRef}
                  className="tabular-nums w-9 shrink-0 select-none text-left text-[11px] font-medium pm-text-tertiary"
                >
                  {formatDurationSec(activeDockDurSec)}
                </span>
              </div>
            ) : (
              <div className="tabular-nums hidden items-center justify-center gap-2 select-none text-[11px] font-medium pm-text-tertiary min-[700px]:flex">
                <span ref={dockTimeRef}>{formatDurationSec(liveDockPosSec)}</span>
                <span aria-hidden="true" className="opacity-50">
                  ·
                </span>
                <span ref={dockDurRef}>{formatDurationSec(activeDockDurSec)}</span>
              </div>
            )}
          </div>

          {/* Right: Compact Floating Island Menu OR Full Utility Capsule */}
          <div className="pointer-events-none relative z-10 flex items-center justify-end">
            {playerBarStyle === 'floating-island' ? (
              <div
                ref={islandMenuRef}
                className="pm-dock-interactive pm-dock-cluster pointer-events-auto relative flex items-center gap-0.5 sm:gap-1 rounded-full px-1.5 sm:px-2 py-1"
              >
                <VolumeHoverPopover
                  volume={volume}
                  onChangeVolume={setVolume}
                  onToggleMute={toggleMute}
                  inlineBreakpoint="sm"
                />

                <button
                  type="button"
                  data-testid="island-effects-btn"
                  aria-label="Efectos y controles"
                  aria-expanded={islandMenuOpen}
                  onClick={() => setIslandMenuOpen((v) => !v)}
                  className={`pm-icon-btn pm-pressable relative inline-flex h-8 w-8 items-center justify-center ${
                    islandMenuOpen || eqSheetOpen || Boolean(remoteControlledDeviceId)
                      ? '!text-[var(--pm-text-primary)]'
                      : ''
                  }`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                  {(eqSheetOpen || Boolean(remoteControlledDeviceId)) && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0.5 h-[3px] w-[3px] rounded-full"
                      style={{
                        backgroundColor: remoteControlledDeviceId
                          ? '#34D399'
                          : 'var(--pm-accent-primary)',
                      }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  aria-label="Expandir reproductor"
                  onClick={() => setNowPlayingOpen(true)}
                  className="pm-icon-btn pm-pressable inline-flex h-8 w-8 items-center justify-center"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>

                {islandMenuOpen && (
                  <div
                    data-testid="island-effects-menu"
                    role="menu"
                    aria-label="Efectos y herramientas de reproducción"
                    className="pm-glass-frosted-neutral pm-hud-dark pm-menu-pop pm-dock-interactive pointer-events-auto absolute right-0 bottom-[calc(100%+14px)] z-50 w-[264px] rounded-[22px] border border-white/[0.14] p-2.5 shadow-[0_24px_64px_rgba(0,0,0,0.78)]"
                  >
                    <div className="mb-2 flex items-center justify-between px-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider pm-text-tertiary">
                        Efectos y controles
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="island-effect-eq"
                        onClick={() => {
                          setIslandMenuOpen(false);
                          setEqSheetOpen(!eqSheetOpen);
                        }}
                        className={`pm-pressable flex flex-col items-start gap-1 rounded-[14px] px-3 py-2.5 text-left transition-colors ${
                          eqSheetOpen
                            ? 'bg-white/[0.16] pm-text-primary ring-1 ring-white/25'
                            : 'bg-white/[0.06] pm-text-secondary hover:bg-white/[0.12] hover:text-[var(--pm-text-primary)]'
                        }`}
                      >
                        <Sliders className="h-4 w-4" />
                        <span className="text-[12px] font-semibold pm-text-primary">Ecualizador</span>
                        <span className="text-[10px] pm-text-tertiary">Audio &amp; Crossfade</span>
                      </button>

                      <button
                        type="button"
                        data-testid="island-effect-lyrics"
                        onClick={() => {
                          setIslandMenuOpen(false);
                          setNowPlayingOpen(true);
                          setNowPlayingTab('Letras');
                        }}
                        className="pm-pressable flex flex-col items-start gap-1 rounded-[14px] bg-white/[0.06] px-3 py-2.5 text-left pm-text-secondary transition-colors hover:bg-white/[0.12] hover:text-[var(--pm-text-primary)]"
                      >
                        <Mic2 className="h-4 w-4" />
                        <span className="text-[12px] font-semibold pm-text-primary">Letras</span>
                        <span className="text-[10px] pm-text-tertiary">Sincronizadas</span>
                      </button>

                      <button
                        type="button"
                        data-testid="island-effect-connect"
                        onClick={() => {
                          setIslandMenuOpen(false);
                          setDevicesSheetOpen(true);
                        }}
                        className={`pm-pressable flex flex-col items-start gap-1 rounded-[14px] px-3 py-2.5 text-left transition-colors ${
                          remoteControlledDeviceId
                            ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/35'
                            : 'bg-white/[0.06] pm-text-secondary hover:bg-white/[0.12] hover:text-[var(--pm-text-primary)]'
                        }`}
                      >
                        <Wifi
                          className={`h-4 w-4 ${
                            remoteControlledDeviceId || onlineDevices.length > 1
                              ? 'text-emerald-400'
                              : ''
                          }`}
                        />
                        <span className="text-[12px] font-semibold pm-text-primary">Conectar</span>
                        <span className="truncate max-w-full text-[10px] pm-text-tertiary">
                          {remoteDeviceSnapshot?.deviceName ?? 'Dispositivos'}
                        </span>
                      </button>
                    </div>

                    <div className="mt-2 flex items-center justify-around border-t border-white/[0.08] pt-2">
                      <button
                        type="button"
                        data-testid="island-effect-queue"
                        onClick={() => {
                          setIslandMenuOpen(false);
                          setRightPanelOpen(!rightPanelOpen);
                        }}
                        className="pm-pressable flex items-center justify-center gap-1.5 bg-transparent px-2 py-1 text-[11px] font-semibold pm-text-secondary transition-colors hover:text-[var(--pm-text-primary)]"
                      >
                        {rightPanelOpen ? (
                          <PanelRightClose className="h-3.5 w-3.5" />
                        ) : (
                          <PanelRightOpen className="h-3.5 w-3.5" />
                        )}
                        <span>{rightPanelOpen ? 'Ocultar cola' : 'Ver cola'}</span>
                      </button>
                      <span aria-hidden="true" className="h-3.5 w-px bg-white/10" />
                      <button
                        type="button"
                        onClick={() => {
                          setIslandMenuOpen(false);
                          setNowPlayingOpen(true);
                        }}
                        className="pm-pressable flex items-center justify-center gap-1.5 bg-transparent px-2 py-1 text-[11px] font-semibold pm-text-secondary transition-colors hover:text-[var(--pm-text-primary)]"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                        <span>Expandir</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
            <div className="pm-dock-interactive pm-dock-cluster pointer-events-auto flex shrink-0 items-center gap-1 lg:gap-1.5 rounded-full px-1 lg:px-2 py-1">
              <span className="hidden min-[980px]:inline-flex">
                <AudioQualityBadge quality={currentAudioQuality} compact align="right" />
              </span>
              <button
                type="button"
                data-testid="dock-eq-btn"
                title="Estudio de audio y EQ"
                aria-label="Estudio de audio y ecualizador"
                aria-pressed={eqSheetOpen || djPopoverOpen}
                onClick={() => setEqSheetOpen(!(eqSheetOpen || djPopoverOpen))}
                className={`pm-icon-btn pm-pressable relative inline-flex h-8 w-8 items-center justify-center rounded-[10px] ${
                  eqSheetOpen || djPopoverOpen ? '!bg-white/[0.14] !text-[var(--pm-text-primary)]' : ''
                }`}
              >
                <SlidersHorizontal className="h-[16px] w-[16px]" />
              </button>

              <button
                type="button"
                data-testid="dock-connect-btn"
                aria-label="Dispositivos conectados (pMusic Connect)"
                aria-pressed={devicesSheetOpen || Boolean(remoteControlledDeviceId)}
                onClick={() => setDevicesSheetOpen(!devicesSheetOpen)}
                className={`pm-icon-btn pm-pressable relative hidden h-8 w-8 items-center justify-center gap-1.5 rounded-[10px] text-[11px] font-bold min-[980px]:inline-flex xl:w-auto xl:px-1.5 ${
                  remoteControlledDeviceId || onlineDevices.length > 1
                    ? '!text-emerald-400'
                    : ''
                }`}
              >
                <Wifi className="h-[16px] w-[16px]" />
                {remoteControlledDeviceId && (
                  <span className="hidden max-w-[110px] truncate xl:inline">
                    {remoteDeviceSnapshot?.deviceName ?? 'Conectado'}
                  </span>
                )}
                {remoteControlledDeviceId && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0.5 h-[3px] w-[3px] rounded-full bg-emerald-400"
                  />
                )}
              </button>

              <button
                type="button"
                aria-label="Letras sincronizadas"
                onClick={() => {
                  setNowPlayingOpen(true);
                  setNowPlayingTab('Letras');
                }}
                className="pm-icon-btn pm-pressable hidden h-8 w-8 items-center justify-center rounded-[10px] min-[980px]:inline-flex"
              >
                <Mic2 className="h-[16px] w-[16px]" />
              </button>

              <VolumeHoverPopover
                volume={volume}
                onChangeVolume={setVolume}
                onToggleMute={toggleMute}
                inlineBreakpoint="lg"
              />

              <button
                type="button"
                aria-label="Expandir reproductor"
                onClick={() => setNowPlayingOpen(true)}
                className="pm-icon-btn pm-pressable inline-flex h-8 w-8 items-center justify-center rounded-[10px]"
              >
                <Maximize2 className="h-[15px] w-[15px]" />
              </button>

              <button
                type="button"
                aria-label={
                  rightPanelOpen ? 'Ocultar panel de cola' : 'Mostrar panel de cola'
                }
                onClick={() => setRightPanelOpen(!rightPanelOpen)}
                className={`pm-icon-btn pm-pressable hidden h-8 w-8 items-center justify-center rounded-[10px] min-[1140px]:inline-flex ${
                  rightPanelOpen ? '!text-[var(--pm-text-primary)]' : ''
                }`}
              >
                {rightPanelOpen ? (
                  <PanelRightClose className="h-[16px] w-[16px]" />
                ) : (
                  <PanelRightOpen className="h-[16px] w-[16px]" />
                )}
              </button>
            </div>
            )}
          </div>
        </footer>
      )}

      {/* Mobile Floating Mini-Player + Floating Tab Glass Capsule (< 768px) */}
      {isMobileViewport && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-40 bg-gradient-to-t from-[#070709] via-[#070709]/85 to-transparent"
          />
          <div
            data-testid="mobile-mini-player"
            onTouchStart={(e) => {
              const t = e.touches[0];
              if (t) handleMiniPlayerSwipeStart(t.clientX);
            }}
            onTouchEnd={(e) => {
              const t = e.changedTouches[0];
              if (t) handleMiniPlayerSwipeEnd(t.clientX);
            }}
            onPointerDown={(e) => handleMiniPlayerSwipeStart(e.clientX)}
            onPointerUp={(e) => handleMiniPlayerSwipeEnd(e.clientX)}
            className={`pm-glass-regular fixed inset-x-3 bottom-[calc(5.25rem+var(--pm-safe-bottom,env(safe-area-inset-bottom)))] z-40 overflow-hidden rounded-[18px] px-3 py-2 ${nowPlayingOpen ? 'pm-behind-nowplaying' : ''}`}
          >
            {remoteControlledDeviceId && (
              <button
                type="button"
                onClick={() => setDevicesSheetOpen(true)}
                className="mb-1.5 flex w-full items-center justify-between gap-2 rounded-xl bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-400"
              >
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                  <Wifi className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    Escuchando en {remoteDeviceSnapshot?.deviceName ?? 'otro dispositivo'}
                  </span>
                </span>
                <span className="shrink-0 text-[10px] opacity-80">Controlar</span>
              </button>
            )}
            <div className="flex items-center justify-between gap-2">
              {crossfadePairActive && outgoingTransitionTrack && incomingTransitionTrack && !reducedMotionPref ? (
                <div
                  key={`m-dock-prism-${outgoingTransitionTrack.id}-${incomingTransitionTrack.id}`}
                  className="pm-dock-prism-viewport relative min-w-0 flex-1"
                >
                  <div
                    className="pm-cube-prism"
                    style={{
                      animation: `pmDockPrismRoll ${cfAnimDurationSec}s cubic-bezier(0.32, 0.05, 0.22, 1) forwards`,
                    }}
                  >
                    {[
                      { trackItem: outgoingTransitionTrack, faceClass: 'pm-dock-face-front', isIncoming: false },
                      { trackItem: incomingTransitionTrack, faceClass: 'pm-dock-face-top', isIncoming: true },
                    ].map(({ trackItem, faceClass, isIncoming }) => {
                      const faceLiked = likedTracks.some((l) => l.trackId === trackItem.id);
                      return (
                        <div
                          key={faceClass}
                          className={`${faceClass} flex h-[52px] w-full items-center justify-between gap-2 overflow-hidden`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <button
                              type="button"
                              aria-label="Abrir reproductor Reproduciendo ahora"
                              onClick={() => setNowPlayingOpen(true)}
                              className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[8px] shadow-sm"
                            >
                              <TrackArtwork
                                trackId={trackItem.id}
                                src={trackItem.thumbnailUrl}
                                title={trackItem.title}
                                artistName={trackItem.artists[0]?.name}
                                artistId={trackItem.artists[0]?.id}
                                alt={trackItem.title}
                                variant="mini"
                                imgClassName="h-full w-full object-cover"
                              />
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="flex h-[17px] items-center">
                                <div className="block max-w-full truncate text-left text-[14px] font-semibold leading-[1.15] pm-text-primary">
                                  {trackItem.title}
                                </div>
                              </div>
                              <div className="mt-[2px] flex h-[15px] items-center truncate text-xs leading-[1.2] pm-text-secondary">
                                {trackItem.artists.map((a) => a.name).join(', ')}
                              </div>
                            </div>
                          </div>
                          {!isIncoming && (
                            <span
                              aria-hidden="true"
                              className={`flex h-10 w-10 shrink-0 items-center justify-center bg-transparent ${
                                faceLiked ? 'text-rose-500' : 'pm-text-secondary'
                              } pm-dock-heart-out`}
                            >
                              <LiquidHeartIcon liked={faceLiked} className="h-4 w-4" />
                            </span>
                          )}
                          {isIncoming ? (
                            <span
                              aria-hidden="true"
                              className="pm-cube-light-in absolute inset-0 rounded-[12px]"
                              style={{ animationDuration: `${cfAnimDurationSec}s` }}
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="pm-cube-shade-out absolute inset-0 rounded-[12px]"
                              style={{ animationDuration: `${cfAnimDurationSec}s` }}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <button
                      type="button"
                      aria-label="Abrir reproductor Reproduciendo ahora"
                      onClick={() => setNowPlayingOpen(true)}
                      className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[8px] shadow-sm"
                    >
                      <TrackArtwork
                        trackId={currentTrack.id}
                        src={currentTrack.thumbnailUrl}
                        title={currentTrack.title}
                        artistName={currentTrack.artists[0]?.name}
                        artistId={currentTrack.artists[0]?.id}
                        alt={currentTrack.title}
                        variant="mini"
                        imgClassName="h-full w-full object-cover"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex h-[17px] items-center">
                        <MarqueeText
                          disabled={!marqueeTextEnabled || reducedMotionPref || crossfadePairActive}
                          testId="mini-title-marquee"
                          className="w-full"
                        >
                          <button
                            type="button"
                            onClick={() => setNowPlayingOpen(true)}
                            className="block text-left text-[14px] font-semibold leading-[1.15] pm-text-primary hover:underline"
                          >
                            {currentTrack.title}
                          </button>
                        </MarqueeText>
                      </div>
                      <MarqueeText
                        disabled={!marqueeTextEnabled || reducedMotionPref || crossfadePairActive}
                        testId="mini-artist-marquee"
                        className="mt-[2px] h-[15px] w-full text-xs leading-[1.2] pm-text-secondary"
                      >
                        <ArtistLinks
                          artists={currentTrack.artists}
                          className="inline-flex whitespace-nowrap !py-0 !leading-[1.2]"
                          linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                        />
                      </MarqueeText>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={isLiked ? 'Quitar de Me gusta' : 'Añadir a Me gusta'}
                    onClick={() => void toggleLike(currentTrack)}
                    className={`pm-icon-btn pm-pressable flex h-10 w-10 shrink-0 items-center justify-center ${
                      dockHeartPhase === 'fading-in' && !reducedMotionPref ? 'pm-dock-heart-in' : ''
                    } ${
                      isLiked ? '!text-rose-500' : ''
                    }`}
                  >
                    <LiquidHeartIcon liked={isLiked} className="h-4 w-4" />
                  </button>
                </>
              )}

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={isGuestInJam}
                  data-testid="mobile-play-btn"
                  aria-label={showBuffering ? 'Cargando canción' : isPlaying ? 'Pausar' : 'Reproducir'}
                  onClick={() => void togglePlayPause()}
                  className={`pm-btn-primary pm-pressable relative flex h-10 w-10 items-center justify-center overflow-visible rounded-full shadow-md ${
                    isGuestInJam ? 'cursor-not-allowed opacity-45' : ''
                  }`}
                >
                  {showBuffering ? (
                    <Loader2 data-testid="mobile-play-loader" className="h-4.5 w-4.5 animate-spin" />
                  ) : (
                    <>
                      <RoundedPauseIcon
                        className={`absolute h-[22px] w-[22px] transition-all duration-200 ease-out ${
                          isPlaying
                            ? 'scale-100 rotate-0 opacity-100 blur-0'
                            : 'scale-50 rotate-90 opacity-0 blur-[1px]'
                        }`}
                      />
                      <RoundedPlayIcon
                        className={`absolute h-[22px] w-[22px] translate-x-[1px] transition-all duration-200 ease-out ${
                          !isPlaying
                            ? 'scale-100 rotate-0 opacity-100 blur-0'
                            : 'scale-50 -rotate-90 opacity-0 blur-[1px]'
                        }`}
                      />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isGuestInJam}
                  aria-label="Siguiente canción"
                  onClick={() => {
                    triggerDockTransportAnim('next');
                    void nextTrack();
                  }}
                  className={`pm-pressable relative flex h-10 w-10 items-center justify-center overflow-visible rounded-full pm-text-primary ${
                    isGuestInJam ? 'cursor-not-allowed opacity-40' : ''
                  }`}
                >
                  <AnimatedSkipForwardIcon
                    className="h-5 w-5"
                    animate={dockTransportAnim === 'next' && !reducedMotionPref}
                  />
                </button>
              </div>
            </div>

            {/* Subtle solid hairline progress track along bottom of mini-player (GPU translate3d) */}
            <MobileMiniProgressBar />
          </div>

          <nav
            role="tablist"
            aria-label="Navegación móvil"
            data-testid="mobile-tab-bar"
            className={`pm-glass-regular fixed inset-x-3 bottom-[max(0.75rem,var(--pm-safe-bottom,env(safe-area-inset-bottom)))] z-40 grid grid-cols-4 gap-1 rounded-[22px] p-1.5 ${nowPlayingOpen ? 'pm-behind-nowplaying' : ''}`}
          >
            {mobileNavTabs.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(item.id)}
                  className={`pm-pressable relative flex flex-col items-center justify-center bg-transparent py-1.5 text-xs font-bold transition-all duration-200 ${
                    active
                      ? 'pm-text-primary'
                      : 'pm-text-tertiary hover:text-[var(--pm-text-primary)]'
                  }`}
                >
                  <span className="relative inline-flex items-center justify-center">
                    {item.icon}
                    {item.id === 'Social' && Object.keys(friendActivities).length > 0 && (
                      <span
                        data-testid="mobile-social-live-friends-dot"
                        className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-black/60"
                      />
                    )}
                    {item.id === 'Social' &&
                      Object.values(unreadDmCounts).reduce((a, b) => a + b, 0) > 0 && (
                        <span
                          data-testid="mobile-social-unread-dms-dot"
                          className="absolute -left-1 -top-0.5 h-2 w-2 rounded-full bg-white ring-2 ring-black/60"
                        />
                      )}
                  </span>
                  <span className="mt-0.5 text-[11px]">{item.label}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="mt-0.5 h-[3px] w-[3px] rounded-full"
                      style={{ backgroundColor: 'var(--pm-accent-primary)' }}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </>
      )}

      {/* Overlays / Modals / Spotlight, Dock Popovers & Context Menu */}
      <SpotlightSearchModal />
      <NowPlayingSheet />
      <EqAndCrossfadeSheet />
      <DjPopover />
      <DevicesConnectSheet />
      <JamInviteModal />
      <JamJoinAudioModal />
      <ReleaseNotificationsModal />
      {carModeOpen && (
        <Suspense fallback={null}>
          <CarModeView />
        </Suspense>
      )}
      <ImportPlaylistModal />
      <CreatePlaylistModal />
      <SettingsModal />
      <MobileHubPage />
      <AuthOnboardingModal />
      {wrappedModalOpen && (
        <Suspense fallback={null}>
          <PMusicRecapModal />
        </Suspense>
      )}
      {Boolean(sharedLinkCode) && (
        <Suspense fallback={null}>
          <SharedPlaylistLinkModal
            shareCode={sharedLinkCode}
            onClose={() => {
              setSharedLinkCode(null);
              if (typeof window !== 'undefined' && window.history?.replaceState) {
                try {
                  const u = new URL(window.location.href);
                  if (u.searchParams.has('playlist')) {
                    u.searchParams.delete('playlist');
                    window.history.replaceState({}, '', `${u.pathname}${u.search}`);
                  }
                } catch {
                  // ignore
                }
              }
            }}
          />
        </Suspense>
      )}
      <TrackInfoModal />
      <AddToPlaylistModal />
      <TrackContextMenu />
      <PlaylistOptionsMenu />
      {Boolean(playlistAppearanceModal) && (
        <Suspense fallback={null}>
          <PlaylistAppearanceModal />
        </Suspense>
      )}
      <AppToast />
      {desktopUpdateBanner && (
        <div
          data-testid="desktop-update-banner"
          role="status"
          aria-live="polite"
          className="pm-liner-menu fixed bottom-24 right-5 z-[140] w-72 rounded-2xl p-3.5 shadow-2xl"
        >
          <div className="flex items-center gap-2.5">
            <PMusicLogo size={18} variant="mark" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-white">
                {desktopUpdateBanner.message}
              </p>
            </div>
            <span className="shrink-0 font-mono text-[11px] font-bold text-white/75">
              {Math.max(4, Math.min(100, Math.round(desktopUpdateBanner.percent)))}%
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-white transition-[width] duration-200"
              style={{ width: `${Math.max(4, Math.min(100, desktopUpdateBanner.percent))}%` }}
            />
          </div>
        </div>
      )}
      <FreeTrackDragOverlay />
      <TrackMarqueeSelector containerRef={mainScrollRef} />
    </div>
  );
};

export default App;
