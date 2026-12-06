import React, { useEffect, useRef, useState } from 'react';

export interface VirtualizedTrackListProps<T> {
  items: readonly T[];
  listKey?: string;
  rowHeight?: number;
  overscan?: number;
  initialChunk?: number;
  getKey: (item: T, index: number) => string;
  renderRow: (item: T, index: number) => React.ReactNode;
  className?: string;
  testId?: string;
}

const TrackRowSkeleton: React.FC = React.memo(() => (
  <div
    data-testid="track-row-skeleton"
    aria-hidden="true"
    className="flex h-16 items-center justify-between gap-3 rounded-[10px] px-2.5"
  >
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <div className="hidden w-5 shrink-0 sm:inline-block" />
      <div className="pm-skeleton-shimmer h-10 w-10 shrink-0 rounded-[7px]" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="pm-skeleton-shimmer h-3.5 w-44 max-w-[65%] rounded" />
        <div className="pm-skeleton-shimmer h-2.5 w-28 max-w-[42%] rounded" />
      </div>
    </div>
    <div className="pm-skeleton-shimmer h-3 w-10 shrink-0 rounded" />
  </div>
));
TrackRowSkeleton.displayName = 'TrackRowSkeleton';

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
  overscan = 5,
  initialChunk = 12,
  getKey,
  renderRow,
  className = '',
  testId,
}: VirtualizedTrackListProps<T>): React.ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const lastScrollTopRef = useRef<number>(0);
  const elOffsetInScrollRef = useRef<number | null>(null);

  const [hydratedKey, setHydratedKey] = useState<string | undefined>(undefined);
  const isHydrating = listKey !== undefined && hydratedKey !== listKey;

  useEffect(() => {
    if (listKey === undefined || hydratedKey === listKey) return;
    const raf = window.requestAnimationFrame(() => {
      setHydratedKey(listKey);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [listKey, hydratedKey]);

  const count = items.length;
  const maxIdx = Math.max(0, count - 1);
  const initialEnd = count === 0 ? -1 : Math.min(maxIdx, Math.max(1, initialChunk) - 1);

  const [windowState, setWindowState] = useState<{
    start: number;
    end: number;
    fastScrolling: boolean;
    hydratedEnd: number;
  }>({
    start: 0,
    end: initialEnd,
    fastScrolling: false,
    hydratedEnd: initialEnd,
  });

  useEffect(() => {
    setWindowState((prev) => {
      const nextMax = Math.max(0, items.length - 1);
      if (items.length === 0) {
        return { start: 0, end: -1, fastScrolling: false, hydratedEnd: -1 };
      }
      const nextEnd = Math.min(nextMax, Math.max(prev.end, Math.max(1, initialChunk) - 1));
      const nextStart = Math.min(prev.start, nextEnd);
      return {
        start: nextStart,
        end: nextEnd,
        fastScrolling: false,
        hydratedEnd: Math.max(prev.hydratedEnd, Math.min(nextMax, Math.max(1, initialChunk) - 1)),
      };
    });
  }, [items.length, initialChunk]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || items.length === 0 || isHydrating) return;

    const scrollParent = findScrollParent(container);
    elOffsetInScrollRef.current = null;

    const measure = () => {
      rafIdRef.current = null;
      const el = containerRef.current;
      if (!el) return;

      const viewportHeight = scrollParent
        ? scrollParent.clientHeight
        : window.innerHeight || 0;

      if (viewportHeight <= 0) {
        const fallbackEnd = Math.min(items.length - 1, Math.max(1, initialChunk) - 1);
        setWindowState((prev) =>
          prev.start === 0 && prev.end === fallbackEnd && !prev.fastScrolling
            ? prev
            : {
                start: 0,
                end: fallbackEnd,
                fastScrolling: false,
                hydratedEnd: Math.max(prev.hydratedEnd, fallbackEnd),
              }
        );
        return;
      }

      const curScrollTop = scrollParent ? scrollParent.scrollTop : window.scrollY;
      const deltaPx = Math.abs(curScrollTop - lastScrollTopRef.current);
      lastScrollTopRef.current = curScrollTop;

      if (elOffsetInScrollRef.current === null) {
        const elRect = el.getBoundingClientRect();
        const parentTop = scrollParent ? scrollParent.getBoundingClientRect().top : 0;
        elOffsetInScrollRef.current = elRect.top - parentTop + curScrollTop;
      }

      const offsetTop = curScrollTop - elOffsetInScrollRef.current;
      const visibleStartPx = Math.max(0, offsetTop);
      const visibleEndPx = Math.max(visibleStartPx + viewportHeight, visibleStartPx);

      const rawStart = Math.floor(visibleStartPx / rowHeight) - overscan;
      const rawEnd = Math.ceil(visibleEndPx / rowHeight) + overscan;

      const start = Math.max(0, Math.min(items.length - 1, rawStart));
      const end = Math.max(start, Math.min(items.length - 1, rawEnd));
      const isFast = deltaPx > rowHeight * 8;

      setWindowState((prev) => {
        if (isFast) {
          if (settleTimerRef.current !== null) {
            window.clearTimeout(settleTimerRef.current);
          }
          settleTimerRef.current = window.setTimeout(() => {
            settleTimerRef.current = null;
            setWindowState((cur) => ({
              ...cur,
              fastScrolling: false,
              hydratedEnd: Math.max(cur.hydratedEnd, cur.end),
            }));
          }, 80);
        } else if (prev.fastScrolling && settleTimerRef.current === null) {
          settleTimerRef.current = window.setTimeout(() => {
            settleTimerRef.current = null;
            setWindowState((cur) => ({
              ...cur,
              fastScrolling: false,
              hydratedEnd: Math.max(cur.hydratedEnd, cur.end),
            }));
          }, 80);
        }

        const nextHydratedEnd = isFast
          ? prev.hydratedEnd
          : Math.max(prev.hydratedEnd, end);

        if (
          prev.start === start &&
          prev.end === end &&
          prev.fastScrolling === isFast &&
          prev.hydratedEnd === nextHydratedEnd
        ) {
          return prev;
        }
        return {
          start,
          end,
          fastScrolling: isFast,
          hydratedEnd: nextHydratedEnd,
        };
      });
    };

    const onScroll = () => {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(measure);
    };

    const onResize = () => {
      elOffsetInScrollRef.current = null;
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
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };
  }, [items.length, rowHeight, overscan, initialChunk, isHydrating]);

  if (items.length === 0) {
    return <div ref={containerRef} data-testid={testId} className={className} />;
  }

  if (isHydrating) {
    const skCount = Math.min(items.length, 10);
    return (
      <div ref={containerRef} data-testid={testId} className={className}>
        {Array.from({ length: skCount }).map((_, idx) => (
          <TrackRowSkeleton key={`hyd-${idx}`} />
        ))}
      </div>
    );
  }

  const clampedStart = Math.max(0, Math.min(items.length - 1, windowState.start));
  const clampedEnd = Math.max(clampedStart, Math.min(items.length - 1, windowState.end));
  const topSpacerPx = clampedStart * rowHeight;
  const bottomSpacerPx = Math.max(0, (items.length - 1 - clampedEnd) * rowHeight);

  const visibleNodes: React.ReactNode[] = [];
  for (let i = clampedStart; i <= clampedEnd; i++) {
    const item = items[i]!;
    const showSkeleton = windowState.fastScrolling && i > windowState.hydratedEnd;
    visibleNodes.push(
      <div key={getKey(item, i)}>
        {showSkeleton ? <TrackRowSkeleton /> : renderRow(item, i)}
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
