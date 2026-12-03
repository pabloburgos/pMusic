import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import {
  Check,
  ChevronDown,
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

gsap.registerPlugin(ScrollTrigger);

export interface RecapDesktopScrollProps {
  summary: RecapSummary;
  slides: readonly RecapStorySlideId[];
  reducedMotion: boolean;
  isMuted: boolean;
  beatProgress: number;
  playlistSavedState: 'idle' | 'saving' | 'saved' | 'error';
  exportBusy: 'vertical' | 'wide' | null;
  onActiveSlideChange: (slideId: RecapStorySlideId, index: number) => void;
  onScrollProgressChange?: (progress: number) => void;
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

export const RecapDesktopScroll: React.FC<RecapDesktopScrollProps> = React.memo(({
  summary,
  slides,
  reducedMotion,
  isMuted,
  beatProgress,
  playlistSavedState,
  exportBusy,
  onActiveSlideChange,
  onToggleMute,
  onClose,
  onSaveTopPlaylist,
  onExportPng,
  onQuizAnswered,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const sectionRefs = useRef<Map<RecapStorySlideId, HTMLElement>>(new Map());
  const ratioMapRef = useRef<Map<RecapStorySlideId, number>>(new Map());
  const activeIdxRef = useRef<number>(0);

  const [quizChoiceKey, setQuizChoiceKey] = useState<string | null>(null);

  const registerSection = useCallback(
    (id: RecapStorySlideId) => (el: HTMLElement | null) => {
      if (el) {
        sectionRefs.current.set(id, el);
      } else {
        sectionRefs.current.delete(id);
      }
    },
    []
  );

  // Smooth navigation helper (uses Lenis when active, fallback native)
  const scrollToSlideIndex = useCallback(
    (targetIdx: number) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, targetIdx));
      const slideId = slides[clamped];
      if (!slideId) return;
      const targetEl = sectionRefs.current.get(slideId);
      if (!targetEl) return;

      if (lenisRef.current && !reducedMotion) {
        lenisRef.current.scrollTo(targetEl, { duration: 1.05 });
      } else {
        targetEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
      }
    },
    [slides, reducedMotion]
  );

  const handleReplayToTop = useCallback(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;
    if (lenisRef.current && !reducedMotion) {
      lenisRef.current.scrollTo(0, { duration: 1.25 });
    } else {
      scrollEl.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }, [reducedMotion]);

  // ArrowUp / ArrowDown / PageUp / PageDown keyboard section stepping
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === 'ArrowRight') {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') {
          e.preventDefault();
          scrollToSlideIndex(activeIdxRef.current + 1);
        }
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'ArrowLeft') {
        if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault();
          scrollToSlideIndex(activeIdxRef.current - 1);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [scrollToSlideIndex]);

  // Lenis + GSAP ScrollTrigger choreography
  useEffect(() => {
    const scrollEl = scrollRef.current;
    const contentEl = contentRef.current;
    if (!scrollEl || !contentEl) return;

    const updateProgressFromScrollTop = () => {
      const bar = progressBarRef.current;
      if (!bar) return;
      const maxScroll = Math.max(1, scrollEl.scrollHeight - scrollEl.clientHeight);
      const ratio = Math.max(0, Math.min(1, scrollEl.scrollTop / maxScroll));
      bar.style.transform = `scaleX(${ratio})`;
    };

    scrollEl.addEventListener('scroll', updateProgressFromScrollTop, { passive: true });
    updateProgressFromScrollTop();

    if (reducedMotion) {
      return () => {
        scrollEl.removeEventListener('scroll', updateProgressFromScrollTop);
      };
    }

    const lenis = new Lenis({
      wrapper: scrollEl,
      content: contentEl,
      eventsTarget: scrollEl,
      smoothWheel: true,
      lerp: 0.12,
      autoRaf: false,
    });
    lenisRef.current = lenis;

    const onLenisScroll = () => {
      ScrollTrigger.update();
      updateProgressFromScrollTop();
    };
    lenis.on('scroll', onLenisScroll);

    const tickerFn = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tickerFn);
    gsap.ticker.lagSmoothing(0);

    const ctx = gsap.context(() => {
      // Parallax vertical elements across sections
      gsap.utils.toArray<HTMLElement>('[data-parallax-speed]').forEach((el) => {
        const speed = Number(el.dataset.parallaxSpeed ?? '0');
        if (!Number.isFinite(speed) || speed === 0) return;
        const triggerSection = el.closest<HTMLElement>('[data-recap-section]') ?? el;
        gsap.fromTo(
          el,
          { yPercent: -speed * 0.45 },
          {
            yPercent: speed * 0.65,
            ease: 'none',
            scrollTrigger: {
              trigger: triggerSection,
              scroller: scrollEl,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.9,
            },
          }
        );
      });

      // Horizontal clip-path reveal on First Track
      gsap.utils.toArray<HTMLElement>('[data-scrub="wipe"]').forEach((el) => {
        const triggerSection = el.closest<HTMLElement>('[data-recap-section]') ?? el;
        gsap.fromTo(
          el,
          { clipPath: 'inset(0% 100% 0% 0% round 22px)', opacity: 0.5 },
          {
            clipPath: 'inset(0% 0% 0% 0% round 22px)',
            opacity: 1,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: triggerSection,
              scroller: scrollEl,
              start: 'top 78%',
              end: 'center 52%',
              scrub: 0.85,
            },
          }
        );
      });

      // Opposite marquee bands for Genres / Playlist CTA
      gsap.utils.toArray<HTMLElement>('[data-scrub="band-left"]').forEach((el) => {
        const triggerSection = el.closest<HTMLElement>('[data-recap-section]') ?? el;
        gsap.fromTo(
          el,
          { xPercent: 8 },
          {
            xPercent: -10,
            ease: 'none',
            scrollTrigger: {
              trigger: triggerSection,
              scroller: scrollEl,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.95,
            },
          }
        );
      });

      gsap.utils.toArray<HTMLElement>('[data-scrub="band-right"]').forEach((el) => {
        const triggerSection = el.closest<HTMLElement>('[data-recap-section]') ?? el;
        gsap.fromTo(
          el,
          { xPercent: -10 },
          {
            xPercent: 8,
            ease: 'none',
            scrollTrigger: {
              trigger: triggerSection,
              scroller: scrollEl,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.95,
            },
          }
        );
      });

      // Lateral watermark drift on Top Artist
      gsap.utils.toArray<HTMLElement>('[data-scrub="drift-x"]').forEach((el) => {
        const triggerSection = el.closest<HTMLElement>('[data-recap-section]') ?? el;
        gsap.fromTo(
          el,
          { xPercent: -6 },
          {
            xPercent: 6,
            ease: 'none',
            scrollTrigger: {
              trigger: triggerSection,
              scroller: scrollEl,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 1.0,
            },
          }
        );
      });

      // Fanned album cards straighten cleanly
      gsap.utils.toArray<HTMLElement>('[data-fan-angle]').forEach((el) => {
        const angle = Number(el.dataset.fanAngle ?? '0');
        const triggerSection = el.closest<HTMLElement>('[data-recap-section]') ?? el;
        gsap.fromTo(
          el,
          { rotation: angle, y: 24, opacity: 0.72 },
          {
            rotation: 0,
            y: 0,
            opacity: 1,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: triggerSection,
              scroller: scrollEl,
              start: 'top 76%',
              end: 'center 48%',
              scrub: 0.85,
            },
          }
        );
      });

      // SVG curve draw on Timeline & Habits
      gsap.utils.toArray<SVGPathElement>('[data-scrub-draw]').forEach((pathEl) => {
        const totalLen = pathEl.getTotalLength ? pathEl.getTotalLength() : 900;
        const triggerSection = pathEl.closest<HTMLElement>('[data-recap-section]') ?? pathEl;
        gsap.fromTo(
          pathEl,
          { strokeDasharray: totalLen, strokeDashoffset: totalLen },
          {
            strokeDashoffset: 0,
            ease: 'none',
            scrollTrigger: {
              trigger: triggerSection,
              scroller: scrollEl,
              start: 'top 75%',
              end: 'center 42%',
              scrub: 0.9,
            },
          }
        );
      });

      // Slim personality index bars fill smoothly on scroll
      gsap.utils.toArray<HTMLElement>('[data-scrub-bar]').forEach((barEl) => {
        const targetRatio = Math.max(0.06, Math.min(1, Number(barEl.dataset.scrubBar ?? '1')));
        const triggerSection = barEl.closest<HTMLElement>('[data-recap-section]') ?? barEl;
        gsap.fromTo(
          barEl,
          { scaleX: 0 },
          {
            scaleX: targetRatio,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: triggerSection,
              scroller: scrollEl,
              start: 'top 76%',
              end: 'center 48%',
              scrub: 0.8,
            },
          }
        );
      });
    }, contentRef);

    ScrollTrigger.refresh();

    return () => {
      scrollEl.removeEventListener('scroll', updateProgressFromScrollTop);
      ctx.revert();
      lenis.off('scroll', onLenisScroll);
      gsap.ticker.remove(tickerFn);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [reducedMotion, slides]);

  // IntersectionObserver for active section detection (backdrop cover + audio preview)
  useEffect(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;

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
        if (bestId && bestRatio >= 0.25) {
          const idx = slides.indexOf(bestId);
          if (idx >= 0 && idx !== activeIdxRef.current) {
            activeIdxRef.current = idx;
            onActiveSlideChange(bestId, idx);
          }
        }
      },
      {
        root: scrollEl,
        threshold: [0.15, 0.35, 0.55, 0.75],
      }
    );

    for (const slideId of slides) {
      const el = sectionRefs.current.get(slideId);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [slides, onActiveSlideChange]);

  const floatingIntroCovers = useMemo(() => {
    const pool = [...summary.topTracks, ...summary.topAlbums].filter((i) => i.thumbnailUrl);
    return pool.slice(0, 4);
  }, [summary.topTracks, summary.topAlbums]);

  const timelineSvgPath = useMemo(() => {
    const entries = summary.timeline;
    if (entries.length < 2) return 'M 10 140 C 160 110, 320 40, 520 75 S 780 30, 890 50';
    const maxMin = Math.max(1, ...entries.map((e) => e.minutes));
    const w = 880;
    const h = 150;
    const stepX = w / Math.max(1, entries.length - 1);
    return entries
      .map((entry, idx) => {
        const x = 10 + idx * stepX;
        const y = 160 - (entry.minutes / maxMin) * h;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [summary.timeline]);

  const hoursText = formatRecapExactHours(summary.totalHoursExact);
  const topTrack = summary.topTracks[0] ?? null;
  const topArtist = summary.topArtists[0] ?? null;

  return (
    <div
      data-testid="recap-desktop-scroll-root"
      className="relative h-full w-full overflow-hidden text-white"
    >
      {/* Ultra-minimalist fixed HUD */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40">
        {/* Top 2px scroll progress hairline */}
        <div className="h-[2px] w-full bg-white/10">
          <div
            ref={progressBarRef}
            data-testid="recap-desktop-progress-bar"
            className="h-full origin-left bg-white/85 will-change-transform"
            style={{ transform: 'scaleX(0)' }}
          />
        </div>

        <div className="flex items-center justify-between px-7 pt-5">
          <div className="pointer-events-auto">
            <Recap2026Logo variant="compact" yearLabel={summary.periodLabel} />
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              data-testid="recap-mute-btn"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Activar audio' : 'Silenciar audio'}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/85 backdrop-blur-md transition hover:border-white/30 hover:bg-black/75"
            >
              {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              data-testid="recap-close-btn"
              onClick={onClose}
              aria-label="Cerrar Recap"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/85 backdrop-blur-md transition hover:border-white/30 hover:bg-black/75"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Contenedor Lenis scrollable */}
      <div
        ref={scrollRef}
        data-testid="recap-stage-wide"
        className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden"
      >
        <div ref={contentRef} className="relative w-full">
          {slides.map((slideId) => {
            if (slideId === 'intro') {
              const positions = [
                'left-[7%] top-[22%]',
                'right-[8%] top-[19%]',
                'left-[12%] bottom-[17%]',
                'right-[11%] bottom-[16%]',
              ];
              const speeds = [-22, 16, 20, -18];
              return (
                <section
                  key="intro"
                  ref={registerSection('intro')}
                  data-recap-section="intro"
                  data-testid="recap-screen-intro"
                  className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden px-12"
                >
                  {floatingIntroCovers.map((item, i) => (
                    <div
                      key={`intro-float-${item.key}-${i}`}
                      data-parallax-speed={speeds[i] ?? 12}
                      className={`pointer-events-auto absolute hidden md:block ${positions[i] ?? ''}`}
                    >
                      <RecapHoverCover
                        trackId={item.key}
                        src={item.thumbnailUrl}
                        title={item.title}
                        sizeClass={i % 2 === 0 ? 'w-32 h-32 lg:w-40 lg:h-40' : 'w-28 h-28 lg:w-34 lg:h-34'}
                        roundedClass="rounded-[18px]"
                        reducedMotion={reducedMotion}
                        className="opacity-75"
                      />
                    </div>
                  ))}

                  <div className="relative z-10 flex flex-col items-center text-center">
                    <Recap2026Logo variant="hero" yearLabel={summary.periodLabel} />
                    <p className="mt-5 max-w-md text-base font-medium tracking-wide text-white/65">
                      {summary.startedFromLabel
                        ? `${summary.startedFromLabel.charAt(0).toUpperCase()}${summary.startedFromLabel.slice(1)}. Cada canción que dejó huella.`
                        : 'Todo lo que sonó en tu año, bajo los focos de pMusic.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => scrollToSlideIndex(1)}
                    className="absolute bottom-8 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1.5 text-white/60 transition hover:text-white"
                  >
                    <span className="font-mono text-[10px] font-semibold tracking-[0.22em] uppercase">
                      Desliza hacia abajo
                    </span>
                    <ChevronDown className="h-5 w-5 animate-bounce" />
                  </button>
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
                  className="relative flex min-h-[100dvh] w-full items-center justify-center px-12 py-24"
                >
                  <div className="mx-auto grid w-full max-w-5xl grid-cols-[auto_1fr] items-center gap-14">
                    <div data-scrub="wipe" className="overflow-hidden rounded-[22px]">
                      <RecapHoverCover
                        trackId={ft.trackId}
                        src={ft.thumbnailUrl}
                        title={ft.title}
                        subtitle={ft.artist}
                        sizeClass="w-72 h-72 lg:w-84 lg:h-84"
                        roundedClass="rounded-[22px]"
                        reducedMotion={reducedMotion}
                      />
                    </div>
                    <div data-parallax-speed="-10" className="min-w-0 space-y-4">
                      <p className="font-mono text-xs font-semibold tracking-[0.2em] text-white/55 uppercase">
                        Primera chispa · {formatMonthDayEs(ft.playedAt) || summary.periodLabel}
                      </p>
                      <h2 className="pm-recap-hero-font text-[clamp(2.4rem,4.8vw,4.5rem)] font-black leading-[0.98] tracking-tight text-white">
                        {ft.title}
                      </h2>
                      <p className="text-xl font-semibold text-white/70">{ft.artist}</p>
                      <div className="h-px w-24 bg-white/20" />
                      <p className="max-w-md text-sm leading-relaxed text-white/55">
                        El primer acorde con el que arrancó este capítulo en pMusic.
                      </p>
                    </div>
                  </div>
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
                  className="relative flex min-h-[100dvh] w-full items-center justify-center px-12 py-24"
                >
                  <div className="mx-auto grid w-full max-w-5xl grid-cols-[1.2fr_0.8fr] items-center gap-14">
                    <div data-parallax-speed="-12" className="min-w-0">
                      <p className="font-mono text-xs font-semibold tracking-[0.22em] text-white/55 uppercase">
                        Tiempo total de escucha
                      </p>
                      <div className="pm-recap-hero-font mt-3 text-[clamp(4.4rem,10vw,8.6rem)] font-black leading-[0.88] tracking-[-0.04em] text-white">
                        {summary.totalMinutesFormatted}
                      </div>
                      <p className="mt-2 pm-recap-display-font text-2xl font-bold text-white/75">
                        minutos reales en pMusic
                      </p>
                    </div>

                    <div
                      data-parallax-speed="14"
                      className="space-y-6 border-l border-white/15 pl-8"
                    >
                      {hoursText && (
                        <div>
                          <p className="font-mono text-[11px] tracking-[0.16em] text-white/50 uppercase">
                            Equivalente
                          </p>
                          <p className="pm-recap-hero-font text-3xl font-black text-white">
                            {hoursText}
                          </p>
                        </div>
                      )}
                      <div>
                        <p className="font-mono text-[11px] tracking-[0.16em] text-white/50 uppercase">
                          Reproducciones
                        </p>
                        <p className="pm-recap-hero-font text-3xl font-black text-white">
                          {summary.totalPlays.toLocaleString('es-ES')}
                        </p>
                      </div>
                      {summary.activeDays > 0 && (
                        <div>
                          <p className="font-mono text-[11px] tracking-[0.16em] text-white/50 uppercase">
                            Días con música · Mejor racha
                          </p>
                          <p className="pm-recap-hero-font text-3xl font-black text-white">
                            {summary.activeDays}{' '}
                            <span className="text-lg font-bold text-white/60">
                              / {summary.longestStreakDays} d seguidos
                            </span>
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              );
            }

            if (slideId === 'genres' && summary.hasClassifiedGenres) {
              const firstBand = summary.topGenres.slice(0, 4);
              const secondBand = [...summary.topGenres.slice(0, 5)].reverse();
              return (
                <section
                  key="genres"
                  ref={registerSection('genres')}
                  data-recap-section="genres"
                  data-testid="recap-screen-genres"
                  className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden px-12 py-24"
                >
                  <p className="font-mono text-xs font-semibold tracking-[0.22em] text-white/55 uppercase">
                    Tu mapa sonoro · {summary.uniqueGenres} géneros
                  </p>

                  <div className="mt-10 w-full space-y-5">
                    <div
                      data-scrub="band-left"
                      className="flex items-baseline justify-center gap-10 whitespace-nowrap"
                    >
                      {firstBand.map((g, idx) => (
                        <span
                          key={`g1-${g.genre}`}
                          className={`pm-recap-hero-font font-black tracking-tight ${
                            idx === 0
                              ? 'text-[clamp(2.8rem,6vw,5.4rem)] text-white'
                              : 'text-[clamp(2rem,4.4vw,3.8rem)] text-white/55'
                          }`}
                        >
                          {g.genre}
                        </span>
                      ))}
                    </div>

                    <div
                      data-scrub="band-right"
                      className="flex items-baseline justify-center gap-10 whitespace-nowrap"
                    >
                      {secondBand.map((g) => (
                        <span
                          key={`g2-${g.genre}`}
                          className="pm-recap-display-font text-[clamp(1.6rem,3.6vw,3.1rem)] font-bold tracking-tight text-white/40"
                        >
                          {g.genre} · {Math.round(g.percent)}%
                        </span>
                      ))}
                    </div>
                  </div>
                </section>
              );
            }

            if (slideId === 'quiz' && summary.quizGuessTopTrack) {
              const quiz = summary.quizGuessTopTrack;
              const answeredCorrect = quizChoiceKey === quiz.correctKey;
              return (
                <section
                  key="quiz"
                  ref={registerSection('quiz')}
                  data-recap-section="quiz"
                  data-testid="recap-screen-quiz"
                  className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center px-12 py-24"
                >
                  <p className="font-mono text-xs font-semibold tracking-[0.22em] text-white/55 uppercase">
                    Antes de descubrir tu podio
                  </p>
                  <h2 className="pm-recap-hero-font mt-3 text-center text-[clamp(2.2rem,4.5vw,3.9rem)] font-black tracking-tight text-white">
                    ¿Cuál fue tu canción #1?
                  </h2>

                  <div
                    className={`mt-10 grid w-full gap-5 ${
                      quiz.options.length === 3
                        ? 'max-w-3xl grid-cols-1 sm:grid-cols-3'
                        : 'max-w-4xl grid-cols-2 lg:grid-cols-4'
                    }`}
                  >
                    {quiz.options.map((opt) => {
                      const picked = quizChoiceKey === opt.key;
                      const isRight = opt.key === quiz.correctKey;
                      const revealState = quizChoiceKey !== null;
                      return (
                        <button
                          key={`quiz-opt-${opt.key}`}
                          type="button"
                          onClick={() => {
                            if (quizChoiceKey) return;
                            setQuizChoiceKey(opt.key);
                            onQuizAnswered?.(isRight);
                          }}
                          className={`group flex flex-col items-center rounded-[22px] border p-3.5 text-center transition ${
                            revealState
                              ? isRight
                                ? 'border-white/75 bg-white/[0.12]'
                                : picked
                                  ? 'border-rose-400/50 bg-rose-500/10 opacity-75'
                                  : 'border-white/10 bg-white/[0.02] opacity-40'
                              : 'border-white/12 bg-white/[0.03] hover:border-white/35 hover:bg-white/[0.08]'
                          }`}
                        >
                          <RecapHoverCover
                            trackId={opt.key}
                            src={opt.thumbnailUrl}
                            title={opt.title}
                            sizeClass="w-36 h-36"
                            roundedClass="rounded-[16px]"
                            reducedMotion={reducedMotion}
                          />
                          <p className="mt-3 w-full truncate text-sm font-bold text-white">
                            {opt.title}
                          </p>
                          {opt.subtitle && (
                            <p className="w-full truncate text-xs text-white/55">{opt.subtitle}</p>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {quizChoiceKey && (
                    <p className="mt-6 text-sm font-semibold text-white/80">
                      {answeredCorrect
                        ? 'Clavado. Sigue bajando para verla bajo el foco principal.'
                        : 'Casi. Tu verdadera número 1 te espera justo abajo.'}
                    </p>
                  )}
                </section>
              );
            }

            if (slideId === 'top-track' && topTrack) {
              const barHeights = [0.42, 0.78, 0.56, 0.94, 0.68, 0.88, 0.48];
              return (
                <section
                  key="top-track"
                  ref={registerSection('top-track')}
                  data-recap-section="top-track"
                  data-testid="recap-screen-top-track"
                  className="relative h-[168vh] w-full"
                >
                  <div className="sticky top-0 flex h-[100dvh] w-full items-center justify-center px-12">
                    <div className="mx-auto grid w-full max-w-5xl grid-cols-[auto_1fr] items-center gap-16">
                      <div className="relative">
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute -inset-8 rounded-full opacity-60 blur-3xl"
                          style={{
                            background:
                              'radial-gradient(circle, rgba(255,255,255,0.22) 0%, transparent 72%)',
                          }}
                        />
                        <RecapHoverCover
                          trackId={topTrack.key}
                          src={topTrack.thumbnailUrl}
                          title={topTrack.title}
                          subtitle={topTrack.subtitle}
                          sizeClass="w-80 h-80 lg:w-96 lg:h-96"
                          roundedClass="rounded-[26px]"
                          reducedMotion={reducedMotion}
                          priorityBadge="CANCIÓN #1"
                        />
                      </div>

                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold tracking-[0.22em] text-white/55 uppercase">
                          Tu canción más escuchada
                        </p>
                        <h2 className="pm-recap-hero-font mt-3 text-[clamp(2.6rem,5.2vw,5rem)] font-black leading-[0.94] tracking-tight text-white">
                          {topTrack.title}
                        </h2>
                        {topTrack.subtitle && (
                          <p className="mt-2 text-2xl font-semibold text-white/75">
                            {topTrack.subtitle}
                          </p>
                        )}

                        <div className="mt-8 flex items-baseline gap-10 border-t border-white/15 pt-6">
                          <div>
                            <p className="pm-recap-hero-font text-4xl font-black text-white">
                              {topTrack.plays.toLocaleString('es-ES')}
                            </p>
                            <p className="font-mono text-[11px] tracking-[0.16em] text-white/50 uppercase">
                              reproducciones
                            </p>
                          </div>
                          <div>
                            <p className="pm-recap-hero-font text-4xl font-black text-white">
                              {formatRecapExactDuration(
                                topTrack.exactMinutes,
                                topTrack.minutes,
                                topTrack.durationSec
                              )}
                            </p>
                            <p className="font-mono text-[11px] tracking-[0.16em] text-white/50 uppercase">
                              de escucha real
                            </p>
                          </div>
                        </div>

                        {/* Barras espectrales mínimas (CSS-composited para 0 re-renders en escritorio) */}
                        <div className="mt-7 flex h-7 items-end gap-1.5" aria-hidden="true">
                          {barHeights.map((base, idx) => (
                            <span
                              key={`spec-${idx}`}
                              className={`w-1.5 rounded-full bg-white/70 transition-all duration-300 ${
                                !reducedMotion && !isMuted ? 'animate-pulse' : ''
                              }`}
                              style={{
                                height: `${Math.round(
                                  (0.28 + base * (0.45 + beatProgress * 0.55)) * 100
                                )}%`,
                                animationDelay: `${idx * 110}ms`,
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            if (slideId === 'top-tracks') {
              const list = summary.topTracks.slice(0, 5);
              return (
                <section
                  key="top-tracks"
                  ref={registerSection('top-tracks')}
                  data-recap-section="top-tracks"
                  data-testid="recap-screen-top-tracks"
                  className="relative flex min-h-[100dvh] w-full items-center justify-center px-12 py-24"
                >
                  <div className="mx-auto grid w-full max-w-5xl grid-cols-[0.8fr_1.2fr] items-center gap-14">
                    <div data-parallax-speed="-16" className="grid grid-cols-2 gap-4">
                      {list.slice(0, 4).map((tr, i) => (
                        <div
                          key={`tt-cov-${tr.key}`}
                          className={i % 2 === 1 ? 'translate-y-6' : ''}
                        >
                          <RecapHoverCover
                            trackId={tr.key}
                            src={tr.thumbnailUrl}
                            title={tr.title}
                            sizeClass="w-full aspect-square"
                            roundedClass="rounded-[18px]"
                            reducedMotion={reducedMotion}
                            priorityBadge={`#${i + 1}`}
                          />
                        </div>
                      ))}
                    </div>

                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold tracking-[0.22em] text-white/55 uppercase">
                        Top 5 Canciones
                      </p>
                      <ol className="mt-6 divide-y divide-white/10">
                        {list.map((tr, idx) => (
                          <li
                            key={`tt-row-${tr.key}-${idx}`}
                            className="flex items-center justify-between gap-4 py-3.5"
                          >
                            <div className="flex min-w-0 items-baseline gap-4">
                              <span className="font-mono text-sm font-bold text-white/40">
                                0{idx + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-lg font-extrabold text-white">
                                  {tr.title}
                                </p>
                                {tr.subtitle && (
                                  <p className="truncate text-xs text-white/55">{tr.subtitle}</p>
                                )}
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-xs text-white/60">
                              {tr.plays} {tr.plays === 1 ? 'vez' : 'veces'}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>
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
                  className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden px-12 py-24 text-center"
                >
                  <div
                    data-scrub="drift-x"
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 whitespace-nowrap text-center pm-recap-hero-font text-[clamp(5.5rem,16vw,13rem)] font-black tracking-[-0.04em] text-white/[0.04] select-none"
                  >
                    {topArtist.title}
                  </div>

                  <div className="relative z-10 flex flex-col items-center">
                    <RecapHoverCover
                      trackId={topArtist.key}
                      src={topArtist.thumbnailUrl}
                      title={topArtist.title}
                      sizeClass="w-72 h-72 lg:w-84 lg:h-84"
                      shape="circle"
                      reducedMotion={reducedMotion}
                      priorityBadge="ARTISTA #1"
                    />
                    <p className="mt-7 font-mono text-xs font-semibold tracking-[0.22em] text-white/55 uppercase">
                      Artista más escuchado
                    </p>
                    <h2 className="pm-recap-hero-font mt-2 text-[clamp(2.8rem,5.5vw,4.8rem)] font-black leading-[0.96] tracking-tight text-white">
                      {topArtist.title}
                    </h2>
                    <p className="mt-3 text-base font-medium text-white/65">
                      {topArtist.plays.toLocaleString('es-ES')} reproducciones ·{' '}
                      {formatRecapExactDuration(topArtist.exactMinutes, topArtist.minutes)}
                    </p>
                  </div>
                </section>
              );
            }

            if (slideId === 'top-artists') {
              const list = summary.topArtists.slice(0, 5);
              return (
                <section
                  key="top-artists"
                  ref={registerSection('top-artists')}
                  data-recap-section="top-artists"
                  data-testid="recap-screen-top-artists"
                  className="relative flex min-h-[100dvh] w-full items-center justify-center px-12 py-24"
                >
                  <div className="mx-auto grid w-full max-w-5xl grid-cols-[1fr_1fr] items-center gap-14">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold tracking-[0.22em] text-white/55 uppercase">
                        Top 5 Artistas
                      </p>
                      <ol className="mt-6 divide-y divide-white/10">
                        {list.map((ar, idx) => (
                          <li
                            key={`ta-row-${ar.key}-${idx}`}
                            className="flex items-center justify-between gap-4 py-3.5"
                          >
                            <div className="flex min-w-0 items-baseline gap-4">
                              <span className="font-mono text-sm font-bold text-white/40">
                                0{idx + 1}
                              </span>
                              <p className="truncate text-xl font-extrabold text-white">
                                {ar.title}
                              </p>
                            </div>
                            <span className="shrink-0 font-mono text-xs text-white/60">
                              {formatRecapExactDuration(ar.exactMinutes, ar.minutes)}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-5">
                      {list.map((ar, idx) => (
                        <div
                          key={`ta-av-${ar.key}-${idx}`}
                          data-parallax-speed={idx % 2 === 0 ? -12 : 14}
                        >
                          <RecapHoverCover
                            trackId={ar.key}
                            src={ar.thumbnailUrl}
                            title={ar.title}
                            sizeClass={idx === 0 ? 'w-36 h-36' : 'w-28 h-28'}
                            shape="circle"
                            reducedMotion={reducedMotion}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              );
            }

            if (slideId === 'top-albums' && summary.hasEnoughAlbums) {
              const albums = summary.topAlbums.slice(0, 4);
              const angles = [-8, -3, 3, 8];
              return (
                <section
                  key="top-albums"
                  ref={registerSection('top-albums')}
                  data-recap-section="top-albums"
                  data-testid="recap-screen-top-albums"
                  className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center px-12 py-24"
                >
                  <p className="font-mono text-xs font-semibold tracking-[0.22em] text-white/55 uppercase">
                    Álbumes en repetición
                  </p>
                  <h2 className="pm-recap-hero-font mt-3 text-[clamp(2.2rem,4vw,3.5rem)] font-black tracking-tight text-white">
                    Los mundos donde más te quedaste
                  </h2>

                  <div className="mt-12 grid w-full max-w-5xl grid-cols-2 gap-6 lg:grid-cols-4">
                    {albums.map((alb, idx) => (
                      <div
                        key={`alb-${alb.key}-${idx}`}
                        data-fan-angle={angles[idx] ?? 0}
                        className="flex flex-col items-center text-center"
                      >
                        <RecapHoverCover
                          trackId={alb.key}
                          src={alb.thumbnailUrl}
                          title={alb.title}
                          subtitle={alb.subtitle}
                          sizeClass="w-44 h-44 lg:w-48 lg:h-48"
                          roundedClass="rounded-[18px]"
                          reducedMotion={reducedMotion}
                          priorityBadge={`#${idx + 1}`}
                        />
                        <p className="mt-3.5 w-full truncate text-sm font-bold text-white">
                          {alb.title}
                        </p>
                        {alb.subtitle && (
                          <p className="w-full truncate text-xs text-white/55">{alb.subtitle}</p>
                        )}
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
                  className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center px-12 py-24"
                >
                  <div className="mx-auto w-full max-w-5xl">
                    <p className="font-mono text-xs font-semibold tracking-[0.22em] text-white/55 uppercase">
                      Evolución y hábitos
                    </p>
                    <h2 className="pm-recap-hero-font mt-2 text-[clamp(2.2rem,4vw,3.6rem)] font-black tracking-tight text-white">
                      Tu ritmo durante {summary.periodLabel}
                    </h2>

                    <div className="mt-10 w-full">
                      <svg
                        viewBox="0 0 900 180"
                        className="h-44 w-full overflow-visible"
                        aria-hidden="true"
                      >
                        <path
                          d={timelineSvgPath}
                          fill="none"
                          stroke="rgba(255,255,255,0.14)"
                          strokeWidth="3"
                        />
                        <path
                          data-scrub-draw
                          d={timelineSvgPath}
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth="3.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>

                    <div className="mt-8 grid grid-cols-3 gap-8 border-t border-white/15 pt-6">
                      <div>
                        <p className="font-mono text-[11px] tracking-[0.16em] text-white/50 uppercase">
                          Momento pico
                        </p>
                        <p className="pm-recap-hero-font mt-1 text-2xl font-black text-white">
                          {summary.habits.peakSlot} ·{' '}
                          {String(summary.habits.peakHour).padStart(2, '0')}:00
                        </p>
                      </div>
                      <div>
                        <p className="font-mono text-[11px] tracking-[0.16em] text-white/50 uppercase">
                          Día favorito
                        </p>
                        <p className="pm-recap-hero-font mt-1 text-2xl font-black text-white">
                          {summary.habits.peakDayName}
                        </p>
                      </div>
                      <div>
                        <p className="font-mono text-[11px] tracking-[0.16em] text-white/50 uppercase">
                          Mes más intenso
                        </p>
                        <p className="pm-recap-hero-font mt-1 text-2xl font-black text-white">
                          {summary.peakTimelineEntry?.label || summary.periodLabel}
                        </p>
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            if (slideId === 'personality' && summary.personality) {
              const p = summary.personality;
              const indices = [
                { label: 'Lealtad', val: p.indices.loyalty },
                { label: 'Descubrimiento', val: p.indices.discovery },
                { label: 'Nocturnidad', val: p.indices.nightOwl },
                { label: 'Completismo', val: p.indices.completist },
                { label: 'Constancia', val: p.indices.streakPower },
              ];
              return (
                <section
                  key="personality"
                  ref={registerSection('personality')}
                  data-recap-section="personality"
                  data-testid="recap-screen-personality"
                  className="relative flex min-h-[100dvh] w-full items-center justify-center px-12 py-24"
                >
                  <div className="mx-auto grid w-full max-w-5xl grid-cols-[1.15fr_0.85fr] items-center gap-14">
                    <div>
                      <p className="font-mono text-xs font-semibold tracking-[0.22em] text-white/55 uppercase">
                        Arquetipo musical
                      </p>
                      <h2 className="pm-recap-hero-font mt-3 text-[clamp(2.4rem,4.6vw,4.3rem)] font-black leading-[0.98] tracking-tight text-white">
                        {p.title}
                      </h2>
                      <p className="mt-4 text-lg font-medium leading-relaxed text-white/70">
                        {p.subtitle}
                      </p>
                      <p className="mt-3 text-sm text-white/50">{p.reasonText}</p>
                    </div>

                    <div className="space-y-4 border-l border-white/15 pl-8">
                      {indices.map((idxItem) => (
                        <div key={`pers-${idxItem.label}`}>
                          <div className="flex items-center justify-between text-xs font-medium text-white/75">
                            <span>{idxItem.label}</span>
                            <span className="font-mono">{Math.round(idxItem.val * 100)}%</span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              data-scrub-bar={idxItem.val}
                              className="h-full origin-left rounded-full bg-white/85"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              );
            }

            if (slideId === 'playlist-cta') {
              const stripA = summary.topTracks.slice(0, 6);
              const stripB = [...summary.topTracks.slice(0, 6)].reverse();
              return (
                <section
                  key="playlist-cta"
                  ref={registerSection('playlist-cta')}
                  data-recap-section="playlist-cta"
                  data-testid="recap-screen-playlist-cta"
                  className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden px-12 py-24 text-center"
                >
                  {stripA.length > 0 && (
                    <div
                      data-scrub="band-left"
                      className="pointer-events-none mb-10 flex items-center gap-4 opacity-50"
                    >
                      {stripA.map((t, i) => (
                        <RecapHoverCover
                          key={`pl-a-${t.key}-${i}`}
                          trackId={t.key}
                          src={t.thumbnailUrl}
                          title={t.title}
                          sizeClass="w-24 h-24"
                          roundedClass="rounded-[14px]"
                          reducedMotion={reducedMotion}
                        />
                      ))}
                    </div>
                  )}

                  <p className="font-mono text-xs font-semibold tracking-[0.22em] text-white/55 uppercase">
                    Tu selección {summary.periodLabel}
                  </p>
                  <h2 className="pm-recap-hero-font mt-3 max-w-2xl text-[clamp(2.2rem,4.5vw,3.9rem)] font-black leading-[1] tracking-tight text-white">
                    Guarda tu banda sonora en pMusic
                  </h2>
                  <div className="mt-7">
                    <button
                      type="button"
                      data-testid="recap-save-playlist-btn"
                      onClick={() => void onSaveTopPlaylist()}
                      disabled={playlistSavedState === 'saving' || playlistSavedState === 'saved'}
                      className="inline-flex items-center gap-2.5 rounded-full bg-white px-7 py-3.5 text-sm font-bold text-[#050507] transition hover:bg-white/90 disabled:opacity-65"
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
                  </div>

                  {stripB.length > 0 && (
                    <div
                      data-scrub="band-right"
                      className="pointer-events-none mt-10 flex items-center gap-4 opacity-45"
                    >
                      {stripB.map((t, i) => (
                        <RecapHoverCover
                          key={`pl-b-${t.key}-${i}`}
                          trackId={t.key}
                          src={t.thumbnailUrl}
                          title={t.title}
                          sizeClass="w-24 h-24"
                          roundedClass="rounded-[14px]"
                          reducedMotion={reducedMotion}
                        />
                      ))}
                    </div>
                  )}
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
                  className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center px-12 py-24"
                >
                  <RecapFinalCard summary={summary} layout="wide" reducedMotion={reducedMotion} />

                  <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      data-testid="recap-export-wide-btn"
                      disabled={exportBusy !== null}
                      onClick={() => void onExportPng('wide', 'download')}
                      className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-[#050507] transition hover:bg-white/90 disabled:opacity-55"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>
                        {exportBusy === 'wide' ? 'Generando…' : 'Descargar 1920×1080'}
                      </span>
                    </button>
                    <button
                      type="button"
                      data-testid="recap-export-vertical-btn"
                      disabled={exportBusy !== null}
                      onClick={() => void onExportPng('vertical', 'download')}
                      className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.06] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-white/[0.12] disabled:opacity-55"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>
                        {exportBusy === 'vertical' ? 'Generando…' : 'Descargar 1080×1920'}
                      </span>
                    </button>
                    <button
                      type="button"
                      data-testid="recap-share-btn"
                      disabled={exportBusy !== null}
                      onClick={() => void onExportPng('wide', 'share')}
                      className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.06] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-white/[0.12] disabled:opacity-55"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Compartir</span>
                    </button>
                    <button
                      type="button"
                      data-testid="recap-replay-btn"
                      onClick={handleReplayToTop}
                      className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-transparent px-4 py-2.5 text-xs font-semibold text-white/75 transition hover:border-white/30 hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Volver al inicio</span>
                    </button>
                  </div>
                </section>
              );
            }

            return null;
          })}
        </div>
      </div>
    </div>
  );
});
RecapDesktopScroll.displayName = 'RecapDesktopScroll';
