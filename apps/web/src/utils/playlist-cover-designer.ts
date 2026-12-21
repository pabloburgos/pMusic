import { upgradeCoverUrlToHd } from './image-opt.ts';

export interface CoverDesignBackground {
  id: string;
  label: string;
  c1: string;
  c2: string;
  c3: string;
  text: string;
  muted: string;
  isLight?: boolean;
  filterKind?: 'natural' | 'cinema' | 'warm' | 'midnight' | 'mono' | 'duotone' | 'gallery';
}

export type CoverPresetCategory = 'all' | 'collage' | 'blur' | 'paint' | 'editorial' | 'analog';

export const COVER_PRESET_CATEGORIES: ReadonlyArray<{
  id: CoverPresetCategory;
  label: string;
}> = [
  { id: 'all', label: 'Todos' },
  { id: 'collage', label: 'Collage' },
  { id: 'blur', label: 'Blur y Luz' },
  { id: 'paint', label: 'Pintura e Ink' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'analog', label: 'Analógico' },
];

/**
 * 13 Photographic darkroom & editorial grading treatments.
 */
export const COVER_PHOTO_FILTERS: readonly CoverDesignBackground[] = [
  {
    id: 'natural',
    label: 'Original',
    c1: '#08080B',
    c2: '#14141B',
    c3: '#F59E0B',
    text: '#FFFFFF',
    muted: 'rgba(255,255,255,0.78)',
    filterKind: 'natural',
  },
  {
    id: 'cinema',
    label: 'Cine',
    c1: '#060A10',
    c2: '#0F2233',
    c3: '#38BDF8',
    text: '#FFFFFF',
    muted: 'rgba(224,242,254,0.82)',
    filterKind: 'cinema',
  },
  {
    id: 'warm-film',
    label: 'Analógico',
    c1: '#120B06',
    c2: '#3B2010',
    c3: '#FBBF24',
    text: '#FFFBF2',
    muted: 'rgba(254,243,199,0.82)',
    filterKind: 'warm',
  },
  {
    id: 'midnight',
    label: 'Medianoche',
    c1: '#060714',
    c2: '#1B1E4B',
    c3: '#818CF8',
    text: '#FFFFFF',
    muted: 'rgba(224,231,255,0.82)',
    filterKind: 'midnight',
  },
  {
    id: 'mono-noir',
    label: 'B&N',
    c1: '#070709',
    c2: '#1A1A1E',
    c3: '#E4E4E7',
    text: '#FFFFFF',
    muted: 'rgba(255,255,255,0.72)',
    filterKind: 'mono',
  },
  {
    id: 'duotone-cobalt',
    label: 'Cobalto',
    c1: '#041229',
    c2: '#1D4ED8',
    c3: '#60A5FA',
    text: '#FFFFFF',
    muted: 'rgba(219,234,254,0.84)',
    filterKind: 'duotone',
  },
  {
    id: 'duotone-crimson',
    label: 'Carmesí',
    c1: '#160409',
    c2: '#9F1239',
    c3: '#FB7185',
    text: '#FFF1F2',
    muted: 'rgba(255,228,230,0.82)',
    filterKind: 'duotone',
  },
  {
    id: 'duotone-emerald',
    label: 'Esmeralda',
    c1: '#031610',
    c2: '#047857',
    c3: '#34D399',
    text: '#ECFDF5',
    muted: 'rgba(209,250,229,0.82)',
    filterKind: 'duotone',
  },
  {
    id: 'duotone-amber',
    label: 'Ámbar',
    c1: '#170D03',
    c2: '#B45309',
    c3: '#FACC15',
    text: '#FEFCE8',
    muted: 'rgba(254,249,195,0.84)',
    filterKind: 'duotone',
  },
  {
    id: 'duotone-lavender',
    label: 'Lavanda',
    c1: '#110B1F',
    c2: '#6D28D9',
    c3: '#C4B5FD',
    text: '#F5F3FF',
    muted: 'rgba(237,233,254,0.84)',
    filterKind: 'duotone',
  },
  {
    id: 'duotone-rust',
    label: 'Óxido',
    c1: '#180B07',
    c2: '#9A3412',
    c3: '#FDBA74',
    text: '#FFF7ED',
    muted: 'rgba(255,237,213,0.84)',
    filterKind: 'duotone',
  },
  {
    id: 'gallery-cream',
    label: 'Galería Crema',
    c1: '#EFEAE0',
    c2: '#DCD4C6',
    c3: '#A89F8F',
    text: '#141210',
    muted: 'rgba(20,18,16,0.68)',
    isLight: true,
    filterKind: 'gallery',
  },
  {
    id: 'gallery-obsidian',
    label: 'Galería Oscura',
    c1: '#0B0B0E',
    c2: '#18181D',
    c3: '#D4D4D8',
    text: '#FFFFFF',
    muted: 'rgba(255,255,255,0.7)',
    filterKind: 'gallery',
  },
];

// Backward-compatible alias for callers/tests
export const COVER_DESIGN_BACKGROUNDS: readonly CoverDesignBackground[] = COVER_PHOTO_FILTERS;

export type CoverLightLeakId =
  | 'none'
  | 'warm-edge'
  | 'amber-corner'
  | 'cinema-cool'
  | 'sunset-wash';

export type CoverFrameStyleId = 'none' | 'hairline' | 'museum' | 'film-35mm';

export const COVER_LIGHT_LEAK_OPTIONS: ReadonlyArray<{
  id: CoverLightLeakId;
  label: string;
}> = [
  { id: 'none', label: 'Sin fuga' },
  { id: 'warm-edge', label: 'Ámbar lateral' },
  { id: 'amber-corner', label: 'Destello esquina' },
  { id: 'cinema-cool', label: 'Cine frío' },
  { id: 'sunset-wash', label: 'Ocaso suave' },
];

export const COVER_FRAME_STYLE_OPTIONS: ReadonlyArray<{
  id: CoverFrameStyleId;
  label: string;
}> = [
  { id: 'none', label: 'Sin marco' },
  { id: 'hairline', label: 'Línea fina' },
  { id: 'museum', label: 'Paspartú' },
  { id: 'film-35mm', label: 'Carrete 35mm' },
];

export interface EditorialCoverPreset {
  readonly id:
    | 'daily-mix-9'
    | 'bento-hero'
    | 'mosaic-2x2'
    | 'cinema-strips'
    | 'dream-blur'
    | 'motion-blur'
    | 'prism-glass'
    | 'halo-bloom'
    | 'oil-paint'
    | 'ink-bleed'
    | 'watercolor-wash'
    | 'halftone-zine'
    | 'gallery-multi'
    | 'hero-frame'
    | 'magazine-cover'
    | 'split-duet'
    | 'vinyl-real'
    | 'polaroid-fan'
    | 'contact-35mm'
    | 'cassette-tape';
  readonly label: string;
  readonly category: Exclude<CoverPresetCategory, 'all'>;
  readonly description: string;
  readonly defaultFilterId: string;
  readonly defaultFontId: (typeof COVER_DESIGN_FONTS)[number]['id'];
  readonly defaultAlign: 'bottom-left' | 'center' | 'top-left';
  readonly defaultTilt: number;
  readonly defaultGap: number;
  readonly defaultBlur: number;
  readonly defaultTint: number;
  readonly defaultPaint: number;
  readonly defaultInkBleed: number;
  readonly defaultGrain: boolean;
  readonly defaultExposure?: number;
  readonly defaultContrast?: number;
  readonly defaultSaturation?: number;
  readonly defaultWarmth?: number;
  readonly defaultVignette?: number;
  readonly defaultBloom?: number;
  readonly defaultLightLeak?: CoverLightLeakId;
  readonly defaultFrameStyle?: CoverFrameStyleId;
}

