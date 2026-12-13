import React, { useEffect, useRef, useState } from 'react';

export type DownloadIconStatus = 'idle' | 'downloading' | 'downloaded' | 'error';

export interface AnimatedDownloadIconProps {
  status: DownloadIconStatus;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Chunky pMusic download icon that animates cleanly on click/progress and morphs
 * with a scale-pop + draw-on checkmark + emerald halo burst into a solid green
 * badge circle when offline download completes.
 */
export const AnimatedDownloadIcon: React.FC<AnimatedDownloadIconProps> = ({
  status,
  size = 'sm',
  className = '',
}) => {
  const prevStatusRef = useRef<DownloadIconStatus>(status);
  const [justCompleted, setJustCompleted] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (prevStatusRef.current !== 'downloaded' && status === 'downloaded') {
      setJustCompleted(true);
      timer = setTimeout(() => setJustCompleted(false), 760);
    } else if (status !== 'downloaded') {
      setJustCompleted(false);
    }
    prevStatusRef.current = status;
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [status]);

  const iconBoxCls =
    size === 'lg'
      ? 'h-6 w-6 sm:h-7 sm:w-7'
      : size === 'md'
        ? 'h-[19px] w-[19px]'
        : 'h-[16px] w-[16px]';

  const circleBoxCls =
    size === 'lg'
      ? 'h-7 w-7 sm:h-[30px] sm:w-[30px]'
      : size === 'md'
        ? 'h-[21px] w-[21px]'
        : 'h-[18px] w-[18px]';

  const checkGlyphCls =
    size === 'lg'
      ? 'h-4 w-4 sm:h-[18px] sm:w-[18px]'
      : size === 'md'
        ? 'h-[12px] w-[12px]'
        : 'h-[11px] w-[11px]';

  if (status === 'downloaded') {
    return (
      <span
        data-download-state="downloaded"
        data-download-animating={justCompleted ? 'true' : 'false'}
        aria-hidden="true"
        className={`relative inline-flex items-center justify-center rounded-full bg-emerald-500 text-white shadow-[0_2px_10px_rgba(16,185,129,0.45)] ${circleBoxCls} ${
          justCompleted ? 'pm-dl-complete-pop' : ''
        } ${className}`}
      >
        {justCompleted && (
          <span
            aria-hidden="true"
            className="pm-dl-halo-burst pointer-events-none absolute inset-0 rounded-full bg-emerald-400/55"
          />
        )}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`relative z-10 ${checkGlyphCls}`}
        >
          <path
            pathLength={1}
            d="M5.5 12.6 10 17.1 18.8 7.5"
            className={justCompleted ? 'pm-dl-check-draw' : ''}
          />
        </svg>
      </span>
    );
  }

  if (status === 'downloading') {
    return (
      <span
        data-download-state="downloading"
        data-download-animating="false"
        aria-hidden="true"
        className={`relative inline-flex items-center justify-center ${iconBoxCls} ${className}`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className="h-full w-full overflow-visible"
        >
          <circle
            cx="12"
            cy="12"
            r="9.5"
            stroke="currentColor"
            strokeOpacity="0.22"
            strokeWidth="2.35"
          />
          <circle
            cx="12"
            cy="12"
            r="9.5"
            stroke="#34D399"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray="24 38"
            className="origin-center animate-spin"
          />
          <g className="pm-dl-arrow-bob text-emerald-400">
            <path
              d="M12 7.5v7.5m0 0-3-3m3 3 3-3"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      </span>
    );
  }

  return (
    <span
      data-download-state={status === 'error' ? 'idle' : status}
      data-download-animating="false"
      aria-hidden="true"
      className={`inline-flex items-center justify-center ${
        status === 'error' ? 'text-rose-400' : ''
      } ${iconBoxCls} ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-full w-full pm-dl-idle-icon"
      >
        <path d="M12 4.2v10.3" />
        <path d="m7.4 10.6 4.6 4.6 4.6-4.6" />
        <path d="M4.5 16.5v1.6A2.4 2.4 0 0 0 6.9 20.5h10.2a2.4 2.4 0 0 0 2.4-2.4v-1.6" />
      </svg>
    </span>
  );
};
