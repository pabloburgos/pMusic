import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import type { RecapPersonalityId } from '../../../lib/recap-stats.ts';
import { PMusicLogo } from '../../PMusicLogo.tsx';
import type { RecapScreenSharedProps } from '../recap-motion.ts';

export type RecapPersonalityWideProps = RecapScreenSharedProps & {
  inkTone?: 'dark' | 'light';
};

const PersonalityEmblem2D: React.FC<{
  id: RecapPersonalityId;
  beatScale: number;
  reducedMotion: boolean;
}> = ({ id, beatScale, reducedMotion }) => {
  const wrapStyle: React.CSSProperties = {
    transform: `scale(${beatScale.toFixed(4)})`,
    transition: reducedMotion ? 'none' : 'transform 140ms var(--ease-recap-out)',
  };

  return (
    <div style={wrapStyle} className="relative flex h-72 w-72 items-center justify-center">
      <svg viewBox="0 0 240 240" className="h-full w-full" aria-hidden="true">
        {id === 'guardian-loop' && (
          <>
            <rect
              x="36"
              y="72"
              width="120"
              height="96"
              rx="48"
              fill="none"
              stroke="#FF3CAC"
              strokeWidth="12"
            />
            <rect
              x="84"
              y="72"
              width="120"
              height="96"
              rx="48"
              fill="none"
              stroke="#B8FF3C"
              strokeWidth="12"
            />
          </>
        )}
        {id === 'radar-sin-fronteras' && (
          <>
            <circle cx="120" cy="120" r="96" fill="none" stroke="#2B86C5" strokeWidth="8" strokeDasharray="160 45" />
            <circle cx="120" cy="120" r="68" fill="none" stroke="#FF3CAC" strokeWidth="8" strokeDasharray="110 35" />
            <circle cx="120" cy="120" r="38" fill="#B8FF3C" />
          </>
        )}
        {id === 'frecuencia-nocturna' && (
          <>
            <path
              d="M148 38A82 82 0 1 0 202 152A64 64 0 1 1 148 38Z"
              fill="#B8FF3C"
            />
            <circle cx="164" cy="76" r="14" fill="#FF3CAC" />
            <circle cx="188" cy="108" r="8" fill="#00D4FF" />
          </>
        )}
        {id === 'oido-de-vinilo' && (
          <>
            <circle cx="120" cy="120" r="96" fill="#0E071B" stroke="#FF3CAC" strokeWidth="8" />
            <circle cx="120" cy="120" r="68" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="4" />
            <circle cx="120" cy="120" r="40" fill="#B8FF3C" />
          </>
        )}
        {id === 'pulso-inacabable' && (
          <>
            {[52, 92, 148, 114, 172].map((h, i) => (
              <rect
                key={i}
                x={32 + i * 38}
                y={200 - h}
                width="24"
                height={h}
                rx="12"
                fill={i % 2 === 0 ? '#B8FF3C' : '#FF3CAC'}
              />
            ))}
          </>
        )}
        {id === 'alquimista-de-momentos' && (
          <>
            <polygon
              points="120,24 206,120 120,216 34,120"
              fill="none"
              stroke="#FF3CAC"
              strokeWidth="10"
              strokeLinejoin="round"
            />
            <polygon
              points="120,56 174,120 120,184 66,120"
              fill="#B8FF3C"
              fillOpacity="0.28"
              stroke="#00D4FF"
              strokeWidth="6"
              strokeLinejoin="round"
            />
          </>
        )}
      </svg>

      <div className="absolute flex h-14 w-14 items-center justify-center rounded-2xl bg-[#180B30]/90">
        <PMusicLogo variant="mark" size={28} color="#FFFFFF" />
      </div>
    </div>
  );
};

/**
 * Pantalla 12 (16:9 Panorámica): Arquetipo Musical sobre prisma multicolor (#180B30).
 * Cols 1-5: emblema geométrico 2D exclusivo; Cols 6-12: título editorial + 5 barras delgadas de índices.
 */
