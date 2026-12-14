import type { Track } from '@pmusic/core';
import { getCachedOfflineCoverUrl } from './offline-covers.ts';
import { optimizeArtworkUrl } from './image-opt.ts';
import { getCachedTauriApiBaseUrl, isTauriDesktopRuntime } from '../platform/web-bridge.ts';

export type RgbTriple = [number, number, number];
export type PaletteTriplet = [RgbTriple, RgbTriple, RgbTriple];
export type PaletteQuad = [RgbTriple, RgbTriple, RgbTriple, RgbTriple];

const FALLBACK_PALETTES_RGB: readonly PaletteTriplet[] = [
  [
    [58, 58, 66],
    [38, 38, 44],
    [16, 16, 20],
  ],
  [
    [62, 60, 56],
    [41, 39, 36],
    [18, 17, 16],
  ],
  [
    [54, 59, 64],
    [35, 39, 44],
    [16, 18, 21],
  ],
  [
    [60, 56, 59],
    [39, 36, 39],
    [18, 16, 18],
  ],
  [
    [56, 61, 59],
    [36, 41, 39],
    [16, 20, 18],
  ],
];

export interface SolidCoverBgInfo {
  isSolid: boolean;
  rgb: RgbTriple;
  hex: string;
  isLight: boolean;
  borderCoverage: number;
  totalCoverage: number;
  bottomMatchesBg: boolean;
}

const paletteCache = new Map<
  string,
  {
    triplet: PaletteTriplet;
    quad: PaletteQuad;
    luma: number;
    perceptualLuma: number;
    brightFraction: number;
    solidBg: SolidCoverBgInfo | null;
  }
>();

let liveRgb: PaletteTriplet = [
  [58, 58, 66],
  [38, 38, 44],
  [16, 16, 20],
];
let liveQuad: PaletteQuad = [
  [58, 58, 66],
  [48, 48, 55],
  [38, 38, 44],
  [18, 18, 22],
];
let liveLuminance = 0.45;
export interface CoverBrightnessMetrics {
  perceptualLuma: number;
  brightFraction: number;
  solidBg: SolidCoverBgInfo | null;
}
let liveCoverBrightness: CoverBrightnessMetrics = {
  perceptualLuma: 0.22,
  brightFraction: 0.1,
  solidBg: null,
};
const coverBrightnessListeners = new Set<(metrics: CoverBrightnessMetrics) => void>();

