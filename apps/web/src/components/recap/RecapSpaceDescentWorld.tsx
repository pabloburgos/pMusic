import React, { useEffect, useMemo, useRef } from 'react';
import type { RecapSlideId } from '../../lib/recap-stats.ts';

export interface RecapSpaceDescentWorldProps {
  slides: readonly RecapSlideId[];
  sectionHeight: number;
  scrollRatioRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  isDesktop: boolean;
}

export interface RecapOrganicRibbonProps {
  slides: readonly RecapSlideId[];
  sectionHeight: number;
  scrollRatioRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}

const BIOME_ORDER: readonly RecapSlideId[] = [
  'intro',
  'minutes',
  'genres',
  'top-track',
  'top-tracks',
  'top-artist',
  'top-artists',
  'top-albums',
  'final-card',
];

const BIOME_GRADIENTS: Record<RecapSlideId, string> = {
  intro: 'linear-gradient(180deg, #030510 0%, #090d24 52%, #131236 100%)',
  minutes: 'linear-gradient(180deg, #06091c 0%, #10153a 50%, #1e184b 100%)',
  genres: 'linear-gradient(180deg, #0b1030 0%, #181c4d 48%, #2a215e 100%)',
  'top-track': 'linear-gradient(180deg, #0c1438 0%, #182352 52%, #243063 100%)',
  'top-tracks': 'linear-gradient(180deg, #08182e 0%, #0e2a45 48%, #163a54 100%)',
  'top-artist': 'linear-gradient(180deg, #1b3d6d 0%, #3b6ca8 48%, #77a8d8 100%)',
  'top-artists': 'linear-gradient(180deg, #2d1f4f 0%, #8a3b5c 45%, #e87a54 82%, #f6b26b 100%)',
  'top-albums': 'linear-gradient(180deg, #1b1d3d 0%, #3a2e5c 46%, #68466b 78%, #232b42 100%)',
  'final-card': 'linear-gradient(180deg, #08121f 0%, #0b2429 52%, #071918 100%)',
};

const STARS_FAR = [
  { x: 6, y: 8, r: 1.3, o: 0.75, phase: 0.2 },
  { x: 14, y: 22, r: 1.0, o: 0.55, phase: 1.4 },
  { x: 23, y: 12, r: 1.6, o: 0.85, phase: 2.1 },
  { x: 31, y: 34, r: 1.1, o: 0.6, phase: 0.9 },
  { x: 42, y: 15, r: 1.4, o: 0.7, phase: 3.1 },
  { x: 54, y: 9, r: 1.8, o: 0.9, phase: 4.0 },
  { x: 63, y: 27, r: 1.1, o: 0.5, phase: 1.9 },
  { x: 74, y: 14, r: 1.5, o: 0.8, phase: 2.8 },
  { x: 83, y: 31, r: 1.2, o: 0.65, phase: 0.5 },
  { x: 91, y: 11, r: 1.7, o: 0.85, phase: 3.7 },
  { x: 11, y: 48, r: 1.2, o: 0.6, phase: 2.4 },
  { x: 27, y: 56, r: 1.5, o: 0.75, phase: 1.1 },
  { x: 48, y: 44, r: 1.1, o: 0.55, phase: 4.4 },
  { x: 68, y: 52, r: 1.6, o: 0.8, phase: 0.7 },
  { x: 86, y: 46, r: 1.3, o: 0.65, phase: 3.3 },
  { x: 18, y: 74, r: 1.4, o: 0.7, phase: 1.8 },
  { x: 39, y: 69, r: 1.0, o: 0.5, phase: 2.9 },
  { x: 61, y: 78, r: 1.5, o: 0.75, phase: 4.2 },
  { x: 79, y: 66, r: 1.2, o: 0.6, phase: 0.4 },
  { x: 93, y: 73, r: 1.4, o: 0.7, phase: 3.5 },
] as const;

const METEORS = [
  { x: 18, y: 12, len: 135, speed: 1.1, delay: 0.0, hue: '#7dd3fc' },
  { x: 52, y: 8, len: 175, speed: 1.35, delay: 0.35, hue: '#c4b5fd' },
  { x: 78, y: 18, len: 150, speed: 0.95, delay: 0.65, hue: '#67e8f9' },
  { x: 34, y: 36, len: 120, speed: 1.25, delay: 0.2, hue: '#f9a8d4' },
  { x: 86, y: 42, len: 165, speed: 1.05, delay: 0.8, hue: '#93c5fd' },
  { x: 12, y: 54, len: 130, speed: 1.15, delay: 0.5, hue: '#a5f3fc' },
] as const;

const FIREFLIES = [
  { x: 12, y: 82, r: 2.2, phase: 0.3 },
  { x: 24, y: 77, r: 1.8, phase: 1.7 },
  { x: 36, y: 86, r: 2.5, phase: 2.9 },
  { x: 51, y: 79, r: 2.0, phase: 0.8 },
  { x: 64, y: 84, r: 2.4, phase: 3.6 },
  { x: 77, y: 76, r: 1.9, phase: 2.1 },
  { x: 88, y: 83, r: 2.3, phase: 4.4 },
] as const;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function getBiomeWeight(ratio: number, center: number, radius: number): number {
  const dist = Math.abs(ratio - center);
  if (dist >= radius) return 0;
  const t = 1 - dist / radius;
  return t * t * (3 - 2 * t);
}

