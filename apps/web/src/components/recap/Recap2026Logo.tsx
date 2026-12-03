import React from 'react';
import { PMusicLogo } from '../PMusicLogo.tsx';

export interface Recap2026LogoProps {
  variant?: 'hero' | 'compact' | 'card' | 'pill';
  yearLabel?: string;
  color?: string;
  accentColor?: string;
  className?: string;
}

/**
 * Símbolo vectorial de la "e" de Recap formada por dos flechas hacia atrás («)
 * con terminaciones redondeadas acorde a la tipografía globo de pMusic.
 */
export const RecapBackArrowsE: React.FC<{
  size?: number;
  primaryColor?: string;
  accentColor?: string;
  className?: string;
}> = ({ size = 48, primaryColor = '#FFFFFF', accentColor = '#D4D4D8', className = '' }) => {
  const width = Math.round(size * 0.96);
  return (
    <svg
      width={width}
      height={size}
      viewBox="0 0 54 56"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="e"
      className={`inline-block shrink-0 align-baseline ${className}`}
    >
      {/* Flecha trasera (izquierda) en acento plateado/luz de foco */}
      <path
        d="M23.5 12L8.5 28L23.5 44"
        stroke={accentColor}
        strokeWidth="9.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Flecha delantera (derecha) blanca principal */}
      <path
        d="M45.5 12L30.5 28L45.5 44"
        stroke={primaryColor}
        strokeWidth="9.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

/**
 * Identidad oficial "pMusic R«cap 2026" (la 'e' se construye con «).
 */
export const Recap2026Logo: React.FC<Recap2026LogoProps> = ({
  variant = 'hero',
  yearLabel = '2026',
  color = '#FFFFFF',
  accentColor = '#E4E4E7',
  className = '',
}) => {
  if (variant === 'pill') {
    return (
      <span
        data-testid="recap-2026-logo-pill"
        className={`inline-flex items-center gap-1.5 select-none ${className}`}
        style={{ color }}
      >
        <PMusicLogo variant="mark" size={14} color={color} />
        <span className="inline-flex items-center gap-[0.5px] pm-recap-hero-font text-[13px] font-black tracking-[-0.03em] leading-none">
          <span>R</span>
          <RecapBackArrowsE
            size={11}
            primaryColor={color}
            accentColor={accentColor}
            className="mx-[0.5px] -translate-y-[0.5px]"
          />
          <span>cap</span>
        </span>
        {yearLabel ? (
          <span className="rounded-full bg-white/[0.10] px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[0.1em] text-white/75 uppercase">
            {yearLabel}
          </span>
        ) : null}
      </span>
    );
  }

  if (variant === 'compact') {
    return (
      <div
        data-testid="recap-2026-logo-compact"
        className={`inline-flex items-center gap-2.5 select-none ${className}`}
        style={{ color }}
      >
        <PMusicLogo variant="mark" size={20} color={color} />
        <span className="inline-flex items-center gap-0.5 pm-recap-hero-font text-[18px] font-black tracking-[-0.03em] leading-none">
          <span>R</span>
          <RecapBackArrowsE size={16} primaryColor={color} accentColor={accentColor} className="mx-[1px] -translate-y-[0.5px]" />
          <span>cap</span>
        </span>
        <span className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.14em] text-white/75 uppercase">
          {yearLabel}
        </span>
      </div>
    );
  }

  if (variant === 'card') {
    return (
      <div
        data-testid="recap-2026-logo-card"
        className={`inline-flex items-center justify-between gap-3 select-none ${className}`}
        style={{ color }}
      >
        <div className="inline-flex items-center gap-2">
          <PMusicLogo variant="mark" size={20} color={color} />
          <span className="pm-recap-hero-font text-[15px] font-bold tracking-[-0.02em] text-white/85">
            pMusic
          </span>
        </div>
        <div className="inline-flex items-center gap-1.5">
          <span className="inline-flex items-center pm-recap-hero-font text-[16px] font-black tracking-[-0.03em] leading-none">
            <span>R</span>
            <RecapBackArrowsE size={14} primaryColor={color} accentColor={accentColor} className="mx-[1px]" />
            <span>cap</span>
          </span>
          <span className="font-mono text-[11px] font-semibold tracking-[0.12em] text-white/60 uppercase">
            {yearLabel}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="recap-2026-logo-hero"
      className={`inline-flex flex-col items-center select-none ${className}`}
      style={{ color }}
    >
      <div className="mb-3 inline-flex items-center gap-2.5 rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-1.5 backdrop-blur-md">
        <PMusicLogo variant="mark" size={20} color={color} />
        <span className="pm-recap-hero-font text-sm font-bold tracking-wide text-white/85">
          pMusic
        </span>
        <span className="h-3 w-px bg-white/20" />
        <span className="font-mono text-[11px] font-semibold tracking-[0.18em] text-white/70 uppercase">
          {yearLabel}
        </span>
      </div>

      <h1
        aria-label={`pMusic Recap ${yearLabel}`}
        className="pm-recap-hero-font inline-flex items-baseline justify-center text-[clamp(3.6rem,9vw,7.4rem)] font-black leading-[0.88] tracking-[-0.045em] text-white drop-shadow-[0_14px_40px_rgba(0,0,0,0.75)]"
      >
        <span>R</span>
        <RecapBackArrowsE
          size={62}
          primaryColor={color}
          accentColor={accentColor}
          className="mx-[2px] h-[0.7em] w-auto self-center translate-y-[0.04em]"
        />
        <span>cap</span>
      </h1>
    </div>
  );
};
