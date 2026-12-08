import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronRight,
  Disc,
  Download,
  FolderPlus,
  Heart,
  ListMusic,
  ListPlus,
  ListStart,
  Play,
  Plus,
} from 'lucide-react';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { optimizeArtworkUrl } from '../utils/image-opt.ts';

function getKindLabel(kind: 'album' | 'playlist' | 'local_playlist' | 'mix'): string {
  if (kind === 'album') return 'Álbum';
  if (kind === 'mix') return 'Mix diario';
  return 'Playlist';
}

/**
 * Borderless Liner-style context menu for whole Albums, Daily Mixes, and Playlists.
 * Allows playing, queuing, adding all tracks to any playlist (or creating a new one),
 * liking all tracks, downloading offline, or opening detail view.
 */
export const CollectionContextMenu: React.FC = React.memo(() => {
  const open = usePMusicStore((s) => Boolean(s.collectionMenu));
  if (!open) return null;
  return <CollectionContextMenuInner />;
});
CollectionContextMenu.displayName = 'CollectionContextMenu';

const CollectionContextMenuInner: React.FC = () => {
  const {
    collectionMenu,
    playlists,
    queueIndex,
    closeCollectionMenu,
    resolveCollectionTracks,
    playCollection,
    insertTracksIntoQueueAt,
    addToQueue,
    addTracksToPlaylistBatch,
    createPlaylist,
    likeTrackIfNeeded,
    downloadTrackOffline,
    openAlbumDetail,
    openPlaylistDetail,
    openLocalPlaylistDetail,
    openEditorialMixDetail,
    showToast,
  } = usePMusicStore();

  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [flyoutRect, setFlyoutRect] = useState<{ top: number; left: number } | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [busyAction, setBusyAction] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  const addTriggerRef = useRef<HTMLButtonElement | null>(null);
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setShowPlaylistPicker(false);
    setFlyoutRect(null);
    setBusyAction(false);
  }, [collectionMenu]);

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
    if (!collectionMenu || typeof window === 'undefined') return;
    const openedAt = Date.now();
    const isMobile = window.innerWidth < 768;
    const handlePointerDown = (e: MouseEvent) => {
      if (Date.now() - openedAt < 120) return;
      const targetNode = e.target as Node;
      if (!menuRef.current?.contains(targetNode) && !flyoutRef.current?.contains(targetNode)) {
        closeCollectionMenu();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCollectionMenu();
    };
    const handleScroll = (e: Event) => {
      if (isMobile || Date.now() - openedAt < 180) return;
      const targetNode = e.target as Node;
      if (menuRef.current?.contains(targetNode) || flyoutRef.current?.contains(targetNode)) return;
      closeCollectionMenu();
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [collectionMenu, closeCollectionMenu]);

  if (!collectionMenu) return null;

  const { collection, x, y } = collectionMenu;
  const isMobileSheet = viewportWidth < 768;
  const winW = viewportWidth;
  const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(12, Math.min(x, winW - 260));
  const top = Math.max(12, Math.min(y, winH - 390));
  const kindLabel = getKindLabel(collection.kind);
  const artUrl = optimizeArtworkUrl(
    collection.thumbnailUrl ?? collection.tracks?.[0]?.thumbnailUrl ?? '',
    'thumb'
  );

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

  const resolveOrNotify = async () => {
    setBusyAction(true);
    try {
      const tracks = await resolveCollectionTracks(collection);
      if (tracks.length === 0) {
        showToast('No se pudieron cargar las canciones.');
        return null;
      }
      return tracks;
    } finally {
      setBusyAction(false);
    }
  };

  const playlistPickerContent = (
    <>
      <button
        type="button"
        disabled={busyAction}
        onClick={async () => {
          const tracks = await resolveOrNotify();
          if (!tracks) return;
          const pl = await createPlaylist(
            collection.title,
            collection.artist ? `${kindLabel} · ${collection.artist}` : kindLabel,
            tracks
          );
          showToast(`Playlist «${pl.name}» creada con ${tracks.length} temas`);
          closeCollectionMenu();
        }}
        className="pm-liner-menu-item flex w-full items-center gap-2 px-2.5 py-2 text-left text-xs font-semibold text-white"
      >
        <Plus className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">Nueva playlist con «{collection.title}»</span>
      </button>

      {playlists.filter((p) => !(collection.kind === 'local_playlist' && p.id === collection.id)).length >
      0 ? (
        <div className="mt-1 max-h-60 space-y-0.5 overflow-y-auto border-t border-white/[0.06] pt-1 pm-no-scrollbar">
          {playlists
            .filter((p) => !(collection.kind === 'local_playlist' && p.id === collection.id))
            .map((pl) => (
              <button
                key={pl.id}
                type="button"
                disabled={busyAction}
                onClick={async () => {
                  const tracks = await resolveOrNotify();
                  if (!tracks) return;
                  await addTracksToPlaylistBatch(pl.id, tracks);
                  closeCollectionMenu();
                }}
                className="pm-liner-menu-item flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs"
              >
                <span className="truncate">{pl.name}</span>
                <Plus className="h-3.5 w-3.5 shrink-0 opacity-60" />
              </button>
            ))}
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
          onClick={() => closeCollectionMenu()}
          className="pm-backdrop-fade-in fixed inset-0 z-[9998] bg-black/60"
        />
      )}
      <div
        ref={menuRef}
        role="menu"
        aria-label={`Opciones para ${collection.title}`}
        data-testid="collection-context-menu"
        style={isMobileSheet ? undefined : { left, top }}
        className={
          isMobileSheet
            ? 'pm-liner-menu pm-hud-dark pm-bottom-sheet-enter fixed inset-x-0 bottom-0 z-[9999] max-h-[84dvh] overflow-y-auto rounded-t-[24px] bg-[#161616] px-4 pt-3 pb-[max(1.5rem,var(--pm-safe-bottom,env(safe-area-inset-bottom)))] shadow-[0_-18px_56px_rgba(0,0,0,0.88)] pm-no-scrollbar'
            : 'pm-liner-menu pm-menu-pop fixed z-[9999] w-[240px] max-h-[82vh] overflow-y-auto p-1.5 pm-no-scrollbar'
        }
      >
        {isMobileSheet && <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/30" />}

        <div className="mb-1.5 flex items-center gap-2.5 px-2.5 py-1.5">
          {artUrl ? (
            <img
              src={artUrl}
              alt=""
              className="h-9 w-9 shrink-0 rounded-[7px] bg-[#141414] object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[7px] bg-[#141414] text-white/70">
              <Disc className="h-4 w-4" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12.5px] font-bold text-white">{collection.title}</div>
            <div className="truncate text-[11px] text-[#9A9A9A]">
              {collection.artist ? `${kindLabel} · ${collection.artist}` : kindLabel}
            </div>
          </div>
        </div>

        <button
          type="button"
          role="menuitem"
          disabled={busyAction}
          onClick={async () => {
            const tracks = await resolveOrNotify();
            if (!tracks) return;
            await playCollection(tracks, { isPlaylist: collection.kind !== 'album' });
            closeCollectionMenu();
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          <Play className="h-4 w-4 shrink-0" />
          <span>Reproducir</span>
        </button>

        <button
          type="button"
          role="menuitem"
          disabled={busyAction}
          onClick={async () => {
            const tracks = await resolveOrNotify();
            if (!tracks) return;
            insertTracksIntoQueueAt(tracks, queueIndex + 1);
            showToast(`${tracks.length} canciones añadidas a continuación`);
            closeCollectionMenu();
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          <ListStart className="h-4 w-4 shrink-0" />
          <span>Reproducir a continuación</span>
        </button>

        <button
          type="button"
          role="menuitem"
          disabled={busyAction}
          onClick={async () => {
            const tracks = await resolveOrNotify();
            if (!tracks) return;
            for (const tr of tracks) addToQueue(tr);
            showToast(`${tracks.length} canciones añadidas a la cola`);
            closeCollectionMenu();
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          <ListPlus className="h-4 w-4 shrink-0" />
          <span>Añadir a la cola</span>
        </button>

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
            showPlaylistPicker ? 'bg-white/[0.08] text-white' : ''
          }`}
        >
          <span className="flex items-center gap-2.5">
            <FolderPlus className="h-4 w-4 shrink-0" />
            <span>Añadir a playlist</span>
          </span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </button>

        {isMobileSheet && showPlaylistPicker && (
          <div className="my-1 ml-2 rounded-[10px] bg-white/[0.04] p-1">
            {playlistPickerContent}
          </div>
        )}

        <button
          type="button"
          role="menuitem"
          disabled={busyAction}
          onClick={async () => {
            const tracks = await resolveOrNotify();
            if (!tracks) return;
            for (const tr of tracks) {
              void likeTrackIfNeeded(tr);
            }
            showToast(`${tracks.length} temas añadidos a Me gusta`);
            closeCollectionMenu();
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          <Heart className="h-4 w-4 shrink-0" />
          <span>Añadir todo a Me gusta</span>
        </button>

        <button
          type="button"
          role="menuitem"
          disabled={busyAction}
          onClick={async () => {
            const tracks = await resolveOrNotify();
            if (!tracks) return;
            for (const tr of tracks) {
              void downloadTrackOffline(tr);
            }
            showToast(`Descargando ${tracks.length} canciones offline`);
            closeCollectionMenu();
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          <Download className="h-4 w-4 shrink-0" />
          <span>Descargar todo offline</span>
        </button>

        <div className="my-1 border-t border-white/[0.06]" />

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            closeCollectionMenu();
            if (collection.kind === 'album') {
              void openAlbumDetail(collection.id, {
                title: collection.title,
                artist: collection.artist,
              });
            } else if (collection.kind === 'local_playlist') {
              openLocalPlaylistDetail(collection.id);
            } else if (collection.kind === 'mix') {
              openEditorialMixDetail(
                {
                  id: collection.id,
                  title: collection.title,
                  author: collection.artist ?? 'pMusic Mixes',
                  trackCount: collection.tracks?.length ?? 0,
                  thumbnailUrl: collection.thumbnailUrl ?? '',
                  source: 'mix',
                },
                collection.tracks ?? []
              );
            } else {
              void openPlaylistDetail(collection.id);
            }
          }}
          className="pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium"
        >
          {collection.kind === 'album' ? (
            <Disc className="h-4 w-4 shrink-0" />
          ) : (
            <ListMusic className="h-4 w-4 shrink-0" />
          )}
          <span>
            {collection.kind === 'album'
              ? 'Ir al álbum'
              : collection.kind === 'mix'
                ? 'Abrir mix'
                : 'Abrir playlist'}
          </span>
        </button>
      </div>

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
