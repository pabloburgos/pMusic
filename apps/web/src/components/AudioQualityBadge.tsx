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

const TIER_LEVEL: Record<AudioPlaybackQualityInfo['tier'], number> = {
  low: 1,
  medium: 2,
  high: 3,
  lossless: 4,
  hires: 5,
};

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
    const level = TIER_LEVEL[eff.tier];

    const label = isHires
      ? 'Hi-Res'
      : isLossless
        ? 'Lossless'
        : eff.tier === 'high'
          ? 'HQ'
          : eff.tier === 'medium'
            ? '128k'
            : '64k';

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

    const accent = isHires ? '#FBBF24' : isLossless ? '#34D399' : '#A1A1AA';
    const pillStyle: React.CSSProperties = {
      color: accent,
      borderColor: `${accent}55`,
      background: isFlac
        ? `linear-gradient(135deg, ${accent}26, ${accent}0D)`
        : 'rgba(255,255,255,0.06)',
      boxShadow: hovered && isFlac ? `0 0 14px ${accent}55` : undefined,
    };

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
          style={pillStyle}
          className="inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-[10px] font-extrabold uppercase tracking-[0.08em] transition-all duration-200 hover:scale-[1.04] active:scale-95"
        >
          <span aria-hidden="true" className="flex h-2.5 items-end gap-[1.5px]">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="w-[2px] rounded-full transition-all duration-300"
                style={{
                  height: `${30 + i * 17}%`,
                  background: accent,
                  opacity: i < level ? 1 : 0.22,
                }}
              />
            ))}
          </span>
          <span>{compact ? label : isFlac ? `${label} · FLAC` : label}</span>
        </button>

        <div
          role="tooltip"
          data-testid={hovered ? 'audio-quality-tooltip' : undefined}
          aria-hidden={!hovered}
          className={`pm-glass-frosted-neutral pm-hud-dark pointer-events-none absolute bottom-[calc(100%+12px)] z-50 w-64 origin-bottom rounded-[16px] border border-white/15 p-3.5 text-left shadow-[0_18px_48px_rgba(0,0,0,0.82)] transition-all duration-200 ${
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
              <div className="mt-2.5 flex gap-1" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((n) => (
                  <span
                    key={n}
                    className="h-1 flex-1 rounded-full"
                    style={{ background: n <= level ? accent : 'rgba(255,255,255,0.14)' }}
                  />
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] text-white/60">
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
