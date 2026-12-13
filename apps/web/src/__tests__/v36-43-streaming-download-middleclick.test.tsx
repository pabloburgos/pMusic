// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { getMiddleClickQueueProps } from '../utils/middle-click-queue.ts';
import { AudioStreamResolver } from '@pmusic/providers';

const readRepoFile = (rel: string) =>
  readFileSync(resolve(__dirname, '../../../..', rel), 'utf8');

function makeTrack(id: string, title = `Song ${id}`): Track {
  return {
    id,
    title,
    artists: [{ id: `art_${id}`, name: `Artist ${id}` }],
    album: { id: `alb_${id}`, name: `Album ${id}` },
    durationSec: 185,
    thumbnailUrl: 'https://cdn.example.com/c.jpg',
    source: 'ytmusic',
  };
}

describe('v0.36.43 sidecar resilience, zero-stall streaming, mobile downloads, and middle-click queue', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('adds single or batch tracks to user queue without duplicates and shows one crisp toast', () => {
    const t0 = makeTrack('cur_0', 'Current');
    const t1 = makeTrack('q_1', 'First');
    const t2 = makeTrack('q_2', 'Second');
    const t3 = makeTrack('q_3', 'Third');

    usePMusicStore.setState({
      currentTrack: t0,
      queue: [t0, t1],
      queueIndex: 0,
      userQueueCount: 1,
      recommendedQueue: [t2, t3],
      toastMessage: null,
    });

    usePMusicStore.getState().addTracksToQueue([t2, t3, t2], 'Mi Álbum');
    const st = usePMusicStore.getState();
    expect(st.queue.map((t) => t.id)).toEqual(['cur_0', 'q_1', 'q_2', 'q_3']);
    expect(st.userQueueCount).toBe(3);
    expect(st.recommendedQueue.map((t) => t.id)).toEqual([]);
    expect(st.toastMessage).toBe('«Mi Álbum» añadida a la cola (2 temas)');
  });

  it('middle-click queue helper prevents browser auto-scroll and triggers queue without left-click', () => {
    const onOpen = vi.fn();
    const onQueue = vi.fn();
    render(
      <div
        data-testid="card"
        onClick={onOpen}
        {...getMiddleClickQueueProps(onQueue, { ignoreInteractiveChild: true })}
      >
        <span>Album Card</span>
        <a href="#artist">Artist Link</a>
      </div>
    );

    const card = screen.getByTestId('card');
    const mdEvent = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 1 });
    card.dispatchEvent(mdEvent);
    expect(mdEvent.defaultPrevented).toBe(true);

    fireEvent(card, new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
    expect(onQueue).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();

    // Clicking middle-button on a child artist link ignores enqueue
    const link = screen.getByText('Artist Link');
    fireEvent(link, new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
    expect(onQueue).toHaveBeenCalledTimes(1);
  });

  it('downloadTrackOffline recovers when Drive stream returns HTML or too-small payload and retries with fresh=1', async () => {
    const track = makeTrack('dl_resilient_1', 'Resilient Track');
    const fakeAudio = new Uint8Array(40_000).fill(7).buffer;
    const fetchedUrls: string[] = [];

    usePMusicStore.setState({
      offlineDownloads: {},
      downloadQuality: 'lossless',
      gdriveFlacEnabled: true,
      wifiOnlyDownloads: false,
      gdriveIndex: [
        {
          fileId: 'drive_bad_file',
          fileName: 'Artist dl_resilient_1 - Resilient Track.flac',
          artist: 'Artist dl_resilient_1',
          title: 'Resilient Track',
          normalizedTitle: 'resilient track',
          normalizedArtist: 'artist dl_resilient_1',
          normalizedKey: 'artist dl_resilient_1::resilient track',
          sizeBytes: 25_000_000,
        },
      ],
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      fetchedUrls.push(url);
      if (url.includes('/api/drive-stream/')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
          arrayBuffer: async () => new TextEncoder().encode('<html>quota exceeded</html>').buffer,
        } as unknown as Response;
      }
      if (url.includes('/api/stream/') && !url.includes('fresh=1')) {
        return {
          ok: false,
          status: 503,
          headers: new Headers({ 'content-type': 'application/json' }),
          arrayBuffer: async () => new ArrayBuffer(0),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'audio/mp4' }),
        arrayBuffer: async () => fakeAudio,
      } as unknown as Response;
    });

    await usePMusicStore.getState().downloadTrackOffline(track, { silent: true });
    expect(usePMusicStore.getState().offlineDownloads[track.id]).toBe('downloaded');
    expect(fetchedUrls.some((u) => u.includes('/api/drive-stream/'))).toBe(true);
    expect(fetchedUrls.some((u) => u.includes('/api/stream/') && u.includes('fresh=1'))).toBe(true);
  });

  it('AudioStreamResolver configures 512KB head cache, PO circuit breaker, and resumable recovery', () => {
    expect(typeof AudioStreamResolver).toBe('function');
    const ytStreamTs = readRepoFile('packages/providers/src/yt-stream.ts');
    expect(ytStreamTs).toContain('STREAM_HEAD_CHUNK_BYTES = 524_288');
    expect(ytStreamTs).toContain('adaptiveBlockedUntilMs');
    expect(ytStreamTs).toContain('directMobileBlockedUntilMs');
    expect(ytStreamTs).toContain('streamTailResumably');

    const buildApkMjs = readRepoFile('apps/mobile/scripts/build-apk.mjs');
    expect(buildApkMjs).toContain('/api/yt-net-proxy');
    expect(buildApkMjs).toContain('resolveViaWebViewDecipher');
    expect(buildApkMjs).toContain('handleStreamWithChunkedResumption');
    expect(buildApkMjs).toContain('bytes=1100000-1104095');
  });
});
