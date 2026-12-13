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

const CHUNK_STEP = 8;

const SLOT_PERF_STYLE: React.CSSProperties = {
  contain: 'layout style',
};

let lastListScrollMs = 0;

export function markListScrolling(): void {
  lastListScrollMs =
    typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function isListRecentlyScrolling(windowMs = 180): boolean {
  if (lastListScrollMs <= 0) return false;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return now - lastListScrollMs < windowMs;
}

const VirtualRowSlot = React.memo(
  ({ node }: { node: React.ReactNode }) => (
    <div style={SLOT_PERF_STYLE}>{node}</div>
  ),
  (prev, next) => prev.node === next.node
);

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
  overscan = 10,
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
  // Cached container offset relative to scrollParent top=0 so onScroll NEVER triggers layout reflows
  const cachedContainerDocTopRef = useRef<number | null>(null);
  const cachedViewportHRef = useRef<number>(0);

  const count = items.length;
  const maxIdx = Math.max(0, count - 1);
  const initialEnd = count === 0 ? -1 : Math.min(maxIdx, Math.max(1, initialChunk) - 1);

  const [windowState, setWindowState] = useState<{ start: number; end: number }>({
    start: 0,
    end: initialEnd,
  });

  useEffect(() => {
    cachedContainerDocTopRef.current = null;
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

    const syncStaticGeometry = () => {
      const el = containerRef.current;
      if (!el) return;
      const curScroll = scrollParent ? scrollParent.scrollTop : window.scrollY;
      const elRect = el.getBoundingClientRect();
      const parentTop = scrollParent ? scrollParent.getBoundingClientRect().top : 0;
      cachedContainerDocTopRef.current = elRect.top - parentTop + curScroll;
      cachedViewportHRef.current = scrollParent
        ? scrollParent.clientHeight
        : window.innerHeight || 0;
    };

    const measure = () => {
      const el = containerRef.current;
      if (!el) return;

      if (cachedContainerDocTopRef.current === null || cachedViewportHRef.current <= 0) {
        syncStaticGeometry();
      }

      const viewportHeight = cachedViewportHRef.current;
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

      // Pure arithmetic O(1) — zero DOM getBoundingClientRect() during scroll!
      const containerTopInScroll = cachedContainerDocTopRef.current ?? 0;
      const visibleStartPx = Math.max(0, curScrollTop - containerTopInScroll);
      const visibleEndPx = Math.max(visibleStartPx + viewportHeight, visibleStartPx);

      const overscanTop = delta < 0 ? overscan + 6 : overscan;
      const overscanBottom = delta > 0 ? overscan + 6 : overscan;

      const rawFirstVisible = Math.floor(visibleStartPx / rowHeight);
      const rawLastVisible = Math.ceil(visibleEndPx / rowHeight);

      // Quantize window edges to CHUNK_STEP blocks so scrolling only reconciles React every ~6 rows (~400px)
      const qStart = Math.floor(Math.max(0, rawFirstVisible - overscanTop) / CHUNK_STEP) * CHUNK_STEP;
      const qEnd = Math.ceil((rawLastVisible + overscanBottom) / CHUNK_STEP) * CHUNK_STEP - 1;

      const start = Math.max(0, Math.min(items.length - 1, qStart));
      const end = Math.max(start, Math.min(items.length - 1, qEnd));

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
      markListScrolling();
      if (rafIdRef.current === null) {
        measure();
        scheduleFrame();
      } else {
        needsTrailingMeasureRef.current = true;
      }
    };

    const onResize = () => {
      syncStaticGeometry();
      onScroll();
    };

    syncStaticGeometry();
    measure();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => {
        syncStaticGeometry();
      });
      if (scrollParent) ro.observe(scrollParent);
      if (container.parentElement) ro.observe(container.parentElement);
    }

    const scrollTarget: HTMLElement | Window = scrollParent ?? window;
    scrollTarget.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      scrollTarget.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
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
      <VirtualRowSlot key={getKey(item, i)} node={renderRow(item, i)} />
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
