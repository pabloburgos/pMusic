import React, { useId, useMemo, useState } from 'react';
import { Check, Clock, Download, Loader2, MoreHorizontal, Music2 } from 'lucide-react';
import type { Track } from '@pmusic/core';
import { optimizeArtworkUrl } from '../utils/image-opt.ts';
import { RoundedPauseIcon, RoundedPlayIcon } from './TransportIcons.tsx';

export type RgbTriple = [number, number, number];

export interface DailyMixHeroBannerProps {
  playlist: {
    id: string;
    title: string;
    author?: string;
    thumbnailUrl?: string;
  };
  tracks: Track[];
  heroTintRgb: RgbTriple | null;
  totalDurText: string;
  isPlayingThis: boolean;
  isDownloadingThis: boolean;
  downloadProgress?: { completed: number; total: number } | null;
  allDownloaded: boolean;
  onPlayToggle: () => void;
  onDownloadToggle: () => void;
  onMoreClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

interface ParsedGraffitiTitle {
  tag: string;
  wordA: string;
  wordB: string;
  badge: string;
  accentHex: string;
}

function parseGraffitiMixMeta(
  id: string,
  title: string,
  rgb: RgbTriple | null
): ParsedGraffitiTitle {
  const lower = title.toLowerCase();
  const [r, g, b] = rgb ?? [192, 132, 252];
  const dynamicAccent = `rgb(${Math.min(255, r + 40)}, ${Math.min(255, g + 40)}, ${Math.min(255, b + 40)})`;

  if (lower.includes('descubre')) {
    return {
      tag: 'pMUSIC · 15 DÍAS',
      wordA: 'DESCUBRE',
      wordB: 'LO NUEVO',
      badge: 'FRESH',
      accentHex: '#FACC15',
    };
  }
  if (lower.includes('discover')) {
    return {
      tag: 'pMUSIC · RADAR',
      wordA: 'DAILY',
      wordB: 'DISCOVER',
      badge: '★',
      accentHex: '#38BDF8',
    };
  }
  const numMatch = /\b([1-9][0-9]?)\b/.exec(title) ?? /mix[_-](\d+)/i.exec(id);
  const rawNum = numMatch?.[1] ?? '1';
  const padded = rawNum.padStart(2, '0');
  const defaultColor = rawNum === '2' ? '#F97316' : rgb ? dynamicAccent : '#C084FC';
  return {
    tag: 'pMUSIC · MIX EXCLUSIVO',
    wordA: 'DAILY',
    wordB: 'MIX',
    badge: padded,
    accentHex: defaultColor,
  };
}

/**
 * Full-bleed artistic Daily Mix detail banner displaying a 50-cover animated
 * collage wall layered with paint, blur, saturation blooms, spray splatters,
 * and an angled non-straight graffiti title centerpiece (no left square cover).
 */
export const DailyMixHeroBanner: React.FC<DailyMixHeroBannerProps> = React.memo(
  ({
    playlist,
    tracks,
    heroTintRgb,
    totalDurText,
    isPlayingThis,
    isDownloadingThis,
    downloadProgress,
    allDownloaded,
    onPlayToggle,
    onDownloadToggle,
    onMoreClick,
  }) => {
    const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
    const rawId = useId();
    const filterUid = `pm-dm-banner-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

    const graffiti = useMemo(
      () => parseGraffitiMixMeta(playlist.id, playlist.title, heroTintRgb),
      [playlist.id, playlist.title, heroTintRgb]
    );

    const workingPool = useMemo(() => {
      const seen = new Set<string>();
      const out: string[] = [];
      const push = (raw?: string | null) => {
        const clean = (raw ?? '').trim();
        if (!clean || failedUrls[clean] || seen.has(clean)) return;
        seen.add(clean);
        out.push(clean);
      };
      for (const tr of tracks) {
        push(tr.thumbnailUrl);
        push(tr.thumbnailHighUrl);
      }
      push(playlist.thumbnailUrl);
      return out;
    }, [tracks, playlist.thumbnailUrl, failedUrls]);

    // Build exactly 50 mosaic tiles across 5 angled rows of 10 covers with mixed visual treatments
    const mosaicRows = useMemo(() => {
      const tiles = Array.from({ length: 50 }, (_, idx) => {
        const url = workingPool.length > 0 ? workingPool[idx % workingPool.length]! : '';
        const effectBucket = idx % 5;
        return { idx, url, effectBucket };
      });
      return Array.from({ length: 5 }, (_, rowIdx) => tiles.slice(rowIdx * 10, rowIdx * 10 + 10));
    }, [workingPool]);

    const [r, g, b] = heroTintRgb ?? [126, 62, 210];

    return (
      <section
        data-surface="content"
        data-testid="daily-mix-hero-banner"
        style={{ '--pm-mix-glow': graffiti.accentHex } as React.CSSProperties}
        className="relative -mx-2.5 flex min-h-[340px] flex-col justify-end overflow-hidden bg-[var(--pm-bg-stage)] px-4 pt-[calc(4.6rem+var(--pm-safe-top,env(safe-area-inset-top)))] pb-6 sm:-mx-4 sm:min-h-[380px] sm:px-5 sm:pt-12 sm:pb-7 md:-mx-5 md:min-h-[410px] xl:-mx-7 xl:px-7"
      >
        {/* SVG Painterly Texture Filter for Mosaic Covers */}
        <svg aria-hidden="true" className="pointer-events-none absolute h-0 w-0 overflow-hidden">
          <defs>
            <filter id={`${filterUid}-oil`} x="-6%" y="-6%" width="112%" height="112%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.028"
                numOctaves="2"
                seed="14"
                result="noise"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="noise"
                scale="8"
                xChannelSelector="R"
                yChannelSelector="G"
                result="warped"
              />
              <feColorMatrix in="warped" type="saturate" values="1.28" />
            </filter>
          </defs>
        </svg>

        {/* 50-Cover Angled Kinetic Mosaic Wall */}
        <div
          data-testid="daily-mix-50-mosaic"
          aria-hidden="true"
          className="pointer-events-none absolute -inset-10 flex flex-col justify-center gap-1.5 overflow-hidden opacity-80"
          style={{ transform: 'rotate(-4.5deg) scale(1.12)' }}
        >
          {mosaicRows.map((row, rowIdx) => (
            <div
              key={`dm-row-${rowIdx}`}
              className={`grid grid-cols-10 gap-1.5 ${
                rowIdx % 2 === 0 ? 'pm-mix-wall-row-a' : 'pm-mix-wall-row-b'
              }`}
            >
              {row.map((tile) => {
                const effectClass =
                  tile.effectBucket === 1
                    ? 'blur-[2.5px] saturate-150 brightness-95'
                    : tile.effectBucket === 2
                      ? 'contrast-125 saturate-150 brightness-105'
                      : tile.effectBucket === 3
                        ? 'pm-mix-tile-breathe'
                        : '';
                const filterStyle =
                  tile.effectBucket === 4 ? { filter: `url(#${filterUid}-oil)` } : undefined;
                const delayStyle =
                  tile.effectBucket === 3
                    ? { animationDelay: `${(tile.idx % 7) * 0.85}s` }
                    : undefined;

                return (
                  <div
                    key={`dm-tile-${tile.idx}`}
                    data-testid="daily-mix-mosaic-tile"
                    className={`aspect-square overflow-hidden rounded-[8px] bg-[#16161C] shadow-md ${effectClass}`}
                    style={{ ...filterStyle, ...delayStyle }}
                  >
                    {tile.url ? (
                      <img
                        src={optimizeArtworkUrl(tile.url, 'thumb')}
                        alt=""
                        loading="eager"
                        decoding="async"
                        onError={() => {
                          setFailedUrls((prev) =>
                            prev[tile.url] ? prev : { ...prev, [tile.url]: true }
                          );
                        }}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        className="h-full w-full"
                        style={{
                          background: `linear-gradient(135deg, rgba(${r}, ${g}, ${b}, 0.55), #141418)`,
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {/* Chromatic Paint Washes, Blur Glow & Vignette Layers */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: `
              radial-gradient(64% 58% at 50% 44%, rgba(6, 6, 9, 0.78) 0%, rgba(10, 10, 12, 0.42) 64%, rgba(10, 10, 12, 0.72) 100%),
              radial-gradient(52% 48% at 22% 28%, rgba(${r}, ${g}, ${b}, 0.52) 0%, transparent 72%),
              radial-gradient(48% 52% at 78% 24%, color-mix(in srgb, ${graffiti.accentHex} 45%, transparent) 0%, transparent 70%),
              linear-gradient(180deg, rgba(0, 0, 0, 0.42) 0%, rgba(0, 0, 0, 0.25) 38%, color-mix(in srgb, var(--pm-bg-stage) 76%, transparent) 80%, var(--pm-bg-stage) 100%)
            `,
          }}
        />

        {/* Expressive SVG Acrylic Brush Strokes & Paint Splatters */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 420"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-75"
        >
          <path
            d="M-60 250 C 190 155, 420 295, 710 182 C 910 105, 1080 198, 1260 132"
            stroke={graffiti.accentHex}
            strokeOpacity="0.28"
            strokeWidth="36"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M90 88 C 320 148, 520 68, 860 138 C 1020 172, 1140 94, 1240 124"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="18"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="215" cy="118" r="10" fill={graffiti.accentHex} fillOpacity="0.35" />
          <circle cx="242" cy="102" r="4" fill="rgba(255,255,255,0.28)" />
          <circle cx="965" cy="236" r="13" fill={graffiti.accentHex} fillOpacity="0.32" />
          <circle cx="996" cy="212" r="5" fill="rgba(255,255,255,0.26)" />
        </svg>

        {/* Centerpiece Tilted Non-Straight Street Graffiti Lettering */}
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center py-4 text-center sm:py-6">
          <div
            data-testid="daily-mix-graffiti-title"
            aria-label={playlist.title}
            className="relative inline-flex flex-col items-center select-none"
            style={{ transform: 'rotate(-4.5deg) skewX(-7deg)' }}
          >
            <span
              className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-0.5 text-[10px] font-black uppercase tracking-[0.22em] text-white/90 shadow-lg"
              style={{ transform: 'rotate(2.5deg)' }}
            >
              {graffiti.tag}
            </span>

            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5">
              <span
                className="pm-graffiti-word text-[42px] sm:text-[58px] md:text-[72px]"
                style={{ transform: 'translateY(-4px) rotate(-1.5deg)' }}
              >
                {graffiti.wordA}
              </span>
              <span
                className="pm-graffiti-word text-[42px] sm:text-[58px] md:text-[72px]"
                style={{ transform: 'translateY(5px) rotate(2deg)' }}
              >
                {graffiti.wordB}
              </span>
              <span
                className="pm-graffiti-num text-[52px] sm:text-[72px] md:text-[88px]"
                style={{
                  color: graffiti.accentHex,
                  transform: 'translateY(-6px) rotate(5.5deg)',
                }}
              >
                {graffiti.badge}
              </span>
            </div>

            {/* Expressive Paint Underline & Drip Droplets */}
            <svg
              aria-hidden="true"
              viewBox="0 0 360 32"
              className="mt-1.5 h-6 w-56 overflow-visible sm:w-72 md:w-84"
            >
              <path
                d="M12 12 Q 115 3, 210 13 T 348 8"
                stroke={graffiti.accentHex}
                strokeWidth="7"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M92 14 L 92 27"
                stroke={graffiti.accentHex}
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              <path
                d="M254 11 L 254 24"
                stroke={graffiti.accentHex}
                strokeWidth="4"
                strokeLinecap="round"
              />
              <circle cx="312" cy="22" r="3" fill={graffiti.accentHex} />
            </svg>
          </div>
        </div>

        {/* Bottom Mix Metadata + Action Controls Row */}
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-4 pt-2">
          <div className="min-w-0 space-y-0.5">
            {playlist.author && (
              <div className="text-xs font-bold tracking-wide text-white/85 sm:text-sm">
                {playlist.author}
              </div>
            )}
            <div className="tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] font-medium text-white/75 sm:text-[13px]">
              <span className="inline-flex items-center gap-1.5">
                <Music2 className="h-3.5 w-3.5 opacity-80" />
                <span>
                  {tracks.length} {tracks.length === 1 ? 'pista' : 'pistas'}
                </span>
              </span>
              {totalDurText && (
                <>
                  <span aria-hidden="true" className="opacity-40">
                    •
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 opacity-80" />
                    <span>{totalDurText}</span>
                  </span>
                </>
              )}
            </div>
          </div>

          <div
            data-testid="detail-hero-actions"
            className="flex shrink-0 items-center gap-2 sm:gap-3"
          >
            <button
              type="button"
              disabled={tracks.length === 0}
              aria-label={
                isDownloadingThis
                  ? `Descargando ${downloadProgress?.completed ?? 0} de ${downloadProgress?.total ?? tracks.length}`
                  : allDownloaded
                    ? 'Descargada offline'
                    : 'Descargar offline'
              }
              title={allDownloaded ? 'Descargada offline' : 'Descargar para escuchar sin conexión'}
              onClick={onDownloadToggle}
              className="pm-pressable inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.08] text-white/90 transition hover:bg-white/[0.16] hover:text-white disabled:opacity-40"
            >
              {isDownloadingThis ? (
                <Loader2 className="h-5 w-5 animate-spin text-emerald-300" />
              ) : allDownloaded ? (
                <Check strokeWidth={2.5} className="h-5 w-5 text-emerald-400" />
              ) : (
                <Download className="h-5 w-5" />
              )}
            </button>

            <button
              type="button"
              data-testid="editorial-more-options-btn"
              aria-label="Más opciones de playlist"
              title="Más opciones"
              onClick={onMoreClick}
              className="pm-pressable inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.08] text-white/90 transition hover:bg-white/[0.16] hover:text-white"
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>

            <button
              type="button"
              aria-label={isPlayingThis ? 'Pausar' : 'Reproducir'}
              title={isPlayingThis ? 'Pausar' : 'Reproducir'}
              onClick={onPlayToggle}
              className="pm-pressable flex h-[64px] w-[64px] items-center justify-center border-0 bg-transparent text-white drop-shadow-[0_6px_22px_rgba(0,0,0,0.65)] transition-transform duration-150 hover:scale-105 active:scale-90 focus:outline-none sm:h-[76px] sm:w-[76px]"
            >
              {isPlayingThis ? (
                <RoundedPauseIcon className="h-[58px] w-[58px] sm:h-[70px] sm:w-[70px]" />
              ) : (
                <RoundedPlayIcon className="h-[58px] w-[58px] translate-x-[2px] sm:h-[70px] sm:w-[70px]" />
              )}
            </button>
          </div>
        </div>
      </section>
    );
  }
);
DailyMixHeroBanner.displayName = 'DailyMixHeroBanner';
