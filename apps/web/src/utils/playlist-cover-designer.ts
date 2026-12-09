export interface CoverDesignBackground {
  id: string;
  label: string;
  c1: string;
  c2: string;
  c3: string;
  text: string;
  muted: string;
  pillBg: string;
  pillText: string;
}

export const COVER_DESIGN_BACKGROUNDS: readonly CoverDesignBackground[] = [
  {
    id: 'dailymix-neon',
    label: 'Daily Mix',
    c1: '#190B2E',
    c2: '#6D28D9',
    c3: '#EC4899',
    text: '#FFFFFF',
    muted: 'rgba(255,255,255,0.78)',
    pillBg: 'rgba(255,255,255,0.92)',
    pillText: '#140924',
  },
  {
    id: 'obsidian',
    label: 'Obsidian',
    c1: '#0A0A0E',
    c2: '#1B1C24',
    c3: '#3B3F54',
    text: '#FFFFFF',
    muted: 'rgba(255,255,255,0.72)',
    pillBg: 'rgba(255,255,255,0.16)',
    pillText: '#FFFFFF',
  },
  {
    id: 'sunset-coral',
    label: 'Sunset',
    c1: '#230912',
    c2: '#DC2626',
    c3: '#F97316',
    text: '#FFFFFF',
    muted: 'rgba(255,240,235,0.82)',
    pillBg: 'rgba(255,255,255,0.92)',
    pillText: '#2A0A12',
  },
  {
    id: 'emerald-aura',
    label: 'Emerald',
    c1: '#041C14',
    c2: '#059669',
    c3: '#34D399',
    text: '#FFFFFF',
    muted: 'rgba(226,255,244,0.82)',
    pillBg: 'rgba(236,253,245,0.92)',
    pillText: '#042016',
  },
  {
    id: 'cyber-cyan',
    label: 'Cyber',
    c1: '#071426',
    c2: '#0284C7',
    c3: '#22D3EE',
    text: '#FFFFFF',
    muted: 'rgba(224,242,254,0.82)',
    pillBg: 'rgba(224,242,254,0.94)',
    pillText: '#071A2F',
  },
  {
    id: 'crimson-noir',
    label: 'Crimson',
    c1: '#140407',
    c2: '#881337',
    c3: '#F43F5E',
    text: '#FFF1F2',
    muted: 'rgba(255,228,230,0.80)',
    pillBg: 'rgba(255,241,242,0.92)',
    pillText: '#1F050B',
  },
  {
    id: 'solar-gold',
    label: 'Solar',
    c1: '#1C1003',
    c2: '#B45309',
    c3: '#FACC15',
    text: '#FFFFFF',
    muted: 'rgba(254,249,195,0.84)',
    pillBg: 'rgba(254,249,195,0.95)',
    pillText: '#241404',
  },
  {
    id: 'acid-lime',
    label: 'Acid',
    c1: '#0F1704',
    c2: '#4D7C0F',
    c3: '#A3E635',
    text: '#FFFFFF',
    muted: 'rgba(236,252,203,0.84)',
    pillBg: '#A3E635',
    pillText: '#0E1703',
  },
  {
    id: 'lavender-haze',
    label: 'Lavender',
    c1: '#1B1035',
    c2: '#4F46E5',
    c3: '#A78BFA',
    text: '#FFFFFF',
    muted: 'rgba(237,233,254,0.82)',
    pillBg: 'rgba(245,243,255,0.94)',
    pillText: '#1E1B4B',
  },
  {
    id: 'editorial-cream',
    label: 'Editorial',
    c1: '#EDE8DF',
    c2: '#D6CFC2',
    c3: '#BDB4A4',
    text: '#141210',
    muted: 'rgba(20,18,16,0.68)',
    pillBg: '#141210',
    pillText: '#F5F2EB',
  },
];

export const COVER_DESIGN_PATTERNS = [
  { id: 'dailymix', label: 'Daily Mix' },
  { id: 'clean', label: 'Limpio' },
  { id: 'vinyl', label: 'Vinilo' },
  { id: 'waves', label: 'Ondas' },
  { id: 'grid', label: 'Rejilla' },
] as const;

