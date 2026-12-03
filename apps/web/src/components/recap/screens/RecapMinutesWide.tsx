import React, { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ArrowRight } from 'lucide-react';
import type { RecapScreenSharedProps } from '../recap-motion.ts';

gsap.registerPlugin(useGSAP);

export type RecapMinutesWideProps = RecapScreenSharedProps & {
  inkTone?: 'dark' | 'light';
};

/**
 * Pantalla 3 (16:9 Panorámica): Tiempo Contado y Racha sobre lima eléctrico (#DDFC46).
 * Tinta oscura (#0A0D06), cero cajas: cifra gigante a sangre + columna derecha separada por línea fina.
 */
export const RecapMinutesWide: React.FC<RecapMinutesWideProps> = ({
  summary,
  beatProgress,
  isPaused,
  reducedMotion,
  onNext,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const countRef = useRef<HTMLSpanElement | null>(null);

  const useSeconds = summary.totalMinutes <= 0 && summary.totalPlays > 0;
  const targetValue = useSeconds ? summary.totalSeconds : summary.totalMinutes;

  useGSAP(
    () => {
      const el = countRef.current;
      if (!el) return;
      if (reducedMotion || targetValue <= 0) {
        el.textContent = targetValue.toLocaleString('es-ES');
        return;
      }

      const counter = { val: 0 };
      gsap.to(counter, {
        val: targetValue,
        duration: 1.35,
        ease: 'power3.out',
        onUpdate: () => {
          if (countRef.current) {
            countRef.current.textContent = Math.round(counter.val).toLocaleString('es-ES');
          }
        },
        onComplete: () => {
          if (countRef.current) {
            countRef.current.textContent = targetValue.toLocaleString('es-ES');
          }
        },
      });
    },
    { scope: containerRef, dependencies: [reducedMotion, targetValue], revertOnUpdate: true }
  );

  const safeBeat = reducedMotion || isPaused ? 0 : Math.min(1, Math.max(0, beatProgress));
  const hoursFormatted = summary.totalHoursExact.toLocaleString('es-ES', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  return (
    <div
      ref={containerRef}
      data-testid="recap-screen-minutes"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-10 px-10 text-[#0A0D06] lg:gap-14 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-7): Cifra gigante a sangre ── */}
      <div className="relative col-span-7 flex flex-col items-start">
        <span className="pm-recap-display-font inline-flex items-center rounded-full bg-[#0A0D06] px-3.5 py-1 text-sm font-semibold text-[#DDFC46]">
          Tiempo en tu mundo
        </span>

        <div className="relative mt-4 flex items-baseline gap-4">
          {/* Aro SVG plano sutil detrás de la cifra */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 -left-8 h-48 w-48 rounded-full border-2 border-[#0A0D06]/14"
            style={{
              transform: `scale(${(1 + safeBeat * 0.08).toFixed(4)})`,
              transition: reducedMotion ? 'none' : 'transform 140ms var(--ease-recap-out)',
            }}
          />

          <span
            ref={countRef}
            className="pm-recap-hero-font relative font-extrabold tracking-[-0.045em] tabular-nums text-[#0A0D06]"
            style={{
              fontSize: 'clamp(5.4rem, 12.5vw, 11.5rem)',
              lineHeight: 0.84,
            }}
          >
            {targetValue.toLocaleString('es-ES')}
          </span>
        </div>

        <p className="pm-recap-hero-font mt-1 text-4xl font-extrabold tracking-tight text-[#0A0D06] lg:text-5xl">
          {useSeconds ? 'segundos escuchados' : 'minutos escuchados'}
        </p>

        <p className="pm-recap-editorial-font mt-4 max-w-xl text-xl font-bold leading-snug text-[#0A0D06]/82 lg:text-2xl">
          {summary.minutesComparison}.
        </p>
      </div>

      {/* ── COLUMNA DERECHA (Cols 8-12): Métricas reales abiertas tras línea fina ── */}
      <div className="col-span-5 flex flex-col items-start border-l-2 border-[#0A0D06]/18 pl-8 lg:pl-12">
        <div className="space-y-6">
          <div>
            <div className="pm-recap-hero-font text-5xl font-extrabold tabular-nums text-[#0A0D06]">
              {hoursFormatted} h
            </div>
            <div className="text-sm font-semibold text-[#0A0D06]/72">
              horas exactas acumuladas
            </div>
          </div>

          <div className="h-px w-28 bg-[#0A0D06]/20" aria-hidden="true" />

          <div>
            <div className="pm-recap-hero-font text-5xl font-extrabold tabular-nums text-[#FF4D15]">
              {summary.totalPlays.toLocaleString('es-ES')}
            </div>
            <div className="text-sm font-semibold text-[#0A0D06]/72">
              {summary.totalPlays === 1 ? 'escucha registrada' : 'escuchas reales'}
            </div>
          </div>

          {summary.longestStreakDays > 0 && (
            <>
              <div className="h-px w-28 bg-[#0A0D06]/20" aria-hidden="true" />
              <div>
                <div className="pm-recap-hero-font text-5xl font-extrabold tabular-nums text-[#0A0D06]">
                  {summary.longestStreakDays}{' '}
                  {summary.longestStreakDays === 1 ? 'día' : 'días'}
                </div>
                <div className="text-sm font-semibold text-[#0A0D06]/72">
                  mejor racha seguida · {summary.activeDays}{' '}
                  {summary.activeDays === 1 ? 'día activo' : 'días activos'}
                </div>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable pm-recap-display-font mt-9 inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-[#0A0D06] px-7 py-3 text-base font-semibold text-[#DDFC46] hover:bg-[#0A0D06]/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0D06]"
        >
          <span>Explorar más</span>
          <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
