import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDown,
  Check,
  Download,
  ListMusic,
  RotateCcw,
  Share2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { RecapStorySlideId, RecapSummary } from '../../lib/recap-stats.ts';
import { Recap2026Logo } from './Recap2026Logo.tsx';
import { RecapFinalCard } from './RecapFinalCard.tsx';
import { RecapHoverCover } from './RecapHoverCover.tsx';
import { formatRecapExactDuration, formatRecapExactHours } from './recap-motion.ts';

export interface RecapMobileFeedProps {
  summary: RecapSummary;
  slides: readonly RecapStorySlideId[];
  reducedMotion: boolean;
  isMuted: boolean;
  beatProgress: number;
  playlistSavedState: 'idle' | 'saving' | 'saved' | 'error';
  exportBusy: 'vertical' | 'wide' | null;
  onActiveSlideChange: (slideId: RecapStorySlideId, index: number) => void;
  onScrollProgressChange: (progress: number) => void;
  onToggleMute: () => void;
  onClose: () => void;
  onSaveTopPlaylist: () => Promise<void>;
  onExportPng: (format: 'vertical' | 'wide', action: 'download' | 'share') => Promise<void>;
  onQuizAnswered?: (correct: boolean) => void;
}

function formatMonthDayEs(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
}

/**
 * Experiencia móvil 9:16 tipo TikTok:
 * scroll-snap vertical hacia abajo, interfaz ultraminimalista (solo Mute y Cerrar)
 * y la flecha hacia abajo "Desliza" exclusivamente en la primera pantalla (Intro).
 */
