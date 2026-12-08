export type MixLogoKey = 'descubre' | 'mix01' | 'mix02' | 'discover';

export interface MixLogoSpec {
  key: MixLogoKey;
  src: string;
  isWide: boolean;
  accentHex: string;
  highlightHex: string;
  deepHex: string;
}

export const MIX_LOGO_SPECS: Record<MixLogoKey, MixLogoSpec> = {
  descubre: {
    key: 'descubre',
    src: './mix-logos/descubre.webp',
    isWide: true,
    accentHex: '#FACC15',
    highlightHex: '#FEF08A',
    deepHex: '#CA8A04',
  },
  mix01: {
    key: 'mix01',
    src: './mix-logos/mix01.webp',
    isWide: false,
    accentHex: '#A855F7',
    highlightHex: '#E9D5FF',
    deepHex: '#6D28D9',
  },
  mix02: {
    key: 'mix02',
    src: './mix-logos/mix02.webp',
    isWide: false,
    accentHex: '#FB923C',
    highlightHex: '#FED7AA',
    deepHex: '#EA580C',
  },
  discover: {
    key: 'discover',
    src: './mix-logos/discover.webp',
    isWide: true,
    accentHex: '#3B82F6',
    highlightHex: '#7DD3FC',
    deepHex: '#1D4ED8',
  },
};

export function resolveMixLogoSpec(
  id: string,
  title: string,
  variant?: string,
  labelRight?: string
): MixLogoSpec | null {
  const lowId = (id ?? '').toLowerCase();
  const lowTitle = (title ?? '').toLowerCase();

  if (variant === 'descubre' || lowId.includes('descubre') || lowTitle.includes('descubre')) {
    return MIX_LOGO_SPECS.descubre;
  }
  if (variant === 'discover' || lowId.includes('discover') || lowTitle.includes('discover')) {
    return MIX_LOGO_SPECS.discover;
  }

  const numMatch =
    /\b([1-9][0-9]?)\b/.exec(labelRight ?? '') ??
    /\b([1-9][0-9]?)\b/.exec(title ?? '') ??
    /mix[_-](\d+)/i.exec(id ?? '');
  if (variant === 'mix' || lowTitle.includes('mix') || lowId.includes('mix') || numMatch) {
    const rawNum = Number.parseInt(numMatch?.[1] ?? '1', 10) || 1;
    if (rawNum === 2) return MIX_LOGO_SPECS.mix02;
    if (rawNum === 1) return MIX_LOGO_SPECS.mix01;
  }

  return null;
}
