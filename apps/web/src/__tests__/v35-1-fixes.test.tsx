// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { IPreferencesStorageBridge } from '@pmusic/core';
import { PlaylistImporter } from '@pmusic/providers';
import { LibraryStore, SyncEngine } from '@pmusic/sync';
import { useRecapReducedMotion } from '../components/recap/recap-motion.ts';
import { createResilientSupabaseFetch } from '../platform/web-bridge.ts';
import { usePMusicStore } from '../store/usePMusicStore.ts';

function createMemoryPrefs(): IPreferencesStorageBridge {
  const map = new Map<string, string>();
  return {
    async getItem(key: string) {
      return map.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      map.set(key, value);
    },
    async removeItem(key: string) {
      map.delete(key);
    },
  };
}

function RecapMotionProbe() {
  const reduced = useRecapReducedMotion();
  return <div data-testid="recap-reduced">{reduced ? 'true' : 'false'}</div>;
}

describe('v0.35.1 fixes', () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      value: originalMatchMedia,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
    usePMusicStore.getState().clearTrackSelection();
    usePMusicStore.setState({ reducedMotionPref: false });
    document.documentElement.classList.remove('pm-reduced-motion');
  });

  it('ignores OS prefers-reduced-motion in Recap parallax and only obeys reducedMotionPref', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn((query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })),
    });

    usePMusicStore.setState({ reducedMotionPref: false });
    render(<RecapMotionProbe />);
    expect(screen.getByTestId('recap-reduced').textContent).toBe('false');

    act(() => {
      usePMusicStore.getState().setReducedMotionPref(true);
    });
    expect(screen.getByTestId('recap-reduced').textContent).toBe('true');
  });

  it('rejects zombie cached Google auth online when getSession returns null, while keeping offline cache fallback', async () => {
    const prefs = createMemoryPrefs();
    const lib = new LibraryStore(prefs);
    await lib.setOwnerUserId('user-google-123');
    await prefs.setItem(
      'pmusic.sync.lastAuthState.v1',
      JSON.stringify({
        userId: 'user-google-123',
        email: 'pabloburgostena@gmail.com',
        displayName: 'Pablo',
        avatarUrl: null,
        connected: true,
        updatedAt: Date.now(),
      })
    );

    const engine = new SyncEngine({
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'anon_key_test',
      preferencesStorage: prefs,
      libraryStore: lib,
    });
    const backend = (engine as unknown as { supabaseBackend: { client: { auth: any } } })
      .supabaseBackend;
    vi.spyOn(backend.client.auth, 'getSession').mockResolvedValue({
      data: { session: null },
      error: null,
    });
    vi.spyOn(backend.client.auth, 'onAuthStateChange').mockReturnValue({
      data: { subscription: { unsubscribe: () => {} } },
    });

    // Online with missing Supabase session -> must NOT restore zombie connected state
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
    const onlineState = await engine.restoreSession({ deferSync: true });
    expect(onlineState.connected).toBe(false);
    expect(onlineState.userId).toBeNull();
    expect(engine.consumeSessionExpiredFlag()).toBe(true);
    expect(engine.consumeSessionExpiredFlag()).toBe(false);

    // Offline with cached auth -> MUST still allow offline library access
    await prefs.setItem(
      'pmusic.sync.lastAuthState.v1',
      JSON.stringify({
        userId: 'user-google-123',
        email: 'pabloburgostena@gmail.com',
        displayName: 'Pablo',
        avatarUrl: null,
        connected: true,
        updatedAt: Date.now(),
      })
    );
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    const offlineState = await engine.restoreSession({ deferSync: true });
    expect(offlineState.connected).toBe(true);
    expect(offlineState.userId).toBe('user-google-123');
  });

  it('calls dynamic sidecar getApiBaseUrl + /api/import/spotify instead of relative path in PlaylistImporter', async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      requestedUrls.push(url);
      return new Response(
        JSON.stringify({
          id: '4dDl81CCWk8rHZrv2jrZ31',
          kind: 'playlist',
          name: 'Test Spotify',
          sourceUrl: 'https://open.spotify.com/playlist/4dDl81CCWk8rHZrv2jrZ31',
          truncated: false,
          tracks: [{ title: 'Test Song', artists: ['Test Artist'], durationSec: 180 }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const mockTrack = {
      id: 'yt_test_1',
      title: 'Test Song',
      artists: [{ id: 'ar_1', name: 'Test Artist' }],
      durationSec: 180,
      thumbnailUrl: '',
      isExplicit: false,
      source: 'ytmusic' as const,
    };

    const importer = new PlaylistImporter({
      musicProvider: {
        search: async (q) => ({
          query: q,
          songs: [mockTrack],
          videos: [],
          artists: [],
          albums: [],
          playlists: [],
        }),
        getPlaylist: async () => ({
          playlist: {
            id: 'pl',
            title: 'pl',
            thumbnailUrl: '',
            trackCount: 0,
            source: 'ytmusic',
          },
          tracks: [],
        }),
        getAlbum: async () => ({
          album: {
            id: 'al',
            title: 'al',
            artists: [],
            thumbnailUrl: '',
            source: 'ytmusic',
          },
          tracks: [],
        }),
      },
      fetchFn: fetchMock,
      getApiBaseUrl: async () => 'http://127.0.0.1:45821',
      getAuthHeaders: async () => ({ 'X-PMusic-Token': 'test-token' }),
    });

    const result = await importer.importFromUrl(
      'https://open.spotify.com/playlist/4dDl81CCWk8rHZrv2jrZ31'
    );
    expect(result.items.length).toBe(1);
    expect(requestedUrls.some((u) => u.startsWith('http://127.0.0.1:45821/api/import/spotify'))).toBe(
      true
    );
    expect(requestedUrls.some((u) => u.startsWith('/api/import/spotify'))).toBe(false);
  });

  it('stores selectable collections via setTrackSelectionBatch and resolves their tracks cleanly', async () => {
    const tracks = [
      {
        id: 'alb_tr_1',
        title: 'Tema 1',
        artists: [{ id: 'ar1', name: 'Artista' }],
        durationSec: 180,
        thumbnailUrl: '',
        isExplicit: false,
        source: 'ytmusic' as const,
      },
      {
        id: 'alb_tr_2',
        title: 'Tema 2',
        artists: [{ id: 'ar1', name: 'Artista' }],
        durationSec: 200,
        thumbnailUrl: '',
        isExplicit: false,
        source: 'ytmusic' as const,
      },
    ];
    usePMusicStore.getState().setTrackSelectionBatch([], null, [
      {
        key: 'album:test_alb_1',
        kind: 'album',
        id: 'test_alb_1',
        title: 'Mi Álbum',
        tracks,
      },
    ]);
    expect(usePMusicStore.getState().selectedCollections).toHaveLength(1);
    const resolved = await usePMusicStore.getState().resolveSelectedTracks();
    expect(resolved.map((t) => t.id)).toEqual(['alb_tr_1', 'alb_tr_2']);
    usePMusicStore.getState().clearTrackSelection();
    expect(usePMusicStore.getState().selectedCollections).toHaveLength(0);
  });

  it('falls back to Vercel /api/supabase-proxy when direct Supabase fetch fails even on non-desktop runtimes', async () => {
    const calls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      calls.push(url);
      if (url.startsWith('https://zlaxnxkfwngmwqnqnqtu.supabase.co/')) {
        throw new TypeError('Failed to fetch');
      }
      if (url.startsWith('https://pmusic-olive.vercel.app/api/supabase-proxy?target=')) {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const resilientFetch = createResilientSupabaseFetch();
    const res = await resilientFetch(
      'https://zlaxnxkfwngmwqnqnqtu.supabase.co/rest/v1/profiles?select=user_id&limit=1',
      {
        headers: { apikey: 'test-key' },
      }
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(calls.some((u) => u.startsWith('https://pmusic-olive.vercel.app/api/supabase-proxy?target='))).toBe(
      true
    );
  });
});
