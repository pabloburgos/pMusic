// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Track, UserProfile } from '@pmusic/core';
import { HomeScreen } from '../components/Screens.tsx';
import { SocialScreen } from '../components/SocialScreen.tsx';
import { FriendChatPanel } from '../components/FriendChatPanel.tsx';
import { FriendProfileView } from '../components/FriendProfileView.tsx';
import { NowPlayingQueuePanel } from '../components/NowPlayingQueuePanel.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { buildCurated100Blend, mergeJamParticipants } from '../services/social-service.ts';
import { APP_VERSION } from '../utils/app-updater.ts';

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${artist.toLowerCase().replace(/\s+/g, '-')}`, name: artist }],
    durationSec: 185,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${id}/250x250-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.33: Global artist banner corner/badge fix, borderless Social & Chat, dominant-color Profile with Playlists->Recap->ArtistBanners->Top10, 50/50 Blend & Jam live participants', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('bumps version to 0.36.33 / versionCode 136 and defines .pm-artist-banner-card in index.css', () => {
    expect(APP_VERSION).toBe('0.36.39');
    const rootPkg = JSON.parse(
      readFileSync(resolve(__dirname, '../../../../package.json'), 'utf-8')
    );
    expect(rootPkg.version).toBe('0.36.39');

    const buildApkSrc = readFileSync(
      resolve(__dirname, '../../../mobile/scripts/build-apk.mjs'),
      'utf-8'
    );
    expect(buildApkSrc).toContain('android:versionCode=$1142"');
    expect(buildApkSrc).toContain('android:versionName="0.36.39"');

    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('.pm-artist-banner-card');
    expect(cssSrc).toContain('-webkit-mask-image');
  });

  it('removes "Artista" pill and light corners from HomeScreen & SearchScreen artist banners', () => {
    usePMusicStore.setState({
      favoriteArtists: [
        {
          artistId: 'ar-lucho',
          artistName: 'Lucho RK',
          thumbnailUrl: 'https://e-cdns-images.dzcdn.net/images/artist/abc/500x500-000000-80-0-0.jpg',
          likedAt: '2026-12-08T00:00:00Z',
        },
      ],
      artistHeroMetaById: {
        'ar-lucho': {
          subscribersText: '5,44 M oyentes',
        },
      },
    });

    render(<HomeScreen />);
    const bannerCards = screen.getAllByTestId('home-artist-banner-card');
    expect(bannerCards.length).toBeGreaterThan(0);
    const luchoCard = bannerCards.find((el) => el.textContent?.includes('Lucho RK'))!;
    expect(luchoCard).toBeDefined();
    expect(luchoCard.className).toContain('pm-artist-banner-card');
    expect(luchoCard.className).not.toContain('bg-[#141414]');
    expect(luchoCard.className).not.toContain('border');
    expect(within(luchoCard).queryByText('Artista')).toBeNull();
  });

  it('renders FriendProfileView without paint canvas, with dominant-color hero, Playlists -> Recap -> Top Artists (banners) -> Top 10 Songs order, and zero borders', () => {
    const ownUserId = 'u-pablete';
    const ownProfile: UserProfile = {
      userId: ownUserId,
      username: 'pablete88',
      displayName: 'Pablete88',
      avatarUrl: null,
    };

    usePMusicStore.setState({
      authState: {
        connected: true,
        email: 'pablete@pmusic.app',
        displayName: 'Pablete88',
        userId: ownUserId,
        avatarUrl: null,
      } as any,
      userProfile: ownProfile,
      playlists: [
        {
          id: 'pl-pub-1',
          name: 'Verano 2026',
          tracks: [makeTrack('t-v1', 'ONDE MI', 'La Pantera')],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        } as any,
      ],
      personalTopStats: {
        '7d': null,
        '30d': {
          window: '30d',
          totalPlays: 27,
          totalMinutes: 70,
          uniqueArtists: 12,
          uniqueTracks: 20,
          activeDays: 2,
          longestStreakDays: 1,
          peakTimeOfDay: 'Noche',
          peakDayOfWeek: 'Martes',
          avgMinutesPerActiveDay: 35,
          dailyActivity: [{ label: 'M', minutes: 45, plays: 18 }],
          topGenres: [{ genre: 'Pop / Urbano', percent: 74, plays: 20 }],
          topTracks: [
            { key: 't-top-1', title: 'ALGO VA A PASAR', subtitle: 'Quevedo', plays: 5, minutes: 14 },
          ],
          topArtists: [
            { key: 'a-top-1', title: 'La Pantera', plays: 23, minutes: 56 },
            { key: 'a-top-2', title: 'Lucho RK', plays: 8, minutes: 25 },
          ],
        } as any,
        year: null,
      },
      loadPersonalTopStats: vi.fn().mockResolvedValue(undefined) as any,
      openFriendProfile: vi.fn().mockResolvedValue(undefined) as any,
    });

    const { container } = render(<FriendProfileView userId={ownUserId} />);
    const hero = screen.getByTestId('friend-hero-banner');
    expect(hero.getAttribute('style') ?? '').toContain('var(--pm-page-stage-bg)');
    expect(container.querySelector('canvas')).toBeNull();

    const playlistsSec = screen.getByTestId('friend-public-playlists');
    const recapSec = screen.getByTestId('profile-recap-stats');
    const topArtistsSec = screen.getByTestId('profile-top-artists');
    const topTracksSec = screen.getByTestId('profile-top-tracks');

    // Verify vertical order: Playlists BEFORE Recap BEFORE Top Artists BEFORE Top 10 Songs
    expect(
      playlistsSec.compareDocumentPosition(recapSec) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      recapSec.compareDocumentPosition(topArtistsSec) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      topArtistsSec.compareDocumentPosition(topTracksSec) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    const artistBannerCards = within(topArtistsSec).getAllByTestId('profile-artist-banner-card');
    expect(artistBannerCards.length).toBe(2);
    expect(artistBannerCards[0]!.className).toContain('pm-artist-banner-card');
    expect(within(topArtistsSec).queryByText('Artista')).toBeNull();

    // Verify no Tailwind borders inside redesigned profile sections
    expect(playlistsSec.innerHTML).not.toMatch(/\bborder\b/);
    expect(recapSec.innerHTML).not.toMatch(/\bborder\b/);
    expect(topArtistsSec.innerHTML).not.toMatch(/\bborder\b/);
    expect(topTracksSec.innerHTML).not.toMatch(/\bborder\b/);
  });

  it('renders SocialScreen (Amigos + Mi Top) and FriendChatPanel without borders', () => {
    const myId = 'u-pablete';
    const danny: UserProfile = {
      userId: 'u-danny',
      username: 'danny',
      displayName: 'danny',
      avatarUrl: null,
    };

    usePMusicStore.setState({
      authState: { connected: true, userId: myId, displayName: 'Pablete88' } as any,
      userProfile: { userId: myId, username: 'pablete88', displayName: 'Pablete88' },
      socialSubTab: 'amigos',
      friends: [
        {
          id: 'fr-1',
          requesterId: myId,
          addresseeId: danny.userId,
          status: 'accepted',
          otherProfile: danny,
          isIncoming: false,
        },
      ],
      friendActivities: {
        [danny.userId]: {
          userId: danny.userId,
          displayName: 'danny',
          username: 'danny',
          trackId: 'tr-live-1',
          trackTitle: 'Sirena',
          trackArtist: 'Dei V',
          thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/abc/250x250-000000-80-0-0.jpg',
          isPlaying: true,
          updatedAt: new Date().toISOString(),
        },
      },
      directMessagesByFriend: {
        [danny.userId]: [
          {
            id: 'dm-1',
            senderId: danny.userId,
            recipientId: myId,
            messageType: 'text',
            body: 'Temazo!',
            payload: null,
            readAt: null,
            createdAt: new Date().toISOString(),
          },
        ],
      },
      activeChatFriendId: danny.userId,
      hydrateSocialAndSubscribe: vi.fn().mockResolvedValue(undefined) as any,
      loadPersonalTopStats: vi.fn().mockResolvedValue(undefined) as any,
    });

    const { rerender } = render(<SocialScreen />);
    const liveCard = screen.getByTestId('friend-live-activity-card');
    expect(liveCard.className).not.toMatch(/\bborder\b/);
    const friendRow = screen.getByTestId('social-friend-row');
    expect(friendRow.className).not.toMatch(/\bborder\b/);

    usePMusicStore.setState({
      socialSubTab: 'top',
      personalTopStats: {
        '7d': {
          window: '7d',
          totalPlays: 12,
          totalMinutes: 40,
          uniqueArtists: 4,
          uniqueTracks: 10,
          activeDays: 2,
          longestStreakDays: 1,
          avgMinutesPerActiveDay: 20,
          dailyActivity: [{ label: 'L', minutes: 40, plays: 12 }],
          topGenres: [{ genre: 'Urbano', percent: 80, plays: 10 }],
          topTracks: [{ key: 't1', title: 'Sirena', subtitle: 'Dei V', plays: 6, minutes: 20 }],
          topArtists: [{ key: 'a1', title: 'Dei V', plays: 6, minutes: 20 }],
        } as any,
        '30d': null,
        year: null,
      },
    });
    rerender(<SocialScreen />);
    const topPanel = screen.getByTestId('social-top-panel');
    expect(topPanel.innerHTML).not.toMatch(/\bborder(-[a-z0-9/[\].]+)?\b/);

    cleanup();
    const { getByTestId } = render(<FriendChatPanel />);
    const chatPanel = getByTestId('friend-chat-panel');
    expect(chatPanel.innerHTML).not.toMatch(/\bborder(-[a-z0-9/[\].]+)?\b/);
  });

  it('balances 50/50 Blend between heavy user library and smaller friend taste using bridge/expanded pools', () => {
    const myTracks = Array.from({ length: 80 }, (_, i) =>
      makeTrack(`my-${i}`, `My Song ${i}`, `MyArtist${i % 10}`)
    );
    const friendTracks = Array.from({ length: 8 }, (_, i) =>
      makeTrack(`fr-${i}`, `Friend Song ${i}`, `FriendArtist${i % 4}`)
    );
    const friendExpansionPool = Array.from({ length: 45 }, (_, i) =>
      makeTrack(`fexp-${i}`, `Friend Exp ${i}`, `FriendArtist${i % 6}`)
    );
    const myExpansionPool = Array.from({ length: 45 }, (_, i) =>
      makeTrack(`mexp-${i}`, `My Exp ${i}`, `MyArtist${i % 6}`)
    );
    const bridgePool = Array.from({ length: 20 }, (_, i) =>
      makeTrack(`br-${i}`, `Bridge Track ${i}`, `BridgeArtist${i % 5}`)
    );

    const { tracks, score } = buildCurated100Blend({
      myTracks,
      myArtists: ['MyArtist0', 'MyArtist1'],
      friendTracks,
      friendArtists: ['FriendArtist0', 'FriendArtist1', 'FriendArtist2'],
      myExpansionPool,
      friendExpansionPool,
      bridgePool,
      friendLabel: 'danny',
      myProfile: { userId: 'u1', username: 'pablete88', displayName: 'Pablete88' },
      friendProfile: { userId: 'u2', username: 'danny', displayName: 'danny' },
      targetCount: 100,
    });

    expect(score).toBeGreaterThanOrEqual(58);
    expect(tracks.length).toBe(100);
    const dannyCount = tracks.filter((t) => t.addedBy?.userId === 'u2').length;
    const pableteCount = tracks.filter((t) => t.addedBy?.userId === 'u1').length;
    expect(dannyCount).toBeGreaterThanOrEqual(30);
    expect(pableteCount).toBeGreaterThanOrEqual(30);
  });

  it('merges Jam Realtime Presence participants and displays them in Queue and Social Jam panels even before guests add songs', () => {
    const participants = mergeJamParticipants({
      hostUserId: 'u-host',
      hostName: 'Pablete88',
      presenceState: {
        c2: [
          {
            clientId: 'c2',
            userId: 'u-danny',
            displayName: 'danny',
            role: 'guest',
            joinedAt: 2000,
          },
        ],
        c3: [
          {
            clientId: 'c3',
            displayName: 'Invitado Web',
            role: 'guest',
            joinedAt: 3000,
          },
        ],
      },
    });

    expect(participants.map((p) => p.displayName)).toEqual([
      'Pablete88',
      'danny',
      'Invitado Web',
    ]);

    const t1 = makeTrack('j-1', 'ONDE MI', 'La Pantera');
    usePMusicStore.setState({
      nowPlayingOpen: true,
      currentTrack: t1,
      queue: [t1],
      queueIndex: 0,
      activeJamSession: {
        code: 'ABCD12',
        hostUserId: 'u-host',
        hostName: 'Pablete88',
        currentTrack: t1,
        queue: [t1],
        isPlaying: true,
        allowGuestDirectAdd: true,
        maxRequestsPerGuest: 0,
        active: true,
        updatedAt: new Date().toISOString(),
      },
      activeJamRole: 'host',
      activeJamParticipants: participants,
    });

    render(<NowPlayingQueuePanel />);
    const strip = screen.getByTestId('jam-participants-strip');
    expect(within(strip).getByText('En la Jam (3)')).toBeTruthy();
    expect(within(strip).getByText('Pablete88')).toBeTruthy();
    expect(within(strip).getByText('danny')).toBeTruthy();
    expect(within(strip).getByText('Invitado Web')).toBeTruthy();
  });
});
