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
}

export const COVER_DESIGN_BACKGROUNDS: readonly CoverDesignBackground[] = [
  {
    id: 'dailymix-neon',
    label: 'Violeta Mix',
    c1: '#140826',
    c2: '#6D28D9',
    c3: '#EC4899',
    text: '#FFFFFF',
    muted: 'rgba(255,255,255,0.78)',
  },
  {
    id: 'discover-cobalt',
    label: 'Discover Azul',
    c1: '#05152E',
    c2: '#1D4ED8',
    c3: '#38BDF8',
    text: '#FFFFFF',
    muted: 'rgba(224,242,254,0.82)',
  },
  {
    id: 'emerald-aura',
    label: 'Esmeralda',
    c1: '#031912',
    c2: '#059669',
    c3: '#34D399',
    text: '#FFFFFF',
    muted: 'rgba(226,255,244,0.82)',
  },
  {
    id: 'sunset-coral',
    label: 'Ámbar Mix',
    c1: '#23090E',
    c2: '#DC2626',
    c3: '#FB923C',
    text: '#FFFFFF',
    muted: 'rgba(255,240,235,0.84)',
  },
  {
    id: 'obsidian',
    label: 'Obsidian',
    c1: '#07070A',
    c2: '#181820',
    c3: '#52525E',
    text: '#FFFFFF',
    muted: 'rgba(255,255,255,0.72)',
  },
  {
    id: 'crimson-noir',
    label: 'Carmesí',
    c1: '#140307',
    c2: '#9F1239',
    c3: '#FB7185',
    text: '#FFF1F2',
    muted: 'rgba(255,228,230,0.82)',
  },
  {
    id: 'cyber-cyan',
    label: 'Cian Eléctrico',
    c1: '#051624',
    c2: '#0284C7',
    c3: '#22D3EE',
    text: '#FFFFFF',
    muted: 'rgba(224,242,254,0.82)',
  },
  {
    id: 'solar-gold',
    label: 'Oro Solar',
    c1: '#1A0F03',
    c2: '#B45309',
    c3: '#FACC15',
    text: '#FFFFFF',
    muted: 'rgba(254,249,195,0.85)',
  },
  {
    id: 'acid-lime',
    label: 'Lima',
    c1: '#0D1504',
    c2: '#4D7C0F',
    c3: '#A3E635',
    text: '#FFFFFF',
    muted: 'rgba(236,252,203,0.84)',
  },
  {
    id: 'lavender-haze',
    label: 'Índigo',
    c1: '#150D2E',
    c2: '#4F46E5',
    c3: '#A78BFA',
    text: '#FFFFFF',
    muted: 'rgba(237,233,254,0.84)',
  },
  {
    id: 'magenta-pulse',
    label: 'Fucsia',
    c1: '#1F051A',
    c2: '#A21CAF',
    c3: '#F472B6',
    text: '#FFFFFF',
    muted: 'rgba(253,242,248,0.84)',
  },
  {
    id: 'editorial-cream',
    label: 'Galería',
    c1: '#F3EFE6',
    c2: '#DFD8CA',
    c3: '#BEB5A3',
    text: '#141210',
    muted: 'rgba(20,18,16,0.68)',
    isLight: true,
  },
];

