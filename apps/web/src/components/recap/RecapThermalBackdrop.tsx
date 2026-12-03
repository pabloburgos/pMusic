import React, { useId } from 'react';

export type RecapThermalTone = 'dark' | 'light';

export type RecapThermalPalette =
  | 'intro'
  | 'first-track'
  | 'minutes'
  | 'genres'
  | 'quiz'
  | 'top-track'
  | 'top-tracks'
  | 'top-artist'
  | 'top-artists'
  | 'top-albums'
  | 'timeline-habits'
  | 'personality'
  | 'playlist-cta'
  | 'summary'
  // Compatibilidad retroactiva temporal con alias de Fase 2
  | 'amber'
  | 'cyan'
  | 'violet'
  | 'emerald'
  | 'rose';

export interface RecapThermalPaletteSpec {
  tone: RecapThermalTone;
  baseBg: string;
  baseGradient: string;
  primary: string;
  secondary: string;
  tertiary: string;
  inkPrimary: string;
  inkSecondary: string;
  inkOnAccent: string;
}

const INTRO_SPEC: RecapThermalPaletteSpec = {
  tone: 'dark',
  baseBg: '#09081A',
  baseGradient:
    'linear-gradient(135deg, #0D1036 0%, #240B4C 42%, #75114F 78%, #101E4A 100%)',
  primary: '#00D4FF',
  secondary: '#FF2E93',
  tertiary: '#B8FF3C',
  inkPrimary: '#FFFFFF',
  inkSecondary: 'rgba(255, 255, 255, 0.84)',
  inkOnAccent: '#060608',
};

const FIRST_TRACK_SPEC: RecapThermalPaletteSpec = {
  tone: 'light',
  baseBg: '#FFF4E4',
  baseGradient:
    'linear-gradient(148deg, #FFF7EB 0%, #FFE4C7 48%, #FFD0AD 100%)',
  primary: '#FF6B57',
  secondary: '#FFB076',
  tertiary: '#FF9F1C',
  inkPrimary: '#170E0A',
  inkSecondary: 'rgba(23, 14, 10, 0.74)',
  inkOnAccent: '#FFFDF9',
};

const MINUTES_SPEC: RecapThermalPaletteSpec = {
  tone: 'light',
  baseBg: '#DDFC46',
  baseGradient:
    'linear-gradient(140deg, #E8FF52 0%, #D2FA32 45%, #FFE14D 100%)',
  primary: '#FF6B2B',
  secondary: '#FFE14D',
  tertiary: '#00C49A',
  inkPrimary: '#0A0D06',
  inkSecondary: 'rgba(10, 13, 6, 0.76)',
  inkOnAccent: '#FFFFFF',
};

const GENRES_SPEC: RecapThermalPaletteSpec = {
  tone: 'dark',
  baseBg: '#120A2E',
  baseGradient:
    'linear-gradient(138deg, #092C3A 0%, #1C0D47 46%, #5A124E 100%)',
  primary: '#10E89A',
  secondary: '#FF3D8B',
  tertiary: '#22D3EE',
  inkPrimary: '#FFFFFF',
  inkSecondary: 'rgba(255, 255, 255, 0.84)',
  inkOnAccent: '#04120B',
};

const QUIZ_SPEC: RecapThermalPaletteSpec = {
  tone: 'dark',
  baseBg: '#1D093B',
  baseGradient:
    'linear-gradient(142deg, #250B57 0%, #4C106F 52%, #8C144E 100%)',
  primary: '#C084FC',
  secondary: '#FF5470',
  tertiary: '#38BDF8',
  inkPrimary: '#FFFFFF',
  inkSecondary: 'rgba(255, 255, 255, 0.84)',
  inkOnAccent: '#0E0717',
};

const TOP_TRACK_SPEC: RecapThermalPaletteSpec = {
  tone: 'dark',
  baseBg: '#23061A',
  baseGradient:
    'linear-gradient(135deg, #34072A 0%, #8C0D49 46%, #D94126 100%)',
  primary: '#FF1F7A',
  secondary: '#FF5E3A',
  tertiary: '#FFC43D',
  inkPrimary: '#FFFFFF',
  inkSecondary: 'rgba(255, 255, 255, 0.86)',
  inkOnAccent: '#18050A',
};

const TOP_TRACKS_SPEC: RecapThermalPaletteSpec = {
  tone: 'dark',
  baseBg: '#150B3B',
  baseGradient:
    'linear-gradient(140deg, #1E1154 0%, #58156E 54%, #B51B6B 100%)',
  primary: '#EC4899',
  secondary: '#6366F1',
  tertiary: '#22D3EE',
  inkPrimary: '#FFFFFF',
  inkSecondary: 'rgba(255, 255, 255, 0.84)',
  inkOnAccent: '#120826',
};