function updateLiveCoverBrightness(
  perceptualLuma: number,
  brightFraction: number,
  solidBg: SolidCoverBgInfo | null = null
): void {
  const nextLuma = Math.max(0, Math.min(1, Number.isFinite(perceptualLuma) ? perceptualLuma : 0.22));
  const nextFrac = Math.max(0, Math.min(1, Number.isFinite(brightFraction) ? brightFraction : 0.1));
  const prevSolid = liveCoverBrightness.solidBg;
  const solidChanged =
    Boolean(prevSolid?.isSolid) !== Boolean(solidBg?.isSolid) ||
    (prevSolid?.hex ?? '') !== (solidBg?.hex ?? '') ||
    Boolean(prevSolid?.isLight) !== Boolean(solidBg?.isLight) ||
    Boolean(prevSolid?.bottomMatchesBg) !== Boolean(solidBg?.bottomMatchesBg);
  if (
    !solidChanged &&
    Math.abs(nextLuma - liveCoverBrightness.perceptualLuma) < 0.005 &&
    Math.abs(nextFrac - liveCoverBrightness.brightFraction) < 0.005
  ) {
    return;
  }
  liveCoverBrightness = { perceptualLuma: nextLuma, brightFraction: nextFrac, solidBg };
  for (const listener of coverBrightnessListeners) {
    try {
      listener(liveCoverBrightness);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function getLiveCoverBrightness(): CoverBrightnessMetrics {
  return liveCoverBrightness;
}

export function subscribeCoverBrightness(
  listener: (metrics: CoverBrightnessMetrics) => void
): () => void {
  coverBrightnessListeners.add(listener);
  return () => {
    coverBrightnessListeners.delete(listener);
  };
}

export function shouldUseDarkInkOnBackdrop(params: {
  perceptualLuma: number;
  brightFraction: number;
  backdropStyle: 'ambient' | 'fluid' | 'paint' | 'pulse' | 'minimal';
  currentlyLight?: boolean;
  solidBg?: SolidCoverBgInfo | null;
  isMobile?: boolean;
}): boolean {
  if (params.isMobile && params.solidBg?.isSolid) {
    return params.solidBg.isLight;
  }
  if (params.backdropStyle === 'minimal' || params.backdropStyle === 'ambient') return false;
  const h = params.currentlyLight ? 0.05 : 0;
  if (params.backdropStyle === 'fluid') {
    return params.perceptualLuma >= 0.58 - h && params.brightFraction >= 0.48 - h;
  }
  return params.perceptualLuma >= 0.52 - h && params.brightFraction >= 0.44 - h;
}
let activeExtractToken = 0;
let activePaletteTrackKey = '';
const lastAppliedCss: [string, string, string] = ['', '', ''];

let paletteAnimActive = false;
let paletteAnimStartMs = 0;
let paletteAnimDurMs = 0;
let animFromLuma = 0.45;
let animToLuma = 0.45;
const animFromRgb: PaletteTriplet = [
  [58, 58, 66],
  [38, 38, 44],
  [16, 16, 20],
];
const animToRgb: PaletteTriplet = [
  [58, 58, 66],
  [38, 38, 44],
  [16, 16, 20],
];
const animFromQuad: PaletteQuad = [
  [58, 58, 66],
  [48, 48, 55],
  [38, 38, 44],
  [18, 18, 22],
];
const animToQuad: PaletteQuad = [
  [58, 58, 66],
  [48, 48, 55],
  [38, 38, 44],
  [18, 18, 22],
];

function copyTriplet(dst: PaletteTriplet, src: PaletteTriplet): void {
  for (let i = 0; i < 3; i++) {
    dst[i]![0] = src[i]![0];
    dst[i]![1] = src[i]![1];
    dst[i]![2] = src[i]![2];
  }
}

function copyQuad(dst: PaletteQuad, src: PaletteQuad): void {
  for (let i = 0; i < 4; i++) {
    dst[i]![0] = src[i]![0];
    dst[i]![1] = src[i]![1];
    dst[i]![2] = src[i]![2];
  }
}

function syncLivePaletteNow(): void {
  if (!paletteAnimActive) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const rawT =
    paletteAnimDurMs <= 0
      ? 1
      : Math.max(0, Math.min(1, (now - paletteAnimStartMs) / paletteAnimDurMs));
  liveLuminance = animFromLuma + (animToLuma - animFromLuma) * rawT;
  for (let i = 0; i < 4; i++) {
    const f = animFromQuad[i]!;
    const t = animToQuad[i]!;
    const out = liveQuad[i]!;
    out[0] = f[0] + (t[0] - f[0]) * rawT;
    out[1] = f[1] + (t[1] - f[1]) * rawT;
    out[2] = f[2] + (t[2] - f[2]) * rawT;
  }
  for (let i = 0; i < 3; i++) {
    const f = animFromRgb[i]!;
    const t = animToRgb[i]!;
    const out = liveRgb[i]!;
    out[0] = f[0] + (t[0] - f[0]) * rawT;
    out[1] = f[1] + (t[1] - f[1]) * rawT;
    out[2] = f[2] + (t[2] - f[2]) * rawT;
  }
  if (rawT >= 1) {
    paletteAnimActive = false;
  }
}

export function canUseCoverProxyUrl(srcUrl: string): boolean {
  if (!srcUrl || !srcUrl.startsWith('https://')) return false;
  if (typeof window === 'undefined') return false;
  if (isTauriDesktopRuntime()) return true;
  const proto = window.location?.protocol;
  return proto === 'http:' || proto === 'https:';
}

export function toCoverProxyUrl(srcUrl: string): string {
  const apiBase = isTauriDesktopRuntime() ? getCachedTauriApiBaseUrl() : '';
  return `${apiBase.replace(/\/+$/, '')}/api/cover-proxy?url=${encodeURIComponent(srcUrl)}`;
}

const MAX_SHARED_CORS_COVER_CACHE = 4;
const sharedCorsCoverCache = new Map<string, HTMLImageElement>();
const corsBlockedHosts = new Set<string>();
const sharedCorsCoverWaiters = new Map<
  string,
  Set<{ onLoaded: (img: HTMLImageElement) => void; onFailed: () => void }>
>();

/**
 * Produces a size-agnostic cache key so 120px/250px/500px/1000px variants of the same cover artwork
 * hit the extracted palette cache in 0ms without re-downloading or re-sampling.
 */
export function canonicalCoverColorKey(url?: string | null): string {
  const clean = (url ?? '').trim();
  if (!clean) return '';
  const dzHash = clean.match(/\/cover\/([a-f0-9]{16,})/i);
  if (dzHash?.[1]) return `dz:${dzHash[1].toLowerCase()}`;
  const spHash = clean.match(/\/image\/(ab67616d[a-f0-9]+)/i);
  if (spHash?.[1]) return `sp:${spHash[1].slice(-24).toLowerCase()}`;
  return clean
    .replace(/\?.*$/, '')
    .replace(/\/\d+x\d+(?:-\d+-\d+-\d+-\d+)?(?=\.[a-z]+$)/i, '/_')
    .replace(/=[a-z0-9-]+$/i, '');
}

/**
 * Picks the fastest-decoding artwork URL for color sampling, reusing any image already loaded
 * in the shared CORS cache or requesting a lightweight `thumb` size instead of a 1000x1000 asset.
 */
export function resolveFastCoverSampleUrl(track: Track | null | undefined): string {
  if (!track) return '';
  const rawThumb = track.thumbnailUrl?.trim() || '';
  const rawHigh = track.thumbnailHighUrl?.trim() || '';
  if (rawThumb && getCachedCorsCoverImage(rawThumb)) return rawThumb;
  if (rawHigh && getCachedCorsCoverImage(rawHigh)) return rawHigh;
  const preferred = rawThumb || rawHigh;
  if (!preferred) return '';
  const fastThumb = optimizeArtworkUrl(preferred, 'thumb', false);
  if (fastThumb && getCachedCorsCoverImage(fastThumb)) return fastThumb;
  return fastThumb || preferred;
}

function getPaletteCacheEntry(
  ...urls: Array<string | null | undefined>
) {
  for (const raw of urls) {
    const clean = raw?.trim();
    if (!clean) continue;
    const direct = paletteCache.get(clean);
    if (direct) return direct;
    const canon = canonicalCoverColorKey(clean);
    if (canon) {
      const byCanon = paletteCache.get(canon);
      if (byCanon) return byCanon;
    }
  }
  return undefined;
}

function setPaletteCacheEntry(
  urls: Array<string | null | undefined>,
  entry: {
    triplet: PaletteTriplet;
    quad: PaletteQuad;
    luma: number;
    perceptualLuma: number;
    brightFraction: number;
    solidBg: SolidCoverBgInfo | null;
  }
): void {
  const keys = new Set<string>();
  for (const raw of urls) {
    const clean = raw?.trim();
    if (!clean) continue;
    keys.add(clean);
    const canon = canonicalCoverColorKey(clean);
    if (canon) keys.add(canon);
  }
  for (const k of keys) {
    paletteCache.delete(k);
    paletteCache.set(k, entry);
  }
  while (paletteCache.size > 24) {
    const oldest = paletteCache.keys().next().value;
    if (!oldest) break;
    paletteCache.delete(oldest);
  }
}

function rememberSharedCorsCover(cleanUrl: string, img: HTMLImageElement): void {
  sharedCorsCoverCache.delete(cleanUrl);
  sharedCorsCoverCache.set(cleanUrl, img);
  const canon = canonicalCoverColorKey(cleanUrl);
  if (canon && canon !== cleanUrl) {
    sharedCorsCoverCache.delete(canon);
    sharedCorsCoverCache.set(canon, img);
  }
  while (sharedCorsCoverCache.size > MAX_SHARED_CORS_COVER_CACHE * 2) {
    const oldest = sharedCorsCoverCache.keys().next().value;
    if (!oldest) break;
    sharedCorsCoverCache.delete(oldest);
  }
}

export function getCachedCorsCoverImage(url?: string | null): HTMLImageElement | null {
  const cleanUrl = url?.trim();
  if (!cleanUrl) return null;
  const cached = sharedCorsCoverCache.get(cleanUrl);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    rememberSharedCorsCover(cleanUrl, cached);
    return cached;
  }
  const canon = canonicalCoverColorKey(cleanUrl);
  if (canon) {
    const canonCached = sharedCorsCoverCache.get(canon);
    if (canonCached && canonCached.complete && canonCached.naturalWidth > 0) {
      return canonCached;
    }
  }
  return null;
}

/**
 * Deduplicated CORS-clean cover image loader shared across InkBleedCoverTransition,
 * MobileFluidBackdropCanvas, ExoticBackdropCanvas, and ambient palette extraction.
 * One network fetch + decode feeds all consumers with automatic offline-cache and /api/cover-proxy fast-path.
 */
export function loadSharedCorsCoverImage(
  url: string,
  onLoaded: (img: HTMLImageElement) => void,
  onFailed: () => void
): () => void {
  const cleanUrl = url?.trim();
  if (!cleanUrl || typeof Image === 'undefined') {
    onFailed();
    return () => {};
  }
  const hit = getCachedCorsCoverImage(cleanUrl);
  if (hit) {
    onLoaded(hit);
    return () => {};
  }

  let cancelled = false;
  const waiter = {
    onLoaded: (img: HTMLImageElement) => {
      if (!cancelled) onLoaded(img);
    },
    onFailed: () => {
      if (!cancelled) onFailed();
    },
  };

  let waiters = sharedCorsCoverWaiters.get(cleanUrl);
  if (waiters) {
    waiters.add(waiter);
    return () => {
      cancelled = true;
      waiters?.delete(waiter);
    };
  }

  waiters = new Set([waiter]);
  sharedCorsCoverWaiters.set(cleanUrl, waiters);

  let hostKey = '';
  try {
    hostKey = new URL(cleanUrl).hostname.toLowerCase();
  } catch {
    hostKey = '';
  }

  let settled = false;
  let proxyFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  const clearFallbackTimer = () => {
    if (proxyFallbackTimer !== null) {
      clearTimeout(proxyFallbackTimer);
      proxyFallbackTimer = null;
    }
  };

  const finishOk = (img: HTMLImageElement) => {
    if (settled) return;
    settled = true;
    clearFallbackTimer();
    rememberSharedCorsCover(cleanUrl, img);
    const list = sharedCorsCoverWaiters.get(cleanUrl);
    sharedCorsCoverWaiters.delete(cleanUrl);
    if (list) {
      for (const w of list) w.onLoaded(img);
    }
  };
  const finishFail = () => {
    if (settled) return;
    settled = true;
    clearFallbackTimer();
    const list = sharedCorsCoverWaiters.get(cleanUrl);
    sharedCorsCoverWaiters.delete(cleanUrl);
    if (list) {
      for (const w of list) w.onFailed();
    }
  };

  const offlineUrl = getCachedOfflineCoverUrl(undefined, cleanUrl);
  const startProxy = () => {
    if (settled) return;
    if (hostKey) corsBlockedHosts.add(hostKey);
    attempt(toCoverProxyUrl(cleanUrl), false);
  };

  const attempt = (srcUrl: string, allowProxyRetry: boolean) => {
    if (settled) return;
    clearFallbackTimer();
    if (allowProxyRetry && canUseCoverProxyUrl(cleanUrl)) {
      proxyFallbackTimer = setTimeout(() => {
        if (!settled) startProxy();
      }, 650);
    }
    const img = new Image();
    if (!srcUrl.startsWith('data:') && !srcUrl.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.decoding = 'async';
    img.onload = () => {
      if (settled) return;
      if (img.naturalWidth > 0) {
        finishOk(img);
      } else if (allowProxyRetry && canUseCoverProxyUrl(cleanUrl)) {
        startProxy();
      } else {
        finishFail();
      }
    };
    img.onerror = () => {
      if (settled) return;
      if (allowProxyRetry && canUseCoverProxyUrl(cleanUrl)) {
        startProxy();
      } else {
        finishFail();
      }
    };
    img.src = srcUrl;
    if (img.complete && img.naturalWidth > 0 && !settled) {
      finishOk(img);
    }
  };

  if (!offlineUrl && hostKey && corsBlockedHosts.has(hostKey) && canUseCoverProxyUrl(cleanUrl)) {
    attempt(toCoverProxyUrl(cleanUrl), false);
  } else {
    attempt(offlineUrl ?? cleanUrl, !offlineUrl);
  }
  return () => {
    cancelled = true;
    waiters?.delete(waiter);
  };
}

export function prefetchSharedCorsCoverImage(url?: string | null): void {
  const cleanUrl = url?.trim();
  if (!cleanUrl || typeof Image === 'undefined') return;
  if (getCachedCorsCoverImage(cleanUrl)) return;
  loadSharedCorsCoverImage(
    cleanUrl,
    () => {},
    () => {}
  );
}

function rgbCss(rgb: RgbTriple): string {
  return `rgb(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])})`;
}

function applyCssPaletteToRoot(p: PaletteTriplet, transitionMs?: number): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (typeof transitionMs === 'number' && Number.isFinite(transitionMs)) {
    const clampedMs = transitionMs <= 0 ? 0 : Math.max(120, Math.round(transitionMs));
    root.style.setProperty('--pm-ambient-transition-ms', `${clampedMs}ms`);
  }
  const nextCss: [string, string, string] = [rgbCss(p[0]), rgbCss(p[1]), rgbCss(p[2])];
  if (nextCss[0] !== lastAppliedCss[0]) {
    lastAppliedCss[0] = nextCss[0];
    root.style.setProperty('--pm-ambient-1', nextCss[0]);
  }
  if (nextCss[1] !== lastAppliedCss[1]) {
    lastAppliedCss[1] = nextCss[1];
    root.style.setProperty('--pm-ambient-2', nextCss[1]);
  }
  if (nextCss[2] !== lastAppliedCss[2]) {
    lastAppliedCss[2] = nextCss[2];
    root.style.setProperty('--pm-ambient-3', nextCss[2]);
  }
}

function applyRgbTripletToRoot(p: PaletteTriplet, transitionMs?: number): void {
  liveRgb = [
    [p[0][0], p[0][1], p[0][2]],
    [p[1][0], p[1][1], p[1][2]],
    [p[2][0], p[2][1], p[2][2]],
  ];
  applyCssPaletteToRoot(p, transitionMs);
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [Math.round(h * 60), s, l];
}

function hslToRgb(h: number, sPct: number, lPct: number): RgbTriple {
  const hn = (((h % 360) + 360) % 360) / 360;
  const s = Math.max(0, Math.min(1, sPct / 100));
  const l = Math.max(0, Math.min(1, lPct / 100));
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(hn + 1 / 3) * 255),
    Math.round(hue2rgb(hn) * 255),
    Math.round(hue2rgb(hn - 1 / 3) * 255),
  ];
}