export const COVER_DESIGN_FONTS = [
  { id: 'impact', label: 'Impacto' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'condensed', label: 'Condensada' },
  { id: 'mono', label: 'Mono' },
  { id: 'minimal', label: 'Minimal' },
] as const;

export const COVER_DESIGN_BADGES = [
  { id: '', label: 'Ninguna' },
  { id: 'MIX', label: 'MIX' },
  { id: 'VIBES', label: 'VIBES' },
  { id: 'TOP', label: 'TOP' },
  { id: 'FAVS', label: 'FAVS' },
  { id: '2026', label: '2026' },
  { id: 'NIGHT', label: 'NIGHT' },
  { id: 'GYM', label: 'GYM' },
] as const;

export const COVER_DESIGN_ICONS = [
  { id: 'none', label: 'Sin icono' },
  { id: 'music', label: 'Nota' },
  { id: 'disc', label: 'Vinilo' },
  { id: 'flame', label: 'Fuego' },
  { id: 'heart', label: 'Like' },
  { id: 'sparkles', label: 'Brillo' },
  { id: 'zap', label: 'Rayo' },
  { id: 'star', label: 'Estrella' },
  { id: 'headphones', label: 'Cascos' },
] as const;

export type CoverDesignPatternId = (typeof COVER_DESIGN_PATTERNS)[number]['id'];
export type CoverDesignFontId = (typeof COVER_DESIGN_FONTS)[number]['id'];
export type CoverDesignIconId = (typeof COVER_DESIGN_ICONS)[number]['id'];

export interface PlaylistCoverDesignConfig {
  title: string;
  badge: string;
  bgId: string;
  patternId: CoverDesignPatternId;
  fontId: CoverDesignFontId;
  iconId: CoverDesignIconId;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapCoverTitleLines(rawTitle: string): string[] {
  const clean = (rawTitle || 'Mi Playlist').trim().replace(/\s+/g, ' ');
  if (!clean) return ['Mi Playlist'];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  const maxCharsPerLine = 13;
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === 2) break;
    }
  }
  if (current && lines.length < 3) {
    lines.push(current);
  }
  return lines.slice(0, 3).map((l) => (l.length > 16 ? `${l.slice(0, 15)}…` : l));
}

function renderPatternSvg(patternId: CoverDesignPatternId, bg: CoverDesignBackground): string {
  if (patternId === 'clean') {
    return `
      <rect width="512" height="512" fill="url(#mainBg)"/>
      <circle cx="420" cy="88" r="190" fill="${bg.c3}" fill-opacity="0.22"/>
    `;
  }
  if (patternId === 'vinyl') {
    return `
      <rect width="512" height="512" fill="url(#mainBg)"/>
      <circle cx="385" cy="145" r="210" fill="none" stroke="${bg.text}" stroke-opacity="0.12" stroke-width="2"/>
      <circle cx="385" cy="145" r="165" fill="none" stroke="${bg.text}" stroke-opacity="0.10" stroke-width="2"/>
      <circle cx="385" cy="145" r="120" fill="none" stroke="${bg.text}" stroke-opacity="0.14" stroke-width="2"/>
      <circle cx="385" cy="145" r="56" fill="${bg.c3}" fill-opacity="0.32"/>
      <circle cx="385" cy="145" r="16" fill="${bg.c1}"/>
    `;
  }
  if (patternId === 'waves') {
    return `
      <rect width="512" height="512" fill="url(#mainBg)"/>
      <path d="M-20 290 C 90 220, 210 360, 340 260 C 420 200, 480 230, 540 190 L 540 540 L -20 540 Z" fill="${bg.c2}" fill-opacity="0.32"/>
      <path d="M-20 355 C 120 290, 240 420, 390 320 C 460 275, 500 295, 540 275 L 540 540 L -20 540 Z" fill="${bg.c3}" fill-opacity="0.24"/>
      <path d="M-20 215 Q 140 155 270 215 T 535 195" fill="none" stroke="${bg.text}" stroke-opacity="0.18" stroke-width="2.5"/>
    `;
  }
  if (patternId === 'grid') {
    return `
      <rect width="512" height="512" fill="url(#mainBg)"/>
      <g stroke="${bg.text}" stroke-opacity="0.10" stroke-width="1.5">
        <line x1="0" y1="128" x2="512" y2="128"/>
        <line x1="0" y1="256" x2="512" y2="256"/>
        <line x1="0" y1="384" x2="512" y2="384"/>
        <line x1="128" y1="0" x2="128" y2="512"/>
        <line x1="256" y1="0" x2="256" y2="512"/>
        <line x1="384" y1="0" x2="384" y2="512"/>
      </g>
      <circle cx="384" cy="128" r="120" fill="${bg.c3}" fill-opacity="0.25"/>
    `;
  }
  // 'dailymix' default pattern
  return `
    <rect width="512" height="512" fill="url(#mainBg)"/>
    <circle cx="408" cy="112" r="175" fill="${bg.c3}" fill-opacity="0.34"/>
    <circle cx="110" cy="430" r="200" fill="${bg.c2}" fill-opacity="0.38"/>
    <rect x="-40" y="218" width="590" height="68" rx="34" transform="rotate(-14 256 256)" fill="${bg.text}" fill-opacity="0.09"/>
    <rect x="-20" y="302" width="560" height="22" rx="11" transform="rotate(-14 256 256)" fill="${bg.c3}" fill-opacity="0.38"/>
  `;
}