const TOP_ARTIST_SPEC: RecapThermalPaletteSpec = {
  tone: 'dark',
  baseBg: '#260B07',
  baseGradient:
    'linear-gradient(138deg, #360D09 0%, #8A1E15 48%, #D97706 100%)',
  primary: '#FFB703',
  secondary: '#FB5607',
  tertiary: '#FF4D6D',
  inkPrimary: '#FFFFFF',
  inkSecondary: 'rgba(255, 255, 255, 0.86)',
  inkOnAccent: '#1A0A04',
};

const TOP_ARTISTS_SPEC: RecapThermalPaletteSpec = {
  tone: 'dark',
  baseBg: '#06193D',
  baseGradient:
    'linear-gradient(142deg, #071D49 0%, #0D428F 52%, #08819C 100%)',
  primary: '#00E5FF',
  secondary: '#3B82F6',
  tertiary: '#2DD4BF',
  inkPrimary: '#FFFFFF',
  inkSecondary: 'rgba(255, 255, 255, 0.84)',
  inkOnAccent: '#04142B',
};

const TOP_ALBUMS_SPEC: RecapThermalPaletteSpec = {
  tone: 'light',
  baseBg: '#FCEEE3',
  baseGradient:
    'linear-gradient(144deg, #FDF2E9 0%, #FAD9C4 52%, #F4B99B 100%)',
  primary: '#E76F51',
  secondary: '#F4A261',
  tertiary: '#B52B2B',
  inkPrimary: '#1D100C',
  inkSecondary: 'rgba(29, 16, 12, 0.74)',
  inkOnAccent: '#FFFDF9',
};

const TIMELINE_HABITS_SPEC: RecapThermalPaletteSpec = {
  tone: 'dark',
  baseBg: '#061D30',
  baseGradient:
    'linear-gradient(138deg, #08203E 0%, #0B4D6B 48%, #0E7C6B 100%)',
  primary: '#00F59B',
  secondary: '#00C2FF',
  tertiary: '#6366F1',
  inkPrimary: '#FFFFFF',
  inkSecondary: 'rgba(255, 255, 255, 0.84)',
  inkOnAccent: '#041621',
};

const PERSONALITY_SPEC: RecapThermalPaletteSpec = {
  tone: 'dark',
  baseBg: '#180B30',
  baseGradient:
    'linear-gradient(136deg, #24104A 0%, #6D1D75 46%, #14548C 100%)',
  primary: '#FF3CAC',
  secondary: '#2B86C5',
  tertiary: '#B8FF3C',
  inkPrimary: '#FFFFFF',
  inkSecondary: 'rgba(255, 255, 255, 0.84)',
  inkOnAccent: '#120824',
};

const PLAYLIST_CTA_SPEC: RecapThermalPaletteSpec = {
  tone: 'dark',
  baseBg: '#14092E',
  baseGradient:
    'linear-gradient(140deg, #270F5C 0%, #5B198C 52%, #0F5E6E 100%)',
  primary: '#C8FF32',
  secondary: '#A855F7',
  tertiary: '#22D3EE',
  inkPrimary: '#FFFFFF',
  inkSecondary: 'rgba(255, 255, 255, 0.85)',
  inkOnAccent: '#0B1404',
};

const SUMMARY_SPEC: RecapThermalPaletteSpec = {
  tone: 'dark',
  baseBg: '#0C0B20',
  baseGradient:
    'linear-gradient(135deg, #121038 0%, #3E125E 48%, #8F1558 82%, #0D3A69 100%)',
  primary: '#00D4FF',
  secondary: '#FF3385',
  tertiary: '#FF9F1C',
  inkPrimary: '#FFFFFF',
  inkSecondary: 'rgba(255, 255, 255, 0.85)',
  inkOnAccent: '#060608',
};

