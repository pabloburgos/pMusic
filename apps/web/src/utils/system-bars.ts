export const THEME_SOLID_BG: Record<string, string> = {
  obsidian: '#000000',
  'nordic-light': '#EBE4D7',
  'vinyl-amber': '#120C08',
  'cyber-indigo': '#070919',
  'emerald-forest': '#05100B',
  'crimson-rose': '#13070B',
};

export const THEME_MOBILE_NAV_BG: Record<string, string> = {
  obsidian: '#141416',
  'nordic-light': '#E5DDD0',
  'vinyl-amber': '#141416',
  'cyber-indigo': '#141416',
  'emerald-forest': '#141416',
  'crimson-rose': '#141416',
};

export interface NativeSystemBarOptions {
  nowPlayingOpen: boolean;
  isLightBackdrop: boolean;
  themeId: string;
  transparentStatusBar?: boolean;
  isLightStatusBar?: boolean;
}

/**
 * Keeps Android status & navigation bar backgrounds and icon luminance synchronized
 * with the docked mobile grey navigation bar (#141416), active app theme,
 * transparent full-bleed hero banners, or fullscreen Now Playing.
 */
export function syncNativeSystemBars(opts: NativeSystemBarOptions): void {
  if (typeof window === 'undefined') return;
  try {
    const bg = THEME_SOLID_BG[opts.themeId] ?? '#000000';
    const navBg = THEME_MOBILE_NAV_BG[opts.themeId] ?? '#141416';
    const isLightTheme = opts.themeId === 'nordic-light';
    const darkStatusIcons = opts.nowPlayingOpen
      ? Boolean(opts.isLightBackdrop)
      : opts.transparentStatusBar
        ? Boolean(opts.isLightStatusBar ?? isLightTheme)
        : isLightTheme;
    const targetThemeColor = opts.nowPlayingOpen
      ? opts.isLightBackdrop
        ? '#EDE6D8'
        : '#000000'
      : opts.transparentStatusBar && darkStatusIcons
        ? '#EDE6D8'
        : bg;

    if (typeof document !== 'undefined') {
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', targetThemeColor);
      }
    }

    const nativeBridge = (
      window as unknown as {
        PMusicNative?: {
          setSystemBarsAppearance?: (
            darkIcons: boolean,
            statusBarHex: string,
            navBarHex: string
          ) => void;
          setSystemBarsSplitAppearance?: (
            darkStatusIcons: boolean,
            darkNavIcons: boolean,
            statusBarHex: string,
            navBarHex: string
          ) => void;
        };
      }
    ).PMusicNative;
    if (!nativeBridge) return;

    if (opts.nowPlayingOpen) {
      nativeBridge.setSystemBarsAppearance?.(opts.isLightBackdrop, 'transparent', 'transparent');
      return;
    }

    if (opts.transparentStatusBar) {
      if (typeof nativeBridge.setSystemBarsSplitAppearance === 'function') {
        nativeBridge.setSystemBarsSplitAppearance(darkStatusIcons, isLightTheme, 'transparent', navBg);
      } else {
        nativeBridge.setSystemBarsAppearance?.(darkStatusIcons, 'transparent', navBg);
      }
      return;
    }

    if (typeof nativeBridge.setSystemBarsSplitAppearance === 'function') {
      nativeBridge.setSystemBarsSplitAppearance(isLightTheme, isLightTheme, bg, navBg);
    } else {
      nativeBridge.setSystemBarsAppearance?.(isLightTheme, bg, navBg);
    }
  } catch {
    // ignore non-Android environments
  }
}
