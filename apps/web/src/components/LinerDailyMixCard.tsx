import React, { useId, useRef, useState } from 'react';
import { PMusicLogo } from './PMusicLogo.tsx';
import { optimizeArtworkUrl } from '../utils/image-opt.ts';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { beginCollectionFreePointerDrag } from '../utils/free-track-drag.ts';
import {
  registerVisibleCollection,
  type SelectableCollectionItem,
} from './TrackMarqueeSelector.tsx';

export type LinerDailyMixVariant = 'descubre' | 'mix' | 'discover';

export interface LinerDailyMixCardProps {
  id: string;
  title: string;
  subtitle: string;
  coverUrl: string;
  coverUrls?: string[];
  accentColor?: string;
  variant?: LinerDailyMixVariant;
  labelLeft: string;
  labelRight: string;
  onOpen: () => void;
  onPlay?: () => void;
  selectableKey?: string;
  selectableCollection?: SelectableCollectionItem;
}

/**
 * Painterly 4-cover Daily Mix collage with organic SVG brush distortion,
 * translucent acrylic paint strokes over cover seams, automatic broken-cover
 * fallback, standalone pMusic logo mark, and display lettering along the bottom.
 */
export const LinerDailyMixCard: React.FC<LinerDailyMixCardProps> = React.memo(
  ({
    id,
    title,
    subtitle,
    coverUrl,
    coverUrls,
    accentColor,
    variant = 'mix',
    labelLeft,
    labelRight,
    onOpen,
    onPlay: _onPlay,
    selectableKey,
    selectableCollection,
  }) => {
    const suppressClickRef = useRef(false);
    const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
    const rawFilterId = useId();
    const paintFilterId = `pm-mix-paint-${rawFilterId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

    if (selectableCollection) {
      registerVisibleCollection(selectableCollection);
    }

    const rawCandidates = [
      coverUrl,
      ...(coverUrls ?? []),
      ...((selectableCollection?.tracks ?? []).map((t) => t.thumbnailHighUrl ?? t.thumbnailUrl ?? '')),
    ]
      .map((u) => (u ?? '').trim())
      .filter(Boolean);

    const workingPool = Array.from(new Set(rawCandidates)).filter((u) => !failedUrls[u]);
    const collageTiles =
      workingPool.length > 0
        ? Array.from({ length: 4 }, (_, idx) => workingPool[idx % workingPool.length]!)
        : [];

    const pigment = accentColor || 'var(--pm-ambient-1)';

    return (
      <article
        data-testid="liner-daily-mix-card"
        data-mix-id={id}
        data-mix-variant={variant}
        data-collection-select-key={selectableKey ?? selectableCollection?.key}
        draggable={false}
        onContextMenu={(e) => {
          if (!selectableCollection) return;
          e.preventDefault();
          usePMusicStore
            .getState()
            .openCollectionMenu(selectableCollection, e.clientX, e.clientY);
        }}
        onPointerDown={(e) => {
          if (!selectableCollection) return;
          const el = e.target as HTMLElement | null;
          if (el?.closest('a, [role="link"]')) return;
          const st = usePMusicStore.getState();
          beginCollectionFreePointerDrag({
            pointerType: e.pointerType,
            button: e.button,
            clientX: e.clientX,
            clientY: e.clientY,
            collection: selectableCollection,
            subtitle,
            thumbnailUrl: workingPool[0] ?? coverUrl,
            onDragActivated: () => {
              suppressClickRef.current = true;
            },
            resolveTracks: st.resolveCollectionTracks,
            onDropPlaylist: (plId, trs) => {
              void st.addTracksToPlaylistBatch(plId, trs);
            },
            onDropLiked: (trs) => {
              for (const tr of trs) void st.likeTrackIfNeeded(tr);
            },
            onDropQueue: (trs) => {
              for (const tr of trs) st.addToQueue(tr);
              st.showToast(`${trs.length} canciones de «${title}» añadidas a la cola`);
            },
          });
        }}
        onClickCapture={(e) => {
          if (suppressClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
            suppressClickRef.current = false;
          }
        }}
        className="pm-card-lift group relative w-[156px] shrink-0 cursor-pointer snap-start select-none sm:w-[176px] md:w-[190px]"
      >
        <div className="relative aspect-square w-full overflow-hidden rounded-[14px] bg-[#141414] shadow-[0_12px_30px_rgba(0,0,0,0.48)]">
          {/* SVG painterly brush distortion filter */}
          <svg aria-hidden="true" className="pointer-events-none absolute h-0 w-0 overflow-hidden">
            <defs>
              <filter id={paintFilterId} x="-5%" y="-5%" width="110%" height="110%">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.032"
                  numOctaves="2"
                  seed={variant === 'descubre' ? 7 : variant === 'discover' ? 19 : 11}
                  result="noise"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="noise"
                  scale="6"
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="painted"
                />
                <feColorMatrix in="painted" type="saturate" values="1.18" />
              </filter>
            </defs>
          </svg>

          <button
            type="button"
            draggable={false}
            aria-label={`Abrir ${title}`}
            onClick={onOpen}
            className="relative block h-full w-full overflow-hidden text-left"
          >
            {collageTiles.length > 0 ? (
              <div
                data-testid="liner-mix-collage-art"
                data-collage-count={collageTiles.length}
                data-paint-effect="true"
                style={{ filter: `url(#${paintFilterId})` }}
                className="grid h-full w-full scale-[1.03] grid-cols-2 grid-rows-2"
              >
                <span data-testid="liner-mix-halftone-art" className="sr-only" />
                {collageTiles.map((tileUrl, tileIdx) => (
                  <img
                    key={`${id}-tile-${tileIdx}-${tileUrl.slice(-14)}`}
                    src={optimizeArtworkUrl(tileUrl, 'thumb')}
                    alt={tileIdx === 0 ? title : ''}
                    aria-hidden={tileIdx > 0}
                    loading="lazy"
                    decoding="async"
                    onError={() => {
                      setFailedUrls((prev) => (prev[tileUrl] ? prev : { ...prev, [tileUrl]: true }));
                    }}
                    className="pointer-events-none h-full w-full object-cover"
                  />
                ))}
              </div>
            ) : (
              <div
                data-testid="liner-mix-halftone-art"
                aria-hidden="true"
                className="pm-liner-halftone-fallback pointer-events-none absolute inset-0"
              />
            )}

            {/* Acrylic brushstroke & pigment wash overlay melting seams naturally */}
            <svg
              data-testid="liner-mix-paint-overlay"
              aria-hidden="true"
              viewBox="0 0 200 200"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen opacity-70"
            >
              <defs>
                <radialGradient id={`${paintFilterId}-blob1`} cx="24%" cy="30%" r="48%">
                  <stop offset="0%" stopColor={pigment} stopOpacity="0.62" />
                  <stop offset="100%" stopColor={pigment} stopOpacity="0" />
                </radialGradient>
                <radialGradient id={`${paintFilterId}-blob2`} cx="80%" cy="68%" r="50%">
                  <stop offset="0%" stopColor={pigment} stopOpacity="0.5" />
                  <stop offset="100%" stopColor={pigment} stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect x="0" y="0" width="200" height="200" fill={`url(#${paintFilterId}-blob1)`} />
              <rect x="0" y="0" width="200" height="200" fill={`url(#${paintFilterId}-blob2)`} />
              <path
                d="M-12 96 C 42 74, 96 120, 152 88 C 178 74, 198 86, 214 98"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="12"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M84 -8 C 102 48, 86 112, 114 174 C 122 192, 116 204, 108 212"
                stroke={pigment}
                strokeOpacity="0.34"
                strokeWidth="14"
                strokeLinecap="round"
                fill="none"
              />
              <circle cx="38" cy="142" r="5" fill="rgba(255,255,255,0.16)" />
              <circle cx="158" cy="46" r="7" fill={pigment} fillOpacity="0.32" />
              <circle cx="168" cy="60" r="2.8" fill="rgba(255,255,255,0.22)" />
            </svg>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-20 mix-blend-overlay"
              style={{
                background:
                  'radial-gradient(circle at 22% 18%, rgba(255,255,255,0.45), transparent 52%), radial-gradient(circle at 82% 82%, rgba(0,0,0,0.45), transparent 58%)',
              }}
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(0,0,0,0.34) 0%, transparent 32%, transparent 50%, rgba(0,0,0,0.86) 100%)',
              }}
            />

            <span
              data-testid="liner-mix-pmusic-logo"
              className="pointer-events-none absolute top-3 left-3 z-10 drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)]"
            >
              <PMusicLogo variant="mark" size={20} color="#FFFFFF" />
            </span>

            <div className="pm-liner-mix-type pointer-events-none absolute inset-x-3 bottom-2.5 z-10 flex items-end justify-between gap-2">
              <span className="pm-liner-mix-word text-[22px] sm:text-[25px] md:text-[27px]">
                {labelLeft}
              </span>
              {labelRight ? (
                <span className="pm-liner-mix-num text-[24px] sm:text-[27px] md:text-[29px]">
                  {labelRight}
                </span>
              ) : null}
            </div>
          </button>
        </div>

        <div className="mt-2.5 space-y-0.5 px-0.5">
          <button
            type="button"
            onClick={onOpen}
            className="block w-full truncate text-left text-[13.5px] font-bold leading-snug pm-text-primary hover:underline sm:text-[14px]"
          >
            {title}
          </button>
          <div className="truncate text-[12px] leading-snug pm-text-tertiary">
            {subtitle}
          </div>
        </div>
      </article>
    );
  }
);
LinerDailyMixCard.displayName = 'LinerDailyMixCard';