function fallbackPaletteForTrack(track: Track | null): PaletteTriplet {
  const idx = track
    ? track.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % FALLBACK_PALETTES_RGB.length
    : 0;
  return FALLBACK_PALETTES_RGB[idx] ?? FALLBACK_PALETTES_RGB[0]!;
}

function tripletToDefaultQuad(p: PaletteTriplet): PaletteQuad {
  const mid: RgbTriple = [
    Math.round((p[0][0] + p[1][0]) * 0.5),
    Math.round((p[0][1] + p[1][1]) * 0.5),
    Math.round((p[0][2] + p[1][2]) * 0.5),
  ];
  return [p[0], p[1], mid, p[2]];
}

function transitionToPalette(
  target: PaletteTriplet,
  durationMs: number,
  targetLuma?: number,
  targetQuad?: PaletteQuad
): void {
  syncLivePaletteNow();

  const nextLuma =
    typeof targetLuma === 'number' && Number.isFinite(targetLuma)
      ? Math.max(0.15, Math.min(1, targetLuma))
      : liveLuminance;
  const resolvedTargetQuad = targetQuad ?? tripletToDefaultQuad(target);

  const reduced =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('pm-reduced-motion');

  if (durationMs <= 0 || reduced) {
    paletteAnimActive = false;
    liveLuminance = nextLuma;
    copyQuad(liveQuad, resolvedTargetQuad);
    applyRgbTripletToRoot(target, 0);
    return;
  }

  animFromLuma = liveLuminance;
  animToLuma = nextLuma;
  copyTriplet(animFromRgb, liveRgb);
  copyTriplet(animToRgb, target);
  copyQuad(animFromQuad, liveQuad);
  copyQuad(animToQuad, resolvedTargetQuad);

  // Trigger native CSS @property GPU transition ONCE instead of mutating :root every frame
  applyCssPaletteToRoot(target, durationMs);

  paletteAnimStartMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  paletteAnimDurMs = durationMs;
  paletteAnimActive = true;
}

export function getActiveAmbientTrackKey(): string {
  return activePaletteTrackKey;
}

export function getLiveAmbientRgbRef(): PaletteTriplet {
  syncLivePaletteNow();
  return liveRgb;
}

export function getLiveAmbientRgb(): PaletteTriplet {
  syncLivePaletteNow();
  return [
    [liveRgb[0][0], liveRgb[0][1], liveRgb[0][2]],
    [liveRgb[1][0], liveRgb[1][1], liveRgb[1][2]],
    [liveRgb[2][0], liveRgb[2][1], liveRgb[2][2]],
  ];
}

export function getLiveAmbientQuadRef(): PaletteQuad {
  syncLivePaletteNow();
  return liveQuad;
}

export function getLiveAmbientQuad(): PaletteQuad {
  syncLivePaletteNow();
  return [
    [liveQuad[0][0], liveQuad[0][1], liveQuad[0][2]],
    [liveQuad[1][0], liveQuad[1][1], liveQuad[1][2]],
    [liveQuad[2][0], liveQuad[2][1], liveQuad[2][2]],
    [liveQuad[3][0], liveQuad[3][1], liveQuad[3][2]],
  ];
}

export function getLiveAmbientLuminance(): number {
  syncLivePaletteNow();
  return liveLuminance;
}

const prebakedBackdropCache = new Map<string, [HTMLCanvasElement, HTMLCanvasElement]>();
const prebakedBackdropInFlight = new Set<string>();
let prebakeScratch: HTMLCanvasElement | null = null;
let prebakeMidA: HTMLCanvasElement | null = null;
let prebakeMidB: HTMLCanvasElement | null = null;

