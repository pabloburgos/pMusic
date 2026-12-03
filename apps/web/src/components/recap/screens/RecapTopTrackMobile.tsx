import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ArrowRight, Disc3 } from 'lucide-react';
import { splitArtistCreditsForRecap } from '../../../lib/recap-stats.ts';
import {
  formatRecapExactDuration,
  getRecapInitials,
  type RecapScreenSharedProps,
  useRecapCoverUrl,
} from '../recap-motion.ts';

gsap.registerPlugin(useGSAP);

/**
 * Pantalla 6 (9:16 móvil): Clímax Canción #1 — Fuego térmico a sangre.
 * Cero rectángulos o cajas alrededor de métricas; cifras monumentales flotando con divisor fino.
 */
export const RecapTopTrackMobile: React.FC<RecapScreenSharedProps> = ({
  summary,
  tracksById,
  accentColor,
  beatProgress,
  isPaused,
  reducedMotion,
  isOfflineSilent = false,
  onNext,
}) => {
  const containerRef = useRef<HTMLElement | null>(null);
  const introTlRef = useRef<gsap.core.Timeline | null>(null);
  const vinylTweenRef = useRef<gsap.core.Tween | null>(null);

  const topTrack = summary.topTracks[0] ?? null;
  const matchedTrack = topTrack ? tracksById[topTrack.key] : undefined;
  const rawThumb = topTrack?.thumbnailUrl ?? matchedTrack?.thumbnailUrl;
  const resolvedCover = useRecapCoverUrl(topTrack?.key ?? matchedTrack?.id, rawThumb);
  const [coverFailed, setCoverFailed] = useState(false);

  useEffect(() => {
    setCoverFailed(false);
  }, [resolvedCover, topTrack?.key]);

  const artistCredits = useMemo(() => {
    if (!topTrack) return [];
    const fallbackJoined = matchedTrack?.artists?.map((a) => a.name).join(', ');
    return splitArtistCreditsForRecap(topTrack.subtitle || fallbackJoined);
  }, [topTrack, matchedTrack]);

  const exactDurationLabel = useMemo(() => {
    if (!topTrack) return '0 min';
    return formatRecapExactDuration(
      topTrack.exactMinutes,
      topTrack.minutes,
      topTrack.durationSec
    );
  }, [topTrack]);

  const activeBeat = !isPaused && !reducedMotion ? Math.min(1, Math.max(0, beatProgress)) : 0;
  const ringScale = 1 + activeBeat * 0.075;
  const coverBeatScale = 1 + activeBeat * 0.025;

  useGSAP(
    () => {
      const scope = containerRef.current;
      if (!scope || !topTrack) return;

      const teaser = scope.querySelector('[data-top-el="teaser"]');
      const rank = scope.querySelector('[data-top-el="rank"]');
      const curtain = scope.querySelector('[data-top-el="curtain"]');
      const vinyl = scope.querySelector('[data-top-el="vinyl"]');
      const rings = scope.querySelectorAll('[data-top-el="ring"]');
      const meta = scope.querySelector('[data-top-el="meta"]');
      const stats = scope.querySelector('[data-top-el="stats"]');
      const cta = scope.querySelector('[data-top-el="cta"]');

      if (reducedMotion) {
        gsap.set([teaser, rank, curtain, vinyl, rings, meta, stats, cta].filter(Boolean), {
          opacity: 1,
          scale: 1,
          x: 0,
          y: 0,
          clipPath: 'inset(0% 0% 0% 0% round 28px)',
          clearProps: 'transform',
        });
        introTlRef.current = null;
        vinylTweenRef.current = null;
        return;
      }

      const tl = gsap.timeline({
        defaults: { ease: 'power3.out' },
      });

      if (teaser) {
        tl.fromTo(teaser, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.34 }, 0);
      }
      if (rank) {
        tl.fromTo(
          rank,
          { opacity: 0, scale: 0.92 },
          { opacity: 1, scale: 1.04, duration: 0.38, ease: 'back.out(1.6)' },
          0.08
        ).to(rank, { scale: 1, duration: 0.25 }, 0.48);
      }

      if (curtain) {
        tl.fromTo(
          curtain,
          {
            clipPath: 'inset(100% 0% 0% 0% round 28px)',
            opacity: 0.2,
            scale: 0.94,
          },
          {
            clipPath: 'inset(0% 0% 0% 0% round 28px)',
            opacity: 1,
            scale: 1,
            duration: 0.62,
            ease: 'power3.out',
          },
          0.45
        );
      }
      if (vinyl) {
        tl.fromTo(
          vinyl,
          { opacity: 0, x: -24, scale: 0.94 },
          { opacity: 1, x: 0, scale: 1, duration: 0.56, ease: 'power3.out' },
          0.56
        );
      }
      if (rings.length > 0) {
        tl.fromTo(
          rings,
          { opacity: 0, scale: 0.92 },
          { opacity: 1, scale: 1, stagger: 0.08, duration: 0.45 },
          0.62
        );
      }

      if (meta) {
        tl.fromTo(
          meta,
          { opacity: 0, y: 14, scale: 0.96 },
          { opacity: 1, y: 0, scale: 1, duration: 0.42 },
          0.82
        );
      }
      if (stats) {
        tl.fromTo(stats, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.38 }, 0.94);
      }
      if (cta) {
        tl.fromTo(cta, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.3 }, 1.06);
      }

      if (isPaused) {
        tl.progress(1);
      }

      introTlRef.current = tl;

      if (vinyl) {
        vinylTweenRef.current = gsap.to(vinyl, {
          rotation: 360,
          duration: 14,
          repeat: -1,
          ease: 'none',
          delay: 0.7,
          paused: isPaused,
        });
      }
    },
    { scope: containerRef, dependencies: [reducedMotion, topTrack?.key], revertOnUpdate: true }
  );

  useEffect(() => {
    const tl = introTlRef.current;
    const vinylTween = vinylTweenRef.current;
    if (reducedMotion) return;

    if (isPaused) {
      // Complete entrance immediately instead of freezing at opacity 0; pause only continuous vinyl spin
      if (tl && tl.progress() < 1) {
        tl.progress(1);
      }
      vinylTween?.pause();
    } else {
      vinylTween?.resume();
    }
  }, [isPaused, reducedMotion]);

  if (!topTrack) {
    return (
      <section
        data-recap-mobile="top-track"
        aria-label="Canción número 1"
        className="relative flex h-[100dvh] w-full flex-col items-center justify-between overflow-hidden px-6 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-center text-white select-none"
      >
        <span className="pm-recap-display-font text-[14px] font-semibold text-white/85">
          Tu canción #1
        </span>

        <div className="flex flex-col items-center">
          <Disc3 className="h-14 w-14 text-white/75" aria-hidden="true" />
          <h2 className="pm-recap-hero-font mt-5 max-w-[16ch] text-[clamp(1.9rem,8.5vw,2.5rem)] leading-[0.96] font-extrabold tracking-[-0.03em] text-white">
            Aún no hay una canción #1 en este periodo
          </h2>
          <p className="pm-recap-body-font mt-3 max-w-[28ch] text-[15px] leading-[1.45] text-white/80">
            Cuando acumules escuchas en {summary.periodLabel}, aquí aparecerá tu tema más repetido.
          </p>
        </div>

        <button
          type="button"
          data-recap-interactive="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onNext();
          }}
          className="pm-recap-pressable inline-flex min-h-[46px] min-w-[190px] cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-7 py-2.5 text-[15px] font-bold text-[#060608] touch-manipulation"
        >
          <span>Siguiente capítulo</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </section>
    );
  }

  return (
    <section
      ref={containerRef}
      data-recap-mobile="top-track"
      data-recap-paused={isPaused || reducedMotion ? 'true' : 'false'}
      aria-label={`Tu canción número 1: ${topTrack.title}`}
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-5 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-white select-none"
    >
      {/* Nivel 1: Teaser + N.º 1 flotando */}
      <div className="flex flex-col items-center text-center">
        <p
          data-top-el="teaser"
          className="pm-recap-body-font text-[14px] font-semibold tracking-[-0.01em] text-white/85"
        >
          La canción que no pudiste soltar
        </p>

        <div data-top-el="rank" className="mt-1 flex items-baseline gap-2.5">
          <span
            className="pm-recap-hero-font text-[clamp(2.4rem,10.5vw,3.25rem)] leading-[0.86] font-extrabold tracking-[-0.03em]"
            style={{ color: '#FFC43D' }}
          >
            N.º 1
          </span>
          <span className="pm-recap-display-font text-[14px] font-semibold text-white/85">
            {summary.periodLabel}
          </span>
        </div>
      </div>

      {/* Nivel 2: Anillos térmicos 2D + Vinilo plano + Carátula en cortina clip-path */}
      <div className="relative flex flex-1 flex-col items-center justify-center">
        <div className="relative flex items-center justify-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
            style={{
              transform: `translate3d(0, 0, 0) scale(${ringScale.toFixed(4)})`,
              transition: reducedMotion ? 'none' : 'transform 140ms var(--ease-recap-out)',
            }}
          >
            <span
              data-top-el="ring"
              className="absolute h-[min(56vw,224px)] w-[min(56vw,224px)] rounded-full border-2"
              style={{ borderColor: `${accentColor}66` }}
            />
            <span
              data-top-el="ring"
              className="absolute h-[min(66vw,264px)] w-[min(66vw,264px)] rounded-full border"
              style={{ borderColor: '#FFC43D4D' }}
            />
            <span
              data-top-el="ring"
              className="absolute h-[min(76vw,304px)] w-[min(76vw,304px)] rounded-full border"
              style={{ borderColor: '#FF5E3A38' }}
            />
          </div>

          <div
            className="relative flex items-center justify-center"
            style={{
              transform: `translate3d(0, 0, 0) scale(${coverBeatScale.toFixed(4)})`,
              transition: reducedMotion ? 'none' : 'transform 150ms var(--ease-recap-out)',
            }}
          >
            {/* Disco vinilo 2D plano */}
            <div
              data-top-el="vinyl"
              aria-hidden="true"
              className="absolute -right-7 flex h-[min(42vw,168px)] w-[min(42vw,168px)] items-center justify-center rounded-full border border-white/20 bg-[#120710]"
              style={{
                backgroundImage:
                  'repeating-radial-gradient(circle at center, rgba(255,255,255,0.1) 0px, rgba(255,255,255,0.1) 1px, transparent 1px, transparent 8px)',
              }}
            >
              <span
                className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#120710]"
                style={{ backgroundColor: '#FFC43D' }}
              >
                <span className="h-3 w-3 rounded-full bg-[#120710]" />
              </span>
            </div>

            {/* Carátula #1 */}
            <div
              data-top-el="curtain"
              className="relative z-10 h-[min(48vw,192px)] w-[min(48vw,192px)] overflow-hidden rounded-[26px] border-2 border-white/30 bg-[#23061A]"
            >
              {resolvedCover && !coverFailed ? (
                <img
                  src={resolvedCover}
                  alt={`Portada de ${topTrack.title}`}
                  onError={() => setCoverFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-full w-full items-center justify-center"
                  style={{
                    background: `radial-gradient(circle at 30% 25%, ${accentColor}, #34072A 78%)`,
                  }}
                >
                  <span className="pm-recap-hero-font text-5xl font-extrabold text-white">
                    {getRecapInitials(topTrack.title)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Título globo + créditos abiertos (sin cajas) */}
        <div data-top-el="meta" className="mt-4 flex w-full max-w-[340px] flex-col items-center text-center">
          <h2 className="pm-recap-hero-font line-clamp-2 text-[clamp(1.75rem,7.8vw,2.45rem)] leading-[0.95] font-extrabold tracking-[-0.025em] text-white">
            {topTrack.title}
          </h2>

          <p className="pm-recap-editorial-font mt-1.5 line-clamp-1 text-[16px] font-bold text-white/90">
            {artistCredits.join(' · ')}
          </p>
        </div>

        {/* Nivel 3: Cifras monumentales flotando a sangre con divisor editorial fino (ZERO cajas) */}
        <div
          data-top-el="stats"
          className="mt-4 flex w-full max-w-[320px] items-center justify-center gap-6"
        >
          <div className="flex flex-col items-center text-center">
            <span className="pm-recap-hero-font tabular-nums text-[clamp(2.35rem,10vw,3.1rem)] leading-[0.86] font-extrabold text-white">
              {topTrack.plays.toLocaleString('es-ES')}
            </span>
            <span className="pm-recap-body-font mt-1 text-[13px] font-semibold text-white/82">
              {topTrack.plays === 1 ? 'reproducción' : 'reproducciones'}
            </span>
          </div>

          <span aria-hidden="true" className="h-11 w-px bg-white/30" />

          <div className="flex flex-col items-center text-center">
            <span className="pm-recap-hero-font tabular-nums text-[clamp(2rem,8.6vw,2.65rem)] leading-[0.88] font-extrabold text-[#FFC43D]">
              {exactDurationLabel}
            </span>
            <span className="pm-recap-body-font mt-1 text-[13px] font-semibold text-white/82">
              de escucha real
            </span>
          </div>
        </div>
      </div>

      {/* Pie discreto y acción */}
      <div data-top-el="cta" className="flex flex-col items-center gap-1.5">
        {isOfflineSilent && (
          <span className="text-[12px] font-medium text-white/75">
            Sin conexión · tema no descargado
          </span>
        )}
        <button
          type="button"
          data-recap-interactive="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onNext();
          }}
          className="pm-recap-pressable inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-6 py-2 text-[14px] font-bold text-[#060608] touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span>Siguiente</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
};