export const RecapMobileFeed: React.FC<RecapMobileFeedProps> = ({
  summary,
  slides,
  reducedMotion,
  isMuted,
  beatProgress,
  playlistSavedState,
  exportBusy,
  onActiveSlideChange,
  onScrollProgressChange,
  onToggleMute,
  onClose,
  onSaveTopPlaylist,
  onExportPng,
  onQuizAnswered,
}) => {
  const feedRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Map<RecapStorySlideId, HTMLElement>>(new Map());
  const ratioMapRef = useRef<Map<RecapStorySlideId, number>>(new Map());
  const activeIdxRef = useRef<number>(0);

  const [quizChoiceKey, setQuizChoiceKey] = useState<string | null>(null);

  const registerSection = useCallback(
    (id: RecapStorySlideId) => (el: HTMLElement | null) => {
      if (el) sectionRefs.current.set(id, el);
      else sectionRefs.current.delete(id);
    },
    []
  );

  const scrollToSlideIndex = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, idx));
      const slideId = slides[clamped];
      if (!slideId) return;
      const el = sectionRefs.current.get(slideId);
      el?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    },
    [slides, reducedMotion]
  );

  useEffect(() => {
    const feedEl = feedRef.current;
    if (!feedEl) return;

    const onScroll = () => {
      const maxScroll = Math.max(1, feedEl.scrollHeight - feedEl.clientHeight);
      onScrollProgressChange(Math.max(0, Math.min(1, feedEl.scrollTop / maxScroll)));
    };
    feedEl.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.recapSection as
            | RecapStorySlideId
            | undefined;
          if (!id) continue;
          ratioMapRef.current.set(id, entry.intersectionRatio);
        }

        let bestId: RecapStorySlideId | null = null;
        let bestRatio = 0;
        for (const id of slides) {
          const r = ratioMapRef.current.get(id) ?? 0;
          if (r > bestRatio) {
            bestRatio = r;
            bestId = id;
          }
        }
        if (bestId && bestRatio >= 0.45) {
          const idx = slides.indexOf(bestId);
          if (idx >= 0 && idx !== activeIdxRef.current) {
            activeIdxRef.current = idx;
            onActiveSlideChange(bestId, idx);
          }
        }
      },
      { root: feedEl, threshold: [0.35, 0.58, 0.8] }
    );

    for (const id of slides) {
      const el = sectionRefs.current.get(id);
      if (el) observer.observe(el);
    }

    return () => {
      feedEl.removeEventListener('scroll', onScroll);
      observer.disconnect();
    };
  }, [slides, onActiveSlideChange, onScrollProgressChange]);

  const topTrack = summary.topTracks[0] ?? null;
  const topArtist = summary.topArtists[0] ?? null;
  const hoursText = formatRecapExactHours(summary.totalHoursExact);
  const timelineSvgPath = useMemo(() => {
    const entries = summary.timeline;
    if (entries.length < 2) return 'M 10 110 C 90 95, 180 40, 290 60 S 360 35, 390 45';
    const maxMin = Math.max(1, ...entries.map((e) => e.minutes));
    const w = 380;
    const h = 100;
    const stepX = w / Math.max(1, entries.length - 1);
    return entries
      .map((entry, idx) => {
        const x = 10 + idx * stepX;
        const y = 115 - (entry.minutes / maxMin) * h;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [summary.timeline]);

  return (
    <div
      data-testid="recap-stage-vertical"
      className="relative h-[100dvh] w-full overflow-hidden text-white"
    >
      {/* HUD ultraminimalista: solo Mute + Cerrar (sin barras de historias ni texto extra) */}
      <div className="pointer-events-none fixed top-4 right-4 z-40 flex items-center gap-2">
        <button
          type="button"
          data-testid="recap-mute-btn"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Activar audio' : 'Silenciar audio'}
          className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white/90 backdrop-blur-md active:scale-95"
        >
          {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          data-testid="recap-close-btn"
          onClick={onClose}
          aria-label="Cerrar Recap"
          className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white/90 backdrop-blur-md active:scale-95"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Feed vertical TikTok */}
      <div
        ref={feedRef}
        data-testid="recap-mobile-tiktok-feed"
        className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden snap-y snap-mandatory"
      >
        {slides.map((slideId, slideIndex) => {
          const isIntro = slideIndex === 0 && slideId === 'intro';

          if (slideId === 'intro') {
            return (
              <section
                key="intro"
                ref={registerSection('intro')}
                data-recap-section="intro"
                data-testid="recap-screen-intro"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center overflow-hidden px-6 text-center"
              >
                <Recap2026Logo variant="hero" yearLabel={summary.periodLabel} />

                {/* ÚNICA flecha "Desliza" exclusiva de la pantalla Intro */}
                {isIntro && (
                  <button
                    type="button"
                    data-testid="recap-mobile-desliza-cue"
                    onClick={() => scrollToSlideIndex(1)}
                    className="absolute bottom-8 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5 text-white/80"
                  >
                    <span className="font-mono text-[11px] font-bold tracking-[0.22em] uppercase">
                      Desliza
                    </span>
                    <motion.span
                      animate={reducedMotion ? undefined : { y: [0, 5, 0] }}
                      transition={
                        reducedMotion
                          ? undefined
                          : { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/[0.06] backdrop-blur-md"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </motion.span>
                  </button>
                )}
              </section>
            );
          }

          if (slideId === 'first-track' && summary.firstTrack) {
            const ft = summary.firstTrack;
            return (
              <section
                key="first-track"
                ref={registerSection('first-track')}
                data-recap-section="first-track"
                data-testid="recap-screen-first-track"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-6 text-center"
              >
                <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                  Primera chispa · {formatMonthDayEs(ft.playedAt) || summary.periodLabel}
                </p>
                <div className="mt-6">
                  <RecapHoverCover
                    trackId={ft.trackId}
                    src={ft.thumbnailUrl}
                    title={ft.title}
                    sizeClass="w-56 h-56"
                    roundedClass="rounded-[22px]"
                    reducedMotion={reducedMotion}
                  />
                </div>
                <h2 className="pm-recap-hero-font mt-6 max-w-xs text-3xl font-black leading-tight text-white">
                  {ft.title}
                </h2>
                <p className="mt-1.5 text-base font-medium text-white/65">{ft.artist}</p>
              </section>
            );
          }

          if (slideId === 'minutes') {
            return (
              <section
                key="minutes"
                ref={registerSection('minutes')}
                data-recap-section="minutes"
                data-testid="recap-screen-minutes"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-6 text-center"
              >
                <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                  Tiempo de escucha
                </p>
                <p className="pm-recap-hero-font mt-3 text-[4.5rem] font-black leading-none tracking-[-0.04em] text-white">
                  {summary.totalMinutesFormatted}
                </p>
                <p className="pm-recap-display-font mt-2 text-lg font-bold text-white/70">
                  minutos reales en pMusic
                </p>
                <div className="mt-8 flex items-center gap-6 border-t border-white/15 pt-5">
                  {hoursText && (
                    <div>
                      <p className="font-mono text-[10px] tracking-[0.14em] text-white/50 uppercase">
                        Horas
                      </p>
                      <p className="pm-recap-hero-font text-xl font-black text-white">{hoursText}</p>
                    </div>
                  )}
                  <div>
                    <p className="font-mono text-[10px] tracking-[0.14em] text-white/50 uppercase">
                      Escuchas
                    </p>
                    <p className="pm-recap-hero-font text-xl font-black text-white">
                      {summary.totalPlays.toLocaleString('es-ES')}
                    </p>
                  </div>
                  {summary.longestStreakDays > 0 && (
                    <div>
                      <p className="font-mono text-[10px] tracking-[0.14em] text-white/50 uppercase">
                        Racha
                      </p>
                      <p className="pm-recap-hero-font text-xl font-black text-white">
                        {summary.longestStreakDays}d
                      </p>
                    </div>
                  )}
                </div>
              </section>
            );
          }

          if (slideId === 'genres' && summary.hasClassifiedGenres) {
            return (
              <section
                key="genres"
                ref={registerSection('genres')}
                data-recap-section="genres"
                data-testid="recap-screen-genres"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-6 text-center"
              >
                <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                  Tus géneros · {summary.uniqueGenres}
                </p>
                <div className="mt-7 space-y-2.5">
                  {summary.topGenres.slice(0, 5).map((g, idx) => (
                    <p
                      key={`mob-g-${g.genre}`}
                      className={`pm-recap-hero-font font-black tracking-tight ${
                        idx === 0
                          ? 'text-4xl text-white'
                          : idx === 1
                            ? 'text-3xl text-white/75'
                            : 'text-2xl text-white/45'
                      }`}
                    >
                      {g.genre}
                    </p>
                  ))}
                </div>
              </section>
            );
          }

          if (slideId === 'quiz' && summary.quizGuessTopTrack) {
            const quiz = summary.quizGuessTopTrack;
            return (
              <section
                key="quiz"
                ref={registerSection('quiz')}
                data-recap-section="quiz"
                data-testid="recap-screen-quiz"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-6 text-center"
              >
                <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                  Adivina tu #1
                </p>
                <h2 className="pm-recap-hero-font mt-2 text-2xl font-black text-white">
                  ¿Qué tema dominó tu año?
                </h2>
                <div className="mt-6 grid w-full max-w-xs grid-cols-2 gap-3">
                  {quiz.options.map((opt) => {
                    const isRight = opt.key === quiz.correctKey;
                    const picked = quizChoiceKey === opt.key;
                    const reveal = quizChoiceKey !== null;
                    return (
                      <button
                        key={`mq-${opt.key}`}
                        type="button"
                        onClick={() => {
                          if (quizChoiceKey) return;
                          setQuizChoiceKey(opt.key);
                          onQuizAnswered?.(isRight);
                        }}
                        className={`flex flex-col items-center rounded-[18px] border p-2.5 text-center transition ${
                          reveal
                            ? isRight
                              ? 'border-white/75 bg-white/[0.14]'
                              : picked
                                ? 'border-rose-400/50 bg-rose-500/15 opacity-75'
                                : 'border-white/10 bg-white/[0.02] opacity-40'
                            : 'border-white/12 bg-white/[0.04] active:scale-95'
                        }`}
                      >
                        <RecapHoverCover
                          trackId={opt.key}
                          src={opt.thumbnailUrl}
                          title={opt.title}
                          sizeClass="w-24 h-24"
                          roundedClass="rounded-[12px]"
                          reducedMotion={reducedMotion}
                        />
                        <p className="mt-2 w-full truncate text-xs font-bold text-white">
                          {opt.title}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          }

          if (slideId === 'top-track' && topTrack) {
            return (
              <section
                key="top-track"
                ref={registerSection('top-track')}
                data-recap-section="top-track"
                data-testid="recap-screen-top-track"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-6 text-center"
              >
                <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                  Tu canción #1
                </p>
                <div className="mt-5">
                  <RecapHoverCover
                    trackId={topTrack.key}
                    src={topTrack.thumbnailUrl}
                    title={topTrack.title}
                    sizeClass="w-60 h-60"
                    roundedClass="rounded-[24px]"
                    reducedMotion={reducedMotion}
                    priorityBadge="#1"
                  />
                </div>
                <h2 className="pm-recap-hero-font mt-6 max-w-xs text-3xl font-black leading-tight text-white">
                  {topTrack.title}
                </h2>
                {topTrack.subtitle && (
                  <p className="mt-1 text-base font-medium text-white/70">{topTrack.subtitle}</p>
                )}
                <p className="mt-4 font-mono text-xs text-white/60">
                  {topTrack.plays} reproducciones ·{' '}
                  {formatRecapExactDuration(
                    topTrack.exactMinutes,
                    topTrack.minutes,
                    topTrack.durationSec
                  )}
                </p>
                <div className="mt-4 flex h-5 items-end gap-1" aria-hidden="true">
                  {[0.4, 0.85, 0.55, 0.95, 0.65].map((b, i) => (
                    <span
                      key={`mspec-${i}`}
                      className="w-1 rounded-full bg-white/75"
                      style={{ height: `${Math.round((0.3 + b * (0.4 + beatProgress * 0.6)) * 100)}%` }}
                    />
                  ))}
                </div>
              </section>
            );
          }

          if (slideId === 'top-tracks') {
            return (
              <section
                key="top-tracks"
                ref={registerSection('top-tracks')}
                data-recap-section="top-tracks"
                data-testid="recap-screen-top-tracks"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-6"
              >
                <div className="w-full max-w-xs">
                  <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                    Top 5 Canciones
                  </p>
                  <ol className="mt-5 divide-y divide-white/10">
                    {summary.topTracks.slice(0, 5).map((tr, idx) => (
                      <li
                        key={`mtt-${tr.key}-${idx}`}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="flex min-w-0 items-baseline gap-3">
                          <span className="font-mono text-xs font-bold text-white/40">
                            0{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-base font-extrabold text-white">{tr.title}</p>
                            {tr.subtitle && (
                              <p className="truncate text-xs text-white/55">{tr.subtitle}</p>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-white/55">
                          {tr.plays}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>
            );
          }

          if (slideId === 'top-artist' && topArtist) {
            return (
              <section
                key="top-artist"
                ref={registerSection('top-artist')}
                data-recap-section="top-artist"
                data-testid="recap-screen-top-artist"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-6 text-center"
              >
                <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                  Artista #1
                </p>
                <div className="mt-6">
                  <RecapHoverCover
                    trackId={topArtist.key}
                    src={topArtist.thumbnailUrl}
                    title={topArtist.title}
                    sizeClass="w-56 h-56"
                    shape="circle"
                    reducedMotion={reducedMotion}
                    priorityBadge="#1"
                  />
                </div>
                <h2 className="pm-recap-hero-font mt-6 max-w-xs text-4xl font-black leading-tight text-white">
                  {topArtist.title}
                </h2>
                <p className="mt-2 font-mono text-xs text-white/60">
                  {topArtist.plays} reproducciones ·{' '}
                  {formatRecapExactDuration(topArtist.exactMinutes, topArtist.minutes)}
                </p>
              </section>
            );
          }

          if (slideId === 'top-artists') {
            return (
              <section
                key="top-artists"
                ref={registerSection('top-artists')}
                data-recap-section="top-artists"
                data-testid="recap-screen-top-artists"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-6"
              >
                <div className="w-full max-w-xs">
                  <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                    Top 5 Artistas
                  </p>
                  <ol className="mt-5 divide-y divide-white/10">
                    {summary.topArtists.slice(0, 5).map((ar, idx) => (
                      <li
                        key={`mta-${ar.key}-${idx}`}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="font-mono text-xs font-bold text-white/40">
                            0{idx + 1}
                          </span>
                          <p className="truncate text-base font-extrabold text-white">{ar.title}</p>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-white/55">
                          {formatRecapExactDuration(ar.exactMinutes, ar.minutes)}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>
            );
          }

          if (slideId === 'top-albums' && summary.hasEnoughAlbums) {
            return (
              <section
                key="top-albums"
                ref={registerSection('top-albums')}
                data-recap-section="top-albums"
                data-testid="recap-screen-top-albums"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-6 text-center"
              >
                <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                  Álbumes favoritos
                </p>
                <div className="mt-6 grid w-full max-w-xs grid-cols-2 gap-4">
                  {summary.topAlbums.slice(0, 4).map((alb, idx) => (
                    <div key={`malb-${alb.key}-${idx}`} className="flex flex-col items-center">
                      <RecapHoverCover
                        trackId={alb.key}
                        src={alb.thumbnailUrl}
                        title={alb.title}
                        sizeClass="w-32 h-32"
                        roundedClass="rounded-[14px]"
                        reducedMotion={reducedMotion}
                        priorityBadge={`#${idx + 1}`}
                      />
                      <p className="mt-2 w-full truncate text-xs font-bold text-white">
                        {alb.title}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          if (slideId === 'timeline-habits') {
            return (
              <section
                key="timeline-habits"
                ref={registerSection('timeline-habits')}
                data-recap-section="timeline-habits"
                data-testid="recap-screen-timeline-habits"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-6 text-center"
              >
                <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                  Tu ritmo
                </p>
                <h2 className="pm-recap-hero-font mt-2 text-2xl font-black text-white">
                  {summary.habits.peakSlot} · {String(summary.habits.peakHour).padStart(2, '0')}:00
                </h2>
                <svg viewBox="0 0 400 130" className="mt-6 h-32 w-full max-w-xs" aria-hidden="true">
                  <path
                    d={timelineSvgPath}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
                <p className="mt-4 text-sm font-medium text-white/65">
                  Día favorito: <span className="text-white">{summary.habits.peakDayName}</span>
                </p>
              </section>
            );
          }

          if (slideId === 'personality' && summary.personality) {
            const p = summary.personality;
            return (
              <section
                key="personality"
                ref={registerSection('personality')}
                data-recap-section="personality"
                data-testid="recap-screen-personality"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-6 text-center"
              >
                <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                  Arquetipo musical
                </p>
                <h2 className="pm-recap-hero-font mt-3 max-w-xs text-3xl font-black leading-tight text-white">
                  {p.title}
                </h2>
                <p className="mt-3 max-w-xs text-sm font-medium leading-relaxed text-white/70">
                  {p.subtitle}
                </p>
                <p className="mt-4 max-w-xs text-xs text-white/45">{p.reasonText}</p>
              </section>
            );
          }

          if (slideId === 'playlist-cta') {
            return (
              <section
                key="playlist-cta"
                ref={registerSection('playlist-cta')}
                data-recap-section="playlist-cta"
                data-testid="recap-screen-playlist-cta"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-6 text-center"
              >
                <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-white/55 uppercase">
                  Tu selección {summary.periodLabel}
                </p>
                <h2 className="pm-recap-hero-font mt-3 max-w-xs text-3xl font-black leading-tight text-white">
                  Guarda tu banda sonora
                </h2>
                <button
                  type="button"
                  data-testid="recap-save-playlist-btn"
                  onClick={() => void onSaveTopPlaylist()}
                  disabled={playlistSavedState === 'saving' || playlistSavedState === 'saved'}
                  className="mt-7 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-xs font-bold text-[#050507] disabled:opacity-65"
                >
                  {playlistSavedState === 'saved' ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>Playlist guardada</span>
                    </>
                  ) : (
                    <>
                      <ListMusic className="h-4 w-4" />
                      <span>
                        {playlistSavedState === 'saving'
                          ? 'Guardando…'
                          : `Guardar pMusic Recap ${summary.periodLabel}`}
                      </span>
                    </>
                  )}
                </button>
              </section>
            );
          }

          if (slideId === 'final-card') {
            return (
              <section
                key="final-card"
                ref={registerSection('final-card')}
                data-recap-section="final-card"
                data-testid="recap-screen-final-card"
                className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always flex-col items-center justify-center px-5 py-12"
              >
                <RecapFinalCard summary={summary} layout="vertical" reducedMotion={reducedMotion} />

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    data-testid="recap-export-vertical-btn"
                    disabled={exportBusy !== null}
                    onClick={() => void onExportPng('vertical', 'download')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#050507] disabled:opacity-55"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{exportBusy === 'vertical' ? 'Generando…' : 'Guardar 1080×1920'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="recap-share-btn"
                    disabled={exportBusy !== null}
                    onClick={() => void onExportPng('vertical', 'share')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.08] px-4 py-2 text-xs font-semibold text-white disabled:opacity-55"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Compartir</span>
                  </button>
                  <button
                    type="button"
                    data-testid="recap-replay-btn"
                    onClick={() => scrollToSlideIndex(0)}
                    aria-label="Volver al inicio"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 text-white/75"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </section>
            );
          }

          return null;
        })}
      </div>
    </div>
  );
};