function buildBakedCanvasPair(img: HTMLImageElement): [HTMLCanvasElement, HTMLCanvasElement] | null {
  if (typeof document === 'undefined' || !img.complete || img.naturalWidth <= 0) return null;
  try {
    if (!prebakeScratch) {
      prebakeScratch = document.createElement('canvas');
      prebakeScratch.width = 96;
      prebakeScratch.height = 96;
    }
    if (!prebakeMidA) {
      prebakeMidA = document.createElement('canvas');
      prebakeMidA.width = 24;
      prebakeMidA.height = 24;
    }
    if (!prebakeMidB) {
      prebakeMidB = document.createElement('canvas');
      prebakeMidB.width = 16;
      prebakeMidB.height = 16;
    }
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const side = Math.min(iw, ih);
    const sx = (iw - side) * 0.5;
    const sy = (ih - side) * 0.5;

    const sctx = prebakeScratch.getContext('2d');
    const ctxMidA = prebakeMidA.getContext('2d');
    const ctxMidB = prebakeMidB.getContext('2d');
    if (!sctx || !ctxMidA || !ctxMidB) return null;

    sctx.clearRect(0, 0, 96, 96);
    sctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in sctx) sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(img, sx, sy, side, side, 0, 0, 96, 96);

    ctxMidA.clearRect(0, 0, 24, 24);
    ctxMidA.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctxMidA) ctxMidA.imageSmoothingQuality = 'high';
    ctxMidA.drawImage(prebakeScratch, 0, 0, 24, 24);

    ctxMidB.clearRect(0, 0, 16, 16);
    ctxMidB.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctxMidB) ctxMidB.imageSmoothingQuality = 'high';
    ctxMidB.drawImage(prebakeScratch, 0, 0, 16, 16);

    const outFront = document.createElement('canvas');
    outFront.width = 48;
    outFront.height = 48;
    const cf = outFront.getContext('2d');

    const outBack = document.createElement('canvas');
    outBack.width = 48;
    outBack.height = 48;
    const cb = outBack.getContext('2d');

    if (!cf || !cb) return null;
    cf.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in cf) cf.imageSmoothingQuality = 'high';
    cf.drawImage(prebakeMidA, 0, 0, 48, 48);

    cb.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in cb) cb.imageSmoothingQuality = 'high';
    cb.drawImage(prebakeMidB, 0, 0, 48, 48);

    return [outFront, outBack];
  } catch {
    return null;
  }
}

export function getPrebakedMobileBackdrop(
  url?: string | null
): [HTMLCanvasElement, HTMLCanvasElement] | null {
  if (!url) return null;
  return prebakedBackdropCache.get(url) ?? null;
}

export function prebakeMobileBackdrop(url?: string | null, loadedImg?: HTMLImageElement | null): void {
  if (!url || typeof document === 'undefined') return;
  if (prebakedBackdropCache.has(url)) return;
  const commitImg = (img: HTMLImageElement) => {
    const pair = buildBakedCanvasPair(img);
    if (!pair) return;
    prebakedBackdropCache.set(url, pair);
    if (prebakedBackdropCache.size > 2) {
      const oldest = prebakedBackdropCache.keys().next().value;
      if (oldest) {
        const oldPair = prebakedBackdropCache.get(oldest);
        if (oldPair) {
          oldPair[0].width = 0;
          oldPair[0].height = 0;
          oldPair[1].width = 0;
          oldPair[1].height = 0;
        }
        prebakedBackdropCache.delete(oldest);
      }
    }
  };
  if (loadedImg && loadedImg.complete && loadedImg.naturalWidth > 0) {
    commitImg(loadedImg);
    return;
  }
  if (typeof Image === 'undefined' || prebakedBackdropInFlight.has(url)) return;
  prebakedBackdropInFlight.add(url);
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    prebakedBackdropInFlight.delete(url);
    commitImg(img);
  };
  img.onerror = () => {
    prebakedBackdropInFlight.delete(url);
  };
  img.src = url;
  if (img.complete && img.naturalWidth > 0) {
    prebakedBackdropInFlight.delete(url);
    commitImg(img);
  }
}

export function getCachedPaletteCss(coverUrl?: string | null): [string, string, string] {
  const cached = coverUrl ? getPaletteCacheEntry(coverUrl) : undefined;
  const p = cached?.triplet ?? liveRgb;
  return [rgbCss(p[0]), rgbCss(p[1]), rgbCss(p[2])];
}

const backdropCleanupHooks = new Set<() => void>();

export function registerBackdropCleanupHook(fn: () => void): void {
  backdropCleanupHooks.add(fn);
}

export function clearSharedCorsCoverCache(): void {
  sharedCorsCoverCache.clear();
  sharedCorsCoverWaiters.clear();
}

export function trimBackdropMemoryCaches(clearAll = true): void {
  for (const [cA, cB] of prebakedBackdropCache.values()) {
    cA.width = 0;
    cA.height = 0;
    cB.width = 0;
    cB.height = 0;
  }
  prebakedBackdropCache.clear();
  prebakedBackdropInFlight.clear();
  if (clearAll) {
    clearSharedCorsCoverCache();
    paletteCache.clear();
    for (const fn of backdropCleanupHooks) {
      try {
        fn();
      } catch {
        // ignore cleanup failure
      }
    }
    return;
  }
  while (sharedCorsCoverCache.size > 4) {
    const oldest = sharedCorsCoverCache.keys().next().value;
    if (!oldest) break;
    sharedCorsCoverCache.delete(oldest);
  }
  while (paletteCache.size > 16) {
    const oldest = paletteCache.keys().next().value;
    if (!oldest) break;
    paletteCache.delete(oldest);
  }
}