export const COVER_EDITORIAL_PRESETS: readonly EditorialCoverPreset[] = [
  // --- COLLAGE (4) ---
  {
    id: 'daily-mix-9',
    label: 'Daily Mix 3×3',
    category: 'collage',
    description: 'Mosaico 3×3 inclinado estilo pMusic con viñeta oscura',
    defaultFilterId: 'natural',
    defaultFontId: 'bubble3d',
    defaultAlign: 'center',
    defaultTilt: -6,
    defaultGap: 6,
    defaultBlur: 0,
    defaultTint: 32,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultContrast: 106,
    defaultVignette: 34,
  },
  {
    id: 'bento-hero',
    label: 'Bento 5 Fotos',
    category: 'collage',
    description: 'Composición asimétrica con portada principal + 4 complementos',
    defaultFilterId: 'midnight',
    defaultFontId: 'brutalist',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 8,
    defaultBlur: 0,
    defaultTint: 34,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: false,
    defaultContrast: 105,
    defaultVignette: 26,
  },
  {
    id: 'mosaic-2x2',
    label: 'Cuadrícula 2×2',
    category: 'collage',
    description: '4 portadas reales en rejilla limpia de alto contraste',
    defaultFilterId: 'natural',
    defaultFontId: 'minimal',
    defaultAlign: 'center',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 0,
    defaultTint: 28,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: false,
    defaultContrast: 104,
    defaultVignette: 28,
  },
  {
    id: 'cinema-strips',
    label: 'Tiras Cine',
    category: 'collage',
    description: 'Tres paneles verticales de carátulas en paralelo',
    defaultFilterId: 'cinema',
    defaultFontId: 'brutalist',
    defaultAlign: 'center',
    defaultTilt: -4,
    defaultGap: 10,
    defaultBlur: 0,
    defaultTint: 36,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultVignette: 32,
  },

  // --- BLUR Y LUZ (4) ---
  {
    id: 'dream-blur',
    label: 'Aura Blur',
    category: 'blur',
    description: 'Fondo suave con el color real de tus fotos + marco flotante',
    defaultFilterId: 'cinema',
    defaultFontId: 'editorial',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 18,
    defaultTint: 34,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultBloom: 28,
    defaultVignette: 34,
  },
  {
    id: 'motion-blur',
    label: 'Barrido Cine',
    category: 'blur',
    description: 'Desenfoque direccional horizontal de cámara sobre tu foto',
    defaultFilterId: 'natural',
    defaultFontId: 'chrome',
    defaultAlign: 'center',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 16,
    defaultTint: 32,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultContrast: 108,
    defaultVignette: 30,
  },
  {
    id: 'prism-glass',
    label: 'Cristal Estriado',
    category: 'blur',
    description: 'Láminas de vidrio óptico acanalado refractando tu portada',
    defaultFilterId: 'midnight',
    defaultFontId: 'minimal',
    defaultAlign: 'center',
    defaultTilt: 0,
    defaultGap: 4,
    defaultBlur: 6,
    defaultTint: 30,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: false,
    defaultContrast: 106,
    defaultVignette: 28,
  },
  {
    id: 'halo-bloom',
    label: 'Halación Film',
    category: 'blur',
    description: 'Portada nítida envuelta en bloom de altas luces y fuga de luz',
    defaultFilterId: 'warm-film',
    defaultFontId: 'neon',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 14,
    defaultTint: 36,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultBloom: 46,
    defaultLightLeak: 'warm-edge',
    defaultVignette: 36,
  },

  // --- PINTURA E INK (4) ---
  {
    id: 'oil-paint',
    label: 'Óleo Suave',
    category: 'paint',
    description: 'Pincelada orgánica sutil que respeta los rostros y portadas',
    defaultFilterId: 'warm-film',
    defaultFontId: 'editorial',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 0,
    defaultTint: 28,
    defaultPaint: 48,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultContrast: 108,
    defaultSaturation: 118,
    defaultVignette: 32,
  },
  {
    id: 'ink-bleed',
    label: 'Ink Bleed',
    category: 'paint',
    description: 'Edición impresa en papel crema con textura de tinta limpia',
    defaultFilterId: 'gallery-cream',
    defaultFontId: 'inkbleed',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 0,
    defaultTint: 16,
    defaultPaint: 0,
    defaultInkBleed: 44,
    defaultGrain: true,
    defaultContrast: 112,
    defaultVignette: 12,
  },
  {
    id: 'watercolor-wash',
    label: 'Lavado Mate',
    category: 'paint',
    description: 'Fusión suave de dos portadas en papel mate de archivo',
    defaultFilterId: 'gallery-cream',
    defaultFontId: 'editorial',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 6,
    defaultTint: 18,
    defaultPaint: 32,
    defaultInkBleed: 16,
    defaultGrain: true,
    defaultSaturation: 94,
    defaultVignette: 14,
  },
  {
    id: 'halftone-zine',
    label: 'Revista Noir',
    category: 'paint',
    description: 'Edición impresa en blanco y negro de alto contraste y marco limpio',
    defaultFilterId: 'mono-noir',
    defaultFontId: 'stencil',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 0,
    defaultTint: 32,
    defaultPaint: 0,
    defaultInkBleed: 20,
    defaultGrain: true,
    defaultContrast: 118,
    defaultVignette: 28,
    defaultFrameStyle: 'hairline',
  },

  // --- EDITORIAL (4) ---
  {
    id: 'gallery-multi',
    label: 'Galería Multi',
    category: 'editorial',
    description: 'Paspartú de museo con 4 portadas reales y cabecera serif',
    defaultFilterId: 'gallery-cream',
    defaultFontId: 'editorial',
    defaultAlign: 'top-left',
    defaultTilt: 0,
    defaultGap: 8,
    defaultBlur: 0,
    defaultTint: 12,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultVignette: 8,
  },
  {
    id: 'hero-frame',
    label: 'Póster Foto',
    category: 'editorial',
    description: 'Carátula enmarcada flotante sobre desenfoque atmosférico real',
    defaultFilterId: 'gallery-obsidian',
    defaultFontId: 'editorial',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 14,
    defaultTint: 40,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultVignette: 32,
  },
  {
    id: 'magazine-cover',
    label: 'Portada Limpia',
    category: 'editorial',
    description: 'Fotografía a sangre con filete fino editorial y titular nítido',
    defaultFilterId: 'natural',
    defaultFontId: 'editorial',
    defaultAlign: 'top-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 0,
    defaultTint: 26,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultContrast: 106,
    defaultVignette: 26,
    defaultFrameStyle: 'hairline',
  },
  {
    id: 'split-duet',
    label: 'Dúo Vertical',
    category: 'editorial',
    description: 'Mitad foto nítida, mitad reflejo desenfocado en díptico limpio',
    defaultFilterId: 'cinema',
    defaultFontId: 'minimal',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 0,
    defaultBlur: 10,
    defaultTint: 32,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: false,
    defaultVignette: 28,
  },

  // --- ANALÓGICO (4) ---
  {
    id: 'vinyl-real',
    label: 'Vinilo Real',
    category: 'analog',
    description: 'Funda con portada real y disco de vinilo con surcos realistas',
    defaultFilterId: 'warm-film',
    defaultFontId: 'brutalist',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 10,
    defaultTint: 42,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultLightLeak: 'warm-edge',
    defaultVignette: 34,
  },
  {
    id: 'polaroid-fan',
    label: 'Polaroids',
    category: 'analog',
    description: 'Tres instantáneas en abanico con revelado analógico',
    defaultFilterId: 'cinema',
    defaultFontId: 'minimal',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 12,
    defaultTint: 42,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultWarmth: 8,
    defaultVignette: 30,
  },
  {
    id: 'contact-35mm',
    label: 'Hoja 35mm',
    category: 'analog',
    description: 'Tira fotográfica de 6 carátulas con perforaciones de carrete 35mm',
    defaultFilterId: 'mono-noir',
    defaultFontId: 'mono',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 8,
    defaultBlur: 0,
    defaultTint: 28,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultContrast: 112,
    defaultVignette: 22,
  },
  {
    id: 'cassette-tape',
    label: 'Cinta Vintage',
    category: 'analog',
    description: 'Carcasa de cassette clásica enmarcando dos portadas con bobinas',
    defaultFilterId: 'warm-film',
    defaultFontId: 'mono',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 12,
    defaultTint: 42,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
    defaultWarmth: 12,
    defaultVignette: 34,
  },
] as const;

export const COVER_DESIGN_PATTERNS = [
  { id: 'dailymix', label: 'Daily Mix' },
  { id: 'clean', label: 'Limpio' },
  { id: 'vinyl', label: 'Vinilo' },
  { id: 'waves', label: 'Ondas' },
  { id: 'grid', label: 'Rejilla' },
] as const;

/**
 * 13 curated typography treatments engineered specifically for crisp SVG/WebView rendering.
 */
export const COVER_DESIGN_FONTS = [
  { id: 'bubble3d', label: 'Display 3D', sampleStyle: 'Relieve limpio' },
  { id: 'editorial', label: 'Editorial', sampleStyle: 'Serif itálica' },
  { id: 'minimal', label: 'Swiss Sans', sampleStyle: 'Moderna limpia' },
  { id: 'brutalist', label: 'Póster', sampleStyle: 'Mayús sólida' },
  { id: 'chrome', label: 'Plata', sampleStyle: 'Gradiente suave' },
  { id: 'inkbleed', label: 'Tinta Print', sampleStyle: 'Orgánica sutil' },
  { id: 'sticker', label: 'Sello', sampleStyle: 'Trazo limpio' },
  { id: 'neon', label: 'Halo Luz', sampleStyle: 'Resplandor sutil' },
  { id: 'glitch', label: 'Doble Eco', sampleStyle: 'Doble exposición' },
  { id: 'stencil', label: 'Revista Caps', sampleStyle: 'Espaciada limpia' },
  { id: 'outline', label: 'Contorno', sampleStyle: 'Línea fina' },
  { id: 'script', label: 'Cursiva', sampleStyle: 'Serif fluida' },
  { id: 'mono', label: 'Mono Lab', sampleStyle: 'Archivo técnico' },
] as const;

export const COVER_DESIGN_BADGES = [{ id: '', label: 'Ninguna' }] as const;
export const COVER_DESIGN_ICONS = [{ id: 'none', label: 'Sin icono' }] as const;

export type CoverEditorialTemplateId = EditorialCoverPreset['id'];
export type CoverDesignTextAlign = 'bottom-left' | 'center' | 'top-left';
export type CoverDesignPatternId = (typeof COVER_DESIGN_PATTERNS)[number]['id'];
export type CoverDesignFontId =
  | (typeof COVER_DESIGN_FONTS)[number]['id']
  | 'impact'
  | 'condensed';
export type CoverDesignIconId =
  | 'none'
  | 'music'
  | 'disc'
  | 'flame'
  | 'heart'
  | 'sparkles'
  | 'zap'
  | 'star'
  | 'headphones';

export interface PlaylistCoverDesignConfig {
  title: string;
  subtitle?: string;
  templateId?: CoverEditorialTemplateId | string;
  filterId?: string;
  bgId: string;
  customColor1?: string;
  customColor2?: string;
  photoDataUrls?: string[];
  selectedPhotoIndex?: number;
  tiltAngle?: number;
  photoGap?: number;
  blurAmount?: number;
  tintOpacity?: number;
  paintAmount?: number;
  inkBleedAmount?: number;
  grainEnabled?: boolean;
  /** Genuine photographic studio controls */
  exposure?: number; // -35 .. 35
  contrast?: number; // 70 .. 150
  saturation?: number; // 0 .. 180
  warmth?: number; // -40 .. 40
  vignette?: number; // 0 .. 90
  bloomAmount?: number; // 0 .. 100
  lightLeak?: CoverLightLeakId;
  frameStyle?: CoverFrameStyleId;
  /** Ignored legacy field — pMusic mark is intentionally never rendered */
  showPMusicMark?: boolean;
  fontId: CoverDesignFontId;
  textAlign?: CoverDesignTextAlign;
  textX?: number;
  textY?: number;
  textRotation?: number;
  letterSpacingDelta?: number;
  titleScale?: number;
  textColor?: string;
  accentTextColor?: string;
  /** Legacy compatibility fields */
  bgMode?: 'mosaic' | 'photo' | 'art';
  patternId?: CoverDesignPatternId;
  badge?: string;
  iconId?: CoverDesignIconId;
}

export interface PhotoStudioEffectSpec {
  exposure: number;
  contrast: number;
  saturation: number;
  warmth: number;
  vignette: number;
  bloomAmount: number;
  lightLeak: CoverLightLeakId;
  frameStyle: CoverFrameStyleId;
}

