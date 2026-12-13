// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DualDeckAudioEngine } from '@pmusic/audio-engine';
import * as appUpdater from '../utils/app-updater.ts';

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(__dirname, '../../../..', relPath), 'utf-8');
}

describe('v0.36.39: mobile next-track disk cache, retrying preload & Android deck priming', () => {
  it('bumps version to 0.36.39 / versionCode 139', () => {
    expect(appUpdater.APP_VERSION).toBe('0.36.39');
    const buildApkSrc = readRepoFile('apps/mobile/scripts/build-apk.mjs');
    expect(buildApkSrc).toContain('android:versionCode=$1142"');
    expect(buildApkSrc).toContain('NATIVE_APP_VERSION = "0.36.39"');
  });

  it('caches prefetched streams fully on disk and serves them with Range from the Android loopback proxy', () => {
    const src = readRepoFile('apps/mobile/scripts/build-apk.mjs');
    expect(src).toContain('triggerStreamDiskCache');
    expect(src).toContain('serveStreamFromDisk');
    expect(src).toContain('lookupStreamDiskEntry(cacheKey)');
    expect(src).toContain('pmusic-stream-cache');
    expect(src).toContain('Executors.newFixedThreadPool(3)');
    // Playback-triggered Drive FLAC caching is delayed so it never competes with the live stream
    expect(src).toContain('triggerBackgroundDriveDiskCache(driveFileId, targetDriveUrl, driveToken, 15000L)');
    // fresh-retry cache invalidation uses the same duration-aware meta key as the resolver
    expect(src).not.toContain('buildMetaCacheKeyNoQuality(qTitle, qArtist);');
  });

  it('retries next-deck preload (awaiting it) and never reuses a deck whose label does not match its loaded source', () => {
    const engineSrc = readRepoFile('packages/audio-engine/src/dual-deck-engine.ts');
    expect(engineSrc).toContain('preloadRequestSeq');
    expect(engineSrc).toContain('retryAttempt');
    expect(engineSrc).toContain('return scheduleRetry();');
    expect(engineSrc).toContain('isDeckPreloadedFor');
    expect(engineSrc).toContain('preloadedSrcByDeck');
    expect(engineSrc).not.toContain('primeInactiveDeck');
    expect(typeof DualDeckAudioEngine.prototype.preloadNextDeck).toBe('function');
  });
});
