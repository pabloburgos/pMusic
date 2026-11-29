import React, { useState } from 'react';
import { Disc3, HardDriveDownload } from 'lucide-react';
import type { AudioPlaybackQualityInfo } from '@pmusic/core';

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

export const AudioQualityBadge: React.FC<AudioQualityBadgeProps> = React.memo(
  ({ quality, compact = false, align = 'left' }) => {
    const [hovered, setHovered] = useState(false);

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

    const pillLabel = isHires
      ? 'HI-RES FLAC'
      : isLossless
        ? 'FLAC'
        : eff.tier === 'high'
          ? 'ALTA'
          : eff.tier === 'medium'
            ? 'MEDIA'
            : 'AHORRO';

    const compactLabel = isHires
      ? 'HI-RES'
      : isLossless
        ? 'FLAC'
        : eff.tier === 'high'
          ? 'HQ'
          : eff.tier === 'medium'
            ? '128K'
            : '64K';

    const headline = isHires
      ? 'FLAC Hi-Res · Sin pérdida (Alta resolución)'
      : isLossless
        ? 'FLAC Lossless · Calidad CD sin pérdida'
        : 'Audio estándar (Con pérdida)';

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
            ? 'Streaming directo · Google Drive FLAC'
            : 'Streaming estándar';

    const pillClasses = isHires
      ? 'border-amber-400/50 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25'
      : isLossless
        ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300 hover:bg-emerald-400/25'
        : 'border-white/15 bg-white/[0.06] text-white/70 hover:bg-white/[0.12] hover:text-white/95';

    return (
      <div
        className="pm-dock-interactive relative inline-flex shrink-0 items-center"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <button
          type="button"
          data-testid="audio-quality-badge"
          aria-label={`${headline}. ${specsLine}`}
          onFocus={() => setHovered(true)}
          onBlur={() => setHovered(false)}
          className={`inline-flex items-center gap-1 rounded-[6px] border px-1.5 py-[2px] text-[9.5px] font-extrabold uppercase tracking-[0.06em] transition-colors ${pillClasses}`}
        >
          {isFlac ? (
            <Disc3 className="h-2.5 w-2.5 shrink-0" />
          ) : eff.isOffline ? (
            <HardDriveDownload className="h-2.5 w-2.5 shrink-0" />
          ) : null}
          <span>{compact ? compactLabel : pillLabel}</span>
        </button>

        {hovered && (
          <div
            role="tooltip"
            data-testid="audio-quality-tooltip"
            className={`pm-glass-frosted-neutral pm-hud-dark pm-menu-pop pointer-events-none absolute bottom-[calc(100%+10px)] z-50 w-64 rounded-[14px] border border-white/15 p-3 text-left shadow-[0_18px_48px_rgba(0,0,0,0.82)] ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-white">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  isHires
                    ? 'bg-amber-400'
                    : isLossless
                      ? 'bg-emerald-400'
                      : 'bg-white/60'
                }`}
              />
              <span className="truncate">{headline}</span>
            </div>
            <div className="mt-1 text-[11px] font-semibold tabular-nums text-white/85">
              {specsLine}
            </div>
            <div className="mt-1.5 flex items-center justify-between border-t border-white/10 pt-1.5 text-[10px] text-white/60">
              <span>{sourceLabel}</span>
              {eff.fileName && (
                <span className="max-w-[95px] truncate font-mono text-[9.5px] text-white/45">
                  {eff.fileName}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
);
AudioQualityBadge.displayName = 'AudioQualityBadge';
