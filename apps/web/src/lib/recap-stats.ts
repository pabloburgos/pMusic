import type {
  DevicePlatform,
  PlayHistoryRecord,
  Track,
  WrappedListenEvent,
} from '@pmusic/core';
import {
  inferTrackGenre,
  MONTHS_ES,
  splitArtistCredits,
  WEEKDAY_NAMES_PLURAL,
  type WrappedGenreItem,
  type WrappedRankedItem,
  type WrappedSummary,
} from './wrapped-stats.ts';

export type RecapPeriod =
  | { mode: 'year'; year: number }
  | { mode: 'month'; year: number; month: number };

export type RecapSlideId =
  | 'intro'
  | 'minutes'
  | 'genres'
  | 'quiz'
  | 'top-track'
  | 'top-tracks'
  | 'top-artist'
  | 'top-artists'
  | 'top-albums'
  | 'final-card';

export type RecapPersonalityId =
  | 'guardian-loop'
  | 'radar-sin-fronteras'
  | 'frecuencia-nocturna'
  | 'oido-de-vinilo'
  | 'pulso-inacabable'
  | 'alquimista-de-momentos';

export interface RecapRankedItem {
  key: string;
  title: string;
  subtitle?: string;
  thumbnailUrl?: string;
  plays: number;
  minutes: number;
  firstListenAt: string;
  peakHour: number;
  topTrackTitle?: string;
}

export interface RecapFirstTrackInfo {
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  thumbnailUrl?: string;
  playedAt: string;
  playedSec: number;
}

export interface RecapQuizData {
  correctKey: string;
  options: RecapRankedItem[];
}

export interface RecapTimelineEntry {
  key: string;
  label: string;
  minutes: number;
  plays: number;
  topTrackTitle: string;
  topArtistName: string;
  thumbnailUrl?: string;
}

export interface RecapHabits {
  peakHour: number;
  peakSlot: 'Mañana' | 'Tarde' | 'Noche' | 'Madrugada';
  peakDayName: string;
  longestStreakDays: number;
  weekdayMinutesMonFirst: Array<{ label: string; minutes: number; plays: number }>;
  hourlyMinutes: number[];
}

export interface RecapPersonalityIndices {
  loyalty: number;
  discovery: number;
  nightOwl: number;
  completist: number;
  streakPower: number;
}

export interface RecapPersonality {
  id: RecapPersonalityId;
  title: string;
  subtitle: string;
  reasonText: string;
  indices: RecapPersonalityIndices;
}

export interface RecapSummary {
  period: RecapPeriod;
  periodLabel: string;
  startedFromLabel: string | null;
  hasAnyData: boolean;
  firstListenAt: string | null;
  lastListenAt: string | null;
  firstTrack: RecapFirstTrackInfo | null;
  totalMinutes: number;
  totalHours: number;
  totalPlays: number;
  uniqueTracks: number;
  uniqueArtists: number;
  uniqueAlbums: number;
  uniqueGenres: number;
  activeDays: number;
  longestStreakDays: number;
  minutesComparison: string;
  topTracks: RecapRankedItem[];
  topArtists: RecapRankedItem[];
  topGenres: WrappedGenreItem[];
  topAlbums: RecapRankedItem[];
  hasEnoughAlbums: boolean;
  quizGuessTopTrack: RecapQuizData | null;
  timeline: RecapTimelineEntry[];
  hasTimeline: boolean;
  habits: RecapHabits;
  personality: RecapPersonality | null;
  eligibleSlides: RecapSlideId[];
}

const WEEKDAY_SHORT_MON_FIRST = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;

function pickBestArtwork(a?: string, b?: string): string | undefined {
  const cleanA = (a ?? '').trim();
  const cleanB = (b ?? '').trim();
  return cleanA || cleanB || undefined;
}

function getPeakHourFromBuckets(buckets: readonly number[], fallback = 21): number {
  let bestHour = fallback;
  let bestSec = -1;
  for (let h = 0; h < 24; h++) {
    const val = buckets[h] ?? 0;
    if (val > bestSec) {
      bestSec = val;
      bestHour = h;
    }
  }
  return bestHour;
}

