import {
  COVER_PHOTO_FILTERS,
  buildPhotoStudioDefsAndOverlays,
  type CoverDesignBackground,
  type CoverFrameStyleId,
  type CoverLightLeakId,
  type PhotoStudioEffectSpec,
} from './playlist-cover-designer.ts';

export interface BannerPresetDefinition {
  readonly id:
    | 'panoramic-aura'
    | 'cinema-wall'
    | 'angled-ribbon'
    | 'oil-panoramic'
    | 'ink-horizon'
    | 'fluted-wide'
    | 'motion-wide'
    | 'split-duo-wide'
    | 'film-strip-wide'
    | 'polaroid-line'
    | 'spotlight-stage'
    | 'monochrome-noir';
  readonly label: string;
  readonly description: string;
  readonly defaultFilterId: string;
  readonly defaultBlur: number;
  readonly defaultPaint: number;
  readonly defaultInkBleed: number;
  readonly defaultTint: number;
  readonly defaultGrain: boolean;
  readonly defaultExposure?: number;
  readonly defaultContrast?: number;
  readonly defaultSaturation?: number;
  readonly defaultWarmth?: number;
  readonly defaultVignette?: number;
  readonly defaultBloom?: number;
  readonly defaultLightLeak?: CoverLightLeakId;
  readonly defaultFrameStyle?: CoverFrameStyleId;
}

export const COVER_BANNER_PRESETS: readonly BannerPresetDefinition[] = [
  {
    id: 'panoramic-aura',
    label: 'Aura Panorámica',
    description: 'Desenfoque suave y cálido con el color real de tus carátulas',
    defaultFilterId: 'natural',
    defaultBlur: 18,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 34,
    defaultGrain: true,
    defaultBloom: 24,
    defaultVignette: 34,
  },
  {
    id: 'cinema-wall',
    label: 'Muro Cine',
    description: 'Cinco paneles panorámicos inclinados con tus portadas',
    defaultFilterId: 'cinema',
    defaultBlur: 0,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 34,
    defaultGrain: true,
    defaultContrast: 106,
    defaultVignette: 30,
  },
  {
    id: 'angled-ribbon',
    label: 'Cinta 6 Fotos',
    description: 'Mosaico panorámico de 6 carátulas con inclinación sutil',
    defaultFilterId: 'natural',
    defaultBlur: 0,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 30,
    defaultGrain: true,
    defaultContrast: 105,
    defaultVignette: 28,
  },
  {
    id: 'oil-panoramic',
    label: 'Óleo Suave',
    description: 'Textura pictórica orgánica que respeta la nitidez de tu foto',
    defaultFilterId: 'warm-film',
    defaultBlur: 0,
    defaultPaint: 48,
    defaultInkBleed: 0,
    defaultTint: 28,
    defaultGrain: true,
    defaultContrast: 108,
    defaultSaturation: 118,
    defaultVignette: 32,
  },
  {
    id: 'ink-horizon',
    label: 'Ink Bleed Wide',
    description: 'Edición impresa sobre papel crema con textura de tinta limpia',
    defaultFilterId: 'gallery-cream',
    defaultBlur: 0,
    defaultPaint: 0,
    defaultInkBleed: 44,
    defaultTint: 16,
    defaultGrain: true,
    defaultContrast: 112,
    defaultVignette: 14,
  },
  {
    id: 'fluted-wide',
    label: 'Cristal Estriado',
    description: 'Láminas de vidrio óptico acanalado en horizonte panorámico',
    defaultFilterId: 'midnight',
    defaultBlur: 7,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 30,
    defaultGrain: false,
    defaultContrast: 106,
    defaultVignette: 30,
  },
  {
    id: 'motion-wide',
    label: 'Barrido Cine',
    description: 'Desenfoque direccional horizontal cinematográfico',
    defaultFilterId: 'cinema',
    defaultBlur: 18,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 32,
    defaultGrain: true,
    defaultContrast: 106,
    defaultVignette: 34,
  },
  {
    id: 'split-duo-wide',
    label: 'Dúo Panorámico',
    description: 'Díptico limpio: izquierda nítida y derecha atmosférica',
    defaultFilterId: 'natural',
    defaultBlur: 11,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 30,
    defaultGrain: false,
    defaultVignette: 28,
  },
  {
    id: 'film-strip-wide',
    label: 'Carrete 35mm',
    description: 'Cuatro fotogramas de película 35mm con perforaciones auténticas',
    defaultFilterId: 'mono-noir',
    defaultBlur: 0,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 26,
    defaultGrain: true,
    defaultContrast: 112,
    defaultVignette: 24,
  },
  {
    id: 'polaroid-line',
    label: 'Polaroids Wide',
    description: 'Cuatro instantáneas reveladas sobre fondo cinematográfico',
    defaultFilterId: 'warm-film',
    defaultBlur: 12,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 38,
    defaultGrain: true,
    defaultWarmth: 8,
    defaultVignette: 32,
  },
  {
    id: 'spotlight-stage',
    label: 'Halación Escenario',
    description: 'Carátula nítida centrada con bloom luminoso y fuga analógica',
    defaultFilterId: 'midnight',
    defaultBlur: 14,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 38,
    defaultGrain: true,
    defaultBloom: 44,
    defaultLightLeak: 'cinema-cool',
    defaultVignette: 36,
  },
  {
    id: 'monochrome-noir',
    label: 'Noir Editorial',
    description: 'Blanco y negro cinematográfico de alto contraste limpio',
    defaultFilterId: 'mono-noir',
    defaultBlur: 2,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 36,
    defaultGrain: true,
    defaultContrast: 120,
    defaultVignette: 38,
    defaultFrameStyle: 'hairline',
  },
] as const;

