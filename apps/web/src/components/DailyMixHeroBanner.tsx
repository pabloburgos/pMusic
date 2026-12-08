import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, Download, Loader2, MoreHorizontal, Music2 } from 'lucide-react';
import type { Track } from '@pmusic/core';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { optimizeArtworkUrl } from '../utils/image-opt.ts';
import { PMusicLogo } from './PMusicLogo.tsx';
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

interface EmblemWordToken {
  text: string;
  accent: boolean;
  tilt: string;
  offsetY: string;
  isNumber?: boolean;
}

interface ParsedMixEmblem {
  tokens: EmblemWordToken[];
  accentHex: string;
  highlightHex: string;
  deepHex: string;
}

const MIX_PALETTES = [
  { accentHex: '#F43F5E', highlightHex: '#FDA4AF', deepHex: '#BE123C' }, // Crimson Red
  { accentHex: '#F97316', highlightHex: '#FDBA74', deepHex: '#C2410C' }, // Sunset Orange
  { accentHex: '#10B981', highlightHex: '#6EE7B7', deepHex: '#047857' }, // Emerald
  { accentHex: '#A855F7', highlightHex: '#D8B4FE', deepHex: '#7E22CE' }, // Violet
  { accentHex: '#06B6D4', highlightHex: '#67E8F9', deepHex: '#0E7490' }, // Cyan
] as const;

export function parseMixEmblemMeta(id: string, title: string): ParsedMixEmblem {
  const lower = title.toLowerCase();

  if (lower.includes('descubre')) {
    return {
      tokens: [
        { text: 'Descubre', accent: false, tilt: '-3.5deg', offsetY: '-4px' },
        { text: 'lo nuevo', accent: true, tilt: '2.8deg', offsetY: '4px' },
      ],
      accentHex: '#FF6B1A',
      highlightHex: '#FFB347',
      deepHex: '#B83300',
    };
  }

  if (lower.includes('discover')) {
    return {
      tokens: [
        { text: 'Daily', accent: false, tilt: '-3.2deg', offsetY: '-4px' },
        { text: 'Discover', accent: true, tilt: '2.6deg', offsetY: '4px' },
      ],
      accentHex: '#3B82F6',
      highlightHex: '#7DD3FC',
      deepHex: '#1D4ED8',
    };
  }

  const numMatch = /\b([1-9][0-9]?)\b/.exec(title) ?? /mix[_-](\d+)/i.exec(id);
  if (lower.includes('mix') || numMatch) {
    const rawNum = Number.parseInt(numMatch?.[1] ?? '1', 10) || 1;
    const padded = String(rawNum).padStart(2, '0');
    const palette = MIX_PALETTES[(Math.max(1, rawNum) - 1) % MIX_PALETTES.length]!;
    return {
      tokens: [
        { text: 'Daily', accent: false, tilt: '-3.2deg', offsetY: '-4px' },
        { text: 'Mix', accent: false, tilt: '2.2deg', offsetY: '3px' },
        { text: padded, accent: true, tilt: '6deg', offsetY: '-5px', isNumber: true },
      ],
      ...palette,
    };
  }

  const words = title.trim().split(/\s+/).filter(Boolean);
  const hash = Array.from(id || title).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const palette = MIX_PALETTES[hash % MIX_PALETTES.length]!;
  if (words.length >= 2) {
    const splitAt = Math.ceil(words.length / 2);
    return {
      tokens: [
        { text: words.slice(0, splitAt).join(' '), accent: false, tilt: '-3deg', offsetY: '-3px' },
        { text: words.slice(splitAt).join(' '), accent: true, tilt: '2.5deg', offsetY: '4px' },
      ],
      ...palette,
    };
  }
  return {
    tokens: [{ text: title || 'pMusic Mix', accent: true, tilt: '-2deg', offsetY: '0px' }],
    ...palette,
  };
}

/**
 * Normalizes a cover URL into a canonical artwork fingerprint so lower- and
 * higher-resolution variants of the exact same cover (e.g. Deezer 250x250 vs
 * 1000x1000, YouTube =w120 vs =w544) collapse to one entry.
 */
export function canonicalizeArtworkKey(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  try {
    const withoutQuery = clean.split('?')[0] ?? clean;
    return withoutQuery
      .replace(/\/(250x250|500x500|1000x1000|120x120|64x64|300x300)-[^/]+\.(jpg|jpeg|png|webp)$/i, '/cover')
      .replace(/=w\d+-h\d+[^/]*$/i, '')
      .replace(/=s\d+[^/]*$/i, '')
      .toLowerCase();
  } catch {
    return clean.toLowerCase();
  }
}

