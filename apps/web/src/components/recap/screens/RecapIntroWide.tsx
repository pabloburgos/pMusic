import React, { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { PMusicLogo } from '../../PMusicLogo.tsx';
import type { RecapScreenSharedProps } from '../recap-motion.ts';

gsap.registerPlugin(useGSAP);

export type RecapIntroWideProps = RecapScreenSharedProps & {
  inkTone?: 'dark' | 'light';
};

const CAPSULE_ACCENTS = [
  { label: 'Pulso', color: '#FF2E93', offsetX: -182, offsetY: -136, size: 'px-3.5 py-1.5 text-xs' },
  { label: 'Ritmo', color: '#FFC43D', offsetX: 106, offsetY: -128, size: 'px-3 py-1 text-[11px]' },
  { label: '2D Vivo', color: '#00D4FF', offsetX: -202, offsetY: 38, size: 'px-3 py-1 text-[11px]' },
  { label: 'Hi-Res', color: '#B8FF3C', offsetX: 120, offsetY: 44, size: 'px-3.5 py-1.5 text-xs' },
  { label: 'Recap', color: '#C084FC', offsetX: -36, offsetY: 148, size: 'px-3 py-1 text-[11px]' },
] as const;

/**
 * Pantalla 1 (16:9 Panorámica): Portada Viva sobre plasma iridiscente full-bleed.
 * Sin cajas de tablero: el squircle 'p'-auricular y las cifras flotan directo sobre el color.
 */
export const RecapIntroWide: React.FC<RecapIntroWideProps> = ({
  summary,
  accentColor,
  beatProgress,
  isPaused,
  reducedMotion,
  onNext,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useGSAP(
    () => {
      if (reducedMotion) return;

      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      tl.from('.pm-intro-wide-seal', {
        scale: 0.92,
        opacity: 0,
        duration: 0.55,
        clearProps: 'transform,opacity',
      })
        .from(
          '.pm-intro-wide-ring',
          {
            scale: 0.9,
            opacity: 0,
            duration: 0.6,
            stagger: 0.08,
            clearProps: 'transform,opacity',
          },
          '-=0.38'
        )
        .from(
          '.pm-intro-wide-capsule',
          {
            scale: 0.92,
            y: 12,
            opacity: 0,
            duration: 0.48,
            stagger: 0.05,
            clearProps: 'transform,opacity',
          },
          '-=0.4'
        )
        .from(
          '.pm-intro-wide-copy',
          {
            x: 24,
            opacity: 0,
            duration: 0.5,
            stagger: 0.07,
            clearProps: 'transform,opacity',
          },
          '-=0.45'
        );
    },
    { scope: containerRef, dependencies: [reducedMotion, summary.periodLabel], revertOnUpdate: true }
  );

  const safeBeat = reducedMotion || isPaused ? 0 : Math.min(1, Math.max(0, beatProgress));
  const sealScale = 1 + safeBeat * 0.055;
  const ringScale = 1 + safeBeat * 0.1;

  const yearDisplay =
    summary.period.mode === 'year' ? String(summary.period.year) : summary.periodLabel;

  return (
    <div
      ref={containerRef}
      data-testid="recap-screen-intro"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-10 px-10 lg:gap-14 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-5): Sello 'p'-auricular monumental + ondas 2D ── */}
      <div className="relative col-span-5 flex min-h-[380px] items-center justify-center">
        <div
          aria-hidden="true"
          className="pointer-events-none relative flex items-center justify-center"
          style={{
            transform: `translate3d(0,0,0) scale(${ringScale.toFixed(4)})`,
            transition: reducedMotion ? 'none' : 'transform 140ms var(--ease-recap-out)',
          }}
        >
          {[336, 272, 214].map((size, idx) => (
            <div
              key={size}
              className="pm-intro-wide-ring absolute rounded-full"
              style={{
                width: `${size}px`,
                height: `${size}px`,
                border: `2px solid ${
                  idx === 0
                    ? 'rgba(0, 212, 255, 0.45)'
                    : idx === 1
                      ? 'rgba(255, 46, 147, 0.52)'
                      : 'rgba(184, 255, 60, 0.56)'
                }`,
                background:
                  idx === 2
                    ? 'radial-gradient(circle, rgba(0,212,255,0.22) 0%, transparent 72%)'
                    : 'transparent',
              }}
            />
          ))}

          {summary.hasAnyData &&
            CAPSULE_ACCENTS.map((cap) => (
              <span
                key={cap.label}
                className={`pm-intro-wide-capsule pm-recap-display-font absolute z-20 rounded-full font-semibold tracking-tight whitespace-nowrap ${cap.size}`}
                style={{
                  left: `calc(50% + ${cap.offsetX}px)`,
                  top: `calc(50% + ${cap.offsetY}px)`,
                  backgroundColor: cap.color,
                  color: '#060608',
                }}
              >
                {cap.label}
              </span>
            ))}

          <div
            className="pm-intro-wide-seal relative z-10 flex h-40 w-40 items-center justify-center rounded-[42px] border-2 border-white/30 bg-[#09081A]/90 lg:h-44 lg:w-44"
            style={{
              transform: `translate3d(0,0,0) scale(${sealScale.toFixed(4)})`,
              transition: reducedMotion ? 'none' : 'transform 120ms var(--ease-recap-out)',
            }}
          >
            <PMusicLogo variant="mark" size={88} color="#FFFFFF" />
          </div>
        </div>
      </div>

      {/* ── COLUMNA DERECHA (Cols 6-12): Tipografía globo a sangre ── */}
      <div className="col-span-7 flex flex-col items-start text-left">
        <div className="pm-intro-wide-copy flex flex-wrap items-center gap-2.5">
          <span
            className="pm-recap-display-font inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-semibold text-[#060608]"
            style={{ backgroundColor: accentColor || '#00D4FF' }}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>pMusic Recap</span>
          </span>

          {summary.startedFromLabel && (
            <span className="rounded-full bg-white/16 px-3.5 py-1 text-xs font-semibold text-white">
              Registro real {summary.startedFromLabel}
            </span>
          )}
        </div>

        <h1
          className="pm-intro-wide-copy pm-recap-hero-font mt-4 font-extrabold tracking-[-0.035em] text-white"
          style={{
            fontSize:
              summary.period.mode === 'year'
                ? 'clamp(5.2rem, 11vw, 10rem)'
                : 'clamp(3.6rem, 6.5vw, 6rem)',
            lineHeight: 0.86,
          }}
        >
          {yearDisplay}
        </h1>

        {summary.hasAnyData ? (
          <>
            <p className="pm-intro-wide-copy pm-recap-editorial-font mt-3 text-3xl font-bold tracking-tight text-white lg:text-4xl">
              Tu año pintado al ritmo de lo que sonó.
            </p>

            <p className="pm-intro-wide-copy pm-recap-body-font mt-3 max-w-xl text-base leading-relaxed text-white/85 lg:text-lg">
              <span className="font-bold text-[#B8FF3C]">
                {summary.totalPlays.toLocaleString('es-ES')} escuchas reales
              </span>{' '}
              repartidas entre{' '}
              <span className="font-bold text-white">
                {summary.uniqueArtists.toLocaleString('es-ES')}{' '}
                {summary.uniqueArtists === 1 ? 'artista' : 'artistas'}
              </span>{' '}
              y{' '}
              <span className="font-bold text-[#00D4FF]">
                {summary.totalMinutes > 0
                  ? `${summary.totalMinutesFormatted} min`
                  : `${summary.totalSeconds.toLocaleString('es-ES')} s`}
              </span>
              .
            </p>

            <div className="pm-intro-wide-copy mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onNext}
                data-testid="recap-intro-next-btn"
                className="pm-recap-pressable pm-recap-display-font inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-white px-7 py-3 text-base font-semibold text-[#060608] hover:bg-white/92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <span>Empezar el viaje</span>
                <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
              </button>

              <span className="text-xs font-medium text-white/75">
                Espacio · Flechas · Esc
              </span>
            </div>
          </>
        ) : (
          <>
            <p className="pm-intro-wide-copy pm-recap-editorial-font mt-4 text-3xl font-bold tracking-tight text-white">
              Tu año sonoro está por empezar
            </p>
            <p className="pm-intro-wide-copy pm-recap-body-font mt-3 max-w-lg text-base leading-relaxed text-white/84">
              Todavía no hay escuchas registradas en {summary.periodLabel}. Reproduce tu música favorita —con o sin conexión— y aquí aparecerá tu historia real.
            </p>
            <div className="pm-intro-wide-copy mt-7">
              <button
                type="button"
                onClick={onNext}
                className="pm-recap-pressable pm-recap-display-font inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#060608] hover:bg-white/92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <span>Volver a pMusic</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