function toneDownExtremeNeon(rgb: RgbTriple, isPrimary = false): RgbTriple {
  const [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  const maxSatPct = isPrimary ? 82 : 70;
  const boostedSat = isPrimary && s >= 0.16 ? Math.min(82, Math.max(36, Math.round(s * 112))) : Math.min(maxSatPct, Math.round(s * 100));
  const boundedLumaPct =
    isPrimary && s >= 0.16
      ? Math.max(36, Math.min(68, Math.round(l * 100)))
      : Math.max(14, Math.min(76, Math.round(l * 100)));
  return hslToRgb(h, boostedSat, boundedLumaPct);
}

function rgbDist(a: RgbTriple, b: RgbTriple): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function srgbChannelToLinear(c: number): number {
  const n = c / 255;
  return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
}

/**
 * Detects covers that have a uniform solid-color perimeter (e.g., white/cream/colored background
 * with centered text, logo, or artwork) so mobile Now Playing can extend that exact color edge-to-edge.
 */
export function detectSolidCoverBackground(
  data: Uint8ClampedArray,
  width = 32,
  height = 32
): SolidCoverBgInfo {
  const safeW = Math.max(4, Math.floor(width));
  const safeH = Math.max(4, Math.floor(height));
  const pixelCount = Math.min(safeW * safeH, Math.floor(data.length / 4));
  const bandX = Math.max(2, Math.min(4, Math.floor(safeW * 0.1)));
  const bandY = Math.max(2, Math.min(4, Math.floor(safeH * 0.1)));

  const perimIndices: number[] = [];
  const buckets = new Map<number, { count: number; sumR: number; sumG: number; sumB: number }>();

  // Sample all 4 corners as 3x3 patches to detect uniform solid backgrounds even when central artwork is large
  const cornerStats: {
    r: number[];
    g: number[];
    b: number[];
  }[] = [
    { r: [], g: [], b: [] }, // top-left
    { r: [], g: [], b: [] }, // top-right
    { r: [], g: [], b: [] }, // bottom-left
    { r: [], g: [], b: [] }, // bottom-right
  ];

  for (let p = 0; p < pixelCount; p++) {
    const off = p * 4;
    const a = data[off + 3] ?? 255;
    if (a < 160) continue;
    const x = p % safeW;
    const y = Math.floor(p / safeW);
    const r = data[off] ?? 0;
    const g = data[off + 1] ?? 0;
    const b = data[off + 2] ?? 0;

    if (x < 3 && y < 3) {
      cornerStats[0]!.r.push(r);
      cornerStats[0]!.g.push(g);
      cornerStats[0]!.b.push(b);
    } else if (x >= safeW - 3 && y < 3) {
      cornerStats[1]!.r.push(r);
      cornerStats[1]!.g.push(g);
      cornerStats[1]!.b.push(b);
    } else if (x < 3 && y >= safeH - 3) {
      cornerStats[2]!.r.push(r);
      cornerStats[2]!.g.push(g);
      cornerStats[2]!.b.push(b);
    } else if (x >= safeW - 3 && y >= safeH - 3) {
      cornerStats[3]!.r.push(r);
      cornerStats[3]!.g.push(g);
      cornerStats[3]!.b.push(b);
    }

    const isBorder =
      x < bandX || x >= safeW - bandX || y < bandY || y >= safeH - bandY;
    if (!isBorder) continue;
    perimIndices.push(p);
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const prev = buckets.get(key);
    if (prev) {
      prev.count++;
      prev.sumR += r;
      prev.sumG += g;
      prev.sumB += b;
    } else {
      buckets.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
    }
  }

  if (perimIndices.length === 0 || buckets.size === 0) {
    return {
      isSolid: false,
      rgb: [0, 0, 0],
      hex: '#000000',
      isLight: false,
      borderCoverage: 0,
      totalCoverage: 0,
      bottomMatchesBg: false,
    };
  }

  const cornerMeans: RgbTriple[] = [];
  let maxCornerSpread = 0;
  let fourCornersValid = cornerStats.every((c) => c.r.length >= 4);
  if (fourCornersValid) {
    for (const c of cornerStats) {
      const n = c.r.length;
      const mr = c.r.reduce((acc, v) => acc + v, 0) / n;
      const mg = c.g.reduce((acc, v) => acc + v, 0) / n;
      const mb = c.b.reduce((acc, v) => acc + v, 0) / n;
      cornerMeans.push([mr, mg, mb]);
      let sq = 0;
      for (let i = 0; i < n; i++) {
        const d = Math.hypot((c.r[i] ?? 0) - mr, (c.g[i] ?? 0) - mg, (c.b[i] ?? 0) - mb);
        sq += d * d;
      }
      maxCornerSpread = Math.max(maxCornerSpread, Math.sqrt(sq / n));
    }
  }

  let maxPairwiseCornerDist = 999;
  let fourCornersMean: RgbTriple = [0, 0, 0];
  if (fourCornersValid && cornerMeans.length === 4) {
    maxPairwiseCornerDist = 0;
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const dist = rgbDist(cornerMeans[i]!, cornerMeans[j]!);
        if (dist > maxPairwiseCornerDist) maxPairwiseCornerDist = dist;
      }
    }
    fourCornersMean = [
      (cornerMeans[0]![0] + cornerMeans[1]![0] + cornerMeans[2]![0] + cornerMeans[3]![0]) / 4,
      (cornerMeans[0]![1] + cornerMeans[1]![1] + cornerMeans[2]![1] + cornerMeans[3]![1]) / 4,
      (cornerMeans[0]![2] + cornerMeans[1]![2] + cornerMeans[2]![2] + cornerMeans[3]![2]) / 4,
    ];
  } else {
    fourCornersValid = false;
  }

  const fourCornersMatch =
    fourCornersValid && maxCornerSpread <= 22 && maxPairwiseCornerDist <= 38;

  let bestBucket = { count: 0, sumR: 0, sumG: 0, sumB: 0 };
  for (const bucket of buckets.values()) {
    if (bucket.count > bestBucket.count) bestBucket = bucket;
  }
  let seedR = bestBucket.sumR / bestBucket.count;
  let seedG = bestBucket.sumG / bestBucket.count;
  let seedB = bestBucket.sumB / bestBucket.count;

  if (fourCornersMatch) {
    let cornerPerimMatch = 0;
    for (const p of perimIndices) {
      const off = p * 4;
      const dist = Math.hypot(
        (data[off] ?? 0) - fourCornersMean[0],
        (data[off + 1] ?? 0) - fourCornersMean[1],
        (data[off + 2] ?? 0) - fourCornersMean[2]
      );
      if (dist <= 36) cornerPerimMatch++;
    }
    if (cornerPerimMatch / perimIndices.length >= 0.60) {
      seedR = fourCornersMean[0];
      seedG = fourCornersMean[1];
      seedB = fourCornersMean[2];
    }
  }

  let refR = 0;
  let refG = 0;
  let refB = 0;
  let refCount = 0;
  for (const p of perimIndices) {
    const off = p * 4;
    const r = data[off] ?? 0;
    const g = data[off + 1] ?? 0;
    const b = data[off + 2] ?? 0;
    const dist = Math.hypot(r - seedR, g - seedG, b - seedB);
    if (dist <= 32) {
      refR += r;
      refG += g;
      refB += b;
      refCount++;
    }
  }

  const cr = Math.round(refCount > 0 ? refR / refCount : seedR);
  const cg = Math.round(refCount > 0 ? refG / refCount : seedG);
  const cb = Math.round(refCount > 0 ? refB / refCount : seedB);

  let perimMatches = 0;
  let sqDistSum = 0;
  let topAll = 0, topMatch = 0;
  let botAll = 0, botMatch = 0;
  let leftAll = 0, leftMatch = 0;
  let rightAll = 0, rightMatch = 0;

  for (const p of perimIndices) {
    const off = p * 4;
    const r = data[off] ?? 0;
    const g = data[off + 1] ?? 0;
    const b = data[off + 2] ?? 0;
    const dist = Math.hypot(r - cr, g - cg, b - cb);
    const match = dist <= 34;
    if (match) {
      perimMatches++;
      sqDistSum += dist * dist;
    }
    const x = p % safeW;
    const y = Math.floor(p / safeW);
    if (y < bandY) {
      topAll++;
      if (match) topMatch++;
    }
    if (y >= safeH - bandY) {
      botAll++;
      if (match) botMatch++;
    }
    if (x < bandX) {
      leftAll++;
      if (match) leftMatch++;
    }
    if (x >= safeW - bandX) {
      rightAll++;
      if (match) rightMatch++;
    }
  }

  let opaqueTotal = 0;
  let totalMatches = 0;
  let bottomStripAll = 0;
  let bottomStripMatch = 0;
  let botRefR = 0;
  let botRefG = 0;
  let botRefB = 0;
  let botRefCount = 0;
  let insetRingAll = 0;
  let insetRingMatch = 0;
  for (let p = 0; p < pixelCount; p++) {
    const off = p * 4;
    if ((data[off + 3] ?? 255) < 160) continue;
    opaqueTotal++;
    const r = data[off] ?? 0;
    const g = data[off + 1] ?? 0;
    const b = data[off + 2] ?? 0;
    const x = p % safeW;
    const y = Math.floor(p / safeW);
    const dist = Math.hypot(r - cr, g - cg, b - cb);
    if (dist <= 36) {
      totalMatches++;
    }
    if (y >= safeH - 2) {
      bottomStripAll++;
      if (dist <= 36) {
        bottomStripMatch++;
        botRefR += r;
        botRefG += g;
        botRefB += b;
        botRefCount++;
      }
    }
    if (
      x >= 4 &&
      x <= safeW - 5 &&
      y >= 4 &&
      y <= safeH - 5 &&
      (x <= 5 || x >= safeW - 6 || y <= 5 || y >= safeH - 6)
    ) {
      insetRingAll++;
      if (dist <= 38) {
        insetRingMatch++;
      }
    }
  }

  const borderCoverage = perimMatches / perimIndices.length;
  const totalCoverage = opaqueTotal > 0 ? totalMatches / opaqueTotal : 0;
  const insetMatchRatio = insetRingAll > 0 ? insetRingMatch / insetRingAll : 0;
  const stdDev = perimMatches > 0 ? Math.sqrt(sqDistSum / perimMatches) : 999;
  const topCov = topAll > 0 ? topMatch / topAll : 0;
  const bottomCov = botAll > 0 ? botMatch / botAll : 0;
  const leftCov = leftAll > 0 ? leftMatch / leftAll : 0;
  const rightCov = rightAll > 0 ? rightMatch / rightAll : 0;
  const bottomMatchesBg =
    bottomStripAll > 0 ? bottomStripMatch / bottomStripAll >= 0.76 : false;

  const isSolidAllEdges =
    borderCoverage >= 0.78 &&
    topCov >= 0.65 &&
    bottomCov >= 0.65 &&
    leftCov >= 0.65 &&
    rightCov >= 0.65 &&
    totalCoverage >= 0.40 &&
    stdDev <= 24;

  const isSolidWithContrastingBottom =
    topCov >= 0.80 &&
    leftCov >= 0.75 &&
    rightCov >= 0.75 &&
    totalCoverage >= 0.45 &&
    stdDev <= 24;

  const isSolidFourCorners =
    fourCornersMatch &&
    borderCoverage >= 0.62 &&
    insetMatchRatio >= 0.30 &&
    totalCoverage >= 0.22 &&
    stdDev <= 26;

  const isSolid = isSolidAllEdges || isSolidWithContrastingBottom || isSolidFourCorners;

  const outR =
    isSolid && bottomMatchesBg && botRefCount > 0
      ? Math.round(cr * 0.35 + (botRefR / botRefCount) * 0.65)
      : cr;
  const outG =
    isSolid && bottomMatchesBg && botRefCount > 0
      ? Math.round(cg * 0.35 + (botRefG / botRefCount) * 0.65)
      : cg;
  const outB =
    isSolid && bottomMatchesBg && botRefCount > 0
      ? Math.round(cb * 0.35 + (botRefB / botRefCount) * 0.65)
      : cb;

  const hex =
    '#' +
    [outR, outG, outB]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
      .join('');
  const relLuma =
    0.2126 * srgbChannelToLinear(outR) +
    0.7152 * srgbChannelToLinear(outG) +
    0.0722 * srgbChannelToLinear(outB);

  return {
    isSolid,
    rgb: [outR, outG, outB],
    hex,
    isLight: relLuma >= 0.48,
    borderCoverage,
    totalCoverage,
    bottomMatchesBg,
  };
}

