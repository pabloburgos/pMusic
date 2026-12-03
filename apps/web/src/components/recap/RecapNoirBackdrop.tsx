import React from 'react';
import type { RecapStorySlideId } from '../../lib/recap-stats.ts';
import { ExoticBackdropCanvas } from '../ExoticBackdropCanvas.tsx';

export interface RecapNoirBackdropProps {
  activeSlideId: RecapStorySlideId;
  activeCoverUrl?: string;
  scrollProgress?: number; // 0..1
  isPlaying: boolean;
  reducedMotion: boolean;
  layout: 'wide' | 'vertical';
}

/**
 * Escenario oscuro pMusic (#050507) con focos de estudio blancos/plateados
 * y fondo pictórico reactivo (NowPlaying "paint") extraído de la carátula activa.
 */
export const RecapNoirBackdrop: React.FC<RecapNoirBackdropProps> = React.memo(({
  activeSlideId,
  activeCoverUrl,
  isPlaying,
  reducedMotion,
  layout,
}) => {
  const slideOffsets: Partial<Record<RecapStorySlideId, [number, number]>> = {
    intro: [0, 0],
    'first-track': [-8, 3],
    minutes: [6, -2],
    'top-track': [0, 4],
    'top-tracks': [-6, 2],
    'top-artist': [8, -3],
    'top-artists': [-5, 3],
    genres: [5, 2],
    'final-card': [0, 0],
  };
  const [shiftX, shiftY] = slideOffsets[activeSlideId] ?? [0, 0];
  const spotlightShiftX = layout === 'wide' ? shiftX : Math.round(shiftX * 0.5);
  const spotlightShiftY = shiftY;
  const isHeroSpotlight =
    activeSlideId === 'intro' ||
    activeSlideId === 'top-track' ||
    activeSlideId === 'top-artist' ||
    activeSlideId === 'final-card';

  const paintOpacity = isHeroSpotlight ? 0.34 : 0.25;

  return (
    <div
      aria-hidden="true"
      data-testid="recap-noir-backdrop"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#050507]"
    >
      {/* Capa NowPlaying "paint" viva y discreta (GPU-throttled para mantener 60fps al hacer scroll) */}
      <div
        className="absolute inset-0 transition-opacity duration-700"
        style={{
          opacity: activeCoverUrl ? paintOpacity : 0.14,
          maskImage:
            'radial-gradient(ellipse 86% 78% at 50% 48%, rgba(0,0,0,0.92) 25%, rgba(0,0,0,0.45) 68%, transparent 100%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 86% 78% at 50% 48%, rgba(0,0,0,0.92) 25%, rgba(0,0,0,0.45) 68%, transparent 100%)',
        }}
      >
        <ExoticBackdropCanvas
          style="paint"
          coverUrl={activeCoverUrl}
          crossfadeMs={900}
          isPlaying={!reducedMotion && isPlaying}
          ambientMotionEnabled={!reducedMotion}
          reducedMotionPref={reducedMotion}
          throttleFps={true}
        />
      </div>

      {/* Foco cenital de estudio principal (gradiente suave sin filtro blur pesado) */}
      <div
        className="absolute -top-[28%] left-1/2 h-[95vh] w-[92vw] max-w-[1200px] rounded-full transition-transform duration-1000 ease-out will-change-transform"
        style={{
          transform: reducedMotion
            ? 'translate3d(-50%, 0, 0)'
            : `translate3d(calc(-50% + ${spotlightShiftX}%), ${spotlightShiftY}%, 0)`,
          background: isHeroSpotlight
            ? 'radial-gradient(ellipse at 50% 30%, rgba(255,255,255,0.16) 0%, rgba(226,232,240,0.06) 36%, rgba(226,232,240,0.015) 58%, transparent 74%)'
            : 'radial-gradient(ellipse at 50% 30%, rgba(255,255,255,0.11) 0%, rgba(212,212,216,0.04) 38%, rgba(212,212,216,0.01) 58%, transparent 74%)',
        }}
      />

      {/* Haz diagonal estático de foco escénico */}
      <div
        className="absolute inset-0"
        style={{
          background:
            layout === 'wide'
              ? 'conic-gradient(from 162deg at 50% -18%, transparent 0deg, rgba(255,255,255,0.075) 14deg, rgba(255,255,255,0.025) 28deg, transparent 48deg)'
              : 'conic-gradient(from 166deg at 50% -14%, transparent 0deg, rgba(255,255,255,0.08) 12deg, rgba(255,255,255,0.02) 24deg, transparent 42deg)',
        }}
      />

      {/* Contra-luz suave inferior para mantener contraste tipográfico */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, transparent 40%, rgba(5,5,7,0.68) 100%)',
        }}
      />
    </div>
  );
});
RecapNoirBackdrop.displayName = 'RecapNoirBackdrop';
