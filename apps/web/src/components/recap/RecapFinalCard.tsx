import React from 'react';
import type { RecapSummary } from '../../lib/recap-stats.ts';
import { Recap2026Logo } from './Recap2026Logo.tsx';
import { RecapHoverCover } from './RecapHoverCover.tsx';

export interface RecapFinalCardProps {
  summary: RecapSummary;
  layout: 'vertical' | 'wide';
  reducedMotion?: boolean;
}

/**
 * Tarjeta resumen final con distribución fiel al cierre de Spotify Wrapped,
 * reinterpretada en estética oscura pMusic con foco y color sutil del #1 (cero cajas cuadradas).
 */
export const RecapFinalCard: React.FC<RecapFinalCardProps> = ({
  summary,
  layout,
  reducedMotion = false,
}) => {
  const topTrack = summary.topTracks[0] ?? null;
  const topArtist = summary.topArtists[0] ?? null;
  const heroCoverUrl = topTrack?.thumbnailUrl || topArtist?.thumbnailUrl;
  const heroTrackId = topTrack?.key;
  const heroTitle = topTrack?.title || topArtist?.title || 'pMusic Recap';

  const artists = summary.topArtists.slice(0, 5);
  const tracks = summary.topTracks.slice(0, 5);

  const primaryGenre = summary.hasClassifiedGenres ? summary.topGenres[0]?.genre ?? null : null;
  const rightMetricLabel = primaryGenre ? 'Género principal' : 'Escuchas';
  const rightMetricValue = primaryGenre || summary.totalPlays.toLocaleString('es-ES');

  if (layout === 'vertical') {
    return (
      <div
        data-testid="recap-final-card-vertical"
        className="relative flex w-full max-w-[360px] flex-col justify-between overflow-hidden rounded-[26px] border border-white/15 bg-[#09090c] p-5 text-white shadow-[0_32px_90px_rgba(0,0,0,0.85)]"
      >
        {/* Foco de estudio cenital dentro de la tarjeta */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 left-1/2 h-64 w-80 -translate-x-1/2 rounded-full opacity-75 blur-[42px]"
          style={{
            background:
              'radial-gradient(circle, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.04) 55%, transparent 78%)',
          }}
        />

        {/* 1. Carátula protagonista #1 arriba */}
        <div className="relative z-10 flex flex-col items-center">
          <RecapHoverCover
            trackId={heroTrackId}
            src={heroCoverUrl}
            title={heroTitle}
            sizeClass="w-36 h-36 sm:w-40 sm:h-40"
            roundedClass="rounded-[16px]"
            reducedMotion={reducedMotion}
          />
          {topTrack && (
            <div className="mt-2.5 text-center">
              <p className="truncate max-w-[260px] text-[13px] font-bold tracking-tight text-white">
                {topTrack.title}
              </p>
              {topTrack.subtitle && (
                <p className="truncate max-w-[240px] text-[11px] font-medium text-white/60">
                  {topTrack.subtitle}
                </p>
              )}
            </div>
          )}
        </div>

        {/* 2. Dos columnas centrales: Top Artistas (izq) | Top Canciones (der) */}
        <div className="relative z-10 mt-4 grid grid-cols-2 gap-4 border-t border-white/10 pt-3.5">
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-semibold tracking-[0.14em] text-white/55 uppercase">
              Top Artistas
            </p>
            <ol className="mt-1.5 space-y-1">
              {artists.map((ar, idx) => (
                <li key={`fc-v-ar-${ar.key}-${idx}`} className="flex items-baseline gap-1.5 text-[12px]">
                  <span className="font-mono text-[11px] font-bold text-white/45">{idx + 1}</span>
                  <span className="truncate font-semibold text-white">{ar.title}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="min-w-0">
            <p className="font-mono text-[10px] font-semibold tracking-[0.14em] text-white/55 uppercase">
              Top Canciones
            </p>
            <ol className="mt-1.5 space-y-1">
              {tracks.map((tr, idx) => (
                <li key={`fc-v-tr-${tr.key}-${idx}`} className="flex items-baseline gap-1.5 text-[12px]">
                  <span className="font-mono text-[11px] font-bold text-white/45">{idx + 1}</span>
                  <span className="truncate font-semibold text-white">{tr.title}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* 3. Bloque inferior doble: Minutos escuchados | Género principal (o Escuchas) */}
        <div className="relative z-10 mt-4 grid grid-cols-2 gap-4 border-t border-white/10 pt-3.5">
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-semibold tracking-[0.12em] text-white/55 uppercase">
              Minutos escuchados
            </p>
            <p className="pm-recap-hero-font mt-0.5 truncate text-[24px] font-black leading-none tracking-tight text-white">
              {summary.totalMinutesFormatted}
            </p>
          </div>

          <div className="min-w-0">
            <p className="font-mono text-[10px] font-semibold tracking-[0.12em] text-white/55 uppercase">
              {rightMetricLabel}
            </p>
            <p className="pm-recap-hero-font mt-0.5 truncate text-[19px] font-black leading-tight tracking-tight text-white">
              {rightMetricValue}
            </p>
          </div>
        </div>

        {/* 4. Pie con marca pMusic Recap 2026 */}
        <div className="relative z-10 mt-4 border-t border-white/10 pt-3">
          <Recap2026Logo
            variant="card"
            yearLabel={summary.periodLabel}
            color="#FFFFFF"
            accentColor="#D4D4D8"
            className="w-full"
          />
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="recap-final-card-wide"
      className="relative grid w-full max-w-[920px] grid-cols-[auto_1fr] items-center gap-8 overflow-hidden rounded-[28px] border border-white/15 bg-[#09090c] p-8 text-white shadow-[0_38px_110px_rgba(0,0,0,0.88)]"
    >
      {/* Foco de estudio cenital dentro de la tarjeta panorámica */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 left-1/3 h-80 w-[34rem] -translate-x-1/2 rounded-full opacity-75 blur-[56px]"
        style={{
          background:
            'radial-gradient(circle, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.04) 55%, transparent 78%)',
        }}
      />

      {/* Columna izquierda: Carátula protagonista #1 */}
      <div className="relative z-10 flex flex-col items-start">
        <RecapHoverCover
          trackId={heroTrackId}
          src={heroCoverUrl}
          title={heroTitle}
          sizeClass="w-60 h-60 lg:w-68 lg:h-68"
          roundedClass="rounded-[20px]"
          reducedMotion={reducedMotion}
          priorityBadge="#1"
        />
        {topTrack && (
          <div className="mt-3 max-w-[270px]">
            <p className="truncate text-[16px] font-extrabold tracking-tight text-white">
              {topTrack.title}
            </p>
            {topTrack.subtitle && (
              <p className="truncate text-[12px] font-medium text-white/60">
                {topTrack.subtitle}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Columna derecha: 2 columnas Top + 2 métricas inferiores + Logo footer */}
      <div className="relative z-10 flex min-w-0 flex-col justify-between gap-6">
        <div className="grid grid-cols-2 gap-6">
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold tracking-[0.16em] text-white/55 uppercase">
              Top Artistas
            </p>
            <ol className="mt-2.5 space-y-2">
              {artists.map((ar, idx) => (
                <li key={`fc-w-ar-${ar.key}-${idx}`} className="flex items-baseline gap-2.5 text-[15px]">
                  <span className="font-mono text-[12px] font-bold text-white/40">{idx + 1}</span>
                  <span className="truncate font-bold tracking-tight text-white">{ar.title}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold tracking-[0.16em] text-white/55 uppercase">
              Top Canciones
            </p>
            <ol className="mt-2.5 space-y-2">
              {tracks.map((tr, idx) => (
                <li key={`fc-w-tr-${tr.key}-${idx}`} className="flex items-baseline gap-2.5 text-[15px]">
                  <span className="font-mono text-[12px] font-bold text-white/40">{idx + 1}</span>
                  <span className="truncate font-bold tracking-tight text-white">{tr.title}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 border-t border-white/10 pt-4">
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold tracking-[0.14em] text-white/55 uppercase">
              Minutos escuchados
            </p>
            <p className="pm-recap-hero-font mt-1 truncate text-[34px] font-black leading-none tracking-tight text-white">
              {summary.totalMinutesFormatted}
            </p>
          </div>

          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold tracking-[0.14em] text-white/55 uppercase">
              {rightMetricLabel}
            </p>
            <p className="pm-recap-hero-font mt-1 truncate text-[26px] font-black leading-tight tracking-tight text-white">
              {rightMetricValue}
            </p>
          </div>
        </div>

        <div className="border-t border-white/10 pt-3.5">
          <Recap2026Logo
            variant="card"
            yearLabel={summary.periodLabel}
            color="#FFFFFF"
            accentColor="#D4D4D8"
            className="w-full"
          />
        </div>
      </div>
    </div>
  );
};
