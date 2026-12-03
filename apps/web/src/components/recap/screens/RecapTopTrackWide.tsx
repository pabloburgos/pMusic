import React, { useEffect, useMemo, useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ArrowRight, Radio, WifiOff } from 'lucide-react';
import { splitArtistCreditsForRecap } from '../../../lib/recap-stats.ts';
import { usePMusicStore } from '../../../store/usePMusicStore.ts';
import { PMusicLogo } from '../../PMusicLogo.tsx';
import { TrackArtwork } from '../../TrackArtwork.tsx';
import type { RecapScreenSharedProps } from '../recap-motion.ts';

gsap.registerPlugin(useGSAP);

export type RecapTopTrackWideProps = RecapScreenSharedProps & {
  inkTone?: 'dark' | 'light';
};

const SPECTRUM_BAR_FACTORS = [0.42, 0.74, 0.58, 0.96, 0.7, 0.9, 0.52, 0.8, 0.48];

function formatDurationMs(ms: number): string {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Pantalla 6 (16:9 Panorámica): Clímax Canción #1 sobre fuego térmico magenta/coral/oro.
 * Cero cajas alrededor de estadísticas: cifras monumentales flotando con divisores finos.
 */
export const RecapTopTrackWide: React.FC<RecapTopTrackWideProps> = ({
  summary,
  tracksById,
  accentColor,
  beatProgress,
  isPaused,
  reducedMotion,
  isOfflineSilent = false,
  onNext,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const vinylTweenRef = useRef<gsap.core.Tween | null>(null);
  const top1 = summary.topTracks[0] ?? null;

  const currentTrackId = usePMusicStore((s) => s.currentTrack?.id);
  const currentTrackTitle = usePMusicStore((s) => s.currentTrack?.title);
  const storeIsPlaying = usePMusicStore((s) => s.isPlaying);

  useGSAP(
    () => {
      if (reducedMotion || !top1) {
        vinylTweenRef.current = null;
        return;
      }

      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

      tl.fromTo(
        '.pm-top1-wide-teaser',
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.3 }
      )
        .fromTo(
          '.pm-top1-wide-curtain',
          { clipPath: 'inset(0% 100% 0% 0% round 28px)' },
          {
            clipPath: 'inset(0% 0% 0% 0% round 28px)',
            duration: 0.68,
            ease: 'power4.out',
            clearProps: 'clipPath',
          },
          '-=0.1'
        )
        .from(
          '.pm-top1-wide-vinyl',
          {
            x: -54,
            opacity: 0,
            duration: 0.6,
            clearProps: 'transform,opacity',
          },
          '-=0.45'
        )
        .from(
          '.pm-top1-wide-right',
          {
            x: 28,
            opacity: 0,
            duration: 0.48,
            stagger: 0.06,
            clearProps: 'transform,opacity',
          },
          '-=0.52'
        );

      vinylTweenRef.current = gsap.to('.pm-top1-wide-vinyl-spin', {
        rotation: 360,
        duration: 14,
        repeat: -1,
        ease: 'none',
        paused: isPaused,
      });
    },
    { scope: containerRef, dependencies: [reducedMotion, top1?.key], revertOnUpdate: true }
  );

  useEffect(() => {
    const tween = vinylTweenRef.current;
    if (!tween) return;
    if (isPaused || reducedMotion) tween.pause();
    else tween.play();
  }, [isPaused, reducedMotion]);

  const artistList = useMemo(
    () => (top1 ? splitArtistCreditsForRecap(top1.subtitle) : []),
    [top1]
  );

  if (!top1) {
    return (
      <div
        data-testid="recap-screen-top-track"
        className="mx-auto flex max-w-xl flex-col items-center px-8 text-center"
      >
        <p className="pm-recap-display-font text-sm font-semibold text-[#FFC43D]">
          Tu canción #1
        </p>
        <h2 className="pm-recap-hero-font mt-2 text-4xl font-extrabold text-white">
          Aún sin canción protagonista
        </h2>
        <p className="mt-3 text-base text-white/82">
          Cuando registres más reproducciones en {summary.periodLabel}, aquí aparecerá tu himno más escuchado.
        </p>
        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable pm-recap-display-font mt-7 inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#18050A]"
        >
          <span>Continuar</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const matchedTrack = tracksById[top1.key];
  const coverUrl =
    top1.thumbnailUrl ?? matchedTrack?.thumbnailHighUrl ?? matchedTrack?.thumbnailUrl;
  const safeBeat = reducedMotion || isPaused ? 0 : Math.min(1, Math.max(0, beatProgress));
  const haloScale = 1 + safeBeat * 0.09;
  const exactMins = top1.exactMinutes ?? top1.minutes;
  const matchesTop1Audio =
    !isOfflineSilent &&
    storeIsPlaying &&
    (currentTrackId === top1.key ||
      (currentTrackTitle ?? '').trim().toLowerCase() === top1.title.trim().toLowerCase());

  return (
    <div
      ref={containerRef}
      data-testid="recap-screen-top-track"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-10 px-10 lg:gap-14 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-6): Carátula #1 + Disco 2D + Espectro ── */}
      <div className="relative col-span-6 flex flex-col items-center justify-center">
        <div className="relative flex items-center justify-center pr-14 lg:pr-20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -m-6 rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(255,196,61,0.34) 0%, transparent 68%)',
              transform: `translate3d(0,0,0) scale(${haloScale.toFixed(4)})`,
              opacity: 0.6 + safeBeat * 0.35,
              transition: reducedMotion
                ? 'none'
                : 'transform 130ms var(--ease-recap-out), opacity 130ms var(--ease-recap-out)',
            }}
          />

          <div
            aria-hidden="true"
            className="pm-top1-wide-vinyl absolute right-0"
            style={{
              width: 'min(40vh, 360px)',
              height: 'min(40vh, 360px)',
            }}
          >
            <div className="pm-top1-wide-vinyl-spin relative flex h-full w-full items-center justify-center rounded-full border border-white/25 bg-[#120611]">
              <div className="absolute inset-4 rounded-full border border-white/15" />
              <div className="absolute inset-9 rounded-full border border-white/12" />
              <div className="absolute inset-14 rounded-full border border-white/12" />
              <div
                className="flex h-24 w-24 items-center justify-center rounded-full border-4 border-[#120611]"
                style={{ backgroundColor: '#FFC43D' }}
              >
                <PMusicLogo variant="mark" size={28} color="#120611" />
              </div>
            </div>
          </div>

          <div
            className="pm-top1-wide-curtain relative z-10 overflow-hidden rounded-[28px] border-2 border-white/35 bg-[#1C0616]"
            style={{
              width: 'min(43vh, 400px)',
              height: 'min(43vh, 400px)',
            }}
          >
            <TrackArtwork
              trackId={top1.key}
              src={coverUrl}
              alt={top1.title}
              title={top1.title}
              artistName={top1.subtitle}
              variant="nowplaying"
              loading="eager"
              className="h-full w-full"
              imgClassName="h-full w-full object-cover"
            />
          </div>
        </div>

        {/* Espectro 2D vivo flotante */}
        <div aria-hidden="true" className="mt-6 flex h-7 items-end gap-1.5">
          {SPECTRUM_BAR_FACTORS.map((factor, idx) => {
            const dynamicScale =
              reducedMotion || isPaused
                ? factor * 0.65
                : Math.min(1, factor * (0.45 + safeBeat * 0.78 + (idx % 2 === 0 ? 0.12 : 0)));
            return (
              <span
                key={idx}
                className="block h-full w-1.5 origin-bottom rounded-full"
                style={{
                  backgroundColor:
                    idx === 3 || idx === 5 ? '#FFC43D' : 'rgba(255, 255, 255, 0.56)',
                  transform: `scaleY(${dynamicScale.toFixed(3)})`,
                  transition: reducedMotion ? 'none' : 'transform 120ms var(--ease-recap-out)',
                }}
              />
            );
          })}
        </div>
      </div>

      {/* ── COLUMNA DERECHA (Cols 7-12): Numeral #1 a sangre + cifras abiertas sin cajas ── */}
      <div className="col-span-6 flex flex-col items-start text-left">
        <div className="pm-top1-wide-teaser flex flex-wrap items-center gap-2.5">
          <span
            className="pm-recap-display-font inline-flex items-center rounded-full px-3.5 py-1 text-sm font-semibold text-[#18050A]"
            style={{ backgroundColor: '#FFC43D' }}
          >
            Tu canción #1
          </span>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white">
            {isOfflineSilent ? (
              <>
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sin conexión · Silencio</span>
              </>
            ) : matchesTop1Audio ? (
              <>
                <Radio className="h-3.5 w-3.5" style={{ color: '#FFC43D' }} aria-hidden="true" />
                <span>Sonando en vivo</span>
              </>
            ) : (
              <span>Tu himno del periodo</span>
            )}
          </span>
        </div>

        <div
          className="pm-top1-wide-right pm-recap-hero-font mt-3 font-extrabold tracking-[-0.04em] text-[#FFC43D]"
          style={{
            fontSize: 'clamp(4.4rem, 8.5vw, 7.8rem)',
            lineHeight: 0.84,
          }}
        >
          #1
        </div>

        <h2
          className="pm-top1-wide-right pm-recap-hero-font mt-2 line-clamp-2 font-extrabold tracking-tight text-white"
          style={{
            fontSize: 'clamp(2.2rem, 3.8vw, 3.5rem)',
            lineHeight: 1.0,
          }}
        >
          {top1.title}
        </h2>

        <p className="pm-top1-wide-right pm-recap-editorial-font mt-2 text-xl font-semibold text-white/85 lg:text-2xl">
          {artistList.join(' · ')}
        </p>

        {/* Cifras abiertas con divisor vertical fino — cero cajas */}
        <div className="pm-top1-wide-right mt-6 flex flex-wrap items-center gap-8 border-t border-white/24 pt-5">
          <div>
            <div className="pm-recap-hero-font text-5xl font-extrabold tabular-nums text-white lg:text-6xl">
              {top1.plays.toLocaleString('es-ES')}
            </div>
            <div className="text-xs font-semibold text-white/80">
              {top1.plays === 1 ? 'reproducción' : 'veces escuchada'}
            </div>
          </div>

          <div className="h-11 w-px bg-white/24" aria-hidden="true" />

          <div>
            <div
              className="pm-recap-hero-font text-5xl font-extrabold tabular-nums lg:text-6xl"
              style={{ color: accentColor || '#FFC43D' }}
            >
              {exactMins.toLocaleString('es-ES')} min
            </div>
            <div className="text-xs font-semibold text-white/80">tiempo real acumulado</div>
          </div>

          {summary.topTrackDurationMs && summary.topTrackDurationMs > 0 && (
            <>
              <div className="h-11 w-px bg-white/24" aria-hidden="true" />
              <div>
                <div className="font-mono text-3xl font-semibold tabular-nums text-white">
                  {formatDurationMs(summary.topTrackDurationMs)}
                </div>
                <div className="text-xs font-semibold text-white/80">duración</div>
              </div>
            </>
          )}
        </div>

        <div className="pm-top1-wide-right mt-8">
          <button
            type="button"
            onClick={onNext}
            data-testid="recap-top-track-next-btn"
            className="pm-recap-pressable pm-recap-display-font inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-white px-7 py-3 text-base font-semibold text-[#18050A] hover:bg-white/92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <span>Siguiente capítulo</span>
            <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
