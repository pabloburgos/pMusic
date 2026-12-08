import React, { useEffect, useRef, useState } from 'react';

export interface VirtualizedTrackListProps<T> {
  items: readonly T[];
  listKey?: string;
  rowHeight?: number;
  overscan?: number;
  initialChunk?: number;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  getKey: (item: T, index: number) => string;
  renderRow: (item: T, index: number) => React.ReactNode;
  className?: string;
  testId?: string;
}

function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    if (
      style.overflowY === 'auto' ||
      style.overflowY === 'scroll' ||
      style.overflowY === 'overlay'
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

export function VirtualizedTrackList<T>({
  items,
  listKey,
  rowHeight = 66,
  overscan = 20,
  initialChunk = 30,
  scrollContainerRef,
  getKey,
  renderRow,
  className = '',
  testId,
}: VirtualizedTrackListProps<T>): React.ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const needsTrailingMeasureRef = useRef(false);
  const lastScrollTopRef = useRef<number>(0);

  const count = items.length;
  const maxIdx = Math.max(0, count - 1);
  const initialEnd = count === 0 ? -1 : Math.min(maxIdx, Math.max(1, initialChunk) - 1);

  const [windowState, setWindowState] = useState<{ start: number; end: number }>({
    start: 0,
    end: initialEnd,
  });

  useEffect(() => {
    setWindowState((prev) => {
      const nextMax = Math.max(0, items.length - 1);
      if (items.length === 0) {
        return { start: 0, end: -1 };
      }
      const nextEnd = Math.min(nextMax, Math.max(prev.end, Math.max(1, initialChunk) - 1));
      const nextStart = Math.min(prev.start, nextEnd);
      return { start: nextStart, end: nextEnd };
    });
  }, [items.length, initialChunk, listKey]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || items.length === 0) return;

    const scrollParent = scrollContainerRef?.current ?? findScrollParent(container);
    lastScrollTopRef.current = scrollParent ? scrollParent.scrollTop : window.scrollY;

    const measure = () => {
      const el = containerRef.current;
      if (!el) return;

      const viewportHeight = scrollParent
        ? scrollParent.clientHeight
        : window.innerHeight || 0;

      if (viewportHeight <= 0) {
        const fallbackEnd = Math.min(items.length - 1, Math.max(1, initialChunk) - 1);
        setWindowState((prev) =>
          prev.start === 0 && prev.end === fallbackEnd
            ? prev
            : { start: 0, end: fallbackEnd }
        );
        return;
      }

      const curScrollTop = scrollParent ? scrollParent.scrollTop : window.scrollY;
      const delta = curScrollTop - lastScrollTopRef.current;
      lastScrollTopRef.current = curScrollTop;

      // Measure container offset relative to the scroll viewport live on each tick so
      // collapsible banners or headers above never make the offset stale.
      const elRect = el.getBoundingClientRect();
      const parentTop = scrollParent ? scrollParent.getBoundingClientRect().top : 0;
      const offsetTop = parentTop - elRect.top;

      const visibleStartPx = Math.max(0, offsetTop);
      const visibleEndPx = Math.max(visibleStartPx + viewportHeight, visibleStartPx);

      // Bias overscan in the direction of scroll travel so rapid upward or downward
      // scrolling stays completely smooth with zero unloaded gaps.
      const overscanTop = delta < 0 ? overscan + 12 : overscan;
      const overscanBottom = delta > 0 ? overscan + 12 : overscan;

      const rawStart = Math.floor(visibleStartPx / rowHeight) - overscanTop;
      const rawEnd = Math.ceil(visibleEndPx / rowHeight) + overscanBottom;

      const start = Math.max(0, Math.min(items.length - 1, rawStart));
      const end = Math.max(start, Math.min(items.length - 1, rawEnd));

      setWindowState((prev) => {
        if (prev.start === start && prev.end === end) return prev;
        return { start, end };
      });
    };

    const scheduleFrame = () => {
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        if (needsTrailingMeasureRef.current) {
          needsTrailingMeasureRef.current = false;
          measure();
        }
      });
    };

    const onScroll = () => {
      if (rafIdRef.current === null) {
        // Leading-edge immediate update eliminates 1-frame empty gaps on fast jumps.
        measure();
        scheduleFrame();
      } else {
        needsTrailingMeasureRef.current = true;
      }
    };

    const onResize = () => {
      onScroll();
    };

    measure();
    const scrollTarget: HTMLElement | Window = scrollParent ?? window;
    scrollTarget.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      scrollTarget.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      needsTrailingMeasureRef.current = false;
    };
  }, [items.length, rowHeight, overscan, initialChunk, listKey, scrollContainerRef]);

  if (items.length === 0) {
    return <div ref={containerRef} data-testid={testId} className={className} />;
  }

  const clampedStart = Math.max(0, Math.min(items.length - 1, windowState.start));
  const clampedEnd = Math.max(clampedStart, Math.min(items.length - 1, windowState.end));
  const topSpacerPx = clampedStart * rowHeight;
  const bottomSpacerPx = Math.max(0, (items.length - 1 - clampedEnd) * rowHeight);

  const visibleNodes: React.ReactNode[] = [];
  for (let i = clampedStart; i <= clampedEnd; i++) {
    const item = items[i]!;
    visibleNodes.push(
      <div key={getKey(item, i)} style={{ contain: 'layout style' }}>
        {renderRow(item, i)}
      </div>
    );
  }

  return (
    <div ref={containerRef} data-testid={testId} className={className}>
      {topSpacerPx > 0 && (
        <div
          aria-hidden="true"
          data-testid="virtual-top-spacer"
          style={{ height: `${topSpacerPx}px` }}
        />
      )}
      {visibleNodes}
      {bottomSpacerPx > 0 && (
        <div
          aria-hidden="true"
          data-testid="virtual-bottom-spacer"
          style={{ height: `${bottomSpacerPx}px` }}
        />
      )}
    </div>
  );
}
