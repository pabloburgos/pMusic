import type { RecapSummary } from '../../lib/recap-stats.ts';
import { defaultPlatformBridge } from '../../platform/web-bridge.ts';
import { resolveOfflineCoverUrl } from '../../utils/offline-covers.ts';
import {
  PMUSIC_P_MARK_HEIGHT,
  PMUSIC_P_MARK_PATH,
  PMUSIC_P_MARK_WIDTH,
  PMUSIC_WORDMARK_HEIGHT,
  PMUSIC_WORDMARK_PATH,
  PMUSIC_WORDMARK_WIDTH,
} from '../pmusic-logo-paths.ts';

export type RecapCardFormat = 'vertical' | 'wide';

const VERTICAL_W = 1080;
const VERTICAL_H = 1920;
const WIDE_W = 1920;
const WIDE_H = 1080;

const HERO_FONT = '"Baloo 2 Variable", "Baloo 2", "Fredoka Variable", sans-serif';
const DISPLAY_FONT = '"Fredoka Variable", "Fredoka", "Baloo 2 Variable", sans-serif';
const EDITORIAL_FONT = '"Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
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

function drawPMusicSquircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  accentColor: string
): void {
  const rx = Math.round(size * 0.26);
  drawRoundedRect(ctx, x, y, size, size, rx);
  ctx.fillStyle = '#09081A';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const innerH = size * 0.68;
  const innerW = (innerH * PMUSIC_P_MARK_WIDTH) / PMUSIC_P_MARK_HEIGHT;
  drawVectorPath(
    ctx,
    PMUSIC_P_MARK_PATH,
    PMUSIC_P_MARK_WIDTH,
    PMUSIC_P_MARK_HEIGHT,
    x + (size - innerW) / 2,
    y + (size - innerH) / 2,
    innerH,
    '#FFFFFF'
  );

  ctx.beginPath();
  ctx.arc(x + size - 9, y + 9, 4, 0, Math.PI * 2);
  ctx.fillStyle = accentColor;
  ctx.fill();
}

/**
 * Full-bleed vibrant iridescent plasma backdrop (2D only, zero boxy cards).
 */
function drawVibrantThermalBackdrop2D(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isWide: boolean
): void {
  const baseGrad = ctx.createLinearGradient(0, 0, w, h);
  baseGrad.addColorStop(0, '#121038');
  baseGrad.addColorStop(0.45, '#3E125E');
  baseGrad.addColorStop(0.8, '#8F1558');
  baseGrad.addColorStop(1, '#0D3A69');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Saturated cyan-electric top-left plasma bloom
  const cyanBloom = ctx.createRadialGradient(
    isWide ? w * 0.18 : w * 0.22,
    isWide ? h * 0.22 : h * 0.16,
    40,
    isWide ? w * 0.18 : w * 0.22,
    isWide ? h * 0.22 : h * 0.16,
    isWide ? 760 : 680
  );
  cyanBloom.addColorStop(0, 'rgba(0, 212, 255, 0.56)');
  cyanBloom.addColorStop(0.55, 'rgba(0, 212, 255, 0.16)');
  cyanBloom.addColorStop(1, 'rgba(18, 16, 56, 0)');
  ctx.fillStyle = cyanBloom;
  ctx.fillRect(0, 0, w, h);

  // Saturated magenta/coral center-right bloom
  const magentaBloom = ctx.createRadialGradient(
    isWide ? w * 0.78 : w * 0.82,
    isWide ? h * 0.7 : h * 0.58,
    40,
    isWide ? w * 0.78 : w * 0.82,
    isWide ? h * 0.7 : h * 0.58,
    isWide ? 780 : 700
  );
  magentaBloom.addColorStop(0, 'rgba(255, 51, 133, 0.54)');
  magentaBloom.addColorStop(0.52, 'rgba(255, 159, 28, 0.18)');
  magentaBloom.addColorStop(1, 'rgba(18, 16, 56, 0)');
  ctx.fillStyle = magentaBloom;
  ctx.fillRect(0, 0, w, h);

  // Flowing 2D plasma ribbons (pure vector bezier strokes)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.34;
  ctx.lineWidth = isWide ? 110 : 96;
  const ribbonGrad = ctx.createLinearGradient(0, h * 0.2, w, h * 0.85);
  ribbonGrad.addColorStop(0, '#00D4FF');
  ribbonGrad.addColorStop(0.5, '#FF3385');
  ribbonGrad.addColorStop(1, '#FF9F1C');
  ctx.strokeStyle = ribbonGrad;
  ctx.beginPath();
  if (isWide) {
    ctx.moveTo(-80, h * 0.74);
    ctx.bezierCurveTo(w * 0.3, h * 0.2, w * 0.62, h * 0.96, w + 90, h * 0.26);
  } else {
    ctx.moveTo(-90, h * 0.28);
    ctx.bezierCurveTo(w * 0.48, h * 0.1, w * 0.22, h * 0.78, w + 100, h * 0.66);
  }
  ctx.stroke();

  ctx.globalAlpha = 0.22;
  ctx.lineWidth = isWide ? 56 : 48;
  ctx.strokeStyle = '#B8FF3C';
  ctx.beginPath();
  if (isWide) {
    ctx.moveTo(-60, h * 0.24);
    ctx.bezierCurveTo(w * 0.36, h * 0.86, w * 0.7, h * 0.16, w + 60, h * 0.78);
  } else {
    ctx.moveTo(w + 60, h * 0.18);
    ctx.bezierCurveTo(w * 0.2, h * 0.44, w * 0.85, h * 0.74, -60, h * 0.88);
  }
  ctx.stroke();
  ctx.restore();

  // Subtle dark readability vignette so white Baloo 2 typography pops at AAA contrast
  const vignette = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.18, w * 0.5, h * 0.5, w * 0.9);
  vignette.addColorStop(0, 'rgba(9, 8, 26, 0.14)');
  vignette.addColorStop(1, 'rgba(9, 8, 26, 0.44)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
}