export const RecapSpaceDescentWorld: React.FC<RecapSpaceDescentWorldProps> = ({
  slides,
  sectionHeight,
  scrollRatioRef,
  reducedMotion,
  isDesktop,
}) => {
  const skyRefs = useRef<Record<RecapSlideId, HTMLDivElement | null>>({
    intro: null,
    minutes: null,
    genres: null,
    'top-track': null,
    'top-tracks': null,
    'top-artist': null,
    'top-artists': null,
    'top-albums': null,
    'final-card': null,
  });

  const starfieldRef = useRef<HTMLDivElement | null>(null);
  const planetLayerRef = useRef<HTMLDivElement | null>(null);
  const meteorLayerRef = useRef<HTMLDivElement | null>(null);
  const meteorRefs = useRef<Array<HTMLDivElement | null>>([]);
  const rocketLayerRef = useRef<HTMLDivElement | null>(null);
  const rocketShipRef = useRef<HTMLDivElement | null>(null);
  const rocketFlameRef = useRef<SVGGElement | null>(null);
  const satelliteRef = useRef<HTMLDivElement | null>(null);
  const moonLayerRef = useRef<HTMLDivElement | null>(null);
  const auroraLayerRef = useRef<HTMLDivElement | null>(null);
  const auroraRibbonARef = useRef<SVGPathElement | null>(null);
  const auroraRibbonBRef = useRef<SVGPathElement | null>(null);
  const cloudsLayerRef = useRef<HTMLDivElement | null>(null);
  const cloudsBackRef = useRef<HTMLDivElement | null>(null);
  const cloudsFrontRef = useRef<HTMLDivElement | null>(null);
  const sunsetLayerRef = useRef<HTMLDivElement | null>(null);
  const balloonARef = useRef<HTMLDivElement | null>(null);
  const balloonBRef = useRef<HTMLDivElement | null>(null);
  const balloonCRef = useRef<HTMLDivElement | null>(null);
  const mountainLayerRef = useRef<HTMLDivElement | null>(null);
  const mountainBackRef = useRef<HTMLDivElement | null>(null);
  const mountainMidRef = useRef<HTMLDivElement | null>(null);
  const mountainFrontRef = useRef<HTMLDivElement | null>(null);
  const earthLayerRef = useRef<HTMLDivElement | null>(null);

  const biomeCenters = useMemo(() => {
    const map: Record<RecapSlideId, number> = {
      intro: 0,
      minutes: 0.125,
      genres: 0.25,
      'top-track': 0.375,
      'top-tracks': 0.5,
      'top-artist': 0.625,
      'top-artists': 0.75,
      'top-albums': 0.875,
      'final-card': 1,
    };
    const denom = Math.max(1, slides.length - 1);
    slides.forEach((id, idx) => {
      map[id] = idx / denom;
    });
    return map;
  }, [slides]);

  useEffect(() => {
    let rafId = 0;
    const step = 1 / Math.max(1, slides.length - 1);
    const spread = Math.max(0.19, step * 1.45);
    const parallaxScale = isDesktop ? 1 : 0.55;
    const heightScale = Math.max(0.75, Math.min(1.4, sectionHeight / 900));

    const renderFrame = (now: number) => {
      const ratio = clamp01(scrollRatioRef.current);
      const t = reducedMotion ? 0 : now * 0.001;

      // 1. Crossfade sky gradients smoothly
      for (const id of BIOME_ORDER) {
        const el = skyRefs.current[id];
        if (!el) continue;
        const w = getBiomeWeight(ratio, biomeCenters[id], spread * 1.15);
        el.style.opacity = w.toFixed(4);
      }

      // 2. Deep Space starfield (visible from space through stratosphere)
      if (starfieldRef.current) {
        const starOpacity = clamp01(1 - Math.max(0, (ratio - 0.45) / 0.22));
        const starY = -ratio * 160 * parallaxScale * heightScale;
        starfieldRef.current.style.opacity = starOpacity.toFixed(4);
        starfieldRef.current.style.transform = `translate3d(0, ${starY.toFixed(1)}px, 0)`;
      }

      // 3. Intro: Ringed Planet & Nebula
      if (planetLayerRef.current) {
        const w = getBiomeWeight(ratio, biomeCenters.intro, spread * 1.35);
        const dy = (biomeCenters.intro - ratio) * 420 * parallaxScale;
        const floatY = reducedMotion ? 0 : Math.sin(t * 0.7) * 8;
        planetLayerRef.current.style.opacity = w.toFixed(4);
        planetLayerRef.current.style.transform = `translate3d(0, ${(dy + floatY).toFixed(1)}px, 0)`;
      }

      // 4. Minutes: Meteor Shower
      if (meteorLayerRef.current) {
        const w = getBiomeWeight(ratio, biomeCenters.minutes, spread * 1.3);
        const dy = (biomeCenters.minutes - ratio) * 340 * parallaxScale;
        meteorLayerRef.current.style.opacity = w.toFixed(4);
        meteorLayerRef.current.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;

        if (w > 0.01) {
          for (let i = 0; i < METEORS.length; i += 1) {
            const mEl = meteorRefs.current[i];
            const m = METEORS[i];
            if (!mEl || !m) continue;
            const cycle = reducedMotion ? 0.35 : (t * 0.28 * m.speed + m.delay) % 1;
            const travel = (cycle - 0.2) * 360;
            const fade =
              reducedMotion
                ? 0.85
                : cycle < 0.15
                  ? cycle / 0.15
                  : cycle > 0.78
                    ? Math.max(0, (1 - cycle) / 0.22)
                    : 1;
            mEl.style.opacity = fade.toFixed(3);
            mEl.style.transform = `translate3d(${(-travel).toFixed(1)}px, ${(travel * 0.62).toFixed(1)}px, 0) rotate(-32deg)`;
          }
        }
      }

      // 5. Genres: Retro Rocket & Orbiting Satellite
      if (rocketLayerRef.current) {
        const w = getBiomeWeight(ratio, biomeCenters.genres, spread * 1.35);
        const local = (ratio - biomeCenters.genres) / Math.max(0.08, spread);
        rocketLayerRef.current.style.opacity = w.toFixed(4);
        if (rocketShipRef.current && w > 0.01) {
          const rx = local * 260 * parallaxScale;
          const ry = -local * 130 * parallaxScale + (reducedMotion ? 0 : Math.sin(t * 2.2) * 6);
          const rot = 28 + (reducedMotion ? 0 : Math.sin(t * 1.6) * 2.5);
          rocketShipRef.current.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`;
        }
        if (rocketFlameRef.current && !reducedMotion && w > 0.01) {
          const pulse = 0.88 + Math.sin(t * 18) * 0.14;
          rocketFlameRef.current.style.transform = `scale(${pulse.toFixed(3)})`;
        }
        if (satelliteRef.current && w > 0.01) {
          const sx = -local * 150 * parallaxScale;
          const sy = local * 95 * parallaxScale + (reducedMotion ? 0 : Math.cos(t * 1.1) * 7);
          const srot = -14 + (reducedMotion ? 0 : Math.sin(t * 0.8) * 5);
          satelliteRef.current.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) rotate(${srot.toFixed(2)}deg)`;
        }
      }

      // 6. Top Track: Lunar Orbit
      if (moonLayerRef.current) {
        const w = getBiomeWeight(ratio, biomeCenters['top-track'], spread * 1.35);
        const dy = (biomeCenters['top-track'] - ratio) * 360 * parallaxScale;
        const floatY = reducedMotion ? 0 : Math.sin(t * 0.65) * 7;
        moonLayerRef.current.style.opacity = w.toFixed(4);
        moonLayerRef.current.style.transform = `translate3d(0, ${(dy + floatY).toFixed(1)}px, 0)`;
      }

      // 7. Top Tracks: Stratosphere Aurora Borealis
      if (auroraLayerRef.current) {
        const w = getBiomeWeight(ratio, biomeCenters['top-tracks'], spread * 1.4);
        const dy = (biomeCenters['top-tracks'] - ratio) * 240 * parallaxScale;
        auroraLayerRef.current.style.opacity = w.toFixed(4);
        auroraLayerRef.current.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
        if (!reducedMotion && w > 0.01) {
          const shiftA = Math.sin(t * 0.6) * 28;
          const shiftB = Math.cos(t * 0.45) * 34;
          if (auroraRibbonARef.current) {
            auroraRibbonARef.current.style.transform = `translate3d(${shiftA.toFixed(1)}px, 0, 0)`;
          }
          if (auroraRibbonBRef.current) {
            auroraRibbonBRef.current.style.transform = `translate3d(${shiftB.toFixed(1)}px, 0, 0)`;
          }
        }
      }

      // 8. Top Artist: High Clouds & Golden Sunbeams
      if (cloudsLayerRef.current) {
        const w = getBiomeWeight(ratio, biomeCenters['top-artist'], spread * 1.4);
        cloudsLayerRef.current.style.opacity = w.toFixed(4);
        const delta = biomeCenters['top-artist'] - ratio;
        if (cloudsBackRef.current && w > 0.01) {
          const yBack = delta * 200 * parallaxScale;
          const xDrift = reducedMotion ? 0 : Math.sin(t * 0.25) * 18;
          cloudsBackRef.current.style.transform = `translate3d(${xDrift.toFixed(1)}px, ${yBack.toFixed(1)}px, 0)`;
        }
        if (cloudsFrontRef.current && w > 0.01) {
          const yFront = delta * 420 * parallaxScale;
          const xDrift = reducedMotion ? 0 : Math.cos(t * 0.3) * 24;
          cloudsFrontRef.current.style.transform = `translate3d(${xDrift.toFixed(1)}px, ${yFront.toFixed(1)}px, 0)`;
        }
      }

      // 9. Top Artists: Sunset Sky & Hot-Air Balloons
      if (sunsetLayerRef.current) {
        const w = getBiomeWeight(ratio, biomeCenters['top-artists'], spread * 1.4);
        const delta = biomeCenters['top-artists'] - ratio;
        sunsetLayerRef.current.style.opacity = w.toFixed(4);
        if (w > 0.01) {
          if (balloonARef.current) {
            const y = delta * 260 * parallaxScale + (reducedMotion ? 0 : Math.sin(t * 0.9) * 10);
            balloonARef.current.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
          }
          if (balloonBRef.current) {
            const y = delta * 360 * parallaxScale + (reducedMotion ? 0 : Math.cos(t * 0.75 + 1) * 12);
            balloonBRef.current.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
          }
          if (balloonCRef.current) {
            const y = delta * 190 * parallaxScale + (reducedMotion ? 0 : Math.sin(t * 1.1 + 2) * 8);
            balloonCRef.current.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
          }
        }
      }

      // 10. Top Albums: Mountain Horizon
      if (mountainLayerRef.current) {
        const w = getBiomeWeight(ratio, biomeCenters['top-albums'], spread * 1.45);
        const delta = biomeCenters['top-albums'] - ratio;
        mountainLayerRef.current.style.opacity = w.toFixed(4);
        if (w > 0.01) {
          if (mountainBackRef.current) {
            mountainBackRef.current.style.transform = `translate3d(0, ${(delta * 120 * parallaxScale).toFixed(1)}px, 0)`;
          }
          if (mountainMidRef.current) {
            mountainMidRef.current.style.transform = `translate3d(0, ${(delta * 230 * parallaxScale).toFixed(1)}px, 0)`;
          }
          if (mountainFrontRef.current) {
            mountainFrontRef.current.style.transform = `translate3d(0, ${(delta * 350 * parallaxScale).toFixed(1)}px, 0)`;
          }
        }
      }

      // 11. Final Card: Earth Touchdown
      if (earthLayerRef.current) {
        const w = getBiomeWeight(ratio, biomeCenters['final-card'], spread * 1.45);
        const delta = Math.max(0, biomeCenters['final-card'] - ratio);
        earthLayerRef.current.style.opacity = w.toFixed(4);
        earthLayerRef.current.style.transform = `translate3d(0, ${(delta * 260 * parallaxScale).toFixed(1)}px, 0)`;
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [biomeCenters, isDesktop, reducedMotion, scrollRatioRef, sectionHeight, slides.length]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      style={{ backgroundColor: '#030510' }}
    >
      {/* Crossfading Biome Sky Gradients */}
      {BIOME_ORDER.map((id) => (
        <div
          key={id}
          ref={(el) => {
            skyRefs.current[id] = el;
          }}
          className="absolute inset-0 will-change-[opacity]"
          style={{
            background: BIOME_GRADIENTS[id],
            opacity: id === 'intro' ? 1 : 0,
          }}
        />
      ))}

      {/* Persistent Deep-Space Starfield */}
      <div
        ref={starfieldRef}
        className="absolute inset-0 will-change-transform"
      >
        <svg
          className="h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          {STARS_FAR.map((star, idx) => (
            <circle
              key={idx}
              cx={star.x}
              cy={star.y}
              r={star.r * 0.14}
              fill="#f8fafc"
              opacity={star.o}
            />
          ))}
        </svg>
      </div>

      {/* BIOME 1: Deep Space — Glossy Ringed Planet & Nebula */}
      <div
        ref={planetLayerRef}
        className="absolute inset-0 will-change-transform"
        style={{ opacity: 1 }}
      >
        {/* Nebula glows */}
        <div
          className="absolute -top-24 -left-24 h-[460px] w-[460px] rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(139,92,246,0.34) 0%, rgba(56,189,248,0.12) 48%, transparent 74%)',
          }}
        />
        <div
          className="absolute top-[22%] right-[-10%] h-[420px] w-[420px] rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(236,72,153,0.22) 0%, rgba(99,102,241,0.12) 52%, transparent 75%)',
          }}
        />
        {/* Stylized 3D Cartoon Ringed Planet */}
        <svg
          className="absolute top-[10%] right-[6%] h-[220px] w-[280px] sm:h-[270px] sm:w-[340px]"
          viewBox="0 0 340 270"
          fill="none"
        >
          <defs>
            <radialGradient id="planet-body" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#c4b5fd" />
              <stop offset="45%" stopColor="#7c3aed" />
              <stop offset="85%" stopColor="#312e81" />
              <stop offset="100%" stopColor="#1e1b4b" />
            </radialGradient>
            <linearGradient id="planet-ring" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.15" />
              <stop offset="28%" stopColor="#67e8f9" stopOpacity="0.85" />
              <stop offset="55%" stopColor="#f0abfc" stopOpacity="0.92" />
              <stop offset="85%" stopColor="#818cf8" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.1" />
            </linearGradient>
          </defs>
          {/* Back ring arc */}
          <ellipse
            cx="170"
            cy="135"
            rx="145"
            ry="34"
            transform="rotate(-16 170 135)"
            stroke="url(#planet-ring)"
            strokeWidth="16"
            opacity="0.55"
          />
          {/* Planet sphere */}
          <circle cx="170" cy="135" r="72" fill="url(#planet-body)" />
          {/* Glossy cartoon bands */}
          <path
            d="M104 124C135 110 205 106 236 118"
            stroke="#e9d5ff"
            strokeOpacity="0.32"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <path
            d="M108 152C142 142 198 140 232 149"
            stroke="#67e8f9"
            strokeOpacity="0.24"
            strokeWidth="7"
            strokeLinecap="round"
          />
          {/* Specular cartoon highlight */}
          <ellipse
            cx="144"
            cy="104"
            rx="22"
            ry="13"
            transform="rotate(-28 144 104)"
            fill="#ffffff"
            opacity="0.38"
          />
          {/* Front ring arc */}
          <path
            d="M32 174C88 192 224 156 308 96"
            stroke="url(#planet-ring)"
            strokeWidth="14"
            strokeLinecap="round"
            opacity="0.92"
          />
        </svg>
      </div>

      {/* BIOME 2: Upper Space — Cartoon Meteor Shower */}
      <div
        ref={meteorLayerRef}
        className="absolute inset-0 will-change-transform"
        style={{ opacity: 0 }}
      >
        {METEORS.map((m, idx) => (
          <div
            key={idx}
            ref={(el) => {
              meteorRefs.current[idx] = el;
            }}
            className="absolute will-change-transform"
            style={{
              left: `${m.x}%`,
              top: `${m.y}%`,
              width: `${m.len}px`,
              height: '6px',
            }}
          >
            <div
              className="h-full w-full rounded-full"
              style={{
                background: `linear-gradient(90deg, #ffffff 0%, ${m.hue} 28%, transparent 100%)`,
                boxShadow: `0 0 18px ${m.hue}`,
              }}
            />
            <div
              className="absolute -top-1 -left-1 h-3.5 w-3.5 rounded-full bg-white"
              style={{ boxShadow: `0 0 14px 3px ${m.hue}` }}
            />
          </div>
        ))}
      </div>

      {/* BIOME 3: Mid Orbit — Retro-Futuristic Cartoon Rocket & Satellite */}
      <div
        ref={rocketLayerRef}
        className="absolute inset-0 will-change-transform"
        style={{ opacity: 0 }}
      >
        {/* Cartoon Rocket */}
        <div
          ref={rocketShipRef}
          className="absolute top-[22%] left-[12%] will-change-transform"
        >
          <svg width="160" height="160" viewBox="0 0 160 160" fill="none">
            <defs>
              <linearGradient id="rocket-hull" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="55%" stopColor="#e2e8f0" />
                <stop offset="100%" stopColor="#94a3b8" />
              </linearGradient>
              <linearGradient id="rocket-nose" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fb7185" />
                <stop offset="100%" stopColor="#e11d48" />
              </linearGradient>
              <radialGradient id="rocket-window" cx="35%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#cffafe" />
                <stop offset="55%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </radialGradient>
            </defs>
            {/* Pulsing Thruster Flame */}
            <g ref={rocketFlameRef} style={{ transformOrigin: '80px 124px' }}>
              <path
                d="M68 118C68 136 74 152 80 156C86 152 92 136 92 118Z"
                fill="#fb923c"
                opacity="0.92"
              />
              <path
                d="M73 118C73 130 76 142 80 146C84 142 87 130 87 118Z"
                fill="#fef08a"
              />
            </g>
            {/* Left & Right Fins */}
            <path d="M56 88L38 114L58 110Z" fill="url(#rocket-nose)" />
            <path d="M104 88L122 114L102 110Z" fill="url(#rocket-nose)" />
            {/* Fuselage */}
            <path
              d="M80 18C62 40 54 68 56 108L66 118H94L104 108C106 68 98 40 80 18Z"
              fill="url(#rocket-hull)"
            />
            {/* Red Nosecone */}
            <path
              d="M80 18C71 29 64 42 61 54H99C96 42 89 29 80 18Z"
              fill="url(#rocket-nose)"
            />
            {/* Porthole */}
            <circle cx="80" cy="74" r="14" fill="#334155" />
            <circle cx="80" cy="74" r="10.5" fill="url(#rocket-window)" />
            <circle cx="76" cy="70" r="3" fill="#ffffff" opacity="0.8" />
            {/* Specular highlight */}
            <path
              d="M68 58C66 74 66 90 68 104"
              stroke="#ffffff"
              strokeWidth="4"
              strokeLinecap="round"
              opacity="0.65"
            />
          </svg>
        </div>

        {/* Orbiting Cartoon Satellite */}
        <div
          ref={satelliteRef}
          className="absolute top-[28%] right-[14%] will-change-transform"
        >
          <svg width="110" height="80" viewBox="0 0 110 80" fill="none">
            <rect x="6" y="28" width="32" height="22" rx="4" fill="#38bdf8" stroke="#bae6fd" strokeWidth="2" />
            <rect x="72" y="28" width="32" height="22" rx="4" fill="#38bdf8" stroke="#bae6fd" strokeWidth="2" />
            <rect x="40" y="22" width="30" height="34" rx="8" fill="#cbd5e1" stroke="#f8fafc" strokeWidth="2" />
            <circle cx="55" cy="39" r="6" fill="#6366f1" />
            <line x1="55" y1="22" x2="55" y2="10" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="55" cy="8" r="3.5" fill="#f43f5e" />
          </svg>
        </div>
      </div>

      {/* BIOME 4: Lunar Orbit — Glowing Cartoon Moon & Stardust Ring */}
      <div
        ref={moonLayerRef}
        className="absolute inset-0 will-change-transform"
        style={{ opacity: 0 }}
      >
        <div
          className="absolute top-[14%] left-[8%] h-[320px] w-[320px] rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(224,242,254,0.28) 0%, rgba(129,140,248,0.12) 55%, transparent 75%)',
          }}
        />
        <svg
          className="absolute top-[16%] left-[10%] h-[220px] w-[220px] sm:h-[260px] sm:w-[260px]"
          viewBox="0 0 260 260"
          fill="none"
        >
          <defs>
            <radialGradient id="lunar-sphere" cx="32%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#fefce8" />
              <stop offset="52%" stopColor="#e2e8f0" />
              <stop offset="100%" stopColor="#94a3b8" />
            </radialGradient>
          </defs>
          {/* Stardust orbit ring */}
          <ellipse
            cx="130"
            cy="130"
            rx="118"
            ry="32"
            transform="rotate(18 130 130)"
            stroke="#bae6fd"
            strokeOpacity="0.4"
            strokeWidth="2.5"
            strokeDasharray="6 10"
          />
          <circle cx="130" cy="130" r="78" fill="url(#lunar-sphere)" />
          {/* Cute stylized craters */}
          <circle cx="106" cy="108" r="14" fill="#cbd5e1" opacity="0.7" />
          <circle cx="152" cy="144" r="19" fill="#94a3b8" opacity="0.45" />
          <circle cx="144" cy="96" r="8" fill="#cbd5e1" opacity="0.65" />
          <circle cx="98" cy="154" r="10" fill="#94a3b8" opacity="0.4" />
          {/* Glossy highlight */}
          <ellipse
            cx="102"
            cy="92"
            rx="22"
            ry="11"
            transform="rotate(-32 102 92)"
            fill="#ffffff"
            opacity="0.55"
          />
        </svg>
      </div>

      {/* BIOME 5: Stratosphere — Flowing Aurora Borealis Ribbons */}
      <div
        ref={auroraLayerRef}
        className="absolute inset-0 will-change-transform"
        style={{ opacity: 0 }}
      >
        <svg
          className="h-full w-full opacity-85"
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          fill="none"
        >
          <defs>
            <linearGradient id="aurora-grad-a" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.0" />
              <stop offset="28%" stopColor="#34d399" stopOpacity="0.55" />
              <stop offset="60%" stopColor="#22d3ee" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#a855f7" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id="aurora-grad-b" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#a855f7" stopOpacity="0.0" />
              <stop offset="35%" stopColor="#818cf8" stopOpacity="0.45" />
              <stop offset="68%" stopColor="#2dd4bf" stopOpacity="0.52" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0.0" />
            </linearGradient>
            <filter id="aurora-blur">
              <feGaussianBlur stdDeviation="28" />
            </filter>
          </defs>
          <path
            ref={auroraRibbonARef}
            d="M-80 260 C 240 120, 520 390, 880 220 C 1120 110, 1320 260, 1540 180 L 1540 430 C 1280 510, 1080 340, 840 450 C 480 610, 220 340, -80 480 Z"
            fill="url(#aurora-grad-a)"
            filter="url(#aurora-blur)"
          />
          <path
            ref={auroraRibbonBRef}
            d="M-100 420 C 280 280, 620 520, 980 340 C 1220 220, 1380 380, 1560 300 L 1560 560 C 1300 640, 1120 480, 920 580 C 560 720, 260 500, -100 620 Z"
            fill="url(#aurora-grad-b)"
            filter="url(#aurora-blur)"
          />
        </svg>
      </div>

      {/* BIOME 6: High Clouds — Layered Cartoon 3D Clouds & Golden Sunbeams */}
      <div
        ref={cloudsLayerRef}
        className="absolute inset-0 will-change-transform"
        style={{ opacity: 0 }}
      >
        {/* Warm golden sunbeams */}
        <div
          className="absolute -top-32 right-[-6%] h-[520px] w-[520px] rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(254,240,138,0.45) 0%, rgba(251,191,36,0.18) 46%, transparent 74%)',
          }}
        />
        {/* Back cloud tier */}
        <div ref={cloudsBackRef} className="absolute inset-0 will-change-transform">
          <svg className="absolute top-[16%] left-[4%] w-[260px] opacity-80" viewBox="0 0 260 110" fill="none">
            <path
              d="M46 92H214C234 92 248 78 248 61C248 45 235 33 219 32C213 15 196 4 176 4C157 4 140 15 133 31C126 26 117 23 107 23C84 23 65 40 63 62C46 64 34 76 34 92H46Z"
              fill="#f8fafc"
            />
          </svg>
          <svg className="absolute top-[28%] right-[8%] w-[290px] opacity-75" viewBox="0 0 260 110" fill="none">
            <path
              d="M46 92H214C234 92 248 78 248 61C248 45 235 33 219 32C213 15 196 4 176 4C157 4 140 15 133 31C126 26 117 23 107 23C84 23 65 40 63 62C46 64 34 76 34 92H46Z"
              fill="#fef3c7"
            />
          </svg>
        </div>
        {/* Foreground fluffy cloud tier */}
        <div ref={cloudsFrontRef} className="absolute inset-0 will-change-transform">
          <svg className="absolute bottom-[12%] left-[-4%] w-[360px] opacity-90" viewBox="0 0 320 130" fill="none">
            <defs>
              <linearGradient id="cloud-3d" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="72%" stopColor="#e0f2fe" />
                <stop offset="100%" stopColor="#bae6fd" />
              </linearGradient>
            </defs>
            <path
              d="M48 112H268C292 112 310 94 310 72C310 52 294 36 274 35C266 15 245 2 221 2C197 2 177 15 168 35C159 29 148 25 135 25C107 25 84 46 81 73C60 75 44 91 44 112H48Z"
              fill="url(#cloud-3d)"
            />
          </svg>
          <svg className="absolute bottom-[18%] right-[-2%] w-[330px] opacity-85" viewBox="0 0 320 130" fill="none">
            <path
              d="M48 112H268C292 112 310 94 310 72C310 52 294 36 274 35C266 15 245 2 221 2C197 2 177 15 168 35C159 29 148 25 135 25C107 25 84 46 81 73C60 75 44 91 44 112H48Z"
              fill="url(#cloud-3d)"
            />
          </svg>
        </div>
      </div>

      {/* BIOME 7: Sunset Sky — Twilight Horizon & Floating Hot-Air Balloons */}
      <div
        ref={sunsetLayerRef}
        className="absolute inset-0 will-change-transform"
        style={{ opacity: 0 }}
      >
        {/* Glowing Setting Sun */}
        <div
          className="absolute bottom-[14%] left-1/2 h-[280px] w-[280px] -translate-x-1/2 rounded-full blur-2xl"
          style={{
            background:
              'radial-gradient(circle, rgba(254,215,170,0.72) 0%, rgba(251,146,60,0.4) 48%, transparent 74%)',
          }}
        />
        {/* Hot-Air Balloon A */}
        <div ref={balloonARef} className="absolute top-[18%] left-[14%] will-change-transform">
          <svg width="78" height="108" viewBox="0 0 78 108" fill="none">
            <path d="M39 6C19 6 6 22 6 42C6 60 22 72 30 82H48C56 72 72 60 72 42C72 22 59 6 39 6Z" fill="#fb7185" />
            <path d="M39 6C28 6 22 22 22 42C22 60 30 72 34 82H44C48 72 56 60 56 42C56 22 50 6 39 6Z" fill="#fde047" />
            <rect x="31" y="90" width="16" height="12" rx="3" fill="#92400e" />
            <line x1="33" y1="82" x2="33" y2="90" stroke="#fef3c7" strokeWidth="1.5" />
            <line x1="45" y1="82" x2="45" y2="90" stroke="#fef3c7" strokeWidth="1.5" />
          </svg>
        </div>
        {/* Hot-Air Balloon B */}
        <div ref={balloonBRef} className="absolute top-[26%] right-[16%] will-change-transform">
          <svg width="64" height="90" viewBox="0 0 78 108" fill="none">
            <path d="M39 6C19 6 6 22 6 42C6 60 22 72 30 82H48C56 72 72 60 72 42C72 22 59 6 39 6Z" fill="#a855f7" />
            <path d="M39 6C28 6 22 22 22 42C22 60 30 72 34 82H44C48 72 56 60 56 42C56 22 50 6 39 6Z" fill="#38bdf8" />
            <rect x="31" y="90" width="16" height="12" rx="3" fill="#78350f" />
            <line x1="33" y1="82" x2="33" y2="90" stroke="#fef3c7" strokeWidth="1.5" />
            <line x1="45" y1="82" x2="45" y2="90" stroke="#fef3c7" strokeWidth="1.5" />
          </svg>
        </div>
        {/* Hot-Air Balloon C */}
        <div ref={balloonCRef} className="absolute top-[42%] left-[72%] will-change-transform">
          <svg width="48" height="68" viewBox="0 0 78 108" fill="none" opacity="0.82">
            <path d="M39 6C19 6 6 22 6 42C6 60 22 72 30 82H48C56 72 72 60 72 42C72 22 59 6 39 6Z" fill="#f97316" />
            <path d="M39 6C28 6 22 22 22 42C22 60 30 72 34 82H44C48 72 56 60 56 42C56 22 50 6 39 6Z" fill="#fef08a" />
            <rect x="31" y="90" width="16" height="12" rx="3" fill="#78350f" />
          </svg>
        </div>
      </div>

      {/* BIOME 8: Mountain Horizon — Layered Cartoon Peaks & Mist */}
      <div
        ref={mountainLayerRef}
        className="absolute inset-0 will-change-transform"
        style={{ opacity: 0 }}
      >
        <div ref={mountainBackRef} className="absolute inset-x-0 bottom-0 will-change-transform">
          <svg className="h-[340px] w-full" viewBox="0 0 1440 340" preserveAspectRatio="none" fill="none">
            <path d="M0 340L210 130L420 250L690 85L980 230L1230 110L1440 240V340H0Z" fill="#312e59" opacity="0.72" />
          </svg>
        </div>
        <div ref={mountainMidRef} className="absolute inset-x-0 bottom-0 will-change-transform">
          <svg className="h-[270px] w-full" viewBox="0 0 1440 270" preserveAspectRatio="none" fill="none">
            <path d="M0 270L180 120L390 210L610 70L860 190L1140 80L1440 200V270H0Z" fill="#1e293b" opacity="0.86" />
          </svg>
        </div>
        {/* Atmospheric mist band */}
        <div
          className="absolute inset-x-0 bottom-[10%] h-36 blur-2xl"
          style={{
            background:
              'linear-gradient(180deg, transparent 0%, rgba(167,139,250,0.18) 50%, transparent 100%)',
          }}
        />
        <div ref={mountainFrontRef} className="absolute inset-x-0 bottom-0 will-change-transform">
          <svg className="h-[190px] w-full" viewBox="0 0 1440 190" preserveAspectRatio="none" fill="none">
            <path d="M0 190L240 75L520 155L780 55L1080 145L1320 70L1440 125V190H0Z" fill="#0f172a" />
          </svg>
        </div>
      </div>

      {/* BIOME 9: Earth Touchdown — Serene Twilight-to-Emerald-Obsidian Horizon */}
      <div
        ref={earthLayerRef}
        className="absolute inset-0 will-change-transform"
        style={{ opacity: 0 }}
      >
        <div
          className="absolute inset-x-0 bottom-0 h-[340px] blur-3xl"
          style={{
            background:
              'radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.28) 0%, rgba(13,148,136,0.14) 45%, transparent 75%)',
          }}
        />
        <svg
          className="absolute inset-x-0 bottom-0 h-[230px] w-full"
          viewBox="0 0 1440 230"
          preserveAspectRatio="none"
          fill="none"
        >
          <path
            d="M0 135C240 75 480 165 760 115C1020 68 1240 125 1440 95V230H0V135Z"
            fill="#062825"
            opacity="0.88"
          />
          <path
            d="M0 170C300 125 600 195 940 145C1180 110 1330 155 1440 140V230H0V170Z"
            fill="#041514"
          />
          {FIREFLIES.map((f, idx) => (
            <circle
              key={idx}
              cx={f.x * 14.4}
              cy={f.y * 2.2}
              r={f.r}
              fill="#6ee7b7"
              opacity="0.72"
            />
          ))}
        </svg>
      </div>
    </div>
  );
};

