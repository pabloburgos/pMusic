// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readRepoFile = (rel: string) =>
  readFileSync(resolve(__dirname, '../../../..', rel), 'utf8');

describe('v0.36.59 sidecar OOM fix, native Rust updater fallback, and vivid Pintura backdrop', () => {
  it('removes eager Innertube warmUp() from sidecar startup and reclaims AST parse garbage lazily', () => {
    const apiSrc = readRepoFile('packages/providers/src/api-handler.ts');
    expect(apiSrc).not.toContain('warmUp?.()');
    expect(apiSrc).not.toContain('queueMicrotask');

    const ytSrc = readRepoFile('packages/providers/src/yt-stream.ts');
    expect(ytSrc).toContain('const ytClient = await Innertube.create(');
    expect(ytSrc).toContain('globalThis as { gc?: () => void }).gc?.()');

    const libRs = readRepoFile('apps/desktop-tauri/src-tauri/src/lib.rs');
    expect(libRs).toContain('--max-old-space-size=384');
    expect(libRs).toContain('--expose-gc');
  });

  it('adds native Rust download_tauri_update fallback and manual installer download button', () => {
    const libRs = readRepoFile('apps/desktop-tauri/src-tauri/src/lib.rs');
    expect(libRs).toContain('fn download_tauri_update(url: String, version: String)');
    expect(libRs).toContain('download_tauri_update,');
    expect(libRs).toContain('github.com');
    expect(libRs).toContain('githubusercontent.com');

    const bridgeSrc = readRepoFile('apps/web/src/platform/web-bridge.ts');
    expect(bridgeSrc).toContain('export async function downloadTauriUpdateNative(');

    const updaterSrc = readRepoFile('apps/web/src/utils/app-updater.ts');
    expect(updaterSrc).toContain('downloadTauriUpdateNative(exeUrl, targetVersion)');
    expect(updaterSrc).toContain('No se pudo ejecutar el instalador de Windows.');

    const modalSrc = readRepoFile('apps/web/src/components/UpdateModal.tsx');
    expect(modalSrc).toContain('data-testid="update-manual-download-btn"');
    expect(modalSrc).toContain('Descargar manualmente');
    expect(modalSrc).toContain('openExternalUrl');
  });

  it('restores vivid oil-paint marbling in ExoticBackdropCanvas without muddy blur(4px)', () => {
    const exoticSrc = readRepoFile('apps/web/src/components/ExoticBackdropCanvas.tsx');
    expect(exoticSrc).toContain('const TEX_SIZE = 256;');
    expect(exoticSrc).toContain('const NOISE_TEX_SIZE = 128;');
    expect(exoticSrc).toContain('for (let pass = 0; pass < 1; pass++)');
    expect(exoticSrc).toContain("const pass2Dim = style === 'paint' ? 64 : 36;");
    expect(exoticSrc).toContain('vec2 q = p * 0.14;');
    expect(exoticSrc).toContain("style === 'paint' ? 'blur(1.5px)' : 'blur(2.5px)'");
    expect(exoticSrc).not.toContain("cOut.filter = 'blur(4px)'");
  });
});
