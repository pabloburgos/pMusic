import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { PMusicLogo } from '../PMusicLogo.tsx';
import type { RecapThermalTone } from './RecapThermalBackdrop.tsx';

export interface RecapStorySegment {
  id: string;
  label: string;
}

export interface RecapStoryChromeProps {
  /** Capítulos reales habilitados para este Recap */
  segments: readonly RecapStorySegment[];
  /** Índice 0-based del capítulo activo */
  activeIndex: number;
  /** Progreso del capítulo activo (0..1) */
  segmentProgress: number;
  /** Etiqueta del periodo (ej. "2026" o "Noviembre 2026") */
  periodLabel: string;
  /** Nota honesta opcional si el historial comenzó avanzado el año */
  startedFromLabel?: string | null;
  /** Pista contextual asignada al capítulo actual */
  nowPlayingTrack?: { title: string; artist: string } | null;
  /** Indica modo sin conexión sin pista descargada para el capítulo */
  isOfflineSilent?: boolean;
  /** Estado de pausa de la historia */
  isPaused: boolean;
  /** Estado de silencio del audio */
  isMuted: boolean;
  /** Arquitectura dual real: vertical 9:16 o panorámica 16:9 */
  layout: 'vertical' | 'wide';
  /** Tono de contraste del chrome según luminosidad del fondo ('dark' | 'light') */
  tone?: RecapThermalTone;
  /** Respeta reducir movimiento */
  reducedMotion?: boolean;
  /** Atenúa suavemente el HUD mientras el usuario mantiene pulsado en móvil */
  dimmed?: boolean;
  /** Color acento del capítulo activo */
  accentColor?: string;
  /** Muestra u oculta la guía discreta inferior de gestos/teclado */
  showHint?: boolean;
  onSelectSegment: (index: number) => void;
  onPrev?: () => void;
  onNext?: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onClose: () => void;
  className?: string;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

const AudioBars2D: React.FC<{ active: boolean; color: string }> = ({ active, color }) => (
  <span aria-hidden="true" className="inline-flex h-3.5 shrink-0 items-end gap-[2.5px]">
    {[0, 120, 240].map((delayMs, idx) => (
      <span
        key={idx}
        className={active ? 'pm-eq-bar block w-[2.5px] rounded-full' : 'block w-[2.5px] rounded-full'}
        style={{
          height: idx === 1 ? '13px' : idx === 0 ? '9px' : '11px',
          backgroundColor: color,
          animationDelay: active ? `${delayMs}ms` : undefined,
          transform: active ? undefined : 'scaleY(0.55)',
          opacity: active ? 1 : 0.68,
        }}
      />
    ))}
  </span>
);

/**
 * Chrome unificado de historias pMusic Recap para 9:16 vertical y 16:9 panorámico.
 * Soporta tono adaptativo ('dark' | 'light') con contraste AA/AAA, barra segmentada
 * GPU (scaleX), marca pMusic + isotipo 'p'-auricular y controles >= 44×44px.
 */
export const RecapStoryChrome: React.FC<RecapStoryChromeProps> = ({
  segments,
  activeIndex,
  segmentProgress,
  periodLabel,
  startedFromLabel,
  nowPlayingTrack,
  isOfflineSilent = false,
  isPaused,
  isMuted,
  layout,
  tone = 'dark',
  reducedMotion = false,
  dimmed = false,
  accentColor = '#FFFFFF',
  showHint = true,
  onSelectSegment,
  onPrev,
  onNext,
  onTogglePause,
  onToggleMute,
  onClose,
  className = '',
}) => {
  const isWide = layout === 'wide';
  const isLight = tone === 'light';
  const clampedProgress = clamp01(segmentProgress);
  const barsAnimated =
    Boolean(nowPlayingTrack) && !isPaused && !isMuted && !isOfflineSilent && !reducedMotion;

  const focusClass = isLight
    ? 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#12100E]'
    : 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

  const trackBgClass = isLight ? 'bg-[#12100E]/20' : 'bg-white/24';
  const trackFillClass = isLight ? 'bg-[#12100E]' : 'bg-white';
  const tooltipClass = isLight
    ? 'bg-[#12100E]/92 text-[#FFFDF9] ring-black/15'
    : 'bg-[#0A0A12]/90 text-[#F5F5F7] ring-white/18';

  const pillSurfaceClass = isLight
    ? 'border-[#12100E]/16 bg-white/68 text-[#12100E]'
    : 'border-white/20 bg-[#0A0A14]/48 text-[#FFFFFF]';

  const controlBtnClass = isLight
    ? 'border-[#12100E]/16 bg-white/64 text-[#12100E] hover:bg-white/88'
    : 'border-white/20 bg-[#0A0A14]/48 text-[#FFFFFF] hover:bg-white/18';

  const secondaryTextClass = isLight ? 'text-[#12100E]/74' : 'text-white/78';
  const primaryTextClass = isLight ? 'text-[#12100E]' : 'text-white';
  const eqColor = isLight ? '#12100E' : accentColor;

  const renderMusicPill = (extraClass = '') => (
    <div
      aria-live="polite"
      className={`inline-flex min-w-0 items-center gap-2 rounded-full border px-3 py-1.5 transition-colors duration-200 ${pillSurfaceClass} ${extraClass}`}
    >
      {isOfflineSilent ? (
        <>
          <WifiOff className={`h-3.5 w-3.5 shrink-0 ${secondaryTextClass}`} aria-hidden="true" />
          <span className={`truncate text-xs font-medium ${secondaryTextClass}`}>
            Sin conexión · Silencio
          </span>
        </>
      ) : nowPlayingTrack ? (
        <>
          <AudioBars2D active={barsAnimated} color={eqColor} />
          <span className="truncate text-xs font-medium">
            <span className={primaryTextClass}>{nowPlayingTrack.title}</span>
            <span className={secondaryTextClass}> · {nowPlayingTrack.artist}</span>
          </span>
        </>
      ) : (
        <span className={`truncate text-xs font-medium ${secondaryTextClass}`}>pMusic Recap</span>
      )}
    </div>
  );

  return (
    <div
      data-recap-tone={tone}
      data-recap-paused={isPaused || reducedMotion ? 'true' : 'false'}
      className={`pointer-events-none fixed inset-0 z-30 flex flex-col justify-between select-none ${className}`}
      style={{
        opacity: dimmed ? 0.28 : 1,
        transition: reducedMotion
          ? 'opacity 140ms var(--ease-recap-out)'
          : 'opacity 200ms var(--ease-recap-out)',
      }}
    >
      {/* ── CABECERA SUPERIOR ── */}
      <header
        className={`pointer-events-auto w-full ${
          isWide
            ? 'mx-auto max-w-[1520px] px-9 pt-5 lg:px-14 lg:pt-6'
            : 'px-3.5 pt-[max(10px,env(safe-area-inset-top))]'
        }`}
      >
        {/* Barra de progreso segmentada (scaleX en GPU, cero reflow) */}
        <div
          role="tablist"
          aria-label="Capítulos de pMusic Recap"
          className={`flex w-full items-center ${isWide ? 'gap-2' : 'gap-1'}`}
        >
          {segments.map((seg, idx) => {
            const isActive = idx === activeIndex;
            const scale = idx < activeIndex ? 1 : isActive ? clampedProgress : 0;

            return (
              <button
                key={seg.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`Ir a ${seg.label} (${idx + 1} de ${segments.length})`}
                title={isWide ? seg.label : undefined}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectSegment(idx);
                }}
                className={`pm-compact-btn group relative min-w-0 flex-1 cursor-pointer ${focusClass} ${
                  isWide ? 'py-2' : 'min-h-[28px] py-1.5'
                }`}
              >
                <span
                  className={`block w-full overflow-hidden rounded-full ${trackBgClass} ${
                    isWide ? 'h-[4px]' : 'h-[3px]'
                  }`}
                >
                  <span
                    className={`block h-full w-full origin-left rounded-full ${trackFillClass}`}
                    style={{
                      transform: `scaleX(${scale.toFixed(4)})`,
                      transition:
                        isActive && !reducedMotion
                          ? 'transform 90ms linear'
                          : reducedMotion
                            ? 'none'
                            : 'transform 200ms var(--ease-recap-out)',
                    }}
                  />
                </span>
                {isWide && (
                  <span
                    className={`pointer-events-none absolute top-full left-1/2 mt-1 hidden -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium opacity-0 ring-1 transition-opacity duration-150 group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:block ${tooltipClass}`}
                  >
                    {seg.label}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Fila 1: Marca pMusic + controles */}
        <div
          className={`flex items-center justify-between gap-2 ${
            isWide ? 'mt-1.5 min-h-[48px]' : 'mt-1 min-h-[44px]'
          }`}
        >
          {/* Marca pMusic + isotipo 'p'-auricular + periodo */}
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {isWide ? (
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-2">
                  <PMusicLogo variant="icon" size={24} color="#FFFFFF" />
                  <PMusicLogo
                    variant="wordmark-only"
                    size={20}
                    color={isLight ? '#12100E' : '#FFFFFF'}
                    className={
                      isLight
                        ? 'pm-recap-wordmark-ink !text-[#12100E]'
                        : 'pm-recap-wordmark-ink !text-white'
                    }
                  />
                </span>
                <span
                  className={`pm-recap-display-font inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${pillSurfaceClass}`}
                >
                  Recap · {periodLabel}
                </span>
                {startedFromLabel && (
                  <span
                    className={`hidden rounded-full border px-2.5 py-0.5 text-xs font-medium xl:inline-flex ${
                      isLight
                        ? 'border-[#12100E]/16 bg-white/55 text-[#12100E]/80'
                        : 'border-white/16 bg-white/10 text-white/85'
                    }`}
                  >
                    {startedFromLabel}
                  </span>
                )}
              </div>
            ) : (
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border ${
                    isLight
                      ? 'border-[#12100E]/18 bg-[#12100E]'
                      : 'border-white/18 bg-[#060608]'
                  }`}
                >
                  <PMusicLogo variant="mark" size={18} color="#FFFFFF" />
                </span>
                <div className="min-w-0 leading-tight">
                  <p className={`pm-recap-display-font truncate text-xs font-semibold ${primaryTextClass}`}>
                    Recap {periodLabel}
                  </p>
                  {startedFromLabel && (
                    <p className={`truncate text-[11px] font-medium ${secondaryTextClass}`}>
                      {startedFromLabel}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Píldora musical en centro solo en panorámico 16:9 */}
          {isWide && renderMusicPill('max-w-[380px]')}

          {/* Botones de control accesibles >= 44×44px */}
          <div className={`flex shrink-0 items-center gap-1.5 ${isWide ? 'flex-1 justify-end' : ''}`}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePause();
              }}
              aria-label={isPaused ? 'Reanudar historia (Espacio)' : 'Pausar historia (Espacio)'}
              aria-pressed={isPaused}
              title={isWide ? (isPaused ? 'Reanudar (Espacio)' : 'Pausar (Espacio)') : undefined}
              className={`pm-recap-pressable inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border ${controlBtnClass} ${focusClass}`}
            >
              {isPaused ? (
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              ) : (
                <Pause className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleMute();
              }}
              aria-label={isMuted ? 'Activar sonido del Recap (M)' : 'Silenciar Recap (M)'}
              aria-pressed={isMuted}
              title={isWide ? (isMuted ? 'Activar sonido (M)' : 'Silenciar (M)') : undefined}
              className={`pm-recap-pressable inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border ${controlBtnClass} ${focusClass}`}
            >
              {isMuted ? (
                <VolumeX className={`h-4 w-4 ${secondaryTextClass}`} aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="Cerrar pMusic Recap (Escape)"
              title={isWide ? 'Cerrar (Esc)' : undefined}
              className={`pm-recap-pressable inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border ${controlBtnClass} ${focusClass}`}
            >
              <X className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Fila 2 exclusiva de móvil 9:16: píldora musical dedicada centrada sin solapamientos */}
        {!isWide && (
          <div className="mt-1.5 flex justify-center">
            {renderMusicPill('max-w-full py-1')}
          </div>
        )}
      </header>

      {/* ── PIE ACCESIBLE (NAVEGACIÓN Y GUÍA TÁCTIL / TECLADO) ── */}
      {showHint && (
        <footer
          className={`pointer-events-none w-full ${
            isWide
              ? 'mx-auto flex max-w-[1520px] items-center justify-between px-9 pb-5 lg:px-14 lg:pb-6'
              : 'flex items-center justify-center px-4 pb-[max(12px,env(safe-area-inset-bottom))]'
          }`}
        >
          {isWide ? (
            <>
              <div className="pointer-events-auto flex items-center gap-2">
                {onPrev && (
                  <button
                    type="button"
                    onClick={onPrev}
                    disabled={activeIndex <= 0}
                    aria-label="Capítulo anterior (Flecha izquierda)"
                    className={`pm-recap-pressable inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-35 ${controlBtnClass} ${focusClass}`}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Anterior</span>
                  </button>
                )}
                {onNext && (
                  <button
                    type="button"
                    onClick={onNext}
                    disabled={activeIndex >= segments.length - 1}
                    aria-label="Siguiente capítulo (Flecha derecha)"
                    className={`pm-recap-pressable inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-35 ${controlBtnClass} ${focusClass}`}
                  >
                    <span>Siguiente</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              <p className={`text-xs font-medium ${secondaryTextClass}`}>
                Flechas para navegar · Espacio pausar · M silenciar · Esc salir
              </p>
            </>
          ) : (
            <p
              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                isLight
                  ? 'border-[#12100E]/14 bg-white/64 text-[#12100E]'
                  : 'border-white/14 bg-[#0A0A14]/48 text-white/85'
              }`}
            >
              Toca los lados · Mantén para pausar · Desliza abajo para salir
            </p>
          )}
        </footer>
      )}
    </div>
  );
};
