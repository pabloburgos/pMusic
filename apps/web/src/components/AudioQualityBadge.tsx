import React, { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { AudioPlaybackQualityInfo } from '@pmusic/core';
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
  id: 'high' | 'medium' | 'low';
  short: string;
  label: string;
  desc: string;
}> = [
  { id: 'high', short: 'MAX / FLAC', label: 'Máxima / FLAC', desc: 'Hi-Res o mejor calidad' },
  { id: 'medium', short: 'Alta', label: 'Alta (Estándar)', desc: 'Balance perfecto' },
  { id: 'low', short: 'Ahorro', label: 'Ahorro de datos', desc: 'Bajo consumo móvil' },
];

/**
 * Pro frameless quality indicator (MAX / HiFi / HQ) with hover/click details & instant quality switcher.
 */
export const AudioQualityBadge: React.FC<AudioQualityBadgeProps> = React.memo(
  ({ quality, align = 'left' }) => {
    const [open, setOpen] = useState(false);
    const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const { streamQuality, setStreamQuality } = usePMusicStore(
      useShallow((s) => ({
        streamQuality: s.streamQuality,
        setStreamQuality: s.setStreamQuality,
      }))
    );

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

    const tag = isHires ? 'MAX' : isLossless ? 'HiFi' : 'HQ';
    const accent = isHires ? '#FFD432' : isLossless ? '#33FFEE' : '#B4B4BE';

    const headline = isHires
      ? 'FLAC Hi-Res · Sin pérdida'
      : isLossless
        ? 'FLAC Lossless · Calidad CD'
        : 'Audio estándar (con pérdida)';

    const specsLine = isFlac
      ? [
          eff.bitDepth ? `${eff.bitDepth}-bit` : '16-bit',
          formatSampleRateKhz(eff.sampleRateHz),
          eff.bitrateKbps ? `${eff.bitrateKbps.toLocaleString('es-ES')} kbps` : null,
          eff.codec || 'FLAC',
        ]
          .filter(Boolean)
          .join(' · ')
      : [
          eff.codec || (eff.tier === 'medium' ? 'AAC' : 'Opus'),
          eff.bitrateKbps ? `~${eff.bitrateKbps} kbps` : eff.tier === 'high' ? '~160 kbps' : '~64 kbps',
          formatSampleRateKhz(eff.sampleRateHz),
        ].join(' · ');

    const sourceLabel =
      eff.source === 'offline_flac'
        ? 'Desde caché offline (FLAC)'
        : eff.source === 'offline_standard'
          ? 'Desde caché offline'
          : eff.source === 'gdrive_flac'
            ? 'Streaming directo · Google Drive'
            : 'Streaming estándar';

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
            textShadow: isHires
              ? '0 0 12px rgba(255, 212, 50, 0.4)'
              : isLossless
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
            className={`pm-glass-frosted-neutral pm-hud-dark absolute bottom-full pb-2 z-50 w-64 origin-bottom ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            <div className="pm-modal-pop rounded-[14px] border border-white/15 bg-[#0e0e13]/95 p-3 text-left shadow-[0_18px_48px_rgba(0,0,0,0.86)] backdrop-blur-xl">
              <div className="flex items-center gap-2 text-[12px] font-bold text-white">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: accent, boxShadow: `0 0 8px ${accent}` }}
                />
                <span className="truncate">{headline}</span>
              </div>
              <div className="mt-1 text-[11px] font-semibold tabular-nums text-white/80">
                {specsLine}
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-[10.5px] text-white/55">
                <span>{sourceLabel}</span>
                {eff.fileName && (
                  <span className="max-w-[90px] truncate font-mono text-[9.5px] text-white/45">
                    {eff.fileName}
                  </span>
                )}
              </div>

              <div className="mt-2.5 border-t border-white/10 pt-2">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/45">
                  Cambiar calidad al instante
                </div>
                <div className="space-y-1">
                  {QUALITY_OPTIONS.map((opt) => {
                    const active =
                      streamQuality === opt.id || (streamQuality === 'auto' && opt.id === 'high');
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setStreamQuality(opt.id);
                          setOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-colors ${
                          active
                            ? 'bg-white/15 text-white'
                            : 'text-white/75 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <div>
                          <div className="text-[11.5px] font-semibold leading-tight">{opt.label}</div>
                          <div className="text-[10px] text-white/45">{opt.desc}</div>
                        </div>
                        {active && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
AudioQualityBadge.displayName = 'AudioQualityBadge';
