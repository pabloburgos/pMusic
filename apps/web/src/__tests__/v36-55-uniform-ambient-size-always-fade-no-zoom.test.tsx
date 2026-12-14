import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectSolidCoverBackground } from '../utils/cover-color.ts';

describe('v0.36.55 uniform mobile ambient cover size, always-on soft bottom gradient, zero cover zoom & bottom-edge color match', () => {
  it('keeps identical ambient cover height and playback bar position regardless of solid vs photo cover, and always applies bottom gradient in both normal and queue peek modes', () => {
    const overlaysSrc = readFileSync(resolve(__dirname, '../components/Overlays.tsx'), 'utf8');
    expect(overlaysSrc).toContain(
      "const coverFrameHeightClass = isPeeked\n                  ? 'h-[min(100vw,46dvh)]'\n                  : 'h-[56dvh]';"
    );
    expect(overlaysSrc).not.toContain('h-[min(100vw,54dvh)]');
    const maskBlock = overlaysSrc.slice(
      overlaysSrc.indexOf('const maskGrad ='),
      overlaysSrc.indexOf('const coverFrameHeightClass')
    );
    expect(maskBlock).not.toContain('undefined');
    expect(maskBlock).toContain('rgba(0,0,0,0.68) 89%, transparent 100%');
    expect(maskBlock).toContain('rgba(0,0,0,0.22) 95%, transparent 100%');
  });

  it('uses pure opacity crossfade with zero zoom/scale in pmAmbientCoverIn & pmAmbientCoverOut', () => {
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf8');
    const inBlock = cssSrc.slice(
      cssSrc.indexOf('@keyframes pmAmbientCoverIn'),
      cssSrc.indexOf('@keyframes pmAmbientCoverOut')
    );
    const outBlock = cssSrc.slice(
      cssSrc.indexOf('@keyframes pmAmbientCoverOut'),
      cssSrc.indexOf('.pm-ambient-cover-in')
    );
    expect(inBlock).not.toContain('scale(');
    expect(outBlock).not.toContain('scale(');
  });

  it('blends solid background color toward exact bottom edge pixels so off-white covers match the bottom shade cleanly while keeping pure white #ffffff', () => {
    const w = 32;
    const h = 32;

    // Pure white with centered logo -> #ffffff
    const pureWhite = new Uint8ClampedArray(w * h * 4);
    // Warm off-white cover whose bottom strip is slightly warmer cream [244, 240, 232] vs top [250, 250, 248]
    const warmBottom = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const center = x >= 11 && x <= 20 && y >= 11 && y <= 20;
        pureWhite[idx] = center ? 20 : 255;
        pureWhite[idx + 1] = center ? 20 : 255;
        pureWhite[idx + 2] = center ? 20 : 255;
        pureWhite[idx + 3] = 255;

        if (center) {
          warmBottom[idx] = 24;
          warmBottom[idx + 1] = 24;
          warmBottom[idx + 2] = 28;
        } else if (y >= h - 2) {
          warmBottom[idx] = 244;
          warmBottom[idx + 1] = 238;
          warmBottom[idx + 2] = 228;
        } else {
          warmBottom[idx] = 250;
          warmBottom[idx + 1] = 249;
          warmBottom[idx + 2] = 246;
        }
        warmBottom[idx + 3] = 255;
      }
    }

    expect(detectSolidCoverBackground(pureWhite, w, h).hex).toBe('#ffffff');
    const warmRes = detectSolidCoverBackground(warmBottom, w, h);
    expect(warmRes.isSolid).toBe(true);
    expect(warmRes.bottomMatchesBg).toBe(true);
    // Should be weighted toward the bottom edge's warmer values (b closer to 228 than 246)
    expect(warmRes.rgb[2]).toBeLessThan(238);
  });
});