export function buildPhotoStudioDefsAndOverlays(
  prefix: string,
  spec: PhotoStudioEffectSpec,
  width: number,
  height: number,
  isLightPaper: boolean,
  accentHex: string
): {
  defs: string[];
  gradeFilterIds: string[];
  overlayMarkup: string;
} {
  const defs: string[] = [];
  const gradeFilterIds: string[] = [];

  const exposure = Math.max(-35, Math.min(35, spec.exposure));
  const contrast = Math.max(70, Math.min(150, spec.contrast));
  const saturation = Math.max(0, Math.min(180, spec.saturation));
  const warmth = Math.max(-40, Math.min(40, spec.warmth));
  const vignette = Math.max(0, Math.min(90, spec.vignette));
  const bloomAmount = Math.max(0, Math.min(100, spec.bloomAmount));

  const hasToneAdjust =
    Math.abs(exposure) > 0.5 ||
    Math.abs(contrast - 100) > 0.5 ||
    Math.abs(saturation - 100) > 0.5 ||
    Math.abs(warmth) > 0.5;

  if (hasToneAdjust) {
    const expGain = Math.pow(2, exposure / 42);
    const conSlope = contrast / 100;
    const finalSlope = expGain * conSlope;
    const intercept = 0.5 * (1 - conSlope);
    const satVal = (saturation / 100).toFixed(3);
    const wNorm = warmth / 100;
    const rMult = (1 + wNorm * 0.24).toFixed(3);
    const gMult = (1 + wNorm * 0.04).toFixed(3);
    const bMult = (1 - wNorm * 0.24).toFixed(3);
    const toneId = `${prefix}ToneGrade`;
    defs.push(`
      <filter id="${toneId}" color-interpolation-filters="sRGB">
        <feColorMatrix type="saturate" values="${satVal}" result="satOut"/>
        <feColorMatrix in="satOut" type="matrix" values="${rMult} 0 0 0 0  0 ${gMult} 0 0 0  0 0 ${bMult} 0 0  0 0 0 1 0" result="warmOut"/>
        <feComponentTransfer in="warmOut">
          <feFuncR type="linear" slope="${finalSlope.toFixed(3)}" intercept="${intercept.toFixed(3)}"/>
          <feFuncG type="linear" slope="${finalSlope.toFixed(3)}" intercept="${intercept.toFixed(3)}"/>
          <feFuncB type="linear" slope="${finalSlope.toFixed(3)}" intercept="${intercept.toFixed(3)}"/>
        </feComponentTransfer>
      </filter>
    `);
    gradeFilterIds.push(toneId);
  }

  if (bloomAmount > 2) {
    const bloomId = `${prefix}FilmBloom`;
    const bloomSlope = (0.14 + (bloomAmount / 100) * 0.34).toFixed(3);
    const bloomSd = (4 + (bloomAmount / 100) * 7).toFixed(1);
    defs.push(`
      <filter id="${bloomId}" x="-8%" y="-8%" width="116%" height="116%">
        <feGaussianBlur in="SourceGraphic" stdDeviation="${bloomSd}" result="bloomBlur"/>
        <feComponentTransfer in="bloomBlur" result="bloomSoft">
          <feFuncA type="linear" slope="${bloomSlope}"/>
          <feFuncR type="linear" slope="${(1 + (bloomAmount / 100) * 0.16).toFixed(3)}"/>
          <feFuncG type="linear" slope="${(1 + (bloomAmount / 100) * 0.12).toFixed(3)}"/>
          <feFuncB type="linear" slope="${(1 + (bloomAmount / 100) * 0.08).toFixed(3)}"/>
        </feComponentTransfer>
        <feBlend in="SourceGraphic" in2="bloomSoft" mode="screen"/>
      </filter>
    `);
    gradeFilterIds.push(bloomId);
  }

  const overlayParts: string[] = [];

  if (vignette > 2) {
    const vigId = `${prefix}LensVignette`;
    const edgeOpacity = Math.min(0.84, (vignette / 100) * 0.85).toFixed(3);
    const midOpacity = Math.min(0.28, (vignette / 100) * 0.24).toFixed(3);
    defs.push(`
      <radialGradient id="${vigId}" cx="50%" cy="50%" r="72%">
        <stop offset="46%" stop-color="#040406" stop-opacity="0"/>
        <stop offset="76%" stop-color="#040406" stop-opacity="${midOpacity}"/>
        <stop offset="100%" stop-color="#040406" stop-opacity="${edgeOpacity}"/>
      </radialGradient>
    `);
    overlayParts.push(`<rect width="${width}" height="${height}" fill="url(#${vigId})"/>`);
  }

  if (spec.lightLeak && spec.lightLeak !== 'none') {
    const leakId = `${prefix}LightLeak`;
    if (spec.lightLeak === 'warm-edge') {
      defs.push(`
        <linearGradient id="${leakId}" x1="0" y1="0" x2="1" y2="0.25">
          <stop offset="0%" stop-color="#F97316" stop-opacity="0.34"/>
          <stop offset="28%" stop-color="#FB923C" stop-opacity="0.16"/>
          <stop offset="68%" stop-color="#FBBF24" stop-opacity="0"/>
        </linearGradient>
      `);
    } else if (spec.lightLeak === 'amber-corner') {
      defs.push(`
        <linearGradient id="${leakId}" x1="1" y1="0" x2="0.25" y2="0.85">
          <stop offset="0%" stop-color="#FBBF24" stop-opacity="0.32"/>
          <stop offset="36%" stop-color="#F59E0B" stop-opacity="0.14"/>
          <stop offset="72%" stop-color="#F59E0B" stop-opacity="0"/>
        </linearGradient>
      `);
    } else if (spec.lightLeak === 'cinema-cool') {
      defs.push(`
        <linearGradient id="${leakId}" x1="1" y1="0.1" x2="0.15" y2="0.9">
          <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.26"/>
          <stop offset="35%" stop-color="#60A5FA" stop-opacity="0.12"/>
          <stop offset="75%" stop-color="${accentHex}" stop-opacity="0"/>
        </linearGradient>
      `);
    } else {
      defs.push(`
        <linearGradient id="${leakId}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FB7185" stop-opacity="0.28"/>
          <stop offset="45%" stop-color="#F97316" stop-opacity="0.12"/>
          <stop offset="82%" stop-color="#F97316" stop-opacity="0"/>
        </linearGradient>
      `);
    }
    overlayParts.push(`<rect width="${width}" height="${height}" fill="url(#${leakId})"/>`);
  }

  if (spec.frameStyle && spec.frameStyle !== 'none') {
    const strokeCol = isLightPaper ? 'rgba(20,18,16,0.22)' : 'rgba(255,255,255,0.24)';
    if (spec.frameStyle === 'hairline') {
      const m = Math.round(Math.min(width, height) * 0.036);
      overlayParts.push(
        `<rect x="${m}" y="${m}" width="${width - m * 2}" height="${height - m * 2}" rx="12" fill="none" stroke="${strokeCol}" stroke-width="1.5"/>`
      );
    } else if (spec.frameStyle === 'museum') {
      const pad = Math.round(Math.min(width, height) * 0.048);
      const borderColor = isLightPaper ? '#EAE3D5' : '#111115';
      overlayParts.push(
        `<rect x="${pad / 2}" y="${pad / 2}" width="${width - pad}" height="${height - pad}" fill="none" stroke="${borderColor}" stroke-width="${pad}" opacity="0.94"/>`,
        `<rect x="${pad}" y="${pad}" width="${width - pad * 2}" height="${height - pad * 2}" fill="none" stroke="${strokeCol}" stroke-width="1.2"/>`
      );
    } else if (spec.frameStyle === 'film-35mm') {
      const bandH = Math.max(22, Math.round(height * 0.065));
      const holeW = 14;
      const holeH = Math.max(8, Math.round(bandH * 0.38));
      const step = 30;
      const count = Math.floor((width - 24) / step);
      const holes: string[] = [];
      for (let i = 0; i < count; i++) {
        const hx = 14 + i * step;
        holes.push(
          `<rect x="${hx}" y="${Math.round((bandH - holeH) / 2)}" width="${holeW}" height="${holeH}" rx="2.5" fill="rgba(255,255,255,0.19)"/>`,
          `<rect x="${hx}" y="${height - bandH + Math.round((bandH - holeH) / 2)}" width="${holeW}" height="${holeH}" rx="2.5" fill="rgba(255,255,255,0.19)"/>`
        );
      }
      overlayParts.push(
        `<rect x="0" y="0" width="${width}" height="${bandH}" fill="#070709" fill-opacity="0.88"/>`,
        `<rect x="0" y="${height - bandH}" width="${width}" height="${bandH}" fill="#070709" fill-opacity="0.88"/>`,
        ...holes
      );
    }
  }

  return {
    defs,
    gradeFilterIds,
    overlayMarkup: overlayParts.join('\n  '),
  };
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const norm =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(norm, 16);
  if (!Number.isFinite(n)) return [20, 20, 28];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(a: string, b: string, ratio: number): string {
  const [r1, g1, b1] = hexToRgbTuple(a);
  const [r2, g2, b2] = hexToRgbTuple(b);
  const t = Math.max(0, Math.min(1, ratio));
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const bl = Math.round(b1 + (b2 - b1) * t);
  return `#${[r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function wrapCoverTitleLines(rawTitle: string, maxCharsPerLine = 12): string[] {
  const clean = (rawTitle || 'Mi Playlist').trim().replace(/\s+/g, ' ');
  if (!clean) return ['Mi Playlist'];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === 3) break;
    }
  }
  if (current && lines.length < 3) {
    lines.push(current);
  }
  return lines
    .slice(0, 3)
    .map((l) => (l.length > maxCharsPerLine + 3 ? `${l.slice(0, maxCharsPerLine + 2)}…` : l));
}

function resolveTemplateId(config: PlaylistCoverDesignConfig): CoverEditorialTemplateId {
  const match = COVER_EDITORIAL_PRESETS.find((p) => p.id === config.templateId);
  if (match) return match.id;
  if (config.templateId === 'editorial-paper') return 'gallery-multi';
  if (config.templateId === 'vinyl-edition' || config.patternId === 'vinyl') return 'vinyl-real';
  if (config.templateId === 'daily-mix-3d' || config.patternId === 'dailymix') return 'daily-mix-9';
  if (config.templateId === 'editorial-mosaic') return 'bento-hero';
  if (config.templateId === 'poster-editorial') return 'hero-frame';
  if (config.templateId === 'duotone-studio') return 'cinema-strips';
  return 'daily-mix-9';
}

export type CanonicalFontId = (typeof COVER_DESIGN_FONTS)[number]['id'];

export function normalizeFontId(fontId?: CoverDesignFontId): CanonicalFontId {
  if (fontId === 'impact') return 'brutalist';
  if (fontId === 'condensed') return 'stencil';
  const found = COVER_DESIGN_FONTS.find((f) => f.id === fontId);
  return found ? found.id : 'bubble3d';
}

interface FontAttrs {
  canonicalId: CanonicalFontId;
  family: string;
  weight: string;
  spacingPx: number;
  transformUpper: boolean;
  italic: boolean;
}

const SANS_DISPLAY_STACK =
  "'Inter','SF Pro Display','Segoe UI',system-ui,-apple-system,sans-serif";
const SERIF_EDITORIAL_STACK =
  "Georgia,'Palatino Linotype','Book Antiqua','Times New Roman',serif";
const MONO_TECH_STACK =
  "'SF Mono','Cascadia Code','Consolas','Courier New',monospace";

function resolveFontAttrs(fontId: CoverDesignFontId): FontAttrs {
  if (fontId === 'impact') {
    return {
      canonicalId: 'brutalist',
      family: SANS_DISPLAY_STACK,
      weight: '800',
      spacingPx: -1.8,
      transformUpper: false,
      italic: false,
    };
  }
  const canonicalId = normalizeFontId(fontId);
  switch (canonicalId) {
    case 'bubble3d':
      return {
        canonicalId,
        family: SANS_DISPLAY_STACK,
        weight: '800',
        spacingPx: -1.8,
        transformUpper: false,
        italic: false,
      };
    case 'inkbleed':
      return {
        canonicalId,
        family: SANS_DISPLAY_STACK,
        weight: '800',
        spacingPx: -1.4,
        transformUpper: true,
        italic: false,
      };
    case 'chrome':
      return {
        canonicalId,
        family: SANS_DISPLAY_STACK,
        weight: '800',
        spacingPx: -1.6,
        transformUpper: true,
        italic: false,
      };
    case 'editorial':
      return {
        canonicalId,
        family: SERIF_EDITORIAL_STACK,
        weight: '700',
        spacingPx: -0.9,
        transformUpper: false,
        italic: true,
      };
    case 'brutalist':
      return {
        canonicalId,
        family: SANS_DISPLAY_STACK,
        weight: '900',
        spacingPx: -1.6,
        transformUpper: true,
        italic: false,
      };
    case 'sticker':
      return {
        canonicalId,
        family: SANS_DISPLAY_STACK,
        weight: '800',
        spacingPx: -1.2,
        transformUpper: false,
        italic: false,
      };
    case 'neon':
      return {
        canonicalId,
        family: SANS_DISPLAY_STACK,
        weight: '700',
        spacingPx: 1.4,
        transformUpper: true,
        italic: false,
      };
    case 'glitch':
      return {
        canonicalId,
        family: SANS_DISPLAY_STACK,
        weight: '800',
        spacingPx: -1.2,
        transformUpper: true,
        italic: false,
      };
    case 'stencil':
      return {
        canonicalId,
        family: SANS_DISPLAY_STACK,
        weight: '700',
        spacingPx: 3.2,
        transformUpper: true,
        italic: false,
      };
    case 'outline':
      return {
        canonicalId,
        family: SANS_DISPLAY_STACK,
        weight: '800',
        spacingPx: -0.8,
        transformUpper: true,
        italic: false,
      };
    case 'minimal':
      return {
        canonicalId,
        family: SANS_DISPLAY_STACK,
        weight: '600',
        spacingPx: -0.7,
        transformUpper: false,
        italic: false,
      };
    case 'script':
      return {
        canonicalId,
        family: SERIF_EDITORIAL_STACK,
        weight: '400',
        spacingPx: -0.4,
        transformUpper: false,
        italic: true,
      };
    case 'mono':
      return {
        canonicalId,
        family: MONO_TECH_STACK,
        weight: '600',
        spacingPx: 0.4,
        transformUpper: false,
        italic: false,
      };
  }
}

/**
 * Wraps child markup in nested <g> nodes for each requested filter ID so
 * two `filter="..."` attributes are NEVER emitted on the same XML element.
 */
function wrapWithNestedFilters(innerSvg: string, filterIds: string[]): string {
  return filterIds.reduceRight(
    (acc, fid) => (fid ? `<g filter="url(#${fid})">${acc}</g>` : acc),
    innerSvg
  );
}

interface TileRenderResult {
  clipDef: string;
  markup: string;
}

function renderTileRect(
  clipId: string,
  src: string | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
  fallbackShade: string,
  extraTransform = ''
): TileRenderResult {
  const safeSrc = src && src.startsWith('data:image/') ? escapeXml(src) : '';
  const body = safeSrc
    ? `<image href="${safeSrc}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})"/>`
    : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fallbackShade}"/>
       <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="url(#tileSheen)" opacity="0.35"/>`;
  return {
    clipDef: `<clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/></clipPath>`,
    markup: `<g${extraTransform ? ` transform="${extraTransform}"` : ''}>${body}</g>`,
  };
}

function collectTiles(tiles: TileRenderResult[]): { defs: string[]; body: string } {
  return {
    defs: tiles.map((t) => t.clipDef),
    body: tiles.map((t) => t.markup).join('\n'),
  };
}

function renderEditorialComposition(
  templateId: CoverEditorialTemplateId,
  photos: string[],
  selectedPhotoIndex: number,
  filter: CoverDesignBackground,
  c1: string,
  c2: string,
  _c3: string,
  tiltAngle: number,
  gap: number,
  blurAmount: number,
  tintOpacity: number
): { defs: string[]; body: string } {
  const safePhotos = photos.filter((u) => typeof u === 'string' && u.startsWith('data:image/'));
  const rotatedPhotos =
    safePhotos.length > 0
      ? safePhotos.map((_, i) => safePhotos[(i + selectedPhotoIndex) % safePhotos.length]!)
      : [];
  const pickAt = (idx: number): string | undefined =>
    rotatedPhotos.length > 0 ? rotatedPhotos[idx % rotatedPhotos.length] : undefined;

  const activeGradeId =
    filter.filterKind === 'mono'
      ? 'monoFilter'
      : filter.filterKind === 'duotone'
        ? 'duotoneFilter'
        : filter.filterKind === 'warm'
          ? 'warmFilmFilter'
          : filter.filterKind === 'cinema'
            ? 'cinemaFilter'
            : '';

  const darkTones = ['#141418', '#1A1A20', '#121216', '#1F1F26', '#17171C', '#1D1D24'];
  const hazeAlpha = Math.max(0.05, Math.min(0.86, tintOpacity / 100));
  const heroPhoto = pickAt(0);
  const secondPhoto = pickAt(1) ?? heroPhoto;
  const thirdPhoto = pickAt(2) ?? heroPhoto;

  // --- COLLAGE ---
  if (templateId === 'daily-mix-9') {
    const cellSize = Math.round((680 - gap * 2) / 3);
    const step = cellSize + gap;
    const startX = Math.round(300 - (cellSize * 3 + gap * 2) / 2);
    const tileObjs: TileRenderResult[] = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const idx = row * 3 + col;
        const tx = startX + col * step;
        const ty = startX + row * step;
        tileObjs.push(
          renderTileRect(
            `dm9-${idx}`,
            pickAt(idx),
            tx,
            ty,
            cellSize,
            cellSize,
            12,
            darkTones[idx % darkTones.length]!
          )
        );
      }
    }
    const collected = collectTiles(tileObjs);
    return {
      defs: collected.defs,
      body: `
        <rect width="600" height="600" fill="#07070A"/>
        ${wrapWithNestedFilters(
          `<g transform="rotate(${tiltAngle} 300 300) scale(1.06)" transform-origin="300 300">${collected.body}</g>`,
          [activeGradeId]
        )}
        <rect width="600" height="600" fill="${c1}" fill-opacity="${(hazeAlpha * 0.45).toFixed(2)}"/>
        <rect width="600" height="600" fill="url(#centerScrim)"/>
      `,
    };
  }

  if (templateId === 'bento-hero') {
    const g = Math.max(6, gap);
    const leftW = Math.round(600 * 0.58);
    const topH = Math.round(600 * 0.62);
    const rightW = 600 - leftW - g;
    const rTileH = Math.round((topH - g) / 2);
    const botH = 600 - topH - g;
    const bTileW = Math.round((600 - g) / 2);
    const collected = collectTiles([
      renderTileRect('bento-0', heroPhoto, 0, 0, leftW, topH, 10, '#18181D'),
      renderTileRect('bento-1', secondPhoto, leftW + g, 0, rightW, rTileH, 10, '#1D1D23'),
      renderTileRect(
        'bento-2',
        thirdPhoto,
        leftW + g,
        rTileH + g,
        rightW,
        topH - rTileH - g,
        10,
        '#16161B'
      ),
      renderTileRect('bento-3', pickAt(3), 0, topH + g, bTileW, botH, 10, '#1B1B21'),
      renderTileRect(
        'bento-4',
        pickAt(4),
        bTileW + g,
        topH + g,
        600 - bTileW - g,
        botH,
        10,
        '#14141A'
      ),
    ]);
    return {
      defs: collected.defs,
      body: `
        <rect width="600" height="600" fill="#070709"/>
        ${wrapWithNestedFilters(collected.body, [activeGradeId])}
        <rect width="600" height="600" fill="url(#bottomScrim)"/>
      `,
    };
  }

  if (templateId === 'mosaic-2x2') {
    const g = Math.max(4, gap);
    const pad = 16;
    const tile = Math.round((600 - pad * 2 - g) / 2);
    const collected = collectTiles([
      renderTileRect('m2-0', heroPhoto, pad, pad, tile, tile, 14, '#1B1B22'),
      renderTileRect('m2-1', secondPhoto, pad + tile + g, pad, tile, tile, 14, '#16161C'),
      renderTileRect('m2-2', thirdPhoto, pad, pad + tile + g, tile, tile, 14, '#1F1F27'),
      renderTileRect('m2-3', pickAt(3), pad + tile + g, pad + tile + g, tile, tile, 14, '#141419'),
    ]);
    return {
      defs: collected.defs,
      body: `
        <rect width="600" height="600" fill="#08080B"/>
        ${wrapWithNestedFilters(
          `<g transform="rotate(${tiltAngle} 300 300)">${collected.body}</g>`,
          [activeGradeId]
        )}
        <rect width="600" height="600" fill="${c1}" fill-opacity="${(hazeAlpha * 0.4).toFixed(2)}"/>
        <rect width="600" height="600" fill="url(#centerScrim)"/>
      `,
    };
  }

  if (templateId === 'cinema-strips') {
    const g = Math.max(8, gap);
    const padX = 24;
    const stripW = Math.round((600 - padX * 2 - g * 2) / 3);
    const collected = collectTiles([
      renderTileRect('strip-0', heroPhoto, padX, 16, stripW, 568, 12, '#1A1A20'),
      renderTileRect('strip-1', secondPhoto, padX + stripW + g, 16, stripW, 568, 12, '#141418'),
      renderTileRect(
        'strip-2',
        thirdPhoto,
        padX + (stripW + g) * 2,
        16,
        stripW,
        568,
        12,
        '#1E1E24'
      ),
    ]);
    return {
      defs: collected.defs,
      body: `
        <rect width="600" height="600" fill="#070709"/>
        ${wrapWithNestedFilters(
          `<g transform="rotate(${tiltAngle} 300 300) scale(1.08)" transform-origin="300 300">${collected.body}</g>`,
          [activeGradeId]
        )}
        <rect width="600" height="600" fill="url(#centerScrim)"/>
      `,
    };
  }

  // --- BLUR Y LUZ ---
  if (templateId === 'dream-blur') {
    const blurSd = Math.max(10, blurAmount);
    const back = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-50" y="-50" width="700" height="700" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="${c2}"/>`;
    const card = renderTileRect('drm-card', heroPhoto, 162, 108, 276, 276, 20, '#1B1B22');
    return {
      defs: [
        `<filter id="dreamBgBlur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${blurSd}"/></filter>`,
        `<filter id="dreamCardShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="18" stdDeviation="20" flood-color="#000" flood-opacity="0.62"/></filter>`,
        card.clipDef,
      ],
      body: `
        <rect width="600" height="600" fill="${c1}"/>
        ${wrapWithNestedFilters(back, ['dreamBgBlur', activeGradeId])}
        <rect width="600" height="600" fill="${c1}" fill-opacity="${(hazeAlpha * 0.55).toFixed(2)}"/>
        ${wrapWithNestedFilters(
          `<g transform="rotate(${Math.round(tiltAngle * 0.35)} 300 246)">
             ${card.markup}
             <rect x="162" y="108" width="276" height="276" rx="20" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.5"/>
           </g>`,
          ['dreamCardShadow', activeGradeId]
        )}
        <rect width="600" height="600" fill="url(#bottomScrim)"/>
      `,
    };
  }

  if (templateId === 'motion-blur') {
    const blurX = Math.max(12, blurAmount + 6);
    const back = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-60" y="-30" width="720" height="660" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="${c2}"/>`;
    return {
      defs: [
        `<filter id="motionHorizBlur" x="-20%" y="-15%" width="140%" height="130%"><feGaussianBlur stdDeviation="${blurX} 2.2"/></filter>`,
      ],
      body: `
        <rect width="600" height="600" fill="${c1}"/>
        ${wrapWithNestedFilters(back, ['motionHorizBlur', activeGradeId])}
        <rect width="600" height="600" fill="${c1}" fill-opacity="${(hazeAlpha * 0.34).toFixed(2)}"/>
        <rect width="600" height="600" fill="url(#centerScrim)"/>
        <line x1="48" y1="64" x2="552" y2="64" stroke="rgba(255,255,255,0.2)" stroke-width="1.2"/>
        <line x1="48" y1="536" x2="552" y2="536" stroke="rgba(255,255,255,0.2)" stroke-width="1.2"/>
      `,
    };
  }

  if (templateId === 'prism-glass') {
    const fluteCount = 12;
    const fluteW = 600 / fluteCount;
    const blurSd = Math.max(3, Math.min(12, blurAmount));
    const sliceDefs: string[] = [
      `<filter id="prismBlur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${blurSd}"/></filter>`,
      `<linearGradient id="fluteSheenGrad" x1="0" y1="0" x2="1" y2="0">
         <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.28"/>
         <stop offset="48%" stop-color="#FFFFFF" stop-opacity="0"/>
         <stop offset="100%" stop-color="#000000" stop-opacity="0.34"/>
       </linearGradient>`,
    ];
    const slices: string[] = [];
    for (let i = 0; i < fluteCount; i++) {
      const fx = Math.round(i * fluteW);
      const fw = Math.ceil(fluteW) + 1;
      const offsetShift = (i % 2 === 0 ? -8 : 8) + Math.round(Math.sin(i * 0.85) * 6);
      const src = i % 3 === 0 ? secondPhoto : heroPhoto;
      sliceDefs.push(`<clipPath id="flute-${i}"><rect x="${fx}" y="0" width="${fw}" height="600"/></clipPath>`);
      slices.push(
        `<g clip-path="url(#flute-${i})">
           ${
             src
               ? `<image href="${escapeXml(src)}" x="${offsetShift}" y="-16" width="620" height="632" preserveAspectRatio="xMidYMid slice"/>`
               : `<rect x="${fx}" y="0" width="${fw}" height="600" fill="${i % 2 === 0 ? c2 : c1}"/>`
           }
           <rect x="${fx}" y="0" width="${fw}" height="600" fill="url(#fluteSheenGrad)" opacity="${i % 2 === 0 ? '0.4' : '0.24'}"/>
         </g>`
      );
    }
    return {
      defs: sliceDefs,
      body: `
        <rect width="600" height="600" fill="${c1}"/>
        ${wrapWithNestedFilters(slices.join('\n'), ['prismBlur', activeGradeId])}
        <rect width="600" height="600" fill="url(#centerScrim)"/>
      `,
    };
  }

  if (templateId === 'halo-bloom') {
    const blurSd = Math.max(10, blurAmount);
    const back = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="${c2}"/>`;
    const frameTile = renderTileRect('halo-0', heroPhoto, 160, 88, 280, 280, 18, '#1B1B22');
    return {
      defs: [
        `<filter id="haloBloomBlur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${blurSd}"/></filter>`,
        `<filter id="haloBoxShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="18" stdDeviation="20" flood-color="#000" flood-opacity="0.65"/></filter>`,
        frameTile.clipDef,
      ],
      body: `
        <rect width="600" height="600" fill="${c1}"/>
        ${wrapWithNestedFilters(back, ['haloBloomBlur', activeGradeId])}
        <rect width="600" height="600" fill="${c1}" fill-opacity="${(hazeAlpha * 0.48).toFixed(2)}"/>
        ${wrapWithNestedFilters(
          `<g>
             ${frameTile.markup}
             <rect x="160" y="88" width="280" height="280" rx="18" fill="none" stroke="rgba(255,255,255,0.34)" stroke-width="1.6"/>
           </g>`,
          ['haloBoxShadow', activeGradeId]
        )}
        <rect width="600" height="600" fill="url(#bottomScrim)"/>
      `,
    };
  }

  // --- PINTURA E INK ---
  if (templateId === 'oil-paint') {
    const heroLayer = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-18" y="-18" width="636" height="636" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="${c2}"/>`;
    return {
      defs: [
        `<filter id="oilImpasto" x="-8%" y="-8%" width="116%" height="116%">
           <feTurbulence type="turbulence" baseFrequency="0.02" numOctaves="3" seed="11" result="brush"/>
           <feDisplacementMap in="SourceGraphic" in2="brush" scale="9" xChannelSelector="R" yChannelSelector="G"/>
         </filter>`,
      ],
      body: `
        <rect width="600" height="600" fill="${c1}"/>
        ${wrapWithNestedFilters(heroLayer, ['oilImpasto', activeGradeId])}
        <rect width="600" height="600" fill="url(#bottomScrim)"/>
      `,
    };
  }

  if (templateId === 'ink-bleed') {
    const matBg = filter.isLight ? c1 : '#F3EFE6';
    const card = renderTileRect('ink-card', heroPhoto, 64, 58, 472, 396, 12, '#1C1C22');
    return {
      defs: [
        `<filter id="inkPaperBleed" x="-8%" y="-8%" width="116%" height="116%">
           <feTurbulence type="fractalNoise" baseFrequency="0.036" numOctaves="3" seed="5" result="inkNoise"/>
           <feDisplacementMap in="SourceGraphic" in2="inkNoise" scale="5" xChannelSelector="R" yChannelSelector="B"/>
         </filter>`,
        card.clipDef,
      ],
      body: `
        <rect width="600" height="600" fill="${matBg}"/>
        ${wrapWithNestedFilters(
          `<g transform="rotate(${tiltAngle} 300 256)">${card.markup}</g>`,
          ['inkPaperBleed', activeGradeId || 'monoFilter']
        )}
        <rect width="600" height="600" fill="${matBg}" fill-opacity="${(hazeAlpha * 0.28).toFixed(2)}"/>
      `,
    };
  }

  if (templateId === 'watercolor-wash') {
    const washBg = filter.isLight ? c1 : '#F3EEE4';
    const leftWash = renderTileRect('wc-1', heroPhoto, 48, 52, 340, 340, 22, '#2B2926');
    const rightWash = renderTileRect('wc-2', secondPhoto, 224, 152, 328, 328, 22, '#3C3935');
    return {
      defs: [
        `<filter id="watercolorDiffuse" x="-10%" y="-10%" width="120%" height="120%">
           <feGaussianBlur stdDeviation="${Math.max(2, Math.min(7, blurAmount))}" result="softWash"/>
           <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="7" result="waterRipple"/>
           <feDisplacementMap in="softWash" in2="waterRipple" scale="8" xChannelSelector="R" yChannelSelector="G"/>
         </filter>`,
        leftWash.clipDef,
        rightWash.clipDef,
      ],
      body: `
        <rect width="600" height="600" fill="${washBg}"/>
        ${wrapWithNestedFilters(
          `<g opacity="0.92">${leftWash.markup}</g>
           <g opacity="0.72">${rightWash.markup}</g>`,
          ['watercolorDiffuse', activeGradeId]
        )}
      `,
    };
  }

  if (templateId === 'halftone-zine') {
    const zineCard = renderTileRect('zine-card', heroPhoto, 96, 58, 408, 384, 8, '#1C1C22');
    return {
      defs: [
        `<filter id="zineShadow" x="-12%" y="-12%" width="128%" height="128%">
           <feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity="0.65"/>
         </filter>`,
        zineCard.clipDef,
      ],
      body: `
        <rect width="600" height="600" fill="${c1}"/>
        ${wrapWithNestedFilters(
          `<g transform="rotate(${tiltAngle} 300 250)">
             ${zineCard.markup}
             <rect x="96" y="58" width="408" height="384" rx="8" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
           </g>`,
          ['zineShadow', activeGradeId || 'monoFilter']
        )}
        <rect width="600" height="600" fill="url(#bottomScrim)"/>
      `,
    };
  }

  // --- EDITORIAL ---
  if (templateId === 'gallery-multi') {
    const matBg = filter.isLight ? c1 : '#101014';
    const g = Math.max(6, gap);
    const frameX = 44;
    const frameY = 178;
    const frameW = 512;
    const frameH = 378;
    const leftW = Math.round(frameW * 0.57);
    const rightW = frameW - leftW - g;
    const rightX = frameX + leftW + g;
    const smallH = Math.round((frameH - g * 2) / 3);
    const ruleStroke = filter.isLight ? 'rgba(20,18,16,0.16)' : 'rgba(255,255,255,0.14)';
    const collected = collectTiles([
      renderTileRect('gal-0', heroPhoto, frameX, frameY, leftW, frameH, 14, '#242220'),
      renderTileRect('gal-1', secondPhoto, rightX, frameY, rightW, smallH, 11, '#2C2926'),
      renderTileRect(
        'gal-2',
        thirdPhoto,
        rightX,
        frameY + smallH + g,
        rightW,
        smallH,
        11,
        '#211F1D'
      ),
      renderTileRect(
        'gal-3',
        pickAt(3),
        rightX,
        frameY + (smallH + g) * 2,
        rightW,
        frameH - (smallH + g) * 2,
        11,
        '#2A2724'
      ),
    ]);
    return {
      defs: collected.defs,
      body: `
        <rect width="600" height="600" fill="${matBg}"/>
        <line x1="44" y1="154" x2="556" y2="154" stroke="${ruleStroke}" stroke-width="1.5"/>
        ${wrapWithNestedFilters(collected.body, [activeGradeId])}
      `,
    };
  }

  if (templateId === 'hero-frame') {
    const blurId = Math.max(8, blurAmount);
    const backdrop = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="#0C0C11"/>`;
    const heroCard = renderTileRect('hf-0', heroPhoto, 140, 88, 320, 320, 16, '#1E1E24');
    return {
      defs: [
        `<filter id="heroBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurId}"/></filter>`,
        `<filter id="heroShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="18" stdDeviation="18" flood-color="#000" flood-opacity="0.72"/></filter>`,
        heroCard.clipDef,
      ],
      body: `
        <rect width="600" height="600" fill="${c1}"/>
        ${wrapWithNestedFilters(backdrop, ['heroBlur'])}
        <rect width="600" height="600" fill="${c1}" fill-opacity="${Math.min(0.84, 0.35 + hazeAlpha * 0.45).toFixed(2)}"/>
        ${wrapWithNestedFilters(
          `<g>
             ${heroCard.markup}
             <rect x="140" y="88" width="320" height="320" rx="16" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="1.5"/>
           </g>`,
          ['heroShadow', activeGradeId]
        )}
        <rect width="600" height="600" fill="url(#bottomScrim)"/>
      `,
    };
  }

  if (templateId === 'magazine-cover') {
    const full = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="0" y="0" width="600" height="600" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="${c2}"/>`;
    return {
      defs: [],
      body: `
        <rect width="600" height="600" fill="${c1}"/>
        ${wrapWithNestedFilters(full, [activeGradeId])}
        <rect width="600" height="600" fill="${c1}" fill-opacity="${(hazeAlpha * 0.35).toFixed(2)}"/>
        <rect width="600" height="600" fill="url(#bottomScrim)"/>
      `,
    };
  }

  if (templateId === 'split-duet') {
    const halfGap = Math.max(0, Math.round(gap / 2));
    const blurSd = Math.max(6, blurAmount);
    const leftTile = renderTileRect('duet-l', heroPhoto, 0, 0, 300 - halfGap, 600, 0, '#18181D');
    const rightTile = renderTileRect(
      'duet-r',
      secondPhoto,
      300 + halfGap,
      0,
      300 - halfGap,
      600,
      0,
      '#14141A'
    );
    return {
      defs: [
        `<filter id="duetBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurSd}"/></filter>`,
        leftTile.clipDef,
        rightTile.clipDef,
      ],
      body: `
        <rect width="600" height="600" fill="${c1}"/>
        ${wrapWithNestedFilters(leftTile.markup, [activeGradeId])}
        ${wrapWithNestedFilters(rightTile.markup, ['duetBlur', activeGradeId])}
        <rect width="600" height="600" fill="url(#bottomScrim)"/>
      `,
    };
  }

  // --- ANALÓGICO ---
  if (templateId === 'vinyl-real') {
    const blurId = Math.max(4, blurAmount);
    const backdrop = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="#121217"/>`;
    const labelTile = renderTileRect('vinyl-lbl', secondPhoto, -56, -56, 112, 112, 56, c2);
    const sleeveTile = renderTileRect('vinyl-sleeve', heroPhoto, 52, 92, 316, 316, 14, '#1B1B22');

    return {
      defs: [
        `<filter id="customBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurId}"/></filter>`,
        `<filter id="sleeveDrop" x="-15%" y="-15%" width="140%" height="140%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity="0.68"/></filter>`,
        labelTile.clipDef,
        sleeveTile.clipDef,
      ],
      body: `
        <rect width="600" height="600" fill="${c1}"/>
        ${wrapWithNestedFilters(backdrop, ['customBlur'])}
        <rect width="600" height="600" fill="#07070A" fill-opacity="${Math.min(0.84, 0.42 + hazeAlpha * 0.45).toFixed(2)}"/>
        <g transform="translate(396, 250)" filter="url(#sleeveDrop)">
          <circle r="158" fill="#0B0B0E"/>
          <circle r="157" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1.2"/>
          <circle r="138" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
          <circle r="118" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
          <circle r="98" fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="1"/>
          <circle r="78" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
          ${labelTile.markup}
          <circle r="12" fill="#0A0A0D"/>
        </g>
        ${wrapWithNestedFilters(
          `<g>
             ${sleeveTile.markup}
             <rect x="52" y="92" width="316" height="316" rx="14" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1.5"/>
           </g>`,
          ['sleeveDrop', activeGradeId]
        )}
        <rect width="600" height="600" fill="url(#bottomScrim)"/>
      `,
    };
  }

  if (templateId === 'polaroid-fan') {
    const blurId = Math.max(6, blurAmount);
    const backdrop = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="#101015"/>`;
    const cardFrameBg = '#F4F1EA';
    const pol1 = renderTileRect('pol-1', secondPhoto, -88, -100, 176, 176, 5, '#27272D');
    const pol2 = renderTileRect('pol-2', thirdPhoto, -88, -100, 176, 176, 5, '#222228');
    const pol0 = renderTileRect('pol-0', heroPhoto, -96, -108, 192, 192, 5, '#1D1D24');
    return {
      defs: [
        `<filter id="polaroidBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurId}"/></filter>`,
        `<filter id="polaroidShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="14" stdDeviation="15" flood-color="#000" flood-opacity="0.62"/></filter>`,
        pol1.clipDef,
        pol2.clipDef,
        pol0.clipDef,
      ],
      body: `
        <rect width="600" height="600" fill="${c1}"/>
        ${wrapWithNestedFilters(backdrop, ['polaroidBlur'])}
        <rect width="600" height="600" fill="${c1}" fill-opacity="${Math.min(0.84, 0.38 + hazeAlpha * 0.45).toFixed(2)}"/>
        <g transform="translate(152, 232) rotate(-13)" filter="url(#polaroidShadow)">
          <rect x="-102" y="-114" width="204" height="234" rx="10" fill="${cardFrameBg}"/>
          ${wrapWithNestedFilters(pol1.markup, [activeGradeId])}
        </g>
        <g transform="translate(446, 236) rotate(12)" filter="url(#polaroidShadow)">
          <rect x="-102" y="-114" width="204" height="234" rx="10" fill="${cardFrameBg}"/>
          ${wrapWithNestedFilters(pol2.markup, [activeGradeId])}
        </g>
        <g transform="translate(300, 218) rotate(${Math.round(tiltAngle * 0.3)})" filter="url(#polaroidShadow)">
          <rect x="-112" y="-124" width="224" height="254" rx="11" fill="${cardFrameBg}"/>
          ${wrapWithNestedFilters(pol0.markup, [activeGradeId])}
        </g>
        <rect width="600" height="600" fill="url(#bottomScrim)"/>
      `,
    };
  }

  if (templateId === 'contact-35mm') {
    const g = Math.max(8, gap);
    const marginX = 36;
    const topY = 98;
    const tileW = Math.round((600 - marginX * 2 - g * 2) / 3);
    const tileH = 154;
    const defs: string[] = [];
    const frames: string[] = [];
    const sprockets: string[] = [];
    for (let s = 0; s < 15; s++) {
      const sx = 24 + s * 38;
      sprockets.push(
        `<rect x="${sx}" y="22" width="18" height="12" rx="3" fill="rgba(255,255,255,0.16)"/>`,
        `<rect x="${sx}" y="566" width="18" height="12" rx="3" fill="rgba(255,255,255,0.16)"/>`
      );
    }
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        const i = r * 3 + c;
        const fx = marginX + c * (tileW + g);
        const fy = topY + r * (tileH + g + 16);
        const tile = renderTileRect(`c35-${i}`, pickAt(i), fx, fy, tileW, tileH, 6, darkTones[i]!);
        defs.push(tile.clipDef);
        frames.push(`
          ${wrapWithNestedFilters(tile.markup, [activeGradeId])}
          <text x="${fx + 2}" y="${fy + tileH + 12}" font-family="${MONO_TECH_STACK}" font-size="10" font-weight="700" fill="rgba(255,255,255,0.45)">0${i + 1}A</text>
        `);
      }
    }
    return {
      defs,
      body: `
        <rect width="600" height="600" fill="#09090C"/>
        ${sprockets.join('\n')}
        ${frames.join('\n')}
        <rect width="600" height="600" fill="url(#bottomScrim)"/>
      `,
    };
  }

  // CASSETTE TAPE (Cinta Vintage)
  const blurTape = Math.max(8, blurAmount);
  const bgTape = heroPhoto
    ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect width="600" height="600" fill="${c2}"/>`;
  const tape0 = renderTileRect('tape-0', heroPhoto, 92, 134, 416, 174, 12, '#222229');
  const tape1 = renderTileRect('tape-1', secondPhoto, 250, 198, 100, 44, 6, c2);
  return {
    defs: [
      `<filter id="tapeBgBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurTape}"/></filter>`,
      `<filter id="tapeShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="16" stdDeviation="16" flood-color="#000" flood-opacity="0.7"/></filter>`,
      tape0.clipDef,
      tape1.clipDef,
    ],
    body: `
      <rect width="600" height="600" fill="${c1}"/>
      ${wrapWithNestedFilters(bgTape, ['tapeBgBlur', activeGradeId])}
      <rect width="600" height="600" fill="${c1}" fill-opacity="${Math.min(0.84, 0.4 + hazeAlpha * 0.45).toFixed(2)}"/>
      <g filter="url(#tapeShadow)">
        <rect x="64" y="108" width="472" height="304" rx="22" fill="#141419" stroke="rgba(255,255,255,0.2)" stroke-width="2"/>
        ${wrapWithNestedFilters(
          `<g>
             ${tape0.markup}
             <rect x="172" y="184" width="256" height="72" rx="36" fill="#0D0D11" stroke="rgba(255,255,255,0.16)" stroke-width="1.5"/>
             ${tape1.markup}
             <circle cx="212" cy="220" r="24" fill="#1A1A22" stroke="rgba(255,255,255,0.4)" stroke-width="2"/>
             <circle cx="388" cy="220" r="24" fill="#1A1A22" stroke="rgba(255,255,255,0.4)" stroke-width="2"/>
             <circle cx="212" cy="220" r="8" fill="#0A0A0D"/>
             <circle cx="388" cy="220" r="8" fill="#0A0A0D"/>
           </g>`,
          [activeGradeId]
        )}
        <polygon points="154,412 178,342 422,342 446,412" fill="#1A1A22" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
        <circle cx="220" cy="382" r="7" fill="#09090C"/>
        <circle cx="380" cy="382" r="7" fill="#09090C"/>
      </g>
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `,
  };
}