export const RECAP_THERMAL_PALETTES: Record<RecapThermalPalette, RecapThermalPaletteSpec> = {
  intro: INTRO_SPEC,
  'first-track': FIRST_TRACK_SPEC,
  minutes: MINUTES_SPEC,
  genres: GENRES_SPEC,
  quiz: QUIZ_SPEC,
  'top-track': TOP_TRACK_SPEC,
  'top-tracks': TOP_TRACKS_SPEC,
  'top-artist': TOP_ARTIST_SPEC,
  'top-artists': TOP_ARTISTS_SPEC,
  'top-albums': TOP_ALBUMS_SPEC,
  'timeline-habits': TIMELINE_HABITS_SPEC,
  personality: PERSONALITY_SPEC,
  'playlist-cta': PLAYLIST_CTA_SPEC,
  summary: SUMMARY_SPEC,
  // Alias temporales para retrocompatibilidad
  amber: TOP_ARTIST_SPEC,
  cyan: TOP_ARTISTS_SPEC,
  violet: QUIZ_SPEC,
  emerald: GENRES_SPEC,
  rose: TOP_TRACK_SPEC,
};

export function getRecapPaletteSpec(palette: RecapThermalPalette = 'intro'): RecapThermalPaletteSpec {
  return RECAP_THERMAL_PALETTES[palette] ?? INTRO_SPEC;
}

