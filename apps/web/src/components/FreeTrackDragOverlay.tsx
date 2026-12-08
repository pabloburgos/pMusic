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
 * dragged out to add to a playlist, Likes, or the queue — while multi-track
 * selections appear as a clean 3D stacked card deck with an unclipped count pill.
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
  const isMulti = !col && snapshot.tracks.length > 1;
  const extraCount = col ? 0 : Math.max(0, snapshot.tracks.length - 1);

  const isFullRow = snapshot.presentation === 'full-row' && !col && Boolean(lead);
  const maxWinW = typeof window !== 'undefined' ? window.innerWidth - 32 : 960;
  const fullW = Math.max(300, Math.min(snapshot.fullRowWidth, maxWinW));
  const fullH = Math.max(58, Math.min(snapshot.fullRowHeight, 76));

  const cardWidth = isFullRow ? fullW : isMulti ? 286 : 268;
  const cardHeight = isFullRow ? fullH : 56;
  const offsetX = isFullRow
    ? Math.max(20, Math.min(snapshot.anchorOffsetX, cardWidth - 20))
    : 28;
  const offsetY = isFullRow
    ? Math.max(16, Math.min(snapshot.anchorOffsetY, cardHeight - 16))
    : 28;

  const title = col?.title ?? lead?.title ?? '';
  const leadArtist = lead?.artists.map((a) => a.name).join(', ') ?? '';
  const subtitle = col
    ? col.subtitle?.trim() || getCollectionKindLabel(col.kind)
    : isMulti
      ? `${leadArtist} · y ${extraCount} ${extraCount === 1 ? 'otra más' : 'otras más'}`
      : leadArtist;
  const artRaw = col?.thumbnailUrl ?? lead?.thumbnailUrl ?? lead?.thumbnailHighUrl ?? '';
  const art = optimizeArtworkUrl(artRaw, 'thumb');

  const multiMiniCovers = isMulti
    ? snapshot.tracks
        .slice(0, 3)
        .map((t) => optimizeArtworkUrl(t.thumbnailUrl ?? t.thumbnailHighUrl ?? '', 'thumb'))
    : [];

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
          transition: 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="relative"
      >
        {/* Tactile 3D fanned deck cards behind lead card when dragging multiple songs */}
        {isMulti && (
          <>
            <div
              data-testid="free-track-drag-deck-layer-2"
              style={{
                width: `${cardWidth}px`,
                height: `${cardHeight}px`,
                transform: 'translate3d(4px, 10px, 0) scale(0.93) rotate(1.3deg)',
                transition: 'width 210ms cubic-bezier(0.22, 1, 0.36, 1), height 210ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className="pointer-events-none absolute inset-0 max-w-[88vw] rounded-[12px] bg-[#141414]/95 shadow-[0_14px_32px_rgba(0,0,0,0.75)]"
            />
            <div
              data-testid="free-track-drag-deck-layer-1"
              style={{
                width: `${cardWidth}px`,
                height: `${cardHeight}px`,
                transform: 'translate3d(-3px, 5px, 0) scale(0.965) rotate(-1.1deg)',
                transition: 'width 210ms cubic-bezier(0.22, 1, 0.36, 1), height 210ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className="pointer-events-none absolute inset-0 max-w-[88vw] rounded-[12px] bg-[#1C1C1C]/95 shadow-[0_16px_38px_rgba(0,0,0,0.78)]"
            />
          </>
        )}

        <div
          data-testid="free-track-drag-card"
          style={{
            width: `${cardWidth}px`,
            height: `${cardHeight}px`,
            transition:
              'width 210ms cubic-bezier(0.22, 1, 0.36, 1), height 210ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 200ms ease, background-color 180ms ease',
          }}
          className={`relative z-10 flex max-w-[88vw] items-center gap-2.5 overflow-hidden px-2.5 shadow-[0_22px_56px_rgba(0,0,0,0.85)] ${
            isFullRow
              ? 'rounded-[10px] bg-[#242424]/95'
              : 'rounded-[12px] bg-[#262626]'
          }`}
        >
          {isMulti ? (
            <div
              data-testid="free-track-drag-cover-fan"
              className={`relative flex shrink-0 items-center ${
                isFullRow ? 'h-11 w-[58px]' : 'h-10 w-[54px]'
              }`}
            >
              {multiMiniCovers
                .slice()
                .reverse()
                .map((src, revIdx, arr) => {
                  const stackIdx = arr.length - 1 - revIdx;
                  const shiftX = stackIdx * 8;
                  const rotDeg = stackIdx === 0 ? 0 : stackIdx === 1 ? -4 : 4;
                  const opacity = stackIdx === 0 ? 1 : stackIdx === 1 ? 0.85 : 0.68;
                  return (
                    <div
                      key={`fan-${stackIdx}`}
                      style={{
                        transform: `translateX(${shiftX}px) rotate(${rotDeg}deg) scale(${
                          1 - stackIdx * 0.06
                        })`,
                        zIndex: 10 - stackIdx,
                        opacity,
                      }}
                      className={`absolute left-0 top-0 overflow-hidden bg-[#161616] shadow-[0_4px_12px_rgba(0,0,0,0.75)] ${
                        isFullRow ? 'h-11 w-11 rounded-[8px]' : 'h-10 w-10 rounded-[7px]'
                      }`}
                    >
                      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : null}
                    </div>
                  );
                })}
            </div>
          ) : (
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
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <div
                className={`truncate font-semibold leading-tight text-white ${
                  isFullRow ? 'text-[14px]' : 'text-[13px]'
                }`}
              >
                {title}
              </div>
              {isFullRow && !isMulti && lead?.isExplicit && (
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
              {isFullRow && !isMulti && lead?.album?.name && (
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

          {isMulti && (
            <span
              data-testid="free-track-drag-count-pill"
              className="tabular-nums shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-black leading-none text-[#0A0A0A] shadow-[0_4px_14px_rgba(0,0,0,0.45)]"
            >
              {snapshot.tracks.length} temas
            </span>
          )}

          {isFullRow && !isMulti && lead && (
            <span className="tabular-nums shrink-0 pr-1 text-[12px] font-medium text-[#8C8C8C]">
              {formatDurationSec(lead.durationSec)}
            </span>
          )}
        </div>

        {snapshot.dropLabel && (
          <div className="relative z-20 mt-2 inline-flex items-center rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#0A0A0A] shadow-lg">
            {snapshot.dropLabel}
          </div>
        )}
      </div>
    </div>
  );
};
