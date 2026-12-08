import React, { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { AudioPlaybackQualityInfo, AudioStreamQuality } from '@pmusic/core';
import { useShallow } from 'zustand/react/shallow';
import { usePMusicStore } from '../store/usePMusicStore.ts';

export interface AudioQualityBadgeProps {
  quality: AudioPlaybackQualityInfo | null;
  compact?: boolean;
  align?: 'left' | 'right';
}

function formatSampleRateKhz(hz?: number): string {
  if (!hz || hz <= 0) return '44.1 kHz';
  const khz = hz / 1000;
  return Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1)} kHz`;
}

const QUALITY_OPTIONS: ReadonlyArray<{
  id: AudioStreamQuality;
  label: string;
}> = [
  { id: 'lossless', label: 'Máxima (FLAC)' },
  { id: 'high', label: 'Alta (YouTube)' },
  { id: 'medium', label: 'Media' },
  { id: 'low', label: 'Ahorro' },
  { id: 'auto', label: 'Automática' },
];

/**
 * Pro frameless quality indicator (MAX / HiFi / HQ) with compact hover/click details & instant quality switcher.
 */
export const AudioQualityBadge: React.FC<AudioQualityBadgeProps> = React.memo(
  ({ quality, align = 'left' }) => {
    const [open, setOpen] = useState(false);
    const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const { streamQuality, setStreamQuality, themeId } = usePMusicStore(
      useShallow((s) => ({
        streamQuality: s.streamQuality,
        setStreamQuality: s.setStreamQuality,
        themeId: s.themeId,
      }))
    );
    const isLight = themeId === 'nordic-light';

    const openMenu = () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setOpen(true);
    };

    const scheduleClose = () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      closeTimerRef.current = setTimeout(() => setOpen(false), 160);
    };

    const eff: AudioPlaybackQualityInfo = quality ?? {
      tier: 'high',
      codec: 'Opus',
      bitrateKbps: 160,
      sampleRateHz: 48_000,
      source: 'stream',
      isOffline: false,
    };

    const isHires = eff.tier === 'hires';
    const isLossless = eff.tier === 'lossless';
    const isFlac = isHires || isLossless;
    const isEco = !isFlac && (eff.tier === 'low' || (!quality && streamQuality === 'low'));
    const isMedium = !isFlac && eff.tier === 'medium';

    const tag = isHires
      ? 'MAX'
      : isLossless
        ? 'HiFi'
        : isEco
          ? 'ECO'
          : isMedium
            ? 'MEDIA'
            : 'ALTA';
    const accent = isLight
      ? isHires
        ? '#B45309'
        : isLossless
          ? '#0F766E'
          : isEco
            ? '#575046'
            : isMedium
              ? '#2563EB'
              : '#3B5BDB'
      : isHires
        ? '#FFD432'
        : isLossless
          ? '#33FFEE'
          : isEco
            ? '#A1A1AA'
            : isMedium
              ? '#93C5FD'
              : '#C7D2FE';
    const gradientGlow = isLight
      ? isHires
        ? 'rgba(180, 83, 9, 0.14)'
        : isLossless
          ? 'rgba(15, 118, 110, 0.14)'
          : isEco
            ? 'rgba(87, 80, 70, 0.10)'
            : 'rgba(59, 91, 219, 0.12)'
      : isHires
        ? 'rgba(255, 212, 50, 0.22)'
        : isLossless
          ? 'rgba(51, 255, 238, 0.20)'
          : isEco
            ? 'rgba(161, 161, 170, 0.15)'
            : 'rgba(165, 180, 252, 0.18)';

    const headline = isHires
      ? 'Hi-Res FLAC'
      : isLossless
        ? 'FLAC Lossless'
        : isEco
          ? 'Ahorro de datos'
          : isMedium
            ? 'Calidad media'
            : 'Alta calidad';

    const specsLine = isFlac
      ? [
          eff.bitDepth ? `${eff.bitDepth}-bit` : '16-bit',
          formatSampleRateKhz(eff.sampleRateHz),
          eff.bitrateKbps ? `${eff.bitrateKbps.toLocaleString('es-ES')} kbps` : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : [
          eff.codec || (isMedium ? 'AAC' : 'Opus'),
          eff.bitrateKbps
            ? `~${eff.bitrateKbps} kbps`
            : isEco
              ? '~64 kbps'
              : isMedium
                ? '~128 kbps'
                : '~160 kbps',
        ].join(' · ');

    return (
      <div
        className="pm-dock-interactive relative inline-flex shrink-0 items-center"
        onMouseEnter={openMenu}
        onMouseLeave={scheduleClose}
      >
        <button
          type="button"
          data-testid="audio-quality-badge"
          aria-label={`${headline}. ${specsLine}`}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          style={{
            color: accent,
            textShadow:
              !isLight && isHires
                ? '0 0 12px rgba(255, 212, 50, 0.4)'
                : !isLight && isLossless
                  ? '0 0 10px rgba(51, 255, 238, 0.35)'
                  : undefined,
          }}
          className="inline-flex h-6 items-center gap-1 px-1.5 text-[10.5px] font-black uppercase leading-none tracking-[0.06em] opacity-90 transition-all duration-150 hover:scale-105 hover:opacity-100 active:scale-95"
        >
          <span aria-hidden="true" className="inline-flex items-end gap-[1.5px] h-2.5">
            <span
              className="w-[1.5px] rounded-full"
              style={{ height: '4px', background: accent, opacity: 0.7 }}
            />
            <span
              className="w-[1.5px] rounded-full"
              style={{ height: '7px', background: accent, opacity: 0.88 }}
            />
            <span
              className="w-[1.5px] rounded-full"
              style={{ height: isFlac ? '10px' : '6px', background: accent }}
            />
          </span>
          <span>{tag}</span>
        </button>

        {open && (
          <div
            role="dialog"
            data-testid="audio-quality-tooltip"
            onMouseEnter={openMenu}
            onMouseLeave={scheduleClose}
            className={`absolute bottom-full pb-2.5 z-50 w-56 origin-bottom ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            <div
              style={{ '--pm-qual-glow': gradientGlow } as React.CSSProperties}
              className="pm-modal-pop pm-quality-popover rounded-[18px] p-3.5 text-left"
            >
              <div
                className={`flex items-center gap-2 text-[12.5px] font-bold ${
                  isLight ? 'text-[#1C1915]' : 'text-white'
                }`}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{
                    background: accent,
                    boxShadow: isLight ? undefined : `0 0 10px ${accent}`,
                  }}
                />
                <span className="truncate">{headline}</span>
              </div>
              <div
                className={`mt-1 text-[11px] font-medium tabular-nums ${
                  isLight ? 'text-[#575046]' : 'text-white/65'
                }`}
              >
                {specsLine}
              </div>

              <div
                className={`mt-3 space-y-1 border-t pt-2.5 ${
                  isLight ? 'border-black/10' : 'border-white/10'
                }`}
              >
                {QUALITY_OPTIONS.map((opt) => {
                  const active = streamQuality === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setStreamQuality(opt.id);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-[10px] px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                        active
                          ? isLight
                            ? 'bg-black/[0.08] font-semibold text-[#1C1915]'
                            : 'bg-white/14 font-semibold text-white'
                          : isLight
                            ? 'font-medium text-[#575046] hover:bg-black/[0.05] hover:text-[#1C1915]'
                            : 'font-medium text-white/75 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {active && <Check className="h-3.5 w-3.5 shrink-0" style={{ color: accent }} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
AudioQualityBadge.displayName = 'AudioQualityBadge';
