import React, { useId } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Clock3 } from 'lucide-react';
import type { RecapScreenSharedProps } from '../recap-motion.ts';

export type RecapTimelineHabitsWideProps = RecapScreenSharedProps & {
  inkTone?: 'dark' | 'light';
};

/**
 * Pantalla 11 (16:9 Panorámica): Pulso Temporal y Horarios sobre aurora (#061D30).
 * Cols 1-8: partitura fluida de evolución SVG/cápsulas; Cols 9-12: hora pico y días tras línea fina.
 */
export const RecapTimelineHabitsWide: React.FC<RecapTimelineHabitsWideProps> = ({
  summary,
  reducedMotion,
  onNext,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `pm-tl-grad-${uid}`;
  const timeline = summary.timeline;
  const peak = summary.peakTimelineEntry;
  const { habits } = summary;
  const hasMultiBucketTimeline = timeline.length >= 2;

  const series = hasMultiBucketTimeline
    ? timeline.map((t) => ({
        key: t.key,
        label: t.label.slice(0, 3),
        fullLabel: t.label,
        value: Math.max(t.minutes, t.plays),
        isPeak: peak?.key === t.key,
      }))
    : habits.weekdayMinutesMonFirst.map((d) => ({
        key: d.label,
        label: d.label,
        fullLabel: d.label,
        value: Math.max(d.minutes, d.plays),
        isPeak: false,
      }));

  const maxVal = Math.max(1, ...series.map((s) => s.value));
  const svgW = 640;
  const svgH = 220;
  const padX = 28;
  const padY = 26;
  const usableW = svgW - padX * 2;
  const usableH = svgH - padY * 2;

  const points = series.map((item, idx) => {
    const x =
      series.length <= 1 ? svgW / 2 : padX + (idx / (series.length - 1)) * usableW;
    const y = padY + usableH - (item.value / maxVal) * usableH;
    return { x, y, ...item };
  });

  const linePath = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1]!.x.toFixed(1)} ${(svgH - padY).toFixed(1)} L ${points[0]!.x.toFixed(1)} ${(svgH - padY).toFixed(1)} Z`
      : '';

  const maxWeekVal = Math.max(
    1,
    ...habits.weekdayMinutesMonFirst.map((d) => Math.max(d.minutes, d.plays))
  );

  return (
    <div
      data-testid="recap-screen-timeline-habits"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-10 px-10 text-white lg:gap-14 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-8): Curva térmica fluida de evolución ── */}
      <div className="col-span-8 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="pm-recap-display-font inline-flex items-center rounded-full bg-[#00F59B] px-3.5 py-1 text-sm font-semibold text-[#041621]">
              Tu año en pulso
            </span>
            <h2
              className="pm-recap-hero-font mt-3 font-extrabold tracking-[-0.03em] text-white"
              style={{
                fontSize: 'clamp(2.2rem, 4vw, 3.5rem)',
                lineHeight: 0.96,
              }}
            >
              {hasMultiBucketTimeline && peak
                ? `${peak.label} fue tu punto más alto`
                : `${habits.peakSlot} fue tu momento favorito`}
            </h2>
          </div>

          {hasMultiBucketTimeline && peak?.topTrackTitle && (
            <div className="text-right">
              <div className="text-xs font-semibold text-[#00F59B]">Canción estrella del pico</div>
              <div className="pm-recap-display-font max-w-[240px] truncate text-base font-bold text-white">
                {peak.topTrackTitle}
              </div>
            </div>
          )}
        </div>

        {/* Gráfica SVG fluida sin caja contenedora */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reducedMotion ? 0.14 : 0.4, ease: [0.23, 1, 0.32, 1] }}
          className="mt-6"
        >
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="h-56 w-full overflow-visible"
            aria-label="Evolución de escuchas en el periodo"
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#00F59B" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#00C2FF" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Línea base */}
            <line
              x1={padX}
              y1={svgH - padY}
              x2={svgW - padX}
              y2={svgH - padY}
              stroke="rgba(255,255,255,0.2)"
              strokeWidth="1.5"
            />

            {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}

            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#00F59B"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {points.map((pt) => (
              <g key={pt.key}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={pt.isPeak ? 8 : 5}
                  fill={pt.isPeak ? '#00F59B' : '#FFFFFF'}
                  stroke="#061D30"
                  strokeWidth="2.5"
                />
                <text
                  x={pt.x}
                  y={svgH - 4}
                  textAnchor="middle"
                  fill={pt.isPeak ? '#00F59B' : 'rgba(255,255,255,0.75)'}
                  fontSize="13"
                  fontWeight={pt.isPeak ? '700' : '500'}
                >
                  {pt.label}
                </text>
              </g>
            ))}
          </svg>
        </motion.div>
      </div>

      {/* ── COLUMNA DERECHA (Cols 9-12): Brújula horaria y días tras divisor fino ── */}
      <div className="col-span-4 flex flex-col items-start border-l border-white/22 pl-8 lg:pl-10">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#00C2FF]">
          <Clock3 className="h-4 w-4" aria-hidden="true" />
          <span>Ritmo y horarios</span>
        </div>

        <div className="mt-4">
          <div className="pm-recap-hero-font text-6xl font-extrabold leading-none tabular-nums text-white">
            {String(habits.peakHour).padStart(2, '0')}:00
          </div>
          <div className="mt-1 text-base font-semibold text-[#00F59B]">
            Tu hora pico · {habits.peakSlot}
          </div>
        </div>

        <div className="mt-5 h-px w-full bg-white/18" aria-hidden="true" />

        <div className="mt-5 w-full">
          <div className="text-xs font-semibold text-white/75">
            Día más fuerte: <span className="text-white">{habits.peakDayName}</span>
          </div>

          {/* 7 cápsulas semanales abiertas */}
          <div className="mt-3 flex h-16 items-end gap-2">
            {habits.weekdayMinutesMonFirst.map((day) => {
              const val = Math.max(day.minutes, day.plays);
              const pct = Math.max(0.18, val / maxWeekVal);
              const isMax = val === maxWeekVal && val > 0;
              return (
                <div key={day.label} className="flex flex-1 flex-col items-center gap-1.5">
                  <div className="flex h-11 w-full items-end">
                    <span
                      className="block w-full rounded-full"
                      style={{
                        height: `${Math.round(pct * 100)}%`,
                        backgroundColor: isMax ? '#00F59B' : 'rgba(255,255,255,0.42)',
                      }}
                    />
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-white/80">
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable pm-recap-display-font mt-8 inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-white px-7 py-3 text-base font-semibold text-[#041621] hover:bg-white/92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span>Siguiente</span>
          <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
