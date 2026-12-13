// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as appUpdater from '../utils/app-updater.ts';

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(__dirname, '../../../..', relPath), 'utf-8');
}

describe('v0.36.39: mobile prefetch no longer floods YouTube or downloads whole files by accident', () => {
  it('bumps version to 0.36.39 / versionCode 141', () => {
    expect(appUpdater.APP_VERSION).toBe('0.36.39');
    const buildApkSrc = readRepoFile('apps/mobile/scripts/build-apk.mjs');
    expect(buildApkSrc).toContain('android:versionCode=$1142"');
    expect(buildApkSrc).toContain('NATIVE_APP_VERSION = "0.36.39"');
  });

  it('Android proxy: playback resolves have priority over prefetch, prefetch is capped and disk caching is opt-in', () => {
    const src = readRepoFile('apps/mobile/scripts/build-apk.mjs');
    expect(src).toContain('sActivePlaybackResolves');
    expect(src).toContain('prefetchPool = Executors.newFixedThreadPool(2)');
    expect(src).toContain('final boolean diskCache');
    expect(src).toContain('final boolean fullCache');
    expect(src).toContain('"1".equals(uri.getQueryParameter("disk"))');
    expect(src).toContain('System.currentTimeMillis() < ytBotCooldownUntilMs) return;');
  });

  it('web store: only queue-next tracks request a full disk cache; row touches and detail views no longer prefetch aggressively', () => {
    const store = readRepoFile('apps/web/src/store/usePMusicStore.ts');
    expect(store).toContain('prefetchTrackStream: (track, immediate = false, disk = false)');
    expect(store).toContain("disk ? '&disk=1' : ''");
    expect(store).toContain('stAfterPlay.prefetchTrackStream(up, true, true)');
    expect(store).toContain('for (let offset = 1; offset <= 2; offset++)');
    expect(store).not.toContain('(data.topSongs ?? []).slice(0, 4)');
    const screens = readRepoFile('apps/web/src/components/Screens.tsx');
    expect(screens).toContain("if (e.pointerType === 'mouse') prefetchTrackStream(track, true);");
  });
});
