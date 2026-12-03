import { describe, expect, it } from 'vitest';
import type { PlayHistoryRecord, Track, WrappedListenEvent } from '@pmusic/core';
import {
  computeRecapSummary,
  fuseRecapListenEvents,
  getEligibleRecapStorySlides,
  getTrackForRecapSlide,
  splitArtistCreditsForRecap,
} from '../recap-stats.ts';

function makeEvent(overrides: Partial<WrappedListenEvent>): WrappedListenEvent {
  return {
    id: `ev_${Math.random().toString(36).slice(2, 8)}`,
    trackId: 't1',
    title: 'La Reina',
    artist: 'Quevedo',
    album: 'Donde Quiero Estar',
    thumbnailUrl: 'https://cdn.example/t1.jpg',
    genre: 'Reggaeton / Urbano',
    durationSec: 200,
    playedSec: 180,
    completionRatio: 0.9,
    hourOfDay: 20,
    dayOfWeek: 5,
    deviceType: 'android',
    sourceContext: 'library',
    isRepeatLoop: false,
    playedAt: '2026-11-24T20:10:00.000Z',
    ...overrides,
  };
}

function makeTrack(id: string, title: string, artist: string, album?: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar_${artist}`, name: artist }],
    album: album ? { id: `al_${album}`, name: album } : undefined,
    durationSec: 210,
    thumbnailUrl: `https://cdn.example/${id}.jpg`,
    thumbnailHighUrl: `https://cdn.example/${id}_hd.jpg`,
    source: 'youtube',
  };
}

