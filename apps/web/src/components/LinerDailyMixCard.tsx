import React, { useRef } from 'react';
import { Play } from 'lucide-react';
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
 * Clean 4-cover aesthetic Daily Mix collage with standalone pMusic logo mark
 * at top-left and pMusic rounded display lettering along the bottom edge.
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
    onPlay,
    selectableKey,
    selectableCollection,
  }) => {
    const suppressClickRef = useRef(false);
    if (selectableCollection) {
      registerVisibleCollection(selectableCollection);
    }

    const basePool = Array.from(
      new Set([coverUrl, ...(coverUrls ?? [])].map((u) => (u ?? '').trim()).filter(Boolean))
    );
    const collageTiles =
      basePool.length > 0
        ? Array.from({ length: 4 }, (_, idx) => basePool[idx % basePool.length]!)
        : [];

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
            thumbnailUrl: coverUrl,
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
                className="grid h-full w-full grid-cols-2 grid-rows-2"
              >
                <span data-testid="liner-mix-halftone-art" className="sr-only" />
                {collageTiles.map((tileUrl, tileIdx) => (
                  <img
                    key={`${id}-tile-${tileIdx}`}
                    src={optimizeArtworkUrl(tileUrl, 'thumb')}
                    alt={tileIdx === 0 ? title : ''}
                    aria-hidden={tileIdx > 0}
                    loading="lazy"
                    decoding="async"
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

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-22 mix-blend-screen"
              style={{
                background: `radial-gradient(circle at 75% 25%, ${
                  accentColor || 'var(--pm-ambient-1)'
                }, transparent 70%)`,
              }}
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(0,0,0,0.34) 0%, transparent 32%, transparent 52%, rgba(0,0,0,0.82) 100%)',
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
