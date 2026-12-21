import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rasterizeSvgDataUrlToImage } from '../utils/playlist-cover-designer.ts';

const webSrc = resolve(__dirname, '..');
const readSrc = (rel: string) => readFileSync(resolve(webSrc, rel), 'utf8');

describe('v0.36.61 HD playlist & Daily Mix banners', () => {
  it('upgrades cover designer prefetch to 512px HD JPEGs with high smoothing and HD CDN urls', () => {
    const src = readSrc('utils/playlist-cover-designer.ts');
    expect(src).toContain("import { upgradeCoverUrlToHd } from './image-opt.ts';");
    expect(src).toContain('targetSize = 512');
    expect(src).toContain('quality = 0.86');
    expect(src).toContain('upgradeCoverUrlToHd(url)');
    expect(src).toContain("ctx.imageSmoothingQuality = 'high'");
    expect(src).toContain('export async function rasterizeSvgDataUrlToImage(');
    expect(src).not.toContain('canvas.width = 160;');
    expect(src).not.toContain("canvas.toDataURL('image/jpeg', 0.62)");
  });

  it('rasterizeSvgDataUrlToImage safely passes through non-SVG data URLs', async () => {
    const nonSvg = 'data:image/webp;base64,AAAA';
    const out = await rasterizeSvgDataUrlToImage(nonSvg, 1600, 540, 0.9);
    expect(out).toBe(nonSvg);
  });

  it('rasterizeSvgDataUrlToImage falls back cleanly to SVG when Image decoding is unavailable', async () => {
    const svg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>');
    const origImage = globalThis.Image;
    // @ts-expect-error testing missing Image fallback
    globalThis.Image = undefined;
    try {
      const out = await rasterizeSvgDataUrlToImage(svg, 1600, 540, 0.9);
      expect(out).toBe(svg);
    } finally {
      globalThis.Image = origImage;
    }
  });

  it('PlaylistAppearanceModal rasterizes saved covers (640x640) and banners (1600x540) to HD', () => {
    const src = readSrc('components/PlaylistAppearanceModal.tsx');
    expect(src).toContain('rasterizeSvgDataUrlToImage(designedPreviewUrl, 640, 640, 0.90)');
    expect(src).toContain('rasterizeSvgDataUrlToImage(designedBannerUrl, 1600, 540, 0.90)');
    expect(src).toContain('compressImageFileToDataUrl(file, 640, 640)');
    expect(src).toContain('compressImageFileToDataUrl(file, 1600, 560)');
  });

  it('playlist-artwork compresses uploads with high smoothing at 0.90 quality', () => {
    const src = readSrc('utils/playlist-artwork.ts');
    expect(src).toContain("ctx.imageSmoothingQuality = 'high'");
    expect(src).toContain("canvas.toDataURL('image/webp', 0.90)");
    expect(src).toContain("canvas.toDataURL('image/jpeg', 0.90)");
  });

  it('Screens hero banner upgrades non-data playlist banner URLs using banner slot', () => {
    const src = readSrc('components/Screens.tsx');
    expect(src).toContain("src={optimizeArtworkUrl(resolvedBanner, 'banner')}");
  });

  it('Daily Mix hero banner and cache use row-sized tiles, 1600x560 canvas, and v2 cache DB', () => {
    const heroSrc = readSrc('components/DailyMixHeroBanner.tsx');
    expect(heroSrc).toContain("optimizeArtworkUrl(tile.url, 'row')");
    expect(heroSrc).not.toContain("optimizeArtworkUrl(tile.url, 'thumb')");

    const cacheSrc = readSrc('utils/daily-mix-banner-cache.ts');
    expect(cacheSrc).toContain("const DB_NAME = 'pmusic_daily_banner_cache_v2';");
    expect(cacheSrc).toContain('const W = 1600;');
    expect(cacheSrc).toContain('const H = 560;');
    expect(cacheSrc).toContain("ctx.imageSmoothingQuality = 'high'");
    expect(cacheSrc).toContain("optimizeArtworkUrl(u, 'row')");
    expect(cacheSrc).toContain("optimizeArtworkUrl(rawUrl, 'row')");
    expect(cacheSrc).not.toContain("optimizeArtworkUrl(u, 'thumb')");
    expect(cacheSrc).not.toContain("optimizeArtworkUrl(rawUrl, 'thumb')");
  });

  it('restores vivid silky Pintura & concentric Pulso shaders with C2 quintic 128px noise', () => {
    const exoticSrc = readSrc('components/ExoticBackdropCanvas.tsx');
    expect(exoticSrc).toContain('const NOISE_TEX_SIZE = 128;');
    expect(exoticSrc).toContain('const quintic = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);');
    expect(exoticSrc).toContain("const pass2Dim = style === 'paint' ? 38 : 30;");
    expect(exoticSrc).toContain('float ringCrest = pow(smoothstep(0.24, 0.98, wave1), 1.65);');
    expect(exoticSrc).toContain('const scale = isMobileLike ? 0.38 : 0.48;');
    expect(exoticSrc).not.toContain("cOut.filter = 'blur(4px)';");
  });

  it('makes Connect playback transfer reliable with centered compact queue, session persistence, and auto-reconnect', () => {
    const syncSrc = readFileSync(resolve(webSrc, '../../../packages/sync/src/sync-engine.ts'), 'utf8');
    expect(syncSrc).toContain('const BROADCAST_MAX_QUEUE_TRACKS = 24;');
    expect(syncSrc).toContain('function compactTrackForTransfer(');
    expect(syncSrc).toContain('function buildCenteredTransferQueue(');
    expect(syncSrc).toContain('this.realtimeIntentionalClose');
    expect(syncSrc).toContain("status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED'");
    expect(syncSrc).toContain('}, 1200);');

    const storeSrc = readSrc('store/usePMusicStore.ts');
    expect(storeSrc).toContain('function persistActivePlaybackSession(');
    expect(storeSrc).toContain('persistActivePlaybackSession(true);');
    expect(storeSrc).toContain('preserveQueueOrder: true');
    expect(storeSrc).toContain('const livePosSec = Math.max(0, getLivePlaybackPosition().positionSec);');
    expect(storeSrc).toContain('lastTransferReceivedAtMs >= startedAt');
  });

  it('renders borderless pMusic-style transport controls and clear Enviar allí / Traer aquí buttons in Connect card', () => {
    const overlaysSrc = readSrc('components/Overlays.tsx');
    const connectIdx = overlaysSrc.indexOf('DevicesConnectSheetInner');
    const connectEnd = overlaysSrc.indexOf('export const JamInviteModal', connectIdx);
    const connectSlice = overlaysSrc.slice(connectIdx, connectEnd);

    expect(connectSlice).toContain('Enviar allí');
    expect(connectSlice).toContain('Traer aquí');
    expect(connectSlice).not.toContain('Transferir aquí');
    expect(connectSlice).toContain('<RoundedPlayIcon className="h-8 w-8 translate-x-[1.5px]" />');
    expect(connectSlice).toContain('<RoundedPauseIcon className="h-8 w-8" />');
    expect(connectSlice).not.toContain('bg-white text-[#070709] shadow-md transition-transform');

    const hubSrc = readSrc('components/MobileHubPage.tsx');
    expect(hubSrc).toContain('Enviar allí');
  });
});