export const RecapPersonalityWide: React.FC<RecapPersonalityWideProps> = ({
  summary,
  beatProgress,
  isPaused,
  reducedMotion,
  onNext,
}) => {
  const personality = summary.personality;

  if (!personality) {
    return (
      <div
        data-testid="recap-screen-personality"
        className="mx-auto flex max-w-xl flex-col items-center px-8 text-center text-white"
      >
        <h2 className="pm-recap-hero-font text-4xl font-extrabold">
          Tu personalidad musical está tomando forma
        </h2>
        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable mt-6 inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#120824]"
        >
          <span>Continuar</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const safeBeat = reducedMotion || isPaused ? 0 : Math.min(1, Math.max(0, beatProgress));
  const beatScale = 1 + safeBeat * 0.055;

  const indexBars = [
    { label: 'Fidelidad', value: personality.indices.loyalty, color: '#FF3CAC' },
    { label: 'Descubrimiento', value: personality.indices.discovery, color: '#00D4FF' },
    { label: 'Nocturnidad', value: personality.indices.nightOwl, color: '#C084FC' },
    { label: 'Completismo', value: personality.indices.completist, color: '#B8FF3C' },
    { label: 'Constancia', value: personality.indices.streakPower, color: '#F59E0B' },
  ];

  return (
    <div
      data-testid="recap-screen-personality"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-10 px-10 text-white lg:gap-14 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-5): Emblema SVG 2D exclusivo ── */}
      <div className="col-span-5 flex items-center justify-center">
        <PersonalityEmblem2D
          id={personality.id}
          beatScale={beatScale}
          reducedMotion={reducedMotion}
        />
      </div>

      {/* ── COLUMNA DERECHA (Cols 6-12): Arquetipo + 5 barras delgadas abiertas ── */}
      <div className="col-span-7 flex flex-col items-start text-left">
        <span className="pm-recap-display-font inline-flex items-center rounded-full bg-[#B8FF3C] px-3.5 py-1 text-sm font-semibold text-[#120824]">
          Tu arquetipo musical
        </span>

        <h2
          className="pm-recap-editorial-font mt-3 font-extrabold tracking-[-0.03em] text-white"
          style={{
            fontSize: 'clamp(2.5rem, 4.6vw, 4.2rem)',
            lineHeight: 0.96,
          }}
        >
          {personality.title}
        </h2>

        <p className="pm-recap-body-font mt-2.5 max-w-xl text-base font-medium text-white/85 lg:text-lg">
          {personality.subtitle}
        </p>

        <p className="mt-1.5 text-sm font-semibold text-[#00D4FF]">
          {personality.reasonText}
        </p>

        {/* 5 barras delgadas flotantes (sin caja contenedora) */}
        <div className="mt-6 w-full max-w-lg space-y-3">
          {indexBars.map((bar, idx) => {
            const pct = Math.max(6, Math.min(100, Math.round(bar.value * 100)));
            return (
              <div key={bar.label} className="flex items-center gap-4">
                <span className="w-32 shrink-0 text-xs font-semibold text-white/85">
                  {bar.label}
                </span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/18">
                  <motion.div
                    initial={reducedMotion ? false : { scaleX: 0 }}
                    animate={{ scaleX: pct / 100 }}
                    transition={{
                      duration: reducedMotion ? 0.14 : 0.5,
                      delay: reducedMotion ? 0 : idx * 0.05,
                      ease: [0.23, 1, 0.32, 1],
                    }}
                    className="h-full w-full origin-left rounded-full"
                    style={{ backgroundColor: bar.color }}
                  />
                </div>
                <span className="w-10 shrink-0 text-right font-mono text-xs font-bold tabular-nums text-white/85">
                  {pct}%
                </span>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable pm-recap-display-font mt-8 inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-white px-7 py-3 text-base font-semibold text-[#120824] hover:bg-white/92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span>Tu playlist Recap</span>
          <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
