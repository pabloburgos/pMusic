import React, { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  BarChart3,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Disc3,
  Flame,
  ListMusic,
  Loader2,
  MessageCircle,
  Music2,
  Play,
  Plus,
  Radio,
  Settings,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import type { Track } from '@pmusic/core';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import type { TopStatsWindow } from '../lib/wrapped-stats.ts';
import { getCachedArtistArtwork } from '../utils/artist-artwork.ts';
import { extractCharacteristicImageColor } from '../utils/cover-color.ts';
import { optimizeArtworkUrl } from '../utils/image-opt.ts';
import { resolvePlaylistCoverInfo } from '../utils/playlist-artwork.ts';
import type { PublicPlaylistSummary } from '../services/social-service.ts';
import { ArtistLinks } from './ArtistLinks.tsx';
import { PlaylistCoverArt } from './PlaylistCoverArt.tsx';
import { TrackArtwork } from './TrackArtwork.tsx';
import { UserAvatar } from './UserAvatar.tsx';

const FALLBACK_PROFILE_RGBS: ReadonlyArray<readonly [number, number, number]> = [
  [79, 70, 229], // indigo
  [14, 165, 233], // sky
  [16, 185, 129], // emerald
  [168, 85, 247], // purple
  [244, 63, 94], // rose
  [217, 119, 6], // amber
];

const FALLBACK_ARTIST_GRADIENTS: ReadonlyArray<readonly [string, string]> = [
  ['#312e81', '#0f172a'],
  ['#831843', '#1e1b4b'],
  ['#064e3b', '#0f172a'],
  ['#7c2d12', '#1c1917'],
  ['#1e3a8a', '#09090b'],
  ['#581c87', '#18181b'],
];

function getDeterministicRgb(seed: string): readonly [number, number, number] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return FALLBACK_PROFILE_RGBS[Math.abs(hash) % FALLBACK_PROFILE_RGBS.length]!;
}

function getArtistGradient(name: string): readonly [string, string] {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return FALLBACK_ARTIST_GRADIENTS[Math.abs(hash) % FALLBACK_ARTIST_GRADIENTS.length]!;
}