// Asymmetric horizontal waypoints in a 1200-wide virtual coordinate space
const RIBBON_X_WAYPOINTS = [560, 890, 290, 810, 415, 920, 310, 710, 600] as const;

export const RecapOrganicRibbon: React.FC<RecapOrganicRibbonProps> = ({
  slides,
  sectionHeight,
  scrollRatioRef,
  reducedMotion,
}) => {
  const glowPathRef = useRef<SVGPathElement | null>(null);
  const corePathRef = useRef<SVGPathElement | null>(null);
  const orbGroupRef = useRef<SVGGElement | null>(null);
  const nodeRefs = useRef<Array<SVGGElement | null>>([]);

  const count = slides.length;
  const totalHeight = Math.max(1, count) * Math.max(320, sectionHeight);

  const { pathD, nodes } = useMemo(() => {
    if (count < 2) {
      return { pathD: '', nodes: [] as Array<{ x: number; y: number; frac: number }> };
    }

    const pts = slides.map((_, idx) => {
      const x = RIBBON_X_WAYPOINTS[idx % RIBBON_X_WAYPOINTS.length] ?? 600;
      const y = idx * sectionHeight + sectionHeight * 0.5;
      return { x, y, frac: idx / (count - 1) };
    });

    const first = pts[0];
    if (!first) {
      return { pathD: '', nodes: [] as Array<{ x: number; y: number; frac: number }> };
    }

    let d = `M ${first.x} ${first.y}`;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      if (!p0 || !p1) continue;
      const dy = p1.y - p0.y;
      // Asymmetric organic control points for playful irregular curves
      const swingA = i % 3 === 0 ? 115 : i % 3 === 1 ? -95 : 55;
      const swingB = i % 2 === 0 ? -80 : 105;
      const cx1 = Math.max(120, Math.min(1080, p0.x + swingA));
      const cy1 = p0.y + dy * (i % 2 === 0 ? 0.42 : 0.34);
      const cx2 = Math.max(120, Math.min(1080, p1.x + swingB));
      const cy2 = p1.y - dy * (i % 2 === 0 ? 0.36 : 0.46);
      d += ` C ${cx1} ${cy1}, ${cx2} ${cy2}, ${p1.x} ${p1.y}`;
    }

    return { pathD: d, nodes: pts };
  }, [count, sectionHeight, slides]);

  useEffect(() => {
    if (count < 2 || !corePathRef.current || !glowPathRef.current) return;

    const corePath = corePathRef.current;
    const glowPath = glowPathRef.current;
    const totalLength = corePath.getTotalLength();

    corePath.style.strokeDasharray = `${totalLength}`;
    glowPath.style.strokeDasharray = `${totalLength}`;

    let rafId = 0;

    const updateRibbon = () => {
      const ratio = clamp01(scrollRatioRef.current);
      const drawLength = totalLength * ratio;
      const offset = Math.max(0, totalLength - drawLength);

      corePath.style.strokeDashoffset = offset.toFixed(1);
      glowPath.style.strokeDashoffset = offset.toFixed(1);

      if (orbGroupRef.current) {
        const pt = corePath.getPointAtLength(drawLength);
        orbGroupRef.current.setAttribute(
          'transform',
          `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`,
        );
      }

      for (let i = 0; i < nodes.length; i += 1) {
        const nodeEl = nodeRefs.current[i];
        const node = nodes[i];
        if (!nodeEl || !node) continue;
        const lit = ratio >= node.frac - 0.02;
        nodeEl.style.opacity = lit ? '1' : '0.28';
      }

      rafId = window.requestAnimationFrame(updateRibbon);
    };

    rafId = window.requestAnimationFrame(updateRibbon);
    return () => window.cancelAnimationFrame(rafId);
  }, [count, nodes, pathD, reducedMotion, scrollRatioRef]);

  if (count < 2) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[1] overflow-hidden select-none"
    >
      <svg
        className="h-full w-full"
        viewBox={`0 0 1200 ${totalHeight}`}
        preserveAspectRatio="none"
        fill="none"
      >
        <defs>
          <linearGradient id="recap-ribbon-gradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#a78bfa" />
            <stop offset="22%" stopColor="#38bdf8" />
            <stop offset="48%" stopColor="#34d399" />
            <stop offset="72%" stopColor="#fbbf24" />
            <stop offset="88%" stopColor="#fb7185" />
            <stop offset="100%" stopColor="#2dd4bf" />
          </linearGradient>
          <filter id="recap-ribbon-glow" x="-20%" y="-5%" width="140%" height="110%">
            <feGaussianBlur stdDeviation="8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Faint guide path */}
        <path
          d={pathD}
          stroke="rgba(255,255,255,0.10)"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {/* Soft outer illuminated glow */}
        <path
          ref={glowPathRef}
          d={pathD}
          stroke="url(#recap-ribbon-gradient)"
          strokeWidth="12"
          strokeLinecap="round"
          opacity="0.45"
          filter="url(#recap-ribbon-glow)"
        />

        {/* Crisp illuminated core */}
        <path
          ref={corePathRef}
          d={pathD}
          stroke="url(#recap-ribbon-gradient)"
          strokeWidth="4"
          strokeLinecap="round"
        />

        {/* Milestone nodes */}
        {nodes.map((node, idx) => (
          <g
            key={slides[idx]}
            ref={(el) => {
              nodeRefs.current[idx] = el;
            }}
            transform={`translate(${node.x} ${node.y})`}
            style={{ opacity: idx === 0 ? 1 : 0.28 }}
          >
            <circle r="13" fill="url(#recap-ribbon-gradient)" opacity="0.28" />
            <circle r="6" fill="#ffffff" />
          </g>
        ))}

        {/* Radiant travelling light orb */}
        <g ref={orbGroupRef}>
          <circle r="22" fill="url(#recap-ribbon-gradient)" opacity="0.32" />
          <circle r="11" fill="#ffffff" opacity="0.95" />
        </g>
      </svg>
    </div>
  );
};
