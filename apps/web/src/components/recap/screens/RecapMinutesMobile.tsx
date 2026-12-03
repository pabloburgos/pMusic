import React, { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { motion } from 'framer-motion';
import {
  formatRecapExactHours,
  recapLevelItemVariants,
  type RecapScreenSharedProps,
} from '../recap-motion.ts';

gsap.registerPlugin(useGSAP);

/**
 * Pantalla 3 (9:16 móvil): Tiempo Contado — Tinta oscura sobre lima eléctrico #DDFC46.
 * Cero cajas: cifra monumental a sangre con count-up GSAP ease-out + horas exactas y racha real.
 */
export const RecapMinutesMobile: React.FC<RecapScreenSharedProps> = ({
  summary,
  beatProgress,
  isPaused,
  reducedMotion,
}) => {
  const containerRef = useRef<HTMLElement | null>(null);
  const countRef = useRef<HTMLSpanElement | null>(null);

  const hasSubMinute = summary.totalMinutes === 0 && summary.totalSeconds > 0;
  const targetNumber = hasSubMinute ? summary.totalSeconds : summary.totalMinutes;
  const unitLabel = hasSubMinute
    ? summary.totalSeconds === 1
      ? 'segundo escuchado'
      : 'segundos escuchados'
    : summary.totalMinutes === 1
      ? 'minuto escuchado'
      : 'minutos escuchados';

  const exactHours = formatRecapExactHours(summary.totalHoursExact);
  const streakDays = summary.longestStreakDays > 0 ? summary.longestStreakDays : 0;

  const activeBeat = !isPaused && !reducedMotion ? Math.min(1, Math.max(0, beatProgress)) : 0;
  const heroBeatScale = 1 + activeBeat * 0.03;

  useGSAP(
    () => {
      const el = countRef.current;
      if (!el) return;
      if (reducedMotion || targetNumber <= 0) {
        el.textContent = targetNumber.toLocaleString('es-ES');
        return;
      }

      const counter = { val: 0 };
      gsap.to(counter, {
        val: targetNumber,
        duration: 1.35,
        ease: 'power3.out',
        onUpdate: () => {
          el.textContent = Math.round(counter.val).toLocaleString('es-ES');
        },
        onComplete: () => {
          el.textContent = targetNumber.toLocaleString('es-ES');
        },
      });
    },
    { scope: containerRef, dependencies: [targetNumber, reducedMotion], revertOnUpdate: true }
  );

  return (
    <section
      ref={containerRef}
      data-recap-mobile="minutes"
      data-recap-paused={isPaused || reducedMotion ? 'true' : 'false'}
      aria-label={`Tiempo escuchado: ${targetNumber} ${unitLabel}`}
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-6 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-[#0A0D06] select-none"
    >
      {/* Nivel 1: Contexto */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0, reducedMotion }}
        className="flex items-center justify-between border-b border-[#0A0D06]/18 pb-2.5"
      >
        <span className="pm-recap-display-font text-[14px] font-bold text-[#0A0D06]/80">
          Tiempo total
        </span>
        <span className="pm-recap-display-font text-[14px] font-bold text-[#0A0D06]">
          {summary.periodLabel}
        </span>
      </motion.div>

      {/* Nivel 2: Cifra gigante a sangre (sin tarjetas ni rectángulos) */}
      <div className="relative flex flex-1 flex-col items-center justify-center text-center">
        <div
          style={{
            transform: `translate3d(0, 0, 0) scale(${heroBeatScale.toFixed(4)})`,
            transition: reducedMotion ? 'none' : 'transform 140ms var(--ease-recap-out)',
          }}
        >
          <span
            ref={countRef}
            className="pm-recap-hero-font block tabular-nums text-[clamp(4.8rem,24vw,7.4rem)] leading-[0.82] font-extrabold tracking-[-0.04em] text-[#0A0D06]"
          >
            {targetNumber.toLocaleString('es-ES')}
          </span>
        </div>

        <p className="pm-recap-display-font mt-3 text-[clamp(1.45rem,6vw,1.9rem)] leading-tight font-bold text-[#0A0D06]">
          {unitLabel}
        </p>

        {/* Sub-métricas abiertas separadas por divisor fino vertical */}
        <motion.div
          variants={recapLevelItemVariants}
          initial="hidden"
          animate="visible"
          custom={{ delay: 0.1, reducedMotion }}
          className="mt-7 flex items-center justify-center gap-6 border-t border-[#0A0D06]/18 pt-5"
        >
          {exactHours && (
            <>
              <div className="flex flex-col items-center">
                <span className="pm-recap-hero-font tabular-nums text-[30px] leading-none font-extrabold text-[#0A0D06]">
                  {exactHours}
                </span>
                <span className="pm-recap-body-font mt-1 text-[13px] font-semibold text-[#0A0D06]/75">
                  en total
                </span>
              </div>
              <span aria-hidden="true" className="h-9 w-px bg-[#0A0D06]/20" />
            </>
          )}

          <div className="flex flex-col items-center">
            <span className="pm-recap-hero-font tabular-nums text-[30px] leading-none font-extrabold text-[#0A0D06]">
              {summary.activeDays}
            </span>
            <span className="pm-recap-body-font mt-1 text-[13px] font-semibold text-[#0A0D06]/75">
              {summary.activeDays === 1 ? 'día activo' : 'días activos'}
            </span>
          </div>

          {streakDays > 0 && (
            <>
              <span aria-hidden="true" className="h-9 w-px bg-[#0A0D06]/20" />
              <div className="flex flex-col items-center">
                <span className="pm-recap-hero-font tabular-nums text-[30px] leading-none font-extrabold text-[#FF6B2B]">
                  {streakDays}d
                </span>
                <span className="pm-recap-body-font mt-1 text-[13px] font-semibold text-[#0A0D06]/75">
                  mejor racha
                </span>
              </div>
            </>
          )}
        </motion.div>
      </div>

      {/* Nivel 3: Remate humano */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.16, reducedMotion }}
        className="flex flex-col items-center text-center"
      >
        <p className="pm-recap-editorial-font max-w-[30ch] text-[16px] leading-[1.35] font-bold text-[#0A0D06]/85">
          {summary.minutesComparison}
        </p>
      </motion.div>
    </section>
  );
};
