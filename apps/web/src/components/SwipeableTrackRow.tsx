import React, { useEffect, useRef, useState } from 'react';
import { ListMusic, ListPlus } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics.ts';

interface SwipeableTrackRowProps {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  disabled?: boolean;
  wrapperStyle?: React.CSSProperties;
  children: React.ReactNode;
}

const SWIPE_TRIGGER_PX = 52;
const MAX_TRAVEL_PX = 92;
const SNAP_BACK_TRANSITION = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';

export const SwipeableTrackRow: React.FC<SwipeableTrackRowProps> = ({
  onSwipeLeft,
  onSwipeRight,
  disabled = false,
  wrapperStyle,
  children,
}) => {
  // Only discrete state transitions (rail side / armed threshold) trigger React renders;
  // continuous 60-120Hz swipe translation mutates DOM refs directly.
  const [revealSide, setRevealSide] = useState<'none' | 'left' | 'right'>('none');
  const [armedSide, setArmedSide] = useState<'left' | 'right' | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const queueIconRef = useRef<HTMLDivElement | null>(null);
  const playlistIconRef = useRef<HTMLDivElement | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const lockedAxisRef = useRef<'x' | 'y' | null>(null);
  const revealSideRef = useRef<'none' | 'left' | 'right'>('none');
  const armedSideRef = useRef<'left' | 'right' | null>(null);
  const offsetRef = useRef(0);
  const suppressNextClickRef = useRef(false);
  const onSwipeLeftRef = useRef(onSwipeLeft);
  const onSwipeRightRef = useRef(onSwipeRight);
  const disabledRef = useRef(disabled);
  onSwipeLeftRef.current = onSwipeLeft;
  onSwipeRightRef.current = onSwipeRight;
  disabledRef.current = disabled;

  const applyRowTransform = (dx: number, dragging: boolean) => {
    const row = rowRef.current;
    if (!row) return;
    row.style.transition = dragging ? 'none' : SNAP_BACK_TRANSITION;
    row.style.transform = dx !== 0 ? `translate3d(${dx.toFixed(1)}px, 0, 0)` : '';
  };

  const applyRailVisuals = (dx: number, nextArmed: 'left' | 'right' | null) => {
    const progress = Math.min(1, Math.abs(dx) / SWIPE_TRIGGER_PX);
    const opacity = String(0.35 + progress * 0.65);
    if (dx > 4 && queueIconRef.current) {
      queueIconRef.current.style.opacity = opacity;
      queueIconRef.current.style.transform = `scale(${(nextArmed === 'right' ? 1.12 : 0.72 + progress * 0.28).toFixed(3)})`;
    } else if (dx < -4 && playlistIconRef.current) {
      playlistIconRef.current.style.opacity = opacity;
      playlistIconRef.current.style.transform = `scale(${(nextArmed === 'left' ? 1.12 : 0.72 + progress * 0.28).toFixed(3)})`;
    }
  };

  const resetGesture = () => {
    lockedAxisRef.current = null;
    offsetRef.current = 0;
    applyRowTransform(0, false);
    if (armedSideRef.current !== null) {
      armedSideRef.current = null;
      setArmedSide(null);
    }
    if (revealSideRef.current !== 'none') {
      revealSideRef.current = 'none';
      setRevealSide('none');
    }
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onNativeTouchMove = (e: TouchEvent) => {
      if (disabledRef.current || e.touches.length !== 1) return;
      const t = e.touches[0]!;
      const dx = t.clientX - startXRef.current;
      const dy = t.clientY - startYRef.current;

      if (!lockedAxisRef.current) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) >= 10 && Math.abs(dx) >= Math.abs(dy) * 1.05) {
          lockedAxisRef.current = 'x';
        } else if (Math.abs(dy) >= 12 && Math.abs(dy) > Math.abs(dx) * 1.25) {
          lockedAxisRef.current = 'y';
          return;
        } else {
          return;
        }
      }

      if (lockedAxisRef.current !== 'x') return;
      if (e.cancelable) {
        e.preventDefault();
      }

      const swipeLeftFn = onSwipeLeftRef.current;
      const swipeRightFn = onSwipeRightRef.current;
      const allowedDx =
        dx > 0 && !swipeRightFn
          ? 0
          : dx < 0 && !swipeLeftFn
            ? 0
            : Math.sign(dx) * Math.min(MAX_TRAVEL_PX, Math.abs(dx) * 0.92);

      const nextReveal: 'none' | 'left' | 'right' =
        allowedDx > 4 ? 'left' : allowedDx < -4 ? 'right' : 'none';
      const nextSide: 'left' | 'right' | null =
        allowedDx <= -SWIPE_TRIGGER_PX
          ? 'left'
          : allowedDx >= SWIPE_TRIGGER_PX
            ? 'right'
            : null;

      if (nextSide && nextSide !== armedSideRef.current) {
        triggerHaptic('light');
      }
      offsetRef.current = allowedDx;
      applyRowTransform(allowedDx, true);
      applyRailVisuals(allowedDx, nextSide);

      if (nextReveal !== revealSideRef.current) {
        revealSideRef.current = nextReveal;
        setRevealSide(nextReveal);
      }
      if (nextSide !== armedSideRef.current) {
        armedSideRef.current = nextSide;
        setArmedSide(nextSide);
      }
    };
    el.addEventListener('touchmove', onNativeTouchMove, { passive: false });
    return () => {
      el.removeEventListener('touchmove', onNativeTouchMove);
    };
  }, []);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (disabled || e.touches.length !== 1) return;
    const t = e.touches[0]!;
    startXRef.current = t.clientX;
    startYRef.current = t.clientY;
    lockedAxisRef.current = null;
    armedSideRef.current = null;
    offsetRef.current = 0;
  };

  const handleTouchEnd = () => {
    if (lockedAxisRef.current === 'x') {
      const finalOffset = offsetRef.current;
      suppressNextClickRef.current = Math.abs(finalOffset) > 14;
      if (suppressNextClickRef.current) {
        setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 250);
      }
      if (finalOffset <= -SWIPE_TRIGGER_PX && onSwipeLeft) {
        triggerHaptic('confirm');
        onSwipeLeft();
      } else if (finalOffset >= SWIPE_TRIGGER_PX && onSwipeRight) {
        triggerHaptic('confirm');
        onSwipeRight();
      }
    }
    resetGesture();
  };

  const revealLeftRail = revealSide === 'left'; // swiped right -> add to queue
  const revealRightRail = revealSide === 'right'; // swiped left -> add to playlist
  const rightArmed = armedSide === 'right';
  const leftArmed = armedSide === 'left';
  const activeReveal = revealSide !== 'none';
  const initialProgress = Math.min(1, Math.abs(offsetRef.current) / SWIPE_TRIGGER_PX);

  return (
    <div
      ref={containerRef}
      data-testid="swipeable-track-row"
      style={{ touchAction: 'pan-y', ...wrapperStyle }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={resetGesture}
      onClickCapture={(e) => {
        if (suppressNextClickRef.current) {
          e.preventDefault();
          e.stopPropagation();
          suppressNextClickRef.current = false;
        }
      }}
      className={`relative rounded-[10px] ${activeReveal ? 'overflow-hidden' : 'overflow-visible'}`}
    >
      {/* Minimalist Icon-Only Action Rails */}
      {activeReveal && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 flex items-center justify-between rounded-[10px] px-4 transition-colors duration-150 ${
            revealLeftRail
              ? rightArmed
                ? 'bg-emerald-500/32 text-emerald-100'
                : 'bg-emerald-500/18 text-emerald-200/85'
              : leftArmed
                ? 'bg-violet-500/32 text-violet-100'
                : 'bg-violet-500/18 text-violet-200/85'
          }`}
        >
          {/* Left rail (revealed when swiping right): Add to Queue */}
          <div
            ref={queueIconRef}
            data-testid="swipe-icon-queue"
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-all duration-150 ${
              revealLeftRail ? '' : 'opacity-0'
            } ${
              rightArmed
                ? 'bg-emerald-500 text-[#050507] shadow-[0_0_16px_rgba(16,185,129,0.5)]'
                : 'bg-white/10 text-white'
            }`}
            style={
              revealLeftRail
                ? {
                    opacity: 0.35 + initialProgress * 0.65,
                    transform: `scale(${(rightArmed ? 1.12 : 0.72 + initialProgress * 0.28).toFixed(3)})`,
                  }
                : undefined
            }
          >
            <ListPlus className="h-[18px] w-[18px]" />
          </div>

          {/* Right rail (revealed when swiping left): Add to Playlist */}
          <div
            ref={playlistIconRef}
            data-testid="swipe-icon-playlist"
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-all duration-150 ${
              revealRightRail ? '' : 'opacity-0'
            } ${
              leftArmed
                ? 'bg-violet-500 text-white shadow-[0_0_16px_rgba(139,92,246,0.5)]'
                : 'bg-white/10 text-white'
            }`}
            style={
              revealRightRail
                ? {
                    opacity: 0.35 + initialProgress * 0.65,
                    transform: `scale(${(leftArmed ? 1.12 : 0.72 + initialProgress * 0.28).toFixed(3)})`,
                  }
                : undefined
            }
          >
            <ListMusic className="h-[18px] w-[18px]" />
          </div>
        </div>
      )}

      {/* Foreground Sliding Row */}
      <div
        ref={rowRef}
        className="relative z-10"
        style={{
          transition: SNAP_BACK_TRANSITION,
        }}
      >
        {children}
      </div>
    </div>
  );
};
