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
 * Renders a crisp 1080x1920 vertical PNG summary card for pMusic Recap
 * with zero UI controls and zero private user data.
 */
export async function renderRecapCardPng(summary: RecapSummary): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('Canvas unavailable outside browser');
  }

  try {
    await document.fonts?.ready;
  } catch {
    // proceed with available fonts
  }

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  // 1. Vibrant obsidian-to-violet full-bleed background
  const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bg.addColorStop(0, '#1B0738');
  bg.addColorStop(0.42, '#0B0816');
  bg.addColorStop(0.78, '#160B2E');
  bg.addColorStop(1, '#091B2C');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Decorative vibrant blobs
  const blobs = [
    { x: 160, y: 240, r: 420, c0: 'rgba(168,85,247,0.44)', c1: 'rgba(168,85,247,0)' },
    { x: 940, y: 520, r: 460, c0: 'rgba(56,189,248,0.34)', c1: 'rgba(56,189,248,0)' },
    { x: 860, y: 1580, r: 460, c0: 'rgba(244,63,94,0.34)', c1: 'rgba(244,63,94,0)' },
    { x: 180, y: 1680, r: 380, c0: 'rgba(163,230,53,0.20)', c1: 'rgba(163,230,53,0)' },
  ];
  for (const b of blobs) {
    const g = ctx.createRadialGradient(b.x, b.y, 10, b.x, b.y, b.r);
    g.addColorStop(0, b.c0);
    g.addColorStop(1, b.c1);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  }

  // Bold geometric wavy ribbons
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 28;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-80, 340);
  ctx.bezierCurveTo(260, 220, 680, 480, 1160, 290);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(192,132,252,0.16)';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(-60, 1460);
  ctx.bezierCurveTo(320, 1340, 740, 1610, 1140, 1420);
  ctx.stroke();
  ctx.restore();

  const heroFont = '"Baloo 2 Variable", "Baloo 2", "Fredoka Variable", "Plus Jakarta Sans", sans-serif';
  const bodyFont = '"Fredoka Variable", "Plus Jakarta Sans", system-ui, sans-serif';

  // 2. Top Header: pMusic wordmark + period pill
  drawVectorPath(
    ctx,
    PMUSIC_WORDMARK_PATH,
    PMUSIC_WORDMARK_WIDTH,
    PMUSIC_WORDMARK_HEIGHT,
    76,
    84,
    58,
    '#FFFFFF'
  );

  const periodPillText = `RECAP ${summary.periodLabel.toUpperCase()}`;
  ctx.font = `800 30px ${heroFont}`;
  const pillW = Math.min(460, ctx.measureText(periodPillText).width + 64);
  const pillX = CARD_W - 76 - pillW;
  drawRoundedRect(ctx, pillX, 82, pillW, 64, 32);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, periodPillText, pillW - 36), pillX + pillW / 2, 115);

  // 3. Hero Cover + Headline Block
  const topTrack = summary.topTracks[0];
  const topArtist = summary.topArtists[0];
  const heroArtUrl = topTrack?.thumbnailUrl ?? topArtist?.thumbnailUrl;
  const heroImg = await loadImageSafe(heroArtUrl);

  const artSize = 330;
  const artX = 76;
  const artY = 204;
  ctx.save();
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 52);
  ctx.clip();
  if (heroImg) {
    ctx.drawImage(heroImg, artX, artY, artSize, artSize);
  } else {
    const fallbackGrad = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
    fallbackGrad.addColorStop(0, '#9333EA');
    fallbackGrad.addColorStop(1, '#38BDF8');
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(artX, artY, artSize, artSize);
    drawVectorPath(
      ctx,
      PMUSIC_P_MARK_PATH,
      PMUSIC_P_MARK_WIDTH,
      PMUSIC_P_MARK_HEIGHT,
      artX + 95,
      artY + 75,
      180,
      'rgba(255,255,255,0.92)'
    );
  }
  ctx.restore();
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 52);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Right of hero cover: giant minutes + top genre
  const rightX = artX + artSize + 44;
  const rightMaxW = CARD_W - rightX - 76;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  ctx.font = `700 28px ${bodyFont}`;
  ctx.fillStyle = '#C084FC';
  ctx.fillText('MINUTOS ESCUCHADOS', rightX, artY + 12);

  ctx.font = `800 108px ${heroFont}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(summary.totalMinutes.toLocaleString('es-ES'), rightX, artY + 46);

  const topGenreName = summary.topGenres[0]?.genre ?? 'Tu mezcla propia';
  ctx.font = `700 26px ${bodyFont}`;
  ctx.fillStyle = '#38BDF8';
  ctx.fillText('GÉNERO PRINCIPAL', rightX, artY + 186);

  ctx.font = `800 44px ${heroFont}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(fitText(ctx, topGenreName, rightMaxW), rightX, artY + 220);

  if (topTrack) {
    ctx.font = `600 26px ${bodyFont}`;
    ctx.fillStyle = 'rgba(255,255,255,0.74)';
    ctx.fillText(
      fitText(ctx, `#1 ${topTrack.title} · ${topTrack.subtitle ?? ''}`, rightMaxW),
      rightX,
      artY + 286
    );
  }

  // 4. Two bold rounded stat panels: Top 5 Artistas & Top 5 Canciones
  const panelTop = 594;
  const panelW = CARD_W - 152;

  const drawRankSection = (
    yStart: number,
    badgeLabel: string,
    accent: string,
    items: Array<{ title: string; meta: string }>
  ): number => {
    const rowH = 84;
    const panelH = 114 + Math.max(1, items.length) * rowH + 24;
    drawRoundedRect(ctx, 76, yStart, panelW, panelH, 44);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Section title
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `800 32px ${heroFont}`;
    ctx.fillStyle = accent;
    ctx.fillText(badgeLabel, 118, yStart + 34);

    let y = yStart + 98;
    items.forEach((item, idx) => {
      // Rank pill
      drawRoundedRect(ctx, 118, y + 8, 52, 52, 26);
      ctx.fillStyle = idx === 0 ? accent : 'rgba(255,255,255,0.14)';
      ctx.fill();

      ctx.font = `800 28px ${heroFont}`;
      ctx.fillStyle = idx === 0 ? '#070709' : '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), 144, y + 35);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `800 34px ${heroFont}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(fitText(ctx, item.title, panelW - 260), 192, y + 4);

      ctx.font = `600 24px ${bodyFont}`;
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.fillText(fitText(ctx, item.meta, panelW - 260), 192, y + 44);

      y += rowH;
    });

    return yStart + panelH;
  };

  const artistsEnd = drawRankSection(
    panelTop,
    'TOP 5 ARTISTAS',
    '#A3E635',
    summary.topArtists.slice(0, 5).map((a) => ({
      title: a.title,
      meta: `${a.plays} escuchas · ${a.minutes} min`,
    }))
  );

  drawRankSection(
    artistsEnd + 34,
    'TOP 5 CANCIONES',
    '#38BDF8',
    summary.topTracks.slice(0, 5).map((t) => ({
      title: t.title,
      meta: `${t.subtitle ?? 'Artista'} · ${t.plays} veces`,
    }))
  );

  // 5. Footer brand bar
  const footerY = CARD_H - 122;
  drawVectorPath(
    ctx,
    PMUSIC_P_MARK_PATH,
    PMUSIC_P_MARK_WIDTH,
    PMUSIC_P_MARK_HEIGHT,
    76,
    footerY,
    54,
    '#C084FC'
  );
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 32px ${heroFont}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('pMusic Recap', 136, footerY + 28);

  ctx.textAlign = 'right';
  ctx.font = `700 28px ${bodyFont}`;
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.fillText(
    `${summary.totalPlays.toLocaleString('es-ES')} escuchas · ${summary.uniqueArtists} artistas`,
    CARD_W - 76,
    footerY + 28
  );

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
        // Fallback to download below if share failed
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
