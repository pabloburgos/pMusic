import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CheckCheck, Disc3, Loader2, Play, Radio, RefreshCw, X } from 'lucide-react';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { dedupeReleaseNotifications } from '../utils/release-notifications.ts';
import { PMusicSwitch } from './PMusicSwitch.tsx';
import { TrackArtwork } from './TrackArtwork.tsx';

function formatReleaseDateChip(iso: string): string {
  if (!iso) return 'Reciente';
  const today = new Date();
  const todayIso = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, '0')}-${String(today.getUTCDate()).padStart(2, '0')}`;
  if (iso === todayIso) return 'Hoy';
  const diffDays = Math.round(
    (Date.parse(`${todayIso}T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) / 86_400_000
  );
  if (diffDays === 1) return 'Ayer';
  if (diffDays > 1 && diffDays <= 14) return `Hace ${diffDays} días`;
  return iso;
}

export const ReleaseNotificationsModal: React.FC = React.memo(() => {
  const open = usePMusicStore((s) => s.notificationsPanelOpen);
  if (!open) return null;
  return <ReleaseNotificationsModalInner />;
});
ReleaseNotificationsModal.displayName = 'ReleaseNotificationsModal';

const ReleaseNotificationsModalInner: React.FC = () => {
  const {
    themeId,
    setNotificationsPanelOpen,
    releaseNotifications,
    releaseNotificationsEnabled,
    releaseNotificationsChecking,
    setReleaseNotificationsEnabled,
    checkNewArtistReleases,
    markReleaseNotificationRead,
    markAllReleaseNotificationsRead,
    playReleaseNotification,
    globalActiveJams,
    activeJamSession,
    authState,
    openJamJoinPrompt,
    refreshGlobalActiveJams,
  } = usePMusicStore();

  const isLight = themeId === 'nordic-light';
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [anchorPos, setAnchorPos] = useState<{ top: number; right: number }>({
    top: 56,
    right: 20,
  });

  const updateAnchorPosition = useCallback(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const desktop = window.innerWidth >= 768;
    setIsDesktop(desktop);
    if (!desktop) return;
    const trigger = document.querySelector<HTMLElement>('[data-testid="desktop-notifications-btn"]');
    const rect = trigger?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      setAnchorPos({
        top: Math.round(rect.bottom + 10),
        right: Math.max(12, Math.round(window.innerWidth - rect.right)),
      });
    } else {
      setAnchorPos({ top: 56, right: 20 });
    }
  }, []);

  useEffect(() => {
    void refreshGlobalActiveJams();
    updateAnchorPosition();
  }, [refreshGlobalActiveJams, updateAnchorPosition]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const onResize = () => updateAnchorPosition();
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (target.closest('[data-testid="desktop-notifications-btn"]')) return;
      setNotificationsPanelOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotificationsPanelOpen(false);
    };
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [setNotificationsPanelOpen, updateAnchorPosition]);

  const visibleReleaseNotifications = useMemo(
    () => dedupeReleaseNotifications(releaseNotifications),
    [releaseNotifications]
  );
  const joinableJams = globalActiveJams.filter(
    (j) => j.active && j.code !== activeJamSession?.code && j.hostUserId !== authState.userId
  );
  const unreadCount = visibleReleaseNotifications.filter((n) => !n.read).length;

  const panelBody = (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal={isDesktop ? 'false' : 'true'}
      aria-label="Novedades de tus artistas"
      data-testid="release-notifications-modal"
      data-layout={isDesktop ? 'dropdown' : 'modal'}
      style={
        isDesktop
          ? { top: `${anchorPos.top}px`, right: `${anchorPos.right}px` }
          : undefined
      }
      className={`${
        isDesktop
          ? 'pm-popover-enter fixed z-[80] flex max-h-[min(76vh,540px)] w-[min(392px,calc(100vw-24px))] origin-top-right flex-col overflow-hidden rounded-[22px]'
          : 'pm-modal-pop relative z-10 flex max-h-[84vh] w-full max-w-lg flex-col overflow-hidden rounded-[22px]'
      } ${
        isLight
          ? 'bg-[#FAF7F1]/96 text-[#1C1915] shadow-[0_22px_60px_rgba(28,25,21,0.18)] backdrop-blur-2xl'
          : 'pm-hud-dark bg-[#15151A]/96 text-white shadow-[0_24px_68px_rgba(0,0,0,0.82)] backdrop-blur-2xl'
      }`}
    >
      {/* Header (borderless pMusic style) */}
      <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] ${
              isLight ? 'bg-black/[0.06] text-[#1C1915]' : 'bg-white/[0.08] text-white'
            }`}
          >
            <Bell className="h-[18px] w-[18px]" strokeWidth={2.25} />
          </div>
          <div className="min-w-0">
            <h3 className="text-[15px] font-extrabold tracking-tight">Notificaciones</h3>
            <p className={`truncate text-[11px] ${isLight ? 'text-[#575046]' : 'text-white/60'}`}>
              {joinableJams.length > 0
                ? `${joinableJams.length} Jam${joinableJams.length === 1 ? '' : 's'} en directo`
                : unreadCount > 0
                  ? `${unreadCount} lanzamiento${unreadCount === 1 ? '' : 's'} sin leer`
                  : 'Jams en directo y estrenos'}
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-label="Cerrar notificaciones"
          onClick={() => setNotificationsPanelOpen(false)}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
            isLight
              ? 'bg-black/[0.06] text-[#575046] hover:bg-black/[0.12] hover:text-[#1C1915]'
              : 'bg-white/[0.08] text-white/75 hover:bg-white/[0.16] hover:text-white'
          }`}
        >
          <X className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>

      {/* Controls Strip */}
      <div
        className={`mx-3 mb-1 flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-3 py-2 ${
          isLight ? 'bg-black/[0.045]' : 'bg-white/[0.045]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <span className={`text-xs font-semibold ${isLight ? 'text-[#1C1915]' : 'text-white/85'}`}>
            Avisos activos
          </span>
          <PMusicSwitch
            checked={releaseNotificationsEnabled}
            onChange={() => setReleaseNotificationsEnabled(!releaseNotificationsEnabled)}
            ariaLabel="Activar avisos de nuevos lanzamientos"
            testId="notifications-modal-toggle"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={releaseNotificationsChecking}
            onClick={() => {
              void checkNewArtistReleases(true);
              void refreshGlobalActiveJams();
            }}
            className={`pm-pressable inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${
              isLight
                ? 'bg-black/[0.07] text-[#1C1915] hover:bg-black/[0.12]'
                : 'bg-white/[0.09] text-white hover:bg-white/[0.16]'
            }`}
          >
            {releaseNotificationsChecking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={2.2} />
            )}
            Buscar ahora
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => markAllReleaseNotificationsRead()}
              className={`pm-pressable inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold ${
                isLight ? 'bg-[#1C1915] text-white' : 'bg-white text-[#070709]'
              }`}
            >
              <CheckCheck className="h-3.5 w-3.5" strokeWidth={2.2} />
              Leídas
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Feed */}
      <div className="flex-1 space-y-2 overflow-y-auto px-3 pt-2 pb-3.5 pm-no-scrollbar">
        {joinableJams.length > 0 && (
          <section data-testid="notifications-live-jams-section" className="space-y-2 pb-1">
            <div className="flex items-center gap-1.5 px-1 text-[10.5px] font-bold uppercase tracking-wider text-emerald-400">
              <Radio className="h-3 w-3 animate-pulse" />
              <span>Jams activas ({joinableJams.length})</span>
            </div>
            {joinableJams.map((jam) => (
              <div
                key={`notif-jam-${jam.code}`}
                data-testid={`notifications-jam-card-${jam.code}`}
                className={`flex items-center justify-between gap-3 rounded-[16px] p-2.5 ${
                  isLight ? 'bg-emerald-500/12' : 'bg-emerald-500/[0.10]'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[11px] bg-black/40">
                    {jam.currentTrack ? (
                      <TrackArtwork
                        trackId={jam.currentTrack.id}
                        src={jam.currentTrack.thumbnailUrl}
                        title={jam.currentTrack.title}
                        artistName={jam.currentTrack.artists?.[0]?.name}
                        alt={jam.currentTrack.title}
                        variant="mini"
                        imgClassName="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-emerald-400">
                        <Radio className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
                      <span className="truncate text-[13px] font-extrabold">
                        Jam de {jam.hostName}
                      </span>
                    </div>
                    <div
                      className={`truncate text-xs ${
                        isLight ? 'text-[#575046]' : 'text-white/75'
                      }`}
                    >
                      {jam.currentTrack?.title ?? 'Cola compartida en directo'}
                    </div>
                    <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                      Código {jam.code} · {jam.queue.length} temas
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid={`notifications-jam-join-${jam.code}`}
                  onClick={() => {
                    setNotificationsPanelOpen(false);
                    openJamJoinPrompt(jam.code);
                  }}
                  className={`pm-pressable shrink-0 rounded-full px-3.5 py-1.5 text-xs font-extrabold shadow-sm hover:opacity-90 ${
                    isLight ? 'bg-[#1C1915] text-white' : 'bg-white text-[#070709]'
                  }`}
                >
                  Unirse
                </button>
              </div>
            ))}
          </section>
        )}

        {visibleReleaseNotifications.length === 0 && joinableJams.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                isLight ? 'bg-black/[0.06] text-[#575046]' : 'bg-white/[0.06] text-white/60'
              }`}
            >
              <Disc3 className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-bold">Sin estrenos ni Jams activas</div>
              <p
                className={`max-w-xs text-xs ${
                  isLight ? 'text-[#575046]' : 'text-white/60'
                }`}
              >
                Cuando alguien abra una Jam o tus artistas favoritos lancen música nueva, aparecerá aquí al instante.
              </p>
            </div>
          </div>
        ) : (
          visibleReleaseNotifications.map((item) => (
            <div
              key={item.id}
              onClick={() => markReleaseNotificationRead(item.id)}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-[16px] p-2.5 transition-colors ${
                item.read
                  ? isLight
                    ? 'bg-black/[0.035] hover:bg-black/[0.065]'
                    : 'bg-white/[0.04] hover:bg-white/[0.08]'
                  : isLight
                    ? 'bg-black/[0.08] hover:bg-black/[0.11]'
                    : 'bg-white/[0.09] hover:bg-white/[0.13]'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[12px] bg-black/40">
                  <TrackArtwork
                    trackId={item.trackId}
                    src={item.coverUrl}
                    title={item.title}
                    artistName={item.artistName}
                    artistId={item.artistId}
                    alt={item.title}
                    variant="mini"
                    imgClassName="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {!item.read && (
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          isLight ? 'bg-[#1C1915]' : 'bg-white'
                        }`}
                      />
                    )}
                    <span className="truncate text-[13px] font-extrabold">{item.title}</span>
                  </div>
                  <div
                    className={`truncate text-xs ${
                      isLight ? 'text-[#575046]' : 'text-white/72'
                    }`}
                  >
                    {item.artistName}
                  </div>
                  <div
                    className={`mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold ${
                      isLight ? 'text-[#575046]/80' : 'text-white/55'
                    }`}
                  >
                    <span
                      className={`rounded-full px-2 py-0.5 uppercase tracking-wider ${
                        isLight ? 'bg-black/[0.07] text-[#1C1915]' : 'bg-white/10 text-white/80'
                      }`}
                    >
                      {item.recordType === 'album'
                        ? 'Álbum'
                        : item.recordType === 'ep'
                          ? 'EP'
                          : 'Single'}
                    </span>
                    <span>{formatReleaseDateChip(item.releaseDate)}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                aria-label={`Reproducir ${item.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void playReleaseNotification(item);
                }}
                className={`pm-pressable inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-md hover:opacity-90 ${
                  isLight ? 'bg-[#1C1915] text-white' : 'bg-white text-[#070709]'
                }`}
              >
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;

  if (isDesktop) {
    return createPortal(panelBody, document.body);
  }

  return createPortal(
    <div className="fixed inset-0 z-[74] flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        onClick={() => setNotificationsPanelOpen(false)}
        className="pm-spotlight-backdrop absolute inset-0 bg-black/70 backdrop-blur-sm"
      />
      {panelBody}
    </div>,
    document.body
  );
};