export function extractVividBackgroundOrBlendColor(
  data: Uint8ClampedArray,
  width = 32,
  height = 32
): { heroRgb: RgbTriple; ambientRgb: RgbTriple; isVividBackground: boolean } {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const borderX = Math.max(2, Math.floor(safeW * 0.2));
  const borderY = Math.max(2, Math.floor(safeH * 0.2));

  type HueSector = { weight: number; count: number; cosSum: number; sinSum: number; sSum: number; lSum: number };
  const makeSectors = (): HueSector[] =>
    Array.from({ length: 12 }, () => ({ weight: 0, count: 0, cosSum: 0, sinSum: 0, sSum: 0, lSum: 0 }));

  const bgSectors = makeSectors();
  const allSectors = makeSectors();
  let bgTotalCount = 0;
  let allTotalCount = 0;
  let blendR = 0;
  let blendG = 0;
  let blendB = 0;
  let blendWeight = 0;

  const pixelCount = Math.floor(data.length / 4);
  for (let p = 0; p < pixelCount; p++) {
    const off = p * 4;
    const r = data[off] ?? 0;
    const g = data[off + 1] ?? 0;
    const b = data[off + 2] ?? 0;
    const a = data[off + 3] ?? 255;
    if (a < 180) continue;

    const x = p % safeW;
    const y = Math.floor(p / safeW);
    const isPerimeter =
      x < borderX || x >= safeW - borderX || y < borderY || y >= safeH - borderY;

    allTotalCount++;
    if (isPerimeter) bgTotalCount++;

    const [h, s, l] = rgbToHsl(r, g, b);
    const isExtremeNeutral = s < 0.08 && (l < 0.06 || l > 0.94);
    const pw = isExtremeNeutral ? 0.25 : 1 + s * 0.9;
    blendR += r * pw;
    blendG += g * pw;
    blendB += b * pw;
    blendWeight += pw;

    if (s >= 0.30 && l >= 0.12 && l <= 0.86) {
      const idx = Math.floor((((h % 360) + 360) % 360) / 30) % 12;
      const lumFactor = l >= 0.22 && l <= 0.72 ? 1.15 : 0.78;
      const w = Math.pow(s, 1.35) * lumFactor;
      const rad = (h * Math.PI) / 180;
      const cosH = Math.cos(rad);
      const sinH = Math.sin(rad);

      const allSec = allSectors[idx]!;
      allSec.weight += w;
      allSec.count += 1;
      allSec.cosSum += cosH * w;
      allSec.sinSum += sinH * w;
      allSec.sSum += s * w;
      allSec.lSum += l * w;

      if (isPerimeter) {
        const bgSec = bgSectors[idx]!;
        bgSec.weight += w;
        bgSec.count += 1;
        bgSec.cosSum += cosH * w;
        bgSec.sinSum += sinH * w;
        bgSec.sSum += s * w;
        bgSec.lSum += l * w;
      }
    }
  }

  if (allTotalCount === 0 || blendWeight <= 0) {
    return {
      heroRgb: [48, 48, 56],
      ambientRgb: [86, 92, 108],
      isVividBackground: false,
    };
  }

  const sectorHueDeg = (sec: HueSector): number => {
    const deg = (Math.atan2(sec.sinSum, sec.cosSum) * 180) / Math.PI;
    return (deg + 360) % 360;
  };

  const bestBg = bgSectors.reduce((best, cur) => (cur.weight > best.weight ? cur : best), bgSectors[0]!);
  const bgCov = bgTotalCount > 0 ? bestBg.count / bgTotalCount : 0;
  const bgAvgSat = bestBg.weight > 0 ? bestBg.sSum / bestBg.weight : 0;

  if (bgCov >= 0.14 && bgAvgSat >= 0.36 && bestBg.weight > 0) {
    const hue = sectorHueDeg(bestBg);
    const avgLuma = bestBg.lSum / bestBg.weight;
    const heroSatPct = Math.min(78, Math.max(54, Math.round(bgAvgSat * 92)));
    const heroLumaPct = Math.min(42, Math.max(28, Math.round(avgLuma * 68)));
    const ambSatPct = Math.min(82, Math.max(52, Math.round(bgAvgSat * 96)));
    const ambLumaPct = Math.min(62, Math.max(44, Math.round(avgLuma * 100)));
    return {
      heroRgb: hslToRgb(hue, heroSatPct, heroLumaPct),
      ambientRgb: hslToRgb(hue, ambSatPct, ambLumaPct),
      isVividBackground: true,
    };
  }

  const bestAll = allSectors.reduce((best, cur) => (cur.weight > best.weight ? cur : best), allSectors[0]!);
  const allCov = allTotalCount > 0 ? bestAll.count / allTotalCount : 0;
  const allAvgSat = bestAll.weight > 0 ? bestAll.sSum / bestAll.weight : 0;

  if (allCov >= 0.14 && allAvgSat >= 0.40 && bestAll.weight > 0) {
    const hue = sectorHueDeg(bestAll);
    const avgLuma = bestAll.lSum / bestAll.weight;
    const heroSatPct = Math.min(76, Math.max(50, Math.round(allAvgSat * 90)));
    const heroLumaPct = Math.min(40, Math.max(26, Math.round(avgLuma * 68)));
    const ambSatPct = Math.min(80, Math.max(48, Math.round(allAvgSat * 95)));
    const ambLumaPct = Math.min(60, Math.max(42, Math.round(avgLuma * 100)));
    return {
      heroRgb: hslToRgb(hue, heroSatPct, heroLumaPct),
      ambientRgb: hslToRgb(hue, ambSatPct, ambLumaPct),
      isVividBackground: true,
    };
  }

  // Fallback: cohesive perceptual blend of all colors on the artwork
  const [mixH, mixS, mixL] = rgbToHsl(blendR / blendWeight, blendG / blendWeight, blendB / blendWeight);
  const heroSat = mixS >= 0.08 ? Math.min(60, Math.max(22, Math.round(mixS * 110))) : Math.min(16, Math.round(mixS * 100));
  const heroLum = Math.min(36, Math.max(24, Math.round(mixL * 62)));
  const ambSat = mixS >= 0.08 ? Math.min(64, Math.max(28, Math.round(mixS * 115))) : Math.min(20, Math.round(mixS * 100));
  const ambLum = Math.min(58, Math.max(40, Math.round(mixL * 98)));
  return {
    heroRgb: hslToRgb(mixH, heroSat, heroLum),
    ambientRgb: hslToRgb(mixH, ambSat, ambLum),
    isVividBackground: false,
  };
}

