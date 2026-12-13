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

export const COVER_EDITORIAL_PRESETS = [
  // --- COLLAGE (4) ---
  {
    id: 'daily-mix-9',
    label: 'Daily Mix 3×3',
    category: 'collage',
    description: 'Mosaico 3×3 inclinado estilo Descubre lo Nuevo con texto 3D',
    defaultFilterId: 'natural',
    defaultFontId: 'bubble3d',
    defaultAlign: 'center',
    defaultTilt: -6,
    defaultGap: 6,
    defaultBlur: 0,
    defaultTint: 38,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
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
    defaultTint: 42,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: false,
  },
  {
    id: 'mosaic-2x2',
    label: 'Cuadrícula 2×2',
    category: 'collage',
    description: '4 portadas reales en rejilla limpia de alto impacto',
    defaultFilterId: 'natural',
    defaultFontId: 'sticker',
    defaultAlign: 'center',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 0,
    defaultTint: 32,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: false,
  },
  {
    id: 'cinema-strips',
    label: 'Tiras Cine',
    category: 'collage',
    description: 'Tres paneles verticales de carátulas inclinados en paralelo',
    defaultFilterId: 'duotone-crimson',
    defaultFontId: 'brutalist',
    defaultAlign: 'center',
    defaultTilt: -4,
    defaultGap: 10,
    defaultBlur: 0,
    defaultTint: 44,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
  },

  // --- BLUR Y LUZ (4) ---
  {
    id: 'dream-blur',
    label: 'Aura Blur',
    category: 'blur',
    description: 'Fondo ultra desenfocado con los colores de tu portada + marco limpio',
    defaultFilterId: 'cinema',
    defaultFontId: 'editorial',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 22,
    defaultTint: 34,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
  },
  {
    id: 'motion-blur',
    label: 'Barrido Blur',
    category: 'blur',
    description: 'Desenfoque cinematográfico horizontal en movimiento sobre tu foto',
    defaultFilterId: 'natural',
    defaultFontId: 'chrome',
    defaultAlign: 'center',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 20,
    defaultTint: 36,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
  },
  {
    id: 'prism-glass',
    label: 'Cristal Estriado',
    category: 'blur',
    description: 'Láminas de vidrio óptico acanalado refractando tus carátulas',
    defaultFilterId: 'duotone-lavender',
    defaultFontId: 'minimal',
    defaultAlign: 'center',
    defaultTilt: 0,
    defaultGap: 4,
    defaultBlur: 10,
    defaultTint: 34,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: false,
  },
  {
    id: 'halo-bloom',
    label: 'Bloom Etéreo',
    category: 'blur',
    description: 'Halo luminoso suave envolviendo una carátula central flotante',
    defaultFilterId: 'duotone-cobalt',
    defaultFontId: 'neon',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 16,
    defaultTint: 40,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: false,
  },

  // --- PINTURA E INK (4) ---
  {
    id: 'oil-paint',
    label: 'Óleo Pintura',
    category: 'paint',
    description: 'Textura pictórica de pincelada al óleo aplicada sobre tus fotos',
    defaultFilterId: 'warm-film',
    defaultFontId: 'editorial',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 2,
    defaultTint: 34,
    defaultPaint: 68,
    defaultInkBleed: 0,
    defaultGrain: true,
  },
  {
    id: 'ink-bleed',
    label: 'Ink Bleed',
    category: 'paint',
    description: 'Tinta húmeda expandida estilo risografía y letra Ink Bleed orgánica',
    defaultFilterId: 'gallery-cream',
    defaultFontId: 'inkbleed',
    defaultAlign: 'center',
    defaultTilt: -2,
    defaultGap: 6,
    defaultBlur: 0,
    defaultTint: 20,
    defaultPaint: 0,
    defaultInkBleed: 72,
    defaultGrain: true,
  },
  {
    id: 'watercolor-wash',
    label: 'Acuarela',
    category: 'paint',
    description: 'Mancha fluida de acuarela fusionando varias carátulas reales',
    defaultFilterId: 'gallery-cream',
    defaultFontId: 'script',
    defaultAlign: 'center',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 14,
    defaultTint: 24,
    defaultPaint: 58,
    defaultInkBleed: 28,
    defaultGrain: true,
  },
  {
    id: 'halftone-zine',
    label: 'Fanzine Punk',
    category: 'paint',
    description: 'Trama de semitono impresa y recorte inclinado estilo zine',
    defaultFilterId: 'duotone-rust',
    defaultFontId: 'stencil',
    defaultAlign: 'bottom-left',
    defaultTilt: -4,
    defaultGap: 8,
    defaultBlur: 0,
    defaultTint: 40,
    defaultPaint: 0,
    defaultInkBleed: 35,
    defaultGrain: true,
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
    defaultTint: 14,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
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
    defaultTint: 46,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
  },
  {
    id: 'magazine-cover',
    label: 'Revista',
    category: 'editorial',
    description: 'Portada editorial a sangre con filete limpio y titular superior',
    defaultFilterId: 'natural',
    defaultFontId: 'editorial',
    defaultAlign: 'top-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 0,
    defaultTint: 30,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
  },
  {
    id: 'split-duet',
    label: 'Dúo Vertical',
    category: 'editorial',
    description: 'Mitad foto nítida, mitad reflejo atmosférico con segunda carátula',
    defaultFilterId: 'duotone-emerald',
    defaultFontId: 'brutalist',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 0,
    defaultBlur: 12,
    defaultTint: 38,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: false,
  },

  // --- ANALÓGICO (4) ---
  {
    id: 'vinyl-real',
    label: 'Vinilo Real',
    category: 'analog',
    description: 'Funda con portada real y disco de vinilo saliendo por la derecha',
    defaultFilterId: 'warm-film',
    defaultFontId: 'brutalist',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 10,
    defaultTint: 50,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
  },
  {
    id: 'polaroid-fan',
    label: 'Polaroids',
    category: 'analog',
    description: 'Tres fotos instantáneas en abanico sobre fondo desenfocado',
    defaultFilterId: 'cinema',
    defaultFontId: 'minimal',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 12,
    defaultTint: 48,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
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
    defaultTint: 32,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
  },
  {
    id: 'cassette-tape',
    label: 'Cinta Vintage',
    category: 'analog',
    description: 'Carcasa de cassette transparente enmarcando dos portadas con bobinas',
    defaultFilterId: 'duotone-amber',
    defaultFontId: 'mono',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 14,
    defaultTint: 46,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultGrain: true,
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
 * 12 distinct lettering styles with genuine visual treatment (3D extrude, ink bleed,
 * chrome metallic gradient, die-cut sticker, neon bloom, RGB glitch, dry stencil, etc.).
 */
export const COVER_DESIGN_FONTS = [
  { id: 'bubble3d', label: 'Daily 3D', sampleStyle: '3D Extrude' },
  { id: 'inkbleed', label: 'Ink Bleed', sampleStyle: 'Tinta húmeda' },
  { id: 'chrome', label: 'Cromo', sampleStyle: 'Metálico' },
  { id: 'editorial', label: 'Editorial', sampleStyle: 'Serif itálica' },
  { id: 'brutalist', label: 'Poster', sampleStyle: 'Impacto alto' },
  { id: 'sticker', label: 'Sticker', sampleStyle: 'Troquelado' },
  { id: 'neon', label: 'Neón', sampleStyle: 'Brillo glow' },
  { id: 'glitch', label: 'Glitch RGB', sampleStyle: 'Cromático' },
  { id: 'stencil', label: 'Tinta Seca', sampleStyle: 'Sellado' },
  { id: 'outline', label: 'Contorno', sampleStyle: 'Eco hueco' },
  { id: 'minimal', label: 'Minimal', sampleStyle: 'Fina limpia' },
  { id: 'script', label: 'Firma', sampleStyle: 'Caligráfica' },
  { id: 'mono', label: 'Mono Lab', sampleStyle: 'Etiqueta caja' },
] as const;

export const COVER_DESIGN_BADGES = [{ id: '', label: 'Ninguna' }] as const;
export const COVER_DESIGN_ICONS = [{ id: 'none', label: 'Sin icono' }] as const;

export type CoverEditorialTemplateId = (typeof COVER_EDITORIAL_PRESETS)[number]['id'];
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

function resolveFontAttrs(fontId: CoverDesignFontId): FontAttrs {
  if (fontId === 'impact') {
    return {
      canonicalId: 'brutalist',
      family: "'Plus Jakarta Sans',system-ui,-apple-system,'Segoe UI',sans-serif",
      weight: '900',
      spacingPx: -2.4,
      transformUpper: false,
      italic: false,
    };
  }
  const canonicalId = normalizeFontId(fontId);
  switch (canonicalId) {
    case 'bubble3d':
      return {
        canonicalId,
        family: "'Fredoka','Baloo 2','Plus Jakarta Sans','Arial Rounded MT Bold',system-ui,sans-serif",
        weight: '900',
        spacingPx: -2.2,
        transformUpper: false,
        italic: false,
      };
    case 'inkbleed':
      return {
        canonicalId,
        family: "'Bricolage Grotesque','Plus Jakarta Sans','Arial Black',sans-serif",
        weight: '900',
        spacingPx: -2,
        transformUpper: true,
        italic: false,
      };
    case 'chrome':
      return {
        canonicalId,
        family: "'Plus Jakarta Sans','Impact','Arial Black',sans-serif",
        weight: '900',
        spacingPx: -2.2,
        transformUpper: true,
        italic: false,
      };
    case 'editorial':
      return {
        canonicalId,
        family: "'Instrument Serif',Georgia,'Times New Roman',serif",
        weight: '700',
        spacingPx: -1.4,
        transformUpper: false,
        italic: true,
      };
    case 'brutalist':
      return {
        canonicalId,
        family: "'Impact','Arial Narrow','Plus Jakarta Sans',sans-serif",
        weight: '900',
        spacingPx: 1,
        transformUpper: true,
        italic: false,
      };
    case 'sticker':
      return {
        canonicalId,
        family: "'Baloo 2','Fredoka','Plus Jakarta Sans',sans-serif",
        weight: '900',
        spacingPx: -1.4,
        transformUpper: false,
        italic: false,
      };
    case 'neon':
      return {
        canonicalId,
        family: "'Plus Jakarta Sans',system-ui,sans-serif",
        weight: '800',
        spacingPx: 1.5,
        transformUpper: true,
        italic: false,
      };
    case 'glitch':
      return {
        canonicalId,
        family: "'Plus Jakarta Sans','Arial Black',sans-serif",
        weight: '900',
        spacingPx: -1.5,
        transformUpper: true,
        italic: false,
      };
    case 'stencil':
      return {
        canonicalId,
        family: "'Arial Narrow','Impact',system-ui,sans-serif",
        weight: '900',
        spacingPx: 3,
        transformUpper: true,
        italic: false,
      };
    case 'outline':
      return {
        canonicalId,
        family: "'Plus Jakarta Sans',system-ui,sans-serif",
        weight: '900',
        spacingPx: -1.2,
        transformUpper: true,
        italic: false,
      };
    case 'minimal':
      return {
        canonicalId,
        family: "'Plus Jakarta Sans',system-ui,-apple-system,sans-serif",
        weight: '600',
        spacingPx: -0.9,
        transformUpper: false,
        italic: false,
      };
    case 'script':
      return {
        canonicalId,
        family: "'Brush Script MT','Segoe Script','Instrument Serif',Georgia,cursive",
        weight: '700',
        spacingPx: 0,
        transformUpper: false,
        italic: true,
      };
    case 'mono':
      return {
        canonicalId,
        family: "'JetBrains Mono','Consolas','Courier New',monospace",
        weight: '700',
        spacingPx: -0.6,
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
): string {
  const safeSrc = src && src.startsWith('data:image/') ? escapeXml(src) : '';
  const body = safeSrc
    ? `<image href="${safeSrc}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})"/>`
    : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fallbackShade}"/>
       <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="url(#tileSheen)" opacity="0.35"/>`;
  return `
    <clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/></clipPath>
    <g${extraTransform ? ` transform="${extraTransform}"` : ''}>
      ${body}
    </g>
  `;
}

function renderEditorialComposition(
  templateId: CoverEditorialTemplateId,
  photos: string[],
  selectedPhotoIndex: number,
  filter: CoverDesignBackground,
  c1: string,
  c2: string,
  c3: string,
  tiltAngle: number,
  gap: number,
  blurAmount: number,
  tintOpacity: number
): string {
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
  const hazeAlpha = Math.max(0.05, Math.min(0.88, tintOpacity / 100));
  const heroPhoto = pickAt(0);
  const secondPhoto = pickAt(1) ?? heroPhoto;
  const thirdPhoto = pickAt(2) ?? heroPhoto;

  // --- COLLAGE ---
  if (templateId === 'daily-mix-9') {
    const cellSize = Math.round((680 - gap * 2) / 3);
    const step = cellSize + gap;
    const startX = Math.round(300 - (cellSize * 3 + gap * 2) / 2);
    const tiles: string[] = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const idx = row * 3 + col;
        const tx = startX + col * step;
        const ty = startX + row * step;
        tiles.push(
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
    return `
      <rect width="600" height="600" fill="#07070A"/>
      ${wrapWithNestedFilters(
        `<g transform="rotate(${tiltAngle} 300 300) scale(1.06)" transform-origin="300 300">${tiles.join('\n')}</g>`,
        [activeGradeId]
      )}
      <circle cx="150" cy="145" r="260" fill="${c2}" fill-opacity="${(hazeAlpha * 0.65).toFixed(2)}"/>
      <circle cx="470" cy="445" r="245" fill="${c3}" fill-opacity="${(hazeAlpha * 0.48).toFixed(2)}"/>
      <rect width="600" height="600" fill="url(#centerScrim)"/>
    `;
  }

  if (templateId === 'bento-hero') {
    const g = Math.max(6, gap);
    const leftW = Math.round(600 * 0.58);
    const topH = Math.round(600 * 0.62);
    const rightW = 600 - leftW - g;
    const rTileH = Math.round((topH - g) / 2);
    const botH = 600 - topH - g;
    const bTileW = Math.round((600 - g) / 2);
    return `
      <rect width="600" height="600" fill="#070709"/>
      ${wrapWithNestedFilters(
        `${renderTileRect('bento-0', heroPhoto, 0, 0, leftW, topH, 10, '#18181D')}
         ${renderTileRect('bento-1', secondPhoto, leftW + g, 0, rightW, rTileH, 10, '#1D1D23')}
         ${renderTileRect('bento-2', thirdPhoto, leftW + g, rTileH + g, rightW, topH - rTileH - g, 10, '#16161B')}
         ${renderTileRect('bento-3', pickAt(3), 0, topH + g, bTileW, botH, 10, '#1B1B21')}
         ${renderTileRect('bento-4', pickAt(4), bTileW + g, topH + g, 600 - bTileW - g, botH, 10, '#14141A')}`,
        [activeGradeId]
      )}
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  if (templateId === 'mosaic-2x2') {
    const g = Math.max(4, gap);
    const pad = 16;
    const tile = Math.round((600 - pad * 2 - g) / 2);
    return `
      <rect width="600" height="600" fill="#08080B"/>
      ${wrapWithNestedFilters(
        `<g transform="rotate(${tiltAngle} 300 300)">
           ${renderTileRect('m2-0', heroPhoto, pad, pad, tile, tile, 14, '#1B1B22')}
           ${renderTileRect('m2-1', secondPhoto, pad + tile + g, pad, tile, tile, 14, '#16161C')}
           ${renderTileRect('m2-2', thirdPhoto, pad, pad + tile + g, tile, tile, 14, '#1F1F27')}
           ${renderTileRect('m2-3', pickAt(3), pad + tile + g, pad + tile + g, tile, tile, 14, '#141419')}
         </g>`,
        [activeGradeId]
      )}
      <rect width="600" height="600" fill="${c1}" fill-opacity="${(hazeAlpha * 0.45).toFixed(2)}"/>
      <rect width="600" height="600" fill="url(#centerScrim)"/>
    `;
  }

  if (templateId === 'cinema-strips') {
    const g = Math.max(8, gap);
    const padX = 24;
    const stripW = Math.round((600 - padX * 2 - g * 2) / 3);
    return `
      <rect width="600" height="600" fill="#070709"/>
      ${wrapWithNestedFilters(
        `<g transform="rotate(${tiltAngle} 300 300) scale(1.08)" transform-origin="300 300">
           ${renderTileRect('strip-0', heroPhoto, padX, 16, stripW, 568, 12, '#1A1A20')}
           ${renderTileRect('strip-1', secondPhoto, padX + stripW + g, 16, stripW, 568, 12, '#141418')}
           ${renderTileRect('strip-2', thirdPhoto, padX + (stripW + g) * 2, 16, stripW, 568, 12, '#1E1E24')}
         </g>`,
        [activeGradeId]
      )}
      <rect width="600" height="600" fill="url(#centerScrim)"/>
    `;
  }

  // --- BLUR Y LUZ ---
  if (templateId === 'dream-blur') {
    const blurSd = Math.max(12, blurAmount);
    const back = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-50" y="-50" width="700" height="700" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="${c2}"/>`;
    const accentGlow = secondPhoto
      ? `<image href="${escapeXml(secondPhoto)}" x="240" y="20" width="380" height="380" preserveAspectRatio="xMidYMid slice" opacity="0.58"/>`
      : '';
    return `
      <defs>
        <filter id="dreamBgBlur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${blurSd}"/></filter>
        <filter id="dreamCardShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="18" stdDeviation="20" flood-color="#000" flood-opacity="0.62"/></filter>
      </defs>
      <rect width="600" height="600" fill="${c1}"/>
      ${wrapWithNestedFilters(`${back}${accentGlow}`, ['dreamBgBlur', activeGradeId])}
      <rect width="600" height="600" fill="${c1}" fill-opacity="${(hazeAlpha * 0.55).toFixed(2)}"/>
      ${wrapWithNestedFilters(
        `<g transform="rotate(${Math.round(tiltAngle * 0.35)} 300 260)">
           ${renderTileRect('drm-card', heroPhoto, 168, 114, 264, 264, 24, '#1B1B22')}
           <rect x="168" y="114" width="264" height="264" rx="24" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.5"/>
         </g>`,
        ['dreamCardShadow', activeGradeId]
      )}
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  if (templateId === 'motion-blur') {
    const blurX = Math.max(14, blurAmount + 8);
    const back = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-60" y="-30" width="720" height="660" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="${c2}"/>`;
    return `
      <defs>
        <filter id="motionHorizBlur" x="-20%" y="-15%" width="140%" height="130%"><feGaussianBlur stdDeviation="${blurX} 2.5"/></filter>
      </defs>
      <rect width="600" height="600" fill="${c1}"/>
      ${wrapWithNestedFilters(back, ['motionHorizBlur', activeGradeId])}
      <rect width="600" height="600" fill="url(#centerScrim)"/>
      <line x1="48" y1="68" x2="552" y2="68" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>
      <line x1="48" y1="532" x2="552" y2="532" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>
    `;
  }

  if (templateId === 'prism-glass') {
    const fluteCount = 12;
    const fluteW = 600 / fluteCount;
    const blurSd = Math.max(4, blurAmount);
    const slices: string[] = [];
    for (let i = 0; i < fluteCount; i++) {
      const fx = Math.round(i * fluteW);
      const fw = Math.ceil(fluteW) + 1;
      const offsetShift = (i % 2 === 0 ? -10 : 10) + Math.round(Math.sin(i * 0.9) * 8);
      const src = i % 3 === 0 ? secondPhoto : heroPhoto;
      slices.push(
        `<clipPath id="flute-${i}"><rect x="${fx}" y="0" width="${fw}" height="600"/></clipPath>
         <g clip-path="url(#flute-${i})">
           ${
             src
               ? `<image href="${escapeXml(src)}" x="${offsetShift}" y="-20" width="620" height="640" preserveAspectRatio="xMidYMid slice"/>`
               : `<rect x="${fx}" y="0" width="${fw}" height="600" fill="${i % 2 === 0 ? c2 : c1}"/>`
           }
           <rect x="${fx}" y="0" width="${fw}" height="600" fill="url(#fluteSheenGrad)" opacity="${i % 2 === 0 ? '0.45' : '0.28'}"/>
         </g>`
      );
    }
    return `
      <defs>
        <filter id="prismBlur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${blurSd}"/></filter>
        <linearGradient id="fluteSheenGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.34"/>
          <stop offset="48%" stop-color="#FFFFFF" stop-opacity="0"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.4"/>
        </linearGradient>
      </defs>
      <rect width="600" height="600" fill="${c1}"/>
      ${wrapWithNestedFilters(slices.join('\n'), ['prismBlur', activeGradeId])}
      <rect width="600" height="600" fill="url(#centerScrim)"/>
    `;
  }

  if (templateId === 'halo-bloom') {
    const blurSd = Math.max(14, blurAmount + 4);
    const back = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="${c2}"/>`;
    return `
      <defs>
        <filter id="haloBloomBlur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${blurSd}"/></filter>
        <filter id="haloBoxShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="14" stdDeviation="20" flood-color="${c3}" flood-opacity="0.45"/></filter>
      </defs>
      <rect width="600" height="600" fill="${c1}"/>
      ${wrapWithNestedFilters(back, ['haloBloomBlur', activeGradeId])}
      <circle cx="300" cy="245" r="220" fill="${c3}" fill-opacity="0.24"/>
      <rect width="600" height="600" fill="${c1}" fill-opacity="${(hazeAlpha * 0.5).toFixed(2)}"/>
      ${wrapWithNestedFilters(
        `<g>
           ${renderTileRect('halo-0', heroPhoto, 165, 92, 270, 270, 18, '#1B1B22')}
           <rect x="165" y="92" width="270" height="270" rx="18" fill="none" stroke="rgba(255,255,255,0.42)" stroke-width="2"/>
         </g>`,
        ['haloBoxShadow', activeGradeId]
      )}
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  // --- PINTURA E INK ---
  if (templateId === 'oil-paint') {
    const paintCanvas = `
      ${
        secondPhoto && secondPhoto !== heroPhoto
          ? `<image href="${escapeXml(secondPhoto)}" x="-25" y="-25" width="650" height="650" preserveAspectRatio="xMidYMid slice" opacity="0.45"/>`
          : ''
      }
      ${
        heroPhoto
          ? `<image href="${escapeXml(heroPhoto)}" x="-30" y="-30" width="660" height="660" preserveAspectRatio="xMidYMid slice"/>`
          : `<rect width="600" height="600" fill="${c2}"/>`
      }
    `;
    return `
      <defs>
        <filter id="oilImpasto" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="turbulence" baseFrequency="0.022" numOctaves="3" seed="11" result="brush"/>
          <feDisplacementMap in="SourceGraphic" in2="brush" scale="24" xChannelSelector="R" yChannelSelector="G"/>
          <feColorMatrix type="saturate" values="1.28"/>
        </filter>
      </defs>
      <rect width="600" height="600" fill="${c1}"/>
      ${wrapWithNestedFilters(paintCanvas, ['oilImpasto', activeGradeId])}
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  if (templateId === 'ink-bleed') {
    const matBg = filter.isLight ? c1 : '#F3EFE6';
    const inkSubject = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="54" y="64" width="492" height="472" preserveAspectRatio="xMidYMid slice" opacity="0.82"/>`
      : `<circle cx="300" cy="300" r="190" fill="#18181B" opacity="0.8"/>`;
    return `
      <defs>
        <filter id="inkPaperBleed" x="-12%" y="-12%" width="124%" height="124%">
          <feTurbulence type="fractalNoise" baseFrequency="0.032" numOctaves="3" seed="5" result="inkNoise"/>
          <feDisplacementMap in="SourceGraphic" in2="inkNoise" scale="16" xChannelSelector="R" yChannelSelector="B"/>
        </filter>
      </defs>
      <rect width="600" height="600" fill="${matBg}"/>
      ${wrapWithNestedFilters(
        `<g transform="rotate(${tiltAngle} 300 300)">${inkSubject}</g>`,
        ['inkPaperBleed', activeGradeId || 'monoFilter']
      )}
      <rect width="600" height="600" fill="${matBg}" fill-opacity="${(hazeAlpha * 0.45).toFixed(2)}"/>
    `;
  }

  if (templateId === 'watercolor-wash') {
    const washBg = filter.isLight ? c1 : '#F4EFE4';
    const washPhotos = `
      ${
        heroPhoto
          ? `<image href="${escapeXml(heroPhoto)}" x="-30" y="-30" width="460" height="460" preserveAspectRatio="xMidYMid slice" opacity="0.72"/>`
          : `<circle cx="220" cy="240" r="200" fill="${c2}" opacity="0.65"/>`
      }
      ${
        secondPhoto
          ? `<image href="${escapeXml(secondPhoto)}" x="180" y="150" width="450" height="450" preserveAspectRatio="xMidYMid slice" opacity="0.65"/>`
          : `<circle cx="400" cy="360" r="200" fill="${c3}" opacity="0.55"/>`
      }
    `;
    return `
      <defs>
        <filter id="watercolorDiffuse" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="${Math.max(10, blurAmount)}" result="softWash"/>
          <feTurbulence type="fractalNoise" baseFrequency="0.015" numOctaves="2" seed="7" result="waterRipple"/>
          <feDisplacementMap in="softWash" in2="waterRipple" scale="28" xChannelSelector="R" yChannelSelector="G"/>
        </filter>
      </defs>
      <rect width="600" height="600" fill="${washBg}"/>
      ${wrapWithNestedFilters(washPhotos, ['watercolorDiffuse', activeGradeId])}
    `;
  }

  if (templateId === 'halftone-zine') {
    return `
      <defs>
        <pattern id="zineDots" width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="2.2" fill="${c3}" fill-opacity="0.28"/>
        </pattern>
        <filter id="zineShadow" x="-15%" y="-15%" width="135%" height="135%">
          <feDropShadow dx="10" dy="12" stdDeviation="0" flood-color="${c3}" flood-opacity="0.82"/>
        </filter>
      </defs>
      <rect width="600" height="600" fill="${c1}"/>
      <rect width="600" height="600" fill="url(#zineDots)"/>
      ${wrapWithNestedFilters(
        `<g transform="rotate(${tiltAngle || -4} 300 265)">
           ${renderTileRect('zine-card', heroPhoto, 118, 76, 364, 344, 6, '#1E1E24')}
           <rect x="118" y="76" width="364" height="344" rx="6" fill="none" stroke="${c3}" stroke-width="3"/>
         </g>`,
        ['zineShadow', activeGradeId || 'monoFilter']
      )}
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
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

    return `
      <rect width="600" height="600" fill="${matBg}"/>
      <line x1="44" y1="154" x2="556" y2="154" stroke="${ruleStroke}" stroke-width="1.5"/>
      ${wrapWithNestedFilters(
        `${renderTileRect('gal-0', heroPhoto, frameX, frameY, leftW, frameH, 14, '#242220')}
         ${renderTileRect('gal-1', secondPhoto, rightX, frameY, rightW, smallH, 11, '#2C2926')}
         ${renderTileRect('gal-2', thirdPhoto, rightX, frameY + smallH + g, rightW, smallH, 11, '#211F1D')}
         ${renderTileRect('gal-3', pickAt(3), rightX, frameY + (smallH + g) * 2, rightW, frameH - (smallH + g) * 2, 11, '#2A2724')}`,
        [activeGradeId]
      )}
    `;
  }

  if (templateId === 'hero-frame') {
    const blurId = Math.max(8, blurAmount);
    const backdrop = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="#0C0C11"/>`;
    return `
      <defs>
        <filter id="heroBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurId}"/></filter>
        <filter id="heroShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="18" stdDeviation="18" flood-color="#000" flood-opacity="0.72"/></filter>
      </defs>
      <rect width="600" height="600" fill="${c1}"/>
      ${wrapWithNestedFilters(backdrop, ['heroBlur'])}
      <rect width="600" height="600" fill="${c1}" fill-opacity="${Math.min(0.85, 0.35 + hazeAlpha * 0.45).toFixed(2)}"/>
      ${wrapWithNestedFilters(
        `<g>
           ${renderTileRect('hf-0', heroPhoto, 140, 88, 320, 320, 16, '#1E1E24')}
           <rect x="140" y="88" width="320" height="320" rx="16" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1.5"/>
         </g>`,
        ['heroShadow', activeGradeId]
      )}
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  if (templateId === 'magazine-cover') {
    const full = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="0" y="0" width="600" height="600" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="${c2}"/>`;
    return `
      <rect width="600" height="600" fill="${c1}"/>
      ${wrapWithNestedFilters(full, [activeGradeId])}
      <rect width="600" height="600" fill="${c1}" fill-opacity="${(hazeAlpha * 0.42).toFixed(2)}"/>
      <rect x="22" y="22" width="556" height="556" rx="14" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.5"/>
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  if (templateId === 'split-duet') {
    const halfGap = Math.max(0, Math.round(gap / 2));
    const blurSd = Math.max(6, blurAmount);
    return `
      <defs>
        <filter id="duetBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurSd}"/></filter>
      </defs>
      <rect width="600" height="600" fill="${c1}"/>
      ${wrapWithNestedFilters(
        renderTileRect('duet-l', heroPhoto, 0, 0, 300 - halfGap, 600, 0, '#18181D'),
        [activeGradeId]
      )}
      ${wrapWithNestedFilters(
        renderTileRect('duet-r', secondPhoto, 300 + halfGap, 0, 300 - halfGap, 600, 0, '#14141A'),
        ['duetBlur', activeGradeId]
      )}
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  // --- ANALÓGICO ---
  if (templateId === 'vinyl-real') {
    const blurId = Math.max(4, blurAmount);
    const backdrop = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="#121217"/>`;

    return `
      <defs>
        <filter id="customBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurId}"/></filter>
        <filter id="sleeveDrop" x="-15%" y="-15%" width="140%" height="140%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity="0.68"/></filter>
      </defs>
      <rect width="600" height="600" fill="${c1}"/>
      ${wrapWithNestedFilters(backdrop, ['customBlur'])}
      <rect width="600" height="600" fill="#07070A" fill-opacity="${Math.min(0.84, 0.42 + hazeAlpha * 0.45).toFixed(2)}"/>
      <!-- Vinyl Disc sliding out on the right -->
      <g transform="translate(396, 250)" filter="url(#sleeveDrop)">
        <circle r="158" fill="#0B0B0E"/>
        <circle r="157" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1.2"/>
        <circle r="138" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
        <circle r="118" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
        <circle r="98" fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="1"/>
        <circle r="78" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
        ${renderTileRect('vinyl-lbl', secondPhoto, -56, -56, 112, 112, 56, c2)}
        <circle r="12" fill="#0A0A0D"/>
      </g>
      <!-- Tactile Sleeve on Left (strict nested filters: zero duplicate attributes!) -->
      ${wrapWithNestedFilters(
        `<g>
           ${renderTileRect('vinyl-sleeve', heroPhoto, 52, 92, 316, 316, 14, '#1B1B22')}
           <rect x="52" y="92" width="316" height="316" rx="14" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1.5"/>
         </g>`,
        ['sleeveDrop', activeGradeId]
      )}
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  if (templateId === 'polaroid-fan') {
    const blurId = Math.max(6, blurAmount);
    const backdrop = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="600" height="600" fill="#101015"/>`;
    const cardFrameBg = '#F4F1EA';
    return `
      <defs>
        <filter id="polaroidBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurId}"/></filter>
        <filter id="polaroidShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="14" stdDeviation="15" flood-color="#000" flood-opacity="0.62"/></filter>
      </defs>
      <rect width="600" height="600" fill="${c1}"/>
      ${wrapWithNestedFilters(backdrop, ['polaroidBlur'])}
      <rect width="600" height="600" fill="${c1}" fill-opacity="${Math.min(0.84, 0.38 + hazeAlpha * 0.45).toFixed(2)}"/>
      <g transform="translate(152, 232) rotate(-13)" filter="url(#polaroidShadow)">
        <rect x="-102" y="-114" width="204" height="234" rx="10" fill="${cardFrameBg}"/>
        ${wrapWithNestedFilters(
          renderTileRect('pol-1', secondPhoto, -88, -100, 176, 176, 5, '#27272D'),
          [activeGradeId]
        )}
      </g>
      <g transform="translate(446, 236) rotate(12)" filter="url(#polaroidShadow)">
        <rect x="-102" y="-114" width="204" height="234" rx="10" fill="${cardFrameBg}"/>
        ${wrapWithNestedFilters(
          renderTileRect('pol-2', thirdPhoto, -88, -100, 176, 176, 5, '#222228'),
          [activeGradeId]
        )}
      </g>
      <g transform="translate(300, 218) rotate(${Math.round(tiltAngle * 0.3)})" filter="url(#polaroidShadow)">
        <rect x="-112" y="-124" width="224" height="254" rx="11" fill="${cardFrameBg}"/>
        ${wrapWithNestedFilters(
          renderTileRect('pol-0', heroPhoto, -96, -108, 192, 192, 5, '#1D1D24'),
          [activeGradeId]
        )}
      </g>
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  if (templateId === 'contact-35mm') {
    const g = Math.max(8, gap);
    const marginX = 36;
    const topY = 98;
    const tileW = Math.round((600 - marginX * 2 - g * 2) / 3);
    const tileH = 154;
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
        frames.push(`
          ${wrapWithNestedFilters(
            renderTileRect(`c35-${i}`, pickAt(i), fx, fy, tileW, tileH, 6, darkTones[i]!),
            [activeGradeId]
          )}
          <text x="${fx + 2}" y="${fy + tileH + 12}" font-family="monospace" font-size="10" font-weight="700" fill="rgba(255,255,255,0.45)">0${i + 1}A</text>
        `);
      }
    }
    return `
      <rect width="600" height="600" fill="#09090C"/>
      ${sprockets.join('\n')}
      ${frames.join('\n')}
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  // CASSETTE TAPE (Cinta Vintage)
  const blurTape = Math.max(8, blurAmount);
  const bgTape = heroPhoto
    ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect width="600" height="600" fill="${c2}"/>`;
  return `
    <defs>
      <filter id="tapeBgBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurTape}"/></filter>
      <filter id="tapeShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="16" stdDeviation="16" flood-color="#000" flood-opacity="0.7"/></filter>
    </defs>
    <rect width="600" height="600" fill="${c1}"/>
    ${wrapWithNestedFilters(bgTape, ['tapeBgBlur', activeGradeId])}
    <rect width="600" height="600" fill="${c1}" fill-opacity="${Math.min(0.84, 0.4 + hazeAlpha * 0.45).toFixed(2)}"/>
    <g filter="url(#tapeShadow)">
      <rect x="64" y="108" width="472" height="304" rx="22" fill="#141419" stroke="rgba(255,255,255,0.2)" stroke-width="2"/>
      ${wrapWithNestedFilters(
        `<g>
           ${renderTileRect('tape-0', heroPhoto, 92, 134, 416, 174, 12, '#222229')}
           <rect x="172" y="184" width="256" height="72" rx="36" fill="#0D0D11" stroke="rgba(255,255,255,0.16)" stroke-width="1.5"/>
           ${renderTileRect('tape-1', secondPhoto, 250, 198, 100, 44, 6, c2)}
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
  `;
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
  const scaleFactor = Math.max(0.7, Math.min(1.4, config.titleScale ?? 1));
  const letterSpacing = `${(font.spacingPx + (config.letterSpacingDelta ?? 0)).toFixed(1)}px`;

  const rawTitle = font.transformUpper ? config.title.toUpperCase() : config.title;
  const lines = wrapCoverTitleLines(rawTitle, scaleFactor > 1.15 ? 10 : 12);
  const baseFontSize = lines.length === 1 ? 82 : lines.length === 2 ? 70 : 56;
  const fontSize = Math.round(baseFontSize * scaleFactor);
  const lineHeight = Math.round(fontSize * 1.04);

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
        <text ${common} dx="4" dy="7" fill="${extrudeShadow}" fill-opacity="0.92">${lineText}</text>
        <g filter="url(#textDrop)"><text ${common} fill="${lineFill}">${lineText}</text></g>
      `;
    }
    if (font.canonicalId === 'inkbleed') {
      return `
        <g filter="url(#inkBleedTextFilter)">
          <text ${common} fill="${lineFill}" stroke="${lineFill}" stroke-width="2">${lineText}</text>
        </g>
      `;
    }
    if (font.canonicalId === 'chrome') {
      return `
        <text ${common} dx="3" dy="6" fill="#09090D" fill-opacity="0.88">${lineText}</text>
        <g filter="url(#textDrop)">
          <text ${common} fill="url(#chromeMetalGrad)" stroke="rgba(255,255,255,0.65)" stroke-width="1.4">${lineText}</text>
        </g>
      `;
    }
    if (font.canonicalId === 'sticker') {
      const stickerOutline = isLightPaper ? '#FFFFFF' : '#FFFFFF';
      const innerTextColor = config.accentTextColor || (isLightPaper ? '#111115' : '#0B0B0F');
      return `
        <g filter="url(#textDrop)">
          <text ${common} fill="${innerTextColor}" stroke="${stickerOutline}" stroke-width="18" stroke-linejoin="round" paint-order="stroke fill">${lineText}</text>
        </g>
      `;
    }
    if (font.canonicalId === 'neon') {
      const glowHue = config.accentTextColor || c3 || '#38BDF8';
      return `
        <g filter="url(#neonGlowFilter)">
          <text ${common} fill="${glowHue}" stroke="${glowHue}" stroke-width="6">${lineText}</text>
        </g>
        <text ${common} fill="#FFFFFF">${lineText}</text>
      `;
    }
    if (font.canonicalId === 'glitch') {
      return `
        <text ${common} dx="-5" dy="-2" fill="#22D3EE" fill-opacity="0.92">${lineText}</text>
        <text ${common} dx="5" dy="2" fill="#F43F5E" fill-opacity="0.92">${lineText}</text>
        <g filter="url(#textDrop)"><text ${common} fill="${textColor}">${lineText}</text></g>
      `;
    }
    if (font.canonicalId === 'stencil') {
      return `
        <g filter="url(#dryInkTextFilter)">
          <text ${common} fill="${lineFill}">${lineText}</text>
        </g>
      `;
    }
    if (font.canonicalId === 'outline') {
      return `
        <text ${common} dx="5" dy="5" fill="none" stroke="${extrudeHighlight}" stroke-opacity="0.45" stroke-width="2.5">${lineText}</text>
        <g filter="url(#textDrop)">
          <text ${common} fill="rgba(0,0,0,0.12)" stroke="${textColor}" stroke-width="2.8" stroke-linejoin="round">${lineText}</text>
        </g>
      `;
    }
    if (font.canonicalId === 'mono') {
      const boxW = Math.min(540, Math.max(160, Math.round(line.length * fontSize * 0.68 + 34)));
      const boxX = isCentered ? Math.round(xPos - boxW / 2) : xPos - 10;
      const boxY = Math.round(y - fontSize * 0.88);
      const boxH = Math.round(fontSize * 1.15);
      const boxBg = config.accentTextColor || (isLightPaper ? '#141210' : '#F4F4F6');
      const monoTextColor = config.textColor || (isLightPaper ? '#FFFFFF' : '#09090D');
      return `
        <g filter="url(#textDrop)">
          <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" rx="10" fill="${boxBg}"/>
          <text ${common} fill="${monoTextColor}">${lineText}</text>
        </g>
      `;
    }
    if (font.canonicalId === 'brutalist') {
      return `
        <text ${common} dx="4" dy="5" fill="${extrudeHighlight}" fill-opacity="0.72">${lineText}</text>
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
    ? `<text x="${xPos}" y="${Math.min(576, subtitleY)}"${anchorAttr} font-family="'Plus Jakarta Sans',system-ui,sans-serif" font-size="21" font-weight="600" letter-spacing="0.3px" fill="${mutedColor}">${escapeXml(subtitleClean.slice(0, 44))}</text>`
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

  // Global optional paint / ink bleed filters over composition
  const compFilters: string[] = [];
  if (paintAmount > 0 && templateId !== 'oil-paint' && templateId !== 'watercolor-wash') {
    compFilters.push('globalPaintFilter');
  }
  if (inkBleedAmount > 0 && templateId !== 'ink-bleed') {
    compFilters.push('globalInkFilter');
  }

  const paintScale = Math.max(4, Math.round((paintAmount / 100) * 28));
  const inkScale = Math.max(3, Math.round((inkBleedAmount / 100) * 20));
  const compositionMarkup = wrapWithNestedFilters(
    renderEditorialComposition(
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
    ),
    compFilters
  );

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="tileSheen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#272730"/>
      <stop offset="100%" stop-color="#0E0E12"/>
    </linearGradient>
    <linearGradient id="chromeMetalGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="32%" stop-color="#D4D4D8"/>
      <stop offset="52%" stop-color="#52525B"/>
      <stop offset="72%" stop-color="#F8FAFC"/>
      <stop offset="100%" stop-color="#9CA3AF"/>
    </linearGradient>
    <radialGradient id="centerScrim" cx="50%" cy="50%" r="65%">
      <stop offset="0%" stop-color="#06060A" stop-opacity="0.58"/>
      <stop offset="68%" stop-color="#06060A" stop-opacity="0.3"/>
      <stop offset="100%" stop-color="#06060A" stop-opacity="0.76"/>
    </radialGradient>
    <linearGradient id="bottomScrim" x1="0" y1="0.22" x2="0" y2="1">
      <stop offset="0%" stop-color="${c1}" stop-opacity="0.06"/>
      <stop offset="62%" stop-color="${c1}" stop-opacity="0.5"/>
      <stop offset="100%" stop-color="${c1}" stop-opacity="0.88"/>
    </linearGradient>
    <filter id="monoFilter"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="gamma" amplitude="1.05" exponent="1.05"/><feFuncG type="gamma" amplitude="1.05" exponent="1.05"/><feFuncB type="gamma" amplitude="1.05" exponent="1.05"/></feComponentTransfer></filter>
    <filter id="warmFilmFilter"><feColorMatrix type="matrix" values="1.12 0.06 0 0 0.02  0 1.02 0 0 0.01  0 0 0.86 0 0  0 0 0 1 0"/></filter>
    <filter id="cinemaFilter"><feColorMatrix type="matrix" values="0.96 0 0 0 0  0 1.04 0.04 0 0  0.04 0.04 1.12 0 0.02  0 0 0 1 0"/></filter>
    <filter id="duotoneFilter" color-interpolation-filters="sRGB">
      <feColorMatrix type="matrix" values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 1 0"/>
      <feComponentTransfer>
        <feFuncR type="table" tableValues="${(r1 / 255).toFixed(3)} ${(r2 / 255).toFixed(3)} ${(r3 / 255).toFixed(3)}"/>
        <feFuncG type="table" tableValues="${(g1 / 255).toFixed(3)} ${(g2 / 255).toFixed(3)} ${(g3 / 255).toFixed(3)}"/>
        <feFuncB type="table" tableValues="${(b1 / 255).toFixed(3)} ${(b2 / 255).toFixed(3)} ${(b3 / 255).toFixed(3)}"/>
      </feComponentTransfer>
    </filter>
    <filter id="globalPaintFilter" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="turbulence" baseFrequency="0.024" numOctaves="2" seed="9" result="pNoise"/>
      <feDisplacementMap in="SourceGraphic" in2="pNoise" scale="${paintScale}" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="globalInkFilter" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.036" numOctaves="3" seed="4" result="iNoise"/>
      <feDisplacementMap in="SourceGraphic" in2="iNoise" scale="${inkScale}" xChannelSelector="R" yChannelSelector="B"/>
    </filter>
    <filter id="inkBleedTextFilter" x="-12%" y="-12%" width="124%" height="124%">
      <feMorphology operator="dilate" radius="1.2" in="SourceGraphic" result="swollen"/>
      <feGaussianBlur stdDeviation="1.6" in="swollen" result="bleedSoft"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="3" seed="3" result="inkTextNoise"/>
      <feDisplacementMap in="bleedSoft" in2="inkTextNoise" scale="8" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="dryInkTextFilter" x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="fractalNoise" baseFrequency="0.14" numOctaves="2" seed="8" result="dryNoise"/>
      <feDisplacementMap in="SourceGraphic" in2="dryNoise" scale="4.5" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="neonGlowFilter" x="-25%" y="-25%" width="150%" height="150%">
      <feGaussianBlur stdDeviation="9" result="halo"/>
    </filter>
    <filter id="textDrop" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="6" stdDeviation="12" flood-color="#000000" flood-opacity="${isLightPaper ? '0.16' : '0.62'}"/>
    </filter>
    ${
      grainEnabled
        ? `<filter id="editorialGrain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.06"/></feComponentTransfer></filter>`
        : ''
    }
  </defs>
  ${compositionMarkup}
  ${grainEnabled ? '<rect width="600" height="600" filter="url(#editorialGrain)" opacity="0.58"/>' : ''}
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
  const rotations = [0, 0, -4, 4, -7, 6];
  const nextRotation = rotations[Math.floor(Math.random() * rotations.length)] ?? 0;

  return {
    ...prev,
    fontId: pickedFont.id,
    textColor: pickedColors.text,
    accentTextColor: pickedColors.accent,
    textRotation: nextRotation,
    titleScale: pickedFont.id === 'editorial' || pickedFont.id === 'script' ? 1.08 : 1,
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

async function imageUrlToCompactDataUrl(url: string): Promise<string | null> {
  if (!url || url.startsWith('data:image/')) return url || null;
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  try {
    return await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => resolve(null), 4500);
      img.onload = () => {
        clearTimeout(timer);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 160;
          canvas.height = 160;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          const minSide = Math.min(img.naturalWidth || 160, img.naturalHeight || 160);
          const sx = Math.max(0, Math.floor(((img.naturalWidth || minSide) - minSide) / 2));
          const sy = Math.max(0, Math.floor(((img.naturalHeight || minSide) - minSide) / 2));
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, 160, 160);
          resolve(canvas.toDataURL('image/jpeg', 0.62));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = url;
    });
  } catch {
    return null;
  }
}

export async function prefetchPlaylistCoverDataUrls(
  tracks: ReadonlyArray<{ thumbnailUrl?: string; thumbnailHighUrl?: string }>,
  maxCount = 9,
  shuffleSeed = 0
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
  const loaded = await Promise.all(candidates.map((u) => imageUrlToCompactDataUrl(u)));
  return loaded.filter((u): u is string => Boolean(u)).slice(0, maxCount);
}
