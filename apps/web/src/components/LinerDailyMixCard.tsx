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
  kicker?: string;
  badgeText?: string;
  labelLeft: string;
  labelRight: string;
  onOpen: () => void;
  onPlay?: () => void;
  selectableKey?: string;
  selectableCollection?: SelectableCollectionItem;
}

/**
 * Editorial pMusic × Liner Daily Mix card with halftone dot-matrix cover art,
 * geometric motif overlay, pMusic brand lockup at top-left, and balloon-weight pMusic typography.
 */
export const LinerDailyMixCard: React.FC<LinerDailyMixCardProps> = React.memo(
  ({
    id,
    title,
    subtitle,
    coverUrl,
    accentColor = '#2563EB',
    variant = 'mix',
    kicker,
    badgeText,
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

    const resolvedKicker =
      kicker ?? (variant === 'descubre' ? 'DESCUBRE' : 'DAILY');

    return (
      <article
        data-testid="liner-daily-mix-card"
        data-mix-id={id}
        data-mix-variant={variant}
        data-collection-select-key={selectableKey ?? selectableCollection?.key}
        className="pm-card-lift group relative w-[156px] shrink-0 snap-start sm:w-[176px] md:w-[190px]"
      >
        <div
          className="relative aspect-square w-full overflow-hidden rounded-[14px] bg-[#07070B] shadow-[0_14px_34px_rgba(0,0,0,0.56)] ring-1 ring-inset ring-white/[0.12]"
          style={{
            backgroundImage: `radial-gradient(125% 110% at 86% 12%, color-mix(in srgb, ${accentColor} 46%, transparent) 0%, transparent 66%), radial-gradient(95% 90% at 15% 95%, color-mix(in srgb, ${accentColor} 32%, transparent) 0%, transparent 62%)`,
          }}
        >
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
                className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-38 blur-xl saturate-125"
              />
            ) : null}

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-55 mix-blend-screen"
              style={{
                background: `radial-gradient(circle at 78% 22%, ${accentColor}, transparent 66%)`,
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

            {/* Variant-specific geometric pMusic artwork motif */}
            <svg
              aria-hidden="true"
              viewBox="0 0 200 200"
              className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.26] mix-blend-screen"
            >
              {variant === 'descubre' && (
                <>
                  <circle cx="152" cy="48" r="36" fill="none" stroke={accentColor} strokeWidth="1.4" />
                  <circle cx="152" cy="48" r="58" fill="none" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="4 6" />
                  <path d="M12 134 Q100 94 188 128" fill="none" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="1.2" />
                </>
              )}
              {variant === 'mix' && (
                <>
                  <circle cx="144" cy="64" r="52" fill="none" stroke="#FFFFFF" strokeOpacity="0.32" strokeWidth="1.1" />
                  <circle cx="144" cy="64" r="34" fill="none" stroke={accentColor} strokeWidth="1.6" />
                  <circle cx="144" cy="64" r="14" fill={accentColor} fillOpacity="0.45" />
                </>
              )}
              {variant === 'discover' && (
                <>
                  <ellipse
                    cx="118"
                    cy="78"
                    rx="74"
                    ry="30"
                    transform="rotate(-24 118 78)"
                    fill="none"
                    stroke={accentColor}
                    strokeWidth="1.5"
                  />
                  <ellipse
                    cx="118"
                    cy="78"
                    rx="54"
                    ry="20"
                    transform="rotate(18 118 78)"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeOpacity="0.4"
                    strokeWidth="1"
                    strokeDasharray="3 5"
                  />
                  <circle cx="162" cy="44" r="3.5" fill="#FFFFFF" />
                </>
              )}
            </svg>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(6,6,10,0.48) 0%, rgba(6,6,10,0.06) 36%, rgba(6,6,10,0.22) 56%, rgba(6,6,10,0.88) 100%)',
              }}
            />

            {/* Top-left pMusic signature brand lockup */}
            <div
              data-testid="liner-mix-pmusic-logo"
              className="pointer-events-none absolute top-2.5 left-3 z-10 flex items-center gap-1.5 drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]"
            >
              <PMusicLogo variant="mark" size={17} color="#FFFFFF" />
              <span className="pm-liner-mix-brand text-[12px] tracking-[-0.02em] text-white/95">
                pMusic
              </span>
            </div>

            {badgeText ? (
              <span className="pointer-events-none absolute top-3 right-3 z-10 font-mono text-[10px] font-bold tracking-[0.12em] text-white/80 transition-opacity duration-200 group-hover:opacity-0">
                {badgeText}
              </span>
            ) : null}

            {/* Signature pMusic balloon display lockup along bottom */}
            <div className="pointer-events-none absolute inset-x-3 bottom-2.5 z-10 space-y-0.5">
              <div
                className="font-mono text-[9.5px] font-bold uppercase tracking-[0.2em]"
                style={{
                  color: `color-mix(in srgb, ${accentColor} 58%, #FFFFFF)`,
                  textShadow: '0 2px 8px rgba(0,0,0,0.8)',
                }}
              >
                {resolvedKicker}
              </div>
              <div className="pm-liner-mix-type flex items-end justify-between gap-2">
                <span className="pm-liner-mix-word text-[21px] sm:text-[23px] md:text-[25px]">
                  {labelLeft}
                </span>
                {labelRight ? (
                  <span className="pm-liner-mix-num text-[24px] sm:text-[26px] md:text-[28px]">
                    {labelRight}
                  </span>
                ) : null}
              </div>
            </div>

            {/* Subtle luminous bottom bar matching the mix palette */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[2.5px] opacity-85"
              style={{
                background: `linear-gradient(90deg, ${accentColor} 0%, color-mix(in srgb, ${accentColor} 40%, #FFFFFF) 55%, transparent 100%)`,
              }}
            />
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
