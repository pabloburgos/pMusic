import React from 'react';
import { Check, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePMusicStore } from '../store/usePMusicStore.ts';

/**
 * Floating Liner-styled dark matte status pill anchored above the player dock
 * that surfaces live background playlist imports ("Buscando coincidencias · X de Y")
 * and allows opening the interactive review/progress modal with one click.
 */
export const ImportBackgroundPill: React.FC = React.memo(() => {
  const {
    importProgress,
    importResult,
    importActiveName,
    importModalOpen,
    createPlaylistModalOpen,
    importBackgroundDismissed,
    nowPlayingOpen,
    setImportModalOpen,
    setImportBackgroundDismissed,
    cancelPlaylistImport,
  } = usePMusicStore(
    useShallow((s) => ({
      importProgress: s.importProgress,
      importResult: s.importResult,
      importActiveName: s.importActiveName,
      importModalOpen: s.importModalOpen,
      createPlaylistModalOpen: s.createPlaylistModalOpen,
      importBackgroundDismissed: s.importBackgroundDismissed,
      nowPlayingOpen: s.nowPlayingOpen,
      setImportModalOpen: s.setImportModalOpen,
      setImportBackgroundDismissed: s.setImportBackgroundDismissed,
      cancelPlaylistImport: s.cancelPlaylistImport,
    }))
  );

  const isImporting = Boolean(importProgress && importProgress.phase !== 'done');
  const isReady = Boolean(!isImporting && importResult);

  if ((!isImporting && !isReady) || importModalOpen || createPlaylistModalOpen || importBackgroundDismissed) {
    return null;
  }

  const matched = isImporting ? importProgress!.matchedCount : 0;
  const total = isImporting ? Math.max(1, importProgress!.total) : importResult?.items.length ?? 0;
  const pct = isImporting
    ? importProgress!.phase === 'resolving_url'
      ? 8
      : importProgress!.phase === 'extracting_source'
        ? 16
        : Math.max(18, Math.min(99, Math.round(18 + (importProgress!.completed / total) * 81)))
    : 100;

  const readyCount = isReady
    ? importResult!.items.filter((i) => Boolean(i.match)).length
    : 0;

  const displayName =
    importProgress?.playlistName || importResult?.name || importActiveName || 'Playlist';

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="import-background-pill"
      className={`pm-toast-enter fixed left-1/2 z-[79] w-[min(92vw,540px)] overflow-hidden rounded-[14px] bg-[#161616] text-white shadow-[0_18px_48px_rgba(0,0,0,0.8)] ${
        nowPlayingOpen ? 'bottom-6' : 'bottom-[154px] md:bottom-[94px]'
      }`}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setImportModalOpen(true)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          {isImporting ? (
            <span
              aria-hidden="true"
              data-testid="import-background-spinner"
              className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[#2A2A2A] border-t-[#3B82F6]"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400"
            >
              <Check className="h-3 w-3 stroke-[3]" />
            </span>
          )}

          <div className="min-w-0 flex-1 truncate text-[12.5px]">
            {isImporting ? (
              <>
                <span className="font-bold text-white">
                  {importProgress!.phase === 'matching_tracks'
                    ? 'Buscando coincidencias'
                    : 'Preparando playlist'}
                </span>
                <span className="mx-1.5 text-[#666666]">·</span>
                <span className="tabular-nums font-medium text-[#8E8E8E]">
                  {importProgress!.total > 1
                    ? `${matched} de ${total} canciones encontradas`
                    : displayName}
                </span>
              </>
            ) : (
              <>
                <span className="font-bold text-white">
                  {displayName} lista
                </span>
                <span className="mx-1.5 text-[#666666]">·</span>
                <span className="tabular-nums font-medium text-[#8E8E8E]">
                  {readyCount} canciones encontradas
                </span>
              </>
            )}
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          {isReady && (
            <button
              type="button"
              data-testid="import-background-review-btn"
              onClick={() => setImportModalOpen(true)}
              className="pm-pressable rounded-full bg-[#262626] px-3 py-1 text-[11px] font-bold text-white transition hover:bg-[#343434]"
            >
              Revisar
            </button>
          )}
          <button
            type="button"
            aria-label={isImporting ? 'Cancelar importación' : 'Ocultar barra de importación'}
            onClick={(e) => {
              e.stopPropagation();
              if (isImporting) {
                cancelPlaylistImport();
              } else {
                setImportBackgroundDismissed(true);
              }
            }}
            className="flex h-6 w-6 items-center justify-center rounded-full text-[#7E7E7E] transition hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Subtle Liner bottom progress rail */}
      <div className="h-[2px] w-full bg-[#222222]">
        <div
          data-testid="import-background-progress-fill"
          className={`h-full transition-[width] duration-300 ease-out ${
            isReady ? 'bg-emerald-400' : 'bg-[#3B82F6]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
});
ImportBackgroundPill.displayName = 'ImportBackgroundPill';