function computeStreakDaysFromEvents(events: readonly WrappedListenEvent[]): number {
  const dayKeys = new Set<string>();
  for (const ev of events) {
    const d = new Date(ev.playedAt);
    if (Number.isNaN(d.getTime())) continue;
    dayKeys.add(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`
    );
  }
  const sorted = Array.from(dayKeys).sort();
  if (sorted.length === 0) return 0;
  let longest = 1;
  let current = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(`${sorted[i - 1]}T00:00:00Z`).getTime();
    const curr = new Date(`${sorted[i]}T00:00:00Z`).getTime();
    const diffDays = Math.round((curr - prev) / 86_400_000);
    if (diffDays === 1) {
      current += 1;
      if (current > longest) longest = current;
    } else if (diffDays > 1) {
      current = 1;
    }
  }
  return longest;
}

function formatMinutesComparison(totalMinutes: number): string {
  if (totalMinutes <= 0) return 'Tu historia musical acaba de empezar';
  if (totalMinutes < 45) {
    const songsApprox = Math.max(1, Math.round(totalMinutes / 3.2));
    return `Equivale a unas ${songsApprox} canciones completas sin pausas`;
  }
  const vinylLps = Math.max(1, Math.round(totalMinutes / 42));
  if (totalMinutes < 360) {
    return `Como escuchar ${vinylLps} ${vinylLps === 1 ? 'vinilo completo' : 'vinilos completos'} de cara a cara`;
  }
  const movies = Math.max(2, Math.round(totalMinutes / 110));
  if (totalMinutes < 2400) {
    return `Más que ${movies} películas seguidas con tu banda sonora propia`;
  }
  const madridTokyoFlights = Math.max(1, Math.round((totalMinutes / 840) * 10) / 10);
  return `Como ${madridTokyoFlights.toLocaleString('es-ES')} viajes Madrid–Tokio con los auriculares puestos`;
}

function deterministicScore(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Combines WrappedListenEvent logs and older PlayHistoryRecord entries,
 * deduplicating by event id and trackId+minute bucket, while enriching missing
 * album and high-res artwork metadata from local library/catalog tracks.
 */
export function fuseRecapListenEvents(
  wrappedEvents: readonly WrappedListenEvent[],
  playHistory: readonly PlayHistoryRecord[],
  catalogTracks?: Iterable<Track>,
  defaultDevice: DevicePlatform = 'web'
): WrappedListenEvent[] {
  const trackMetaById = new Map<string, { album?: string; thumbnailUrl?: string; genre?: string }>();

  const registerTrackMeta = (t?: Partial<Track> & { genre?: string }) => {
    if (!t?.id) return;
    const prev = trackMetaById.get(t.id) ?? {};
    const albumName = (t.album?.name ?? '').trim();
    const cover = pickBestArtwork(t.thumbnailHighUrl, t.thumbnailUrl);
    const genre = (t.genre ?? '').trim();
    trackMetaById.set(t.id, {
      album: prev.album || (albumName || undefined),
      thumbnailUrl: pickBestArtwork(prev.thumbnailUrl, cover),
      genre: prev.genre || (genre || undefined),
    });
  };

  if (catalogTracks) {
    for (const tr of catalogTracks) {
      registerTrackMeta(tr);
    }
  }
  for (const h of playHistory) {
    if (h?.track) registerTrackMeta(h.track as Track & { genre?: string });
  }

  const seenIds = new Set<string>();
  const seenBuckets = new Set<string>();
  const merged: WrappedListenEvent[] = [];

  const enrichEvent = (ev: WrappedListenEvent): WrappedListenEvent => {
    const meta = trackMetaById.get(ev.trackId);
    const cleanAlbum = (ev.album ?? '').trim() || meta?.album;
    const cleanCover = pickBestArtwork(ev.thumbnailUrl, meta?.thumbnailUrl);
    return {
      ...ev,
      album: cleanAlbum,
      thumbnailUrl: cleanCover,
    };
  };

  for (const raw of wrappedEvents) {
    if (!raw?.trackId || !raw.playedAt) continue;
    const d = new Date(raw.playedAt);
    if (Number.isNaN(d.getTime())) continue;
    const minuteBucket = `${raw.trackId}::${raw.playedAt.slice(0, 16)}`;
    if ((raw.id && seenIds.has(raw.id)) || seenBuckets.has(minuteBucket)) continue;
    if (raw.id) seenIds.add(raw.id);
    seenBuckets.add(minuteBucket);
    merged.push(enrichEvent(raw));
  }

  for (const rec of playHistory) {
    if (!rec?.trackId || !rec.track || !rec.playedAt) continue;
    if (rec.signalType === 'skip_early' || (rec.playedSec ?? 0) < 20) continue;
    const d = new Date(rec.playedAt);
    if (Number.isNaN(d.getTime())) continue;
    const minuteBucket = `${rec.trackId}::${rec.playedAt.slice(0, 16)}`;
    if ((rec.id && seenIds.has(rec.id)) || seenBuckets.has(minuteBucket)) continue;
    if (rec.id) seenIds.add(rec.id);
    seenBuckets.add(minuteBucket);

    const artistName =
      rec.track.artists?.map((a) => a.name).filter(Boolean).join(', ') || 'Artista';
    const durSec = Math.max(1, Math.round(rec.track.durationSec || 180));
    const playedSec = Math.max(1, Math.round(rec.playedSec));

    merged.push(
      enrichEvent({
        id: rec.id || `hist_${rec.trackId}_${d.getTime()}`,
        trackId: rec.trackId,
        title: rec.track.title || 'Desconocido',
        artist: artistName,
        artistId: rec.track.artists?.[0]?.id,
        album: rec.track.album?.name,
        thumbnailUrl: pickBestArtwork(rec.track.thumbnailHighUrl, rec.track.thumbnailUrl),
        genre: inferTrackGenre(rec.track as Track & { genre?: string }),
        durationSec: durSec,
        playedSec,
        completionRatio: Math.min(1.5, Math.max(0, rec.completionRatio || playedSec / durSec)),
        hourOfDay: d.getHours(),
        dayOfWeek: d.getDay(),
        deviceType: defaultDevice,
        sourceContext: 'library',
        isRepeatLoop: rec.signalType === 'repeat_loop',
        playedAt: rec.playedAt,
      })
    );
  }

  return merged.sort((a, b) => (a.playedAt < b.playedAt ? 1 : -1));
}

function filterEventsByPeriod(
  allEvents: readonly WrappedListenEvent[],
  period: RecapPeriod
): WrappedListenEvent[] {
  return allEvents.filter((ev) => {
    const d = new Date(ev.playedAt);
    if (Number.isNaN(d.getTime())) return false;
    if (d.getFullYear() !== period.year) return false;
    if (period.mode === 'month' && d.getMonth() !== period.month) return false;
    return true;
  });
}

function computePersonality(input: {
  events: readonly WrappedListenEvent[];
  topArtists: readonly RecapRankedItem[];
  uniqueArtists: number;
  uniqueGenres: number;
  longestStreakDays: number;
  activeDays: number;
  hourlyMinutes: readonly number[];
  totalMinutes: number;
  totalPlays: number;
}): RecapPersonality | null {
  const {
    events,
    topArtists,
    uniqueArtists,
    uniqueGenres,
    longestStreakDays,
    activeDays,
    hourlyMinutes,
    totalMinutes,
    totalPlays,
  } = input;
  if (totalPlays < 5) return null;

  // 1. Loyalty: concentration in top 3 artists + repeat loops
  const top3Plays = topArtists.slice(0, 3).reduce((acc, a) => acc + a.plays, 0);
  const loopCount = events.filter((ev) => ev.isRepeatLoop).length;
  const top3Ratio = Math.min(1, top3Plays / Math.max(1, totalPlays));
  const loopRatio = Math.min(1, loopCount / Math.max(1, totalPlays));
  const loyalty = Math.min(1, top3Ratio * 0.75 + Math.min(1, loopRatio * 3) * 0.25);

  // 2. Discovery: ratio of distinct artists + genre breadth
  const artistSpread = Math.min(1, uniqueArtists / Math.max(4, totalPlays * 0.72));
  const genreSpread = Math.min(1, uniqueGenres / 6);
  const discovery = Math.min(1, artistSpread * 0.65 + genreSpread * 0.35);

  // 3. Night owl: share of listening minutes between 23:00 and 04:59
  const nightMins =
    (hourlyMinutes[23] ?? 0) +
    (hourlyMinutes[0] ?? 0) +
    (hourlyMinutes[1] ?? 0) +
    (hourlyMinutes[2] ?? 0) +
    (hourlyMinutes[3] ?? 0) +
    (hourlyMinutes[4] ?? 0);
  const nightShare = Math.min(1, nightMins / Math.max(1, totalMinutes));
  const nightOwl = Math.min(1, nightShare * 1.45);

  // 4. Completist: full listens (completionRatio >= 0.90)
  const completedCount = events.filter((ev) => (ev.completionRatio ?? 0) >= 0.9).length;
  const completeRate = completedCount / Math.max(1, totalPlays);
  const completist = Math.min(1, completeRate);

  // 5. Streak power: multi-day streaks + daily minutes volume
  const avgMinsPerDay = totalMinutes / Math.max(1, activeDays);
  const streakPower = Math.min(
    1,
    Math.min(1, longestStreakDays / 14) * 0.65 + Math.min(1, avgMinsPerDay / 75) * 0.35
  );

  const indices: RecapPersonalityIndices = {
    loyalty: Number(loyalty.toFixed(2)),
    discovery: Number(discovery.toFixed(2)),
    nightOwl: Number(nightOwl.toFixed(2)),
    completist: Number(completist.toFixed(2)),
    streakPower: Number(streakPower.toFixed(2)),
  };

  if (nightShare >= 0.38) {
    const pct = Math.max(1, Math.round(nightShare * 100));
    return {
      id: 'frecuencia-nocturna',
      title: 'Frecuencia Nocturna',
      subtitle: 'Tus mejores sesiones despiertan cuando baja el ruido del día.',
      reasonText: `El ${pct} % de tu música sonó entre las 23:00 y las 05:00`,
      indices,
    };
  }

  const candidates: Array<{ id: RecapPersonalityId; score: number }> = [
    { id: 'guardian-loop', score: loyalty },
    { id: 'radar-sin-fronteras', score: discovery },
    { id: 'oido-de-vinilo', score: completeRate >= 0.78 ? completist : completist * 0.7 },
    { id: 'pulso-inacabable', score: streakPower },
  ];
  candidates.sort((a, b) => b.score - a.score);
  const winner = candidates[0]!;
  const runnerUp = candidates[1]!;

  if (Math.abs(winner.score - runnerUp.score) < 0.06 && winner.score < 0.72) {
    return {
      id: 'alquimista-de-momentos',
      title: 'Alquimista de Momentos',
      subtitle: 'Alternas tus himnos de siempre con hallazgos nuevos según el momento.',
      reasonText: `${uniqueArtists} artistas y ${uniqueGenres} géneros equilibrados en ${totalPlays} escuchas`,
      indices,
    };
  }

  switch (winner.id) {
    case 'guardian-loop': {
      const pct = Math.max(1, Math.round(top3Ratio * 100));
      return {
        id: 'guardian-loop',
        title: 'Guardián del Loop',
        subtitle: 'Cuando una canción te atrapa, la conviertes en hogar.',
        reasonText: `El ${pct} % de tus escuchas se concentraron en tu Top 3 de artistas`,
        indices,
      };
    }
    case 'radar-sin-fronteras': {
      return {
        id: 'radar-sin-fronteras',
        title: 'Radar sin Fronteras',
        subtitle: 'Siempre hay un nombre nuevo esperando detrás de tu siguiente play.',
        reasonText: `Exploraste ${uniqueArtists} artistas distintos en ${uniqueGenres} géneros`,
        indices,
      };
    }
    case 'oido-de-vinilo': {
      const pct = Math.max(1, Math.round(completeRate * 100));
      return {
        id: 'oido-de-vinilo',
        title: 'Oído de Vinilo',
        subtitle: 'Disfrutas cada tema entero de la primera nota al fade final.',
        reasonText: `Escuchaste completas el ${pct} % de tus canciones`,
        indices,
      };
    }
    case 'pulso-inacabable':
    default:
      return {
        id: 'pulso-inacabable',
        title: 'Pulso Inacabable',
        subtitle: 'La música forma parte de tu rutina diaria casi sin tregua.',
        reasonText: `Racha récord de ${longestStreakDays} ${longestStreakDays === 1 ? 'día' : 'días'} y ${Math.round(avgMinsPerDay)} min/día activo`,
        indices,
      };
  }
}

export function computeRecapSummary(
  allEvents: readonly WrappedListenEvent[],
  period: RecapPeriod = { mode: 'year', year: new Date().getFullYear() }
): RecapSummary {
  const periodLabel =
    period.mode === 'month'
      ? `${MONTHS_ES[period.month] ?? 'Mes'} ${period.year}`
      : `${period.year}`;

  const periodEventsAsc = filterEventsByPeriod(allEvents, period).sort((a, b) =>
    a.playedAt > b.playedAt ? 1 : -1
  );

  // Track historical first listen date per artist across ALL known events
  const historicalArtistFirstListen = new Map<string, string>();
  const historicalAllAsc = [...allEvents]
    .filter((ev) => !Number.isNaN(new Date(ev.playedAt).getTime()))
    .sort((a, b) => (a.playedAt > b.playedAt ? 1 : -1));
  for (const ev of historicalAllAsc) {
    for (const artistName of splitArtistCredits(ev.artist)) {
      const ak = artistName.toLowerCase();
      if (!historicalArtistFirstListen.has(ak)) {
        historicalArtistFirstListen.set(ak, ev.playedAt);
      }
    }
  }

  let totalSec = 0;
  const activeDaySet = new Set<string>();
  const hourSecBuckets = new Array<number>(24).fill(0);
  const weekdaySecBuckets = new Array<number>(7).fill(0);
  const weekdayPlayBuckets = new Array<number>(7).fill(0);

  interface MutableRankAcc {
    key: string;
    title: string;
    subtitle?: string;
    thumbnailUrl?: string;
    plays: number;
    sec: number;
    firstListenAt: string;
    hourBuckets: number[];
    trackCounts?: Map<string, { title: string; plays: number }>;
  }

  const trackAccMap = new Map<string, MutableRankAcc>();
  const artistAccMap = new Map<string, MutableRankAcc>();
  const albumAccMap = new Map<string, MutableRankAcc>();
  const genreAccMap = new Map<string, { plays: number; sec: number }>();

  interface MutableTimelineAcc {
    key: string;
    label: string;
    sec: number;
    plays: number;
    tracks: Map<string, { title: string; artist: string; plays: number; thumbnailUrl?: string }>;
    artists: Map<string, { title: string; sec: number }>;
  }
  const timelineAccMap = new Map<string, MutableTimelineAcc>();

  for (const ev of periodEventsAsc) {
    const sec = Math.max(0, ev.playedSec || 0);
    totalSec += sec;

    const d = new Date(ev.playedAt);
    const hr =
      typeof ev.hourOfDay === 'number' && ev.hourOfDay >= 0 && ev.hourOfDay < 24
        ? ev.hourOfDay
        : d.getHours();
    const dow =
      typeof ev.dayOfWeek === 'number' && ev.dayOfWeek >= 0 && ev.dayOfWeek < 7
        ? ev.dayOfWeek
        : d.getDay();

    hourSecBuckets[hr] = (hourSecBuckets[hr] ?? 0) + sec;
    weekdaySecBuckets[dow] = (weekdaySecBuckets[dow] ?? 0) + sec;
    weekdayPlayBuckets[dow] = (weekdayPlayBuckets[dow] ?? 0) + 1;

    activeDaySet.add(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`
    );

    // Tracks
    const tAcc = trackAccMap.get(ev.trackId);
    if (tAcc) {
      tAcc.plays += 1;
      tAcc.sec += sec;
      tAcc.thumbnailUrl = pickBestArtwork(tAcc.thumbnailUrl, ev.thumbnailUrl);
      if (ev.playedAt < tAcc.firstListenAt) tAcc.firstListenAt = ev.playedAt;
      tAcc.hourBuckets[hr] = (tAcc.hourBuckets[hr] ?? 0) + sec;
    } else {
      const hb = new Array<number>(24).fill(0);
      hb[hr] = sec;
      trackAccMap.set(ev.trackId, {
        key: ev.trackId,
        title: ev.title || 'Desconocido',
        subtitle: ev.artist,
        thumbnailUrl: ev.thumbnailUrl,
        plays: 1,
        sec,
        firstListenAt: ev.playedAt,
        peakHour: hr,
        hourBuckets: hb,
      } as MutableRankAcc);
    }

    // Artists (split credits individually)
    for (const artistName of splitArtistCredits(ev.artist)) {
      const ak = artistName.toLowerCase();
      const aAcc = artistAccMap.get(ak);
      if (aAcc) {
        aAcc.plays += 1;
        aAcc.sec += sec;
        aAcc.thumbnailUrl = pickBestArtwork(aAcc.thumbnailUrl, ev.thumbnailUrl);
        aAcc.hourBuckets[hr] = (aAcc.hourBuckets[hr] ?? 0) + sec;
        const tc = aAcc.trackCounts?.get(ev.trackId);
        if (tc) tc.plays += 1;
        else aAcc.trackCounts?.set(ev.trackId, { title: ev.title, plays: 1 });
      } else {
        const hb = new Array<number>(24).fill(0);
        hb[hr] = sec;
        const tc = new Map<string, { title: string; plays: number }>();
        tc.set(ev.trackId, { title: ev.title, plays: 1 });
        artistAccMap.set(ak, {
          key: ak,
          title: artistName,
          thumbnailUrl: ev.thumbnailUrl,
          plays: 1,
          sec,
          firstListenAt: historicalArtistFirstListen.get(ak) ?? ev.playedAt,
          hourBuckets: hb,
          trackCounts: tc,
        });
      }
    }

    // Albums (strictly real non-empty album names)
    const rawAlbum = (ev.album ?? '').trim();
    if (rawAlbum && rawAlbum.toLowerCase() !== 'unknown') {
      const primaryArtist = splitArtistCredits(ev.artist)[0] ?? 'Artista';
      const albumKey = `${rawAlbum.toLowerCase()}::${primaryArtist.toLowerCase()}`;
      const alAcc = albumAccMap.get(albumKey);
      if (alAcc) {
        alAcc.plays += 1;
        alAcc.sec += sec;
        alAcc.thumbnailUrl = pickBestArtwork(alAcc.thumbnailUrl, ev.thumbnailUrl);
        if (ev.playedAt < alAcc.firstListenAt) alAcc.firstListenAt = ev.playedAt;
        alAcc.hourBuckets[hr] = (alAcc.hourBuckets[hr] ?? 0) + sec;
      } else {
        const hb = new Array<number>(24).fill(0);
        hb[hr] = sec;
        albumAccMap.set(albumKey, {
          key: albumKey,
          title: rawAlbum,
          subtitle: primaryArtist,
          thumbnailUrl: ev.thumbnailUrl,
          plays: 1,
          sec,
          firstListenAt: ev.playedAt,
          hourBuckets: hb,
        });
      }
    }

    // Genres
    const genre = (ev.genre ?? '').trim() || 'Pop / Urbano';
    const gEntry = genreAccMap.get(genre) ?? { plays: 0, sec: 0 };
    gEntry.plays += 1;
    gEntry.sec += sec;
    genreAccMap.set(genre, gEntry);

    // Timeline buckets (month index for year mode, week of month for month mode)
    const bucketIdx =
      period.mode === 'year'
        ? d.getMonth()
        : Math.min(4, Math.floor((d.getDate() - 1) / 7));
    const bucketKey = String(bucketIdx).padStart(2, '0');
    const bucketLabel =
      period.mode === 'year'
        ? (MONTHS_ES[bucketIdx] ?? `Mes ${bucketIdx + 1}`)
        : `Semana ${bucketIdx + 1}`;
    let tlAcc = timelineAccMap.get(bucketKey);
    if (!tlAcc) {
      tlAcc = {
        key: bucketKey,
        label: bucketLabel,
        sec: 0,
        plays: 0,
        tracks: new Map(),
        artists: new Map(),
      };
      timelineAccMap.set(bucketKey, tlAcc);
    }
    tlAcc.sec += sec;
    tlAcc.plays += 1;
    const tlTrack = tlAcc.tracks.get(ev.trackId);
    if (tlTrack) {
      tlTrack.plays += 1;
      tlTrack.thumbnailUrl = pickBestArtwork(tlTrack.thumbnailUrl, ev.thumbnailUrl);
    } else {
      tlAcc.tracks.set(ev.trackId, {
        title: ev.title,
        artist: ev.artist,
        plays: 1,
        thumbnailUrl: ev.thumbnailUrl,
      });
    }
    for (const artistName of splitArtistCredits(ev.artist)) {
      const ak = artistName.toLowerCase();
      const tlArt = tlAcc.artists.get(ak);
      if (tlArt) tlArt.sec += sec;
      else tlAcc.artists.set(ak, { title: artistName, sec });
    }
  }

  const finalizeAcc = (acc: MutableRankAcc): RecapRankedItem => {
    let topTrackTitle: string | undefined;
    if (acc.trackCounts && acc.trackCounts.size > 0) {
      topTrackTitle = Array.from(acc.trackCounts.values()).sort((a, b) => b.plays - a.plays)[0]
        ?.title;
    }
    return {
      key: acc.key,
      title: acc.title,
      subtitle: acc.subtitle,
      thumbnailUrl: acc.thumbnailUrl,
      plays: acc.plays,
      minutes: Math.max(1, Math.round(acc.sec / 60)),
      firstListenAt: acc.firstListenAt,
      peakHour: getPeakHourFromBuckets(acc.hourBuckets),
      topTrackTitle,
    };
  };

  const topTracks = Array.from(trackAccMap.values())
    .sort((a, b) => b.plays - a.plays || b.sec - a.sec)
    .slice(0, 10)
    .map(finalizeAcc);

  const topArtists = Array.from(artistAccMap.values())
    .sort((a, b) => b.sec - a.sec || b.plays - a.plays)
    .slice(0, 5)
    .map(finalizeAcc);

  const topAlbums = Array.from(albumAccMap.values())
    .sort((a, b) => b.plays - a.plays || b.sec - a.sec)
    .slice(0, 5)
    .map(finalizeAcc);

  const totalPlays = periodEventsAsc.length;
  const topGenres: WrappedGenreItem[] = Array.from(genreAccMap.entries())
    .map(([genre, v]) => ({
      genre,
      plays: v.plays,
      minutes: Math.max(1, Math.round(v.sec / 60)),
      percent: totalPlays > 0 ? Math.max(1, Math.round((v.plays / totalPlays) * 100)) : 0,
    }))
    .sort((a, b) => b.plays - a.plays || b.minutes - a.minutes)
    .slice(0, 5);

  const timeline: RecapTimelineEntry[] = Array.from(timelineAccMap.values())
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map((b) => {
      const bestTrack = Array.from(b.tracks.values()).sort((x, y) => y.plays - x.plays)[0];
      const bestArtist = Array.from(b.artists.values()).sort((x, y) => y.sec - x.sec)[0];
      return {
        key: b.key,
        label: b.label,
        minutes: Math.max(1, Math.round(b.sec / 60)),
        plays: b.plays,
        topTrackTitle: bestTrack?.title ?? '',
        topArtistName: bestArtist?.title ?? bestTrack?.artist ?? '',
        thumbnailUrl: bestTrack?.thumbnailUrl,
      };
    });

  const totalMinutes = Math.round(totalSec / 60);
  const peakHour = getPeakHourFromBuckets(hourSecBuckets, 21);
  const peakSlot: RecapHabits['peakSlot'] =
    peakHour >= 6 && peakHour < 12
      ? 'Mañana'
      : peakHour >= 12 && peakHour < 18
        ? 'Tarde'
        : peakHour >= 18
          ? 'Noche'
          : 'Madrugada';

  let bestDow = 0;
  for (let i = 1; i < 7; i++) {
    if (
      (weekdaySecBuckets[i] ?? 0) > (weekdaySecBuckets[bestDow] ?? 0) ||
      ((weekdaySecBuckets[i] ?? 0) === (weekdaySecBuckets[bestDow] ?? 0) &&
        (weekdayPlayBuckets[i] ?? 0) > (weekdayPlayBuckets[bestDow] ?? 0))
    ) {
      bestDow = i;
    }
  }
  const monFirstOrder = [1, 2, 3, 4, 5, 6, 0];
  const weekdayMinutesMonFirst = monFirstOrder.map((dowIdx, pos) => ({
    label: WEEKDAY_SHORT_MON_FIRST[pos]!,
    minutes: Math.round((weekdaySecBuckets[dowIdx] ?? 0) / 60),
    plays: weekdayPlayBuckets[dowIdx] ?? 0,
  }));
  const hourlyMinutes = hourSecBuckets.map((s) => Math.round(s / 60));
  const longestStreakDays = computeStreakDaysFromEvents(periodEventsAsc);

  const firstEvent = periodEventsAsc[0] ?? null;
  const lastEvent = periodEventsAsc[periodEventsAsc.length - 1] ?? null;
  const firstMonthIdx = firstEvent ? new Date(firstEvent.playedAt).getMonth() : 0;
  const startedFromLabel =
    period.mode === 'year' && firstEvent && firstMonthIdx > 0
      ? `desde ${(MONTHS_ES[firstMonthIdx] ?? '').toLowerCase()}`
      : null;

  const firstTrack: RecapFirstTrackInfo | null =
    totalPlays >= 2 && firstEvent
      ? {
          trackId: firstEvent.trackId,
          title: firstEvent.title,
          artist: firstEvent.artist,
          album: firstEvent.album,
          thumbnailUrl: firstEvent.thumbnailUrl,
          playedAt: firstEvent.playedAt,
          playedSec: firstEvent.playedSec,
        }
      : null;

  const top3Unique = trackAccMap.size >= 3 && topTracks.length >= 3;
  const quizGuessTopTrack: RecapQuizData | null = top3Unique
    ? {
        correctKey: topTracks[0]!.key,
        options: [topTracks[0]!, topTracks[1]!, topTracks[2]!].sort(
          (a, b) => deterministicScore(a.key) - deterministicScore(b.key)
        ),
      }
    : null;

  const hasEnoughAlbums = topAlbums.length >= 1;
  const hasTimeline = timeline.length >= 2;
  const personality = computePersonality({
    events: periodEventsAsc,
    topArtists,
    uniqueArtists: artistAccMap.size,
    uniqueGenres: genreAccMap.size,
    longestStreakDays,
    activeDays: activeDaySet.size,
    hourlyMinutes,
    totalMinutes,
    totalPlays,
  });

  const eligibleSlides: RecapSlideId[] = ['intro'];
  if (totalPlays > 0) {
    eligibleSlides.push('minutes');
    if (topGenres.length > 0) eligibleSlides.push('genres');
    if (quizGuessTopTrack) eligibleSlides.push('quiz');
    if (topTracks[0]) eligibleSlides.push('top-track');
    if (topTracks.length >= 2) eligibleSlides.push('top-tracks');
    if (topArtists[0]) eligibleSlides.push('top-artist');
    if (topArtists.length >= 2) eligibleSlides.push('top-artists');
    if (topAlbums.length >= 1) eligibleSlides.push('top-albums');
    eligibleSlides.push('final-card');
  }

  return {
    period,
    periodLabel,
    startedFromLabel,
    hasAnyData: totalPlays > 0,
    firstListenAt: firstEvent?.playedAt ?? null,
    lastListenAt: lastEvent?.playedAt ?? null,
    firstTrack,
    totalMinutes,
    totalHours: Math.round((totalMinutes / 60) * 10) / 10,
    totalPlays,
    uniqueTracks: trackAccMap.size,
    uniqueArtists: artistAccMap.size,
    uniqueAlbums: albumAccMap.size,
    uniqueGenres: genreAccMap.size,
    activeDays: activeDaySet.size,
    longestStreakDays,
    minutesComparison: formatMinutesComparison(totalMinutes),
    topTracks,
    topArtists,
    topGenres,
    topAlbums,
    hasEnoughAlbums,
    quizGuessTopTrack,
    timeline,
    hasTimeline,
    habits: {
      peakHour,
      peakSlot,
      peakDayName: WEEKDAY_NAMES_PLURAL[bestDow] ?? 'Viernes',
      longestStreakDays,
      weekdayMinutesMonFirst,
      hourlyMinutes,
    },
    personality,
    eligibleSlides,
  };
}