/**
 * Full-bleed artistic Daily Mix detail banner displaying a non-adjacent-duplicate
 * 50-cover collage wall, lightweight pigment treatments, IntersectionObserver-gated
 * wall motion, and a clean pMusic-logo-style puffy rounded bubble wordmark emblem.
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
    const [isInView, setIsInView] = useState(true);
    const [isDocVisible, setIsDocVisible] = useState(() =>
      typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
    );
    const bannerRef = useRef<HTMLElement | null>(null);
    const reduceMotion = usePMusicStore((s) => s.reducedMotionPref);
    const lowPowerMode = usePMusicStore((s) => s.graphicSaverMode);

    useEffect(() => {
      if (typeof document !== 'undefined') {
        const onVis = () => setIsDocVisible(document.visibilityState !== 'hidden');
        document.addEventListener('visibilitychange', onVis);
        return () => document.removeEventListener('visibilitychange', onVis);
      }
      return undefined;
    }, []);

    useEffect(() => {
      const node = bannerRef.current;
      if (!node || typeof IntersectionObserver === 'undefined') return undefined;
      const io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) setIsInView(entry.isIntersecting);
        },
        { threshold: 0.02 }
      );
      io.observe(node);
      return () => io.disconnect();
    }, []);

    const emblem = useMemo(
      () => parseMixEmblemMeta(playlist.id, playlist.title),
      [playlist.id, playlist.title]
    );

    const workingPool = useMemo(() => {
      const seenKeys = new Set<string>();
      const out: string[] = [];
      const push = (raw?: string | null) => {
        const clean = (raw ?? '').trim();
        if (!clean || failedUrls[clean]) return;
        const canon = canonicalizeArtworkKey(clean);
        if (!canon || seenKeys.has(canon)) return;
        seenKeys.add(canon);
        out.push(clean);
      };
      for (const tr of tracks) {
        push(tr.thumbnailUrl || tr.thumbnailHighUrl);
      }
      push(playlist.thumbnailUrl);
      return out;
    }, [tracks, playlist.thumbnailUrl, failedUrls]);

    // Build 50 mosaic tiles (5 rows x 10 cols) guaranteeing no horizontal OR vertical adjacent duplicates
    const mosaicRows = useMemo(() => {
      const len = workingPool.length;
      const pickedIndices = new Array<number>(50).fill(0);
      for (let idx = 0; idx < 50; idx++) {
        if (len <= 1) {
          pickedIndices[idx] = 0;
          continue;
        }
        const row = Math.floor(idx / 10);
        const col = idx % 10;
        const leftIdx = col > 0 ? pickedIndices[idx - 1]! : -1;
        const topIdx = row > 0 ? pickedIndices[idx - 10]! : -1;

        let candidate = (row * 3 + col) % len;
        for (let step = 0; step < len; step++) {
          const probe = (candidate + step) % len;
          if (probe !== leftIdx && (len <= 2 || probe !== topIdx)) {
            candidate = probe;
            break;
          }
        }
        pickedIndices[idx] = candidate;
      }

      const tiles = pickedIndices.map((poolIdx, idx) => ({
        idx,
        url: len > 0 ? workingPool[poolIdx]! : '',
        effectBucket: idx % 5,
      }));
      return Array.from({ length: 5 }, (_, rowIdx) => tiles.slice(rowIdx * 10, rowIdx * 10 + 10));
    }, [workingPool]);

    const [r, g, b] = heroTintRgb ?? [126, 62, 210];
    const shouldAnimateWall = isInView && isDocVisible && !reduceMotion && !lowPowerMode;

    return (
      <section
        ref={bannerRef}
        data-surface="content"
        data-testid="daily-mix-hero-banner"
        style={
          {
            '--pm-mix-glow': emblem.accentHex,
            '--pm-mix-hi': emblem.highlightHex,
            '--pm-mix-deep': emblem.deepHex,
          } as React.CSSProperties
        }
        className="pm-hud-dark relative -mx-2.5 flex min-h-[340px] flex-col justify-end overflow-hidden bg-[#0A0A0D] px-4 pt-[calc(4.6rem+var(--pm-safe-top,env(safe-area-inset-top)))] pb-6 sm:-mx-4 sm:min-h-[380px] sm:px-5 sm:pt-12 sm:pb-7 md:-mx-5 md:min-h-[410px] xl:-mx-7 xl:px-7"
      >
        {/* 50-Cover Angled Collage Wall */}
        <div
          data-testid="daily-mix-50-mosaic"
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-10 flex flex-col justify-center gap-1.5 overflow-hidden opacity-80 ${
            shouldAnimateWall ? 'pm-mix-wall-playing' : ''
          }`}
          style={{
            transform: 'rotate(-4.5deg) scale(1.12)',
            contain: 'layout paint style',
          }}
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
                    ? 'blur-[2px] saturate-150 brightness-90'
                    : tile.effectBucket === 2
                      ? 'contrast-125 saturate-150 brightness-105'
                      : tile.effectBucket === 3
                        ? 'brightness-75 contrast-110 saturate-125'
                        : tile.effectBucket === 4
                          ? 'saturate-150 brightness-95'
                          : '';

                return (
                  <div
                    key={`dm-tile-${tile.idx}`}
                    data-testid="daily-mix-mosaic-tile"
                    className={`relative aspect-square overflow-hidden rounded-[8px] bg-[#16161C] shadow-md ${effectClass}`}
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
                    {tile.effectBucket === 4 && (
                      <div
                        className="pointer-events-none absolute inset-0 mix-blend-color opacity-45"
                        style={{ backgroundColor: emblem.accentHex }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {/* Rich Chromatic Ambient Wash + Stage Fade */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: `
              radial-gradient(66% 58% at 50% 45%, rgba(8, 8, 12, 0.72) 0%, rgba(10, 10, 14, 0.42) 64%, rgba(10, 10, 14, 0.74) 100%),
              radial-gradient(52% 50% at 24% 26%, color-mix(in srgb, ${emblem.accentHex} 46%, transparent) 0%, transparent 72%),
              radial-gradient(48% 52% at 78% 26%, color-mix(in srgb, ${emblem.highlightHex} 38%, transparent) 0%, transparent 70%),
              radial-gradient(44% 38% at 50% 56%, rgba(${r}, ${g}, ${b}, 0.28) 0%, transparent 72%),
              linear-gradient(180deg, rgba(0, 0, 0, 0.42) 0%, rgba(0, 0, 0, 0.22) 44%, color-mix(in srgb, var(--pm-bg-stage) 78%, transparent) 84%, var(--pm-bg-stage) 100%)
            `,
          }}
        />

        {/* Subtle Flowing Background Ribbon (Clean Vector Curve) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 420"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-75"
        >
          <path
            d="M-40 250 C 220 165, 470 278, 760 172 C 940 108, 1095 178, 1240 124 L 1240 144 C 1090 194, 932 132, 750 194 C 460 296, 210 186, -40 264 Z"
            fill={emblem.accentHex}
            fillOpacity="0.24"
          />
          <circle cx="205" cy="116" r="8" fill={emblem.accentHex} fillOpacity="0.28" />
          <circle cx="992" cy="226" r="10" fill={emblem.highlightHex} fillOpacity="0.25" />
        </svg>

        {/* Centerpiece pMusic-Logo-Style Rounded Bubble Wordmark Emblem */}
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center py-5 text-center sm:py-7">
          <div
            data-testid="daily-mix-graffiti-title"
            aria-label={playlist.title}
            className="relative inline-flex flex-col items-center select-none"
            style={{ transform: 'rotate(-4.5deg)' }}
          >
            {/* Compact Puffy pMusic Emblem Row */}
            <div className="relative flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 sm:gap-x-4">
              {/* Signature pMusic "p" stamp tucked on the left edge */}
              <span
                aria-hidden="true"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] shadow-[0_10px_24px_rgba(0,0,0,0.55),inset_0_2px_4px_rgba(255,255,255,0.45)] sm:h-14 sm:w-14 sm:rounded-[18px]"
                style={{
                  background: `linear-gradient(145deg, ${emblem.highlightHex} 0%, ${emblem.accentHex} 58%, ${emblem.deepHex} 100%)`,
                  transform: 'rotate(-8deg) translateY(-4px)',
                }}
              >
                <PMusicLogo variant="mark" size={26} color="#FFFFFF" />
              </span>

              {emblem.tokens.map((tok, idx) => {
                const wrapClass = tok.isNumber
                  ? 'pm-graffiti-num-wrap text-[54px] sm:text-[74px] md:text-[90px]'
                  : 'pm-graffiti-word-wrap text-[42px] sm:text-[58px] md:text-[72px]';
                const shadowClass = tok.isNumber
                  ? 'pm-graffiti-num-shadow'
                  : 'pm-graffiti-word-shadow';
                const fillClass = tok.accent
                  ? 'pm-graffiti-num-fill'
                  : 'pm-graffiti-word-fill';
                return (
                  <span
                    key={`${tok.text}-${idx}`}
                    className={wrapClass}
                    style={{ transform: `translateY(${tok.offsetY}) rotate(${tok.tilt})` }}
                  >
                    <span aria-hidden="true" className={shadowClass}>
                      {tok.text}
                    </span>
                    <span className={`${fillClass} absolute inset-0`}>
                      {tok.text}
                    </span>
                  </span>
                );
              })}
            </div>

            {/* Clean Rounded Cushion Underline Curve */}
            <svg
              aria-hidden="true"
              data-testid="daily-mix-graffiti-swoosh"
              viewBox="0 0 360 22"
              className="mt-2 h-4 w-52 overflow-visible sm:h-5 sm:w-72 md:w-80"
            >
              <rect
                x="14"
                y="6"
                width="332"
                height="9"
                rx="4.5"
                fill="rgba(7, 7, 10, 0.72)"
                transform="translate(2, 3)"
              />
              <rect
                x="14"
                y="6"
                width="332"
                height="9"
                rx="4.5"
                fill={emblem.accentHex}
              />
              <rect
                x="28"
                y="7.8"
                width="196"
                height="2.8"
                rx="1.4"
                fill="#FFFFFF"
                fillOpacity="0.62"
              />
            </svg>
          </div>
        </div>

        {/* Bottom Mix Metadata (Zero "pMusic Mixes" label) + Action Controls */}
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-4 pt-2">
          <div className="min-w-0 space-y-0.5">
            <div className="tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] font-semibold text-white/85 drop-shadow-sm sm:text-[13px]">
              <span className="inline-flex items-center gap-1.5">
                <Music2 className="h-3.5 w-3.5 opacity-85" />
                <span>
                  {tracks.length} {tracks.length === 1 ? 'pista' : 'pistas'}
                </span>
              </span>
              {totalDurText && (
                <>
                  <span aria-hidden="true" className="opacity-45">
                    •
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 opacity-85" />
                    <span>{totalDurText}</span>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onPlayToggle}
              className="pm-pressable inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-sm font-black text-[#09090C] shadow-[0_14px_34px_rgba(0,0,0,0.45)] transition hover:brightness-95"
            >
              {isPlayingThis ? (
                <RoundedPauseIcon className="h-4 w-4" />
              ) : (
                <RoundedPlayIcon className="h-4 w-4 translate-x-[0.5px]" />
              )}
              <span>{isPlayingThis ? 'Pausar' : 'Reproducir'}</span>
            </button>

            <button
              type="button"
              onClick={onDownloadToggle}
              aria-label={
                allDownloaded
                  ? 'Eliminar mix de descargas'
                  : 'Descargar mix para escuchar sin conexión'
              }
              title={allDownloaded ? 'Quitar descargas' : 'Descargar mix offline'}
              className={`pm-pressable inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold backdrop-blur-md transition ${
                allDownloaded
                  ? 'bg-emerald-500/25 text-emerald-200 hover:bg-rose-500/25 hover:text-rose-200'
                  : 'bg-white/[0.16] text-white hover:bg-white/[0.25]'
              }`}
            >
              {isDownloadingThis ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="tabular-nums">
                    {downloadProgress
                      ? `${downloadProgress.completed}/${downloadProgress.total}`
                      : '...'}
                  </span>
                </>
              ) : allDownloaded ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Descargado</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span className="hidden sm:inline">Descargar</span>
                </>
              )}
            </button>

            <button
              type="button"
              aria-label={`Más acciones para ${playlist.title}`}
              onClick={onMoreClick}
              className="pm-pressable inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.16] text-white backdrop-blur-md transition hover:bg-white/[0.25]"
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>
          </div>
        </div>
      </section>
    );
  }
);
DailyMixHeroBanner.displayName = 'DailyMixHeroBanner';