describe('recap-stats engine', () => {
  it('fuses WrappedListenEvent and PlayHistoryRecord, deduplicating and enriching album/artwork', () => {
    const wrapped: WrappedListenEvent[] = [
      makeEvent({
        id: 'w1',
        trackId: 't1',
        album: undefined,
        thumbnailUrl: undefined,
        playedAt: '2026-11-25T18:05:10.000Z',
      }),
    ];
    const history: PlayHistoryRecord[] = [
      {
        id: 'h-dup',
        trackId: 't1',
        track: makeTrack('t1', 'La Reina', 'Quevedo', 'Donde Quiero Estar'),
        playedSec: 180,
        completionRatio: 0.9,
        signalType: 'complete_listen',
        playedAt: '2026-11-25T18:05:44.000Z',
      },
      {
        id: 'h-valid',
        trackId: 't2',
        track: makeTrack('t2', 'Columbia', 'Quevedo', 'Columbia Single'),
        playedSec: 140,
        completionRatio: 0.7,
        signalType: 'play',
        playedAt: '2026-11-22T14:20:00.000Z',
      },
      {
        id: 'h-skip',
        trackId: 't3',
        track: makeTrack('t3', 'Skipped Song', 'Other'),
        playedSec: 12,
        completionRatio: 0.05,
        signalType: 'skip_early',
        playedAt: '2026-11-22T14:25:00.000Z',
      },
    ];

    const fused = fuseRecapListenEvents(wrapped, history);
    expect(fused).toHaveLength(2);
    const w1 = fused.find((e) => e.id === 'w1');
    expect(w1?.album).toBe('Donde Quiero Estar');
    expect(w1?.thumbnailUrl).toBe('https://cdn.example/t1_hd.jpg');
    expect(fused.some((e) => e.trackId === 't2')).toBe(true);
    expect(fused.some((e) => e.trackId === 't3')).toBe(false);
  });

  it('detects mid-year start ("desde noviembre"), honest omissions when < 3 tracks or single month', () => {
    const events: WrappedListenEvent[] = [
      makeEvent({ id: '1', trackId: 't1', title: 'Track A', album: '', playedAt: '2026-11-24T12:00:00.000Z' }),
      makeEvent({ id: '2', trackId: 't1', title: 'Track A', album: '', playedAt: '2026-11-25T12:10:00.000Z' }),
      makeEvent({ id: '3', trackId: 't2', title: 'Track B', artist: 'Feid', album: '', playedAt: '2026-11-26T15:00:00.000Z' }),
    ];

    const summary = computeRecapSummary(events, { mode: 'year', year: 2026 });
    expect(summary.hasAnyData).toBe(true);
    expect(summary.startedFromLabel).toBe('desde noviembre');
    expect(summary.firstTrack?.trackId).toBe('t1');
    expect(summary.quizGuessTopTrack).toBeNull();
    expect(summary.hasEnoughAlbums).toBe(false);
    expect(summary.hasTimeline).toBe(false);
    expect(summary.personality).toBeNull(); // < 5 plays
    expect(summary.eligibleSlides).not.toContain('top-albums');
    expect(summary.eligibleSlides).toEqual([
      'intro',
      'minutes',
      'genres',
      'top-track',
      'top-tracks',
      'top-artist',
      'top-artists',
      'final-card',
    ]);
  });

  it('computes Quiz, Top Albums, historical Artist discovery date, Monthly mode, and Night Owl personality', () => {
    const events: WrappedListenEvent[] = [
      // October discovery of Quevedo (outside November monthly filter!)
      makeEvent({
        id: 'oct-1',
        trackId: 't0',
        title: 'Cayó La Noche',
        artist: 'Quevedo',
        album: 'Buenas Noches',
        playedSec: 180,
        hourOfDay: 23,
        playedAt: '2026-10-15T23:10:00.000Z',
      }),
      // November plays
      makeEvent({
        id: 'n1',
        trackId: 't1',
        title: 'Gran Vía',
        artist: 'Quevedo',
        album: 'Buenas Noches',
        playedSec: 240,
        hourOfDay: 23,
        playedAt: '2026-11-02T23:30:00.000Z',
      }),
      makeEvent({
        id: 'n2',
        trackId: 't1',
        title: 'Gran Vía',
        artist: 'Quevedo',
        album: 'Buenas Noches',
        playedSec: 240,
        hourOfDay: 0,
        playedAt: '2026-11-03T00:15:00.000Z',
      }),
      makeEvent({
        id: 'n3',
        trackId: 't1',
        title: 'Gran Vía',
        artist: 'Quevedo',
        album: 'Buenas Noches',
        playedSec: 240,
        hourOfDay: 1,
        playedAt: '2026-11-18T01:05:00.000Z',
      }),
      makeEvent({
        id: 'n4',
        trackId: 't2',
        title: 'Luna',
        artist: 'Feid',
        album: 'Ferxxocalipsis',
        playedSec: 210,
        hourOfDay: 23,
        playedAt: '2026-11-19T23:40:00.000Z',
      }),
      makeEvent({
        id: 'n5',
        trackId: 't3',
        title: 'DtMF',
        artist: 'Bad Bunny',
        album: 'DeBÍ TiRAR MáS FOToS',
        playedSec: 190,
        hourOfDay: 20,
        playedAt: '2026-11-25T20:10:00.000Z',
      }),
    ];

    const monthly = computeRecapSummary(events, { mode: 'month', year: 2026, month: 10 }); // November
    expect(monthly.periodLabel).toBe('Noviembre 2026');
    expect(monthly.startedFromLabel).toBeNull();
    expect(monthly.totalPlays).toBe(5);
    expect(monthly.hasEnoughAlbums).toBe(true);
    expect(monthly.topAlbums).toHaveLength(3);
    expect(monthly.hasTimeline).toBe(true); // Semana 1, Semana 3, Semana 4
    expect(monthly.quizGuessTopTrack?.correctKey).toBe('t1');
    expect(monthly.quizGuessTopTrack?.options).toHaveLength(3);
    // Artist discovery uses full history (October 15, even inside November Recap)
    expect(monthly.topArtists[0]?.title).toBe('Quevedo');
    expect(monthly.topArtists[0]?.firstListenAt).toBe('2026-10-15T23:10:00.000Z');
    expect(monthly.personality?.id).toBe('frecuencia-nocturna');
    expect(monthly.personality?.reasonText).toContain('%');
    expect(monthly.eligibleSlides).toEqual([
      'intro',
      'minutes',
      'genres',
      'top-track',
      'top-tracks',
      'top-artist',
      'top-artists',
      'top-albums',
      'final-card',
    ]);

    const soundtrack = [
      makeTrack('t1', 'Gran Vía', 'Quevedo', 'Buenas Noches'),
      makeTrack('t2', 'Luna', 'Feid', 'Ferxxocalipsis'),
      makeTrack('t3', 'DtMF', 'Bad Bunny', 'DeBÍ TiRAR MáS FOToS'),
    ];
    expect(getTrackForRecapSlide('top-track', monthly, soundtrack)?.id).toBe('t1');
    expect(getTrackForRecapSlide('final-card', monthly, soundtrack)?.id).toBe('t1');
    expect(getTrackForRecapSlide('top-artist', monthly, soundtrack)?.artists[0]?.name).toBe('Quevedo');

    const emptyYear = computeRecapSummary(events, { mode: 'year', year: 2024 });
    expect(emptyYear.hasAnyData).toBe(false);
    expect(emptyYear.hasEnoughDataForFirstTrack).toBe(false);
    expect(emptyYear.hasClassifiedGenres).toBe(false);
    expect(emptyYear.totalSeconds).toBe(0);
    expect(emptyYear.totalMinutes).toBe(0);
    expect(emptyYear.totalMinutesFormatted).toBe('0');
    expect(emptyYear.totalHoursExact).toBe(0);
    expect(emptyYear.longestStreakDays).toBe(0);
    expect(emptyYear.topTrackDurationMs).toBeNull();
    expect(emptyYear.eligibleSlides).toEqual(['intro']);
    expect(getEligibleRecapStorySlides(emptyYear)).toEqual(['intro']);
  });

  it('uses Track.genres, omits genres when unclassified, computes exact hours/duration, and sums genre % to 100', () => {
    const unknownArtistTrack: Track = {
      ...makeTrack('tx1', 'Untagged Instrumental', 'Studio Project X'),
      genres: ['Ambient Synth'],
      durationSec: 245,
    };
    const bareTrack: Track = {
      ...makeTrack('tx2', 'Untitled Sketch', 'Independent Artist'),
      durationSec: 120,
    };

    const fusedWithGenres = fuseRecapListenEvents(
      [
        makeEvent({
          id: 'w-u1',
          trackId: 'tx1',
          title: 'Untagged Instrumental',
          artist: 'Studio Project X',
          genre: 'Sin género',
          durationSec: 0,
          playedSec: 600,
          playedAt: '2026-05-01T10:00:00.000Z',
        }),
        makeEvent({
          id: 'w-u2',
          trackId: 'tx1',
          title: 'Untagged Instrumental',
          artist: 'Studio Project X',
          genre: 'Sin género',
          durationSec: 245,
          playedSec: 600,
          playedAt: '2026-05-02T10:00:00.000Z',
        }),
      ],
      [],
      [unknownArtistTrack]
    );

    const summaryClassified = computeRecapSummary(fusedWithGenres, { mode: 'year', year: 2026 });
    expect(summaryClassified.hasClassifiedGenres).toBe(true);
    expect(summaryClassified.topGenres[0]?.genre).toBe('Ambient Synth');
    expect(summaryClassified.topGenres[0]?.percent).toBe(100);
    expect(summaryClassified.totalMinutes).toBe(20);
    expect(summaryClassified.totalMinutesFormatted).toBe('20');
    expect(summaryClassified.totalHoursExact).toBe(0.3);
    expect(summaryClassified.topTrackDurationMs).toBe(245000);
    expect(summaryClassified.hasEnoughDataForFirstTrack).toBe(true);

    // Unclassified track should NOT be fabricated as 'Pop / Urbano'
    const fusedUnclassified = fuseRecapListenEvents(
      [],
      [
        {
          id: 'h-bare',
          trackId: 'tx2',
          track: bareTrack,
          playedSec: 25,
          completionRatio: 0.2,
          signalType: 'play',
          playedAt: '2026-06-10T12:00:00.000Z',
        },
      ]
    );
    const summaryBare = computeRecapSummary(fusedUnclassified, { mode: 'year', year: 2026 });
    expect(summaryBare.hasAnyData).toBe(true);
    expect(summaryBare.hasEnoughDataForFirstTrack).toBe(false); // only 1 play
    expect(summaryBare.firstTrack).toBeNull();
    expect(summaryBare.hasClassifiedGenres).toBe(false);
    expect(summaryBare.topGenres).toEqual([]);
    expect(summaryBare.eligibleSlides).not.toContain('genres');
    expect(summaryBare.totalHoursExact).toBe(0);
    expect(summaryBare.longestStreakDays).toBe(1);
  });

  it('preserves artist names like Lil Nas X and Wisin & Yandel, avoids quiz ties and intro/quiz spoilers', () => {
    expect(splitArtistCreditsForRecap('Lil Nas X')).toEqual(['Lil Nas X']);
    expect(splitArtistCreditsForRecap('Wisin & Yandel')).toEqual(['Wisin & Yandel']);
    expect(splitArtistCreditsForRecap('Bad Bunny feat. Feid, Quevedo x Mora')).toEqual([
      'Bad Bunny',
      'Feid',
      'Quevedo',
      'Mora',
    ]);

    const exactTieEvents: WrappedListenEvent[] = [
      makeEvent({ id: 't1', trackId: 'a', title: 'Song A', artist: 'Lil Nas X', playedSec: 180, playedAt: '2026-03-01T10:00:00.000Z' }),
      makeEvent({ id: 't2', trackId: 'b', title: 'Song B', artist: 'Wisin & Yandel', playedSec: 180, playedAt: '2026-03-02T10:00:00.000Z' }),
      makeEvent({ id: 't3', trackId: 'c', title: 'Song C', artist: 'Feid', playedSec: 180, playedAt: '2026-03-03T10:00:00.000Z' }),
    ];
    const tieSummary = computeRecapSummary(exactTieEvents, { mode: 'year', year: 2026 });
    expect(tieSummary.quizGuessTopTrack).toBeNull();
    expect(tieSummary.topArtists.some((a) => a.title === 'Lil Nas X')).toBe(true);
    expect(tieSummary.topArtists.some((a) => a.title === 'Wisin & Yandel')).toBe(true);

    const soundtrack = [
      makeTrack('a', 'Song A', 'Lil Nas X'),
      makeTrack('b', 'Song B', 'Wisin & Yandel'),
      makeTrack('c', 'Song C', 'Feid'),
    ];
    expect(getTrackForRecapSlide('intro', tieSummary, soundtrack)?.id).not.toBe('a');
    expect(getTrackForRecapSlide('quiz', tieSummary, soundtrack)?.id).not.toBe('a');
    expect(getTrackForRecapSlide('top-track', tieSummary, soundtrack)?.id).toBe('a');
  });

  it('returns the full 14-screen narrative sequence with honest omissions and anti-spoiler audio', () => {
    const richEvents: WrappedListenEvent[] = [
      makeEvent({
        id: 'r0',
        trackId: 't-first',
        title: 'Amanecer',
        artist: 'Aitana',
        album: 'Alpha',
        genre: 'Pop',
        playedSec: 150,
        playedAt: '2026-02-10T09:15:00.000Z',
      }),
      makeEvent({
        id: 'r1',
        trackId: 't1',
        title: 'Noche Estelar',
        artist: 'Quevedo',
        album: 'Buenas Noches',
        genre: 'Reggaeton / Urbano',
        playedSec: 210,
        playedAt: '2026-03-14T21:00:00.000Z',
      }),
      makeEvent({
        id: 'r2',
        trackId: 't1',
        title: 'Noche Estelar',
        artist: 'Quevedo',
        album: 'Buenas Noches',
        genre: 'Reggaeton / Urbano',
        playedSec: 210,
        playedAt: '2026-03-15T21:30:00.000Z',
      }),
      makeEvent({
        id: 'r3',
        trackId: 't1',
        title: 'Noche Estelar',
        artist: 'Quevedo',
        album: 'Buenas Noches',
        genre: 'Reggaeton / Urbano',
        playedSec: 210,
        playedAt: '2026-04-02T22:00:00.000Z',
      }),
      makeEvent({
        id: 'r4',
        trackId: 't2',
        title: 'Luna Roja',
        artist: 'Feid',
        album: 'Ferxxo Vol 1',
        genre: 'Reggaeton / Urbano',
        playedSec: 205,
        playedAt: '2026-04-08T19:00:00.000Z',
      }),
      makeEvent({
        id: 'r5',
        trackId: 't3',
        title: 'Faro Azul',
        artist: 'Bad Bunny',
        album: 'Nadie Sabe',
        genre: 'Trap / Hip-Hop',
        playedSec: 190,
        playedAt: '2026-05-12T17:00:00.000Z',
      }),
    ];

    const summary = computeRecapSummary(richEvents, { mode: 'year', year: 2026 });
    const slides14 = getEligibleRecapStorySlides(summary);
    expect(slides14).toEqual([
      'intro',
      'first-track',
      'minutes',
      'genres',
      'quiz',
      'top-track',
      'top-tracks',
      'top-artist',
      'top-artists',
      'top-albums',
      'timeline-habits',
      'personality',
      'playlist-cta',
      'final-card',
    ]);

    const soundtrack: Track[] = [
      makeTrack('t1', 'Noche Estelar', 'Quevedo', 'Buenas Noches'),
      makeTrack('t-first', 'Amanecer', 'Aitana', 'Alpha'),
      makeTrack('t2', 'Luna Roja', 'Feid', 'Ferxxo Vol 1'),
      makeTrack('t3', 'Faro Azul', 'Bad Bunny', 'Nadie Sabe'),
    ];

    // Pre-climax slides never spoil #1 ('t1'); first-track picks 't-first'
    expect(getTrackForRecapSlide('intro', summary, soundtrack)?.id).not.toBe('t1');
    expect(getTrackForRecapSlide('first-track', summary, soundtrack)?.id).toBe('t-first');
    expect(getTrackForRecapSlide('minutes', summary, soundtrack)?.id).not.toBe('t1');
    expect(getTrackForRecapSlide('genres', summary, soundtrack)?.id).not.toBe('t1');
    expect(getTrackForRecapSlide('quiz', summary, soundtrack)?.id).not.toBe('t1');

    // Climax and post-climax resolve cleanly for every remaining slide ID
    expect(getTrackForRecapSlide('top-track', summary, soundtrack)?.id).toBe('t1');
    expect(getTrackForRecapSlide('top-tracks', summary, soundtrack)?.id).toBe('t2');
    expect(getTrackForRecapSlide('top-artist', summary, soundtrack)?.artists[0]?.name).toBe('Quevedo');
    expect(getTrackForRecapSlide('top-artists', summary, soundtrack)?.artists[0]?.name).toBe('Feid');
    expect(getTrackForRecapSlide('top-albums', summary, soundtrack)?.album?.name).toBe('Buenas Noches');
    expect(getTrackForRecapSlide('timeline-habits', summary, soundtrack)?.id).toBe('t1');
    expect(getTrackForRecapSlide('personality', summary, soundtrack)?.id).toBe('t2');
    expect(getTrackForRecapSlide('playlist-cta', summary, soundtrack)?.id).toBe('t1');
    expect(getTrackForRecapSlide('final-card', summary, soundtrack)?.id).toBe('t1');

    // Honest omissions when only 2 plays of same track, no album, no genre, single month
    const minimalEvents: WrappedListenEvent[] = [
      makeEvent({
        id: 'm1',
        trackId: 't-only',
        title: 'Solo Track',
        artist: 'Indie Solo',
        album: '',
        genre: 'Sin género',
        playedSec: 120,
        playedAt: '2026-07-01T10:00:00.000Z',
      }),
      makeEvent({
        id: 'm2',
        trackId: 't-only',
        title: 'Solo Track',
        artist: 'Indie Solo',
        album: '',
        genre: 'Sin género',
        playedSec: 120,
        playedAt: '2026-07-02T10:00:00.000Z',
      }),
    ];
    const minSummary = computeRecapSummary(minimalEvents, { mode: 'year', year: 2026 });
    expect(getEligibleRecapStorySlides(minSummary)).toEqual([
      'intro',
      'first-track',
      'minutes',
      'top-track',
      'top-artist',
      'playlist-cta',
      'final-card',
    ]);
  });
});
