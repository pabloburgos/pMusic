import { setDesktopTitleBarOverlay } from '../platform/web-bridge.ts';

export type PMusicThemeId =
  | 'obsidian'
  | 'nordic-light'
  | 'vinyl-amber'
  | 'cyber-indigo'
  | 'emerald-forest'
  | 'crimson-rose';

export type PMusicPlayerBarStyle =
  | 'classic-center'
  | 'ambient-dock'
  | 'floating-island'
  | 'minimal-wave';

export type PMusicAccentPresetId =
  | 'auto'
  | 'white'
  | 'amber'
  | 'violet'
  | 'emerald'
  | 'rose'
  | 'cyan';

export interface PMusicAccentPreset {
  id: PMusicAccentPresetId;
  label: string;
  swatchHex: string;
  darkPrimary: string;
  darkFg: string;
  lightPrimary: string;
  lightFg: string;
}

export const PMUSIC_ACCENT_PRESETS: readonly PMusicAccentPreset[] = [
  {
    id: 'auto',
    label: 'Del tema',
    swatchHex: 'linear-gradient(135deg, #FFFFFF 0%, #C084FC 50%, #F59E0B 100%)',
    darkPrimary: '',
    darkFg: '',
    lightPrimary: '',
    lightFg: '',
  },
] as const;

/**
 * Normalizes any persisted legacy theme ID into the two supported themes:
 * Dark (`obsidian`) or Warm Cream Light (`nordic-light`).
 */
export function normalizeThemeId(id: string | null | undefined): 'obsidian' | 'nordic-light' {
  return id === 'nordic-light' ? 'nordic-light' : 'obsidian';
}

export function applyAccentOverride(
  _accentId: PMusicAccentPresetId,
  _themeId: PMusicThemeId
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.removeProperty('--pm-accent-primary');
  root.style.removeProperty('--pm-accent-fg');
}

export interface PMusicThemeDefinition {
  id: 'obsidian' | 'nordic-light';
  name: string;
  tagline: string;
  isLight: boolean;
  fontLabel: string;
  titleBarColor: string;
  titleBarSymbolColor: string;
  swatches: readonly [string, string, string, string];
}

export const PMUSIC_THEMES: readonly PMusicThemeDefinition[] = [
  {
    id: 'obsidian',
    name: 'Oscuro',
    tagline: 'Negro OLED y superficies mate oscuras',
    isLight: false,
    fontLabel: 'Bricolage + Jakarta',
    titleBarColor: '#000000',
    titleBarSymbolColor: '#B4B4BE',
    swatches: ['#000000', '#121212', '#1F1F1F', '#F5F5F7'],
  },
  {
    id: 'nordic-light',
    name: 'Claro',
    tagline: 'Tonos crema cálidos sin blancos puros',
    isLight: true,
    fontLabel: 'Bricolage + Jakarta',
    titleBarColor: '#EBE4D7',
    titleBarSymbolColor: '#1C1915',
    swatches: ['#EBE4D7', '#F4EFE6', '#DDD4C4', '#1C1915'],
  },
] as const;

export function getThemeDefinition(id: PMusicThemeId): PMusicThemeDefinition {
  const normalized = normalizeThemeId(id);
  return PMUSIC_THEMES.find((t) => t.id === normalized) ?? PMUSIC_THEMES[0]!;
}

export function applyPMusicTheme(themeId: PMusicThemeId): void {
  if (typeof document === 'undefined') return;
  const def = getThemeDefinition(themeId);
  const root = document.documentElement;
  root.dataset.theme = def.id;
  root.classList.toggle('dark', !def.isLight);
  root.classList.toggle('light', def.isLight);
  root.style.colorScheme = def.isLight ? 'light' : 'dark';

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', def.titleBarColor);
  }

  void setDesktopTitleBarOverlay({
    color: def.titleBarColor,
    symbolColor: def.titleBarSymbolColor,
    height: 48,
  });
}
