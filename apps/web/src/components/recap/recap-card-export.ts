import type { RecapSummary } from '../../lib/recap-stats.ts';
import {
  PMUSIC_P_MARK_HEIGHT,
  PMUSIC_P_MARK_PATH,
  PMUSIC_P_MARK_WIDTH,
  PMUSIC_WORDMARK_HEIGHT,
  PMUSIC_WORDMARK_PATH,
  PMUSIC_WORDMARK_WIDTH,
} from '../pmusic-logo-paths.ts';

const CARD_W = 1080;
const CARD_H = 1920;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const clean = text.trim();
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let out = clean;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}…`;
}

function loadImageSafe(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2600);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawVectorPath(
  ctx: CanvasRenderingContext2D,
  pathD: string,
  srcW: number,
  srcH: number,
  x: number,
  y: number,
  targetH: number,
  fill: string
): number {
  const scale = targetH / srcH;
  const targetW = srcW * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = fill;
  const p = new Path2D(pathD);
  ctx.fill(p, 'evenodd');
  ctx.restore();
  return targetW;
}

/**
 * Renders a minimalist, punchy Spotify-Wrapped-inspired 1080x1920 vertical PNG
 * with pMusic branding, zero UI controls, and zero private user data.
 */
export async function renderRecapCardPng(summary: RecapSummary): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('Canvas unavailable outside browser');
  }

  try {
    await document.fonts?.ready;
  } catch {
    // continue with loaded fonts
  }

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  const heroFont = '"Baloo 2 Variable", "Baloo 2", "Plus Jakarta Sans", sans-serif';
  const bodyFont = '"Plus Jakarta Sans", "Fredoka Variable", system-ui, sans-serif';

  // 1. Clean matte obsidian canvas + single bold editorial accent wash
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Subtle single top violet atmospheric glow (minimalist, high-contrast)
  const topGlow = ctx.createRadialGradient(540, 320, 40, 540, 320, 680);
  topGlow.addColorStop(0, 'rgba(168, 85, 247, 0.36)');
  topGlow.addColorStop(0.55, 'rgba(168, 85, 247, 0.08)');
  topGlow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Crisp signature top accent bar (pMusic violet -> acid lime)
  const stripe = ctx.createLinearGradient(0, 0, CARD_W, 0);
  stripe.addColorStop(0, '#A855F7');
  stripe.addColorStop(1, '#A3E635');
  ctx.fillStyle = stripe;
  ctx.fillRect(0, 0, CARD_W, 18);

  // 2. Centered Hero Artwork (500x500 — unmistakable Spotify Wrapped focal point)
  const topTrack = summary.topTracks[0];
  const topArtist = summary.topArtists[0];
  const heroArtUrl = topTrack?.thumbnailUrl ?? topArtist?.thumbnailUrl;
  const heroImg = await loadImageSafe(heroArtUrl);

  const artSize = 500;
  const artX = (CARD_W - artSize) / 2;
  const artY = 140;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 64;
  ctx.shadowOffsetY = 28;
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 36);
  ctx.fillStyle = '#18181B';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 36);
  ctx.clip();
  if (heroImg) {
    ctx.drawImage(heroImg, artX, artY, artSize, artSize);
  } else {
    const fb = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
    fb.addColorStop(0, '#9333EA');
    fb.addColorStop(1, '#18181B');
    ctx.fillStyle = fb;
    ctx.fillRect(artX, artY, artSize, artSize);
    drawVectorPath(
      ctx,
      PMUSIC_P_MARK_PATH,
      PMUSIC_P_MARK_WIDTH,
      PMUSIC_P_MARK_HEIGHT,
      artX + 150,
      artY + 115,
      270,
      '#FFFFFF'
    );
  }
  ctx.restore();

  // Subtle hairline frame around cover
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 36);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // 3. Two Unboxed Editorial Columns (Top Artistas | Top Canciones)
  const colY = 736;
  const padX = 92;
  const colGap = 56;
  const colW = (CARD_W - padX * 2 - colGap) / 2;
  const rightColX = padX + colW + colGap;

  const drawEditorialColumn = (
    x: number,
    heading: string,
    accent: string,
    items: string[]
  ) => {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `700 28px ${bodyFont}`;
    ctx.fillStyle = accent;
    ctx.fillText(heading, x, colY);

    let rowY = colY + 62;
    items.slice(0, 5).forEach((name, idx) => {
      ctx.font = `800 36px ${heroFont}`;
      ctx.fillStyle = idx === 0 ? '#FFFFFF' : 'rgba(255,255,255,0.88)';
      ctx.fillText(`${idx + 1}`, x, rowY);

      ctx.font = `700 34px ${bodyFont}`;
      ctx.fillStyle = idx === 0 ? '#FFFFFF' : 'rgba(255,255,255,0.84)';
      ctx.fillText(fitText(ctx, name, colW - 44), x + 42, rowY + 3);
      rowY += 74;
    });
  };

  drawEditorialColumn(
    padX,
    'Top artistas',
    '#A3E635',
    summary.topArtists.slice(0, 5).map((a) => a.title)
  );
  drawEditorialColumn(
    rightColX,
    'Top canciones',
    '#C084FC',
    summary.topTracks.slice(0, 5).map((t) => t.title)
  );

  // 4. Clean Horizontal Divider
  const dividerY = 1226;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(padX, dividerY, CARD_W - padX * 2, 2);

  // 5. Two Giant Punchy Bottom Stats (Minutos | Género principal)
  const statsY = 1286;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  ctx.font = `700 28px ${bodyFont}`;
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.fillText('Minutos escuchados', padX, statsY);

  ctx.font = `800 118px ${heroFont}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(summary.totalMinutes.toLocaleString('es-ES'), padX, statsY + 42);

  ctx.font = `700 28px ${bodyFont}`;
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.fillText('Género principal', rightColX, statsY);

  const topGenreName = summary.topGenres[0]?.genre ?? 'Tu mezcla';
  ctx.font = `800 64px ${heroFont}`;
  ctx.fillStyle = '#A3E635';
  ctx.fillText(fitText(ctx, topGenreName, colW), rightColX, statsY + 62);

  // Secondary micro stat line
  ctx.font = `600 28px ${bodyFont}`;
  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.fillText(
    `${summary.totalPlays.toLocaleString('es-ES')} escuchas · ${summary.uniqueArtists} artistas`,
    padX,
    statsY + 196
  );

  // 6. Crisp Minimal Footer Brand Signature
  const footerY = CARD_H - 156;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(padX, footerY - 36, CARD_W - padX * 2, 2);

  drawVectorPath(
    ctx,
    PMUSIC_WORDMARK_PATH,
    PMUSIC_WORDMARK_WIDTH,
    PMUSIC_WORDMARK_HEIGHT,
    padX,
    footerY,
    56,
    '#FFFFFF'
  );

  const label = `RECAP ${summary.periodLabel.toUpperCase()}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = `800 32px ${heroFont}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(label, CARD_W - padX, footerY + 28);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo generar la imagen PNG'));
      },
      'image/png',
      1.0
    );
  });
}

export async function shareOrSaveRecapCard(
  summary: RecapSummary,
  mode: 'share' | 'download'
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = await renderRecapCardPng(summary);
  const safeSlug = summary.periodLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '');
  const filename = `pMusic-Recap-${safeSlug || 'resumen'}.png`;

  if (mode === 'share' && typeof navigator !== 'undefined' && typeof File !== 'undefined') {
    const file = new File([blob], filename, { type: 'image/png' });
    const navAny = navigator as Navigator & {
      canShare?: (data: { files?: File[] }) => boolean;
    };
    if (typeof navAny.share === 'function' && (!navAny.canShare || navAny.canShare({ files: [file] }))) {
      try {
        await navAny.share({
          files: [file],
          title: `Mi pMusic Recap ${summary.periodLabel}`,
          text: `${summary.totalMinutes.toLocaleString('es-ES')} minutos escuchando música en pMusic`,
        });
        return 'shared';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'cancelled';
        }
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
