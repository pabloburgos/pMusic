import React, { useCallback, useState } from 'react';
import { getRecapInitials, useRecapCoverUrl } from './recap-motion.ts';

export interface RecapHoverCoverProps {
  trackId?: string;
  src?: string | null;
  title: string;
  subtitle?: string;
  sizeClass?: string;
  roundedClass?: string;
  shape?: 'square' | 'circle';
  reducedMotion?: boolean;
  priorityBadge?: string;
  className?: string;
  onClick?: () => void;
}

/**
 * Carátula interactiva 2D inspirada en microinteracciones Lando-Norris:
 * elevación limpia por GPU, halo de foco que sigue al cursor y cero 3D pesado.
 */
export const RecapHoverCover: React.FC<RecapHoverCoverProps> = ({
  trackId,
  src,
  title,
  subtitle,
  sizeClass = 'w-44 h-44',
  roundedClass = 'rounded-[20px]',
  shape = 'square',
  reducedMotion = false,
  priorityBadge,
  className = '',
  onClick,
}) => {
  const resolvedUrl = useRecapCoverUrl(trackId, src);
  const [imgFailed, setImgFailed] = useState(false);
  const [spot, setSpot] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (reducedMotion) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
      setSpot({ x, y, active: true });
    },
    [reducedMotion]
  );

  const handlePointerLeave = useCallback(() => {
    setSpot((prev) => ({ ...prev, active: false }));
  }, []);

  const shapeRadius = shape === 'circle' ? 'rounded-full' : roundedClass;
  const interactiveClasses = reducedMotion
    ? ''
    : 'transition-transform duration-300 ease-out hover:scale-[1.035] hover:-translate-y-1';

  const Tag = onClick ? 'button' : 'div';

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`group relative inline-block select-none ${sizeClass} ${shapeRadius} ${interactiveClasses} ${className}`}
    >
      <Tag
        {...(onClick ? { type: 'button' as const, onClick } : {})}
        aria-label={onClick ? `${title}${subtitle ? ` — ${subtitle}` : ''}` : undefined}
        className={`relative block h-full w-full overflow-hidden border border-white/15 bg-[#101014] shadow-[0_24px_60px_rgba(0,0,0,0.75)] ${shapeRadius}`}
      >
        {resolvedUrl && !imgFailed ? (
          <img
            src={resolvedUrl}
            alt={title}
            draggable={false}
            onError={() => setImgFailed(true)}
            className={`h-full w-full object-cover object-center ${
              reducedMotion ? '' : 'transition-transform duration-500 ease-out group-hover:scale-[1.05]'
            }`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_35%_28%,#27272e_0%,#0c0c10_78%)] p-3 text-center">
            <span className="pm-recap-hero-font text-2xl font-black tracking-tight text-white/90">
              {getRecapInitials(title)}
            </span>
          </div>
        )}

        {/* Destello especular del cursor */}
        {!reducedMotion && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              opacity: spot.active ? 1 : 0,
              background: `radial-gradient(circle 140px at ${spot.x}% ${spot.y}%, rgba(255,255,255,0.28), transparent 72%)`,
            }}
          />
        )}

        {/* Anillo interior nítido */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/10 ${shapeRadius}`}
        />

        {priorityBadge && (
          <span className="absolute top-2.5 left-2.5 rounded-full border border-white/20 bg-black/70 px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.14em] text-white backdrop-blur-md">
            {priorityBadge}
          </span>
        )}
      </Tag>
    </div>
  );
};