function drawCover2D(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  size: number,
  radius: number,
  accent: string,
  fallbackTitle: string
): void {
  // Subtle geometric 2D offset ring (no dark box)
  drawRoundedRect(ctx, x - 8, y - 8, size + 16, size + 16, radius + 6);
  ctx.strokeStyle = `${accent}AA`;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.clip();
  if (img) {
    const iw = img.naturalWidth || img.width || size;
    const ih = img.naturalHeight || img.height || size;
    const side = Math.min(iw, ih);
    const sx = (iw - side) / 2;
    const sy = (ih - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, x, y, size, size);
  } else {
    const grad = ctx.createLinearGradient(x, y, x + size, y + size);
    grad.addColorStop(0, accent);
    grad.addColorStop(0.55, '#3E125E');
    grad.addColorStop(1, '#121038');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, size, size);

    const markH = size * 0.48;
    const markW = (markH * PMUSIC_P_MARK_WIDTH) / PMUSIC_P_MARK_HEIGHT;
    drawVectorPath(
      ctx,
      PMUSIC_P_MARK_PATH,
      PMUSIC_P_MARK_WIDTH,
      PMUSIC_P_MARK_HEIGHT,
      x + (size - markW) / 2,
      y + (size - markH) / 2,
      markH,
      'rgba(255,255,255,0.94)'
    );

    if (size >= 200 && fallbackTitle) {
      ctx.font = `700 22px ${DISPLAY_FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(fitText(ctx, fallbackTitle, size - 48), x + size / 2, y + size - 22);
    }
  }
  ctx.restore();
}

function drawPillBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  rightAlignX: number | null,
  leftAlignX: number | null,
  y: number,
  height: number,
  bg: string,
  fg: string
): number {
  ctx.font = `700 22px ${DISPLAY_FONT}`;
  const textW = ctx.measureText(text).width;
  const pillW = Math.ceil(textW + 44);
  const x = rightAlignX !== null ? rightAlignX - pillW : (leftAlignX ?? 0);

  drawRoundedRect(ctx, x, y, pillW, height, height / 2);
  ctx.fillStyle = bg;
  ctx.fill();

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + pillW / 2, y + height / 2 + 1);
  return pillW;
}

interface HonestMetricLine {
  label: string;
  value: string;
  accent: string;
}

function formatHoursOneDecimal(hoursExact: number): string {
  return hoursExact.toLocaleString('es-ES', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function buildHonestMetrics(summary: RecapSummary): HonestMetricLine[] {
  const out: HonestMetricLine[] = [];

  const timeMain =
    summary.totalMinutes > 0
      ? `${summary.totalMinutesFormatted} min`
      : `${summary.totalSeconds.toLocaleString('es-ES')} s`;
  const timeValue =
    summary.totalHoursExact >= 1
      ? `${timeMain} · ${formatHoursOneDecimal(summary.totalHoursExact)} h`
      : timeMain;
  out.push({ label: 'Tiempo escuchado', value: timeValue, accent: '#00D4FF' });

  if (summary.longestStreakDays > 0) {
    out.push({
      label: 'Mejor racha',
      value: `${summary.longestStreakDays} ${summary.longestStreakDays === 1 ? 'día' : 'días'}`,
      accent: '#FF9F1C',
    });
  } else if (summary.activeDays > 0) {
    out.push({
      label: 'Días con música',
      value: `${summary.activeDays} ${summary.activeDays === 1 ? 'día' : 'días'}`,
      accent: '#FF9F1C',
    });
  }

  if (summary.personality) {
    out.push({
      label: 'Personalidad',
      value: summary.personality.title,
      accent: '#B8FF3C',
    });
  } else if (summary.hasClassifiedGenres && summary.topGenres[0]?.genre) {
    out.push({
      label: 'Género #1',
      value: summary.topGenres[0].genre,
      accent: '#10E89A',
    });
  } else if (summary.totalPlays > 0) {
    out.push({
      label: 'Escuchas reales',
      value: `${summary.totalPlays.toLocaleString('es-ES')}`,
      accent: '#FF3385',
    });
  }

  return out.slice(0, 3);
}

/**
 * Draws an open unboxed metric block directly over the vibrant plasma canvas
 * using only an accent bar + editorial typography (no rectangles!).
 */
function drawOpenMetric(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  maxW: number,
  item: HonestMetricLine
): void {
  drawRoundedRect(ctx, x, y, 42, 6, 3);
  ctx.fillStyle = item.accent;
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `600 20px ${BODY_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.fillText(fitText(ctx, item.label, maxW), x, y + 16);

  ctx.font = `800 36px ${HERO_FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(fitText(ctx, item.value, maxW), x, y + 46);
}

async function renderVerticalCard(ctx: CanvasRenderingContext2D, summary: RecapSummary): Promise<void> {
  drawVibrantThermalBackdrop2D(ctx, VERTICAL_W, VERTICAL_H, false);

  const marginX = 84;
  const contentW = VERTICAL_W - marginX * 2;
  const topTrack = summary.topTracks[0];
  const topArtist = summary.topArtists[0];
  const heroImg = await loadCanvasSafeCover(
    topTrack?.key,
    topTrack?.thumbnailUrl ?? topArtist?.thumbnailUrl
  );

  // 1. Brand Header (floating directly over plasma)
  drawPMusicSquircle(ctx, marginX, 88, 68, '#00D4FF');
  drawVectorPath(
    ctx,
    PMUSIC_WORDMARK_PATH,
    PMUSIC_WORDMARK_WIDTH,
    PMUSIC_WORDMARK_HEIGHT,
    marginX + 86,
    98,
    48,
    '#FFFFFF'
  );

  drawPillBadge(
    ctx,
    `Recap ${summary.periodLabel}`,
    VERTICAL_W - marginX,
    null,
    96,
    52,
    '#FFFFFF',
    '#09081A'
  );

  if (summary.startedFromLabel) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = `600 18px ${BODY_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.fillText(`Registro real ${summary.startedFromLabel}`, VERTICAL_W - marginX, 160);
  }

  // 2. Hero #1 Artwork + Bleed Headline
  const artSize = 480;
  const artX = (VERTICAL_W - artSize) / 2;
  const artY = 248;
  drawCover2D(ctx, heroImg, artX, artY, artSize, 36, '#FF3385', topTrack?.title ?? 'pMusic');

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `700 22px ${DISPLAY_FONT}`;
  ctx.fillStyle = '#B8FF3C';
  ctx.fillText(
    topTrack ? 'Tu canción #1' : `Tu música en ${summary.periodLabel}`,
    VERTICAL_W / 2,
    760
  );

  ctx.font = `800 54px ${HERO_FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(
    fitText(ctx, topTrack?.title ?? 'Tu historia sonora', contentW - 32),
    VERTICAL_W / 2,
    794
  );

  ctx.font = `600 28px ${EDITORIAL_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillText(
    fitText(
      ctx,
      topTrack?.subtitle ?? `${summary.totalPlays.toLocaleString('es-ES')} escuchas reales`,
      contentW - 60
    ),
    VERTICAL_W / 2,
    862
  );

  // Subtle horizontal hairline divider (no boxes!)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(marginX, 930, contentW, 2);

  // 3. Unboxed Dual Parallel Rankings with central vertical hairline
  const colGap = 56;
  const colW = (contentW - colGap) / 2;
  const leftX = marginX;
  const rightX = marginX + colW + colGap;
  const rankY = 964;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.fillRect(marginX + colW + colGap / 2, rankY, 2, 470);

  const drawOpenRankColumn = (
    x: number,
    heading: string,
    accent: string,
    items: Array<{ title: string; meta: string }>
  ) => {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `700 24px ${DISPLAY_FONT}`;
    ctx.fillStyle = accent;
    ctx.fillText(heading, x, rankY);

    let rowY = rankY + 52;
    items.slice(0, 5).forEach((item, idx) => {
      ctx.font = `800 36px ${HERO_FONT}`;
      ctx.fillStyle = idx === 0 ? accent : 'rgba(255, 255, 255, 0.52)';
      ctx.fillText(`${idx + 1}`, x, rowY);

      ctx.font = `700 26px ${BODY_FONT}`;
      ctx.fillStyle = idx === 0 ? '#FFFFFF' : 'rgba(255, 255, 255, 0.9)';
      ctx.fillText(fitText(ctx, item.title, colW - 48), x + 42, rowY + 3);

      ctx.font = `500 18px ${BODY_FONT}`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillText(fitText(ctx, item.meta, colW - 48), x + 42, rowY + 35);

      rowY += 84;
    });
  };

  drawOpenRankColumn(
    leftX,
    'Top Canciones',
    '#00D4FF',
    summary.topTracks.slice(0, 5).map((t) => ({
      title: t.title,
      meta: t.subtitle || `${t.plays} escuchas`,
    }))
  );

  drawOpenRankColumn(
    rightX,
    'Top Artistas',
    '#B8FF3C',
    summary.topArtists.slice(0, 5).map((a) => ({
      title: a.title,
      meta: `${a.minutes.toLocaleString('es-ES')} min · ${a.plays}×`,
    }))
  );

  // 4. Open Metrics Row (no boxes!)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(marginX, 1474, contentW, 2);

  const metrics = buildHonestMetrics(summary);
  const mGap = 28;
  const mW = (contentW - mGap * Math.max(0, metrics.length - 1)) / Math.max(1, metrics.length);
  metrics.forEach((m, idx) => {
    drawOpenMetric(ctx, marginX + idx * (mW + mGap), 1512, mW, m);
  });

  if (summary.personality && summary.hasClassifiedGenres && summary.topGenres[0]?.genre) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `600 24px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#B8FF3C';
    ctx.fillText(
      `Género protagonista: ${summary.topGenres[0].genre} (${summary.topGenres[0].percent}%)`,
      VERTICAL_W / 2,
      1654
    );
  }

  // 5. Footer Signature
  ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.fillRect(marginX, 1764, contentW, 2);

  drawVectorPath(
    ctx,
    PMUSIC_P_MARK_PATH,
    PMUSIC_P_MARK_WIDTH,
    PMUSIC_P_MARK_HEIGHT,
    marginX,
    1796,
    40,
    '#FFFFFF'
  );

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 24px ${DISPLAY_FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Hecho con pMusic', marginX + 52, 1816);

  ctx.textAlign = 'right';
  ctx.font = `600 22px ${MONO_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.fillText(
    `${summary.totalPlays.toLocaleString('es-ES')} escuchas · ${summary.uniqueArtists} artistas`,
    VERTICAL_W - marginX,
    1816
  );
}

async function renderWideCard(ctx: CanvasRenderingContext2D, summary: RecapSummary): Promise<void> {
  drawVibrantThermalBackdrop2D(ctx, WIDE_W, WIDE_H, true);

  const marginX = 96;
  const topTrack = summary.topTracks[0];
  const topArtist = summary.topArtists[0];

  const [heroImg, ...miniTrackImgs] = await Promise.all([
    loadCanvasSafeCover(topTrack?.key, topTrack?.thumbnailUrl ?? topArtist?.thumbnailUrl),
    ...summary.topTracks
      .slice(0, 5)
      .map((t) => loadCanvasSafeCover(t.key, t.thumbnailUrl)),
  ]);

  // 1. Top Band
  drawPMusicSquircle(ctx, marginX, 64, 64, '#00D4FF');
  drawVectorPath(
    ctx,
    PMUSIC_WORDMARK_PATH,
    PMUSIC_WORDMARK_WIDTH,
    PMUSIC_WORDMARK_HEIGHT,
    marginX + 84,
    73,
    46,
    '#FFFFFF'
  );

  const pillX = marginX + 266;
  const periodPillW = drawPillBadge(
    ctx,
    `Recap ${summary.periodLabel}`,
    null,
    pillX,
    72,
    48,
    '#FFFFFF',
    '#09081A'
  );

  if (summary.startedFromLabel) {
    drawPillBadge(
      ctx,
      summary.startedFromLabel,
      null,
      pillX + periodPillW + 14,
      74,
      44,
      'rgba(255, 255, 255, 0.16)',
      '#FFFFFF'
    );
  }

  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.font = `800 58px ${HERO_FONT}`;
  ctx.fillStyle = '#FFFFFF';
  const timeHero =
    summary.totalMinutes > 0
      ? `${summary.totalMinutesFormatted} min`
      : `${summary.totalSeconds.toLocaleString('es-ES')} s`;
  ctx.fillText(timeHero, WIDE_W - marginX, 54);

  ctx.font = `600 22px ${BODY_FONT}`;
  ctx.fillStyle = '#00D4FF';
  const subTime =
    summary.totalHoursExact >= 1
      ? `${formatHoursOneDecimal(summary.totalHoursExact)} h · ${summary.totalPlays.toLocaleString('es-ES')} escuchas`
      : `${summary.totalPlays.toLocaleString('es-ES')} escuchas reales`;
  ctx.fillText(subTime, WIDE_W - marginX, 118);

  // 2. Left Protagonist Column (x: 96..680, floating on plasma)
  const heroArtSize = 460;
  drawCover2D(ctx, heroImg, marginX, 198, heroArtSize, 32, '#FF3385', topTrack?.title ?? 'pMusic');

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `700 22px ${DISPLAY_FONT}`;
  ctx.fillStyle = '#B8FF3C';
  ctx.fillText(topTrack ? 'Tu canción #1' : 'Resumen del periodo', marginX, 688);

  ctx.font = `800 46px ${HERO_FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(fitText(ctx, topTrack?.title ?? 'Tu año en pMusic', 580), marginX, 722);

  ctx.font = `600 26px ${EDITORIAL_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
  ctx.fillText(
    fitText(ctx, topTrack?.subtitle ?? `${summary.uniqueArtists} artistas escuchados`, 580),
    marginX,
    782
  );

  if (summary.personality) {
    drawPillBadge(
      ctx,
      summary.personality.title,
      null,
      marginX,
      840,
      48,
      'rgba(255, 255, 255, 0.16)',
      '#FFFFFF'
    );
  } else if (summary.hasClassifiedGenres && summary.topGenres[0]?.genre) {
    drawPillBadge(
      ctx,
      summary.topGenres[0].genre,
      null,
      marginX,
      840,
      48,
      'rgba(184, 255, 60, 0.2)',
      '#B8FF3C'
    );
  }

  // 3. Right Editorial Zone (unboxed rankings separated by thin hairlines)
  const rightZoneX = 744;
  const colW = 516;
  const tracksX = rightZoneX;
  const artistsX = rightZoneX + colW + 48;
  const colsTopY = 200;

  // Vertical hairline between Top Canciones & Top Artistas
  ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.fillRect(rightZoneX + colW + 23, colsTopY, 2, 530);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `700 24px ${DISPLAY_FONT}`;
  ctx.fillStyle = '#00D4FF';
  ctx.fillText('Top Canciones', tracksX, colsTopY);

  let rowY = colsTopY + 54;
  summary.topTracks.slice(0, 5).forEach((t, idx) => {
    const thumbImg = miniTrackImgs[idx] ?? null;
    drawCover2D(ctx, thumbImg, tracksX, rowY, 58, 14, '#FF3385', t.title);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `800 30px ${HERO_FONT}`;
    ctx.fillStyle = idx === 0 ? '#00D4FF' : 'rgba(255, 255, 255, 0.55)';
    ctx.fillText(`${idx + 1}`, tracksX + 76, rowY + 4);

    ctx.font = `700 25px ${BODY_FONT}`;
    ctx.fillStyle = idx === 0 ? '#FFFFFF' : 'rgba(255, 255, 255, 0.9)';
    ctx.fillText(fitText(ctx, t.title, colW - 180), tracksX + 110, rowY + 3);

    ctx.font = `500 18px ${BODY_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillText(fitText(ctx, t.subtitle || '', colW - 180), tracksX + 110, rowY + 34);

    ctx.textAlign = 'right';
    ctx.font = `600 20px ${MONO_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.fillText(`${t.plays}×`, tracksX + colW - 6, rowY + 16);

    rowY += 94;
  });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `700 24px ${DISPLAY_FONT}`;
  ctx.fillStyle = '#B8FF3C';
  ctx.fillText('Top Artistas', artistsX, colsTopY);

  let artRowY = colsTopY + 54;
  summary.topArtists.slice(0, 5).forEach((a, idx) => {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `800 32px ${HERO_FONT}`;
    ctx.fillStyle = idx === 0 ? '#B8FF3C' : 'rgba(255, 255, 255, 0.55)';
    ctx.fillText(`${idx + 1}`, artistsX, artRowY + 4);

    ctx.font = `700 26px ${BODY_FONT}`;
    ctx.fillStyle = idx === 0 ? '#FFFFFF' : 'rgba(255, 255, 255, 0.9)';
    ctx.fillText(fitText(ctx, a.title, colW - 160), artistsX + 44, artRowY + 4);

    ctx.font = `500 18px ${BODY_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillText(
      `${a.plays} ${a.plays === 1 ? 'escucha' : 'escuchas'}`,
      artistsX + 44,
      artRowY + 36
    );

    ctx.textAlign = 'right';
    ctx.font = `600 20px ${MONO_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.fillText(`${a.minutes.toLocaleString('es-ES')} min`, artistsX + colW, artRowY + 16);

    artRowY += 94;
  });

  // 4. Open Habits & Context Horizontal Strip (separated by horizontal hairline, zero boxes!)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(rightZoneX, 756, 1080, 2);

  const wideMetrics: HonestMetricLine[] = [];
  if (summary.longestStreakDays > 0) {
    wideMetrics.push({
      label: 'Mejor racha',
      value: `${summary.longestStreakDays} ${summary.longestStreakDays === 1 ? 'día' : 'días'}`,
      accent: '#FF9F1C',
    });
  }
  if (summary.activeDays > 0) {
    wideMetrics.push({
      label: 'Días activos',
      value: `${summary.activeDays}`,
      accent: '#00D4FF',
    });
  }
  if (summary.hasClassifiedGenres && summary.topGenres[0]?.genre) {
    wideMetrics.push({
      label: 'Género #1',
      value: summary.topGenres[0].genre,
      accent: '#10E89A',
    });
  } else if (summary.totalPlays > 0) {
    wideMetrics.push({
      label: 'Momento pico',
      value: `${summary.habits.peakSlot} · ${String(summary.habits.peakHour).padStart(2, '0')}:00`,
      accent: '#B8FF3C',
    });
  }

  if (wideMetrics.length > 0) {
    const gap = 36;
    const totalW = 1080;
    const itemW = (totalW - gap * (wideMetrics.length - 1)) / wideMetrics.length;
    wideMetrics.slice(0, 3).forEach((m, idx) => {
      drawOpenMetric(ctx, rightZoneX + idx * (itemW + gap), 792, itemW, m);
    });
  }

  // 5. Footer Signature
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = `600 22px ${DISPLAY_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.fillText(`pMusic Recap · ${summary.periodLabel}`, WIDE_W - marginX, 1002);
}

/**
 * Generates a crisp 2D iridescent pMusic collectible PNG in either:
 * - 'vertical' (1080×1920, 9:16 Stories)
 * - 'wide' (1920×1080, 16:9 Desktop/TV/X)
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
