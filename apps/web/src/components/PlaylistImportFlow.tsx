import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileText, Info, Link2, Loader2, Upload, X } from 'lucide-react';
import { parsePlaylistCsvOrText } from '@pmusic/providers';
import { useShallow } from 'zustand/react/shallow';
import { usePMusicStore } from '../store/usePMusicStore.ts';

export type DetectedImportSource =
  | { kind: 'empty' }
  | { kind: 'url'; platform: 'spotify' | 'youtube'; url: string }
  | { kind: 'csv'; trackCount: number; fromFile?: string };

export function detectImportInputKind(
  rawText: string,
  attachedFileName?: string | null
): DetectedImportSource {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return attachedFileName ? { kind: 'csv', trackCount: 0, fromFile: attachedFileName } : { kind: 'empty' };
  }
  const firstLine = trimmed.split(/\r?\n/)[0]?.trim() ?? '';
  const hasSingleLineUrl =
    !trimmed.includes('\n') &&
    /(https?:\/\/)?(open\.spotify\.com|spotify\.com|youtu\.be|youtube\.com|music\.youtube\.com)\//i.test(
      firstLine
    );
  if (!attachedFileName && hasSingleLineUrl) {
    const platform: 'spotify' | 'youtube' = /spotify\.com/i.test(firstLine)
      ? 'spotify'
      : 'youtube';
    const url = /^https?:\/\//i.test(firstLine) ? firstLine : `https://${firstLine}`;
    return { kind: 'url', platform, url };
  }
  const parsed = parsePlaylistCsvOrText(rawText);
  return {
    kind: 'csv',
    trackCount: parsed.length,
    fromFile: attachedFileName ?? undefined,
  };
}

export interface PlaylistImportFlowProps {
  onClose?: () => void;
  onImportStarted?: () => void;
}

/**
 * Shared Liner-styled smart auto-detect playlist import & review workflow used inside
 * CreatePlaylistModal ("Importar" tab) and ImportPlaylistModal.
 */
