import React, { useEffect, useState } from 'react';
import { formatDurationSec } from '@pmusic/core';
import {
  getFreeTrackDragSnapshot,
  subscribeFreeTrackDrag,
  type FreeTrackDragSnapshot,
} from '../utils/free-track-drag.ts';
import { optimizeArtworkUrl } from '../utils/image-opt.ts';

function getCollectionKindLabel(kind: 'album' | 'playlist' | 'local_playlist' | 'mix'): string {
  if (kind === 'album') return 'Álbum';
  if (kind === 'mix') return 'Mix';
  return 'Playlist';
}

/**
 * Floating Liner-style free drag card rendered globally so songs start at full
 * row size inside playlists and smoothly compress into a compact pill when
 * dragged out to add to a playlist, Likes, or the queue — and whole Albums /
 * Daily Mixes / Playlists drag directly in compact pill form.
 */
export const FreeTrackDragOverlay: React.FC = () => {
  const [snapshot, setSnapshot] = useState<FreeTrackDragSnapshot | null>(() =>
    getFreeTrackDragSnapshot()
  );

  useEffect(() => subscribeFreeTrackDrag(setSnapshot), []);

  if (!snapshot) return null;
  if (snapshot.tracks.length === 0 && !snapshot.collection) return null;

  const col = snapshot.collection;
  const lead = snapshot.tracks[0];
  const extraCount = col ? 0 : Math.max(0, snapshot.tracks.length - 1);

  const isFullRow = snapshot.presentation === 'full-row' && !col && Boolean(lead);
  const maxWinW = typeof window !== 'undefined' ? window.innerWidth - 32 : 960;
  const fullW = Math.max(300, Math.min(snapshot.fullRowWidth, maxWinW));
  const fullH = Math.max(58, Math.min(snapshot.fullRowHeight, 76));

  const cardWidth = isFullRow ? fullW : 268;
  const cardHeight = isFullRow ? fullH : 54;
  const offsetX = isFullRow
    ? Math.max(20, Math.min(snapshot.anchorOffsetX, cardWidth - 20))
    : 28;
  const offsetY = isFullRow
    ? Math.max(16, Math.min(snapshot.anchorOffsetY, cardHeight - 16))
    : 27;

  const title = col?.title ?? lead?.title ?? '';
  const subtitle = col
    ? (col.subtitle?.trim() || getCollectionKindLabel(col.kind))
    : (lead?.artists.map((a) => a.name).join(', ') ?? '');
  const artRaw = col?.thumbnailUrl ?? lead?.thumbnailUrl ?? lead?.thumbnailHighUrl ?? '';
  const art = optimizeArtworkUrl(artRaw, 'thumb');

  return (
    <div
      data-testid="free-track-drag-ghost"
      data-presentation={isFullRow ? 'full-row' : 'compact'}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[9999]"
      style={{
        transform: `translate3d(${Math.round(snapshot.x)}px, ${Math.round(snapshot.y)}px, 0)`,
      }}
    >
      <div
        style={{
          transform: `translate3d(${-Math.round(offsetX)}px, ${-Math.round(offsetY)}px, 0)`,
          transition:
            'transform 210ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <div
          data-testid="free-track-drag-card"
          style={{
            width: `${cardWidth}px`,
            height: `${cardHeight}px`,
            transition:
              'width 210ms cubic-bezier(0.22, 1, 0.36, 1), height 210ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 200ms ease, background-color 180ms ease',
          }}
          className={`flex max-w-[88vw] items-center gap-2.5 overflow-hidden px-2.5 shadow-[0_22px_56px_rgba(0,0,0,0.82)] ${
            isFullRow
              ? 'rounded-[10px] bg-[#232323]/95'
              : 'rounded-[12px] bg-[#262626]'
          }`}
        >
          <div
            style={{
              transition:
                'width 200ms cubic-bezier(0.22, 1, 0.36, 1), height 200ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className={`relative shrink-0 overflow-hidden bg-[#181818] ${
              isFullRow ? 'h-11 w-11 rounded-[8px]' : 'h-10 w-10 rounded-[7px]'
            }`}
          >
            {art ? <img src={art} alt="" className="h-full w-full object-cover" /> : null}
            {extraCount > 0 && (
              <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-white px-1 text-[10px] font-black text-[#0A0A0A] shadow">
                +{extraCount}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <div
                className={`truncate font-semibold leading-tight text-white ${
                  isFullRow ? 'text-[14px]' : 'text-[13px]'
                }`}
              >
                {title}
              </div>
              {isFullRow && lead?.isExplicit && (
                <span className="inline-flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[3px] bg-white/15 text-[9px] font-extrabold leading-none text-[#C8C8C8]">
                  E
                </span>
              )}
            </div>
            <div
              className={`mt-0.5 flex min-w-0 items-center gap-1.5 truncate leading-tight text-[#A6A6A6] ${
                isFullRow ? 'text-[12px]' : 'text-[11px]'
              }`}
            >
              <span className="truncate">{subtitle}</span>
              {isFullRow && lead?.album?.name && (
                <span className="hidden truncate text-[#7A7A7A] lg:inline">
                  · {lead.album.name}
                </span>
              )}
            </div>
          </div>

          {col && (
            <span className="shrink-0 rounded-full bg-white/[0.12] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/85">
              {getCollectionKindLabel(col.kind)}
            </span>
          )}

          {isFullRow && lead && (
            <span className="tabular-nums shrink-0 pr-1 text-[12px] font-medium text-[#8C8C8C]">
              {formatDurationSec(lead.durationSec)}
            </span>
          )}
        </div>

        {snapshot.dropLabel && (
          <div className="mt-1.5 inline-flex items-center rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#0A0A0A] shadow-lg">
            {snapshot.dropLabel}
          </div>
        )}
      </div>
    </div>
  );
};
