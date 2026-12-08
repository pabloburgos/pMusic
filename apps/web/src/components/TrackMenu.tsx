import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronRight,
  Copy,
  Disc,
  Download,
  FolderPlus,
  Heart,
  Info,
  ListPlus,
  ListStart,
  Plus,
  Radio,
  Trash2,
  User,
} from 'lucide-react';
import { usePMusicStore } from '../store/usePMusicStore.ts';

export const TrackContextMenu: React.FC = React.memo(() => {
  const open = usePMusicStore((s) => Boolean(s.trackMenu));
  if (!open) return null;
  return <TrackContextMenuInner />;
});
TrackContextMenu.displayName = 'TrackContextMenu';

const TrackContextMenuInner: React.FC = () => {
  const {
    trackMenu,
    playlists,
    likedTracks,
    offlineDownloads,
    selectedTrackIds,
    selectedTrackItems,
    queue,
    queueIndex,
    closeTrackMenu,
    playNextInQueue,
    addToQueue,
    insertTracksIntoQueueAt,
    addTrackToPlaylist,
    addTracksToPlaylistBatch,
    removeTrackFromPlaylist,
    createPlaylist,
    toggleLike,
    likeTrackIfNeeded,
    startTrackRadio,
    openArtistDetail,
    openAlbumDetail,
    downloadTrackOffline,
    removeOfflineTrack,
    setTrackInfoModalTrack,
    clearTrackSelection,
    showToast,
  } = usePMusicStore();

  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [flyoutRect, setFlyoutRect] = useState<{ top: number; left: number } | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const menuRef = useRef<HTMLDivElement | null>(null);
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  const addTriggerRef = useRef<HTMLButtonElement | null>(null);
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setShowPlaylistPicker(false);
    setFlyoutRect(null);
  }, [trackMenu]);

  useEffect(() => {
    return () => {
      if (hoverCloseTimerRef.current) clearTimeout(hoverCloseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!trackMenu || typeof window === 'undefined') return;
    const openedAt = Date.now();
    const isMobile = window.innerWidth < 768;
    const handlePointerDown = (e: MouseEvent) => {
      if (Date.now() - openedAt < 120) return;
      const targetNode = e.target as Node;
      const inMain = menuRef.current?.contains(targetNode);
      const inFlyout = flyoutRef.current?.contains(targetNode);
      if (!inMain && !inFlyout) {
        closeTrackMenu();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeTrackMenu();
      }
    };
    const handleScroll = (e: Event) => {
      if (isMobile || Date.now() - openedAt < 180) return;
      const targetNode = e.target as Node;
      if (menuRef.current?.contains(targetNode) || flyoutRef.current?.contains(targetNode)) return;
      closeTrackMenu();
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [trackMenu, closeTrackMenu]);

  if (!trackMenu) return null;

  const { track, x, y, playlistId } = trackMenu;
  const isMobileSheet = viewportWidth < 768;
  const isMultiMode =
    !isMobileSheet && selectedTrackItems.length > 1 && selectedTrackIds.includes(track.id);
  const multiTracks = isMultiMode ? selectedTrackItems : [];
  const winW = viewportWidth;
  const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(12, Math.min(x, winW - 276));
  const top = Math.max(12, Math.min(y, winH - 460));

  const isLiked = likedTracks.some((l) => l.trackId === track.id);
  const isDownloaded = offlineDownloads[track.id] === 'downloaded';
  const artistName = track.artists.map((a) => a.name).join(', ');
  const trackArtists =
    track.artists.length > 0 ? track.artists : [{ name: 'Artista' }];

  const openDesktopFlyout = () => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    if (isMobileSheet) return;
    const btn = addTriggerRef.current;
    if (btn && typeof window !== 'undefined') {
      const r = btn.getBoundingClientRect();
      const flyW = 240;
      const flyH = Math.min(320, 64 + Math.max(1, playlists.length) * 34);
      const openLeft = r.right + flyW + 14 > winW;
      const fLeft = openLeft ? Math.max(12, r.left - flyW - 6) : r.right + 6;
      const fTop = Math.max(12, Math.min(r.top - 4, winH - flyH - 12));
      setFlyoutRect({ left: fLeft, top: fTop });
    }
    setShowPlaylistPicker(true);
  };

  const scheduleCloseFlyout = () => {
    if (isMobileSheet) return;
    if (hoverCloseTimerRef.current) clearTimeout(hoverCloseTimerRef.current);
    hoverCloseTimerRef.current = setTimeout(() => {
      setShowPlaylistPicker(false);
    }, 150);
  };

  const cancelCloseFlyout = () => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  const playlistPickerContent = (
    <>
      <button
        type="button"
        onClick={async () => {
          if (isMultiMode) {
            const pl = await createPlaylist(
              `Selección (${multiTracks.length})`,
              'Creada desde selección múltiple',
              multiTracks
            );
            showToast(`Playlist «${pl.name}» creada con ${multiTracks.length} canciones`);
            clearTrackSelection();
            closeTrackMenu();
            return;
          }
          const pl = await createPlaylist(
            `${track.title.slice(0, 24)}`,
            'Creada desde menú de canción',
            [track]
          );
          showToast(`Playlist «${pl.name}» creada`);
          closeTrackMenu();
        }}
        className="pm-hover flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-xs font-semibold text-[#C084FC]"
      >
        <Plus className="h-3.5 w-3.5 shrink-0" />
        <span>
          {isMultiMode
            ? `Nueva playlist (${multiTracks.length})`
            : 'Nueva playlist con esta canción'}
        </span>
      </button>

      {playlists.length > 0 ? (
        <div className="mt-0.5 max-h-60 space-y-0.5 overflow-y-auto border-t border-white/10 pt-1 pm-no-scrollbar">
          {playlists.map((pl) => {
            const alreadyIn = isMultiMode
              ? multiTracks.every((mt) => pl.tracks.some((t) => t.id === mt.id))
              : pl.tracks.some((t) => t.id === track.id);
            return (
              <button
                key={pl.id}
                type="button"
                onClick={async () => {
                  if (isMultiMode) {
                    await addTracksToPlaylistBatch(pl.id, multiTracks);
                    clearTrackSelection();
                  } else {
                    await addTrackToPlaylist(pl.id, track);
                  }
                  closeTrackMenu();
                }}
                className="pm-hover flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs"
              >
                <span className="truncate pm-text-primary">{pl.name}</span>
                {alreadyIn ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
                ) : (
                  <Plus className="h-3.5 w-3.5 shrink-0 pm-text-tertiary" />
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="px-2.5 py-1.5 text-[11px] pm-text-tertiary">
          Crea tu primera playlist arriba
        </div>
      )}
    </>
  );

  return (
    <>
      {isMobileSheet && (
        <div
          aria-hidden="true"
          onClick={() => closeTrackMenu()}
          className="pm-backdrop-fade-in fixed inset-0 z-[9998] bg-black/60"
        />
      )}
      <div
        ref={menuRef}
        role="menu"
        aria-label={`Opciones para ${track.title}`}
        data-testid="track-context-menu"
        style={isMobileSheet ? undefined : { left, top }}
        className={
          isMobileSheet
            ? 'pm-hud-dark pm-bottom-sheet-enter fixed inset-x-0 bottom-0 z-[9999] max-h-[84dvh] overflow-y-auto rounded-t-[24px] bg-[#161616] px-4 pt-3 pb-[max(1.5rem,var(--pm-safe-bottom,env(safe-area-inset-bottom)))] shadow-[0_-18px_56px_rgba(0,0,0,0.88)] pm-no-scrollbar'
            : 'pm-liner-menu pm-menu-pop fixed z-[9999] w-[240px] max-h-[82vh] overflow-y-auto p-1.5 pm-no-scrollbar'
        }
      >
        {isMobileSheet && (
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/30" />
        )}
        {isMultiMode ? (
          <>
            {/* Multi-Selection Header */}
            <div className="mb-1.5 flex items-center gap-3 border-b border-white/10 px-2.5 py-2.5">
              <div className="relative flex h-9 w-11 shrink-0 items-center">
                {multiTracks.slice(0, 3).map((mt, idx) => (
                  <img
                    key={mt.id}
                    src={mt.thumbnailUrl}
                    alt=""
                    style={{ left: `${idx * 7}px`, zIndex: 3 - idx }}
                    className="absolute top-0.5 h-8 w-8 rounded-[6px] object-cover ring-1 ring-black/60"
                  />
                ))}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-bold">
                  {multiTracks.length} canciones seleccionadas
                </div>
                <div className="truncate text-[11px] opacity-65">
                  Selección múltiple
                </div>
              </div>
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                insertTracksIntoQueueAt(multiTracks, queueIndex + 1);
                clearTrackSelection();
                closeTrackMenu();
              }}
              className="pm-hover pm-text-primary flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium"
            >
              <ListStart className="h-4 w-4 pm-text-secondary" />
              <span>Reproducir a continuación</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                insertTracksIntoQueueAt(multiTracks, queue.length);
                clearTrackSelection();
                closeTrackMenu();
              }}
              className="pm-hover pm-text-primary flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium"
            >
              <ListPlus className="h-4 w-4 pm-text-secondary" />
              <span>Añadir a la cola</span>
            </button>

            <button
              ref={addTriggerRef}
              type="button"
              role="menuitem"
              aria-expanded={showPlaylistPicker}
              onMouseEnter={openDesktopFlyout}
              onMouseLeave={scheduleCloseFlyout}
              onClick={openDesktopFlyout}
              className={`pm-text-primary flex w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                showPlaylistPicker ? 'bg-white/12' : 'pm-hover'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <FolderPlus className="h-4 w-4 pm-text-secondary" />
                <span>Añadir a playlist</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 pm-text-tertiary" />
            </button>

            <div className="my-1 border-t pm-border" />

            <button
              type="button"
              role="menuitem"
              onClick={async () => {
                closeTrackMenu();
                for (const mt of multiTracks) {
                  await likeTrackIfNeeded(mt);
                }
                clearTrackSelection();
              }}
              className="pm-hover pm-text-primary flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium"
            >
              <Heart className="h-4 w-4 pm-text-secondary" />
              <span>Guardar en Me gusta</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={async () => {
                closeTrackMenu();
                for (const mt of multiTracks) {
                  await downloadTrackOffline(mt);
                }
                showToast(`${multiTracks.length} canciones guardadas offline`);
                clearTrackSelection();
              }}
              className="pm-hover pm-text-primary flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium"
            >
              <Download className="h-4 w-4 pm-text-secondary" />
              <span>Descargar offline</span>
            </button>

            <div className="my-1 border-t pm-border" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                clearTrackSelection();
                closeTrackMenu();
              }}
              className="pm-hover pm-text-secondary flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium"
            >
              <span>Deseleccionar ({multiTracks.length})</span>
            </button>

            {playlistId && (
              <button
                type="button"
                role="menuitem"
                onClick={async () => {
                  const items = [...multiTracks];
                  clearTrackSelection();
                  closeTrackMenu();
                  for (const mt of items) {
                    await removeTrackFromPlaylist(playlistId, mt.id);
                  }
                  showToast(`${items.length} canciones quitadas de la playlist`);
                }}
                className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-xs font-semibold text-[#F87171] hover:bg-rose-500/15"
              >
                <Trash2 className="h-4 w-4" />
                <span>Quitar de esta playlist</span>
              </button>
            )}
          </>
        ) : (
        <>
        {isMobileSheet && (
          <div className="mb-1.5 flex items-center gap-3 border-b border-white/10 px-2.5 py-2.5">
            <img
              src={track.thumbnailUrl}
              alt=""
              className="h-11 w-11 shrink-0 rounded-[9px] object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-bold">
                {track.title}
              </div>
              <div className="truncate text-xs opacity-70">
                {artistName}
              </div>
            </div>
          </div>
        )}

        {/* 1. Primary Quick Actions (Most likely used) */}
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            playNextInQueue(track);
            closeTrackMenu();
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          <ListStart className="h-4 w-4 shrink-0 opacity-75" />
          <span>Reproducir a continuación</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            addToQueue(track);
            closeTrackMenu();
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          <ListPlus className="h-4 w-4 shrink-0 opacity-75" />
          <span>Añadir a la cola</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={async () => {
            await toggleLike(track);
            closeTrackMenu();
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          <Heart
            className={`h-4 w-4 shrink-0 ${
              isLiked ? 'fill-current text-[#F43F5E]' : 'opacity-75'
            }`}
          />
          <span>{isLiked ? 'Quitar de Me gusta' : 'Guardar en Me gusta'}</span>
        </button>

        {/* Add to Playlist (hover flyout on desktop, expandable accordion on mobile) */}
        <button
          ref={addTriggerRef}
          type="button"
          role="menuitem"
          aria-expanded={showPlaylistPicker}
          onMouseEnter={openDesktopFlyout}
          onMouseLeave={scheduleCloseFlyout}
          onClick={() => {
            if (isMobileSheet) setShowPlaylistPicker((v) => !v);
            else openDesktopFlyout();
          }}
          className={`pm-liner-menu-item flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] font-medium ${
            showPlaylistPicker ? 'bg-white/10' : ''
          }`}
        >
          <span className="flex items-center gap-2.5">
            <FolderPlus className="h-4 w-4 shrink-0 opacity-75" />
            <span>Añadir a playlist</span>
          </span>
          <ChevronRight
            className={`h-3.5 w-3.5 opacity-60 transition-transform ${
              isMobileSheet && showPlaylistPicker ? 'rotate-90' : ''
            }`}
          />
        </button>

        {isMobileSheet && showPlaylistPicker && (
          <div className="pm-panel mx-1 mb-1 space-y-0.5 rounded-[10px] p-1.5">
            {playlistPickerContent}
          </div>
        )}

        <div className="my-1 border-t border-white/[0.06]" />

        {/* 2. Navigation & Radio */}
        {trackArtists.map((ar, idx) => (
          <button
            key={`${ar.id ?? ar.name}-${idx}`}
            type="button"
            role="menuitem"
            onClick={async () => {
              closeTrackMenu();
              await openArtistDetail(ar.id ?? ar.name);
            }}
            className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
          >
            <User className="h-4 w-4 shrink-0 opacity-75" />
            <span className="truncate">Ir a {ar.name}</span>
          </button>
        ))}

        {track.album?.id && (
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              closeTrackMenu();
              await openAlbumDetail(track.album!.id!, {
                title: track.album!.name,
                artist: track.artists[0]?.name,
              });
            }}
            className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
          >
            <Disc className="h-4 w-4 shrink-0 opacity-75" />
            <span>Ir al álbum</span>
          </button>
        )}

        <button
          type="button"
          role="menuitem"
          onClick={async () => {
            closeTrackMenu();
            await startTrackRadio(track, false);
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          <Radio className="h-4 w-4 shrink-0 opacity-75" />
          <span>Ir a la radio de la canción</span>
        </button>

        <div className="my-1 border-t border-white/[0.06]" />

        {/* 3. Offline, Copy, Credits */}
        <button
          type="button"
          role="menuitem"
          onClick={async () => {
            closeTrackMenu();
            if (isDownloaded) {
              await removeOfflineTrack(track.id);
              showToast('Eliminada de descargas');
            } else {
              await downloadTrackOffline(track);
              showToast('Guardada para escuchar offline');
            }
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          {isDownloaded ? (
            <>
              <Download className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Eliminar descarga offline</span>
            </>
          ) : (
            <>
              <Download className="h-4 w-4 shrink-0 opacity-75" />
              <span>Descargar offline</span>
            </>
          )}
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            void navigator.clipboard?.writeText(`${track.title} — ${artistName}`);
            showToast('Copiado al portapapeles');
            closeTrackMenu();
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          <Copy className="h-4 w-4 shrink-0 opacity-75" />
          <span>Copiar título y artista</span>
        </button>

        <button
          type="button"
          role="menuitem"
          data-testid="track-menu-credits"
          onClick={() => {
            setTrackInfoModalTrack(track);
            closeTrackMenu();
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          <Info className="h-4 w-4 shrink-0 opacity-75" />
          <span>Ver créditos</span>
        </button>

        {/* 4. Destructive Action Always At Very Bottom */}
        {playlistId && (
          <>
            <div className="my-1 border-t border-white/[0.06]" />
            <button
              type="button"
              role="menuitem"
              onClick={async () => {
                await removeTrackFromPlaylist(playlistId, track.id);
                closeTrackMenu();
              }}
              className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-semibold !text-[#F87171]"
            >
              <Trash2 className="h-4 w-4 shrink-0" />
              <span>Quitar de esta playlist</span>
            </button>
          </>
        )}
        </>
        )}
      </div>

      {/* Desktop Hover Flyout Portal for "Añadir a playlist" */}
      {!isMobileSheet &&
        showPlaylistPicker &&
        flyoutRect &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={flyoutRef}
            role="menu"
            aria-label="Seleccionar playlist"
            onMouseEnter={cancelCloseFlyout}
            onMouseLeave={scheduleCloseFlyout}
            style={{ left: flyoutRect.left, top: flyoutRect.top, width: 240 }}
            className="pm-liner-menu pm-menu-pop fixed z-[10000] p-1.5"
          >
            {playlistPickerContent}
          </div>,
          document.body
        )}
    </>
  );
};

export const AppToast: React.FC = () => {
  const toastMessage = usePMusicStore((s) => s.toastMessage);
  const nowPlayingOpen = usePMusicStore((s) => s.nowPlayingOpen);
  const themeId = usePMusicStore((s) => s.themeId);
  if (!toastMessage) return null;

  const isLightTheme = themeId === 'nordic-light';
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="app-toast"
      className={`pm-toast-enter pointer-events-none fixed left-1/2 z-[80] flex items-center gap-2 rounded-[14px] px-4 py-2.5 text-[12.5px] font-semibold ${
        isLightTheme
          ? 'bg-[#EAE2D4] text-[#1C1915] shadow-[0_14px_38px_rgba(48,38,24,0.18)]'
          : 'bg-[#161616] text-white shadow-[0_16px_42px_rgba(0,0,0,0.78)]'
      } ${
        nowPlayingOpen ? 'bottom-6' : 'bottom-[156px] md:bottom-[98px]'
      }`}
    >
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#3B82F6]" />
      <span>{toastMessage}</span>
    </div>
  );
};
