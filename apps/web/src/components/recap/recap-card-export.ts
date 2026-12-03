import type { RecapSummary } from '../../lib/recap-stats.ts';
import { defaultPlatformBridge } from '../../platform/web-bridge.ts';
import { resolveOfflineCoverUrl } from '../../utils/offline-covers.ts';
import {
  PMUSIC_P_MARK_HEIGHT,
  PMUSIC_P_MARK_PATH,
  PMUSIC_P_MARK_WIDTH,
} from '../pmusic-logo-paths.ts';

export type RecapCardFormat = 'vertical' | 'wide';

const VERTICAL_W = 1080;
const VERTICAL_H = 1920;
const WIDE_W = 1920;
const WIDE_H = 1080;

const HERO_FONT = '"Baloo 2 Variable", "Baloo 2", "Fredoka Variable", sans-serif';
const DISPLAY_FONT = '"Fredoka Variable", "Fredoka", "Baloo 2 Variable", sans-serif';
const BODY_FONT = '"Plus Jakarta Sans", system-ui, sans-serif';
const MONO_FONT = '"JetBrains Mono", ui-monospace, monospace';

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
  if (!clean || ctx.measureText(clean).width <= maxWidth) return clean;
  let out = clean;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}…`;
}

function loadImageElement(src: string, crossOrigin?: 'anonymous'): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = crossOrigin;
    const timer = window.setTimeout(() => resolve(null), 2600);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

async function loadCanvasSafeCover(
  trackId?: string,
  rawUrl?: string
): Promise<HTMLImageElement | null> {
  const cleanUrl = (rawUrl ?? '').trim();

  try {
    const offlineBlobUrl = await resolveOfflineCoverUrl(trackId, cleanUrl || undefined);
    if (offlineBlobUrl) {
      const img = await loadImageElement(offlineBlobUrl);
      if (img) return img;
    }
  } catch {
    // ignore IndexedDB error and try network if online
  }

  if (!cleanUrl) return null;
  if (cleanUrl.startsWith('data:') || cleanUrl.startsWith('blob:')) {
    return loadImageElement(cleanUrl);
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  const direct = await loadImageElement(cleanUrl, 'anonymous');
  if (direct) return direct;

  try {
    const [baseUrl, headers] = await Promise.all([
      defaultPlatformBridge.getApiBaseUrl(),
      defaultPlatformBridge.getAuthHeaders(),
    ]);
    const proxyUrl = `${baseUrl}/api/cover-proxy?url=${encodeURIComponent(cleanUrl)}`;
    const res = await fetch(proxyUrl, { headers });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (blob.size <= 128) return null;
    const objUrl = URL.createObjectURL(blob);
    try {
      return await loadImageElement(objUrl);
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 500);
    }
  } catch {
    return null;
  }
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
 * Dibuja los focos negros de estudio + aura pictórica sutil extraída de la carátula #1.
 */
function paintNoirSpotlightBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  heroImg: HTMLImageElement | null
): void {
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, w, h);

  // Pintura sutil del #1 detrás de los focos
  if (heroImg) {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.filter = 'blur(84px) saturate(1.18)';
    const scale = Math.max(w / heroImg.width, h / heroImg.height) * 1.15;
    const dw = heroImg.width * scale;
    const dh = heroImg.height * scale;
    ctx.drawImage(heroImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
  }

  // Viñeta oscura para mantener estética pMusic sobria
  const darkWash = ctx.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
  darkWash.addColorStop(0, 'rgba(5, 5, 7, 0.35)');
  darkWash.addColorStop(0.6, 'rgba(5, 5, 7, 0.82)');
  darkWash.addColorStop(1, 'rgba(5, 5, 7, 0.96)');
  ctx.fillStyle = darkWash;
  ctx.fillRect(0, 0, w, h);

  // Foco cenital blanco frío / plata
  const spotX = w > h ? w * 0.28 : w * 0.5;
  const spotY = w > h ? h * 0.16 : h * 0.08;
  const spotGrad = ctx.createRadialGradient(spotX, spotY, 0, spotX, spotY, Math.max(w, h) * 0.62);
  spotGrad.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  spotGrad.addColorStop(0.35, 'rgba(226, 232, 240, 0.06)');
  spotGrad.addColorStop(1, 'rgba(5, 5, 7, 0)');
  ctx.fillStyle = spotGrad;
  ctx.fillRect(0, 0, w, h);
}

function drawCoverWithRim(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  size: number,
  radius: number,
  fallbackTitle: string
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 20;
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.fillStyle = '#111116';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.clip();
  if (img) {
    const scale = Math.max(size / img.width, size / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
  } else {
    const grad = ctx.createLinearGradient(x, y, x + size, y + size);
    grad.addColorStop(0, '#27272e');
    grad.addColorStop(1, '#0d0d12');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, size, size);

    const initials = fallbackTitle
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0] ?? '')
      .join('')
      .toUpperCase() || 'pM';
    ctx.font = `800 ${Math.round(size * 0.24)}px ${HERO_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, x + size / 2, y + size / 2);
  }
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/**
 * Dibuja la marca `pMusic` a la izquierda y `R«cap <period>` a la derecha en la franja inferior.
 */