export interface RecapThermalBackdropProps {
  /** Paleta térmica/pictórica 2D de las 14 escenas pMusic */
  palette?: RecapThermalPalette;
  /** Intensidad pictórica (0..1) */
  intensity?: number;
  /** Pulso musical normalizado (0..1) que modula escala y opacidad 2D */
  beatProgress?: number;
  /** Pausa las derivas y cintas fluidas CSS */
  paused?: boolean;
  /** Respeta reducir movimiento (OS o preferencia interna pMusic) */
  reducedMotion?: boolean;
  /** Distribución asimétrica adaptada a vertical 9:16 o panorámico 16:9 */
  layout?: 'vertical' | 'wide';
  /** Color acento opcional dinámico (por ejemplo de carátula) */
  accentColor?: string;
  className?: string;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/**
 * Fondo térmico / pictórico 2D full-bleed ("pintura al escuchar") 100% GPU-composited.
 * Sustituye fondos casi negros por mundos saturados y cintas fluidas de plasma 2D
 * reaccionando al beatProgress sin 3D, sin backdrop-blur-3xl y sin loops rAF propios.
 */
export const RecapThermalBackdrop: React.FC<RecapThermalBackdropProps> = ({
  palette = 'intro',
  intensity = 0.84,
  beatProgress = 0,
  paused = false,
  reducedMotion = false,
  layout = 'vertical',
  accentColor,
  className = '',
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const spec = getRecapPaletteSpec(palette);
  const primary = accentColor?.trim() || spec.primary;
  const safeIntensity = clamp01(intensity);
  const safeBeat = reducedMotion ? 0 : clamp01(beatProgress);
  const isWide = layout === 'wide';
  const isLight = spec.tone === 'light';

  const gradAId = `pm-rib-a-${uid}`;
  const gradBId = `pm-rib-b-${uid}`;

  const primaryOpacity = (isLight ? 0.52 : 0.62) + safeIntensity * 0.18 + safeBeat * 0.14;
  const secondaryOpacity = (isLight ? 0.44 : 0.54) + safeIntensity * 0.18 + safeBeat * 0.12;
  const beatScale = 1 + safeBeat * 0.1 * safeIntensity;
  const ringOpacity = reducedMotion
    ? isLight
      ? 0.22
      : 0.26
    : (isLight ? 0.24 : 0.28) + safeBeat * 0.28 * safeIntensity;

  return (
    <div
      aria-hidden="true"
      data-recap-tone={spec.tone}
      data-recap-paused={paused || reducedMotion ? 'true' : 'false'}
      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
      style={{
        backgroundColor: spec.baseBg,
        backgroundImage: spec.baseGradient,
        transition: 'background-color 360ms var(--ease-recap-out)',
      }}
    >
      {/* Malla cónica giratoria de plasma 2D suave */}
      <div
        className={
          reducedMotion
            ? 'absolute -inset-[20%]'
            : 'pm-recap-plasma-orbit absolute -inset-[20%]'
        }
        style={{
          opacity: (isLight ? 0.34 : 0.44) + safeIntensity * 0.14,
          background: `conic-gradient(from 140deg at 52% 48%, ${primary}AA 0deg, ${spec.secondary}99 115deg, ${spec.tertiary}88 225deg, ${primary}AA 360deg)`,
          transition: 'opacity 320ms var(--ease-recap-out)',
        }}
      />

      {/* Mancha térmica saturada primaria 2D */}
      <div
        className={
          reducedMotion
            ? 'absolute rounded-full'
            : 'pm-recap-thermal-blob-a absolute rounded-full'
        }
        style={{
          top: isWide ? '-28%' : '-18%',
          left: isWide ? '-10%' : '-24%',
          width: isWide ? '74vw' : '125vw',
          height: isWide ? '74vw' : '125vw',
          maxWidth: '1120px',
          maxHeight: '1120px',
          opacity: Math.min(0.95, primaryOpacity),
          background: `radial-gradient(circle at 46% 46%, ${primary} 0%, ${spec.secondary}CC 36%, transparent 72%)`,
          transition: 'background 420ms var(--ease-recap-out), opacity 220ms var(--ease-recap-out)',
        }}
      />

      {/* Mancha térmica saturada secundaria en contrapeso diagonal */}
      <div
        className={
          reducedMotion
            ? 'absolute rounded-full'
            : 'pm-recap-thermal-blob-b absolute rounded-full'
        }
        style={{
          bottom: isWide ? '-32%' : '-20%',
          right: isWide ? '-12%' : '-26%',
          width: isWide ? '70vw' : '118vw',
          height: isWide ? '70vw' : '118vw',
          maxWidth: '1060px',
          maxHeight: '1060px',
          opacity: Math.min(0.92, secondaryOpacity),
          background: `radial-gradient(circle at 54% 52%, ${spec.tertiary} 0%, ${spec.secondary}BB 40%, transparent 72%)`,
          transition: 'background 420ms var(--ease-recap-out), opacity 220ms var(--ease-recap-out)',
        }}
      />

      {/* Cintas fluidas vectoriales 2D a sangre (GPU translate3d/rotate) */}
      <svg
        viewBox="0 0 1200 1200"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
        style={{ opacity: isLight ? 0.56 : 0.64 }}
      >
        <defs>
          <linearGradient id={gradAId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={primary} stopOpacity="0.92" />
            <stop offset="50%" stopColor={spec.secondary} stopOpacity="0.72" />
            <stop offset="100%" stopColor={spec.tertiary} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={gradBId} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={spec.tertiary} stopOpacity="0.88" />
            <stop offset="52%" stopColor={primary} stopOpacity="0.62" />
            <stop offset="100%" stopColor={spec.secondary} stopOpacity="0" />
          </linearGradient>
        </defs>

        <path
          className={reducedMotion ? undefined : 'pm-recap-ribbon-a'}
          style={{ transformOrigin: '50% 50%' }}
          d="M-120,260 C180,80 420,470 740,260 C980,100 1140,210 1340,120 L1340,420 C1100,520 890,390 670,540 C370,745 140,410 -120,560 Z"
          fill={`url(#${gradAId})`}
        />
        <path
          className={reducedMotion ? undefined : 'pm-recap-ribbon-b'}
          style={{ transformOrigin: '50% 50%' }}
          d="M-140,880 C160,690 460,1040 780,810 C1020,635 1160,760 1340,660 L1340,980 C1120,1090 880,930 650,1080 C340,1280 120,990 -140,1130 Z"
          fill={`url(#${gradBId})`}
        />
      </svg>

      {/* Halo y onda acústica 2D reactiva al pulso musical (transform + opacity únicamente) */}
      <div
        className="absolute inset-0 flex items-center justify-center"
        style={{
          transform: `translate3d(0, 0, 0) scale(${beatScale.toFixed(4)})`,
          opacity: ringOpacity,
          transition: reducedMotion
            ? 'none'
            : 'transform 130ms var(--ease-recap-out), opacity 130ms var(--ease-recap-out)',
        }}
      >
        <div
          className={reducedMotion ? 'rounded-full' : 'pm-recap-thermal-ring rounded-full'}
          style={{
            width: isWide ? '62vmin' : '86vw',
            height: isWide ? '62vmin' : '86vw',
            maxWidth: '720px',
            maxHeight: '720px',
            border: isLight
              ? `2px solid ${spec.inkPrimary}24`
              : `2px solid rgba(255, 255, 255, 0.24)`,
            background: isLight
              ? `radial-gradient(circle, ${primary}28 0%, transparent 66%)`
              : `radial-gradient(circle, ${primary}38 0%, transparent 66%)`,
          }}
        />
      </div>

      {/* Textura pictórica serigráfica 2D estática (cero coste por frame) */}
      <div
        className="pm-recap-grain-2d absolute inset-0"
        style={{
          opacity: isLight ? 0.038 : 0.055,
          mixBlendMode: isLight ? 'multiply' : 'overlay',
        }}
      />

      {/* Balance sutil de legibilidad en escenas oscuras sin matar la saturación */}
      {!isLight && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(110% 95% at 50% 48%, rgba(6, 6, 12, 0.14) 0%, rgba(6, 6, 12, 0.36) 100%)',
          }}
        />
      )}
    </div>
  );
};
