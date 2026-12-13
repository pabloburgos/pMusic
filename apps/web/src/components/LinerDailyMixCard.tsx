import React, { useId, useRef, useState } from 'react';
import { PMusicLogo } from './PMusicLogo.tsx';
import { optimizeArtworkUrl } from '../utils/image-opt.ts';
import { resolveMixLogoSpec } from '../utils/mix-logos.ts';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { beginCollectionFreePointerDrag } from '../utils/free-track-drag.ts';
import { getMiddleClickQueueProps } from '../utils/middle-click-queue.ts';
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
    const useNineGrid = workingPool.length > 4;
    const tileCount = useNineGrid ? 9 : 4;
    const collageTiles =
      workingPool.length > 0
        ? Array.from({ length: tileCount }, (_, idx) => workingPool[idx % workingPool.length]!)
        : [];

    const mixLogo = resolveMixLogoSpec(id, title, variant, labelRight);
    const pigment = mixLogo?.accentHex || accentColor || 'var(--pm-ambient-1)';
    const hiPigment = mixLogo?.highlightHex || pigment;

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
        {...(selectableCollection
          ? getMiddleClickQueueProps(
              () => void usePMusicStore.getState().enqueueCollectionItem(selectableCollection),
              { ignoreInteractiveChild: true }
            )
          : {})}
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
        <div className="relative aspect-square w-full overflow-hidden rounded-[14px] bg-[#0B0B0F] shadow-[0_12px_30px_rgba(0,0,0,0.48)]">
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
                className={`grid h-full w-full ${
                  useNineGrid
                    ? '-rotate-[5deg] scale-[1.18] grid-cols-3 grid-rows-3 gap-1'
                    : '-rotate-[4deg] scale-[1.14] grid-cols-2 grid-rows-2 gap-1'
                }`}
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
                    className="pointer-events-none h-full w-full rounded-[4px] object-cover"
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

            {/* Chromatic thematic wash & banner vignette behind centered mix logo */}
            <svg
              data-testid="liner-mix-paint-overlay"
              aria-hidden="true"
              viewBox="0 0 200 200"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen opacity-75"
            >
              <defs>
                <radialGradient id={`${paintFilterId}-blob1`} cx="22%" cy="24%" r="55%">
                  <stop offset="0%" stopColor={pigment} stopOpacity="0.68" />
                  <stop offset="100%" stopColor={pigment} stopOpacity="0" />
                </radialGradient>
                <radialGradient id={`${paintFilterId}-blob2`} cx="82%" cy="74%" r="56%">
                  <stop offset="0%" stopColor={hiPigment} stopOpacity="0.54" />
                  <stop offset="100%" stopColor={hiPigment} stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect x="0" y="0" width="200" height="200" fill={`url(#${paintFilterId}-blob1)`} />
              <rect x="0" y="0" width="200" height="200" fill={`url(#${paintFilterId}-blob2)`} />
            </svg>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: `
                  radial-gradient(80% 62% at 50% 54%, rgba(6,6,10,0.68) 0%, rgba(8,8,12,0.34) 68%, rgba(8,8,12,0.68) 100%),
                  linear-gradient(180deg, rgba(0,0,0,0.52) 0%, transparent 32%, rgba(0,0,0,0.44) 100%)
                `,
              }}
            />

            <span
              data-testid="liner-mix-pmusic-logo"
              className="pointer-events-none absolute top-2.5 left-2.5 z-10 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
            >
              <PMusicLogo variant="mark" size={20} color="#FFFFFF" />
            </span>

            {mixLogo ? (
              <div className="pointer-events-none absolute inset-x-2.5 top-7 bottom-2.5 z-10 flex items-center justify-center">
                <span className="sr-only">
                  {labelLeft} {labelRight}
                </span>
                <img
                  data-testid={`liner-mix-logo-img-${mixLogo.key}`}
                  src={mixLogo.src}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  decoding="async"
                  className={
                    mixLogo.isWide
                      ? 'max-h-[48%] w-[92%] -rotate-[2deg] object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.88)]'
                      : 'max-h-[60%] w-[72%] -rotate-[2deg] object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.88)]'
                  }
                />
              </div>
            ) : (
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
            )}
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