function drawRecap2026Footer(
  ctx: CanvasRenderingContext2D,
  leftX: number,
  rightX: number,
  centerY: number,
  periodLabel: string,
  scale = 1
): void {
  // Izquierda: P mark + pMusic
  const markH = 34 * scale;
  const markW = drawVectorPath(
    ctx,
    PMUSIC_P_MARK_PATH,
    PMUSIC_P_MARK_WIDTH,
    PMUSIC_P_MARK_HEIGHT,
    leftX,
    centerY - markH / 2,
    markH,
    '#FFFFFF'
  );

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(28 * scale)}px ${HERO_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillText('pMusic', leftX + markW + 14 * scale, centerY + 2 * scale);

  // Derecha: R « cap 2026
  const periodStr = periodLabel;
  ctx.font = `600 ${Math.round(21 * scale)}px ${MONO_FONT}`;
  const periodW = ctx.measureText(periodStr).width;

  ctx.font = `900 ${Math.round(31 * scale)}px ${HERO_FONT}`;
  const capW = ctx.measureText('cap').width;
  const eW = 24 * scale;
  const rW = ctx.measureText('R').width;

  const totalRightW = rW + eW + capW + 14 * scale + periodW;
  let cursorX = rightX - totalRightW;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('R', cursorX, centerY + 2 * scale);
  cursorX += rW + 1 * scale;

  // Dos flechas « estilizadas para la 'e'
  ctx.save();
  ctx.translate(cursorX, centerY - 12 * scale);
  ctx.scale((22 * scale) / 54, (24 * scale) / 56);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 9.5;
  ctx.strokeStyle = '#D4D4D8';
  ctx.beginPath();
  ctx.moveTo(23.5, 12);
  ctx.lineTo(8.5, 28);
  ctx.lineTo(23.5, 44);
  ctx.stroke();

  ctx.strokeStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(45.5, 12);
  ctx.lineTo(30.5, 28);
  ctx.lineTo(45.5, 44);
  ctx.stroke();
  ctx.restore();

  cursorX += eW;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('cap', cursorX, centerY + 2 * scale);
  cursorX += capW + 14 * scale;

  ctx.font = `600 ${Math.round(21 * scale)}px ${MONO_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.fillText(periodStr, cursorX, centerY + 1 * scale);
}

function drawTopColumn(
  ctx: CanvasRenderingContext2D,
  label: string,
  items: string[],
  x: number,
  y: number,
  maxWidth: number,
  rowGap: number,
  titleFontSize: number,
  labelFontSize: number
): void {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `600 ${labelFontSize}px ${MONO_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.fillText(label.toUpperCase(), x, y);

  let rowY = y + labelFontSize + 20;
  items.slice(0, 5).forEach((name, idx) => {
    ctx.font = `700 ${Math.round(titleFontSize * 0.8)}px ${MONO_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    const numStr = `${idx + 1}`;
    ctx.fillText(numStr, x, rowY + 3);

    const numW = ctx.measureText('5').width + 18;
    ctx.font = `700 ${titleFontSize}px ${BODY_FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(fitText(ctx, name, maxWidth - numW), x + numW, rowY);
    rowY += rowGap;
  });
}

async function renderVerticalCard(
  ctx: CanvasRenderingContext2D,
  summary: RecapSummary
): Promise<void> {
  const topTrack = summary.topTracks[0] ?? null;
  const topArtist = summary.topArtists[0] ?? null;
  const heroImg = await loadCanvasSafeCover(
    topTrack?.key,
    topTrack?.thumbnailUrl || topArtist?.thumbnailUrl
  );

  paintNoirSpotlightBackdrop(ctx, VERTICAL_W, VERTICAL_H, heroImg);

  const marginX = 96;
  const innerW = VERTICAL_W - marginX * 2;

  // 1. Carátula protagonista #1 arriba
  const coverSize = 520;
  const coverX = (VERTICAL_W - coverSize) / 2;
  const coverY = 128;
  drawCoverWithRim(
    ctx,
    heroImg,
    coverX,
    coverY,
    coverSize,
    36,
    topTrack?.title || topArtist?.title || 'pMusic'
  );

  if (topTrack) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `800 34px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(fitText(ctx, topTrack.title, innerW), VERTICAL_W / 2, coverY + coverSize + 34);

    if (topTrack.subtitle) {
      ctx.font = `500 24px ${BODY_FONT}`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.fillText(fitText(ctx, topTrack.subtitle, innerW), VERTICAL_W / 2, coverY + coverSize + 80);
    }
  }

  // Separador horizontal sutil
  const listsY = 824;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(marginX, listsY - 38, innerW, 2);

  // 2. Dos columnas centrales: Top Artistas (izq) | Top Canciones (der)
  const colGap = 56;
  const colW = (innerW - colGap) / 2;
  drawTopColumn(
    ctx,
    'Top Artistas',
    summary.topArtists.map((a) => a.title),
    marginX,
    listsY,
    colW,
    68,
    30,
    20
  );
  drawTopColumn(
    ctx,
    'Top Canciones',
    summary.topTracks.map((t) => t.title),
    marginX + colW + colGap,
    listsY,
    colW,
    68,
    30,
    20
  );

  // 3. Bloque inferior doble: Minutos escuchados | Género principal (o Escuchas)
  const bottomY = 1296;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(marginX, bottomY - 40, innerW, 2);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `600 20px ${MONO_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.fillText('MINUTOS ESCUCHADOS', marginX, bottomY);

  ctx.font = `900 76px ${HERO_FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(fitText(ctx, summary.totalMinutesFormatted, colW), marginX, bottomY + 34);

  const primaryGenre = summary.hasClassifiedGenres ? summary.topGenres[0]?.genre ?? null : null;
  const rightLabel = primaryGenre ? 'GÉNERO PRINCIPAL' : 'ESCUCHAS';
  const rightVal = primaryGenre || summary.totalPlays.toLocaleString('es-ES');

  ctx.font = `600 20px ${MONO_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.fillText(rightLabel, marginX + colW + colGap, bottomY);

  ctx.font = `900 ${primaryGenre ? '50px' : '76px'} ${HERO_FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(
    fitText(ctx, rightVal, colW),
    marginX + colW + colGap,
    primaryGenre ? bottomY + 46 : bottomY + 34
  );

  // 4. Footer oficial pMusic R«cap
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(marginX, 1684, innerW, 2);
  drawRecap2026Footer(ctx, marginX, VERTICAL_W - marginX, 1770, summary.periodLabel, 1.15);
}

async function renderWideCard(
  ctx: CanvasRenderingContext2D,
  summary: RecapSummary
): Promise<void> {
  const topTrack = summary.topTracks[0] ?? null;
  const topArtist = summary.topArtists[0] ?? null;
  const heroImg = await loadCanvasSafeCover(
    topTrack?.key,
    topTrack?.thumbnailUrl || topArtist?.thumbnailUrl
  );

  paintNoirSpotlightBackdrop(ctx, WIDE_W, WIDE_H, heroImg);

  const marginX = 112;
  const marginY = 104;

  // Columna izquierda: Carátula protagonista #1
  const coverSize = 560;
  drawCoverWithRim(
    ctx,
    heroImg,
    marginX,
    marginY + 34,
    coverSize,
    38,
    topTrack?.title || topArtist?.title || 'pMusic'
  );

  if (topTrack) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `800 34px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(fitText(ctx, topTrack.title, coverSize), marginX, marginY + 34 + coverSize + 36);

    if (topTrack.subtitle) {
      ctx.font = `500 24px ${BODY_FONT}`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.fillText(
        fitText(ctx, topTrack.subtitle, coverSize),
        marginX,
        marginY + 34 + coverSize + 82
      );
    }
  }

  // Columna derecha: 2 columnas Top + 2 bloques inferiores + footer
  const rightX = marginX + coverSize + 96;
  const rightW = WIDE_W - rightX - marginX;
  const colGap = 52;
  const colW = (rightW - colGap) / 2;

  drawTopColumn(
    ctx,
    'Top Artistas',
    summary.topArtists.map((a) => a.title),
    rightX,
    marginY + 34,
    colW,
    68,
    30,
    20
  );
  drawTopColumn(
    ctx,
    'Top Canciones',
    summary.topTracks.map((t) => t.title),
    rightX + colW + colGap,
    marginY + 34,
    colW,
    68,
    30,
    20
  );

  const metricsY = 626;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(rightX, metricsY - 36, rightW, 2);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `600 20px ${MONO_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.fillText('MINUTOS ESCUCHADOS', rightX, metricsY);

  ctx.font = `900 72px ${HERO_FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(fitText(ctx, summary.totalMinutesFormatted, colW), rightX, metricsY + 34);

  const primaryGenre = summary.hasClassifiedGenres ? summary.topGenres[0]?.genre ?? null : null;
  const rightLabel = primaryGenre ? 'GÉNERO PRINCIPAL' : 'ESCUCHAS';
  const rightVal = primaryGenre || summary.totalPlays.toLocaleString('es-ES');

  ctx.font = `600 20px ${MONO_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.fillText(rightLabel, rightX + colW + colGap, metricsY);

  ctx.font = `900 ${primaryGenre ? '48px' : '72px'} ${HERO_FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(
    fitText(ctx, rightVal, colW),
    rightX + colW + colGap,
    primaryGenre ? metricsY + 46 : metricsY + 34
  );

  // Footer
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(rightX, 858, rightW, 2);
  drawRecap2026Footer(ctx, rightX, WIDE_W - marginX, 926, summary.periodLabel, 1.08);
}

/**
 * Genera el PNG coleccionable en pMusic Noir Spotlight:
 * - 'vertical' (1080×1920)
 * - 'wide' (1920×1080)
 */
export async function renderRecapCardPng(
  summary: RecapSummary,
  format: RecapCardFormat = 'vertical'
): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('Canvas unavailable outside browser');
  }

  try {
    await document.fonts?.ready;
  } catch {
    // continue with loaded fonts
  }

  const canvas = document.createElement('canvas');
  canvas.width = format === 'wide' ? WIDE_W : VERTICAL_W;
  canvas.height = format === 'wide' ? WIDE_H : VERTICAL_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  if (format === 'wide') {
    await renderWideCard(ctx, summary);
  } else {
    await renderVerticalCard(ctx, summary);
  }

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
  mode: 'share' | 'download',
  options?: { format?: RecapCardFormat }
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const format: RecapCardFormat = options?.format ?? 'vertical';
  const blob = await renderRecapCardPng(summary, format);
  const safeSlug = summary.periodLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '');
  const dimTag = format === 'wide' ? '1920x1080' : '1080x1920';
  const filename = `pMusic-Recap-${safeSlug || 'resumen'}-${dimTag}.png`;

  if (mode === 'share' && typeof navigator !== 'undefined' && typeof File !== 'undefined') {
    const file = new File([blob], filename, { type: 'image/png' });
    const navAny = navigator as Navigator & {
      canShare?: (data: { files?: File[] }) => boolean;
    };
    if (
      typeof navAny.share === 'function' &&
      (!navAny.canShare || navAny.canShare({ files: [file] }))
    ) {
      try {
        await navAny.share({
          files: [file],
          title: `Mi pMusic Recap ${summary.periodLabel}`,
          text: `${summary.totalMinutesFormatted} minutos escuchando música en pMusic`,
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
