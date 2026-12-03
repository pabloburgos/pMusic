import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  RECAP_EASE_OUT,
  recapLevelItemVariants,
  type RecapScreenSharedProps,
} from '../recap-motion.ts';

function buildSmoothSvgPath(points: Array<{ x: number; y: number }>): {
  linePath: string;
  areaPath: string;
} {
  if (points.length === 0) return { linePath: '', areaPath: '' };
  if (points.length === 1) {
    const p = points[0]!;
    return {
      linePath: `M ${p.x} ${p.y}`,
      areaPath: `M ${p.x} 112 L ${p.x} ${p.y} L ${p.x} 112 Z`,
    };
  }

  let d = `M ${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i]!;
    const p1 = points[i + 1]!;
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  const last = points[points.length - 1]!;
  const first = points[0]!;
  const areaPath = `${d} L ${last.x.toFixed(1)} 112 L ${first.x.toFixed(1)} 112 Z`;
  return { linePath: d, areaPath };
}

/**
 * Pantalla 11 (9:16 móvil): Tu Año en Pulso y Horarios — Aurora índigo/cian/esmeralda #061D30.
 * Curva SVG térmica fluida (incluyendo meses en 0) + franja horaria pico sin cajas.
 */
export const RecapTimelineHabitsMobile: React.FC<RecapScreenSharedProps> = ({
  summary,
  reducedMotion,
}) => {
  const timeline = summary.timeline;
  const peakEntry = summary.peakTimelineEntry;
  const { habits } = summary;

  const { points, linePath, areaPath, peakIdx } = useMemo(() => {
    if (timeline.length === 0) {
      return { points: [], linePath: '', areaPath: '', peakIdx: -1 };
    }
    const maxMin = Math.max(1, ...timeline.map((t) => Math.max(t.minutes, t.plays)));
    const useMinutes = timeline.some((t) => t.minutes > 0);
    const width = 320;
    const padX = 16;
    const usableW = width - padX * 2;
    const count = timeline.length;

    const pts = timeline.map((entry, idx) => {
      const val = useMinutes ? entry.minutes : entry.plays;
      const ratio = val / maxMin;
      const x = count === 1 ? width / 2 : padX + (idx / (count - 1)) * usableW;
      const y = 104 - ratio * 82;
      return { x, y, entry };
    });

    const pIdx = peakEntry ? timeline.findIndex((t) => t.key === peakEntry.key) : -1;
    const paths = buildSmoothSvgPath(pts);
    return { points: pts, ...paths, peakIdx: pIdx };
  }, [timeline, peakEntry]);

  const maxWeekdayMin = Math.max(
    1,
    ...habits.weekdayMinutesMonFirst.map((w) => Math.max(w.minutes, w.plays))
  );
  const useWeekdayMinutes = habits.weekdayMinutesMonFirst.some((w) => w.minutes > 0);
  const hourStr = `${String(habits.peakHour).padStart(2, '0')}:00`;

  return (
    <section
      data-recap-mobile="timeline-habits"
      aria-label="Tu ritmo anual y horarios"
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-5 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-white select-none"
    >
      {/* Nivel 1 */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0, reducedMotion }}
      >
        <span className="pm-recap-display-font text-[14px] font-semibold text-[#00F59B]">
          Tu pulso en {summary.periodLabel}
        </span>
        <h2 className="pm-recap-hero-font mt-0.5 text-[clamp(2rem,9vw,2.75rem)] leading-[0.9] font-extrabold tracking-[-0.03em] text-white">
          {peakEntry ? `Pico en ${peakEntry.label}` : `Tu ritmo es ${habits.peakSlot.toLowerCase()}`}
        </h2>
      </motion.div>

      {/* Nivel 2: Curva SVG térmica de evolución temporal */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.08, reducedMotion }}
        className="flex flex-1 flex-col justify-center"
      >
        {points.length >= 2 && (
          <div className="relative w-full">
            <svg
              viewBox="0 0 320 124"
              className="h-36 w-full overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="pm-recap-tl-area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#00F59B" stopOpacity="0.42" />
                  <stop offset="100%" stopColor="#00C2FF" stopOpacity="0.02" />
                </linearGradient>
                <linearGradient id="pm-recap-tl-line" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#00C2FF" />
                  <stop offset="55%" stopColor="#00F59B" />
                  <stop offset="100%" stopColor="#6366F1" />
                </linearGradient>
              </defs>

              <line x1="12" y1="112" x2="308" y2="112" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
              <path d={areaPath} fill="url(#pm-recap-tl-area)" />
              <motion.path
                d={linePath}
                fill="none"
                stroke="url(#pm-recap-tl-line)"
                strokeWidth="3.5"
                strokeLinecap="round"
                initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={reducedMotion ? { duration: 0.1 } : { duration: 0.9, ease: RECAP_EASE_OUT }}
              />

              {points.map((pt, idx) => {
                const isPeak = idx === peakIdx;
                return (
                  <g key={pt.entry.key}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isPeak ? 6.5 : 3}
                      fill={isPeak ? '#00F59B' : '#FFFFFF'}
                      fillOpacity={isPeak ? 1 : 0.65}
                    />
                    {isPeak && (
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={12}
                        fill="none"
                        stroke="#00F59B"
                        strokeOpacity="0.45"
                        strokeWidth="1.5"
                      />
                    )}
                  </g>
                );
              })}
            </svg>

            <div className="mt-1 flex items-center justify-between px-2 text-[11px] font-semibold text-white/70">
              <span>{timeline[0]?.label}</span>
              {peakEntry && (
                <span className="pm-recap-display-font text-[12px] font-bold text-[#00F59B]">
                  {peakEntry.label}: {peakEntry.topTrackTitle || `${peakEntry.minutes} min`}
                </span>
              )}
              <span>{timeline[timeline.length - 1]?.label}</span>
            </div>
          </div>
        )}

        {/* Bloque de hábitos abierto sin cajas */}
        <div className="mt-5 border-t border-white/18 pt-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[12px] font-semibold text-white/70">Franja favorita</p>
              <p className="pm-recap-hero-font text-[28px] leading-none font-extrabold text-white">
                {habits.peakSlot}
              </p>
              <p className="pm-recap-body-font mt-0.5 font-mono text-[13px] font-semibold text-[#00C2FF] tabular-nums">
                Pico a las {hourStr}
              </p>
            </div>

            <span aria-hidden="true" className="h-12 w-px bg-white/22" />

            <div className="text-right">
              <p className="text-[12px] font-semibold text-white/70">Día más fuerte</p>
              <p className="pm-recap-hero-font text-[28px] leading-none font-extrabold text-[#00F59B]">
                {habits.peakDayName}
              </p>
            </div>
          </div>

          {/* Tira minimalista L M X J V S D */}
          <div className="mt-4 flex items-end justify-between gap-2">
            {habits.weekdayMinutesMonFirst.map((day) => {
              const val = useWeekdayMinutes ? day.minutes : day.plays;
              const ratio = Math.max(0.18, val / maxWeekdayMin);
              const isBest = val === maxWeekdayMin && val > 0;
              return (
                <div key={day.label} className="flex flex-1 flex-col items-center gap-1.5">
                  <div className="flex h-10 w-full items-end justify-center">
                    <span
                      className="block w-2.5 rounded-full transition-transform duration-300"
                      style={{
                        height: `${Math.round(ratio * 40)}px`,
                        backgroundColor: isBest ? '#00F59B' : 'rgba(255,255,255,0.34)',
                      }}
                    />
                  </div>
                  <span
                    className={`text-[12px] font-bold ${
                      isBest ? 'text-[#00F59B]' : 'text-white/70'
                    }`}
                  >
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </motion.div>

      {/* Nivel 3 */}
      <motion.p
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.16, reducedMotion }}
        className="pm-recap-body-font text-center text-[13px] font-medium text-white/78"
      >
        Tu brújula sonora semanal y horaria real
      </motion.p>
    </section>
  );
};
