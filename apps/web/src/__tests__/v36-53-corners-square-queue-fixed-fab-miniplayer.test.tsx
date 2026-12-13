import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectSolidCoverBackground } from '../utils/cover-color.ts';

describe('v0.36.53 4-corner solid cover, crisp shaders, full-width square queue, zero-flash force dark, fixed FAB & mini-player prism', () => {
  it('detects solid 4-corner grey cover with large center artwork as solid with matching bottom (no gradient), while still rejecting thin frames & contrasting bottom', () => {
    const w = 32;
    const h = 32;

    // 1. "TA FACIL" style: uniform solid grey at all 4 corners & outer area (~36% total bg, ~64% central busy art)
    const taFacilLike = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const inLargeCenterArt = x >= 6 && x <= 25 && y >= 6 && y <= 25;
        if (inLargeCenterArt) {
          taFacilLike[idx] = (x * 19 + y * 7) % 180;
          taFacilLike[idx + 1] = (x * 11 + y * 13) % 140;
          taFacilLike[idx + 2] = (x * 23 + y * 5) % 190;
        } else {
          taFacilLike[idx] = 176;
          taFacilLike[idx + 1] = 176;
          taFacilLike[idx + 2] = 178;
        }
        taFacilLike[idx + 3] = 255;
      }
    }
    const resSolid = detectSolidCoverBackground(taFacilLike, w, h);
    expect(resSolid.isSolid).toBe(true);
    expect(resSolid.bottomMatchesBg).toBe(true);

    // 2. Thin 3px border around a photo must still be rejected
    const thinFramed = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const border = x < 3 || x >= w - 3 || y < 3 || y >= h - 3;
        thinFramed[idx] = border ? 245 : (x * 17) % 200;
        thinFramed[idx + 1] = border ? 245 : (y * 19) % 180;
        thinFramed[idx + 2] = border ? 245 : ((x + y) * 13) % 210;
        thinFramed[idx + 3] = 255;
      }
    }
    expect(detectSolidCoverBackground(thinFramed, w, h).isSolid).toBe(false);

    // 3. Solid cover with contrasting bottom band must report bottomMatchesBg = false
    const contrastingBottom = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const centerArt = x >= 10 && x <= 21 && y >= 10 && y <= 21;
        const bottomBand = y >= h - 2;
        const val = centerArt || bottomBand ? 24 : 244;
        contrastingBottom[idx] = val;
        contrastingBottom[idx + 1] = val;
        contrastingBottom[idx + 2] = val;
        contrastingBottom[idx + 3] = 255;
      }
    }
    const resContrast = detectSolidCoverBackground(contrastingBottom, w, h);
    expect(resContrast.isSolid).toBe(true);
    expect(resContrast.bottomMatchesBg).toBe(false);
  });

  it('renders crisp high-res Pintura & Pulso WebGL shaders on mobile', () => {
    const exoticSrc = readFileSync(
      resolve(__dirname, '../components/ExoticBackdropCanvas.tsx'),
      'utf8'
    );
    expect(exoticSrc).toContain('const TEX_SIZE = 256;');
    expect(exoticSrc).toContain('const NOISE_TEX_SIZE = 128;');
    expect(exoticSrc).toContain('const maxLongEdge = isMobileLike ? 780 : 680;');
    expect(exoticSrc).toContain('canvas.width = Math.max(88, Math.round(canvas.height * aspectRatio));');
  });

  it('scopes solid mobile background to ambient, removes bottom gradient when bottom matches, makes quick-queue cover uncropped full-width square, and synchronizes smooth Force Dark transitions', () => {
    const overlaysSrc = readFileSync(resolve(__dirname, '../components/Overlays.tsx'), 'utf8');
    expect(overlaysSrc).toContain(
      "isMobileBackdrop && nowPlayingBackdropStyle === 'ambient' && coverBrightness.solidBg?.isSolid"
    );
    expect(overlaysSrc).toContain(
      "const useCanvasBackdrop =\n      nowPlayingBackdropStyle !== 'minimal' && nowPlayingBackdropStyle !== 'ambient';"
    );
    expect(overlaysSrc).toContain('isSeamlessSolidCover');
    expect(overlaysSrc).toContain("const coverFrameHeightClass = isPeeked\n                  ? 'h-[min(100vw,46dvh)]'");
    expect(overlaysSrc).toContain('const coverShiftYPct = isPeeked ? 0 : -dragProgress * 3;');
    expect(overlaysSrc).toContain('data-testid="np-ambient-gradient-layer"');
    expect(overlaysSrc).toContain("'--pm-np-sync-ms': `${npSyncTransitionMs}ms`");
    expect(overlaysSrc).toContain('pm-ambient-cover-frame');
    expect(overlaysSrc).toContain('forceDarkStrong');

    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf8');
    expect(cssSrc).toContain('.pm-ambient-cover-frame');
    expect(cssSrc).toContain('var(--pm-ambient-cover-ms, 760ms)');
    expect(cssSrc).toContain('.pm-mobile-dock-prism-viewport');
    expect(cssSrc).toContain('@keyframes pmMobileDockPrismRoll');
    expect(cssSrc).toContain('translateZ(22px)');
  });

  it('portals mobile Library + FAB to document.body and locks mobile mini-player crossfade prism height to 44px', () => {
    const screensSrc = readFileSync(resolve(__dirname, '../components/Screens.tsx'), 'utf8');
    expect(screensSrc).toMatch(/activeTab === 'Biblioteca'[\s\S]*createPortal\([\s\S]*data-testid="library-mobile-fab-create"[\s\S]*document\.body/);

    const appSrc = readFileSync(resolve(__dirname, '../App.tsx'), 'utf8');
    expect(appSrc).toContain('className="flex h-11 items-center justify-between gap-2"');
    expect(appSrc).toContain('pm-mobile-dock-prism-viewport relative min-w-0 flex-1');
    expect(appSrc).toContain('pmMobileDockPrismRoll');
  });
});
