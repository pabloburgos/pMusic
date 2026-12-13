import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectSolidCoverBackground } from '../utils/cover-color.ts';
import { usePMusicStore } from '../store/usePMusicStore.ts';

describe('v0.36.52 backdrops, force-dark filter, uncropped mobile queue, studio borders, library & chat lock', () => {
  it('detects solid cover background AND distinguishes matching vs contrasting bottom edge', () => {
    const w = 32;
    const h = 32;
    const solidAllWhite = new Uint8ClampedArray(w * h * 4);
    const solidWhiteContrastingBottom = new Uint8ClampedArray(w * h * 4);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const centerLogo = x >= 11 && x <= 20 && y >= 11 && y <= 20;
        const bgVal = centerLogo ? 22 : 250;
        solidAllWhite[idx] = bgVal;
        solidAllWhite[idx + 1] = bgVal;
        solidAllWhite[idx + 2] = bgVal;
        solidAllWhite[idx + 3] = 255;

        const bottomBand = y >= h - 3 && x >= 6 && x <= w - 7;
        const val2 = centerLogo || bottomBand ? 28 : 248;
        solidWhiteContrastingBottom[idx] = val2;
        solidWhiteContrastingBottom[idx + 1] = val2;
        solidWhiteContrastingBottom[idx + 2] = val2;
        solidWhiteContrastingBottom[idx + 3] = 255;
      }
    }

    const r1 = detectSolidCoverBackground(solidAllWhite, w, h);
    expect(r1.isSolid).toBe(true);
    expect(r1.isLight).toBe(true);
    expect(r1.bottomMatchesBg).toBe(true);

    const r2 = detectSolidCoverBackground(solidWhiteContrastingBottom, w, h);
    expect(r2.isSolid).toBe(true);
    expect(r2.isLight).toBe(true);
    expect(r2.bottomMatchesBg).toBe(false);
  });

  it('persists nowPlayingForceDark in usePMusicStore', () => {
    expect(usePMusicStore.getState().nowPlayingForceDark).toBe(false);
    usePMusicStore.getState().setNowPlayingForceDark(true);
    expect(usePMusicStore.getState().nowPlayingForceDark).toBe(true);
    usePMusicStore.getState().setNowPlayingForceDark(false);
    expect(usePMusicStore.getState().nowPlayingForceDark).toBe(false);
  });

  it('uses desktop 9:16 crop for mobile Paint and energetic aspect-preserved mobile Pulse shaders', () => {
    const src = readFileSync(
      resolve(__dirname, '../components/ExoticBackdropCanvas.tsx'),
      'utf8'
    );
    expect(src).toContain('float invH = 1.0 / max(1.0, u_res.y);');
    expect(src).toMatch(/style === 'pulse'\s*\?\s*mobileMode\s*\?\s*MOBILE_PULSE_FRAGMENT_SRC/);
    expect(src).toContain('float t = u_time * 0.56;');
    expect(src).toContain('canvas.width = Math.max(88, Math.round(canvas.height * aspectRatio));');
  });

  it('adds smooth ambient cover crossfade, smoked force-dark filter, uncropped mobile queue peek & smooth ink transitions', () => {
    const overlaysSrc = readFileSync(resolve(__dirname, '../components/Overlays.tsx'), 'utf8');
    expect(overlaysSrc).toContain('testId="display-force-dark-switch"');
    expect(overlaysSrc).toContain('pm-ambient-cover-in');
    expect(overlaysSrc).toContain('pm-ambient-cover-out');
    expect(overlaysSrc).toContain('activeSolidMobileBg.bottomMatchesBg');
    expect(overlaysSrc).toContain('h-[34dvh] min-h-[216px] max-h-[37dvh]');
    expect(overlaysSrc).toContain("w-[min(46vw,168px,21dvh)]");
    expect(overlaysSrc).not.toContain('-translate-y-[20dvh] scale-[0.94]');

    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf8');
    expect(cssSrc).toContain('@keyframes pmAmbientCoverIn');
    expect(cssSrc).toContain('transition: background-color 420ms ease, color 420ms ease;');
  });

  it('prevents clipped selection borders in Cover & Banner Studio via inset rings and inner grid padding', () => {
    const coverSrc = readFileSync(resolve(__dirname, '../components/PlaylistCoverDesigner.tsx'), 'utf8');
    const bannerSrc = readFileSync(resolve(__dirname, '../components/PlaylistBannerDesigner.tsx'), 'utf8');
    expect(coverSrc).toContain('overflow-y-auto p-1.5 pm-no-scrollbar');
    expect(coverSrc).toContain('ring-2 ring-inset ring-white');
    expect(bannerSrc).toContain('overflow-y-auto p-1.5 pm-no-scrollbar');
    expect(bannerSrc).toContain('ring-2 ring-inset ring-white');
  });

  it('removes Mi Top from Library & Mobile Hub, adds expandable magnifying search + bottom-right FAB, and locks mobile chat height', () => {
    const screensSrc = readFileSync(resolve(__dirname, '../components/Screens.tsx'), 'utf8');
    expect(screensSrc).not.toContain('library-my-top-btn');
    expect(screensSrc).toContain('data-testid="library-animated-search"');
    expect(screensSrc).toContain('data-testid="library-mobile-fab-create"');

    const hubSrc = readFileSync(resolve(__dirname, '../components/MobileHubPage.tsx'), 'utf8');
    expect(hubSrc).not.toContain('Mi Top y estadísticas');

    const appSrc = readFileSync(resolve(__dirname, '../App.tsx'), 'utf8');
    expect(appSrc).toContain("h-[var(--pm-vvh,100dvh)] overflow-hidden");
    expect(appSrc).toContain('+148px');

    const chatSrc = readFileSync(resolve(__dirname, '../components/FriendChatPanel.tsx'), 'utf8');
    expect(chatSrc).toContain('data-testid="friend-chat-composer"');
    expect(chatSrc).toContain('shrink-0 items-center');
  });
});
