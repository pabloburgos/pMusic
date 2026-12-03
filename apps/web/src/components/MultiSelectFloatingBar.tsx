import React, { useState } from 'react';
import { Download, FolderPlus, Heart, ListPlus, Plus, Trash2, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { defaultPlatformBridge } from '../platform/web-bridge.ts';

export const MultiSelectFloatingBar: React.FC = React.memo(() => {
  const count = usePMusicStore(
    (s) => s.selectedTrackIds.length + s.selectedCollections.length
  );
  if (count === 0) return null;
  return <MultiSelectFloatingBarInner />;
});
MultiSelectFloatingBar.displayName = 'MultiSelectFloatingBar';

const MultiSelectFloatingBarInner: React.FC = () => {
  const {
    selectedTrackItems,
    selectedCollections,
    selectedPlaylistId,
    playlists,
    nowPlayingOpen,
    addToQueue,
    addTracksToPlaylistBatch,
    createPlaylist,
    likeTrackIfNeeded,
    downloadTrackOffline,
    removeTrackFromPlaylist,
    resolveSelectedTracks,
    clearTrackSelection,
    showToast,
  } = usePMusicStore(
    useShallow((s) => ({
      selectedTrackItems: s.selectedTrackItems,
      selectedCollections: s.selectedCollections,
      selectedPlaylistId: s.selectedPlaylistId,
      playlists: s.playlists,
      nowPlayingOpen: s.nowPlayingOpen,
      addToQueue: s.addToQueue,
      addTracksToPlaylistBatch: s.addTracksToPlaylistBatch,
      createPlaylist: s.createPlaylist,
      likeTrackIfNeeded: s.likeTrackIfNeeded,
      downloadTrackOffline: s.downloadTrackOffline,
      removeTrackFromPlaylist: s.removeTrackFromPlaylist,
      resolveSelectedTracks: s.resolveSelectedTracks,
      clearTrackSelection: s.clearTrackSelection,
      showToast: s.showToast,
    }))
  );

  const [plMenuOpen, setPlMenuOpen] = useState(false);
  const [resolving, setResolving] = useState(false);

  if (selectedTrackItems.length === 0 && selectedCollections.length === 0) return null;
  if (typeof window !== 'undefined' && window.innerWidth < 768) return null;

  const trackCount = selectedTrackItems.length;
  const colCount = selectedCollections.length;
  const colNoun =
    colCount > 0 && selectedCollections.every((c) => c.kind === 'album')
      ? colCount === 1
        ? 'álbum'
        : 'álbumes'
      : colCount === 1
        ? 'colección'
        : 'colecciones';
  const summaryLabel =
    colCount > 0 && trackCount > 0
      ? `${trackCount} ${trackCount === 1 ? 'canción' : 'canciones'} · ${colCount} ${colNoun}`
      : colCount > 0
        ? `${colCount} ${colNoun}`
        : `${trackCount} ${trackCount === 1 ? 'canción' : 'canciones'}`;

  const resolveBatch = async () => {
    setResolving(true);
    try {
      return await resolveSelectedTracks();
    } finally {
      setResolving(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Acciones para elementos seleccionados"
      data-testid="multi-select-action-bar"
      className={`pm-glass-frosted-neutral pm-hud-dark pm-menu-pop hidden md:block fixed left-1/2 z-[78] -translate-x-1/2 rounded-2xl border border-white/15 px-3 py-2 shadow-[0_20px_54px_rgba(0,0,0,0.8)] ${
        nowPlayingOpen ? 'bottom-6' : 'bottom-[152px] md:bottom-[96px]'
      }`}
    >
      <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap sm:gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-black text-[#070709] tabular-nums">
          {resolving ? 'Cargando temas…' : summaryLabel}
        </span>

        <button
          type="button"
          disabled={resolving}
          onClick={async () => {
            const tracks = await resolveBatch();
            if (tracks.length === 0) {
              showToast('No se encontraron canciones para añadir.');
              return;
            }
            tracks.forEach((tr) => addToQueue(tr));
            showToast(`${tracks.length} canciones añadidas a la cola`);
            clearTrackSelection();
          }}
          className="pm-hover inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          <ListPlus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">A la cola</span>
        </button>

        <div className="relative">
          <button
            type="button"
            disabled={resolving}
            onClick={() => setPlMenuOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 ${
              plMenuOpen ? 'bg-white/20' : 'pm-hover'
            }`}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>A playlist</span>
          </button>

          {plMenuOpen && (
            <div className="pm-glass-frosted-neutral pm-hud-dark pm-menu-pop absolute bottom-full left-0 mb-2 w-60 rounded-[14px] border border-white/15 p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.85)]">
              <button
                type="button"
                disabled={resolving}
                onClick={async () => {
                  const tracks = await resolveBatch();
                  if (tracks.length === 0) {
                    showToast('No se encontraron canciones para crear la playlist.');
                    return;
                  }
                  const suggestedTitle =
                    colCount === 1 && trackCount === 0
                      ? selectedCollections[0]!.title
                      : `Selección (${tracks.length})`;
                  const pl = await createPlaylist(
                    suggestedTitle,
                    'Creada desde selección múltiple',
                    tracks
                  );
                  showToast(`Playlist «${pl.name}» creada con ${tracks.length} canciones`);
                  setPlMenuOpen(false);
                  clearTrackSelection();
                }}
                className="pm-hover flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs font-semibold text-[#C084FC]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Nueva playlist con selección</span>
              </button>
              <div className="mt-1 max-h-48 space-y-0.5 overflow-y-auto border-t border-white/10 pt-1 pm-no-scrollbar">
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    disabled={resolving}
                    onClick={async () => {
                      const tracks = await resolveBatch();
                      if (tracks.length === 0) {
                        showToast('No se encontraron canciones para añadir.');
                        return;
                      }
                      await addTracksToPlaylistBatch(pl.id, tracks);
                      setPlMenuOpen(false);
                      clearTrackSelection();
                    }}
                    className="pm-hover flex w-full items-center justify-between rounded-[8px] px-2.5 py-1.5 text-left text-xs text-white"
                  >
                    <span className="truncate">{pl.name}</span>
                    <span className="ml-2 text-[10px] text-white/50">{pl.tracks.length}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={resolving}
          onClick={async () => {
            const tracks = await resolveBatch();
            if (tracks.length === 0) return;
            for (const tr of tracks) {
              await likeTrackIfNeeded(tr);
            }
            showToast(`${tracks.length} canciones guardadas en Me gusta`);
            clearTrackSelection();
          }}
          className="pm-hover inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          <Heart className="h-3.5 w-3.5 text-rose-400" />
          <span className="hidden sm:inline">Me gusta</span>
        </button>

        <button
          type="button"
          disabled={resolving}
          onClick={async () => {
            const items = await resolveBatch();
            clearTrackSelection();
            if (items.length === 0) return;
            showToast(`Descargando ${items.length} canciones offline…`);
            const concurrency = 8;
            let idx = 0;
            await Promise.all(
              Array.from({ length: Math.min(concurrency, items.length) }, async () => {
                while (idx < items.length) {
                  const t = items[idx++];
                  if (t) await downloadTrackOffline(t, { silent: true, skipPostScan: true });
                }
              })
            );
            const entries = await defaultPlatformBridge.offlineStorage.listOfflineIds().catch(() => null);
            if (entries) usePMusicStore.setState({ offlineEntries: entries });
            showToast(`${items.length} canciones descargadas offline`);
          }}
          className="pm-hover inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5 text-emerald-400" />
          <span className="hidden sm:inline">Offline</span>
        </button>

        {selectedPlaylistId && selectedTrackItems.length > 0 && (
          <button
            type="button"
            onClick={async () => {
              const pid = selectedPlaylistId;
              const items = selectedTrackItems.slice();
              clearTrackSelection();
              for (const tr of items) {
                await removeTrackFromPlaylist(pid, tr.id);
              }
              showToast(`${items.length} canciones quitadas de la playlist`);
            }}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-rose-400 hover:bg-rose-500/15"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Quitar</span>
          </button>
        )}

        <button
          type="button"
          aria-label="Cancelar selección"
          title="Cancelar selección (Esc)"
          onClick={() => clearTrackSelection()}
          className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/75 hover:bg-white/20 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