export type CoverBannerTemplateId = BannerPresetDefinition['id'];

export interface PlaylistBannerDesignConfig {
  templateId: CoverBannerTemplateId;
  filterId: string;
  customColor1?: string;
  photoDataUrls?: string[];
  selectedPhotoIndex?: number;
  focalX?: number; // 0.15 .. 0.85
  focalY?: number; // 0.15 .. 0.85
  blurAmount?: number;
  paintAmount?: number;
  inkBleedAmount?: number;
  tintOpacity?: number;
  grainEnabled?: boolean;
  /** Genuine photographic studio controls */
  exposure?: number;
  contrast?: number;
  saturation?: number;
  warmth?: number;
  vignette?: number;
  bloomAmount?: number;
  lightLeak?: CoverLightLeakId;
  frameStyle?: CoverFrameStyleId;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const norm =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(norm, 16);
  if (!Number.isFinite(n)) return [18, 18, 24];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(a: string, b: string, ratio: number): string {
  const [r1, g1, b1] = hexToRgbTuple(a);
  const [r2, g2, b2] = hexToRgbTuple(b);
  const t = Math.max(0, Math.min(1, ratio));
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const bl = Math.round(b1 + (b2 - b1) * t);
  return `#${[r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function wrapFilters(innerSvg: string, filterIds: string[]): string {
  return filterIds.reduceRight(
    (acc, fid) => (fid ? `<g filter="url(#${fid})">${acc}</g>` : acc),
    innerSvg
  );
}

interface BannerTileResult {
  clipDef: string;
  markup: string;
}

function renderBannerTile(
  clipId: string,
  src: string | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
  fallbackFill: string
): BannerTileResult {
  const safeSrc = src && src.startsWith('data:image/') ? escapeXml(src) : '';
  const body = safeSrc
    ? `<image href="${safeSrc}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})"/>`
    : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fallbackFill}"/>`;
  return {
    clipDef: `<clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/></clipPath>`,
    markup: body,
  };
}

export function buildDesignedPlaylistBannerDataUrl(
  config: PlaylistBannerDesignConfig
): string {
  const preset =
    COVER_BANNER_PRESETS.find((p) => p.id === config.templateId) ??
    COVER_BANNER_PRESETS[0]!;
  const filterSpec: CoverDesignBackground =
    COVER_PHOTO_FILTERS.find((f) => f.id === config.filterId) ??
    COVER_PHOTO_FILTERS.find((f) => f.id === preset.defaultFilterId) ??
    COVER_PHOTO_FILTERS[0]!;

  const c2 = config.customColor1 || filterSpec.c2;
  const c3 = filterSpec.c3;
  const c1 = config.customColor1 ? mixHex(config.customColor1, '#07070B', 0.65) : filterSpec.c1;
  const isLightPaper = Boolean(filterSpec.isLight && !config.customColor1);

  const safePhotos = (config.photoDataUrls ?? []).filter(
    (u) => typeof u === 'string' && u.startsWith('data:image/')
  );
  const startIdx = config.selectedPhotoIndex ?? 0;
  const rotated =
    safePhotos.length > 0
      ? safePhotos.map((_, i) => safePhotos[(i + startIdx) % safePhotos.length]!)
      : [];
  const pickAt = (idx: number): string | undefined =>
    rotated.length > 0 ? rotated[idx % rotated.length] : undefined;

  const activeGradeId =
    filterSpec.filterKind === 'mono'
      ? 'bnMonoFilter'
      : filterSpec.filterKind === 'duotone'
        ? 'bnDuotoneFilter'
        : filterSpec.filterKind === 'warm'
          ? 'bnWarmFilter'
          : filterSpec.filterKind === 'cinema'
            ? 'bnCinemaFilter'
            : '';

  const focalX = Math.max(0.15, Math.min(0.85, config.focalX ?? 0.5));
  const focalY = Math.max(0.15, Math.min(0.85, config.focalY ?? 0.5));
  const panShiftX = Math.round((0.5 - focalX) * 260);
  const panShiftY = Math.round((0.5 - focalY) * 140);

  const blurAmount = config.blurAmount ?? preset.defaultBlur;
  const paintAmount = Math.max(0, Math.min(100, config.paintAmount ?? preset.defaultPaint));
  const inkBleedAmount = Math.max(
    0,
    Math.min(100, config.inkBleedAmount ?? preset.defaultInkBleed)
  );
  const tintOpacity = config.tintOpacity ?? preset.defaultTint;
  const hazeAlpha = Math.max(0.05, Math.min(0.86, tintOpacity / 100));
  const grainEnabled = config.grainEnabled ?? preset.defaultGrain;

  const studioSpec: PhotoStudioEffectSpec = {
    exposure: config.exposure ?? preset.defaultExposure ?? 0,
    contrast: config.contrast ?? preset.defaultContrast ?? 100,
    saturation: config.saturation ?? preset.defaultSaturation ?? 100,
    warmth: config.warmth ?? preset.defaultWarmth ?? 0,
    vignette: config.vignette ?? preset.defaultVignette ?? 28,
    bloomAmount: config.bloomAmount ?? preset.defaultBloom ?? 0,
    lightLeak: config.lightLeak ?? preset.defaultLightLeak ?? 'none',
    frameStyle: config.frameStyle ?? preset.defaultFrameStyle ?? 'none',
  };
  const studioFx = buildPhotoStudioDefsAndOverlays('bn', studioSpec, 1200, 400, isLightPaper, c3);

  const hero = pickAt(0);
  const second = pickAt(1) ?? hero;

  let bodySvg = '';
  const extraDefs: string[] = [...studioFx.defs];

  if (preset.id === 'cinema-wall') {
    const stripW = 224;
    const gap = 16;
    const panelMarkups: string[] = [];
    for (let i = 0; i < 5; i++) {
      const tile = renderBannerTile(
        `bcw-${i}`,
        pickAt(i),
        14 + i * (stripW + gap),
        -30,
        stripW,
        460,
        16,
        '#191922'
      );
      extraDefs.push(tile.clipDef);
      panelMarkups.push(tile.markup);
    }
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(
        `<g transform="translate(${Math.round(panShiftX * 0.4)}, ${Math.round(panShiftY * 0.4)}) rotate(-4 600 200)">${panelMarkups.join('\n')}</g>`,
        [activeGradeId]
      )}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'angled-ribbon') {
    const tileMarkups: string[] = [];
    for (let i = 0; i < 6; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const tile = renderBannerTile(
        `bar-${i}`,
        pickAt(i),
        -40 + col * 430,
        -40 + row * 240,
        412,
        224,
        18,
        '#181820'
      );
      extraDefs.push(tile.clipDef);
      tileMarkups.push(tile.markup);
    }
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(
        `<g transform="translate(${Math.round(panShiftX * 0.4)}, ${Math.round(panShiftY * 0.4)}) rotate(-5 600 200)">${tileMarkups.join('\n')}</g>`,
        [activeGradeId]
      )}
      <rect width="1200" height="400" fill="${c1}" fill-opacity="${(hazeAlpha * 0.44).toFixed(2)}"/>
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'oil-panoramic') {
    extraDefs.push(
      `<filter id="bnOilFilter" x="-8%" y="-8%" width="116%" height="116%"><feTurbulence type="turbulence" baseFrequency="0.018" numOctaves="3" seed="14" result="bnBrush"/><feDisplacementMap in="SourceGraphic" in2="bnBrush" scale="9" xChannelSelector="R" yChannelSelector="G"/></filter>`
    );
    const canvas = hero
      ? `<image href="${escapeXml(hero)}" x="${-120 + panShiftX}" y="${-140 + panShiftY}" width="1440" height="680" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="1200" height="400" fill="${c2}"/>`;
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(canvas, ['bnOilFilter', activeGradeId])}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'ink-horizon') {
    const paperBg = isLightPaper ? c1 : '#F2EDE2';
    extraDefs.push(
      `<filter id="bnInkFilter" x="-8%" y="-8%" width="116%" height="116%"><feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="3" seed="6" result="bnInkN"/><feDisplacementMap in="SourceGraphic" in2="bnInkN" scale="5.5" xChannelSelector="R" yChannelSelector="B"/></filter>`
    );
    const artTile = renderBannerTile(
      'bink-art',
      hero,
      90 + Math.round(panShiftX * 0.35),
      28,
      1020,
      344,
      14,
      '#18181D'
    );
    extraDefs.push(artTile.clipDef);
    bodySvg = `
      <rect width="1200" height="400" fill="${paperBg}"/>
      ${wrapFilters(artTile.markup, ['bnInkFilter', activeGradeId || 'bnMonoFilter'])}
      <rect width="1200" height="400" fill="${paperBg}" fill-opacity="${(hazeAlpha * 0.28).toFixed(2)}"/>
    `;
  } else if (preset.id === 'fluted-wide') {
    const count = 20;
    const fw = 1200 / count;
    const slices: string[] = [];
    for (let i = 0; i < count; i++) {
      const fx = Math.round(i * fw);
      const w = Math.ceil(fw) + 1;
      const src = i % 3 === 0 ? second : hero;
      const sx = -100 + panShiftX + (i % 2 === 0 ? -10 : 10);
      extraDefs.push(`<clipPath id="bf-${i}"><rect x="${fx}" y="0" width="${w}" height="400"/></clipPath>`);
      slices.push(
        `<g clip-path="url(#bf-${i})">
           ${
             src
               ? `<image href="${escapeXml(src)}" x="${sx}" y="${-120 + panShiftY}" width="1400" height="640" preserveAspectRatio="xMidYMid slice"/>`
               : `<rect x="${fx}" y="0" width="${w}" height="400" fill="${i % 2 === 0 ? c2 : c1}"/>`
           }
           <rect x="${fx}" y="0" width="${w}" height="400" fill="url(#bnFluteGrad)" opacity="${i % 2 === 0 ? '0.4' : '0.22'}"/>
         </g>`
      );
    }
    extraDefs.push(
      `<filter id="bnPrismBlur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${Math.max(3, Math.min(12, blurAmount))}"/></filter>`,
      `<linearGradient id="bnFluteGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#FFF" stop-opacity="0.28"/><stop offset="50%" stop-color="#FFF" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.34"/></linearGradient>`
    );
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(slices.join('\n'), ['bnPrismBlur', activeGradeId])}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'motion-wide') {
    extraDefs.push(
      `<filter id="bnMotionBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${Math.max(14, blurAmount + 6)} 2"/></filter>`
    );
    const bg = hero
      ? `<image href="${escapeXml(hero)}" x="${-160 + panShiftX}" y="${-140 + panShiftY}" width="1520" height="680" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="1200" height="400" fill="${c2}"/>`;
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(bg, ['bnMotionBlur', activeGradeId])}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'split-duo-wide') {
    extraDefs.push(
      `<filter id="bnDuetBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${Math.max(7, blurAmount)}"/></filter>`
    );
    const leftTile = renderBannerTile('bsd-l', hero, 0, 0, 596, 400, 0, '#18181E');
    const rightTile = renderBannerTile('bsd-r', second, 604, 0, 596, 400, 0, '#14141B');
    extraDefs.push(leftTile.clipDef, rightTile.clipDef);
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(leftTile.markup, [activeGradeId])}
      ${wrapFilters(rightTile.markup, ['bnDuetBlur', activeGradeId])}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'film-strip-wide') {
    const sprockets: string[] = [];
    for (let s = 0; s < 30; s++) {
      const sx = 24 + s * 39;
      sprockets.push(
        `<rect x="${sx}" y="14" width="20" height="12" rx="3" fill="rgba(255,255,255,0.18)"/>`,
        `<rect x="${sx}" y="374" width="20" height="12" rx="3" fill="rgba(255,255,255,0.18)"/>`
      );
    }
    const frames: string[] = [];
    for (let i = 0; i < 4; i++) {
      const tile = renderBannerTile(`bfm-${i}`, pickAt(i), 36 + i * 288, 44, 266, 312, 10, '#1A1A22');
      extraDefs.push(tile.clipDef);
      frames.push(tile.markup);
    }
    bodySvg = `
      <rect width="1200" height="400" fill="#09090D"/>
      ${sprockets.join('\n')}
      ${wrapFilters(frames.join('\n'), [activeGradeId])}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'polaroid-line') {
    extraDefs.push(
      `<filter id="bnPolBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${Math.max(8, blurAmount)}"/></filter>`,
      `<filter id="bnPolShadow" x="-15%" y="-15%" width="135%" height="135%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="0.62"/></filter>`
    );
    const bg = hero
      ? `<image href="${escapeXml(hero)}" x="${-120 + panShiftX}" y="${-140 + panShiftY}" width="1440" height="680" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="1200" height="400" fill="${c2}"/>`;
    const cards = [
      { x: 245, y: 205, rot: -10, src: pickAt(1) ?? hero },
      { x: 485, y: 192, rot: 5, src: hero },
      { x: 725, y: 205, rot: -6, src: pickAt(2) ?? hero },
      { x: 960, y: 196, rot: 9, src: pickAt(3) ?? second },
    ];
    const polMarkup = cards
      .map((card, idx) => {
        const tile = renderBannerTile(`bpl-${idx}`, card.src, -88, -100, 176, 176, 5, '#1D1D24');
        extraDefs.push(tile.clipDef);
        return `
          <g transform="translate(${card.x}, ${card.y}) rotate(${card.rot})" filter="url(#bnPolShadow)">
            <rect x="-102" y="-114" width="204" height="232" rx="10" fill="#F3EFE6"/>
            ${wrapFilters(tile.markup, [activeGradeId])}
          </g>`;
      })
      .join('\n');
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(bg, ['bnPolBlur'])}
      <rect width="1200" height="400" fill="${c1}" fill-opacity="${(hazeAlpha * 0.62).toFixed(2)}"/>
      ${polMarkup}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'spotlight-stage') {
    extraDefs.push(
      `<filter id="bnStageBlur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${Math.max(10, blurAmount)}"/></filter>`,
      `<filter id="bnStageDrop" x="-15%" y="-15%" width="135%" height="135%"><feDropShadow dx="0" dy="16" stdDeviation="18" flood-color="#000" flood-opacity="0.68"/></filter>`
    );
    const bg = hero
      ? `<image href="${escapeXml(hero)}" x="${-120 + panShiftX}" y="${-160 + panShiftY}" width="1440" height="720" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="1200" height="400" fill="${c2}"/>`;
    const heroX = Math.round(focalX * 1200 - 135);
    const heroTile = renderBannerTile('bst-hero', hero, heroX, 65, 270, 270, 20, '#1D1D24');
    extraDefs.push(heroTile.clipDef);
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(bg, ['bnStageBlur', activeGradeId])}
      <rect width="1200" height="400" fill="${c1}" fill-opacity="${(hazeAlpha * 0.52).toFixed(2)}"/>
      ${wrapFilters(
        `<g>
           ${heroTile.markup}
           <rect x="${heroX}" y="65" width="270" height="270" rx="20" fill="none" stroke="rgba(255,255,255,0.32)" stroke-width="1.6"/>
         </g>`,
        ['bnStageDrop', activeGradeId]
      )}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'monochrome-noir') {
    const blurN = Math.max(0, blurAmount);
    if (blurN > 0) {
      extraDefs.push(
        `<filter id="bnNoirBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurN}"/></filter>`
      );
    }
    const bg = hero
      ? `<image href="${escapeXml(hero)}" x="${-140 + panShiftX}" y="${-160 + panShiftY}" width="1480" height="720" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="1200" height="400" fill="#18181D"/>`;
    bodySvg = `
      <rect width="1200" height="400" fill="#070709"/>
      ${wrapFilters(bg, [blurN > 0 ? 'bnNoirBlur' : '', 'bnMonoFilter'])}
      <rect width="1200" height="400" fill="#070709" fill-opacity="${(hazeAlpha * 0.42).toFixed(2)}"/>
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else {
    // PANORAMIC AURA (default) — atmospheric soft focus of real covers, ZERO geometric circle blobs
    extraDefs.push(
      `<filter id="bnAuraBlur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${Math.max(10, blurAmount)}"/></filter>`
    );
    const p1 = hero
      ? `<image href="${escapeXml(hero)}" x="${-150 + panShiftX}" y="${-180 + panShiftY}" width="1500" height="760" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="1200" height="400" fill="${c2}"/>`;
    const p2 =
      second && second !== hero
        ? `<image href="${escapeXml(second)}" x="${440 + Math.round(panShiftX * 0.5)}" y="${-100 + panShiftY}" width="840" height="600" preserveAspectRatio="xMidYMid slice" opacity="0.48"/>`
        : '';
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(`${p1}${p2}`, ['bnAuraBlur', activeGradeId])}
      <rect width="1200" height="400" fill="${c1}" fill-opacity="${(hazeAlpha * 0.4).toFixed(2)}"/>
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  }

  const globalFx: string[] = [...studioFx.gradeFilterIds];
  if (paintAmount > 0 && preset.id !== 'oil-panoramic') globalFx.push('bnGlobalPaint');
  if (inkBleedAmount > 0 && preset.id !== 'ink-horizon') globalFx.push('bnGlobalInk');

  const [r1, g1, b1] = hexToRgbTuple(c1);
  const [r2, g2, b2] = hexToRgbTuple(c2);
  const [r3, g3, b3] = hexToRgbTuple(c3);

  const paintScale = Math.max(2, Math.min(9.5, (paintAmount / 100) * 9.5));
  const inkScale = Math.max(1.5, Math.min(5.5, (inkBleedAmount / 100) * 5.5));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 400" width="1200" height="400">
  <defs>
    ${extraDefs.join('\n    ')}
    <linearGradient id="bnEdgeVignette" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#050508" stop-opacity="0.18"/>
      <stop offset="55%" stop-color="#050508" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#050508" stop-opacity="0.72"/>
    </linearGradient>
    <filter id="bnMonoFilter"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="gamma" amplitude="1.05" exponent="1.05"/><feFuncG type="gamma" amplitude="1.05" exponent="1.05"/><feFuncB type="gamma" amplitude="1.05" exponent="1.05"/></feComponentTransfer></filter>
    <filter id="bnWarmFilter"><feColorMatrix type="matrix" values="1.1 0.05 0 0 0.015  0 1.02 0 0 0.01  0 0 0.88 0 0  0 0 0 1 0"/></filter>
    <filter id="bnCinemaFilter"><feColorMatrix type="matrix" values="0.96 0 0 0 0  0 1.03 0.04 0 0  0.03 0.04 1.1 0 0.015  0 0 0 1 0"/></filter>
    <filter id="bnDuotoneFilter" color-interpolation-filters="sRGB">
      <feColorMatrix type="matrix" values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 1 0"/>
      <feComponentTransfer>
        <feFuncR type="table" tableValues="${(r1 / 255).toFixed(3)} ${(r2 / 255).toFixed(3)} ${(r3 / 255).toFixed(3)}"/>
        <feFuncG type="table" tableValues="${(g1 / 255).toFixed(3)} ${(g2 / 255).toFixed(3)} ${(g3 / 255).toFixed(3)}"/>
        <feFuncB type="table" tableValues="${(b1 / 255).toFixed(3)} ${(b2 / 255).toFixed(3)} ${(b3 / 255).toFixed(3)}"/>
      </feComponentTransfer>
    </filter>
    <filter id="bnGlobalPaint" x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="turbulence" baseFrequency="0.022" numOctaves="2" seed="9" result="bpN"/>
      <feDisplacementMap in="SourceGraphic" in2="bpN" scale="${paintScale.toFixed(1)}" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="bnGlobalInk" x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="fractalNoise" baseFrequency="0.032" numOctaves="3" seed="4" result="biN"/>
      <feDisplacementMap in="SourceGraphic" in2="biN" scale="${inkScale.toFixed(1)}" xChannelSelector="R" yChannelSelector="B"/>
    </filter>
    ${
      grainEnabled
        ? `<filter id="bnGrain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.055"/></feComponentTransfer></filter>`
        : ''
    }
  </defs>
  ${wrapFilters(bodySvg, globalFx)}
  ${studioFx.overlayMarkup}
  ${grainEnabled ? '<rect width="1200" height="400" filter="url(#bnGrain)" opacity="0.52"/>' : ''}
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function randomizePlaylistBannerDesign(
  photoDataUrls?: string[]
): PlaylistBannerDesignConfig {
  const preset =
    COVER_BANNER_PRESETS[Math.floor(Math.random() * COVER_BANNER_PRESETS.length)]!;
  const filter =
    COVER_PHOTO_FILTERS[Math.floor(Math.random() * COVER_PHOTO_FILTERS.length)]!;
  return {
    templateId: preset.id,
    filterId: preset.id === 'ink-horizon' ? 'gallery-cream' : filter.id,
    photoDataUrls,
    selectedPhotoIndex:
      photoDataUrls && photoDataUrls.length > 0
        ? Math.floor(Math.random() * photoDataUrls.length)
        : 0,
    focalX: 0.5,
    focalY: 0.5,
    blurAmount: preset.defaultBlur,
    paintAmount: preset.defaultPaint,
    inkBleedAmount: preset.defaultInkBleed,
    tintOpacity: preset.defaultTint,
    grainEnabled: preset.defaultGrain,
    exposure: preset.defaultExposure ?? 0,
    contrast: preset.defaultContrast ?? 100,
    saturation: preset.defaultSaturation ?? 100,
    warmth: preset.defaultWarmth ?? 0,
    vignette: preset.defaultVignette ?? 28,
    bloomAmount: preset.defaultBloom ?? 0,
    lightLeak: preset.defaultLightLeak ?? 'none',
    frameStyle: preset.defaultFrameStyle ?? 'none',
  };
}
