import { describe, expect, it } from 'vitest';
import type { PlayHistoryRecord, Track, WrappedListenEvent } from '@pmusic/core';
import {
  computeRecapSummary,
  fuseRecapListenEvents,
  getTrackForRecapSlide,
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
    expect(summary.eligibleSlides).not.toContain('quiz');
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
      'quiz',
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
    expect(getTrackForRecapSlide('quiz', monthly, soundtrack)?.id).not.toBe('t1');
    expect(getTrackForRecapSlide('top-track', monthly, soundtrack)?.id).toBe('t1');
    expect(getTrackForRecapSlide('final-card', monthly, soundtrack)?.id).toBe('t1');
    expect(getTrackForRecapSlide('top-artist', monthly, soundtrack)?.artists[0]?.name).toBe('Quevedo');

    const emptyYear = computeRecapSummary(events, { mode: 'year', year: 2024 });
    expect(emptyYear.hasAnyData).toBe(false);
    expect(emptyYear.totalMinutes).toBe(0);
    expect(emptyYear.eligibleSlides).toEqual(['intro']);
  });
});
