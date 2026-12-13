import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('v0.36.54 zero-lag smoothed shaders, chunky Now Playing icons, Android Back closes modals first & standalone Library FAB', () => {
  it('eliminates pixel blocks in Pintura & Pulso via 4-pass wrap-around Gaussian noise blur & pyramid cover canvas without laggy oversized buffers', () => {
    const exoticSrc = readFileSync(
      resolve(__dirname, '../components/ExoticBackdropCanvas.tsx'),
      'utf8'
    );
    expect(exoticSrc).toContain('for (let pass = 0; pass < 4; pass++)');
    expect(exoticSrc).toContain("cOut.filter = 'blur(4px)'");
    expect(exoticSrc).toContain('c1.drawImage(exoticScratch1, 0, 0, 96, 96, 0, 0, 48, 48);');
    expect(exoticSrc).toContain('const maxLongEdge = isMobileLike ? 340 : 400;');
    expect(exoticSrc).toContain('canvas.width = Math.max(88, Math.round(canvas.height * aspectRatio));');
  });

  it('uses chunkier icon stroke widths and sizes inside NowPlayingSheet', () => {
    const transportSrc = readFileSync(
      resolve(__dirname, '../components/TransportIcons.tsx'),
      'utf8'
    );
    expect(transportSrc).toContain('strokeWidth={2.65}');

    const heartSrc = readFileSync(
      resolve(__dirname, '../components/LiquidHeartIcon.tsx'),
      'utf8'
    );
    expect(heartSrc).toContain('strokeWidth="2.55"');

    const overlaysSrc = readFileSync(
      resolve(__dirname, '../components/Overlays.tsx'),
      'utf8'
    );
    expect(overlaysSrc).toContain('strokeWidth={2.65}');
    expect(overlaysSrc).toContain('strokeWidth={2.5}');
    expect(overlaysSrc).toContain('h-[22px] w-[22px] md:h-4 md:w-4');
    expect(overlaysSrc).toContain('className="h-[18px] w-[18px] md:h-[20px] md:w-[20px]"');
  });

  it('closes any open modal, sheet, context menu or drawer FIRST on Android Back before navigating back or closing screens underneath', () => {
    const appSrc = readFileSync(resolve(__dirname, '../App.tsx'), 'utf8');
    expect(appSrc).toContain("new CustomEvent('pmusic:android-back', { cancelable: true })");
    const backFnStart = appSrc.indexOf('win.__pmusicHandleAndroidBack = () => {');
    const backFnEnd = appSrc.indexOf('return () => {', backFnStart);
    const backFn = appSrc.slice(backFnStart, backFnEnd);

    const detailIdx = backFn.indexOf('if (st.activeDetailView)');
    expect(detailIdx).toBeGreaterThan(0);

    for (const modalCheck of [
      'st.trackMenu',
      'st.playlistContextMenu',
      'st.collectionMenu',
      'st.trackInfoModalTrack',
      'st.addToPlaylistModalTrack',
      'st.createPlaylistModalOpen',
      'st.playlistAppearanceModal',
      'st.importModalOpen',
      'st.jamInviteModalOpen',
      'st.notificationsPanelOpen',
      'st.wrappedModalOpen',
      'st.authOnboardingOpen',
      'st.nowPlayingOpen',
    ]) {
      const idx = backFn.indexOf(modalCheck);
      expect(idx).toBeGreaterThan(-1);
      expect(idx).toBeLessThan(detailIdx);
    }

    const overlaysSrc = readFileSync(resolve(__dirname, '../components/Overlays.tsx'), 'utf8');
    expect(overlaysSrc).toContain("window.addEventListener('pmusic:android-back', onAndroidBack)");
  });

  it('renders a larger, squircle-distinct Library (+) FAB cleanly separated above the mobile mini-player', () => {
    const screensSrc = readFileSync(
      resolve(__dirname, '../components/Screens.tsx'),
      'utf8'
    );
    expect(screensSrc).toContain('h-[60px] w-[60px] items-center justify-center rounded-[20px]');
    expect(screensSrc).toContain('<Plus className="h-7 w-7" strokeWidth={2.75} />');
    expect(screensSrc).toContain('9.75rem+max(0.5rem,var(--pm-safe-bottom,env(safe-area-inset-bottom)))');
  });
});
