import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, Download, Loader2, MoreHorizontal, Music2 } from 'lucide-react';
import type { Track } from '@pmusic/core';
import { usePMusicStore } from '../store/usePMusicStore.ts';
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
      wordA: 'DESCUBRE',
      wordB: 'LO NUEVO',
      badge: 'FRESH',
      accentHex: '#FACC15',
    };
  }
  if (lower.includes('discover')) {
    return {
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
    wordA: 'DAILY',
    wordB: 'MIX',
    badge: padded,
    accentHex: defaultColor,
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
 * 50-cover collage wall, lightweight CSS paint/blur/pigment treatments,
 * IntersectionObserver-gated motion, and multi-layered wildstyle graffiti art.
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

    const graffiti = useMemo(
      () => parseGraffitiMixMeta(playlist.id, playlist.title, heroTintRgb),
      [playlist.id, playlist.title, heroTintRgb]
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
        style={{ '--pm-mix-glow': graffiti.accentHex } as React.CSSProperties}
        className="relative -mx-2.5 flex min-h-[340px] flex-col justify-end overflow-hidden bg-[var(--pm-bg-stage)] px-4 pt-[calc(4.6rem+var(--pm-safe-top,env(safe-area-inset-top)))] pb-6 sm:-mx-4 sm:min-h-[380px] sm:px-5 sm:pt-12 sm:pb-7 md:-mx-5 md:min-h-[410px] xl:-mx-7 xl:px-7"
      >
        {/* 50-Cover Angled Collage Wall (lightweight GPU layers, paused off-screen) */}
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
                        style={{ backgroundColor: graffiti.accentHex }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {/* Rich Chromatic Spray Blooms, Vignette & Soft Stage Fade */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: `
              radial-gradient(62% 56% at 50% 45%, rgba(6, 6, 9, 0.78) 0%, rgba(10, 10, 12, 0.44) 64%, rgba(10, 10, 12, 0.74) 100%),
              radial-gradient(50% 48% at 22% 28%, rgba(${r}, ${g}, ${b}, 0.54) 0%, transparent 72%),
              radial-gradient(48% 52% at 78% 24%, color-mix(in srgb, ${graffiti.accentHex} 48%, transparent) 0%, transparent 70%),
              radial-gradient(36% 32% at 62% 58%, color-mix(in srgb, ${graffiti.accentHex} 22%, transparent) 0%, transparent 68%),
              linear-gradient(180deg, rgba(0, 0, 0, 0.45) 0%, rgba(0, 0, 0, 0.24) 38%, color-mix(in srgb, var(--pm-bg-stage) 76%, transparent) 80%, var(--pm-bg-stage) 100%)
            `,
          }}
        />

        {/* Street-Art Spray Streaks, Halftone Micro-Dots & Paint Splatters */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 420"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-80"
        >
          {/* Tapered background spray ribbon */}
          <path
            d="M-40 248 C 210 148, 450 282, 740 164 C 930 92, 1090 176, 1250 112 L 1250 138 C 1085 196, 918 118, 725 192 C 445 304, 200 174, -40 264 Z"
            fill={graffiti.accentHex}
            fillOpacity="0.22"
          />
          <path
            d="M70 92 C 310 146, 540 72, 875 136 C 1045 168, 1150 96, 1240 120 C 1142 108, 1032 178, 864 148 C 534 86, 304 156, 70 102 Z"
            fill="#FFFFFF"
            fillOpacity="0.14"
          />
          {/* Corner halftone stencil dots */}
          {[0, 1, 2, 3, 4].map((i) => (
            <React.Fragment key={`ht-${i}`}>
              <circle cx={68 + i * 18} cy={62 + (i % 2) * 12} r={2.5} fill="#FFFFFF" fillOpacity="0.22" />
              <circle cx={1120 - i * 18} cy={278 - (i % 2) * 14} r={2.5} fill={graffiti.accentHex} fillOpacity="0.34" />
            </React.Fragment>
          ))}
          {/* Accent spray splatters */}
          <circle cx="195" cy="118" r="9" fill={graffiti.accentHex} fillOpacity="0.34" />
          <circle cx="222" cy="100" r="4" fill="#FFFFFF" fillOpacity="0.3" />
          <circle cx="176" cy="134" r="2.5" fill="#FFFFFF" fillOpacity="0.22" />
          <circle cx="985" cy="232" r="11" fill={graffiti.accentHex} fillOpacity="0.3" />
          <circle cx="1018" cy="208" r="4.5" fill="#FFFFFF" fillOpacity="0.28" />
          <circle cx="964" cy="252" r="3" fill={graffiti.accentHex} fillOpacity="0.4" />
        </svg>

        {/* Centerpiece Multi-Layered Wildstyle Graffiti Title (zero top kicker badge) */}
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center py-5 text-center sm:py-7">
          <div
            data-testid="daily-mix-graffiti-title"
            aria-label={playlist.title}
            className="relative inline-flex flex-col items-center select-none"
            style={{ transform: 'rotate(-4.5deg) skewX(-8deg)' }}
          >
            {/* Dynamic corner spark & street stencil accents */}
            <svg
              aria-hidden="true"
              viewBox="0 0 64 64"
              className="pointer-events-none absolute -top-5 -left-6 h-8 w-8 sm:-top-6 sm:-left-9 sm:h-10 sm:w-10"
            >
              <path
                d="M32 6 L37 25 L56 30 L37 35 L32 54 L27 35 L8 30 L27 25 Z"
                fill={graffiti.accentHex}
                stroke="#070709"
                strokeWidth="3.5"
                strokeLinejoin="round"
              />
              <circle cx="52" cy="12" r="3.5" fill="#FFFFFF" stroke="#070709" strokeWidth="2" />
            </svg>

            <svg
              aria-hidden="true"
              viewBox="0 0 64 64"
              className="pointer-events-none absolute -top-4 -right-5 h-7 w-7 sm:-top-5 sm:-right-8 sm:h-9 sm:w-9"
            >
              <path
                d="M16 42 L44 16 M44 16 L26 16 M44 16 L44 34"
                fill="none"
                stroke={graffiti.accentHex}
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="18" r="3" fill="#FFFFFF" fillOpacity="0.7" />
            </svg>

            {/* Layered chrome + extruded 3D dark contour graffiti lettering */}
            <div className="relative flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1">
              <span
                className="pm-graffiti-word-wrap text-[44px] sm:text-[62px] md:text-[76px]"
                style={{ transform: 'translateY(-5px) rotate(-2deg)' }}
              >
                <span aria-hidden="true" className="pm-graffiti-word-shadow">
                  {graffiti.wordA}
                </span>
                <span className="pm-graffiti-word-fill absolute inset-0">
                  {graffiti.wordA}
                </span>
              </span>

              <span
                className="pm-graffiti-word-wrap text-[44px] sm:text-[62px] md:text-[76px]"
                style={{ transform: 'translateY(4px) rotate(2.5deg)' }}
              >
                <span aria-hidden="true" className="pm-graffiti-word-shadow">
                  {graffiti.wordB}
                </span>
                <span className="pm-graffiti-word-fill absolute inset-0">
                  {graffiti.wordB}
                </span>
              </span>

              <span
                className="pm-graffiti-num-wrap text-[56px] sm:text-[78px] md:text-[94px]"
                style={{ transform: 'translateY(-7px) rotate(6deg)' }}
              >
                <span aria-hidden="true" className="pm-graffiti-num-shadow">
                  {graffiti.badge}
                </span>
                <span className="pm-graffiti-num-fill absolute inset-0">
                  {graffiti.badge}
                </span>
              </span>
            </div>

            {/* Expressive Tapered Calligraphic Brush Swoosh + Paint Drips & Splatter */}
            <svg
              aria-hidden="true"
              data-testid="daily-mix-graffiti-swoosh"
              viewBox="0 0 420 46"
              className="mt-1 h-8 w-64 overflow-visible sm:h-9 sm:w-84 md:w-96"
            >
              {/* Dark extruded backing shadow under the brush swoosh */}
              <path
                d="M12 18 C 98 6, 212 3, 308 12 C 354 16, 392 12, 412 8 C 392 17, 350 23, 300 20 C 206 14, 102 18, 22 24 C 14 25, 8 21, 12 18 Z"
                fill="#070709"
                transform="translate(2, 3)"
              />
              {/* Variable-width tapered accent brush swoosh */}
              <path
                d="M12 18 C 98 6, 212 3, 308 12 C 354 16, 392 12, 412 8 C 392 17, 350 23, 300 20 C 206 14, 102 18, 22 24 C 14 25, 8 21, 12 18 Z"
                fill={graffiti.accentHex}
              />
              {/* Glossy inner core highlight along upper spine */}
              <path
                d="M44 15 C 122 8, 224 7, 314 14 C 338 16, 360 15, 376 13 C 350 18, 320 18, 294 16 C 212 10, 122 11, 44 15 Z"
                fill="#FFFFFF"
                fillOpacity="0.62"
              />
              {/* Organic teardrop paint drips */}
              <path
                d="M114 18 C 117 26, 120 33, 117 37 C 114 40, 110 38, 111 33 C 112 28, 113 23, 114 18 Z"
                fill={graffiti.accentHex}
                stroke="#070709"
                strokeWidth="1.4"
              />
              <path
                d="M278 19 C 281 28, 285 37, 281 42 C 278 45, 273 43, 275 36 C 276 30, 277 24, 278 19 Z"
                fill={graffiti.accentHex}
                stroke="#070709"
                strokeWidth="1.4"
              />
              {/* Fine spray mist & paint splatter droplets */}
              <circle cx="52" cy="30" r="3" fill={graffiti.accentHex} />
              <circle cx="64" cy="34" r="1.6" fill="#FFFFFF" fillOpacity="0.7" />
              <circle cx="158" cy="28" r="2.2" fill="#FFFFFF" fillOpacity="0.65" />
              <circle cx="348" cy="27" r="3.4" fill={graffiti.accentHex} />
              <circle cx="364" cy="31" r="2" fill="#FFFFFF" fillOpacity="0.75" />
              <circle cx="394" cy="21" r="2.5" fill={graffiti.accentHex} />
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

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onPlayToggle}
              className="pm-btn-primary pm-pressable inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-black shadow-[0_14px_34px_rgba(0,0,0,0.45)]"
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
                  ? 'bg-emerald-500/20 text-emerald-300 hover:bg-rose-500/25 hover:text-rose-200'
                  : 'bg-white/[0.12] text-white hover:bg-white/[0.22]'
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
              className="pm-pressable inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.12] text-white backdrop-blur-md transition hover:bg-white/[0.22]"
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