/**
 * Quantizes the cover into a 5x5x5 color space to extract up to 4 real tones
 * while anchoring quad[0] to vivid cover backgrounds or the blended full-artwork color.
 */
export function extractCoverEssenceQuad(data: Uint8ClampedArray): {
  quad: PaletteQuad;
  avgL: number;
  perceptualLuma: number;
  brightFraction: number;
  solidBg: SolidCoverBgInfo;
} {
  const side = Math.max(1, Math.round(Math.sqrt(Math.floor(data.length / 4))));
  const vividOrBlend = extractVividBackgroundOrBlendColor(data, side, side);
  const solidBg = detectSolidCoverBackground(data, side, side);
  const buckets = new Map<
    number,
    { sumR: number; sumG: number; sumB: number; count: number }
  >();
  let totalR = 0;
  let totalG = 0;
  let totalB = 0;
  let totalPerceptualLuma = 0;
  let brightPixels = 0;
  let chromaticPixels = 0;
  let totalCount = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const a = data[i + 3] ?? 255;
    if (a < 180) continue;
    totalR += r;
    totalG += g;
    totalB += b;
    const relLuma =
      0.2126 * srgbChannelToLinear(r) +
      0.7152 * srgbChannelToLinear(g) +
      0.0722 * srgbChannelToLinear(b);
    totalPerceptualLuma += relLuma;
    if (relLuma >= 0.55) brightPixels++;
    const [, pxSat, pxL] = rgbToHsl(r, g, b);
    if (pxSat >= 0.14 && pxL >= 0.06 && pxL <= 0.94) {
      chromaticPixels++;
    }
    totalCount++;

    const qr = Math.min(4, Math.floor(r / 51));
    const qg = Math.min(4, Math.floor(g / 51));
    const qb = Math.min(4, Math.floor(b / 51));
    const key = qr * 25 + qg * 5 + qb;
    const existing = buckets.get(key);
    if (existing) {
      existing.sumR += r;
      existing.sumG += g;
      existing.sumB += b;
      existing.count++;
    } else {
      buckets.set(key, { sumR: r, sumG: g, sumB: b, count: 1 });
    }
  }

  if (totalCount === 0) {
    return {
      quad: [
        [58, 58, 66],
        [48, 48, 55],
        [38, 38, 44],
        [18, 18, 22],
      ],
      avgL: 0.45,
      perceptualLuma: 0.22,
      brightFraction: 0.1,
      solidBg,
    };
  }

  const avgRgb: RgbTriple = [totalR / totalCount, totalG / totalCount, totalB / totalCount];
  const [, , avgL] = rgbToHsl(avgRgb[0], avgRgb[1], avgRgb[2]);
  const perceptualLuma = totalPerceptualLuma / totalCount;
  const brightFraction = brightPixels / totalCount;
  const hasRichColor = chromaticPixels / totalCount >= 0.08;

  const ranked = Array.from(buckets.values())
    .map((b) => {
      const rgb: RgbTriple = [
        Math.round(b.sumR / b.count),
        Math.round(b.sumG / b.count),
        Math.round(b.sumB / b.count),
      ];
      const [, sat, luma] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
      const isExtremeDarkOrWhite = sat < 0.12 && (luma < 0.14 || luma > 0.88);
      const lumWeight = luma >= 0.18 && luma <= 0.78 ? 1.22 : 0.76;
      const chromaticGate = hasRichColor && isExtremeDarkOrWhite ? 0.18 : 1;
      const prominence = b.count * (0.48 + sat * 1.45) * lumWeight * chromaticGate;
      return {
        rawRgb: rgb,
        rgb: toneDownExtremeNeon(rgb, false),
        sat,
        luma,
        prominence,
      };
    })
    .sort((a, b) => b.prominence - a.prominence);

  const chosen: Array<{ rawRgb: RgbTriple; rgb: RgbTriple; sat: number; luma: number; prominence: number }> = [];
  for (const minDist of [40, 22, 0]) {
    for (const item of ranked) {
      if (chosen.length >= 4) break;
      if (chosen.some((c) => rgbDist(c.rgb, item.rgb) < minDist && minDist > 0)) continue;
      if (minDist === 0 && chosen.includes(item)) continue;
      chosen.push(item);
    }
    if (chosen.length >= 4) break;
  }

  // Minimalist / monochrome covers: fill remaining slots with authentic tonal steps from cover average
  const baseTone = toneDownExtremeNeon(avgRgb, false);
  const [baseH, baseS, baseL] = rgbToHsl(baseTone[0], baseTone[1], baseTone[2]);
  const mutedSatPct = Math.min(40, Math.round(baseS * 100));
  const tonalFallbackLumas = [
    Math.min(72, Math.max(28, Math.round(baseL * 100) + 12)),
    Math.min(62, Math.max(22, Math.round(baseL * 100))),
    Math.min(50, Math.max(16, Math.round(baseL * 100) - 10)),
    Math.min(34, Math.max(11, Math.round(baseL * 100) - 22)),
  ];
  let fallbackIdx = 0;
  while (chosen.length < 4) {
    const stepL = tonalFallbackLumas[fallbackIdx % tonalFallbackLumas.length]!;
    fallbackIdx++;
    const stepRgb = hslToRgb(baseH, mutedSatPct, stepL);
    chosen.push({
      rawRgb: stepRgb,
      rgb: stepRgb,
      sat: mutedSatPct / 100,
      luma: stepL / 100,
      prominence: 0,
    });
  }

  let deepestIdx = 0;
  for (let i = 1; i < chosen.length; i++) {
    if (chosen[i]!.luma < chosen[deepestIdx]!.luma) {
      deepestIdx = i;
    }
  }
  const deepest = chosen[deepestIdx]!.rgb;
  const others = chosen.filter((_, i) => i !== deepestIdx).map((c) => c.rgb);
  const quad: PaletteQuad = [
    vividOrBlend.ambientRgb,
    others[1] ?? others[0] ?? baseTone,
    others[2] ?? others[1] ?? others[0] ?? baseTone,
    deepest,
  ];
  return { quad, avgL, perceptualLuma, brightFraction, solidBg };
}