export function buildDesignedPlaylistCoverDataUrl(config: PlaylistCoverDesignConfig): string {
  const templateId = resolveTemplateId(config);
  const preset =
    COVER_EDITORIAL_PRESETS.find((p) => p.id === templateId) ?? COVER_EDITORIAL_PRESETS[0]!;

  const filterSpec =
    COVER_PHOTO_FILTERS.find((f) => f.id === (config.filterId || config.bgId)) ??
    COVER_PHOTO_FILTERS.find((f) => f.id === preset.defaultFilterId) ??
    COVER_PHOTO_FILTERS[0]!;

  const c2 = config.customColor1 || filterSpec.c2;
  const c3 = config.customColor2 || filterSpec.c3;
  const c1 = config.customColor1 ? mixHex(config.customColor1, '#07070B', 0.65) : filterSpec.c1;

  const isLightPaper = Boolean(filterSpec.isLight && !config.customColor1);
  const textColor = config.textColor || (isLightPaper ? '#141210' : filterSpec.text);
  const mutedColor = isLightPaper ? 'rgba(20,18,16,0.72)' : 'rgba(255,255,255,0.8)';

  const font = resolveFontAttrs(config.fontId ?? preset.defaultFontId);
  const textAlign: CoverDesignTextAlign = config.textAlign ?? preset.defaultAlign;
  const tiltAngle = config.tiltAngle ?? preset.defaultTilt;
  const gap = config.photoGap ?? preset.defaultGap;
  const blurAmount = config.blurAmount ?? preset.defaultBlur;
  const tintOpacity = config.tintOpacity ?? preset.defaultTint;
  const paintAmount = Math.max(0, Math.min(100, config.paintAmount ?? preset.defaultPaint ?? 0));
  const inkBleedAmount = Math.max(
    0,
    Math.min(100, config.inkBleedAmount ?? preset.defaultInkBleed ?? 0)
  );
  const grainEnabled = config.grainEnabled ?? preset.defaultGrain;

  const studioSpec: PhotoStudioEffectSpec = {
    exposure: config.exposure ?? preset.defaultExposure ?? 0,
    contrast: config.contrast ?? preset.defaultContrast ?? 100,
    saturation: config.saturation ?? preset.defaultSaturation ?? 100,
    warmth: config.warmth ?? preset.defaultWarmth ?? 0,
    vignette: config.vignette ?? preset.defaultVignette ?? 22,
    bloomAmount: config.bloomAmount ?? preset.defaultBloom ?? 0,
    lightLeak: config.lightLeak ?? preset.defaultLightLeak ?? 'none',
    frameStyle: config.frameStyle ?? preset.defaultFrameStyle ?? 'none',
  };
  const studioFx = buildPhotoStudioDefsAndOverlays('cv', studioSpec, 600, 600, isLightPaper, c3);

  const scaleFactor = Math.max(0.7, Math.min(1.4, config.titleScale ?? 1));
  const letterSpacing = `${(font.spacingPx + (config.letterSpacingDelta ?? 0)).toFixed(1)}px`;

  const rawTitle = font.transformUpper ? config.title.toUpperCase() : config.title;
  const lines = wrapCoverTitleLines(rawTitle, scaleFactor > 1.15 ? 10 : 12);
  const baseFontSize = lines.length === 1 ? 78 : lines.length === 2 ? 66 : 54;
  const fontSize = Math.round(baseFontSize * scaleFactor);
  const lineHeight = Math.round(fontSize * 1.06);

  const hasCustomPosition =
    typeof config.textX === 'number' || typeof config.textY === 'number';
  const isCentered = hasCustomPosition || textAlign === 'center';
  const isTop = !hasCustomPosition && (textAlign === 'top-left' || templateId === 'gallery-multi');

  const xPos = hasCustomPosition ? Math.round((config.textX ?? 0.5) * 600) : isCentered ? 300 : 44;
  const anchorAttr = isCentered ? ' text-anchor="middle"' : '';

  const blockHeight = lines.length * lineHeight;
  let startY = 532 - (lines.length - 1) * lineHeight;
  if (hasCustomPosition) {
    const centerY = Math.round((config.textY ?? 0.5) * 600);
    startY = Math.round(centerY - blockHeight / 2 + fontSize * 0.78);
  } else if (isCentered) {
    startY = Math.round(308 - blockHeight / 2 + fontSize * 0.8);
  } else if (isTop) {
    startY = templateId === 'gallery-multi' ? 92 : 84;
  }

  const extrudeHighlight = config.accentTextColor || (lines.length >= 2 ? c3 : textColor);
  const extrudeShadow = isLightPaper ? 'rgba(20,18,16,0.22)' : '#09090D';

  const renderTextBlock = (line: string, y: number, idx: number): string => {
    const lineText = escapeXml(line);
    const lineFill =
      font.canonicalId === 'bubble3d' && lines.length >= 2 && idx === lines.length - 1
        ? extrudeHighlight
        : textColor;
    const common = `x="${xPos}" y="${y}"${anchorAttr} font-family="${escapeXml(font.family)}" font-size="${fontSize}" font-weight="${font.weight}" font-style="${font.italic ? 'italic' : 'normal'}" letter-spacing="${letterSpacing}"`;

    if (font.canonicalId === 'bubble3d') {
      return `
        <text ${common} dx="0" dy="4" fill="${extrudeShadow}" fill-opacity="0.72">${lineText}</text>
        <g filter="url(#textDrop)"><text ${common} fill="${lineFill}">${lineText}</text></g>
      `;
    }
    if (font.canonicalId === 'inkbleed') {
      return `
        <g filter="url(#inkBleedTextFilter)">
          <text ${common} fill="${lineFill}">${lineText}</text>
        </g>
      `;
    }
    if (font.canonicalId === 'chrome') {
      return `
        <g filter="url(#textDrop)">
          <text ${common} fill="url(#chromeMetalGrad)" stroke="rgba(255,255,255,0.45)" stroke-width="0.9">${lineText}</text>
        </g>
      `;
    }
    if (font.canonicalId === 'sticker') {
      const stickerOutline = isLightPaper ? '#FFFFFF' : '#F8FAFC';
      const innerTextColor = config.accentTextColor || '#111116';
      return `
        <g filter="url(#textDrop)">
          <text ${common} fill="${innerTextColor}" stroke="${stickerOutline}" stroke-width="9" stroke-linejoin="round" paint-order="stroke fill">${lineText}</text>
        </g>
      `;
    }
    if (font.canonicalId === 'neon') {
      const glowHue = config.accentTextColor || c3 || '#38BDF8';
      return `
        <g filter="url(#neonGlowFilter)">
          <text ${common} fill="${glowHue}" fill-opacity="0.75">${lineText}</text>
        </g>
        <text ${common} fill="#FFFFFF">${lineText}</text>
      `;
    }
    if (font.canonicalId === 'glitch') {
      const echoHue = config.accentTextColor || c3 || '#E4E4E7';
      return `
        <text ${common} dx="-2.5" dy="0" fill="${echoHue}" fill-opacity="0.42">${lineText}</text>
        <g filter="url(#textDrop)"><text ${common} fill="${textColor}">${lineText}</text></g>
      `;
    }
    if (font.canonicalId === 'stencil') {
      return `<g filter="url(#textDrop)"><text ${common} fill="${lineFill}">${lineText}</text></g>`;
    }
    if (font.canonicalId === 'outline') {
      return `
        <g filter="url(#textDrop)">
          <text ${common} fill="rgba(255,255,255,0.06)" stroke="${textColor}" stroke-width="2.2" stroke-linejoin="round">${lineText}</text>
        </g>
      `;
    }
    if (font.canonicalId === 'mono') {
      const monoTextColor = config.textColor || textColor;
      return `
        <g filter="url(#textDrop)">
          <text ${common} fill="${monoTextColor}">${lineText}</text>
        </g>
      `;
    }
    if (font.canonicalId === 'brutalist') {
      return `
        <text ${common} dx="2" dy="3" fill="${extrudeHighlight}" fill-opacity="0.5">${lineText}</text>
        <g filter="url(#textDrop)"><text ${common} fill="${textColor}">${lineText}</text></g>
      `;
    }
    return `<g filter="url(#textDrop)"><text ${common} fill="${textColor}">${lineText}</text></g>`;
  };

  const textLinesSvg = lines
    .map((line, idx) => renderTextBlock(line, startY + idx * lineHeight, idx))
    .join('\n  ');

  const subtitleClean = (config.subtitle ?? '').trim();
  const subtitleY = isTop
    ? startY + (lines.length - 1) * lineHeight + 34
    : isCentered
      ? startY + (lines.length - 1) * lineHeight + 38
      : startY + (lines.length - 1) * lineHeight + 32;

  const subtitleSvg = subtitleClean
    ? `<text x="${xPos}" y="${Math.min(576, subtitleY)}"${anchorAttr} font-family="${escapeXml(SANS_DISPLAY_STACK)}" font-size="21" font-weight="600" letter-spacing="0.3px" fill="${mutedColor}">${escapeXml(subtitleClean.slice(0, 44))}</text>`
    : '';

  const textCenterY = Math.round(startY + ((lines.length - 1) * lineHeight) / 2);
  const rotation = config.textRotation ?? 0;
  const wrappedTextGroup =
    rotation !== 0
      ? `<g transform="rotate(${rotation} ${xPos} ${textCenterY})">${textLinesSvg}\n${subtitleSvg}</g>`
      : `${textLinesSvg}\n${subtitleSvg}`;

  const [r1, g1, b1] = hexToRgbTuple(c1);
  const [r2, g2, b2] = hexToRgbTuple(c2);
  const [r3, g3, b3] = hexToRgbTuple(c3);

  const compFilters: string[] = [...studioFx.gradeFilterIds];
  if (paintAmount > 0 && templateId !== 'oil-paint' && templateId !== 'watercolor-wash') {
    compFilters.push('globalPaintFilter');
  }
  if (inkBleedAmount > 0 && templateId !== 'ink-bleed') {
    compFilters.push('globalInkFilter');
  }

  const paintScale = Math.max(2, Math.min(9.5, (paintAmount / 100) * 9.5));
  const inkScale = Math.max(1.5, Math.min(5.5, (inkBleedAmount / 100) * 5.5));
  const compResult = renderEditorialComposition(
    templateId,
    config.photoDataUrls ?? [],
    config.selectedPhotoIndex ?? 0,
    filterSpec,
    c1,
    c2,
    c3,
    tiltAngle,
    gap,
    blurAmount,
    tintOpacity
  );

  const compositionMarkup = wrapWithNestedFilters(compResult.body, compFilters);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="tileSheen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#272730"/>
      <stop offset="100%" stop-color="#0E0E12"/>
    </linearGradient>
    <linearGradient id="chromeMetalGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="38%" stop-color="#E4E4E7"/>
      <stop offset="56%" stop-color="#71717A"/>
      <stop offset="78%" stop-color="#FAFAFA"/>
      <stop offset="100%" stop-color="#A1A1AA"/>
    </linearGradient>
    <radialGradient id="centerScrim" cx="50%" cy="50%" r="65%">
      <stop offset="0%" stop-color="#06060A" stop-opacity="0.48"/>
      <stop offset="68%" stop-color="#06060A" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#06060A" stop-opacity="0.68"/>
    </radialGradient>
    <linearGradient id="bottomScrim" x1="0" y1="0.28" x2="0" y2="1">
      <stop offset="0%" stop-color="${c1}" stop-opacity="0.04"/>
      <stop offset="64%" stop-color="${c1}" stop-opacity="0.44"/>
      <stop offset="100%" stop-color="${c1}" stop-opacity="0.82"/>
    </linearGradient>
    <filter id="monoFilter"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="gamma" amplitude="1.05" exponent="1.05"/><feFuncG type="gamma" amplitude="1.05" exponent="1.05"/><feFuncB type="gamma" amplitude="1.05" exponent="1.05"/></feComponentTransfer></filter>
    <filter id="warmFilmFilter"><feColorMatrix type="matrix" values="1.1 0.05 0 0 0.015  0 1.02 0 0 0.01  0 0 0.88 0 0  0 0 0 1 0"/></filter>
    <filter id="cinemaFilter"><feColorMatrix type="matrix" values="0.96 0 0 0 0  0 1.03 0.04 0 0  0.03 0.04 1.1 0 0.015  0 0 0 1 0"/></filter>
    <filter id="duotoneFilter" color-interpolation-filters="sRGB">
      <feColorMatrix type="matrix" values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 1 0"/>
      <feComponentTransfer>
        <feFuncR type="table" tableValues="${(r1 / 255).toFixed(3)} ${(r2 / 255).toFixed(3)} ${(r3 / 255).toFixed(3)}"/>
        <feFuncG type="table" tableValues="${(g1 / 255).toFixed(3)} ${(g2 / 255).toFixed(3)} ${(g3 / 255).toFixed(3)}"/>
        <feFuncB type="table" tableValues="${(b1 / 255).toFixed(3)} ${(b2 / 255).toFixed(3)} ${(b3 / 255).toFixed(3)}"/>
      </feComponentTransfer>
    </filter>
    <filter id="globalPaintFilter" x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="turbulence" baseFrequency="0.022" numOctaves="2" seed="9" result="pNoise"/>
      <feDisplacementMap in="SourceGraphic" in2="pNoise" scale="${paintScale.toFixed(1)}" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="globalInkFilter" x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="fractalNoise" baseFrequency="0.036" numOctaves="3" seed="4" result="iNoise"/>
      <feDisplacementMap in="SourceGraphic" in2="iNoise" scale="${inkScale.toFixed(1)}" xChannelSelector="R" yChannelSelector="B"/>
    </filter>
    <filter id="inkBleedTextFilter" x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="3" result="inkTextNoise"/>
      <feDisplacementMap in="SourceGraphic" in2="inkTextNoise" scale="1.6" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="neonGlowFilter" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="6.5" result="halo"/>
    </filter>
    <filter id="textDrop" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="6" stdDeviation="12" flood-color="#000000" flood-opacity="${isLightPaper ? '0.14' : '0.58'}"/>
    </filter>
    ${compResult.defs.join('\n    ')}
    ${studioFx.defs.join('\n    ')}
    ${
      grainEnabled
        ? `<filter id="editorialGrain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.055"/></feComponentTransfer></filter>`
        : ''
    }
  </defs>
  ${compositionMarkup}
  ${studioFx.overlayMarkup}
  ${grainEnabled ? '<rect width="600" height="600" filter="url(#editorialGrain)" opacity="0.54"/>' : ''}
  ${wrappedTextGroup}
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const LETTERING_COLOR_PAIRS: ReadonlyArray<{ text: string; accent: string }> = [
  { text: '#FFFFFF', accent: '#FBBF24' },
  { text: '#FFFBF2', accent: '#38BDF8' },
  { text: '#FFFFFF', accent: '#FB7185' },
  { text: '#F8FAFC', accent: '#34D399' },
  { text: '#FFFFFF', accent: '#C4B5FD' },
  { text: '#FFF7ED', accent: '#F97316' },
  { text: '#FEFCE8', accent: '#FACC15' },
];

export function randomizePlaylistCoverLettering(
  prev: PlaylistCoverDesignConfig
): PlaylistCoverDesignConfig {
  const currentNorm = normalizeFontId(prev.fontId);
  const candidates = COVER_DESIGN_FONTS.filter((f) => f.id !== currentNorm);
  const pickedFont = candidates[Math.floor(Math.random() * candidates.length)] ?? COVER_DESIGN_FONTS[0]!;
  const pickedColors =
    LETTERING_COLOR_PAIRS[Math.floor(Math.random() * LETTERING_COLOR_PAIRS.length)]!;
  const rotations = [0, 0, -3, 3, -5, 5];
  const nextRotation = rotations[Math.floor(Math.random() * rotations.length)] ?? 0;

  return {
    ...prev,
    fontId: pickedFont.id,
    textColor: pickedColors.text,
    accentTextColor: pickedColors.accent,
    textRotation: nextRotation,
    titleScale: pickedFont.id === 'editorial' || pickedFont.id === 'script' ? 1.06 : 1,
  };
}

export function randomizePlaylistCoverDesign(
  title: string,
  photoDataUrls?: string[]
): PlaylistCoverDesignConfig {
  const preset =
    COVER_EDITORIAL_PRESETS[Math.floor(Math.random() * COVER_EDITORIAL_PRESETS.length)]!;
  const filter =
    COVER_PHOTO_FILTERS[Math.floor(Math.random() * COVER_PHOTO_FILTERS.length)]!;
  const font = COVER_DESIGN_FONTS[Math.floor(Math.random() * COVER_DESIGN_FONTS.length)]!;
  const aligns: CoverDesignTextAlign[] = ['bottom-left', 'center', 'top-left'];
  const textAlign = aligns[Math.floor(Math.random() * aligns.length)]!;

  const chosenFilter = preset.id === 'gallery-multi' ? 'gallery-cream' : filter.id;
  return {
    title: title.trim() || 'Mi Playlist',
    subtitle: '',
    templateId: preset.id,
    filterId: chosenFilter,
    bgId: chosenFilter,
    photoDataUrls,
    selectedPhotoIndex:
      photoDataUrls && photoDataUrls.length > 0
        ? Math.floor(Math.random() * photoDataUrls.length)
        : 0,
    tiltAngle: preset.defaultTilt,
    photoGap: preset.defaultGap,
    blurAmount: preset.defaultBlur,
    tintOpacity: preset.defaultTint,
    paintAmount: preset.defaultPaint,
    inkBleedAmount: preset.defaultInkBleed,
    grainEnabled: preset.defaultGrain,
    exposure: preset.defaultExposure ?? 0,
    contrast: preset.defaultContrast ?? 100,
    saturation: preset.defaultSaturation ?? 100,
    warmth: preset.defaultWarmth ?? 0,
    vignette: preset.defaultVignette ?? 24,
    bloomAmount: preset.defaultBloom ?? 0,
    lightLeak: preset.defaultLightLeak ?? 'none',
    frameStyle: preset.defaultFrameStyle ?? 'none',
    fontId: font.id,
    textAlign,
    textX: undefined,
    textY: undefined,
    textRotation: 0,
    letterSpacingDelta: 0,
    titleScale: 1,
  };
}

export function samplePlaylistCoverPool(
  tracks: ReadonlyArray<{ thumbnailUrl?: string; thumbnailHighUrl?: string }>,
  count = 9,
  shuffleSeed = 0
): string[] {
  const uniqueUrls = Array.from(
    new Set(
      tracks
        .map((t) => (t.thumbnailHighUrl ?? t.thumbnailUrl ?? '').trim())
        .filter(Boolean)
    )
  );
  if (uniqueUrls.length <= count) return uniqueUrls;
  const copy = [...uniqueUrls];
  let seed = (shuffleSeed + 1) * 2654435761;
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy.slice(0, count);
}

async function loadAndEncodeSquare(
  candidateUrl: string,
  targetSize: number,
  quality: number
): Promise<string | null> {
  return await new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    const timer = setTimeout(() => resolve(null), 5500);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
        const minSide = Math.min(img.naturalWidth || targetSize, img.naturalHeight || targetSize);
        const sx = Math.max(0, Math.floor(((img.naturalWidth || minSide) - minSide) / 2));
        const sy = Math.max(0, Math.floor(((img.naturalHeight || minSide) - minSide) / 2));
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = candidateUrl;
  });
}