export const COVER_EDITORIAL_PRESETS = [
  {
    id: 'editorial-mosaic',
    label: 'Mosaico',
    description: 'Collage de la playlist con velo editorial pMusic',
    defaultBgId: 'dailymix-neon',
    defaultBgMode: 'mosaic',
    defaultFontId: 'impact',
    defaultAlign: 'bottom-left',
    defaultBlur: 0,
    defaultTint: 52,
    defaultGrain: true,
  },
  {
    id: 'daily-mix-3d',
    label: 'Daily Mix',
    description: 'Estilo editorial pMusic con letra 3D y luz diagonal',
    defaultBgId: 'discover-cobalt',
    defaultBgMode: 'mosaic',
    defaultFontId: 'bubble3d',
    defaultAlign: 'center',
    defaultBlur: 6,
    defaultTint: 62,
    defaultGrain: true,
  },
  {
    id: 'poster-editorial',
    label: 'Póster',
    description: 'Titular de impacto sobre foto o degradado profundo',
    defaultBgId: 'sunset-coral',
    defaultBgMode: 'photo',
    defaultFontId: 'condensed',
    defaultAlign: 'bottom-left',
    defaultBlur: 2,
    defaultTint: 58,
    defaultGrain: true,
  },
  {
    id: 'duotone-studio',
    label: 'Duotono',
    description: 'Filtro duotono de alto contraste con aire de revista',
    defaultBgId: 'crimson-noir',
    defaultBgMode: 'mosaic',
    defaultFontId: 'editorial',
    defaultAlign: 'bottom-left',
    defaultBlur: 0,
    defaultTint: 48,
    defaultGrain: true,
  },
  {
    id: 'obsidian-aura',
    label: 'Obsidian',
    description: 'Negro OLED con auras cromáticas limpias y minimalismo',
    defaultBgId: 'cyber-cyan',
    defaultBgMode: 'art',
    defaultFontId: 'minimal',
    defaultAlign: 'bottom-left',
    defaultBlur: 0,
    defaultTint: 65,
    defaultGrain: true,
  },
  {
    id: 'vinyl-edition',
    label: 'Vinilo',
    description: 'Edición disco de colección con surcos y sello central',
    defaultBgId: 'emerald-aura',
    defaultBgMode: 'art',
    defaultFontId: 'impact',
    defaultAlign: 'bottom-left',
    defaultBlur: 0,
    defaultTint: 54,
    defaultGrain: false,
  },
  {
    id: 'editorial-paper',
    label: 'Galería',
    description: 'Lámina clara de estudio con tipografía serif elegante',
    defaultBgId: 'editorial-cream',
    defaultBgMode: 'photo',
    defaultFontId: 'editorial',
    defaultAlign: 'top-left',
    defaultBlur: 0,
    defaultTint: 25,
    defaultGrain: true,
  },
  {
    id: 'prism-glow',
    label: 'Prisma',
    description: 'Haces de luz cristalinos sobre color vibrante',
    defaultBgId: 'lavender-haze',
    defaultBgMode: 'art',
    defaultFontId: 'outline',
    defaultAlign: 'center',
    defaultBlur: 0,
    defaultTint: 58,
    defaultGrain: false,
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
  { id: 'impact', label: 'Display' },
  { id: 'bubble3d', label: 'Daily 3D' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'condensed', label: 'Póster' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'outline', label: 'Contorno' },
  { id: 'mono', label: 'Mono' },
] as const;

// Legacy exports kept empty/typed for backward compatibility with older tests/callers.
export const COVER_DESIGN_BADGES = [{ id: '', label: 'Ninguna' }] as const;
export const COVER_DESIGN_ICONS = [{ id: 'none', label: 'Sin icono' }] as const;

export type CoverEditorialTemplateId = (typeof COVER_EDITORIAL_PRESETS)[number]['id'];
export type CoverDesignBgMode = 'mosaic' | 'photo' | 'art';
export type CoverDesignTextAlign = 'bottom-left' | 'center' | 'top-left' | 'split';
export type CoverDesignPatternId = (typeof COVER_DESIGN_PATTERNS)[number]['id'];
export type CoverDesignFontId = (typeof COVER_DESIGN_FONTS)[number]['id'];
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
  templateId?: CoverEditorialTemplateId;
  bgMode?: CoverDesignBgMode;
  bgId: string;
  customColor1?: string;
  customColor2?: string;
  photoDataUrls?: string[];
  selectedPhotoIndex?: number;
  blurAmount?: number;
  tintOpacity?: number;
  grainEnabled?: boolean;
  showPMusicMark?: boolean;
  fontId: CoverDesignFontId;
  textAlign?: CoverDesignTextAlign;
  titleScale?: number;
  textColor?: string;
  patternId?: CoverDesignPatternId;
  /** Deprecated legacy fields ignored in editorial rendering */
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

function isHexBright(hex: string): boolean {
  const [r, g, b] = hexToRgbTuple(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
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
  return lines.slice(0, 3).map((l) => (l.length > maxCharsPerLine + 3 ? `${l.slice(0, maxCharsPerLine + 2)}…` : l));
}

function resolveTemplateFromLegacyPattern(patternId?: CoverDesignPatternId): CoverEditorialTemplateId {
  if (patternId === 'vinyl') return 'vinyl-edition';
  if (patternId === 'waves') return 'prism-glow';
  if (patternId === 'clean') return 'obsidian-aura';
  if (patternId === 'grid') return 'poster-editorial';
  return 'editorial-mosaic';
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
        spacing: '1.2px',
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

function renderArtworkLayer(
  templateId: CoverEditorialTemplateId,
  bgMode: CoverDesignBgMode,
  photos: string[],
  selectedPhotoIndex: number,
  c1: string,
  c2: string,
  c3: string,
  textColor: string,
  blurAmount: number,
  tintOpacity: number
): string {
  const safePhotos = photos.filter((u) => typeof u === 'string' && u.startsWith('data:image/'));
  const hasPhotos = safePhotos.length > 0 && bgMode !== 'art';
  const filterAttr = blurAmount > 0 ? ' filter="url(#bgBlur)"' : '';
  const duotoneFilter = templateId === 'duotone-studio' ? ' filter="url(#duotoneMap)"' : '';

  let baseLayer = '';

  if (templateId === 'editorial-paper') {
    const pick = safePhotos[selectedPhotoIndex % Math.max(1, safePhotos.length)];
    baseLayer = `
      <rect width="600" height="600" fill="${c1}"/>
      <circle cx="520" cy="95" r="240" fill="${c3}" fill-opacity="0.24"/>
      <circle cx="95" cy="525" r="210" fill="${c2}" fill-opacity="0.34"/>
      ${
        pick
          ? `<clipPath id="paperFrame"><rect x="44" y="190" width="512" height="366" rx="22"/></clipPath>
             <image href="${escapeXml(pick)}" x="44" y="190" width="512" height="366" preserveAspectRatio="xMidYMid slice" clip-path="url(#paperFrame)"/>
             <rect x="44" y="190" width="512" height="366" rx="22" fill="${c1}" fill-opacity="${Math.min(0.45, (tintOpacity / 100) * 0.4)}"/>`
          : `<rect x="44" y="190" width="512" height="366" rx="22" fill="url(#mainBg)"/>
             <circle cx="380" cy="340" r="145" fill="${c3}" fill-opacity="0.45"/>`
      }
    `;
    return baseLayer;
  }

  if (hasPhotos && bgMode === 'mosaic' && safePhotos.length >= 2) {
    const tiles = Array.from({ length: 4 }, (_, i) => safePhotos[i % safePhotos.length]!);
    const coords = [
      [0, 0],
      [300, 0],
      [0, 300],
      [300, 300],
    ];
    baseLayer = `
      <g${duotoneFilter}${filterAttr}>
        ${tiles
          .map(
            (src, i) =>
              `<image href="${escapeXml(src)}" x="${coords[i]![0]}" y="${coords[i]![1]}" width="302" height="302" preserveAspectRatio="xMidYMid slice"/>`
          )
          .join('\n        ')}
      </g>
    `;
  } else if (hasPhotos) {
    const pick = safePhotos[selectedPhotoIndex % safePhotos.length]!;
    baseLayer = `
      <g${duotoneFilter}${filterAttr}>
        <image href="${escapeXml(pick)}" x="-16" y="-16" width="632" height="632" preserveAspectRatio="xMidYMid slice"/>
      </g>
    `;
  } else {
    baseLayer = `
      <rect width="600" height="600" fill="url(#mainBg)"/>
      <circle cx="485" cy="115" r="245" fill="${c3}" fill-opacity="0.42"/>
      <circle cx="115" cy="495" r="260" fill="${c2}" fill-opacity="0.48"/>
      <ellipse cx="300" cy="300" rx="290" ry="185" transform="rotate(-24 300 300)" fill="${c3}" fill-opacity="0.16"/>
    `;
  }

  const glazeOpacity = Math.max(0.08, Math.min(0.92, tintOpacity / 100));
  const colorWash = hasPhotos
    ? `<rect width="600" height="600" fill="url(#mainBg)" fill-opacity="${glazeOpacity.toFixed(2)}"/>`
    : '';

  let decorLayer = '';
  if (templateId === 'daily-mix-3d') {
    decorLayer = `
      <circle cx="510" cy="86" r="210" fill="${c3}" fill-opacity="0.34"/>
      <rect x="-80" y="218" width="760" height="106" rx="53" transform="rotate(-14 300 300)" fill="#FFFFFF" fill-opacity="0.09"/>
      <rect x="-50" y="346" width="700" height="28" rx="14" transform="rotate(-14 300 300)" fill="${c3}" fill-opacity="0.35"/>
    `;
  } else if (templateId === 'obsidian-aura') {
    decorLayer = `
      <rect width="600" height="600" fill="#06060A" fill-opacity="0.72"/>
      <circle cx="470" cy="140" r="220" fill="${c2}" fill-opacity="0.42"/>
      <circle cx="170" cy="445" r="190" fill="${c3}" fill-opacity="0.36"/>
    `;
  } else if (templateId === 'vinyl-edition') {
    decorLayer = `
      <circle cx="420" cy="210" r="225" fill="#09090D" fill-opacity="0.78"/>
      <circle cx="420" cy="210" r="196" fill="none" stroke="${textColor}" stroke-opacity="0.11" stroke-width="1.5"/>
      <circle cx="420" cy="210" r="158" fill="none" stroke="${textColor}" stroke-opacity="0.09" stroke-width="1.5"/>
      <circle cx="420" cy="210" r="118" fill="none" stroke="${textColor}" stroke-opacity="0.12" stroke-width="1.5"/>
      <circle cx="420" cy="210" r="72" fill="${c3}" fill-opacity="0.88"/>
      <circle cx="420" cy="210" r="20" fill="${c1}"/>
    `;
  } else if (templateId === 'prism-glow') {
    decorLayer = `
      <polygon points="90,0 265,0 470,600 290,600" fill="${c3}" fill-opacity="0.22"/>
      <polygon points="290,0 430,0 600,490 600,600 500,600" fill="#FFFFFF" fill-opacity="0.10"/>
      <circle cx="300" cy="285" r="205" fill="${c2}" fill-opacity="0.26"/>
    `;
  } else if (templateId === 'poster-editorial') {
    decorLayer = `
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
      <circle cx="515" cy="78" r="135" fill="${c3}" fill-opacity="0.22"/>
    `;
  } else {
    decorLayer = `
      <rect width="600" height="600" fill="url(#bottomScrim)"/>
      <circle cx="105" cy="95" r="170" fill="${c2}" fill-opacity="0.22"/>
    `;
  }

  return `${baseLayer}\n  ${colorWash}\n  ${decorLayer}`;
}

export function buildDesignedPlaylistCoverDataUrl(config: PlaylistCoverDesignConfig): string {
  const preset =
    COVER_EDITORIAL_PRESETS.find((p) => p.id === config.templateId) ??
    COVER_EDITORIAL_PRESETS.find(
      (p) => p.id === resolveTemplateFromLegacyPattern(config.patternId)
    ) ??
    COVER_EDITORIAL_PRESETS[0]!;

  const palette =
    COVER_DESIGN_BACKGROUNDS.find((b) => b.id === config.bgId) ?? COVER_DESIGN_BACKGROUNDS[0]!;

  const c2 = config.customColor1 || palette.c2;
  const c3 = config.customColor2 || palette.c3;
  const c1 = config.customColor1
    ? isHexBright(config.customColor1)
      ? mixHex(config.customColor1, '#EAE4D8', 0.25)
      : mixHex(config.customColor1, '#07070B', 0.68)
    : palette.c1;

  const isLightPalette = Boolean(palette.isLight && !config.customColor1) || preset.id === 'editorial-paper';
  const textColor =
    config.textColor || (preset.id === 'editorial-paper' ? '#141210' : palette.text);
  const mutedColor = isLightPalette ? 'rgba(20,18,16,0.68)' : 'rgba(255,255,255,0.74)';

  const templateId = preset.id;
  const bgMode: CoverDesignBgMode = config.bgMode ?? preset.defaultBgMode;
  const font = resolveFontAttrs(config.fontId ?? preset.defaultFontId);
  const textAlign: CoverDesignTextAlign = config.textAlign ?? preset.defaultAlign;
  const blurAmount = config.blurAmount ?? preset.defaultBlur;
  const tintOpacity = config.tintOpacity ?? preset.defaultTint;
  const grainEnabled = config.grainEnabled ?? preset.defaultGrain;
  const showMark = config.showPMusicMark ?? true;
  const scaleFactor = Math.max(0.75, Math.min(1.35, config.titleScale ?? 1));

  const rawTitle = font.transformUpper ? config.title.toUpperCase() : config.title;
  const lines = wrapCoverTitleLines(rawTitle, scaleFactor > 1.12 ? 10 : 12);
  const baseFontSize = lines.length === 1 ? 80 : lines.length === 2 ? 68 : 56;
  const fontSize = Math.round(baseFontSize * scaleFactor);
  const lineHeight = Math.round(fontSize * 1.04);

  const isCentered = textAlign === 'center';
  const isTop = textAlign === 'top-left' || templateId === 'editorial-paper';
  const isSplit = textAlign === 'split';
  const xPos = isCentered ? 300 : 44;
  const anchorAttr = isCentered ? ' text-anchor="middle"' : '';

  const blockHeight = lines.length * lineHeight;
  let startY = 532 - (lines.length - 1) * lineHeight;
  if (isCentered) {
    startY = Math.round(308 - blockHeight / 2 + fontSize * 0.8);
  } else if (isTop) {
    startY = showMark ? 132 : 96;
  } else if (isSplit) {
    startY = 188;
  }

  const extrudeColor = isLightPalette ? mixHex(c2, '#141210', 0.35) : mixHex(c1, c2, 0.55);

  const renderTextBlock = (line: string, y: number): string => {
    const common = `x="${xPos}" y="${y}"${anchorAttr} font-family="${font.family}" font-size="${fontSize}" font-weight="${font.weight}" font-style="${font.italic ? 'italic' : 'normal'}" letter-spacing="${font.spacing}"`;
    if (font.isBubble3d) {
      return `
        <text ${common} dx="5" dy="7" fill="${extrudeColor}" fill-opacity="0.88">${escapeXml(line)}</text>
        <text ${common} dx="2.5" dy="3.5" fill="${mixHex(c3, '#000000', 0.45)}" fill-opacity="0.72">${escapeXml(line)}</text>
        <text ${common} fill="${textColor}" filter="url(#textDrop)">${escapeXml(line)}</text>
      `;
    }
    if (font.isOutline) {
      return `
        <text ${common} fill="${c2}" fill-opacity="0.18" stroke="${textColor}" stroke-width="2.5" stroke-linejoin="round">${escapeXml(line)}</text>
      `;
    }
    return `<text ${common} fill="${textColor}" filter="url(#textDrop)">${escapeXml(line)}</text>`;
  };

  const textLinesSvg = lines
    .map((line, idx) => renderTextBlock(line, startY + idx * lineHeight))
    .join('\n  ');

  const subtitleClean = (config.subtitle ?? '').trim();
  const subtitleY = isTop
    ? startY + lines.length * lineHeight - lineHeight + 34
    : isCentered
      ? startY + (lines.length - 1) * lineHeight + 38
      : startY + (lines.length - 1) * lineHeight + 32;

  const subtitleSvg = subtitleClean
    ? `<text x="${xPos}" y="${Math.min(572, subtitleY)}"${anchorAttr} font-family="'Plus Jakarta Sans',system-ui,sans-serif" font-size="22" font-weight="600" letter-spacing="0.3px" fill="${mutedColor}">${escapeXml(subtitleClean.slice(0, 44))}</text>`
    : '';

  const pScale = 44 / PMUSIC_P_MARK_HEIGHT;
  const pWidth = Math.round(PMUSIC_P_MARK_WIDTH * pScale);
  const pMarkSvg = showMark
    ? `<g transform="translate(42, 36) scale(${pScale.toFixed(4)})">
         <path d="${PMUSIC_P_MARK_PATH}" fill="${textColor}" fill-opacity="0.94" fill-rule="evenodd"/>
       </g>
       <rect x="${42 + pWidth + 14}" y="57" width="24" height="3.5" rx="1.75" fill="${textColor}" fill-opacity="0.45"/>`
    : '';

  const [r2, g2, b2] = hexToRgbTuple(c2);
  const [r3, g3, b3] = hexToRgbTuple(c3);
  const [r1, g1, b1] = hexToRgbTuple(c1);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="mainBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="52%" stop-color="${c2}"/>
      <stop offset="100%" stop-color="${c3}" stop-opacity="0.94"/>
    </linearGradient>
    <linearGradient id="bottomScrim" x1="0" y1="0.25" x2="0" y2="1">
      <stop offset="0%" stop-color="${c1}" stop-opacity="0.06"/>
      <stop offset="65%" stop-color="${c1}" stop-opacity="0.48"/>
      <stop offset="100%" stop-color="${c1}" stop-opacity="0.88"/>
    </linearGradient>
    ${
      blurAmount > 0
        ? `<filter id="bgBlur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${blurAmount}"/></filter>`
        : ''
    }
    ${
      templateId === 'duotone-studio'
        ? `<filter id="duotoneMap" color-interpolation-filters="sRGB">
             <feColorMatrix type="matrix" values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 1 0"/>
             <feComponentTransfer>
               <feFuncR type="table" tableValues="${(r1 / 255).toFixed(3)} ${(r2 / 255).toFixed(3)} ${(r3 / 255).toFixed(3)}"/>
               <feFuncG type="table" tableValues="${(g1 / 255).toFixed(3)} ${(g2 / 255).toFixed(3)} ${(g3 / 255).toFixed(3)}"/>
               <feFuncB type="table" tableValues="${(b1 / 255).toFixed(3)} ${(b2 / 255).toFixed(3)} ${(b3 / 255).toFixed(3)}"/>
             </feComponentTransfer>
           </filter>`
        : ''
    }
    <filter id="textDrop" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000000" flood-opacity="${isLightPalette ? '0.12' : '0.45'}"/>
    </filter>
    ${
      grainEnabled
        ? `<filter id="editorialGrain"><feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.055"/></feComponentTransfer></filter>`
        : ''
    }
  </defs>
  ${renderArtworkLayer(
    templateId,
    bgMode,
    config.photoDataUrls ?? [],
    config.selectedPhotoIndex ?? 0,
    c1,
    c2,
    c3,
    textColor,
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
  const palette =
    COVER_DESIGN_BACKGROUNDS[Math.floor(Math.random() * COVER_DESIGN_BACKGROUNDS.length)]!;
  const font = COVER_DESIGN_FONTS[Math.floor(Math.random() * COVER_DESIGN_FONTS.length)]!;
  const aligns: CoverDesignTextAlign[] = ['bottom-left', 'center', 'top-left'];
  const textAlign = aligns[Math.floor(Math.random() * aligns.length)]!;

  return {
    title: title.trim() || 'Mi Playlist',
    subtitle: '',
    templateId: preset.id,
    bgMode: photoDataUrls && photoDataUrls.length > 0 ? preset.defaultBgMode : 'art',
    bgId: preset.id === 'editorial-paper' ? 'editorial-cream' : palette.id,
    photoDataUrls,
    selectedPhotoIndex: 0,
    blurAmount: preset.defaultBlur,
    tintOpacity: preset.defaultTint,
    grainEnabled: preset.defaultGrain,
    showPMusicMark: true,
    fontId: font.id,
    textAlign,
    titleScale: 1,
  };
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
          canvas.width = 180;
          canvas.height = 180;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          const minSide = Math.min(img.naturalWidth || 180, img.naturalHeight || 180);
          const sx = Math.max(0, Math.floor(((img.naturalWidth || minSide) - minSide) / 2));
          const sy = Math.max(0, Math.floor(((img.naturalHeight || minSide) - minSide) / 2));
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, 180, 180);
          resolve(canvas.toDataURL('image/jpeg', 0.65));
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
  maxCount = 4
): Promise<string[]> {
  const uniqueUrls = Array.from(
    new Set(
      tracks
        .map((t) => (t.thumbnailHighUrl ?? t.thumbnailUrl ?? '').trim())
        .filter(Boolean)
    )
  ).slice(0, maxCount * 2);

  if (uniqueUrls.length === 0) return [];
  const loaded = await Promise.all(uniqueUrls.map((u) => imageUrlToCompactDataUrl(u)));
  return loaded.filter((u): u is string => Boolean(u)).slice(0, maxCount);
}