function formatTimeBadge(mins: number): string {
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} m` : `${mins} min`;
}

const ProfileArtistBannerImg: React.FC<{
  artistName: string;
  candidates: Array<string | null | undefined>;
}> = React.memo(({ artistName, candidates }) => {
  const urls = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const raw of candidates) {
      const clean = typeof raw === 'string' ? raw.trim() : '';
      if (!clean) continue;
      if (!seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
    return out;
  }, [candidates]);

  const signature = urls.join('|');
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    setIdx(0);
  }, [signature]);

  const activeUrl = urls[idx] ?? null;
  if (!activeUrl) {
    const [c1, c2] = getArtistGradient(artistName);
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-[1px] h-[calc(100%+2px)] w-[calc(100%+2px)]"
        style={{ background: `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)` }}
      />
    );
  }

  return (
    <img
      src={activeUrl}
      alt=""
      aria-hidden="true"
      referrerPolicy="no-referrer"
      decoding="async"
      loading="lazy"
      onError={() => setIdx((i) => i + 1)}
      className="pointer-events-none absolute -inset-[1px] h-[calc(100%+2px)] w-[calc(100%+2px)] object-cover object-[50%_20%]"
    />
  );
});
ProfileArtistBannerImg.displayName = 'ProfileArtistBannerImg';

export const FriendProfileView: React.FC<{ userId: string }> = React.memo(({ userId }) => {
  const {
    authState,
    userProfile,
    playlists,
    likedTracks,
    playHistory,
    personalTopStats,
    favoriteArtists,
    artistHeroMetaById,
    themeId,
    currentTrack,
    friends,
    friendProfilesCache,
    friendActivities,
    sharedPlaylists,
    blendGeneratingForUserId,
    openFriendProfile,
    openChatWithFriend,
    createBlendWithFriend,
    sendJamInviteToFriendChat,
    sendFriendRequestToUser,
    openArtistDetail,
    prefetchArtistDetail,
    openSharedPlaylistDetail,
    openFriendPlaylistDetail,
    joinSharedPlaylistLink,
    playTrack,
    playCollection,
    playFriendActivityTrack,
    createPlaylist,
    openLocalPlaylistDetail,
    openTrackMenu,
    openRecapModal,
    loadPersonalTopStats,
    showToast,
  } = usePMusicStore(
    useShallow((s) => ({
      authState: s.authState,
      userProfile: s.userProfile,
      playlists: s.playlists,
      likedTracks: s.likedTracks,
      playHistory: s.playHistory,
      personalTopStats: s.personalTopStats,
      favoriteArtists: s.favoriteArtists,
      artistHeroMetaById: s.artistHeroMetaById,
      themeId: s.themeId,
      currentTrack: s.currentTrack,
      friends: s.friends,
      friendProfilesCache: s.friendProfilesCache,
      friendActivities: s.friendActivities,
      sharedPlaylists: s.sharedPlaylists,
      blendGeneratingForUserId: s.blendGeneratingForUserId,
      openFriendProfile: s.openFriendProfile,
      openChatWithFriend: s.openChatWithFriend,
      createBlendWithFriend: s.createBlendWithFriend,
      sendJamInviteToFriendChat: s.sendJamInviteToFriendChat,
      sendFriendRequestToUser: s.sendFriendRequestToUser,
      openArtistDetail: s.openArtistDetail,
      prefetchArtistDetail: s.prefetchArtistDetail,
      openSharedPlaylistDetail: s.openSharedPlaylistDetail,
      openFriendPlaylistDetail: s.openFriendPlaylistDetail,
      joinSharedPlaylistLink: s.joinSharedPlaylistLink,
      playTrack: s.playTrack,
      playCollection: s.playCollection,
      playFriendActivityTrack: s.playFriendActivityTrack,
      createPlaylist: s.createPlaylist,
      openLocalPlaylistDetail: s.openLocalPlaylistDetail,
      openTrackMenu: s.openTrackMenu,
      openRecapModal: s.openRecapModal,
      loadPersonalTopStats: s.loadPersonalTopStats,
      showToast: s.showToast,
    }))
  );

  const [savedPlaylistIds, setSavedPlaylistIds] = useState<Record<string, boolean>>({});
  const [sendingReq, setSendingReq] = useState(false);
  const [showAllPopular, setShowAllPopular] = useState(false);
  const [profileWindow, setProfileWindow] = useState<TopStatsWindow>('30d');
  const [dominantHeroRgb, setDominantHeroRgb] = useState<readonly [number, number, number] | null>(
    null
  );

  const isLightTheme = themeId === 'nordic-light';
  const isOwnProfile = Boolean(authState.userId && authState.userId === userId);
  const profile = friendProfilesCache[userId] ?? null;
  const friendRecord = friends.find((f) => f.otherProfile.userId === userId) ?? null;
  const isAcceptedFriend = friendRecord?.status === 'accepted';
  const liveActivity = friendActivities[userId] ?? null;

  useEffect(() => {
    setShowAllPopular(false);
    if (!friendProfilesCache[userId]) {
      void openFriendProfile(userId);
    }
  }, [userId, friendProfilesCache, openFriendProfile]);

  useEffect(() => {
    if (isOwnProfile) {
      void loadPersonalTopStats(profileWindow);
    }
  }, [isOwnProfile, profileWindow, loadPersonalTopStats]);

  const displayName = isOwnProfile
    ? userProfile?.displayName ||
      profile?.displayName ||
      authState.displayName ||
      authState.email?.split('@')[0] ||
      'Tu perfil pMusic'
    : profile?.displayName ?? friendRecord?.otherProfile.displayName ?? 'Usuario pMusic';
  const username = isOwnProfile
    ? userProfile?.username || profile?.username || authState.email?.split('@')[0] || 'usuario'
    : profile?.username ?? friendRecord?.otherProfile.username ?? 'usuario';
  const avatarUrl = isOwnProfile
    ? userProfile?.avatarUrl ?? profile?.avatarUrl ?? authState.avatarUrl ?? null
    : profile?.avatarUrl ?? friendRecord?.otherProfile.avatarUrl ?? null;

  // Extract dominant color purely from the profile avatar image (no painterly texture)
  useEffect(() => {
    let cancelled = false;
    if (!avatarUrl) {
      setDominantHeroRgb(null);
      return;
    }
    void extractCharacteristicImageColor([avatarUrl]).then((rgb) => {
      if (!cancelled && rgb) {
        setDominantHeroRgb(rgb);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [avatarUrl]);

  const isPrivateProfile = !isOwnProfile && profile?.publicProfileEnabled === false;
  const ownPeriodStats = isOwnProfile ? personalTopStats[profileWindow] : null;

  const ownLocalTopTracks = (() => {
    if (!isOwnProfile) return [];
    const pool = new Map<string, Track>();
    for (const l of likedTracks) {
      if (l.track?.id) pool.set(l.track.id, l.track);
    }
    for (const h of playHistory) {
      if (h.track?.id) pool.set(h.track.id, h.track);
    }
    for (const pl of playlists) {
      for (const tr of pl.tracks) {
        if (tr?.id) pool.set(tr.id, tr);
      }
    }
    const items = (ownPeriodStats?.topTracks ?? []).slice(0, 10).map((item) => {
      const matched = pool.get(item.key);
      const track: Track = matched ?? {
        id: item.key,
        title: item.title,
        artists: [{ name: item.subtitle || 'Artista' }],
        durationSec: 180,
        thumbnailUrl: item.thumbnailUrl ?? '',
        thumbnailHighUrl: item.thumbnailUrl,
        source: 'youtube',
      };
      return { track, plays: item.plays, minutes: item.minutes };
    });
    if (items.length > 0) return items;
    if (playHistory.length > 0) {
      const counts = new Map<string, { track: Track; plays: number; sec: number }>();
      for (const h of playHistory) {
        if (!h.track?.id) continue;
        const prev = counts.get(h.track.id);
        const durSec = h.track.durationSec || 180;
        if (prev) {
          prev.plays += 1;
          prev.sec += durSec;
        } else {
          counts.set(h.track.id, { track: h.track, plays: 1, sec: durSec });
        }
      }
      const histTop = Array.from(counts.values())
        .sort((a, b) => b.plays - a.plays || b.sec - a.sec)
        .slice(0, 10)
        .map((x) => ({
          track: x.track,
          plays: x.plays,
          minutes: Math.max(1, Math.round(x.sec / 60)),
        }));
      if (histTop.length > 0) return histTop;
    }
    if (likedTracks.length > 0) {
      return likedTracks.slice(0, 10).map((l) => ({
        track: l.track,
        plays: 1,
        minutes: Math.max(1, Math.round((l.track.durationSec || 180) / 60)),
      }));
    }
    if (currentTrack?.id) {
      return [
        {
          track: currentTrack,
          plays: 1,
          minutes: Math.max(1, Math.round((currentTrack.durationSec || 180) / 60)),
        },
      ];
    }
    return [];
  })();

  const ownLocalTopArtists: Array<{
    artistId?: string;
    artistName: string;
    thumbnailUrl?: string;
    plays: number;
    minutes: number;
  }> = (() => {
    if (!isOwnProfile) return [];
    const artistIdByName = new Map<string, string>();
    for (const l of likedTracks) {
      for (const artist of l.track?.artists ?? []) {
        if (artist.id && artist.name) {
          artistIdByName.set(artist.name.trim().toLowerCase(), artist.id);
        }
      }
    }
    for (const fa of favoriteArtists) {
      if (fa.artistId && fa.artistName) {
        artistIdByName.set(fa.artistName.trim().toLowerCase(), fa.artistId);
      }
    }
    return (ownPeriodStats?.topArtists ?? []).slice(0, 10).map((a) => ({
      artistId: artistIdByName.get(a.title.trim().toLowerCase()),
      artistName: a.title,
      thumbnailUrl: a.thumbnailUrl,
      plays: a.plays,
      minutes: a.minutes,
    }));
  })();

  const topTracks = isPrivateProfile
    ? []
    : isOwnProfile && ownLocalTopTracks.length > 0
      ? ownLocalTopTracks
      : profile?.topTracks && profile.topTracks.length > 0
        ? profile.topTracks
        : ownLocalTopTracks;
  const topArtists = isPrivateProfile
    ? []
    : isOwnProfile && ownLocalTopArtists.length > 0
      ? ownLocalTopArtists
      : profile?.topArtists && profile.topArtists.length > 0
        ? profile.topArtists
        : ownLocalTopArtists;

  const ownLocalPlaylists: PublicPlaylistSummary[] = isOwnProfile
    ? playlists
        .filter((pl) => pl.tracks.length > 0 && !pl.id.startsWith('descubre_daily_'))
        .map((pl) => ({
          id: pl.id,
          name: pl.name,
          description: pl.description,
          coverUrl: pl.coverUrl,
          trackCount: pl.tracks.length,
          tracks: pl.tracks,
        }))
    : [];

  const mutualSharedPlaylists: PublicPlaylistSummary[] = sharedPlaylists
    .filter((sp) => sp.ownerId === userId || sp.memberIds.includes(userId))
    .map((sp) => ({
      id: sp.id,
      name: sp.name,
      description: sp.description,
      coverUrl: sp.coverUrl,
      trackCount: sp.tracks.length,
      tracks: sp.tracks,
      shareCode: sp.shareCode,
      kind: sp.kind,
    }));

  const publicPlaylists: PublicPlaylistSummary[] = (() => {
    if (isPrivateProfile) return mutualSharedPlaylists;
    const raw = [...(profile?.publicPlaylists ?? []), ...ownLocalPlaylists, ...mutualSharedPlaylists];
    const seen = new Set<string>();
    return raw.filter((pl) => {
      const k = (pl.shareCode || pl.id || pl.name).toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  })();

  const topQueueTracks: Track[] = topTracks.map((x) => x.track).filter(Boolean);
  const visibleTopTracks = showAllPopular ? topTracks.slice(0, 10) : topTracks.slice(0, 5);
  const [heroR, heroG, heroB] = dominantHeroRgb ?? getDeterministicRgb(username || displayName);

  // Recap-style aggregated stats for both own profile and friends
  const profileRecapStats = useMemo(() => {
    if (isOwnProfile && ownPeriodStats && ownPeriodStats.totalPlays > 0) {
      return {
        totalMinutes: ownPeriodStats.totalMinutes,
        totalPlays: ownPeriodStats.totalPlays,
        uniqueArtists: ownPeriodStats.uniqueArtists,
        uniqueTracks: ownPeriodStats.uniqueTracks,
        activeDays: ownPeriodStats.activeDays ?? 0,
        longestStreakDays: ownPeriodStats.longestStreakDays ?? 0,
        peakTimeOfDay: ownPeriodStats.peakTimeOfDay,
        peakDayOfWeek: ownPeriodStats.peakDayOfWeek,
        avgMinutesPerActiveDay: ownPeriodStats.avgMinutesPerActiveDay ?? 0,
        dailyActivity: ownPeriodStats.dailyActivity ?? [],
        topGenres: ownPeriodStats.topGenres ?? [],
      };
    }
    const trackPlaysSum = topTracks.reduce((acc, item) => acc + (item.plays || 0), 0);
    const artistPlaysSum = topArtists.reduce((acc, item) => acc + (item.plays || 0), 0);
    const totalPlays = Math.max(trackPlaysSum, artistPlaysSum);
    const totalMinutes = Math.max(
      topTracks.reduce(
        (acc, item) =>
          acc + (item.minutes ?? Math.round(((item.track.durationSec || 180) * item.plays) / 60)),
        0
      ),
      topArtists.reduce((acc, item) => acc + (item.minutes ?? item.plays * 3), 0)
    );
    const uniqueArtistsSet = new Set<string>();
    for (const a of topArtists) {
      if (a.artistName) uniqueArtistsSet.add(a.artistName.trim().toLowerCase());
    }
    for (const t of topTracks) {
      for (const ar of t.track.artists ?? []) {
        if (ar.name) uniqueArtistsSet.add(ar.name.trim().toLowerCase());
      }
    }
    return {
      totalMinutes,
      totalPlays,
      uniqueArtists: uniqueArtistsSet.size || topArtists.length,
      uniqueTracks: topTracks.length,
      activeDays: Math.max(publicPlaylists.length, topTracks.length > 0 ? 1 : 0),
      longestStreakDays: 0,
      peakTimeOfDay: undefined,
      peakDayOfWeek: undefined,
      avgMinutesPerActiveDay: 0,
      dailyActivity: [],
      topGenres: [],
    };
  }, [isOwnProfile, ownPeriodStats, topTracks, topArtists, publicPlaylists.length]);

  const peakBarMinutes = Math.max(
    1,
    ...(profileRecapStats.dailyActivity ?? []).map((d) => (d.minutes > 0 ? d.minutes : d.plays))
  );

  const resolveProfileArtistVisuals = (ar: {
    artistId?: string;
    artistName: string;
    thumbnailUrl?: string;
  }) => {
    const norm = ar.artistName.trim().toLowerCase();
    const heroMeta =
      (ar.artistId ? artistHeroMetaById[ar.artistId] : undefined) ?? artistHeroMetaById[norm];
    const favMatch = favoriteArtists.find(
      (fa) =>
        (ar.artistId && fa.artistId === ar.artistId) || fa.artistName.trim().toLowerCase() === norm
    );
    const cachedUrl = getCachedArtistArtwork(ar.artistName);
    const candidates = [
      heroMeta?.bannerUrl ? optimizeArtworkUrl(heroMeta.bannerUrl, 'banner') : undefined,
      heroMeta?.bannerUrl,
      heroMeta?.avatarUrl ? optimizeArtworkUrl(heroMeta.avatarUrl, 'card') : undefined,
      heroMeta?.avatarUrl,
      favMatch?.thumbnailUrl ? optimizeArtworkUrl(favMatch.thumbnailUrl, 'card') : undefined,
      favMatch?.thumbnailUrl,
      cachedUrl ? optimizeArtworkUrl(cachedUrl, 'card') : undefined,
      cachedUrl,
      ar.thumbnailUrl ? optimizeArtworkUrl(ar.thumbnailUrl, 'card') : undefined,
      ar.thumbnailUrl,
    ];
    return {
      resolvedId: ar.artistId || favMatch?.artistId || ar.artistName,
      candidates,
      primaryThumb:
        heroMeta?.bannerUrl ||
        heroMeta?.avatarUrl ||
        favMatch?.thumbnailUrl ||
        cachedUrl ||
        ar.thumbnailUrl,
    };
  };

  const handleOpenPlaylist = async (pl: PublicPlaylistSummary) => {
    const existingShared = sharedPlaylists.find(
      (s) =>
        s.id === pl.id ||
        (pl.shareCode && s.shareCode?.toUpperCase() === pl.shareCode.toUpperCase())
    );
    if (existingShared) {
      openSharedPlaylistDetail(existingShared.id);
      return;
    }
    if (pl.shareCode) {
      const joined = await joinSharedPlaylistLink(pl.shareCode);
      if (joined) {
        openSharedPlaylistDetail(joined.id);
        return;
      }
    }
    openFriendPlaylistDetail(pl, username, displayName);
  };

  const handleSaveCopy = async (pl: PublicPlaylistSummary) => {
    if (pl.tracks.length === 0) return;
    const created = await createPlaylist(
      pl.name,
      pl.description || `Copia de la playlist de @${username}`,
      pl.tracks
    );
    setSavedPlaylistIds((prev) => ({ ...prev, [pl.id]: true }));
    showToast(`«${created.name}» guardada en tu biblioteca`);
    openLocalPlaylistDetail(created.id);
  };

  const isGeneratingBlend = blendGeneratingForUserId === userId;
  const leadArtist = topArtists[0] ?? null;
  const leadTrack = topTracks[0] ?? null;
  const leadArtistResolved = leadArtist ? resolveProfileArtistVisuals(leadArtist) : null;

  return (
    <div data-testid="friend-profile-view" className="pm-page-enter pb-10">
      {/* Pure Dominant-Color Hero Banner (zero paint canvas, zero borders) */}
      <section
        data-surface="content"
        data-testid="friend-hero-banner"
        style={{
          background: `radial-gradient(ellipse 90% 80% at 18% 12%, rgba(${heroR}, ${heroG}, ${heroB}, ${isLightTheme ? 0.34 : 0.62}) 0%, rgba(${heroR}, ${heroG}, ${heroB}, ${isLightTheme ? 0.14 : 0.24}) 55%, transparent 100%), linear-gradient(180deg, rgba(${heroR}, ${heroG}, ${heroB}, ${isLightTheme ? 0.22 : 0.42}) 0%, var(--pm-bg-canvas) 100%)`,
        }}
        className="relative -mx-4 flex min-h-[260px] flex-col justify-end overflow-hidden px-5 pt-[calc(4.75rem+var(--pm-safe-top,env(safe-area-inset-top)))] pb-6 sm:-mx-7 sm:min-h-[300px] sm:p-8 sm:pb-7"
      >
        <div className="relative z-10 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-1 flex-row items-center gap-4 sm:items-end sm:gap-5">
            <div className="relative shrink-0">
              <UserAvatar src={avatarUrl} name={displayName} size="lg" showRing />
              {liveActivity && (
                <span
                  aria-label="En directo"
                  className="absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full bg-emerald-400 shadow-[0_0_0_2px_#070709]"
                />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] ${
                    isLightTheme ? 'bg-black/10 text-[#1C1915]/80' : 'bg-white/[0.12] text-white/85'
                  }`}
                >
                  {isOwnProfile ? 'Tu perfil pMusic' : 'Perfil pMusic'}
                </span>
                {liveActivity && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    Escuchando ahora
                  </span>
                )}
              </div>
              <h1
                className={`truncate text-3xl font-black tracking-tight sm:text-5xl ${
                  isLightTheme ? 'text-[#1C1915]' : 'text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.45)]'
                }`}
              >
                {displayName}
              </h1>
              <p
                className={`truncate text-xs font-medium sm:text-sm ${
                  isLightTheme ? 'text-[#1C1915]/75' : 'text-white/80'
                }`}
              >
                @{username}
                {profile?.bio ? ` · ${profile.bio}` : ''}
                {!isPrivateProfile && publicPlaylists.length > 0
                  ? ` · ${publicPlaylists.length} ${publicPlaylists.length === 1 ? 'playlist pública' : 'playlists públicas'}`
                  : ''}
              </p>
            </div>
          </div>

          {isOwnProfile ? (
            <div className="flex flex-wrap items-center gap-2 md:shrink-0">
              <button
                type="button"
                data-testid="own-profile-edit-btn"
                onClick={() =>
                  usePMusicStore.setState({ settingsInitialCategory: 'cuenta', settingsOpen: true })
                }
                className="pm-btn-primary pm-pressable inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Editar perfil</span>
              </button>
              <button
                type="button"
                data-testid="own-profile-recap-btn"
                onClick={() => void openRecapModal()}
                className="pm-pressable inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-500/85 to-violet-500/85 px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Abrir Recap {new Date().getFullYear()}</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 md:shrink-0">
              {isAcceptedFriend ? (
                <>
                  <button
                    type="button"
                    data-testid="friend-profile-chat-btn"
                    onClick={() => void openChatWithFriend(userId)}
                    className="pm-btn-primary pm-pressable inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Chatear</span>
                  </button>
                  {friendRecord && (
                    <button
                      type="button"
                      disabled={isGeneratingBlend}
                      data-testid="friend-profile-blend-btn"
                      onClick={async () => {
                        const created = await createBlendWithFriend(friendRecord);
                        if (created) openSharedPlaylistDetail(created.id);
                      }}
                      className="pm-pressable inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-500 to-fuchsia-500 px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-55"
                    >
                      {isGeneratingBlend ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Disc3 className="h-3.5 w-3.5" />
                      )}
                      <span>{isGeneratingBlend ? 'Creando Blend…' : 'Blend 100'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="friend-profile-jam-btn"
                    onClick={async () => {
                      await sendJamInviteToFriendChat(userId);
                      await openChatWithFriend(userId);
                    }}
                    className="pm-pressable inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/30"
                  >
                    <Radio className="h-3.5 w-3.5" />
                    <span>Invitar a Jam</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(friendRecord) || sendingReq}
                  onClick={async () => {
                    setSendingReq(true);
                    try {
                      await sendFriendRequestToUser(userId);
                      showToast(`Solicitud enviada a @${username}`);
                    } finally {
                      setSendingReq(false);
                    }
                  }}
                  className="pm-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>{friendRecord ? 'Solicitud pendiente' : 'Añadir amigo'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="mt-6 space-y-8">
        {/* Live Now Playing Banner (aesthetic cover glow, zero borders) */}
        {liveActivity && (
          <section className="relative isolate flex items-center justify-between gap-3 overflow-hidden rounded-[20px] bg-[#101619] p-3.5 shadow-md sm:p-4">
            {liveActivity.thumbnailUrl && (
              <>
                <img
                  src={liveActivity.thumbnailUrl}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-2 h-[calc(100%+16px)] w-[calc(100%+16px)] scale-125 object-cover opacity-35 blur-2xl saturate-150"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#090D10]/85 via-[#090D10]/68 to-[#090D10]/88"
                />
              </>
            )}
            <div className="relative z-10 flex min-w-0 items-center gap-3">
              <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[12px] bg-white/[0.08] shadow">
                <TrackArtwork
                  trackId={liveActivity.trackId}
                  src={liveActivity.thumbnailUrl}
                  title={liveActivity.trackTitle}
                  artistName={liveActivity.trackArtist}
                  alt={liveActivity.trackTitle}
                  variant="list"
                  imgClassName="h-full w-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute bottom-1 right-1 flex h-4 items-end gap-[2px] rounded-md bg-black/70 px-1 py-0.5"
                >
                  <span className="pm-eq-bar h-2.5 w-[2px] rounded-full bg-emerald-400" />
                  <span
                    className="pm-eq-bar h-3 w-[2px] rounded-full bg-emerald-300"
                    style={{ animationDelay: '0.2s' }}
                  />
                  <span
                    className="pm-eq-bar h-2 w-[2px] rounded-full bg-emerald-400"
                    style={{ animationDelay: '0.4s' }}
                  />
                </div>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  <span>Sonando ahora en pMusic</span>
                </div>
                <div className="truncate text-sm font-extrabold text-white">
                  {liveActivity.trackTitle}
                </div>
                <div className="truncate text-xs text-white/75">{liveActivity.trackArtist}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void playFriendActivityTrack(liveActivity)}
              className="pm-pressable relative z-10 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-emerald-400 px-4 text-xs font-extrabold text-[#05140C] shadow hover:bg-emerald-300"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Escuchar</span>
            </button>
          </section>
        )}

        {!profile && !isOwnProfile && (
          <div className="pm-surface-card flex items-center justify-center gap-2 rounded-2xl py-10 text-xs pm-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Cargando actividad y gustos de @{username}…</span>
          </div>
        )}

        {/* 1. PLAYLISTS PÚBLICAS PRIMERO (cero bordes) */}
        <section data-testid="friend-public-playlists" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ListMusic className="h-4 w-4 text-indigo-400" />
              <h2 className="text-[20px] font-bold tracking-tight pm-text-primary">
                Playlists públicas ({publicPlaylists.length})
              </h2>
            </div>
          </div>

          {publicPlaylists.length === 0 ? (
            <div className="pm-surface-card rounded-2xl p-6 text-center text-xs pm-text-secondary">
              @{username} no tiene playlists públicas visibles todavía.
            </div>
          ) : (
            <div
              data-testid="friend-playlists-responsive-list"
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5"
            >
              {publicPlaylists.map((pl) => {
                const coverInfo = resolvePlaylistCoverInfo({
                  id: pl.id,
                  name: pl.name,
                  coverUrl: pl.coverUrl,
                  tracks: pl.tracks,
                });
                const isSaved = Boolean(savedPlaylistIds[pl.id]);
                const subtitle = [
                  `${pl.trackCount || pl.tracks.length} pistas`,
                  pl.kind === 'blend' ? 'Blend' : pl.kind === 'collab' ? 'Colaborativa' : '',
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <article
                    key={`fp-pl-${pl.id}`}
                    data-testid={`friend-playlist-card-${pl.id}`}
                    onClick={() => void handleOpenPlaylist(pl)}
                    className="pm-media-card pm-card-lift group flex min-w-0 cursor-pointer items-center justify-between gap-3 rounded-[16px] bg-white/[0.045] p-2.5 transition-colors hover:bg-white/[0.08] sm:block sm:bg-transparent sm:p-0 sm:hover:bg-transparent"
                  >
                    <div className="relative shrink-0 overflow-hidden rounded-[10px] sm:w-full sm:rounded-[14px]">
                      <button
                        type="button"
                        data-testid={`friend-playlist-open-${pl.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleOpenPlaylist(pl);
                        }}
                        className="block h-14 w-14 overflow-hidden rounded-[10px] bg-[#141418] text-left focus:outline-none sm:h-auto sm:w-full sm:rounded-[14px]"
                      >
                        <PlaylistCoverArt
                          coverInfo={coverInfo}
                          title={pl.name}
                          className="aspect-square h-full w-full rounded-[10px] sm:rounded-[14px]"
                        />
                      </button>
                      {pl.tracks.length > 0 && (
                        <button
                          type="button"
                          aria-label={`Reproducir ${pl.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            void playCollection(pl.tracks, { isPlaylist: true });
                          }}
                          className="pm-cover-play pm-btn-primary hidden h-10 w-10 items-center justify-center rounded-full shadow-xl transition-transform hover:scale-105 sm:absolute sm:right-2 sm:bottom-2 sm:flex"
                        >
                          <Play className="h-4 w-4 translate-x-[1px] fill-current" />
                        </button>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:mt-2.5 sm:items-start sm:gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleOpenPlaylist(pl);
                        }}
                        className="min-w-0 flex-1 text-left focus:outline-none"
                      >
                        <div className="truncate text-sm font-bold leading-snug pm-text-primary hover:underline sm:text-[13.5px]">
                          {pl.name}
                        </div>
                        <div className="truncate text-[11.5px] pm-text-secondary">{subtitle}</div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
                        {pl.tracks.length > 0 && (
                          <button
                            type="button"
                            aria-label={`Reproducir ${pl.name} en móvil`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void playCollection(pl.tracks, { isPlaylist: true });
                            }}
                            className="pm-btn-primary pm-pressable flex h-8 w-8 items-center justify-center rounded-full"
                          >
                            <Play className="h-3.5 w-3.5 translate-x-[0.5px] fill-current" />
                          </button>
                        )}
                        <ChevronRight className="h-4 w-4 text-white/40" />
                      </div>

                      {pl.tracks.length > 0 && (
                        <button
                          type="button"
                          disabled={isSaved}
                          aria-label={isSaved ? 'Guardada en tu biblioteca' : `Guardar ${pl.name}`}
                          title={isSaved ? 'Guardada' : 'Guardar copia'}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleSaveCopy(pl);
                          }}
                          className="mt-0.5 hidden h-6 w-6 shrink-0 items-center justify-center rounded-full text-white/55 transition-colors hover:bg-white/[0.1] hover:text-white disabled:opacity-75 sm:flex"
                        >
                          {isSaved ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. RESUMEN & ESTADÍSTICAS ESTILO RECAP (cero bordes) */}
        {!isPrivateProfile &&
          (profileRecapStats.totalPlays > 0 || topArtists.length > 0 || topTracks.length > 0) && (
            <section data-testid="profile-recap-stats" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[20px] font-bold tracking-tight pm-text-primary">
                    {isOwnProfile ? 'Tu Top & Estadísticas' : `Resumen musical de ${displayName}`}
                  </h2>
                  <p className="text-xs pm-text-tertiary">
                    Estadísticas, ritmo y highlights al estilo Recap
                  </p>
                </div>

                {isOwnProfile && (
                  <div
                    className={`inline-flex rounded-full p-1 ${
                      isLightTheme ? 'bg-black/[0.06]' : 'bg-white/[0.06]'
                    }`}
                  >
                    {[
                      { id: '7d' as const, label: '7 días' },
                      { id: '30d' as const, label: '30 días' },
                      { id: 'year' as const, label: 'Este año' },
                    ].map((win) => (
                      <button
                        key={win.id}
                        type="button"
                        onClick={() => setProfileWindow(win.id)}
                        className={`pm-compact-btn h-7 rounded-full px-3 text-[11px] font-bold transition ${
                          profileWindow === win.id
                            ? 'pm-btn-primary shadow-sm'
                            : 'pm-text-secondary hover:text-[var(--pm-text-primary)]'
                        }`}
                      >
                        {win.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {(leadArtist || leadTrack) && (
                <div
                  className="pm-hud-dark relative overflow-hidden rounded-[22px] p-4 shadow-[0_14px_34px_rgba(0,0,0,0.22)] sm:p-5"
                  style={{
                    background: `radial-gradient(circle at 18% 20%, rgba(${heroR}, ${heroG}, ${heroB}, 0.42) 0%, #0B0B10 68%)`,
                  }}
                >
                  <div className="relative z-10 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-indigo-300">
                        <BarChart3 className="h-3.5 w-3.5" />
                        <span>
                          {isOwnProfile
                            ? profileWindow === '7d'
                              ? '7 DÍAS EN PMUSIC'
                              : profileWindow === '30d'
                                ? '30 DÍAS EN PMUSIC'
                                : `RESUMEN ${new Date().getFullYear()}`
                            : 'DESTACADOS DE PERFIL'}
                        </span>
                      </span>
                      <span className="tabular-nums text-[11px] font-semibold text-white/75">
                        {formatTimeBadge(profileRecapStats.totalMinutes)} ·{' '}
                        {profileRecapStats.totalPlays} escuchas
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {leadArtist && leadArtistResolved && (
                        <button
                          type="button"
                          onMouseEnter={() =>
                            prefetchArtistDetail(leadArtistResolved.resolvedId, {
                              name: leadArtist.artistName,
                              thumbnailUrl: leadArtistResolved.primaryThumb,
                            })
                          }
                          onClick={() =>
                            void openArtistDetail(leadArtistResolved.resolvedId, {
                              name: leadArtist.artistName,
                              thumbnailUrl: leadArtistResolved.primaryThumb,
                            })
                          }
                          className="pm-pressable group flex items-center gap-3 rounded-[16px] bg-white/[0.08] p-3 text-left backdrop-blur-md transition hover:bg-white/[0.14]"
                        >
                          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full">
                            <TrackArtwork
                              src={leadArtistResolved.primaryThumb}
                              artistName={leadArtist.artistName}
                              alt={leadArtist.artistName}
                              variant="list"
                              imgClassName="h-full w-full object-cover object-top"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-violet-300">
                              Artista #1
                            </div>
                            <div className="truncate text-[16px] font-black leading-tight text-white">
                              {leadArtist.artistName}
                            </div>
                            <div className="tabular-nums truncate text-[11.5px] text-white/75">
                              {leadArtist.minutes ? `${leadArtist.minutes} min · ` : ''}
                              {leadArtist.plays} rep
                            </div>
                          </div>
                        </button>
                      )}

                      {leadTrack && (
                        <button
                          type="button"
                          onClick={() => void playTrack(leadTrack.track, topQueueTracks)}
                          className="pm-pressable group flex items-center gap-3 rounded-[16px] bg-white/[0.08] p-3 text-left backdrop-blur-md transition hover:bg-white/[0.14]"
                        >
                          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[11px]">
                            <TrackArtwork
                              trackId={leadTrack.track.id}
                              src={leadTrack.track.thumbnailUrl}
                              title={leadTrack.track.title}
                              artistName={leadTrack.track.artists[0]?.name}
                              alt={leadTrack.track.title}
                              variant="list"
                              imgClassName="h-full w-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-sky-300">
                              Canción #1
                            </div>
                            <div className="truncate text-[16px] font-black leading-tight text-white">
                              {leadTrack.track.title}
                            </div>
                            <div className="truncate text-[11.5px] text-white/75">
                              {leadTrack.track.artists.map((a) => a.name).join(', ')} ·{' '}
                              {leadTrack.plays} rep
                            </div>
                          </div>
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-black shadow">
                            <Play className="h-3.5 w-3.5 translate-x-[0.5px] fill-current" />
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* 4 KPI Cards (borderless tonal surfaces) */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div
                  className={`rounded-[18px] p-3.5 ${
                    isLightTheme ? 'bg-sky-500/12' : 'bg-sky-500/[0.10]'
                  }`}
                >
                  <div
                    className={`flex items-center gap-1.5 text-[11px] font-bold ${
                      isLightTheme ? 'text-sky-800' : 'text-sky-300'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" /> Tiempo
                  </div>
                  <div className="tabular-nums mt-1 text-xl font-black pm-text-primary sm:text-2xl">
                    {formatTimeBadge(profileRecapStats.totalMinutes)}
                  </div>
                </div>
                <div
                  className={`rounded-[18px] p-3.5 ${
                    isLightTheme ? 'bg-amber-500/14' : 'bg-amber-500/[0.10]'
                  }`}
                >
                  <div
                    className={`flex items-center gap-1.5 text-[11px] font-bold ${
                      isLightTheme ? 'text-amber-800' : 'text-amber-300'
                    }`}
                  >
                    <Flame className="h-3.5 w-3.5" /> Escuchas
                  </div>
                  <div className="tabular-nums mt-1 text-xl font-black pm-text-primary sm:text-2xl">
                    {profileRecapStats.totalPlays}
                  </div>
                </div>
                <div
                  className={`rounded-[18px] p-3.5 ${
                    isLightTheme ? 'bg-violet-500/12' : 'bg-violet-500/[0.10]'
                  }`}
                >
                  <div
                    className={`flex items-center gap-1.5 text-[11px] font-bold ${
                      isLightTheme ? 'text-violet-800' : 'text-violet-300'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" /> Artistas
                  </div>
                  <div className="tabular-nums mt-1 text-xl font-black pm-text-primary sm:text-2xl">
                    {profileRecapStats.uniqueArtists}
                  </div>
                </div>
                <div
                  className={`rounded-[18px] p-3.5 ${
                    isLightTheme ? 'bg-emerald-500/12' : 'bg-emerald-500/[0.10]'
                  }`}
                >
                  <div
                    className={`flex items-center gap-1.5 text-[11px] font-bold ${
                      isLightTheme ? 'text-emerald-800' : 'text-emerald-300'
                    }`}
                  >
                    <Calendar className="h-3.5 w-3.5" />{' '}
                    {isOwnProfile ? 'Días activos' : 'Temas Top'}
                  </div>
                  <div className="tabular-nums mt-1 text-xl font-black pm-text-primary sm:text-2xl">
                    {isOwnProfile ? profileRecapStats.activeDays : profileRecapStats.uniqueTracks}
                  </div>
                </div>
              </div>

              {(profileRecapStats.dailyActivity.length > 0 ||
                profileRecapStats.topGenres.length > 0 ||
                profileRecapStats.longestStreakDays > 0 ||
                profileRecapStats.peakTimeOfDay) && (
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                  {profileRecapStats.dailyActivity.length > 0 && (
                    <div className="pm-surface-card rounded-[18px] p-4 lg:col-span-5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider pm-text-tertiary">
                          Ritmo semanal
                        </span>
                        {profileRecapStats.avgMinutesPerActiveDay > 0 && (
                          <span className="tabular-nums text-[11px] font-semibold text-sky-400">
                            ~{profileRecapStats.avgMinutesPerActiveDay} min/día
                          </span>
                        )}
                      </div>
                      <div className="mt-4 flex h-20 items-end justify-between gap-2 px-1">
                        {profileRecapStats.dailyActivity.map((day) => {
                          const val = day.minutes > 0 ? day.minutes : day.plays;
                          const pct =
                            val > 0 ? Math.max(14, Math.round((val / peakBarMinutes) * 100)) : 6;
                          return (
                            <div
                              key={day.label}
                              className="flex flex-1 flex-col items-center gap-1.5"
                              title={`${day.label}: ${day.minutes} min · ${day.plays} rep`}
                            >
                              <div className="flex h-14 w-full items-end justify-center">
                                <div
                                  className={`w-full max-w-[18px] rounded-full transition-all ${
                                    val > 0
                                      ? 'bg-gradient-to-t from-indigo-500 to-sky-400'
                                      : isLightTheme
                                        ? 'bg-black/10'
                                        : 'bg-white/10'
                                  }`}
                                  style={{ height: `${pct}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-bold pm-text-tertiary">
                                {day.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div
                    className={`pm-surface-card flex flex-col justify-between gap-3 rounded-[18px] p-4 ${
                      profileRecapStats.dailyActivity.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
                    }`}
                  >
                    <div className="flex flex-wrap gap-2">
                      {profileRecapStats.longestStreakDays > 0 && (
                        <div className="rounded-[12px] bg-white/[0.05] px-3 py-2">
                          <div className="text-[10px] font-bold uppercase tracking-wider pm-text-tertiary">
                            Racha máx.
                          </div>
                          <div className="tabular-nums text-sm font-black text-amber-300">
                            {profileRecapStats.longestStreakDays}{' '}
                            {profileRecapStats.longestStreakDays === 1 ? 'día' : 'días'}
                          </div>
                        </div>
                      )}
                      {profileRecapStats.peakTimeOfDay && (
                        <div className="rounded-[12px] bg-white/[0.05] px-3 py-2">
                          <div className="text-[10px] font-bold uppercase tracking-wider pm-text-tertiary">
                            Tu momento
                          </div>
                          <div className="text-sm font-black text-violet-300">
                            {profileRecapStats.peakTimeOfDay}
                          </div>
                        </div>
                      )}
                      {profileRecapStats.peakDayOfWeek && (
                        <div className="rounded-[12px] bg-white/[0.05] px-3 py-2">
                          <div className="text-[10px] font-bold uppercase tracking-wider pm-text-tertiary">
                            Día más fuerte
                          </div>
                          <div className="text-sm font-black text-emerald-300">
                            {profileRecapStats.peakDayOfWeek}
                          </div>
                        </div>
                      )}
                      <div className="rounded-[12px] bg-white/[0.05] px-3 py-2">
                        <div className="text-[10px] font-bold uppercase tracking-wider pm-text-tertiary">
                          Temas distintos
                        </div>
                        <div className="tabular-nums text-sm font-black text-sky-300">
                          {profileRecapStats.uniqueTracks}
                        </div>
                      </div>
                    </div>

                    {profileRecapStats.topGenres.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider pm-text-tertiary">
                          <Disc3 className="h-3 w-3" /> Géneros:
                        </span>
                        {profileRecapStats.topGenres.slice(0, 4).map((g) => (
                          <span
                            key={g.genre}
                            className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-semibold pm-text-primary"
                          >
                            <span>{g.genre}</span>
                            <span className="tabular-nums text-[10px] pm-text-tertiary">
                              {g.percent}%
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

        {/* 3. TOP ARTISTAS CON ESTILO BANNER (sin etiqueta "Artista", sin bordes, sin esquinas claras) */}
        {topArtists.length > 0 && (
          <section data-testid="profile-top-artists" className="space-y-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-violet-400" />
              <h2 className="text-[20px] font-bold tracking-tight pm-text-primary">
                Top artistas
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {topArtists.slice(0, 10).map((ar, idx) => {
                const resolved = resolveProfileArtistVisuals(ar);
                return (
                  <div
                    key={`fp-art-${ar.artistName}-${idx}`}
                    data-testid="profile-artist-banner-card"
                    role="button"
                    tabIndex={0}
                    onMouseEnter={() =>
                      prefetchArtistDetail(resolved.resolvedId, {
                        name: ar.artistName,
                        thumbnailUrl: resolved.primaryThumb,
                      })
                    }
                    onClick={() =>
                      void openArtistDetail(resolved.resolvedId, {
                        name: ar.artistName,
                        thumbnailUrl: resolved.primaryThumb,
                      })
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void openArtistDetail(resolved.resolvedId, {
                          name: ar.artistName,
                          thumbnailUrl: resolved.primaryThumb,
                        });
                      }
                    }}
                    className="pm-artist-banner-card pm-card-lift pm-pressable group relative flex h-[136px] cursor-pointer flex-col justify-between overflow-hidden rounded-[18px] p-4 shadow-lg sm:h-[148px]"
                  >
                    <ProfileArtistBannerImg
                      artistName={ar.artistName}
                      candidates={resolved.candidates}
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-[1px] bg-gradient-to-t from-black/92 via-black/40 to-black/15"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-[1px] bg-gradient-to-r from-black/70 via-black/20 to-transparent"
                    />
                    <div className="relative z-10 flex items-center justify-between">
                      <span className="tabular-nums text-[11px] font-black tracking-wide text-white/75">
                        #{idx + 1}
                      </span>
                    </div>
                    <div className="relative z-10 mt-auto">
                      <div className="line-clamp-2 break-words text-[18px] font-black leading-[1.06] tracking-tight text-white drop-shadow-[0_3px_14px_rgba(0,0,0,0.85)]">
                        {ar.artistName}
                      </div>
                      <div className="tabular-nums mt-1 text-[11px] font-semibold text-white/80">
                        {ar.minutes ? `${ar.minutes} min · ` : ''}
                        {ar.plays} rep
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 4. TOP 10 CANCIONES BIEN ESTRUCTURADO (cero bordes) */}
        <section data-testid="profile-top-tracks" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Music2 className="h-4 w-4 text-sky-400" />
                <h2 className="text-[20px] font-bold tracking-tight pm-text-primary">
                  Top 10 canciones
                </h2>
              </div>
              <p className="text-xs pm-text-tertiary">
                Lo más escuchado recientemente por {displayName}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {topTracks.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllPopular((v) => !v)}
                  className="pm-pressable inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-3 py-1.5 text-xs font-semibold pm-text-secondary hover:bg-white/[0.12] hover:pm-text-primary"
                >
                  <span>{showAllPopular ? 'Ver menos' : 'Ver Top 10'}</span>
                  {showAllPopular ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
              {topQueueTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => void playCollection(topQueueTracks, { isPlaylist: true })}
                  className="pm-btn-primary pm-pressable inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold"
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span>Reproducir</span>
                </button>
              )}
            </div>
          </div>

          {topTracks.length === 0 ? (
            <div className="pm-surface-card rounded-2xl p-6 text-center text-xs pm-text-secondary">
              {isPrivateProfile
                ? `${displayName} mantiene su Top 10 en privado.`
                : `Aún no hay Top 10 público de @${username}. Se actualiza automáticamente en cuanto abra pMusic.`}
            </div>
          ) : (
            <div className="pm-surface-card rounded-[20px] p-3 sm:p-4">
              <div className="grid grid-cols-1 gap-1 md:grid-cols-2 md:gap-x-3">
                {visibleTopTracks.map((item, idx) => (
                  <div
                    key={`fp-top-${item.track.id}-${idx}`}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openTrackMenu(item.track, e.clientX, e.clientY);
                    }}
                    className="pm-hover group flex items-center justify-between gap-3 rounded-[12px] px-2.5 py-2 transition-colors"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="tabular-nums w-5 shrink-0 text-center text-xs font-black pm-text-tertiary">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => void playTrack(item.track, topQueueTracks)}
                        className="relative h-10 w-10 shrink-0 overflow-hidden rounded-[8px] bg-white/[0.06]"
                      >
                        <TrackArtwork
                          trackId={item.track.id}
                          src={item.track.thumbnailUrl}
                          title={item.track.title}
                          artistName={item.track.artists[0]?.name}
                          alt={item.track.title}
                          variant="list"
                          imgClassName="h-full w-full object-cover object-center"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => void playTrack(item.track, topQueueTracks)}
                          className="block max-w-full truncate text-left text-[13px] font-bold pm-text-primary hover:underline"
                        >
                          {item.track.title}
                        </button>
                        <div className="truncate text-[11.5px] pm-text-secondary">
                          <ArtistLinks
                            artists={item.track.artists}
                            linkClassName="hover:underline hover:text-white"
                          />
                        </div>
                      </div>
                    </div>
                    <span className="tabular-nums shrink-0 whitespace-nowrap rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[10.5px] font-semibold pm-text-tertiary">
                      {item.plays} rep{item.minutes ? ` · ${item.minutes}m` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
});
FriendProfileView.displayName = 'FriendProfileView';