async function imageUrlToCompactDataUrl(
  url: string,
  targetSize = 512,
  quality = 0.86
): Promise<string | null> {
  if (!url || url.startsWith('data:image/')) return url || null;
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  try {
    const candidates = Array.from(
      new Set([upgradeCoverUrlToHd(url), url].filter((u): u is string => Boolean(u && u.trim())))
    );
    for (const candidate of candidates) {
      const encoded = await loadAndEncodeSquare(candidate, targetSize, quality);
      if (encoded) return encoded;
    }
    return null;
  } catch {
    return null;
  }
}

export async function prefetchPlaylistCoverDataUrls(
  tracks: ReadonlyArray<{ thumbnailUrl?: string; thumbnailHighUrl?: string }>,
  maxCount = 9,
  shuffleSeed = 0,
  targetSize = 512
): Promise<string[]> {
  const candidates =
    shuffleSeed === 0
      ? Array.from(
          new Set(
            tracks
              .map((t) => (t.thumbnailHighUrl ?? t.thumbnailUrl ?? '').trim())
              .filter(Boolean)
          )
        ).slice(0, maxCount * 2)
      : samplePlaylistCoverPool(tracks, maxCount * 2, shuffleSeed);

  if (candidates.length === 0) return [];
  const loaded = await Promise.all(
    candidates.map((u) => imageUrlToCompactDataUrl(u, targetSize))
  );
  return loaded.filter((u): u is string => Boolean(u)).slice(0, maxCount);
}

