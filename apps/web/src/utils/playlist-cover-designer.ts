import {
  PMUSIC_P_MARK_HEIGHT,
  PMUSIC_P_MARK_PATH,
  PMUSIC_P_MARK_WIDTH,
} from '../components/pmusic-logo-paths.ts';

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

/**
 * Photographic darkroom & editorial grading treatments (zero generic neon blobs).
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

// Backward-compatible alias for existing callers/tests
export const COVER_DESIGN_BACKGROUNDS: readonly CoverDesignBackground[] = COVER_PHOTO_FILTERS;

export const COVER_EDITORIAL_PRESETS = [
  {
    id: 'daily-mix-9',
    label: 'Daily Mix 3×3',
    description: 'Mosaico 3×3 inclinado estilo Descubre lo Nuevo con texto 3D',
    defaultFilterId: 'natural',
    defaultFontId: 'bubble3d',
    defaultAlign: 'center',
    defaultTilt: -6,
    defaultGap: 6,
    defaultBlur: 0,
    defaultTint: 38,
    defaultGrain: true,
  },
  {
    id: 'gallery-multi',
    label: 'Galería Multi',
    description: 'Marco editorial con 4 portadas reales en retícula de exposición',
    defaultFilterId: 'gallery-cream',
    defaultFontId: 'editorial',
    defaultAlign: 'top-left',
    defaultTilt: 0,
    defaultGap: 8,
    defaultBlur: 0,
    defaultTint: 16,
    defaultGrain: true,
  },
  {
    id: 'vinyl-real',
    label: 'Vinilo Real',
    description: 'Funda de portada real con vinilo deslizándose y etiqueta propia',
    defaultFilterId: 'warm-film',
    defaultFontId: 'impact',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 10,
    defaultTint: 52,
    defaultGrain: true,
  },
  {
    id: 'polaroid-fan',
    label: 'Polaroids',
    description: 'Abanico de portadas reveladas sobre fondo fotográfico desenfocado',
    defaultFilterId: 'cinema',
    defaultFontId: 'minimal',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 12,
    defaultTint: 50,
    defaultGrain: true,
  },
  {
    id: 'contact-35mm',
    label: 'Hoja 35mm',
    description: 'Tira fotográfica de 6 carátulas estilo cuarto oscuro editorial',
    defaultFilterId: 'mono-noir',
    defaultFontId: 'condensed',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 8,
    defaultBlur: 0,
    defaultTint: 32,
    defaultGrain: true,
  },
  {
    id: 'bento-hero',
    label: 'Bento 5 Fotos',
    description: 'Composición asimétrica con portada principal + 4 complementos',
    defaultFilterId: 'midnight',
    defaultFontId: 'impact',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 8,
    defaultBlur: 0,
    defaultTint: 42,
    defaultGrain: false,
  },
  {
    id: 'cinema-strips',
    label: 'Tiras Cine',
    description: 'Tres paneles verticales de carátulas en paralelo de impacto',
    defaultFilterId: 'duotone-crimson',
    defaultFontId: 'condensed',
    defaultAlign: 'center',
    defaultTilt: -4,
    defaultGap: 10,
    defaultBlur: 0,
    defaultTint: 44,
    defaultGrain: true,
  },
  {
    id: 'hero-frame',
    label: 'Póster Foto',
    description: 'Carátula enmarcada flotante sobre desenfoque atmosférico real',
    defaultFilterId: 'gallery-obsidian',
    defaultFontId: 'editorial',
    defaultAlign: 'bottom-left',
    defaultTilt: 0,
    defaultGap: 6,
    defaultBlur: 14,
    defaultTint: 46,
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

export const COVER_DESIGN_FONTS = [
  { id: 'bubble3d', label: 'Daily 3D' },
  { id: 'impact', label: 'Display' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'condensed', label: 'Póster' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'outline', label: 'Contorno' },
  { id: 'mono', label: 'Mono' },
] as const;

export const COVER_DESIGN_BADGES = [{ id: '', label: 'Ninguna' }] as const;
export const COVER_DESIGN_ICONS = [{ id: 'none', label: 'Sin icono' }] as const;

export type CoverEditorialTemplateId = (typeof COVER_EDITORIAL_PRESETS)[number]['id'];
export type CoverDesignTextAlign = 'bottom-left' | 'center' | 'top-left';
export type CoverDesignPatternId = (typeof COVER_DESIGN_PATTERNS)[number]['id'];
export type CoverDesignFontId = (typeof COVER_DESIGN_FONTS)[number]['id'];
export type CoverDesignIconId = 'none' | 'music' | 'disc' | 'flame' | 'heart' | 'sparkles' | 'zap' | 'star' | 'headphones';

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
  grainEnabled?: boolean;
  showPMusicMark?: boolean;
  fontId: CoverDesignFontId;
  textAlign?: CoverDesignTextAlign;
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

function resolveFontAttrs(fontId: CoverDesignFontId): {
  family: string;
  weight: string;
  spacing: string;
  transformUpper: boolean;
  italic: boolean;
  isBubble3d?: boolean;
  isOutline?: boolean;
} {
  switch (fontId) {
    case 'bubble3d':
      return {
        family: "'Plus Jakarta Sans','Arial Rounded MT Bold',system-ui,sans-serif",
        weight: '900',
        spacing: '-2.6px',
        transformUpper: false,
        italic: false,
        isBubble3d: true,
      };
    case 'editorial':
      return {
        family: "Georgia,'Times New Roman',serif",
        weight: '700',
        spacing: '-1.5px',
        transformUpper: false,
        italic: true,
      };
    case 'condensed':
      return {
        family: "'Arial Narrow','Segoe UI',system-ui,sans-serif",
        weight: '900',
        spacing: '1px',
        transformUpper: true,
        italic: false,
      };
    case 'outline':
      return {
        family: "'Plus Jakarta Sans',system-ui,sans-serif",
        weight: '900',
        spacing: '-1.6px',
        transformUpper: true,
        italic: false,
        isOutline: true,
      };
    case 'mono':
      return {
        family: "'JetBrains Mono','Consolas','Courier New',monospace",
        weight: '700',
        spacing: '-1px',
        transformUpper: false,
        italic: false,
      };
    case 'minimal':
      return {
        family: "'Plus Jakarta Sans',system-ui,-apple-system,sans-serif",
        weight: '600',
        spacing: '-1.2px',
        transformUpper: false,
        italic: false,
      };
    case 'impact':
    default:
      return {
        family: "'Plus Jakarta Sans',system-ui,-apple-system,'Segoe UI',sans-serif",
        weight: '900',
        spacing: '-2.4px',
        transformUpper: false,
        italic: false,
      };
  }
}

/**
 * Renders either a real embedded track cover image clipped to a rect, or a clean
 * photographic studio matte tile (neutral charcoal tone, zero generic neon blobs).
 */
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

  const filterAttr =
    filter.filterKind === 'mono'
      ? ' filter="url(#monoFilter)"'
      : filter.filterKind === 'duotone'
        ? ' filter="url(#duotoneFilter)"'
        : filter.filterKind === 'warm'
          ? ' filter="url(#warmFilmFilter)"'
          : filter.filterKind === 'cinema'
            ? ' filter="url(#cinemaFilter)"'
            : '';

  const darkTones = ['#141418', '#1A1A20', '#121216', '#1F1F26', '#17171C', '#1D1D24'];
  const hazeAlpha = Math.max(0.05, Math.min(0.88, tintOpacity / 100));

  // 1. DAILY MIX 3x3: Exact Descubre lo Nuevo / Daily Mix 9-tile tilted mosaic + radial screen wash + dark vignette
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
      <g transform="rotate(${tiltAngle} 300 300) scale(1.06)" transform-origin="300 300"${filterAttr}>
        ${tiles.join('\n        ')}
      </g>
      <circle cx="150" cy="145" r="260" fill="${c2}" fill-opacity="${(hazeAlpha * 0.65).toFixed(2)}"/>
      <circle cx="470" cy="445" r="245" fill="${c3}" fill-opacity="${(hazeAlpha * 0.48).toFixed(2)}"/>
      <rect width="600" height="600" fill="url(#centerScrim)"/>
    `;
  }

  // 2. GALERÍA MULTI-FOTO: Crisp museum mat with 4 real photos arranged asymmetrically
  if (templateId === 'gallery-multi') {
    const matBg = filter.isLight ? c1 : '#101014';
    const g = Math.max(6, gap);
    const frameX = 44;
    const frameY = 186;
    const frameW = 512;
    const frameH = 370;
    const leftW = Math.round(frameW * 0.57);
    const rightW = frameW - leftW - g;
    const rightX = frameX + leftW + g;
    const smallH = Math.round((frameH - g * 2) / 3);

    return `
      <rect width="600" height="600" fill="${matBg}"/>
      <rect x="${frameX - 6}" y="${frameY - 6}" width="${frameW + 12}" height="${frameH + 12}" rx="20" fill="${
        filter.isLight ? 'rgba(20,18,16,0.06)' : 'rgba(255,255,255,0.04)'
      }"/>
      <g${filterAttr}>
        ${renderTileRect('gal-0', pickAt(0), frameX, frameY, leftW, frameH, 14, '#242220')}
        ${renderTileRect('gal-1', pickAt(1), rightX, frameY, rightW, smallH, 11, '#2C2926')}
        ${renderTileRect('gal-2', pickAt(2), rightX, frameY + smallH + g, rightW, smallH, 11, '#211F1D')}
        ${renderTileRect('gal-3', pickAt(3), rightX, frameY + (smallH + g) * 2, rightW, frameH - (smallH + g) * 2, 11, '#2A2724')}
      </g>
    `;
  }

  // 3. VINILO REAL: Atmospheric blurred cover backdrop + album sleeve on left + vinyl disc with 2nd cover center label
  if (templateId === 'vinyl-real') {
    const heroPhoto = pickAt(0);
    const labelPhoto = pickAt(1) ?? pickAt(0);
    const blurId = Math.max(4, blurAmount);
    const backdrop = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice" filter="url(#customBlur)"/>`
      : `<rect width="600" height="600" fill="#121217"/>`;

    return `
      <defs>
        <filter id="customBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurId}"/></filter>
        <filter id="sleeveDrop" x="-15%" y="-15%" width="140%" height="140%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity="0.68"/></filter>
      </defs>
      ${backdrop}
      <rect width="600" height="600" fill="#07070A" fill-opacity="${Math.min(0.84, 0.45 + hazeAlpha * 0.45).toFixed(2)}"/>
      <!-- Vinyl Disc sliding out on the right -->
      <g transform="translate(396, 250)" filter="url(#sleeveDrop)">
        <circle r="158" fill="#0B0B0E"/>
        <circle r="157" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1.2"/>
        <circle r="138" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
        <circle r="118" fill="none" stroke="rgba(255,255,255,0.07)" stroke-width="1"/>
        <circle r="98" fill="none" stroke="rgba(255,255,255,0.09)" stroke-width="1"/>
        <circle r="78" fill="none" stroke="rgba(255,255,255,0.07)" stroke-width="1"/>
        ${renderTileRect('vinyl-lbl', labelPhoto, -56, -56, 112, 112, 56, c2)}
        <circle r="12" fill="#0A0A0D"/>
      </g>
      <!-- Tactile Sleeve on Left -->
      <g filter="url(#sleeveDrop)"${filterAttr}>
        ${renderTileRect('vinyl-sleeve', heroPhoto, 52, 92, 316, 316, 14, '#1B1B22')}
        <rect x="52" y="92" width="316" height="316" rx="14" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
      </g>
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  // 4. POLAROIDS: 3-4 fanned photographic prints with crisp frames over blurred cover backdrop
  if (templateId === 'polaroid-fan') {
    const heroPhoto = pickAt(0);
    const blurId = Math.max(6, blurAmount);
    const backdrop = heroPhoto
      ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice" filter="url(#polaroidBlur)"/>`
      : `<rect width="600" height="600" fill="#101015"/>`;

    const cardFrameBg = filter.isLight ? '#FAF7F0' : '#F2EFE9';
    return `
      <defs>
        <filter id="polaroidBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurId}"/></filter>
        <filter id="polaroidShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="14" stdDeviation="15" flood-color="#000" flood-opacity="0.62"/></filter>
      </defs>
      ${backdrop}
      <rect width="600" height="600" fill="${c1}" fill-opacity="${Math.min(0.84, 0.4 + hazeAlpha * 0.45).toFixed(2)}"/>
      <!-- Left tilted Polaroid -->
      <g transform="translate(152, 232) rotate(-13)" filter="url(#polaroidShadow)">
        <rect x="-102" y="-114" width="204" height="234" rx="10" fill="${cardFrameBg}"/>
        <g${filterAttr}>${renderTileRect('pol-1', pickAt(1) ?? heroPhoto, -88, -100, 176, 176, 5, '#27272D')}</g>
      </g>
      <!-- Right tilted Polaroid -->
      <g transform="translate(446, 236) rotate(12)" filter="url(#polaroidShadow)">
        <rect x="-102" y="-114" width="204" height="234" rx="10" fill="${cardFrameBg}"/>
        <g${filterAttr}>${renderTileRect('pol-2', pickAt(2) ?? heroPhoto, -88, -100, 176, 176, 5, '#222228')}</g>
      </g>
      <!-- Center Hero Polaroid -->
      <g transform="translate(300, 218) rotate(${Math.round(tiltAngle * 0.3)})" filter="url(#polaroidShadow)">
        <rect x="-112" y="-124" width="224" height="254" rx="11" fill="${cardFrameBg}"/>
        <g${filterAttr}>${renderTileRect('pol-0', heroPhoto, -96, -108, 192, 192, 5, '#1D1D24')}</g>
      </g>
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  // 5. HOJA 35MM (Contact Sheet): 6 real track covers in a 3x2 photographic darkroom grid
  if (templateId === 'contact-35mm') {
    const g = Math.max(8, gap);
    const marginX = 36;
    const topY = 98;
    const tileW = Math.round((600 - marginX * 2 - g * 2) / 3);
    const tileH = 154;
    const frames: string[] = [];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        const i = r * 3 + c;
        const fx = marginX + c * (tileW + g);
        const fy = topY + r * (tileH + g + 16);
        frames.push(`
          <g${filterAttr}>${renderTileRect(`c35-${i}`, pickAt(i), fx, fy, tileW, tileH, 6, darkTones[i]!)}</g>
          <text x="${fx + 2}" y="${fy + tileH + 12}" font-family="monospace" font-size="10" font-weight="700" fill="rgba(255,255,255,0.45)">0${i + 1}A</text>
        `);
      }
    }
    return `
      <rect width="600" height="600" fill="#09090C"/>
      ${frames.join('\n      ')}
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  // 6. BENTO 5 FOTOS: Asymmetric 1 large hero + 4 clean tiles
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
      <g${filterAttr}>
        ${renderTileRect('bento-0', pickAt(0), 0, 0, leftW, topH, 10, '#18181D')}
        ${renderTileRect('bento-1', pickAt(1), leftW + g, 0, rightW, rTileH, 10, '#1D1D23')}
        ${renderTileRect('bento-2', pickAt(2), leftW + g, rTileH + g, rightW, topH - rTileH - g, 10, '#16161B')}
        ${renderTileRect('bento-3', pickAt(3), 0, topH + g, bTileW, botH, 10, '#1B1B21')}
        ${renderTileRect('bento-4', pickAt(4), bTileW + g, topH + g, 600 - bTileW - g, botH, 10, '#14141A')}
      </g>
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
    `;
  }

  // 7. TIRAS CINE: 3 parallel angled/vertical photographic strips
  if (templateId === 'cinema-strips') {
    const g = Math.max(8, gap);
    const padX = 24;
    const stripW = Math.round((600 - padX * 2 - g * 2) / 3);
    return `
      <rect width="600" height="600" fill="#070709"/>
      <g transform="rotate(${tiltAngle} 300 300) scale(1.08)" transform-origin="300 300"${filterAttr}>
        ${renderTileRect('strip-0', pickAt(0), padX, 16, stripW, 568, 12, '#1A1A20')}
        ${renderTileRect('strip-1', pickAt(1), padX + stripW + g, 16, stripW, 568, 12, '#141418')}
        ${renderTileRect('strip-2', pickAt(2), padX + (stripW + g) * 2, 16, stripW, 568, 12, '#1E1E24')}
      </g>
      <rect width="600" height="600" fill="url(#centerScrim)"/>
    `;
  }

  // 8. HERO FRAME (Póster Foto): Floating sharp framed hero cover over deep atmospheric blurred photo
  const heroPhoto = pickAt(0);
  const blurId = Math.max(8, blurAmount);
  const backdrop = heroPhoto
    ? `<image href="${escapeXml(heroPhoto)}" x="-40" y="-40" width="680" height="680" preserveAspectRatio="xMidYMid slice" filter="url(#heroBlur)"/>`
    : `<rect width="600" height="600" fill="#0C0C11"/>`;
  return `
    <defs>
      <filter id="heroBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurId}"/></filter>
      <filter id="heroShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="0" dy="18" stdDeviation="18" flood-color="#000" flood-opacity="0.72"/></filter>
    </defs>
    ${backdrop}
    <rect width="600" height="600" fill="${c1}" fill-opacity="${Math.min(0.85, 0.35 + hazeAlpha * 0.45).toFixed(2)}"/>
    <g filter="url(#heroShadow)"${filterAttr}>
      ${renderTileRect('hf-0', heroPhoto, 140, 88, 320, 320, 16, '#1E1E24')}
      <rect x="140" y="88" width="320" height="320" rx="16" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1.5"/>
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
  const mutedColor = isLightPaper ? 'rgba(20,18,16,0.68)' : 'rgba(255,255,255,0.76)';

  const font = resolveFontAttrs(config.fontId ?? preset.defaultFontId);
  const textAlign: CoverDesignTextAlign = config.textAlign ?? preset.defaultAlign;
  const tiltAngle = config.tiltAngle ?? preset.defaultTilt;
  const gap = config.photoGap ?? preset.defaultGap;
  const blurAmount = config.blurAmount ?? preset.defaultBlur;
  const tintOpacity = config.tintOpacity ?? preset.defaultTint;
  const grainEnabled = config.grainEnabled ?? preset.defaultGrain;
  const showMark = config.showPMusicMark ?? true;
  const scaleFactor = Math.max(0.75, Math.min(1.35, config.titleScale ?? 1));

  const rawTitle = font.transformUpper ? config.title.toUpperCase() : config.title;
  const lines = wrapCoverTitleLines(rawTitle, scaleFactor > 1.12 ? 10 : 12);
  const baseFontSize = lines.length === 1 ? 82 : lines.length === 2 ? 70 : 56;
  const fontSize = Math.round(baseFontSize * scaleFactor);
  const lineHeight = Math.round(fontSize * 1.03);

  const isCentered = textAlign === 'center';
  const isTop = textAlign === 'top-left' || templateId === 'gallery-multi';
  const xPos = isCentered ? 300 : 44;
  const anchorAttr = isCentered ? ' text-anchor="middle"' : '';

  const blockHeight = lines.length * lineHeight;
  let startY = 532 - (lines.length - 1) * lineHeight;
  if (isCentered) {
    startY = Math.round(308 - blockHeight / 2 + fontSize * 0.8);
  } else if (isTop) {
    startY = templateId === 'gallery-multi' ? 120 : showMark ? 132 : 96;
  }

  const extrudeHighlight =
    config.accentTextColor ||
    (lines.length >= 2 ? c3 : textColor);
  const extrudeShadow = isLightPaper ? 'rgba(20,18,16,0.22)' : '#09090D';

  const renderTextBlock = (line: string, y: number, idx: number): string => {
    const lineFill =
      font.isBubble3d && lines.length >= 2 && idx === lines.length - 1
        ? extrudeHighlight
        : textColor;
    const common = `x="${xPos}" y="${y}"${anchorAttr} font-family="${font.family}" font-size="${fontSize}" font-weight="${font.weight}" font-style="${font.italic ? 'italic' : 'normal'}" letter-spacing="${font.spacing}"`;
    if (font.isBubble3d) {
      return `
        <text ${common} dx="4" dy="7" fill="${extrudeShadow}" fill-opacity="0.9">${escapeXml(line)}</text>
        <text ${common} fill="${lineFill}" filter="url(#textDrop)">${escapeXml(line)}</text>
      `;
    }
    if (font.isOutline) {
      return `
        <text ${common} fill="rgba(0,0,0,0.18)" stroke="${textColor}" stroke-width="2.6" stroke-linejoin="round" filter="url(#textDrop)">${escapeXml(line)}</text>
      `;
    }
    return `<text ${common} fill="${textColor}" filter="url(#textDrop)">${escapeXml(line)}</text>`;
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

  const pScale = 44 / PMUSIC_P_MARK_HEIGHT;
  const pWidth = Math.round(PMUSIC_P_MARK_WIDTH * pScale);
  const pMarkSvg = showMark
    ? `<g transform="translate(38, 34) scale(${pScale.toFixed(4)})">
         <path d="${PMUSIC_P_MARK_PATH}" fill="${textColor}" fill-opacity="0.95" fill-rule="evenodd"/>
       </g>
       ${
         templateId === 'gallery-multi'
           ? `<line x1="${38 + pWidth + 14}" y1="56" x2="556" y2="56" stroke="${textColor}" stroke-opacity="0.22" stroke-width="1.5"/>`
           : ''
       }`
    : '';

  const [r1, g1, b1] = hexToRgbTuple(c1);
  const [r2, g2, b2] = hexToRgbTuple(c2);
  const [r3, g3, b3] = hexToRgbTuple(c3);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="tileSheen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#272730"/>
      <stop offset="100%" stop-color="#0E0E12"/>
    </linearGradient>
    <radialGradient id="centerScrim" cx="50%" cy="50%" r="65%">
      <stop offset="0%" stop-color="#06060A" stop-opacity="0.62"/>
      <stop offset="68%" stop-color="#06060A" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#06060A" stop-opacity="0.78"/>
    </radialGradient>
    <linearGradient id="bottomScrim" x1="0" y1="0.22" x2="0" y2="1">
      <stop offset="0%" stop-color="${c1}" stop-opacity="0.06"/>
      <stop offset="62%" stop-color="${c1}" stop-opacity="0.52"/>
      <stop offset="100%" stop-color="${c1}" stop-opacity="0.9"/>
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
    <filter id="textDrop" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="6" stdDeviation="12" flood-color="#000000" flood-opacity="${isLightPaper ? '0.14' : '0.62'}"/>
    </filter>
    ${
      grainEnabled
        ? `<filter id="editorialGrain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.06"/></feComponentTransfer></filter>`
        : ''
    }
  </defs>
  ${renderEditorialComposition(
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
  )}
  ${grainEnabled ? '<rect width="600" height="600" filter="url(#editorialGrain)" opacity="0.6"/>' : ''}
  ${pMarkSvg}
  ${textLinesSvg}
  ${subtitleSvg}
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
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

  return {
    title: title.trim() || 'Mi Playlist',
    subtitle: '',
    templateId: preset.id,
    filterId: preset.id === 'gallery-multi' ? 'gallery-cream' : filter.id,
    bgId: preset.id === 'gallery-multi' ? 'gallery-cream' : filter.id,
    photoDataUrls,
    selectedPhotoIndex: photoDataUrls && photoDataUrls.length > 0
      ? Math.floor(Math.random() * photoDataUrls.length)
      : 0,
    tiltAngle: preset.defaultTilt,
    photoGap: preset.defaultGap,
    blurAmount: preset.defaultBlur,
    tintOpacity: preset.defaultTint,
    grainEnabled: preset.defaultGrain,
    showPMusicMark: true,
    fontId: font.id,
    textAlign,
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
  // Deterministic stride + seed offset so playlists with 60+ songs expose fresh covers each tap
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
