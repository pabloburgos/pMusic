import type React from 'react';

export interface MiddleClickQueueProps {
  'data-pm-middle-queue': '1';
  onMouseDown: (e: React.MouseEvent) => void;
  onAuxClick: (e: React.MouseEvent) => void;
}

/**
 * Returns desktop middle-click (scroll-wheel press, e.button === 1) handlers
 * that prevent Chromium/WebView2 4-way auto-scroll and invoke `onMiddleClick`
 * to enqueue the hovered item cleanly without triggering left-click navigation.
 */
export function getMiddleClickQueueProps(
  onMiddleClick: () => void,
  options?: { ignoreInteractiveChild?: boolean }
): MiddleClickQueueProps {
  const shouldIgnore = (target: EventTarget | null): boolean => {
    if (!options?.ignoreInteractiveChild) return false;
    const el = target instanceof Element ? target : null;
    return Boolean(el?.closest('.pm-row-actions, a, [role="link"]'));
  };

  return {
    'data-pm-middle-queue': '1',
    onMouseDown: (e: React.MouseEvent) => {
      if (e.button !== 1 || shouldIgnore(e.target)) return;
      e.preventDefault();
    },
    onAuxClick: (e: React.MouseEvent) => {
      if (e.button !== 1 || shouldIgnore(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      onMiddleClick();
    },
  };
}