/**
 * Assigns distinct tracks across story slides without back-to-back repeats
 * whenever the soundtrack has enough distinct entries.
 */
export function buildDistinctSlideTracks(
  soundtrack: readonly Track[],
  summary: RecapSummary | WrappedSummary | null,
  slotCount = 7
): (Track | null)[] {
  const slots: (Track | null)[] = Array(Math.max(1, slotCount)).fill(null);
  if (soundtrack.length === 0) return slots;

  const usedIds = new Set<string>();
  const usedKeys = new Set<string>();
  const normKey = (t: Track) =>
    `${t.title.trim().toLowerCase()}::${(t.artists[0]?.name ?? '').trim().toLowerCase()}`;
  const markUsed = (t: Track) => {
    usedIds.add(t.id);
    usedKeys.add(normKey(t));
  };
  const isUnused = (t: Track) => !usedIds.has(t.id) && !usedKeys.has(normKey(t));

  const topTrackEntry = summary?.topTracks[0];
  if (topTrackEntry && slots.length > 3) {
    const topTitleLow = topTrackEntry.title.trim().toLowerCase();
    const match = soundtrack.find(
      (t) =>
        isUnused(t) &&
        (t.id === topTrackEntry.key || t.title.trim().toLowerCase() === topTitleLow)
    );
    if (match) {
      slots[3] = match;
      markUsed(match);
    }
  }

  const topArtistName = summary?.topArtists[0]?.title.trim().toLowerCase();
  if (topArtistName && slots.length > 2) {
    const artistMatch = soundtrack.find(
      (t) =>
        isUnused(t) &&
        t.artists.some((a) => a.name.trim().toLowerCase() === topArtistName)
    );
    if (artistMatch) {
      slots[2] = artistMatch;
      markUsed(artistMatch);
    }
  }

  for (let i = 0; i < slots.length; i++) {
    if (slots[i]) continue;
    const nextFresh = soundtrack.find(isUnused);
    if (nextFresh) {
      slots[i] = nextFresh;
      markUsed(nextFresh);
    }
  }

  for (let i = 0; i < slots.length; i++) {
    if (!slots[i]) {
      slots[i] = soundtrack[i % soundtrack.length] ?? null;
    }
  }

  return slots;
}

