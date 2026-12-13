// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildFlacEntry,
  matchTrackToDriveFlac,
} from '../services/google-drive-flac.ts';
import { syncNativeSystemBars, THEME_MOBILE_NAV_BG } from '../utils/system-bars.ts';
import { waitForLocalApiReady } from '../platform/web-bridge.ts';
import { APP_VERSION } from '../utils/app-updater.ts';

describe('v0.36.29: Drive FLAC matching, cold-start readiness, post-load flash guard, native Android bar, pure-black mobile fade, Ambiental queue square, drag clip & queue grab anchor', () => {
  it('matches artistless FLAC files, dot/space track numbers, reversed Title - Artist files, and artist aliases', () => {
    const entries = [
      buildFlacEntry({ id: 'f1', name: '01.PREGUNTAS.flac' }, 'La Pantera'),
      buildFlacEntry({ id: 'f2', name: '02 Mi Luz.flac' }, 'Rvfv'),
      buildFlacEntry({ id: 'f3', name: 'Columbia - Quevedo.flac' }),
      buildFlacEntry({ id: 'f4', name: 'Cruzzi - Me Muevo Con Dios.flac' }),
      buildFlacEntry({ id: 'f5', name: 'VERANO - INTRO.flac' }, 'La Pantera'),
    ];

    expect(
      matchTrackToDriveFlac(
        { title: 'PREGUNTAS', artists: [{ name: 'La Pantera' }] },
        entries
      )?.fileId
    ).toBe('f1');

    expect(
      matchTrackToDriveFlac(
        { title: 'Mi Luz', artists: [{ name: 'Rvfv' }] },
        entries
      )?.fileId
    ).toBe('f2');

    expect(
      matchTrackToDriveFlac(
        { title: 'Columbia', artists: [{ name: 'Quevedo' }] },
        entries
      )?.fileId
    ).toBe('f3');

    expect(
      matchTrackToDriveFlac(
        { title: 'Me Muevo Con Dios', artists: [{ name: 'Cruz Cafuné' }] },
        entries
      )?.fileId
    ).toBe('f4');

    expect(
      matchTrackToDriveFlac(
        { title: 'VERANO - INTRO', artists: [{ name: 'La Pantera' }] },
        entries
      )?.fileId
    ).toBe('f5');

    const apiHandlerSrc = readFileSync(
      resolve(__dirname, '../../../../packages/providers/src/api-handler.ts'),
      'utf-8'
    );
    expect(apiHandlerSrc).toContain("pathname === '/api/health'");
    expect(apiHandlerSrc).toContain('folderQueue');
    expect(apiHandlerSrc).toContain('visitedFolders.size < 40');
  });

  it('keeps Android native navigation bar transparent over theme canvas, restores floating pill bar, and blends mobile banners to pure black', () => {
    expect(THEME_MOBILE_NAV_BG.obsidian).toBe('#000000');
    expect(THEME_MOBILE_NAV_BG.obsidian).not.toBe('#141416');

    let capturedNavHex = '';
    (window as unknown as { PMusicNative?: unknown }).PMusicNative = {
      setSystemBarsSplitAppearance: (
        _ds: boolean,
        _dn: boolean,
        _sb: string,
        nb: string
      ) => {
        capturedNavHex = nb;
      },
    };
    syncNativeSystemBars({
      nowPlayingOpen: false,
      isLightBackdrop: false,
      themeId: 'obsidian',
    });
    expect(capturedNavHex).toBe('transparent');
    delete (window as unknown as { PMusicNative?: unknown }).PMusicNative;

    const appSrc = readFileSync(resolve(__dirname, '../App.tsx'), 'utf-8');
    expect(appSrc).toContain('bg-[#141418]/90');
    expect(appSrc).toContain('bg-[#FDFBF7]/92');

    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('--pm-bg-stage: var(--pm-bg-canvas);');
    expect(cssSrc).toContain('--pm-page-stage-bg: var(--pm-bg-canvas);');

    const dailyBannerSrc = readFileSync(
      resolve(__dirname, '../components/DailyMixHeroBanner.tsx'),
      'utf-8'
    );
    expect(dailyBannerSrc).toContain('bg-[var(--pm-page-stage-bg,var(--pm-bg-stage))]');
  });

  it('removes drag clipping on VirtualizedTrackList, preserves full-row cursor anchor in DesktopRightPanel queue, and eliminates post-load flashes / cold-start failure', async () => {
    const vListSrc = readFileSync(
      resolve(__dirname, '../components/VirtualizedTrackList.tsx'),
      'utf-8'
    );
    expect(vListSrc).not.toContain("contain: 'layout style paint'");

    const rightPanelSrc = readFileSync(
      resolve(__dirname, '../components/DesktopRightPanel.tsx'),
      'utf-8'
    );
    expect(rightPanelSrc).toContain("presentation: 'full-row'");
    expect(rightPanelSrc).toContain('anchorOffsetX: rowRect.width > 0 ? curX - rowRect.left : 28');

    const artworkSrc = readFileSync(
      resolve(__dirname, '../components/TrackArtwork.tsx'),
      'utf-8'
    );
    expect(artworkSrc).toContain('lastLoadedSrcRef.current === renderSrc');
    expect(artworkSrc).toContain('pre.decode');

    const overlaysSrc = readFileSync(
      resolve(__dirname, '../components/Overlays.tsx'),
      'utf-8'
    );
    expect(overlaysSrc).not.toContain('pm-cover-slide-next');
    expect(overlaysSrc).toContain("? 'aspect-square w-full max-h-[46dvh]'");
    expect(overlaysSrc).toContain(": 'h-[56dvh] w-full'");

    const readyNow = await waitForLocalApiReady(500);
    expect(readyNow).toBe(true);

    const storeSrc = readFileSync(resolve(__dirname, '../store/usePMusicStore.ts'), 'utf-8');
    expect(storeSrc).toContain('waitForLocalApiReady');
    expect(storeSrc).toContain('firstTrackColdRetryId');
    expect(storeSrc).toContain("if (failedSrc.includes('quality=low'))");

    const appSrc = readFileSync(resolve(__dirname, '../App.tsx'), 'utf-8');
    expect(appSrc).toContain("themeId === 'nordic-light' ? '#1C1915' : '#FFFFFF'");

    const buildApkSrc = readFileSync(
      resolve(__dirname, '../../../mobile/scripts/build-apk.mjs'),
      'utf-8'
    );
    expect(APP_VERSION).toBe('0.36.39');
    expect(buildApkSrc).toContain('android:versionCode=$1142"');
    expect(buildApkSrc).toContain('android:versionName="0.36.39"');
  });
});