export const PlaylistImportFlow: React.FC<PlaylistImportFlowProps> = ({
  onClose,
  onImportStarted,
}) => {
  const {
    importUrlInput,
    setImportUrlInput,
    importProgress,
    importResult,
    importError,
    startPlaylistImport,
    startRawTracksPlaylistImport,
    cancelPlaylistImport,
    saveImportedPlaylistToLibrary,
  } = usePMusicStore(
    useShallow((s) => ({
      importUrlInput: s.importUrlInput,
      setImportUrlInput: s.setImportUrlInput,
      importProgress: s.importProgress,
      importResult: s.importResult,
      importError: s.importError,
      startPlaylistImport: s.startPlaylistImport,
      startRawTracksPlaylistImport: s.startRawTracksPlaylistImport,
      cancelPlaylistImport: s.cancelPlaylistImport,
      saveImportedPlaylistToLibrary: s.saveImportedPlaylistToLibrary,
    }))
  );

  const [smartInput, setSmartInput] = useState(() => importUrlInput);
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);
  const [playlistName, setPlaylistName] = useState('Playlist importada');
  const [isDragOver, setIsDragOver] = useState(false);
  const [matchFilter, setMatchFilter] = useState<'all' | 'low50' | 'unmatched'>('all');
  const [excludedIndices, setExcludedIndices] = useState<number[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMatchFilter('all');
    setExcludedIndices([]);
  }, [importResult]);

  const detected = useMemo(
    () => detectImportInputKind(smartInput, attachedFileName),
    [smartInput, attachedFileName]
  );

  const isImporting = Boolean(importProgress && importProgress.phase !== 'done');

  const handleLoadFile = async (file: File) => {
    const baseName = file.name
      .replace(/\.(csv|txt)$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    if (baseName) setPlaylistName(baseName);
    setAttachedFileName(file.name);
    const text = await file.text();
    setSmartInput(text);
  };

  const handleSmartImport = () => {
    if (detected.kind === 'empty') return;
    if (detected.kind === 'url') {
      setImportUrlInput(detected.url);
      void startPlaylistImport(detected.url);
      onImportStarted?.();
      return;
    }
    const parsed = parsePlaylistCsvOrText(smartInput);
    if (parsed.length === 0) return;
    void startRawTracksPlaylistImport(playlistName, parsed);
    onImportStarted?.();
  };

  const canSubmit =
    detected.kind === 'url' || (detected.kind === 'csv' && detected.trackCount > 0);

  return (
    <div className="space-y-4">
      {!importResult && !isImporting && (
        <div
          data-testid="import-smart-input"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            const droppedFile = e.dataTransfer?.files?.[0];
            if (droppedFile) {
              void handleLoadFile(droppedFile);
              return;
            }
            const droppedText = e.dataTransfer?.getData('text/plain');
            if (droppedText) {
              setAttachedFileName(null);
              setSmartInput(droppedText);
            }
          }}
          className={`space-y-3 rounded-[14px] p-1 transition-colors ${
            isDragOver ? 'bg-white/[0.06]' : ''
          }`}
        >
          <div className="space-y-2 rounded-[14px] bg-[#1A1A1A] p-3">
            <textarea
              rows={3}
              aria-label="Enlace de Spotify o YouTube, lista de canciones o CSV"
              data-testid="import-unified-textarea"
              value={smartInput}
              onChange={(e) => {
                setAttachedFileName(null);
                const val = e.target.value;
                setSmartInput(val);
                if (/^(https?:\/\/)?(open\.spotify|youtu\.be|youtube\.com|music\.youtube\.com)/i.test(val.trim())) {
                  setImportUrlInput(val.trim());
                }
              }}
              placeholder={'Pega un enlace de Spotify / YouTube Music, pega canciones (Artista - Título) o arrastra un .csv…'}
              className="w-full resize-none bg-transparent text-xs leading-relaxed text-white placeholder:text-[#767676] focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  aria-label="Elegir archivo CSV o TXT"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void handleLoadFile(file);
                  }}
                />
                <button
                  type="button"
                  data-testid="import-choose-file-btn"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#242424] px-3 py-1.5 text-[11px] font-semibold text-[#D4D4D4] transition hover:bg-[#303030] hover:text-white"
                >
                  <Upload className="h-3 w-3" />
                  <span>Subir .csv / .txt</span>
                </button>

                {detected.kind === 'url' && (
                  <span
                    data-testid="import-detected-badge"
                    className="inline-flex items-center gap-1 rounded-full bg-[#3B82F6]/15 px-2.5 py-1 text-[11px] font-bold text-[#60A5FA]"
                  >
                    <Link2 className="h-3 w-3" />
                    <span>
                      {detected.platform === 'spotify' ? 'Spotify detectado' : 'YouTube detectado'}
                    </span>
                  </span>
                )}
                {detected.kind === 'csv' && (
                  <span
                    data-testid="import-detected-badge"
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300"
                  >
                    <FileText className="h-3 w-3" />
                    <span>
                      {detected.fromFile
                        ? `${detected.fromFile} · ${detected.trackCount} temas`
                        : `${detected.trackCount} ${detected.trackCount === 1 ? 'canción detectada' : 'canciones detectadas'}`}
                    </span>
                  </span>
                )}
              </div>

              {smartInput.trim() && (
                <button
                  type="button"
                  aria-label="Limpiar entrada de importación"
                  onClick={() => {
                    setSmartInput('');
                    setAttachedFileName(null);
                  }}
                  className="rounded-full p-1 text-[#8C8C8C] transition hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {detected.kind === 'csv' && (
            <div className="pm-expand-reveal flex items-center gap-2 rounded-[12px] bg-[#1A1A1A] px-3.5 py-2.5">
              <input
                type="text"
                aria-label="Nombre de la playlist importada"
                value={playlistName}
                onChange={(e) => setPlaylistName(e.target.value)}
                placeholder="Nombre de la playlist…"
                className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-white placeholder:text-[#767676] focus:outline-none"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const demoUrl = 'https://open.spotify.com/playlist/37i9dQZF1DX123456';
                  setAttachedFileName(null);
                  setSmartInput(demoUrl);
                  setImportUrlInput(demoUrl);
                  void startPlaylistImport(demoUrl);
                  onImportStarted?.();
                }}
                className="rounded-full bg-[#1E1E1E] px-3 py-1.5 text-[11px] font-medium text-[#B4B4B4] transition hover:bg-[#2A2A2A] hover:text-white"
              >
                Ejemplo Spotify
              </button>
              <button
                type="button"
                onClick={() => {
                  const demoUrl = 'https://music.youtube.com/playlist?list=PL_URBANO_ES_2026';
                  setAttachedFileName(null);
                  setSmartInput(demoUrl);
                  setImportUrlInput(demoUrl);
                  void startPlaylistImport(demoUrl);
                  onImportStarted?.();
                }}
                className="rounded-full bg-[#1E1E1E] px-3 py-1.5 text-[11px] font-medium text-[#B4B4B4] transition hover:bg-[#2A2A2A] hover:text-white"
              >
                Ejemplo YouTube Music
              </button>
            </div>

            <button
              type="button"
              data-testid="import-smart-submit-btn"
              disabled={!canSubmit}
              onClick={handleSmartImport}
              className="pm-accent-pill pm-pressable shrink-0 rounded-[12px] px-5 py-2.5 text-xs disabled:opacity-40"
            >
              Importar
            </button>
          </div>
        </div>
      )}

      {isImporting && importProgress && (() => {
        const phaseLabel =
          importProgress.phase === 'resolving_url'
            ? 'Conectando con la playlist…'
            : importProgress.phase === 'extracting_source'
              ? 'Obteniendo canciones…'
              : 'Buscando coincidencias en pMusic';
        const totalItems = Math.max(1, importProgress.total);
        const pct =
          importProgress.phase === 'resolving_url'
            ? 8
            : importProgress.phase === 'extracting_source'
              ? 18
              : Math.max(18, Math.min(99, Math.round(18 + (importProgress.completed / totalItems) * 81)));
        return (
          <div data-testid="import-progress-card" className="space-y-3 rounded-[14px] bg-[#1B1B1B] p-4">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span className="tabular-nums text-[28px] font-black leading-none text-white">
                  {importProgress.total > 1 ? importProgress.completed : '…'}
                </span>
                <span className="tabular-nums text-xs text-[#9E9E9E]">
                  {importProgress.total > 1 ? `/ ${importProgress.total} canciones` : 'canciones'}
                </span>
              </div>
              <span className="tabular-nums inline-flex items-center gap-1.5 text-xs font-bold text-white">
                <Loader2 className="h-3.5 w-3.5 animate-spin opacity-80" />
                {pct}%
              </span>
            </div>

            <div
              data-testid="import-progress-bar"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2.5 w-full overflow-hidden rounded-full bg-[#2C2C2C]"
            >
              <div
                className="h-full rounded-full bg-white transition-[width] duration-200 ease-out"
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#A4A4A4]">
              <span className="truncate">
                {importProgress.currentTrackTitle || phaseLabel}
              </span>
              <span className="tabular-nums font-semibold text-white">
                {importProgress.matchedCount} encontradas · {importProgress.completed}/{totalItems}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full rounded-[10px] bg-[#242424] py-2 text-xs font-bold text-white transition hover:bg-[#303030]"
                >
                  Seguir en segundo plano
                </button>
              )}
              <button
                type="button"
                onClick={() => cancelPlaylistImport()}
                className={`w-full rounded-[10px] bg-[#242424] py-2 text-xs font-bold text-[#E5E5E5] transition hover:bg-rose-500/20 hover:text-rose-200 ${
                  !onClose ? 'sm:col-span-2' : ''
                }`}
              >
                Cancelar importación
              </button>
            </div>
          </div>
        );
      })()}

      {importError && (
        <div
          role="status"
          className="rounded-[12px] bg-rose-500/15 p-3 text-xs font-semibold text-rose-200"
        >
          {importError}
        </div>
      )}

      {importResult && (() => {
        const indexedItems = importResult.items.map((item, idx) => ({ item, idx }));
        const low50Items = indexedItems.filter(
          ({ item }) => !item.match || item.confidence <= 0.5 || item.status === 'unmatched'
        );
        const unmatchedItems = indexedItems.filter(
          ({ item }) => !item.match || item.status === 'unmatched'
        );
        const visibleItems =
          matchFilter === 'low50'
            ? low50Items
            : matchFilter === 'unmatched'
              ? unmatchedItems
              : indexedItems;
        const excludedSet = new Set(excludedIndices);
        const selectedIndicesToSave = indexedItems
          .filter(({ item, idx }) => Boolean(item.match) && !excludedSet.has(idx))
          .map(({ idx }) => idx);
        const skippedCount = indexedItems.length - selectedIndicesToSave.length;
        const pctReady =
          indexedItems.length > 0
            ? Math.round((selectedIndicesToSave.length / indexedItems.length) * 100)
            : 0;

        return (
          <div data-testid="import-review-panel" className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <h3 className="truncate text-[15px] font-bold text-white">
                  Revisar importación
                </h3>
                <span className="tabular-nums rounded-full bg-[#262626] px-2 py-0.5 text-[11px] font-bold text-[#D4D4D4]">
                  {low50Items.length}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-[11px] font-semibold text-[#C4C4C4]">
                <button
                  type="button"
                  onClick={() => setExcludedIndices([])}
                  className="hover:text-white"
                >
                  Seleccionar todo
                </button>
                <span className="opacity-40">·</span>
                <button
                  type="button"
                  onClick={() => setExcludedIndices(indexedItems.map(({ idx }) => idx))}
                  className="hover:text-white"
                >
                  Deseleccionar todo
                </button>
              </div>
            </div>

            <div className="space-y-2 rounded-[14px] bg-[#1B1B1B] p-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="tabular-nums text-[26px] font-black leading-none text-white">
                    {selectedIndicesToSave.length}
                  </span>
                  <span className="text-xs text-[#9E9E9E]">canciones para añadir</span>
                </div>
                <span className="tabular-nums text-[11.5px] text-[#9E9E9E]">
                  {low50Items.length} para revisar
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#2C2C2C]">
                <div
                  className="h-full rounded-full bg-white transition-[width] duration-200"
                  style={{ width: `${pctReady}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#A4A4A4]">
                <span>• Encontradas {indexedItems.length - unmatchedItems.length}</span>
                <span>• Añadidas {selectedIndicesToSave.length}</span>
                <span>• Omitidas {skippedCount}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMatchFilter('all')}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  matchFilter === 'all'
                    ? 'bg-[#2E2E2E] text-white'
                    : 'bg-[#1B1B1B] text-[#9E9E9E] hover:text-white'
                }`}
              >
                Todas ({indexedItems.length})
              </button>
              <button
                type="button"
                data-testid="import-filter-low-confidence"
                onClick={() => setMatchFilter('low50')}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  matchFilter === 'low50'
                    ? 'bg-[#2E2E2E] text-white'
                    : 'bg-[#1B1B1B] text-[#9E9E9E] hover:text-white'
                }`}
              >
                Revisar ≤ 50% ({low50Items.length})
              </button>
              {unmatchedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMatchFilter('unmatched')}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    matchFilter === 'unmatched'
                      ? 'bg-[#2E2E2E] text-white'
                      : 'bg-[#1B1B1B] text-[#9E9E9E] hover:text-white'
                  }`}
                >
                  Sin coincidencia ({unmatchedItems.length})
                </button>
              )}
            </div>

            {importResult.truncated && importResult.warning && (
              <div className="rounded-[12px] bg-[#242424] p-2.5 text-xs font-medium text-[#E5E5E5]">
                {importResult.warning}
              </div>
            )}

            <div className="max-h-60 space-y-2 overflow-y-auto pr-0.5 pm-no-scrollbar">
              {visibleItems.length === 0 ? (
                <div className="rounded-[12px] bg-[#1B1B1B] px-3 py-4 text-center text-xs text-[#9E9E9E]">
                  No hay canciones en este filtro.
                </div>
              ) : (
                visibleItems.map(({ item, idx }) => {
                  const pct = Math.round(item.confidence * 100);
                  const hasMatch = Boolean(item.match);
                  const isKept = hasMatch && !excludedSet.has(idx);
                  const statusText = !hasMatch
                    ? 'Sin coincidencia'
                    : pct <= 50
                      ? 'Coincidencia con baja confianza'
                      : pct < 80
                        ? 'Coincidencia ambigua'
                        : 'Coincidencia verificada';
                  return (
                    <div
                      key={`${item.source.title}-${idx}`}
                      className="space-y-2 rounded-[14px] bg-[#1B1B1B] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-bold text-white">
                            {item.source.title}
                          </div>
                          <div className="truncate text-[11.5px] text-[#9E9E9E]">
                            {item.source.artists.join(', ')}
                          </div>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#242424] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#BDBDBD]">
                          <Info className="h-3 w-3 opacity-80" />
                          <span>{statusText}</span>
                        </span>
                      </div>

                      {item.match ? (
                        <div className="flex items-center justify-between gap-2.5 rounded-[10px] bg-[#242424] p-2">
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <img
                              src={item.match.thumbnailUrl}
                              alt=""
                              className="h-9 w-9 shrink-0 rounded-[7px] bg-[#181818] object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[12px] font-bold text-white">
                                {item.match.title}
                              </div>
                              <div className="truncate text-[11px] text-[#9E9E9E]">
                                {item.match.artists.map((a) => a.name).join(', ')} ·{' '}
                                <span className="tabular-nums font-bold text-[#D4D4D4]">{pct}%</span>
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1 rounded-[8px] bg-[#1C1C1C] p-0.5">
                            <button
                              type="button"
                              aria-label={`Añadir ${item.match.title}`}
                              onClick={() =>
                                setExcludedIndices((prev) => prev.filter((x) => x !== idx))
                              }
                              className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-[11px] font-bold transition ${
                                isKept
                                  ? 'bg-[#363636] text-white'
                                  : 'text-[#8C8C8C] hover:text-white'
                              }`}
                            >
                              <Check className="h-3 w-3" />
                              <span>Añadir</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Omitir ${item.match.title}`}
                              onClick={() =>
                                setExcludedIndices((prev) =>
                                  prev.includes(idx) ? prev : [...prev, idx]
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-[11px] font-bold transition ${
                                !isKept
                                  ? 'bg-[#363636] text-white'
                                  : 'text-[#8C8C8C] hover:text-white'
                              }`}
                            >
                              <X className="h-3 w-3" />
                              <span>Omitir</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-[10px] bg-[#242424] px-3 py-2 text-[11px] text-[#8C8C8C]">
                          Sin coincidencia disponible en el catálogo
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-[12px] bg-[#242424] py-2.5 text-xs font-bold text-white transition hover:bg-[#303030]"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  const lowIdx = low50Items.map(({ idx }) => idx);
                  setExcludedIndices((prev) => Array.from(new Set([...prev, ...lowIdx])));
                }}
                className="rounded-[12px] bg-[#242424] py-2.5 text-xs font-bold text-white transition hover:bg-[#303030]"
              >
                Omitir todo
              </button>
              <button
                type="button"
                disabled={selectedIndicesToSave.length === 0}
                onClick={() => void saveImportedPlaylistToLibrary(selectedIndicesToSave)}
                className="pm-accent-pill rounded-[12px] py-2.5 text-xs disabled:opacity-45"
              >
                Importar ({selectedIndicesToSave.length})
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
