import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ArrowRight } from 'lucide-react';
import { PMusicLogo } from '../../PMusicLogo.tsx';
import type { RecapScreenSharedProps } from '../recap-motion.ts';

gsap.registerPlugin(useGSAP);

interface OrbitCapsule {
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotate: number;
}

const ORBIT_CAPSULES: readonly OrbitCapsule[] = [
  { color: '#00D4FF', x: -96, y: -48, w: 22, h: 9, rotate: -24 },
  { color: '#FF2E93', x: 98, y: -44, w: 18, h: 9, rotate: 22 },
  { color: '#B8FF3C', x: -110, y: 8, w: 13, h: 13, rotate: 0 },
  { color: '#00D4FF', x: 108, y: 12, w: 22, h: 9, rotate: -18 },
  { color: '#FF2E93', x: -72, y: 54, w: 18, h: 9, rotate: 24 },
  { color: '#B8FF3C', x: 74, y: 54, w: 11, h: 11, rotate: 0 },
];

/**
 * Pantalla 1 (9:16 móvil): Portada Viva — Plasma iridiscente 2D + sello 'p'-auricular.
 * Cero cajas o bordes de tablero; tipografía globo flotando sobre el plasma.
 */
export const RecapIntroMobile: React.FC<RecapScreenSharedProps> = ({
  summary,
  accentColor,
  beatProgress,
  isPaused,
  reducedMotion,
  isOfflineSilent = false,
  onNext,
}) => {
  const containerRef = useRef<HTMLElement | null>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);

  const hasData = summary.hasAnyData;
  const isYearMode = summary.period.mode === 'year';
  const heroPeriodText = isYearMode ? String(summary.period.year) : summary.periodLabel;

  const activeBeat = !isPaused && !reducedMotion ? Math.min(1, Math.max(0, beatProgress)) : 0;
  const sealBeatScale = 1 + activeBeat * 0.055;
  const waveBeatScale = 1 + activeBeat * 0.085;

  useGSAP(
    () => {
      const scope = containerRef.current;
      if (!scope) return;

      const seal = scope.querySelector('[data-intro-el="seal"]');
      const waves = scope.querySelectorAll('[data-intro-el="wave"]');
      const capsules = scope.querySelectorAll('[data-intro-el="capsule"]');
      const wordmark = scope.querySelector('[data-intro-el="wordmark"]');
      const year = scope.querySelector('[data-intro-el="year"]');
      const copy = scope.querySelector('[data-intro-el="copy"]');
      const cta = scope.querySelector('[data-intro-el="cta"]');

      if (reducedMotion || !hasData) {
        gsap.set([seal, waves, capsules, wordmark, year, copy, cta].filter(Boolean), {
          opacity: 1,
          scale: 1,
          x: 0,
          y: 0,
          clearProps: 'transform',
        });
        timelineRef.current = null;
        return;
      }

      const tl = gsap.timeline({
        defaults: { duration: 0.48, ease: 'power3.out' },
      });

      if (seal) {
        tl.fromTo(
          seal,
          { opacity: 0, scale: 0.92, y: 10 },
          { opacity: 1, scale: 1, y: 0, ease: 'back.out(1.45)' },
          0
        );
      }
      if (waves.length > 0) {
        tl.fromTo(
          waves,
          { opacity: 0, scale: 0.92 },
          { opacity: 1, scale: 1, stagger: 0.07, duration: 0.52 },
          0.08
        );
      }
      if (wordmark) {
        tl.fromTo(
          wordmark,
          { opacity: 0, y: 12, scale: 0.94 },
          { opacity: 1, y: 0, scale: 1, duration: 0.44 },
          0.18
        );
      }
      if (year) {
        tl.fromTo(
          year,
          { opacity: 0, y: 16, scale: 0.92 },
          { opacity: 1, y: 0, scale: 1, duration: 0.56, ease: 'back.out(1.5)' },
          0.24
        );
      }
      if (capsules.length > 0) {
        tl.fromTo(
          capsules,
          { opacity: 0, scale: 0.92 },
          { opacity: 0.95, scale: 1, stagger: 0.04, duration: 0.38 },
          0.32
        );
      }
      if (copy) {
        tl.fromTo(
          copy,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.36 },
          0.42
        );
      }
      if (cta) {
        tl.fromTo(
          cta,
          { opacity: 0, y: 10, scale: 0.96 },
          { opacity: 1, y: 0, scale: 1, duration: 0.34 },
          0.48
        );
      }

      if (isPaused) {
        tl.progress(1);
      }

      timelineRef.current = tl;
    },
    { scope: containerRef, dependencies: [reducedMotion, hasData, heroPeriodText], revertOnUpdate: true }
  );

  useEffect(() => {
    const tl = timelineRef.current;
    if (!tl || reducedMotion) return;
    // Never freeze entrance at opacity 0 when paused: snap entrance to visible state
    if (isPaused && tl.progress() < 1) {
      tl.progress(1);
    }
  }, [isPaused, reducedMotion]);

  return (
    <section
      ref={containerRef}
      data-recap-mobile="intro"
      data-recap-paused={isPaused || reducedMotion ? 'true' : 'false'}
      aria-label="Portada pMusic Recap"
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-6 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-white select-none"
    >
      {/* Nivel 1: Contexto abierto sin caja */}
      <div className="flex items-center justify-center gap-2 text-center">
        <span
          aria-hidden="true"
          className="h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: accentColor }}
        />
        <span className="pm-recap-display-font text-[14px] font-semibold tracking-wide text-white/90">
          {hasData ? 'Tu año en vibración' : 'Archivo personal'}
        </span>
      </div>

      {/* Nivel 2: Sello térmico 'p'-auricular + Ondas 2D + Periodo globo a sangre */}
      <div className="relative flex flex-1 flex-col items-center justify-center">
        <div className="relative flex h-[196px] w-full items-center justify-center">
          {hasData ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
              style={{
                transform: `translate3d(0, 0, 0) scale(${waveBeatScale.toFixed(4)})`,
                transition: reducedMotion ? 'none' : 'transform 160ms var(--ease-recap-out)',
              }}
            >
              <span
                data-intro-el="wave"
                className="absolute h-32 w-32 rounded-full border-2"
                style={{ borderColor: '#00D4FF66' }}
              />
              <span
                data-intro-el="wave"
                className="absolute h-42 w-42 rounded-full border-[1.5px]"
                style={{ borderColor: '#FF2E9355' }}
              />
              <span
                data-intro-el="wave"
                className="absolute h-50 w-50 rounded-full border"
                style={{ borderColor: '#B8FF3C44' }}
              />
            </div>
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute h-36 w-36 rounded-full border border-white/20"
            />
          )}

          {hasData &&
            ORBIT_CAPSULES.map((cap, idx) => (
              <span
                key={idx}
                data-intro-el="capsule"
                aria-hidden="true"
                className="pointer-events-none absolute rounded-full"
                style={{
                  width: `${cap.w}px`,
                  height: `${cap.h}px`,
                  backgroundColor: cap.color,
                  transform: `translate3d(${cap.x}px, ${cap.y}px, 0) rotate(${cap.rotate}deg)`,
                  opacity: 0.95,
                }}
              />
            ))}

          {/* Sello squircle maestro con isotipo 'p'-auricular */}
          <div
            data-intro-el="seal"
            style={{
              transform: `translate3d(0, 0, 0) scale(${sealBeatScale.toFixed(4)})`,
              transition: reducedMotion ? 'none' : 'transform 140ms var(--ease-recap-out)',
            }}
          >
            <div className="relative flex h-24 w-24 items-center justify-center rounded-[28px] border border-white/28 bg-[#060608]">
              <PMusicLogo variant="mark" size={50} color="#FFFFFF" />
              <span
                aria-hidden="true"
                className="absolute -right-1.5 -bottom-1.5 h-4.5 w-4.5 rounded-full border-[3px] border-[#060608]"
                style={{ backgroundColor: '#B8FF3C' }}
              />
            </div>
          </div>
        </div>

        {/* Wordmark globo + Periodo gigante a sangre */}
        <div className="relative z-10 mt-3 flex flex-col items-center text-center">
          <div data-intro-el="wordmark" className="flex items-center gap-2.5">
            <PMusicLogo variant="wordmark-only" size={30} color="#FFFFFF" />
            <span className="pm-recap-display-font text-[22px] font-bold tracking-[-0.02em] text-white/95">
              Recap
            </span>
          </div>

          {hasData ? (
            <h1
              data-intro-el="year"
              className={`pm-recap-hero-font mt-1 font-extrabold tracking-[-0.03em] text-white ${
                isYearMode
                  ? 'text-[clamp(4.6rem,22vw,6.25rem)] leading-[0.84]'
                  : 'text-[clamp(2.35rem,11vw,3.2rem)] leading-[0.92]'
              }`}
            >
              {heroPeriodText}
            </h1>
          ) : (
            <h1
              data-intro-el="year"
              className="pm-recap-hero-font mt-3 max-w-[16ch] text-[clamp(1.95rem,8.5vw,2.5rem)] leading-[0.96] font-extrabold tracking-[-0.03em] text-white"
            >
              Tu año sonoro está por empezar
            </h1>
          )}

          {/* Nivel 3: Remate humano limpio */}
          <div data-intro-el="copy" className="mt-2.5 flex flex-col items-center gap-2">
            {hasData ? (
              <>
                <p className="pm-recap-body-font max-w-[30ch] text-[15px] leading-[1.45] font-medium text-white/88">
                  Las canciones que encendieron tu pulso en{' '}
                  <span className="font-bold text-white">{summary.periodLabel}</span>.
                </p>
                {summary.startedFromLabel && (
                  <span className="pm-recap-display-font rounded-full border border-white/24 bg-white/10 px-3 py-0.5 text-[13px] font-semibold text-white/90">
                    Registro real {summary.startedFromLabel}
                  </span>
                )}
              </>
            ) : (
              <p className="pm-recap-body-font max-w-[30ch] text-[15px] leading-[1.45] text-white/82">
                Todavía no hay escuchas registradas en este periodo. Dale al play y vuelve pronto.
              </p>
            )}
            {isOfflineSilent && hasData && (
              <span className="text-[12px] font-medium text-white/75">
                Modo sin conexión · vista visual
              </span>
            )}
          </div>
        </div>
      </div>

      {/* CTA principal >= 44px */}
      <div data-intro-el="cta" className="flex flex-col items-center">
        <button
          type="button"
          data-recap-interactive="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onNext();
          }}
          className="pm-recap-pressable inline-flex min-h-[46px] min-w-[208px] cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-7 py-2.5 text-[15px] font-bold text-[#060608] touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span>{hasData ? 'Empezar historia' : 'Volver a pMusic'}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
};