/**
 * Rasterizes an inline SVG cover/banner data URL into a crisp HD WebP/JPEG data URL
 * so persisted banners are razor-sharp, much lighter in storage/sync, and skip SVG filter repaints.
 */
export async function rasterizeSvgDataUrlToImage(
  svgDataUrl: string,
  width: number,
  height: number,
  quality = 0.90
): Promise<string> {
  if (
    !svgDataUrl ||
    !svgDataUrl.startsWith('data:image/svg+xml') ||
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || ''))
  ) {
    return svgDataUrl;
  }

  try {
    return await new Promise<string>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      let settled = false;
      const done = (result: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      };
      const timer = setTimeout(() => done(svgDataUrl), 2500);
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            done(svgDataUrl);
            return;
          }
          ctx.imageSmoothingEnabled = true;
          if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);
          const webp = canvas.toDataURL('image/webp', quality);
          if (webp.startsWith('data:image/webp') && webp.length > 1000) {
            done(webp);
            return;
          }
          const jpeg = canvas.toDataURL('image/jpeg', quality);
          if (jpeg.startsWith('data:image/jpeg') && jpeg.length > 1000) {
            done(jpeg);
            return;
          }
          done(svgDataUrl);
        } catch {
          done(svgDataUrl);
        }
      };
      img.onerror = () => done(svgDataUrl);
      img.src = svgDataUrl;
    });
  } catch {
    return svgDataUrl;
  }
}
