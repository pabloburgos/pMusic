import React, { useEffect, useState } from 'react';
import {
  getFreeTrackDragSnapshot,
  subscribeFreeTrackDrag,
  type FreeTrackDragSnapshot,
} from '../utils/free-track-drag.ts';
import { optimizeArtworkUrl } from '../utils/image-opt.ts';

/**
 * Floating Liner-style free drag card rendered globally so songs can be dragged
 * seamlessly within playlists/queues OR across to any sidebar playlist / Likes.
 */
export const FreeTrackDragOverlay: React.FC = () => {
  const [snapshot, setSnapshot] = useState<FreeTrackDragSnapshot | null>(() =>
    getFreeTrackDragSnapshot()
  );

  useEffect(() => subscribeFreeTrackDrag(setSnapshot), []);

  if (!snapshot || snapshot.tracks.length === 0) return null;

  const lead = snapshot.tracks[0]!;
  const extraCount = snapshot.tracks.length - 1;
  const art = optimizeArtworkUrl(lead.thumbnailUrl ?? lead.thumbnailHighUrl, 'thumb');
  const artistLine = lead.artists.map((a) => a.name).join(', ');

  return (
    <div
      data-testid="free-track-drag-ghost"
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[9999]"
      style={{
        transform: `translate3d(${Math.round(snapshot.x - 24)}px, ${Math.round(snapshot.y - 28)}px, 0)`,
      }}
    >
      <div className="flex w-[280px] max-w-[78vw] items-center gap-2.5 rounded-[12px] bg-[#262626] px-2.5 py-2 shadow-[0_20px_54px_rgba(0,0,0,0.78)]">
        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-[7px] bg-[#181818]">
          {art ? (
            <img src={art} alt="" className="h-full w-full object-cover" />
          ) : null}
          {extraCount > 0 && (
            <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-white px-1 text-[10px] font-black text-[#0A0A0A] shadow">
              +{extraCount}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold leading-tight text-white">
            {lead.title}
          </div>
          <div className="truncate text-[11px] leading-tight text-[#A6A6A6]">
            {artistLine}
          </div>
        </div>
      </div>
      {snapshot.dropLabel && (
        <div className="mt-1.5 inline-flex items-center rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#0A0A0A] shadow-lg">
          {snapshot.dropLabel}
        </div>
      )}
    </div>
  );
};
