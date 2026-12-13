import React, { useEffect, useRef, useState } from 'react';

export type DownloadIconStatus = 'idle' | 'downloading' | 'downloaded' | 'error';

export interface AnimatedDownloadIconProps {
  status: DownloadIconStatus;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Chunky pMusic download icon that animates on click/progress and transitions cleanly
 * (scale pop + draw-on stroke + brief emerald ring pulse) into the classic bare emerald checkmark.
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

  if (status === 'downloaded') {
    return (
      <span
        data-download-state="downloaded"
        data-download-animating={justCompleted ? 'true' : 'false'}
        aria-hidden="true"
        className={`relative inline-flex items-center justify-center overflow-visible ${
          size === 'lg'
            ? 'text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.45)]'
            : 'text-emerald-500'
        } ${iconBoxCls} ${justCompleted ? 'pm-dl-complete-pop' : ''} ${className}`}
      >
        {justCompleted && (
          <span
            aria-hidden="true"
            className="pm-dl-halo-burst pointer-events-none absolute -inset-1 rounded-full border-2 border-emerald-400/75"
          />
        )}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={size === 'lg' ? '2.65' : '2.75'}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="relative z-10 h-full w-full"
        >
          <path
            pathLength={1}
            d="M4.8 12.6 9.8 17.6 19.4 7.2"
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
        <svg viewBox="0 0 24 24" fill="none" className="h-full w-full overflow-visible">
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
        className="pm-dl-idle-icon h-full w-full"
      >
        <path d="M12 4.2v10.3" />
        <path d="m7.4 10.6 4.6 4.6 4.6-4.6" />
        <path d="M4.5 16.5v1.6A2.4 2.4 0 0 0 6.9 20.5h10.2a2.4 2.4 0 0 0 2.4-2.4v-1.6" />
      </svg>
    </span>
  );
};
