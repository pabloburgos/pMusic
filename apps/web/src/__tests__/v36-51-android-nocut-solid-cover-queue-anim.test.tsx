import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  detectSolidCoverBackground,
  shouldUseDarkInkOnBackdrop,
} from '../utils/cover-color.ts';

function buildSolidCoverWithCenterLogo(
  bg: [number, number, number],
  fg: [number, number, number],
  width = 32,
  height = 32,
  logoBoxHalf = 5
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  const cx = width / 2;
  const cy = height / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inCenter =
        Math.abs(x + 0.5 - cx) <= logoBoxHalf &&
        Math.abs(y + 0.5 - cy) <= logoBoxHalf;
      const [r, g, b] = inCenter ? fg : bg;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return data;
}

describe('v0.36.51 Android zero-cut audio, solid cover adaptive ink & shadowless queue anim', () => {
  it('detects white and off-white solid covers with centered text/logo as light solid backgrounds', () => {
    const pureWhite = buildSolidCoverWithCenterLogo([255, 255, 255], [20, 20, 24]);
    const whiteRes = detectSolidCoverBackground(pureWhite, 32, 32);
    expect(whiteRes.isSolid).toBe(true);
    expect(whiteRes.isLight).toBe(true);
    expect(whiteRes.hex).toBe('#ffffff');

    const creamCover = buildSolidCoverWithCenterLogo([237, 233, 224], [38, 35, 32]);
    const creamRes = detectSolidCoverBackground(creamCover, 32, 32);
    expect(creamRes.isSolid).toBe(true);
    expect(creamRes.isLight).toBe(true);
  });

  it('detects dark/vibrant solid covers with centered logo as dark solid backgrounds (light ink)', () => {
    const crimson = buildSolidCoverWithCenterLogo([140, 16, 24], [250, 245, 245]);
    const res = detectSolidCoverBackground(crimson, 32, 32);
    expect(res.isSolid).toBe(true);
    expect(res.isLight).toBe(false);
    expect(res.hex).toBe('#8c1018');
  });

  it('rejects photographic split scenes and thin framed borders as solid covers', () => {
    const w = 32;
    const h = 32;
    const splitPhoto = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const isTop = y < h / 2;
        splitPhoto[idx] = isTop ? 240 : 28;
        splitPhoto[idx + 1] = isTop ? 240 : 34;
        splitPhoto[idx + 2] = isTop ? 240 : 48;
        splitPhoto[idx + 3] = 255;
      }
    }
    expect(detectSolidCoverBackground(splitPhoto, w, h).isSolid).toBe(false);

    const thinFramed = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const border = x < 3 || x >= w - 3 || y < 3 || y >= h - 3;
        thinFramed[idx] = border ? 250 : (x * 7) % 180;
        thinFramed[idx + 1] = border ? 250 : (y * 9) % 140;
        thinFramed[idx + 2] = border ? 250 : ((x + y) * 5) % 160;
        thinFramed[idx + 3] = 255;
      }
    }
    expect(detectSolidCoverBackground(thinFramed, w, h).isSolid).toBe(false);
  });

  it('forces dark ink on light solid covers and light ink on colored solid covers across all mobile backdrop styles', () => {
    const lightSolid = detectSolidCoverBackground(
      buildSolidCoverWithCenterLogo([252, 252, 250], [18, 18, 22])
    );
    const darkSolid = detectSolidCoverBackground(
      buildSolidCoverWithCenterLogo([28, 52, 130], [248, 248, 255])
    );

    expect(
      shouldUseDarkInkOnBackdrop({
        perceptualLuma: 0.72,
        brightFraction: 0.65,
        backdropStyle: 'ambient',
        solidBg: lightSolid,
        isMobile: true,
      })
    ).toBe(true);
    expect(
      shouldUseDarkInkOnBackdrop({
        perceptualLuma: 0.72,
        brightFraction: 0.65,
        backdropStyle: 'minimal',
        solidBg: lightSolid,
        isMobile: true,
      })
    ).toBe(true);
    expect(
      shouldUseDarkInkOnBackdrop({
        perceptualLuma: 0.8,
        brightFraction: 0.7,
        backdropStyle: 'fluid',
        solidBg: darkSolid,
        isMobile: true,
      })
    ).toBe(false);
  });

  it('uses progressive file-backed stream-through downloads and safe AudioContext recovery without 2.4s seek resets', () => {
    const apkScript = readFileSync(
      resolve(__dirname, '../../../mobile/scripts/build-apk.mjs'),
      'utf8'
    );
    expect(apkScript).toContain('class ActiveTrackDownload');
    expect(apkScript).toContain('sActiveDownloads');
    expect(apkScript).toContain('startOrJoinStreamDownload(');
    expect(apkScript).toContain('startOrJoinDriveDownload(');
    expect(apkScript).toContain('readActiveDownloadSlice(');
    expect(apkScript).toMatch(/protected void onStop\(\)[\s\S]*PMusicPlaybackService\.isCurrentlyPlaying\(\)/);

    const engineSrc = readFileSync(
      resolve(__dirname, '../../../../packages/audio-engine/src/dual-deck-engine.ts'),
      'utf8'
    );
    expect(engineSrc).toContain("ctx.addEventListener('statechange', this.audioCtxStateHandler)");
    expect(engineSrc).toContain('lastAudioCtxResumeWallMs');
    expect(engineSrc).not.toContain('stalledMs >= 2400 && !audio.paused && audio.readyState < 2');
    expect(engineSrc).toContain('stalledMs >= 8000');
  });

  it('renders shadowless/borderless mobile queue peek, solid mobile full-bleed background, and GPU-only cover reveal transitions', () => {
    const overlaysSrc = readFileSync(
      resolve(__dirname, '../components/Overlays.tsx'),
      'utf8'
    );
    expect(overlaysSrc).toContain('data-solid-mobile-bg={activeSolidMobileBg ? activeSolidMobileBg.hex : \'\'}');
    expect(overlaysSrc).not.toContain('shadow-[0_-18px_56px_rgba(0,0,0,0.82)]');
    expect(overlaysSrc).toContain('border-0 shadow-none');
    expect(overlaysSrc).not.toContain('transition-[height,transform]');
    expect(overlaysSrc).toContain('transition-[transform,opacity,filter,border-radius]');

    const cssSrc = readFileSync(
      resolve(__dirname, '../styles/index.css'),
      'utf8'
    );
    expect(cssSrc).toContain('.pm-np-mini-header-in');
  });
});
