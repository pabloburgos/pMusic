import React from 'react';
import { Play } from 'lucide-react';
import { PMusicLogo } from './PMusicLogo.tsx';
import { optimizeArtworkUrl } from '../utils/image-opt.ts';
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
 * Clean Liner-style halftone dot-matrix Daily Mix cover with standalone pMusic logo mark
 * at top-left and pMusic rounded display lettering along the bottom edge.
 */
export const LinerDailyMixCard: React.FC<LinerDailyMixCardProps> = React.memo(
  ({
    id,
    title,
    subtitle,
    coverUrl,
    accentColor,
    variant = 'mix',
    labelLeft,
    labelRight,
    onOpen,
    onPlay,
    selectableKey,
    selectableCollection,
  }) => {
    if (selectableCollection) {
      registerVisibleCollection(selectableCollection);
    }

    return (
      <article
        data-testid="liner-daily-mix-card"
        data-mix-id={id}
        data-mix-variant={variant}
        data-collection-select-key={selectableKey ?? selectableCollection?.key}
        className="pm-card-lift group relative w-[156px] shrink-0 snap-start sm:w-[176px] md:w-[190px]"
      >
        <div className="relative aspect-square w-full overflow-hidden rounded-[12px] bg-[#08080C] shadow-[0_12px_30px_rgba(0,0,0,0.48)] ring-1 ring-white/[0.08]">
          <button
            type="button"
            aria-label={`Abrir ${title}`}
            onClick={onOpen}
            className="relative block h-full w-full overflow-hidden text-left"
          >
            {coverUrl ? (
              <img
                src={optimizeArtworkUrl(coverUrl, 'thumb')}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-xl"
              />
            ) : null}

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-30"
              style={{
                background: `radial-gradient(circle at 75% 25%, ${
                  accentColor || 'var(--pm-ambient-1)'
                }, transparent 68%)`,
              }}
            />

            {coverUrl ? (
              <img
                data-testid="liner-mix-halftone-art"
                src={optimizeArtworkUrl(coverUrl, 'card')}
                alt={title}
                loading="lazy"
                decoding="async"
                className="pm-liner-halftone-img pointer-events-none absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06]"
              />
            ) : (
              <div
                data-testid="liner-mix-halftone-art"
                aria-hidden="true"
                className="pm-liner-halftone-fallback pointer-events-none absolute inset-0"
              />
            )}

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(0,0,0,0.34) 0%, transparent 32%, transparent 56%, rgba(0,0,0,0.74) 100%)',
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

          {onPlay && (
            <button
              type="button"
              aria-label={`Reproducir ${title}`}
              onClick={onPlay}
              className="pm-cover-play pm-btn-primary absolute top-2.5 right-2.5 z-20 hidden h-9 w-9 items-center justify-center rounded-full shadow-xl hover:scale-105 sm:flex"
            >
              <Play className="h-4 w-4 translate-x-[1px] fill-current" />
            </button>
          )}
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
