import React, { useEffect, useRef } from 'react';

interface RecapMagicCanvasProps {
  reducedMotion: boolean;
  /** Mutable ref holding normalized 0..1 scroll progress (read in rAF without React re-renders) */
  scrollRatioRef: React.MutableRefObject<number>;
}

interface Mote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  depth: number;
  alpha: number;
  phase: number;
  color: string;
}

const MOTE_COLORS = [
  '192, 132, 252', // violet
  '56, 189, 248',  // cyan
  '163, 230, 53',  // lime
  '244, 114, 182', // pink
  '255, 255, 255', // star white
] as const;

/**
 * Lightweight 60fps magical stardust & floating bokeh canvas.
 * Reads scrollRatioRef directly in rAF so scrolling triggers zero React re-renders.
 */
export const RecapMagicCanvas: React.FC<RecapMagicCanvasProps> = React.memo(
  ({ reducedMotion, scrollRatioRef }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let width = 0;
      let height = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

      const resize = () => {
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.max(1, Math.floor(width * dpr));
        canvas.height = Math.max(1, Math.floor(height * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      resize();
      window.addEventListener('resize', resize);

      const count = width >= 1024 ? 46 : 24;
      const motes: Mote[] = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.2 + Math.random() * 2.8,
        vx: (Math.random() - 0.5) * 0.22,
        vy: -0.1 - Math.random() * 0.25,
        depth: 0.35 + Math.random() * 1.1,
        alpha: 0.22 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        color: MOTE_COLORS[i % MOTE_COLORS.length]!,
      }));

      let rafId = 0;
      const render = (now: number) => {
        ctx.clearRect(0, 0, width, height);
        const scrollShift = scrollRatioRef.current * height * 0.65;
        const t = now * 0.0012;

        for (let i = 0; i < motes.length; i++) {
          const m = motes[i]!;
          if (!reducedMotion) {
            m.x += m.vx;
            m.y += m.vy;
            if (m.x < -10) m.x = width + 10;
            if (m.x > width + 10) m.x = -10;
            if (m.y < -10) m.y = height + 10;
            if (m.y > height + 10) m.y = -10;
          }

          const py = ((m.y - scrollShift * m.depth) % (height + 20) + (height + 20)) % (height + 20) - 10;
          const twinkle = reducedMotion ? 0.85 : 0.65 + 0.35 * Math.sin(t + m.phase);
          const a = m.alpha * twinkle;

          // Soft halo
          ctx.beginPath();
          ctx.fillStyle = `rgba(${m.color}, ${(a * 0.28).toFixed(3)})`;
          ctx.arc(m.x, py, m.r * 3.1, 0, Math.PI * 2);
          ctx.fill();

          // Bright core
          ctx.beginPath();
          ctx.fillStyle = `rgba(${m.color}, ${a.toFixed(3)})`;
          ctx.arc(m.x, py, m.r, 0, Math.PI * 2);
          ctx.fill();
        }

        if (!reducedMotion) {
          rafId = window.requestAnimationFrame(render);
        }
      };

      rafId = window.requestAnimationFrame(render);
      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resize);
      };
    }, [reducedMotion, scrollRatioRef]);

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 h-full w-full"
      />
    );
  }
);
RecapMagicCanvas.displayName = 'RecapMagicCanvas';