function sampleImageIntoQuad(img: HTMLImageElement) {
  if (!paletteSampleCanvas) {
    paletteSampleCanvas = document.createElement('canvas');
    paletteSampleCanvas.width = 32;
    paletteSampleCanvas.height = 32;
  }
  const ctx = paletteSampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.clearRect(0, 0, 32, 32);
  ctx.drawImage(img, 0, 0, 32, 32);
  const { data } = ctx.getImageData(0, 0, 32, 32);
  return extractCoverEssenceQuad(data);
}

/**
 * Extracts faithful harmonious cover colors (4 real cover tones + luminance) and interpolates
 * `--pm-ambient-1/2/3` instantaneously (fast thumbnail + canonical multi-size cache + snappy transition).
 */
export function animateAmbientPaletteFromCover(track: Track | null, durationMs = 260): void {
  if (typeof document === 'undefined') return;
  const fallback = fallbackPaletteForTrack(track);
  const rawHigh = track?.thumbnailHighUrl?.trim() || '';
  const rawThumb = track?.thumbnailUrl?.trim() || '';
  const imgUrl = resolveFastCoverSampleUrl(track);
  const isLongCrossfade = durationMs > 600;
  const fastDuration = durationMs <= 0 ? 0 : isLongCrossfade ? durationMs : Math.min(durationMs, 260);
  activePaletteTrackKey = track ? `${track.id}::${rawHigh || rawThumb || imgUrl}` : '';

  if (!imgUrl) {
    updateLiveCoverBrightness(0.22, 0.1, null);
    transitionToPalette(fallback, fastDuration);
    return;
  }

  const cached = getPaletteCacheEntry(imgUrl, rawHigh, rawThumb);
  if (cached) {
    updateLiveCoverBrightness(cached.perceptualLuma, cached.brightFraction, cached.solidBg);
    transitionToPalette(cached.triplet, fastDuration, cached.luma, cached.quad);
    return;
  }

  if (typeof Image === 'undefined') {
    updateLiveCoverBrightness(0.22, 0.1, null);
    transitionToPalette(fallback, fastDuration);
    return;
  }

  const startedAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const token = ++activeExtractToken;
  loadSharedCorsCoverImage(
    imgUrl,
    (img) => {
      if (token !== activeExtractToken) return;
      const elapsed =
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAtMs;
      const remainingMs =
        durationMs <= 0
          ? 0
          : isLongCrossfade
            ? Math.max(280, durationMs - elapsed)
            : Math.max(140, Math.min(260, durationMs - Math.round(elapsed * 0.2)));
      try {
        const sampled = sampleImageIntoQuad(img);
        if (!sampled) return;
        const { quad, avgL, perceptualLuma, brightFraction, solidBg } = sampled;
        const extracted: PaletteTriplet = [quad[0], quad[1], quad[3]];
        setPaletteCacheEntry([imgUrl, rawHigh, rawThumb], {
          triplet: extracted,
          quad,
          luma: avgL,
          perceptualLuma,
          brightFraction,
          solidBg,
        });
        updateLiveCoverBrightness(perceptualLuma, brightFraction, solidBg);
        transitionToPalette(extracted, remainingMs, avgL, quad);
      } catch {
        updateLiveCoverBrightness(0.22, 0.1, null);
        transitionToPalette(fallback, remainingMs);
      }
    },
    () => {
      if (token !== activeExtractToken) return;
      const elapsed =
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAtMs;
      const remainingMs =
        durationMs <= 0
          ? 0
          : isLongCrossfade
            ? Math.max(280, durationMs - elapsed)
            : Math.max(140, Math.min(260, durationMs));
      updateLiveCoverBrightness(0.22, 0.1, null);
      transitionToPalette(fallback, remainingMs);
    }
  );
}

export function applyAmbientPaletteFromCover(track: Track | null, durationMs = 260): void {
  animateAmbientPaletteFromCover(track, durationMs);
}

const palettePrefetchInFlight = new Set<string>();
let paletteSampleCanvas: HTMLCanvasElement | null = null;

/**
 * Quietly pre-extracts cover palette into `paletteCache` ahead of time (e.g. for next queued track)
 * so track skip or crossfade start hits cache in 0.00ms without decode or network stalls.
 */
export function prefetchAmbientPaletteFromCover(imgUrl?: string | null): void {
  const rawUrl = imgUrl?.trim();
  if (!rawUrl || typeof document === 'undefined' || typeof Image === 'undefined') {
    return;
  }
  const alreadyCachedCors = getCachedCorsCoverImage(rawUrl);
  const optimized = alreadyCachedCors ? rawUrl : optimizeArtworkUrl(rawUrl, 'thumb', false) || rawUrl;
  const sampleUrl = getCachedCorsCoverImage(optimized) ? optimized : alreadyCachedCors ? rawUrl : optimized;
  if (
    getPaletteCacheEntry(sampleUrl, rawUrl) ||
    palettePrefetchInFlight.has(sampleUrl) ||
    palettePrefetchInFlight.has(rawUrl)
  ) {
    return;
  }
  palettePrefetchInFlight.add(sampleUrl);
  loadSharedCorsCoverImage(
    sampleUrl,
    (img) => {
      palettePrefetchInFlight.delete(sampleUrl);
      if (getPaletteCacheEntry(sampleUrl, rawUrl)) return;
      try {
        const sampled = sampleImageIntoQuad(img);
        if (!sampled) return;
        const { quad, avgL, perceptualLuma, brightFraction, solidBg } = sampled;
        const extracted: PaletteTriplet = [quad[0], quad[1], quad[3]];
        setPaletteCacheEntry([sampleUrl, rawUrl], {
          triplet: extracted,
          quad,
          luma: avgL,
          perceptualLuma,
          brightFraction,
          solidBg,
        });
      } catch {
        // ignore tainted prefetch
      }
    },
    () => {
      palettePrefetchInFlight.delete(sampleUrl);
    }
  );
}

const characteristicColorCache = new Map<string, RgbTriple>();

function sampleImageCharacteristicColor(url: string): Promise<RgbTriple | null> {
  const cleanUrl = url?.trim();
  if (!cleanUrl) return Promise.resolve(null);
  const canon = canonicalCoverColorKey(cleanUrl);
  const hit = characteristicColorCache.get(cleanUrl) ?? (canon ? characteristicColorCache.get(canon) : undefined);
  if (hit) return Promise.resolve(hit);
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  const sampleUrl = optimizeArtworkUrl(cleanUrl, 'thumb', false) || cleanUrl;
  return new Promise((resolve) => {
    loadSharedCorsCoverImage(
      sampleUrl,
      (img) => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 32;
          canvas.height = 32;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, 32, 32);
          const { data } = ctx.getImageData(0, 0, 32, 32);
          const { heroRgb } = extractVividBackgroundOrBlendColor(data, 32, 32);

          characteristicColorCache.set(cleanUrl, heroRgb);
          if (canon) characteristicColorCache.set(canon, heroRgb);
          characteristicColorCache.set(sampleUrl, heroRgb);
          while (characteristicColorCache.size > 96) {
            const oldest = characteristicColorCache.keys().next().value;
            if (!oldest) break;
            characteristicColorCache.delete(oldest);
          }
          resolve(heroRgb);
        } catch {
          resolve(null);
        }
      },
      () => resolve(null)
    );
  });
}

/**
 * Extracts the most characteristic color from an artist banner/avatar URL list for sticky header styling.
 */
export async function extractCharacteristicImageColor(
  urls: readonly (string | null | undefined)[]
): Promise<RgbTriple | null> {
  for (const raw of urls) {
    const url = raw?.trim();
    if (!url) continue;
    const rgb = await sampleImageCharacteristicColor(url);
    if (rgb) return rgb;
  }
  return null;
}
