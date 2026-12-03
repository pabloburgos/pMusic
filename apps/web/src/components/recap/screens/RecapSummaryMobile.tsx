import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Download,
  Flame,
  ListMusic,
  Loader2,
  RotateCcw,
  Share2,
  Sparkles,
} from 'lucide-react';
import { PMusicLogo } from '../../PMusicLogo.tsx';
import {
  formatRecapExactDuration,
  formatRecapExactHours,
  getRecapInitials,
  recapLevelItemVariants,
  type RecapSummaryScreenProps,
  useRecapCoverUrl,
} from '../recap-motion.ts';

/**
 * Pantalla 14 (9:16 móvil): Póster térmico iridiscente abierto (SIN cajas negras anidadas)
 * + botonera táctil >= 44px contenida en 100dvh (390×844).
 */
export const RecapSummaryMobile: React.FC<RecapSummaryScreenProps> = ({
  summary,
  tracksById,
  accentColor,
  beatProgress,
  isPaused,
  reducedMotion,
  onExportPng,
  onSaveTopPlaylist,
  onReplay,
  playlistSavedState,
  exportBusy = null,
}) => {
  const topTrack = summary.topTracks[0] ?? null;
  const topArtist = summary.topArtists[0] ?? null;
  const topGenre =
    summary.hasClassifiedGenres && summary.topGenres[0] ? summary.topGenres[0] : null;
  const streakDays = summary.longestStreakDays > 0 ? summary.longestStreakDays : 0;

  const matchedTopTrack = topTrack ? tracksById[topTrack.key] : undefined;
  const resolvedCover = useRecapCoverUrl(
    topTrack?.key ?? matchedTopTrack?.id,
    topTrack?.thumbnailUrl ?? matchedTopTrack?.thumbnailUrl
  );
  const [coverFailed, setCoverFailed] = useState(false);

  useEffect(() => {
    setCoverFailed(false);
  }, [resolvedCover, topTrack?.key]);

  const activeBeat = !isPaused && !reducedMotion ? Math.min(1, Math.max(0, beatProgress)) : 0;
  const borderGlowOpacity = 0.28 + activeBeat * 0.24;

  const totalTimeHeadline =
    summary.totalMinutes > 0
      ? `${summary.totalMinutesFormatted} min`
      : summary.totalSeconds > 0
        ? `${summary.totalSeconds.toLocaleString('es-ES')} s`
        : '0 min';

  const totalHoursText = formatRecapExactHours(summary.totalHoursExact);
  const compactTracks = summary.topTracks.slice(0, 4);

  const playlistLabel =
    playlistSavedState === 'saving'
      ? 'Creando playlist…'
      : playlistSavedState === 'saved'
        ? 'Playlist guardada'
        : playlistSavedState === 'error'
          ? 'Reintentar playlist Top'
          : 'Crear Playlist Top';

  const stopNav = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <section
      data-recap-mobile="summary"
      data-recap-paused={isPaused || reducedMotion ? 'true' : 'false'}
      aria-label="Resumen pMusic Recap"
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-4 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-white select-none"
    >
      {/* Lámina abierta iridiscente (sin cajas negras internas; solo filete exterior y divisores finos) */}
      <motion.article
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0, reducedMotion }}
        className="relative flex min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-[26px] border px-4 py-3.5"
        style={{
          borderColor: `rgba(255, 255, 255, ${borderGlowOpacity.toFixed(2)})`,
          background:
            'linear-gradient(155deg, rgba(255,255,255,0.10) 0%, rgba(12,11,32,0.34) 55%, rgba(255,51,133,0.12) 100%)',
        }}
      >
        {/* Cabecera abierta */}
        <div className="flex items-center justify-between gap-2 border-b border-white/16 pb-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-[#060608] ring-1 ring-white/20">
              <PMusicLogo variant="mark" size={16} color="#FFFFFF" />
            </span>
            <div className="min-w-0">
              <p className="pm-recap-display-font truncate text-[14px] leading-tight font-bold text-white">
                pMusic Recap · {summary.periodLabel}
              </p>
              {summary.startedFromLabel && (
                <p className="truncate text-[12px] font-medium text-white/75">
                  Registro real {summary.startedFromLabel}
                </p>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right">
            <p className="pm-recap-hero-font tabular-nums text-[22px] leading-none font-extrabold text-white">
              {totalTimeHeadline}
            </p>
            {totalHoursText && (
              <p className="pm-recap-body-font tabular-nums text-[12px] font-semibold text-[#00D4FF]">
                {totalHoursText}
              </p>
            )}
          </div>
        </div>

        {/* Protagonista abierto: #1 Canción + #1 Artista con divisores finos */}
        <div className="mt-2 flex flex-col gap-2 border-b border-white/16 pb-2.5">
          {topTrack && (
            <div className="flex items-center gap-3">
              <div
                className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[14px] border border-white/25 bg-[#121038]"
              >
                {resolvedCover && !coverFailed ? (
                  <img
                    src={resolvedCover}
                    alt={topTrack.title}
                    onError={() => setCoverFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-full w-full items-center justify-center text-sm font-extrabold text-white"
                    style={{
                      background: `radial-gradient(circle at 30% 30%, ${accentColor}, #121038 78%)`,
                    }}
                  >
                    {getRecapInitials(topTrack.title)}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="pm-recap-display-font text-[12px] font-bold text-[#FF3385]">
                  #1 Canción
                </p>
                <p className="pm-recap-hero-font truncate text-[18px] leading-tight font-extrabold text-white">
                  {topTrack.title}
                </p>
                <p className="pm-recap-body-font truncate text-[12px] font-medium text-white/80">
                  {topTrack.subtitle || 'Artista'} · {topTrack.plays} rep.
                </p>
              </div>
            </div>
          )}

          {topArtist && (
            <div className="flex items-baseline justify-between gap-2 pt-0.5">
              <div className="flex min-w-0 items-baseline gap-2">
                <span className="pm-recap-display-font shrink-0 text-[12px] font-bold text-[#FF9F1C]">
                  #1 Artista
                </span>
                <span className="pm-recap-editorial-font truncate text-[15px] font-bold text-white">
                  {topArtist.title}
                </span>
              </div>
              <span className="shrink-0 tabular-nums text-[12px] font-semibold text-white/80">
                {formatRecapExactDuration(topArtist.exactMinutes, topArtist.minutes, topArtist.durationSec)}
              </span>
            </div>
          )}

          {(topGenre || streakDays > 0) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {topGenre && (
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#B8FF3C]">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-[170px]">#1 {topGenre.genre}</span>
                </span>
              )}
              {streakDays > 0 && (
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#00D4FF]">
                  <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">
                    Racha {streakDays} {streakDays === 1 ? 'día' : 'días'}
                  </span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Ranking abierto sin cajas */}
        {compactTracks.length > 0 && (
          <div className="mt-2 flex min-h-0 flex-1 flex-col justify-center">
            <p className="pm-recap-display-font mb-1 text-[12px] font-semibold text-white/75">
              Tus favoritas
            </p>
            <ol className="flex flex-col divide-y divide-white/12">
              {compactTracks.map((item, idx) => (
                <li
                  key={item.key}
                  className="flex items-center justify-between gap-2 py-1"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="pm-recap-hero-font w-4 shrink-0 text-center text-[14px] font-extrabold tabular-nums"
                      style={{ color: idx === 0 ? '#FF3385' : '#00D4FF' }}
                    >
                      {idx + 1}
                    </span>
                    <span className="pm-recap-body-font truncate text-[13px] font-semibold text-white">
                      {item.title}
                    </span>
                  </div>
                  <span className="shrink-0 tabular-nums text-[12px] font-semibold text-white/78">
                    {item.plays}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </motion.article>

      {/* Botonera táctil >= 44px con stopPropagation */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.06, reducedMotion }}
        data-recap-interactive="true"
        onPointerDown={stopNav}
        onClick={stopNav}
        className="mt-2 flex shrink-0 flex-col gap-1.5"
      >
        <button
          type="button"
          data-recap-interactive="true"
          disabled={playlistSavedState === 'saving' || playlistSavedState === 'saved' || summary.topTracks.length === 0}
          onClick={() => void onSaveTopPlaylist()}
          className="pm-recap-pressable inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-5 py-2 text-[14px] font-bold text-[#060608] touch-manipulation disabled:cursor-default disabled:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {playlistSavedState === 'saving' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : playlistSavedState === 'saved' ? (
            <Check className="h-4 w-4 text-[#059669]" aria-hidden="true" />
          ) : (
            <ListMusic className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{playlistLabel}</span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-recap-interactive="true"
            disabled={exportBusy !== null}
            onClick={() => void onExportPng('vertical', 'download')}
            className="pm-recap-pressable inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/24 bg-white/12 px-3 py-2 text-[13px] font-semibold text-white touch-manipulation disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {exportBusy === 'vertical' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Guardar 9:16</span>
          </button>

          <button
            type="button"
            data-recap-interactive="true"
            disabled={exportBusy !== null}
            onClick={() => void onExportPng('wide', 'download')}
            className="pm-recap-pressable inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/24 bg-white/12 px-3 py-2 text-[13px] font-semibold text-white touch-manipulation disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {exportBusy === 'wide' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Guardar 16:9</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-recap-interactive="true"
            disabled={exportBusy !== null}
            onClick={() => void onExportPng('vertical', 'share')}
            className="pm-recap-pressable inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-2 text-[13px] font-semibold text-white touch-manipulation disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Compartir</span>
          </button>

          <button
            type="button"
            data-recap-interactive="true"
            onClick={onReplay}
            className="pm-recap-pressable inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-2 text-[13px] font-semibold text-white touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Repetir</span>
          </button>
        </div>
      </motion.div>
    </section>
  );
};