/**
 * Picks the exact soundtrack track for a given 2D Recap story slide.
 * - `quiz` avoids spoiling the #1 song.
 * - `top-track` and `final-card` play the #1 song.
 * - `top-artist` prefers a song by the #1 artist.
 */
export function getTrackForRecapSlide(
  slideId: RecapSlideId,
  summary: RecapSummary | null,
  soundtrack: readonly Track[]
): Track | null {
  if (soundtrack.length === 0) return null;

  const findByRanked = (item?: RecapRankedItem): Track | null => {
    if (!item) return null;
    const titleLow = item.title.trim().toLowerCase();
    return (
      soundtrack.find(
        (t) => t.id === item.key || t.title.trim().toLowerCase() === titleLow
      ) ?? null
    );
  };

  const findByArtistName = (artistName?: string): Track | null => {
    const clean = (artistName ?? '').trim().toLowerCase();
    if (!clean) return null;
    return (
      soundtrack.find((t) =>
        t.artists.some((a) => a.name.trim().toLowerCase() === clean)
      ) ?? null
    );
  };

  const top1Track = findByRanked(summary?.topTracks[0]);
  const top2Track = findByRanked(summary?.topTracks[1]);
  const top3Track = findByRanked(summary?.topTracks[2]);

  switch (slideId) {
    case 'intro':
      return top2Track ?? soundtrack[1] ?? soundtrack[0] ?? null;
    case 'minutes':
      return top3Track ?? soundtrack[2] ?? soundtrack[0] ?? null;
    case 'genres':
      return soundtrack[3] ?? top2Track ?? soundtrack[0] ?? null;
    case 'quiz': {
      // Never spoil the #1 song while the user is guessing!
      const nonTop1 = soundtrack.find((t) => !top1Track || t.id !== top1Track.id);
      return nonTop1 ?? soundtrack[0] ?? null;
    }
    case 'top-track':
      return top1Track ?? soundtrack[0] ?? null;
    case 'top-tracks':
      return top2Track ?? soundtrack[1] ?? soundtrack[0] ?? null;
    case 'top-artist':
      return findByArtistName(summary?.topArtists[0]?.title) ?? top1Track ?? soundtrack[0] ?? null;
    case 'top-artists':
      return findByArtistName(summary?.topArtists[1]?.title) ?? soundtrack[2] ?? soundtrack[0] ?? null;
    case 'top-albums': {
      const topAlbumLow = (summary?.topAlbums[0]?.title ?? '').trim().toLowerCase();
      const albumMatch = topAlbumLow
        ? soundtrack.find((t) => (t.album?.name ?? '').trim().toLowerCase() === topAlbumLow)
        : null;
      return albumMatch ?? soundtrack[4] ?? soundtrack[0] ?? null;
    }
    case 'final-card':
      return top1Track ?? soundtrack[0] ?? null;
    default:
      return soundtrack[0] ?? null;
  }
}
