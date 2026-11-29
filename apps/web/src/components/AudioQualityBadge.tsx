import React, { useState } from 'react';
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

/**
 * Tidal-style quality tag: tiny outlined rounded tag showing only "MAX" (Hi-Res FLAC),
 * "HiFi" (Lossless FLAC) or "HQ" (lossy). All details live in the hover tooltip.
 */
export const AudioQualityBadge: React.FC<AudioQualityBadgeProps> = React.memo(
  ({ quality, align = 'left' }) => {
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

    const tag = isHires ? 'MAX' : isLossless ? 'HiFi' : 'HQ';
    const accent = isHires ? '#FFD432' : isLossless ? '#33FFEE' : '#A1A1AA';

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
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <button
          type="button"
          data-testid="audio-quality-badge"
          aria-label={`${headline}. ${specsLine}`}
          onFocus={() => setHovered(true)}
          onBlur={() => setHovered(false)}
          style={{ color: accent, borderColor: accent }}
          className="inline-flex h-[18px] items-center justify-center rounded-[4px] border px-1 text-[9.5px] font-black leading-none tracking-[0.02em] transition-transform duration-150 hover:scale-110 active:scale-95"
        >
          {tag}
        </button>

        <div
          role="tooltip"
          data-testid={hovered ? 'audio-quality-tooltip' : undefined}
          aria-hidden={!hovered}
          className={`pm-glass-frosted-neutral pm-hud-dark pointer-events-none absolute bottom-[calc(100%+12px)] z-50 w-60 origin-bottom rounded-[14px] border border-white/15 p-3 text-left shadow-[0_18px_48px_rgba(0,0,0,0.82)] transition-all duration-200 ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${hovered ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-1.5 scale-95 opacity-0'}`}
        >
          {hovered && (
            <>
              <div className="flex items-center gap-2 text-[12px] font-bold text-white">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: accent, boxShadow: `0 0 8px ${accent}` }}
                />
                <span className="truncate">{headline}</span>
              </div>
              <div className="mt-1.5 text-[11.5px] font-semibold tabular-nums text-white/85">
                {specsLine}
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-[10.5px] text-white/60">
                <span>{sourceLabel}</span>
                {eff.fileName && (
                  <span className="max-w-[90px] truncate font-mono text-[9.5px] text-white/45">
                    {eff.fileName}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }
);
AudioQualityBadge.displayName = 'AudioQualityBadge';
