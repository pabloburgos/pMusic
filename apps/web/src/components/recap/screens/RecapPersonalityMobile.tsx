import React from 'react';
import { motion } from 'framer-motion';
import type { RecapPersonalityId } from '../../../lib/recap-stats.ts';
import {
  RECAP_EASE_OUT,
  recapLevelItemVariants,
  type RecapScreenSharedProps,
} from '../recap-motion.ts';

const PersonalityEmblem2D: React.FC<{ id: RecapPersonalityId }> = ({ id }) => {
  switch (id) {
    case 'guardian-loop':
      return (
        <svg viewBox="0 0 96 96" className="h-20 w-20" aria-hidden="true">
          <rect x="14" y="28" width="44" height="40" rx="20" fill="none" stroke="#FF3CAC" strokeWidth="5" />
          <rect x="38" y="28" width="44" height="40" rx="20" fill="none" stroke="#B8FF3C" strokeWidth="5" />
        </svg>
      );
    case 'radar-sin-fronteras':
      return (
        <svg viewBox="0 0 96 96" className="h-20 w-20" aria-hidden="true">
          <circle cx="48" cy="48" r="36" fill="none" stroke="#2B86C5" strokeWidth="4" strokeDasharray="120 40" />
          <circle cx="48" cy="48" r="24" fill="none" stroke="#FF3CAC" strokeWidth="4" strokeDasharray="80 30" />
          <circle cx="48" cy="48" r="10" fill="#B8FF3C" />
        </svg>
      );
    case 'frecuencia-nocturna':
      return (
        <svg viewBox="0 0 96 96" className="h-20 w-20" aria-hidden="true">
          <path
            d="M58 18A30 30 0 1 0 78 64A23 23 0 1 1 58 18Z"
            fill="#FF3CAC"
          />
          <path d="M64 34 Q78 48 64 62" fill="none" stroke="#B8FF3C" strokeWidth="4.5" strokeLinecap="round" />
          <path d="M74 26 Q90 48 74 70" fill="none" stroke="#22D3EE" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );
    case 'oido-de-vinilo':
      return (
        <svg viewBox="0 0 96 96" className="h-20 w-20" aria-hidden="true">
          <circle cx="48" cy="48" r="36" fill="none" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="4" />
          <circle cx="48" cy="48" r="24" fill="none" stroke="#FF3CAC" strokeWidth="3.5" />
          <circle cx="48" cy="48" r="12" fill="#B8FF3C" />
          <circle cx="48" cy="48" r="4" fill="#180B30" />
        </svg>
      );
    case 'pulso-inacabable':
      return (
        <svg viewBox="0 0 96 96" className="h-20 w-20" aria-hidden="true">
          {[
            { x: 16, y: 48, h: 28, c: '#2B86C5' },
            { x: 30, y: 36, h: 40, c: '#22D3EE' },
            { x: 44, y: 24, h: 52, c: '#FF3CAC' },
            { x: 58, y: 32, h: 44, c: '#C084FC' },
            { x: 72, y: 18, h: 58, c: '#B8FF3C' },
          ].map((b, i) => (
            <rect key={i} x={b.x} y={b.y} width="9" height={b.h} rx="4.5" fill={b.c} />
          ))}
        </svg>
      );
    case 'alquimista-de-momentos':
    default:
      return (
        <svg viewBox="0 0 96 96" className="h-20 w-20" aria-hidden="true">
          <rect
            x="24"
            y="24"
            width="48"
            height="48"
            rx="14"
            transform="rotate(45 48 48)"
            fill="none"
            stroke="#FF3CAC"
            strokeWidth="4.5"
          />
          <circle cx="48" cy="48" r="11" fill="#B8FF3C" />
        </svg>
      );
  }
};

/**
 * Pantalla 12 (9:16 móvil): Arquetipo Musical — Prisma aura multicolor #180B30.
 * Emblema geométrico 2D propio + título editorial + 5 barras delgadas scaleX (cero cajas).
 */
export const RecapPersonalityMobile: React.FC<RecapScreenSharedProps> = ({
  summary,
  reducedMotion,
}) => {
  const personality = summary.personality;

  if (!personality) {
    return (
      <section
        data-recap-mobile="personality"
        aria-label="Personalidad musical"
        className="relative flex h-[100dvh] w-full flex-col items-center justify-center overflow-hidden px-6 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-center text-white select-none"
      >
        <h2 className="pm-recap-hero-font text-[clamp(2rem,9vw,2.6rem)] font-extrabold">
          Tu sello sonoro sigue formándose
        </h2>
      </section>
    );
  }

  const metrics = [
    { label: 'Fidelidad', value: personality.indices.loyalty, color: '#FF3CAC' },
    { label: 'Descubrimiento', value: personality.indices.discovery, color: '#22D3EE' },
    { label: 'Nocturnidad', value: personality.indices.nightOwl, color: '#C084FC' },
    { label: 'Completismo', value: personality.indices.completist, color: '#B8FF3C' },
    { label: 'Constancia', value: personality.indices.streakPower, color: '#F59E0B' },
  ];

  return (
    <section
      data-recap-mobile="personality"
      aria-label={`Tu arquetipo musical: ${personality.title}`}
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-6 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-white select-none"
    >
      {/* Nivel 1: Emblema 2D + Titular en Bricolage Grotesque */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0, reducedMotion }}
        className="flex flex-col items-center text-center"
      >
        <PersonalityEmblem2D id={personality.id} />

        <span className="pm-recap-display-font mt-2 text-[13px] font-bold text-[#B8FF3C]">
          Tu arquetipo sonoro
        </span>
        <h2 className="pm-recap-editorial-font mt-1 text-[clamp(1.85rem,8.2vw,2.5rem)] leading-[0.96] font-extrabold tracking-[-0.025em] text-white">
          {personality.title}
        </h2>
        <p className="pm-recap-body-font mt-2 max-w-[32ch] text-[14px] leading-[1.4] font-medium text-white/85">
          {personality.reasonText}
        </p>
      </motion.div>

      {/* Nivel 2: 5 barras delgadas animadas con scaleX (sin cajas alrededor) */}
      <div className="my-auto flex flex-col gap-3 pt-2">
        {metrics.map((m, idx) => {
          const pct = Math.min(100, Math.max(0, Math.round(m.value <= 1 ? m.value * 100 : m.value)));
          const barScale = Math.max(0.04, pct / 100);
          return (
            <div key={m.label} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between text-[13px]">
                <span className="pm-recap-display-font font-semibold text-white/90">
                  {m.label}
                </span>
                <span className="pm-recap-hero-font tabular-nums font-extrabold text-white">
                  {pct}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/16">
                <motion.span
                  className="block h-full w-full origin-left rounded-full"
                  style={{ backgroundColor: m.color }}
                  initial={
                    reducedMotion
                      ? { scaleX: barScale }
                      : { scaleX: 0.08 }
                  }
                  animate={{ scaleX: barScale }}
                  transition={
                    reducedMotion
                      ? { duration: 0.16 }
                      : { duration: 0.6, delay: 0.08 + idx * 0.05, ease: RECAP_EASE_OUT }
                  }
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Nivel 3 */}
      <motion.p
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.16, reducedMotion }}
        className="pm-recap-body-font text-center text-[13px] font-medium text-white/75"
      >
        {personality.subtitle}
      </motion.p>
    </section>
  );
};
