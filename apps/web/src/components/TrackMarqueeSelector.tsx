import React, { useEffect, useRef, useState } from 'react';
import type { Track } from '@pmusic/core';
import { usePMusicStore } from '../store/usePMusicStore.ts';

export interface SelectableCollectionItem {
  key: string;
  kind: 'album' | 'playlist' | 'local_playlist' | 'mix';
  id: string;
  title: string;
  artist?: string;
  thumbnailUrl?: string;
  tracks?: Track[];
}

const visibleTrackRegistry = new Map<string, Track>();
const visibleCollectionRegistry = new Map<string, SelectableCollectionItem>();

export function registerVisibleTrack(track: Track): void {
  if (track?.id) {
    visibleTrackRegistry.set(track.id, track);
  }
}

export function registerVisibleCollection(item: SelectableCollectionItem): void {
  if (item?.key) {
    visibleCollectionRegistry.set(item.key, item);
  }
}

interface MarqueeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TrackMarqueeSelectorProps {
  containerRef: React.RefObject<HTMLElement | null>;
}

const INTERACTIVE_BLOCK_SELECTOR = [
  'button',
  'a',
  'input',
  'textarea',
  'select',
  '[role="menuitem"]',
  '[role="dialog"]',
  '[data-drag-handle="true"]',
  '[data-track-row-id]',
  '[data-collection-select-key]',
  '[data-no-marquee="true"]',
].join(', ');

/**
 * Windows Explorer-style marquee drag selection over desktop track rows and album/playlist cards.
 */
export const TrackMarqueeSelector: React.FC<TrackMarqueeSelectorProps> = ({ containerRef }) => {
  const [box, setBox] = useState<MarqueeRect | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let dragging = false;
    let active = false;
    let startX = 0;
    let startY = 0;
    let additive = false;
    let baseSelection: Track[] = [];
    let baseCollections: SelectableCollectionItem[] = [];
    let activePlaylistId: string | null = null;
    let lastRaf = 0;

    const getScrollContainer = () => containerRef.current;

    const computeAndApply = (clientX: number, clientY: number) => {
      const container = getScrollContainer();
      if (!container) return;

      const left = Math.min(startX, clientX);
      const top = Math.min(startY, clientY);
      const right = Math.max(startX, clientX);
      const bottom = Math.max(startY, clientY);

      setBox({
        left,
        top,
        width: Math.max(1, right - left),
        height: Math.max(1, bottom - top),
      });

      const rows = container.querySelectorAll<HTMLElement>('[data-track-row-id]');
      const matched: Track[] = additive ? [...baseSelection] : [];
      const seen = new Set(matched.map((t) => t.id));

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]!;
        const r = row.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        const intersects = r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom;
        if (!intersects) continue;
        const id = row.getAttribute('data-track-row-id');
        if (!id || seen.has(id)) continue;
        const tr = visibleTrackRegistry.get(id);
        if (tr) {
          seen.add(id);
          matched.push(tr);
        }
      }

      const cards = container.querySelectorAll<HTMLElement>('[data-collection-select-key]');
      const matchedCollections: SelectableCollectionItem[] = additive ? [...baseCollections] : [];
      const seenCols = new Set(matchedCollections.map((c) => c.key));

      for (let i = 0; i < cards.length; i++) {
        const card = cards[i]!;
        const r = card.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        const intersects = r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom;
        if (!intersects) continue;
        const key = card.getAttribute('data-collection-select-key');
        if (!key || seenCols.has(key)) continue;
        const col = visibleCollectionRegistry.get(key);
        if (col) {
          seenCols.add(key);
          matchedCollections.push(col);
        }
      }

      usePMusicStore
        .getState()
        .setTrackSelectionBatch(matched, activePlaylistId, matchedCollections);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || window.innerWidth < 768) return;
      const container = getScrollContainer();
      if (!container) return;
      const target = e.target as HTMLElement | null;
      if (!target || !container.contains(target)) return;
      if (target.closest(INTERACTIVE_BLOCK_SELECTOR)) return;

      // Require that there are selectable tracks or collections currently visible in this container
      if (!container.querySelector('[data-track-row-id], [data-collection-select-key]')) return;

      const st = usePMusicStore.getState();
      dragging = true;
      active = false;
      startX = e.clientX;
      startY = e.clientY;
      additive = e.ctrlKey || e.metaKey;
      baseSelection = additive ? st.selectedTrackItems.slice() : [];
      baseCollections = additive ? st.selectedCollections.slice() : [];
      activePlaylistId =
        st.activeDetailView?.kind === 'local_playlist' ? st.activeDetailView.playlistId : null;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!dragging) return;
      const dx = Math.abs(e.clientX - startX);
      const dy = Math.abs(e.clientY - startY);
      if (!active && dx < 6 && dy < 6) return;

      if (!active) {
        active = true;
        suppressClickRef.current = true;
        document.body.classList.add('pm-marquee-active');
        document.body.style.userSelect = 'none';
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
          // ignore
        }
      }

      e.preventDefault();
      const cx = e.clientX;
      const cy = e.clientY;
      if (lastRaf) cancelAnimationFrame(lastRaf);
      lastRaf = requestAnimationFrame(() => {
        lastRaf = 0;
        computeAndApply(cx, cy);
      });
    };

    const finishDrag = () => {
      if (!dragging) return;
      dragging = false;
      if (lastRaf) {
        cancelAnimationFrame(lastRaf);
        lastRaf = 0;
      }
      if (active) {
        active = false;
        setBox(null);
        document.body.classList.remove('pm-marquee-active');
        document.body.style.userSelect = '';
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 80);
      }
    };

    const onClickCapture = (e: MouseEvent) => {
      if (suppressClickRef.current) {
        e.preventDefault();
        e.stopPropagation();
        suppressClickRef.current = false;
        return;
      }
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const container = getScrollContainer();
      const target = e.target as HTMLElement | null;
      if (!container || !target || !container.contains(target)) return;
      const st = usePMusicStore.getState();
      if (st.selectedTrackIds.length === 0 && st.selectedCollections.length === 0) return;
      if (
        target.closest('[data-track-row-id]') ||
        target.closest('[data-collection-select-key]') ||
        target.closest('[data-floating-selection-bar="true"]') ||
        target.closest('[data-testid="multi-select-action-bar"]')
      ) {
        return;
      }
      if (!target.closest('button, a, input, textarea, select')) {
        st.clearTrackSelection();
      }
    };

    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', finishDrag);
    window.addEventListener('blur', finishDrag);
    window.addEventListener('click', onClickCapture, true);

    return () => {
      if (lastRaf) cancelAnimationFrame(lastRaf);
      document.body.classList.remove('pm-marquee-active');
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', finishDrag);
      window.removeEventListener('blur', finishDrag);
      window.removeEventListener('click', onClickCapture, true);
    };
  }, [containerRef]);

  if (!box) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="track-marquee-box"
      style={{
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      }}
      className="pointer-events-none fixed z-[75] rounded-[6px] border border-white/35 bg-white/[0.11] shadow-[0_0_0_1px_rgba(255,255,255,0.08)]"
    />
  );
};
