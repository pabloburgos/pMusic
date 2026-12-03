import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Download,
  ListMusic,
  Monitor,
  RotateCcw,
  Share2,
  Smartphone,
} from 'lucide-react';
import { PMusicLogo } from '../../PMusicLogo.tsx';
import { TrackArtwork } from '../../TrackArtwork.tsx';
import type { RecapSummaryScreenProps } from '../recap-motion.ts';

export type RecapSummaryWideProps = RecapSummaryScreenProps & {
  inkTone?: 'dark' | 'light';
};

/**
 * Pantalla 14 (16:9 Panorámica): Lámina coleccionable vibrante sin cajas oscuras anidadas.
 * Cols 1-7: vista previa iridiscente conmutable (Vista 16:9 / Vista 9:16) con divisores finos.
 * Cols 8-12: botonera accesible de exportación dual (1920×1080 y 1080×1920), compartir y playlist.
 */
export const RecapSummaryWide: React.FC<RecapSummaryWideProps> = ({
  summary,
  tracksById,
  accentColor,
  reducedMotion,
  onExportPng,
  onSaveTopPlaylist,
  onReplay,
  playlistSavedState,
  exportBusy = null,
}) => {
  const [previewFormat, setPreviewFormat] = useState<'wide' | 'vertical'>('wide');

  const top1 = summary.topTracks[0];
  const topArtist = summary.topArtists[0];
  const matchedTrack = top1 ? tracksById[top1.key] : undefined;
  const heroCoverUrl =
    top1?.thumbnailUrl ??
    matchedTrack?.thumbnailHighUrl ??
    matchedTrack?.thumbnailUrl ??
    topArtist?.thumbnailUrl;

  const hasGenre = Boolean(summary.hasClassifiedGenres && summary.topGenres[0]?.genre);
  const hasStreak = summary.longestStreakDays > 0;
  const hoursFormatted = summary.totalHoursExact.toLocaleString('es-ES', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  return (
    <div
      data-testid="recap-screen-final-card"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-8 px-10 lg:gap-12 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-7): Lámina coleccionable vibrante sin cajas internas ── */}
      <div className="col-span-7 flex flex-col items-center">
        <div
          role="group"
          aria-label="Formato de vista previa"
          className="mb-4 inline-flex items-center gap-1 rounded-full bg-white/14 p-1"
        >
          <button
            type="button"
            onClick={() => setPreviewFormat('wide')}
            aria-pressed={previewFormat === 'wide'}
            className={`pm-recap-pressable inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
              previewFormat === 'wide'
                ? 'bg-white text-[#09081A]'
                : 'text-white/82 hover:text-white'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Vista 16:9</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewFormat('vertical')}
            aria-pressed={previewFormat === 'vertical'}
            className={`pm-recap-pressable inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
              previewFormat === 'vertical'
                ? 'bg-white text-[#09081A]'
                : 'text-white/82 hover:text-white'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Vista 9:16</span>
          </button>
        </div>

        {/* Lámina plasma vibrante sin rectángulos negros anidados */}
        <motion.div
          key={previewFormat}
          initial={reducedMotion ? false : { opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: reducedMotion ? 0.14 : 0.24, ease: [0.23, 1, 0.32, 1] }}
          data-testid="recap-final-poster-preview"
          className={`relative overflow-hidden rounded-[28px] border border-white/22 ${
            previewFormat === 'wide'
              ? 'aspect-video w-full max-w-[740px] p-6'
              : 'aspect-[9/16] w-[290px] max-h-[64vh] p-5'
          }`}
          style={{
            backgroundImage:
              'linear-gradient(135deg, #121038 0%, #3E125E 48%, #8F1558 82%, #0D3A69 100%)',
          }}
        >
          {/* Halos plasma saturados dentro de la lámina */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -left-16 h-64 w-64 rounded-full opacity-55"
            style={{ background: 'radial-gradient(circle, #00D4FF 0%, transparent 70%)' }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -bottom-16 h-64 w-64 rounded-full opacity-55"
            style={{ background: 'radial-gradient(circle, #FF3385 0%, transparent 70%)' }}
          />

          {previewFormat === 'wide' ? (
            /* ── PREVIEW 16:9 ABIERTO SIN CAJAS ── */
            <div className="relative z-10 flex h-full flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <PMusicLogo variant="full" size={24} color="#FFFFFF" />
                  <span className="pm-recap-display-font rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#09081A]">
                    Recap {summary.periodLabel}
                  </span>
                  {summary.startedFromLabel && (
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-medium text-white">
                      {summary.startedFromLabel}
                    </span>
                  )}
                </div>

                <div className="text-right leading-tight">
                  <div className="pm-recap-hero-font text-2xl font-extrabold text-white">
                    {summary.totalMinutes > 0
                      ? `${summary.totalMinutesFormatted} min`
                      : `${summary.totalSeconds} s`}
                  </div>
                  {summary.totalHoursExact >= 1 && (
                    <div className="text-[11px] font-semibold text-[#00D4FF]">
                      {hoursFormatted} h · {summary.totalPlays} escuchas
                    </div>
                  )}
                </div>
              </div>

              <div className="grid flex-1 grid-cols-12 items-center gap-6">
                {/* Portada #1 abierta */}
                <div className="col-span-4 flex flex-col justify-center">
                  <div className="aspect-square w-full overflow-hidden rounded-2xl border-2 border-white/30">
                    <TrackArtwork
                      trackId={top1?.key}
                      src={heroCoverUrl}
                      alt={top1?.title ?? 'pMusic Recap'}
                      title={top1?.title}
                      artistName={top1?.subtitle}
                      variant="card"
                      className="h-full w-full"
                      imgClassName="h-full w-full object-cover"
                    />
                  </div>
                  <div className="mt-2.5 min-w-0">
                    <div className="text-[10px] font-semibold text-[#B8FF3C]">Tu canción #1</div>
                    <div className="pm-recap-hero-font truncate text-lg font-extrabold text-white">
                      {top1?.title ?? 'Tu música'}
                    </div>
                    <div className="truncate text-xs text-white/80">
                      {top1?.subtitle ?? `${summary.uniqueArtists} artistas`}
                    </div>
                  </div>
                </div>

                {/* Rankings abiertos con divisores finos */}
                <div className="col-span-8 flex h-full flex-col justify-between">
                  <div className="grid flex-1 grid-cols-2 gap-5">
                    <div>
                      <div className="pm-recap-display-font text-[11px] font-semibold text-[#00D4FF]">
                        Top Canciones
                      </div>
                      <ol className="mt-2 space-y-2">
                        {summary.topTracks.slice(0, 5).map((t, idx) => (
                          <li key={t.key} className="flex items-center gap-2 text-xs">
                            <span className="pm-recap-hero-font w-4 shrink-0 text-sm font-extrabold text-[#00D4FF]">
                              {idx + 1}
                            </span>
                            <span className="min-w-0 flex-1 truncate font-semibold text-white">
                              {t.title}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-white/75">
                              {t.plays}×
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div className="border-l border-white/20 pl-5">
                      <div className="pm-recap-display-font text-[11px] font-semibold text-[#B8FF3C]">
                        Top Artistas
                      </div>
                      <ol className="mt-2 space-y-2">
                        {summary.topArtists.slice(0, 5).map((a, idx) => (
                          <li key={a.key} className="flex items-center gap-2 text-xs">
                            <span className="pm-recap-hero-font w-4 shrink-0 text-sm font-extrabold text-[#B8FF3C]">
                              {idx + 1}
                            </span>
                            <span className="min-w-0 flex-1 truncate font-semibold text-white">
                              {a.title}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-white/75">
                              {a.minutes}m
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>

                  {/* Métricas honestas en línea fina */}
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-white/22 pt-3 text-xs text-white">
                    {hasStreak && (
                      <span>
                        <span className="font-semibold text-[#FF9F1C]">Racha:</span>{' '}
                        {summary.longestStreakDays}{' '}
                        {summary.longestStreakDays === 1 ? 'día' : 'días'}
                      </span>
                    )}
                    {hasGenre && (
                      <span>
                        <span className="font-semibold text-[#10E89A]">Género:</span>{' '}
                        {summary.topGenres[0]!.genre}
                      </span>
                    )}
                    {summary.personality && (
                      <span>
                        <span className="font-semibold text-[#B8FF3C]">Perfil:</span>{' '}
                        {summary.personality.title}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* ── PREVIEW 9:16 ABIERTO SIN CAJAS ── */
            <div className="relative z-10 flex h-full flex-col justify-between gap-2.5 text-center">
              <div className="flex items-center justify-between">
                <PMusicLogo variant="mark" size={20} color="#FFFFFF" />
                <span className="pm-recap-display-font rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#09081A]">
                  Recap {summary.periodLabel}
                </span>
              </div>

              <div className="mx-auto flex flex-col items-center">
                <div className="h-24 w-24 overflow-hidden rounded-2xl border-2 border-white/30">
                  <TrackArtwork
                    trackId={top1?.key}
                    src={heroCoverUrl}
                    alt={top1?.title ?? 'pMusic Recap'}
                    title={top1?.title}
                    artistName={top1?.subtitle}
                    variant="card"
                    className="h-full w-full"
                    imgClassName="h-full w-full object-cover"
                  />
                </div>
                <div className="mt-2 text-[10px] font-semibold text-[#B8FF3C]">Tu canción #1</div>
                <div className="pm-recap-hero-font line-clamp-1 text-base font-extrabold text-white">
                  {top1?.title ?? 'Tu música'}
                </div>
                <div className="line-clamp-1 text-[11px] text-white/80">
                  {top1?.subtitle ?? ''}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 border-t border-white/22 pt-2.5 text-left">
                <div>
                  <div className="text-[10px] font-semibold text-[#00D4FF]">Top Canciones</div>
                  <ol className="mt-1 space-y-0.5 text-[10px] text-white">
                    {summary.topTracks.slice(0, 4).map((t, i) => (
                      <li key={t.key} className="truncate">
                        {i + 1}. {t.title}
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="border-l border-white/20 pl-3">
                  <div className="text-[10px] font-semibold text-[#B8FF3C]">Top Artistas</div>
                  <ol className="mt-1 space-y-0.5 text-[10px] text-white">
                    {summary.topArtists.slice(0, 4).map((a, i) => (
                      <li key={a.key} className="truncate">
                        {i + 1}. {a.title}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-white/22 pt-2 text-[10px] font-semibold text-white">
                <span>{summary.totalMinutesFormatted} min</span>
                {hasStreak && <span>· {summary.longestStreakDays}d racha</span>}
                {hasGenre && <span>· {summary.topGenres[0]!.genre}</span>}
              </div>
            </div>
          )}
        </motion.div>
      </div>

      {/* ── COLUMNA DERECHA (Cols 8-12): Acciones de descarga dual, compartir y playlist ── */}
      <div className="col-span-5 flex flex-col items-start text-left">
        <span
          className="pm-recap-display-font inline-flex items-center rounded-full px-3.5 py-1 text-xs font-semibold text-[#060608]"
          style={{ backgroundColor: accentColor || '#00D4FF' }}
        >
          Lámina coleccionable pMusic
        </span>

        <h2 className="pm-recap-hero-font mt-3 text-4xl font-extrabold leading-[1.0] tracking-tight text-white lg:text-5xl">
          Tu {summary.periodLabel} listo para guardar
        </h2>

        <p className="pm-recap-body-font mt-3 text-sm leading-relaxed text-white/82 lg:text-base">
          Exporta una imagen limpia sin controles ni datos privados en formato panorámico{' '}
          <span className="font-semibold text-white">1920×1080</span> o vertical{' '}
          <span className="font-semibold text-white">1080×1920</span>.
        </p>

        <div className="mt-6 flex w-full max-w-md flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="recap-download-wide-btn"
              disabled={exportBusy !== null}
              onClick={() => void onExportPng('wide', 'download')}
              className="pm-recap-pressable pm-recap-display-font inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-semibold text-[#09081A] hover:bg-white/92 disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{exportBusy === 'wide' ? 'Generando…' : 'Descargar 1920×1080'}</span>
            </button>

            <button
              type="button"
              data-testid="recap-download-vertical-btn"
              disabled={exportBusy !== null}
              onClick={() => void onExportPng('vertical', 'download')}
              className="pm-recap-pressable pm-recap-display-font inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-white/16 px-4 py-3 text-sm font-semibold text-white hover:bg-white/24 disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{exportBusy === 'vertical' ? 'Generando…' : 'Descargar 1080×1920'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="recap-share-btn"
              disabled={exportBusy !== null}
              onClick={() => void onExportPng(previewFormat, 'share')}
              className="pm-recap-pressable pm-recap-display-font inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-white/16 px-4 py-3 text-sm font-semibold text-white hover:bg-white/24 disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Compartir</span>
            </button>

            <button
              type="button"
              data-testid="recap-save-playlist-btn"
              disabled={playlistSavedState === 'saving' || playlistSavedState === 'saved'}
              onClick={() => void onSaveTopPlaylist()}
              className="pm-recap-pressable pm-recap-display-font inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-white/16 px-4 py-3 text-sm font-semibold text-white hover:bg-white/24 disabled:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {playlistSavedState === 'saved' ? (
                <>
                  <Check className="h-4 w-4 shrink-0 text-[#B8FF3C]" aria-hidden="true" />
                  <span>Playlist guardada</span>
                </>
              ) : playlistSavedState === 'saving' ? (
                <span>Guardando…</span>
              ) : playlistSavedState === 'error' ? (
                <span>Reintentar playlist</span>
              ) : (
                <>
                  <ListMusic className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Crear Playlist Top</span>
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            data-testid="recap-replay-btn"
            onClick={onReplay}
            className="pm-recap-pressable mt-1 inline-flex min-h-[44px] w-fit cursor-pointer items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold text-white/82 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Repetir historia desde el inicio</span>
          </button>
        </div>
      </div>
    </div>
  );
};