function renderIconSvg(iconId: CoverDesignIconId, color: string): string {
  if (iconId === 'none') return '';
  let shape = '';
  switch (iconId) {
    case 'music':
      shape = `<path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6Z" fill="${color}"/>`;
      break;
    case 'disc':
      shape = `<circle cx="12" cy="12" r="9" fill="none" stroke="${color}" stroke-width="2.2"/><circle cx="12" cy="12" r="2.8" fill="${color}"/>`;
      break;
    case 'flame':
      shape = `<path d="M12.5 2.5c.8 3.2-2.2 4.8-2.2 7.5 0 1.4 1 2.5 2.3 2.5 1.8 0 2.7-1.6 2.1-3.5 2.5 1.8 3.8 4.4 3.8 7A6.5 6.5 0 0 1 5.5 16c0-3.8 2.6-6.9 4.5-9 .8-.9 1.7-2.4 2.5-4.5Z" fill="${color}"/>`;
      break;
    case 'heart':
      shape = `<path d="M12 20.4s-7.5-4.7-9.2-9C1.6 8.3 3.7 5 7 5c1.9 0 3.7 1 5 2.7C13.3 6 15.1 5 17 5c3.3 0 5.4 3.3 4.2 6.4-1.7 4.3-9.2 9-9.2 9Z" fill="${color}"/>`;
      break;
    case 'sparkles':
      shape = `<path d="M12 2l2.1 5.9L20 10l-5.9 2.1L12 18l-2.1-5.9L4 10l5.9-2.1L12 2Zm7 14 1 2.8 2.8 1-2.8 1L19 23.6l-1-2.8-2.8-1 2.8-1L19 16Z" fill="${color}"/>`;
      break;
    case 'zap':
      shape = `<path d="M13.2 2L4.5 13.2h6.3L9.6 22l9.9-12h-6.4L13.2 2Z" fill="${color}"/>`;
      break;
    case 'star':
      shape = `<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.3l-5.9 3.2 1.2-6.5L2.5 9.4l6.6-.9L12 2.5Z" fill="${color}"/>`;
      break;
    case 'headphones':
      shape = `<path d="M4 14a8 8 0 0 1 16 0v4a2 2 0 0 1-2 2h-1.5v-6H20m-16 0h3.5v6H6a2 2 0 0 1-2-2v-4Z" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
  }
  return `<g transform="translate(402 44) scale(2.4)">${shape}</g>`;
}

function resolveFontAttrs(fontId: CoverDesignFontId): {
  family: string;
  weight: string;
  spacing: string;
  transformUpper: boolean;
  italic: boolean;
} {
  switch (fontId) {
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
        weight: '800',
        spacing: '1px',
        transformUpper: true,
        italic: false,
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
        spacing: '-1px',
        transformUpper: false,
        italic: false,
      };
    case 'impact':
    default:
      return {
        family: "'Plus Jakarta Sans',system-ui,-apple-system,'Segoe UI',sans-serif",
        weight: '900',
        spacing: '-2.2px',
        transformUpper: false,
        italic: false,
      };
  }
}

export function buildDesignedPlaylistCoverDataUrl(config: PlaylistCoverDesignConfig): string {
  const bg =
    COVER_DESIGN_BACKGROUNDS.find((b) => b.id === config.bgId) ?? COVER_DESIGN_BACKGROUNDS[0]!;
  const font = resolveFontAttrs(config.fontId);
  const rawTitle = font.transformUpper ? config.title.toUpperCase() : config.title;
  const lines = wrapCoverTitleLines(rawTitle);
  const fontSize = lines.length === 1 ? 66 : lines.length === 2 ? 58 : 48;
  const lineHeight = Math.round(fontSize * 1.12);
  const startY = 448 - (lines.length - 1) * lineHeight;

  const badgeTrim = config.badge.trim().toUpperCase();
  const badgeWidth = Math.max(76, badgeTrim.length * 14 + 34);
  const badgeSvg = badgeTrim
    ? `<rect x="38" y="42" width="${badgeWidth}" height="38" rx="19" fill="${bg.pillBg}"/>
       <text x="${38 + badgeWidth / 2}" y="67" text-anchor="middle" font-family="'Plus Jakarta Sans',system-ui,sans-serif" font-size="18" font-weight="900" letter-spacing="1.6" fill="${bg.pillText}">${escapeXml(badgeTrim)}</text>`
    : '';

  const textLinesSvg = lines
    .map(
      (line, idx) =>
        `<text x="38" y="${startY + idx * lineHeight}" font-family="${font.family}" font-size="${fontSize}" font-weight="${font.weight}" font-style="${font.italic ? 'italic' : 'normal'}" letter-spacing="${font.spacing}" fill="${bg.text}">${escapeXml(line)}</text>`
    )
    .join('\n  ');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="mainBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg.c1}"/>
      <stop offset="56%" stop-color="${bg.c2}"/>
      <stop offset="100%" stop-color="${bg.c3}" stop-opacity="0.88"/>
    </linearGradient>
    <linearGradient id="bottomLegibility" x1="0" y1="0.35" x2="0" y2="1">
      <stop offset="0%" stop-color="${bg.c1}" stop-opacity="0"/>
      <stop offset="100%" stop-color="${bg.c1}" stop-opacity="0.62"/>
    </linearGradient>
  </defs>
  ${renderPatternSvg(config.patternId, bg)}
  <rect width="512" height="512" fill="url(#bottomLegibility)"/>
  ${badgeSvg}
  ${renderIconSvg(config.iconId, bg.text)}
  ${textLinesSvg}
  <rect x="38" y="472" width="68" height="5" rx="2.5" fill="${bg.muted}"/>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function randomizePlaylistCoverDesign(title: string): PlaylistCoverDesignConfig {
  const bg =
    COVER_DESIGN_BACKGROUNDS[Math.floor(Math.random() * COVER_DESIGN_BACKGROUNDS.length)]!;
  const pattern =
    COVER_DESIGN_PATTERNS[Math.floor(Math.random() * COVER_DESIGN_PATTERNS.length)]!.id;
  const font =
    COVER_DESIGN_FONTS[Math.floor(Math.random() * COVER_DESIGN_FONTS.length)]!.id;
  const badge =
    COVER_DESIGN_BADGES[Math.floor(Math.random() * COVER_DESIGN_BADGES.length)]!.id;
  const icon =
    COVER_DESIGN_ICONS[Math.floor(Math.random() * COVER_DESIGN_ICONS.length)]!.id;
  return {
    title: title.trim() || 'Mi Playlist',
    badge,
    bgId: bg.id,
    patternId: pattern,
    fontId: font,
    iconId: icon,
  };
}
