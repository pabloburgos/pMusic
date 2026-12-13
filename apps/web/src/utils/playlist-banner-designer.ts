import {
  COVER_PHOTO_FILTERS,
  type CoverDesignBackground,
} from './playlist-cover-designer.ts';

export const COVER_BANNER_PRESETS = [
  {
    id: 'panoramic-aura',
    label: 'Aura Panorámica',
    description: 'Desenfoque amplio con la paleta de tus carátulas reales',
    defaultFilterId: 'natural',
    defaultBlur: 20,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 38,
    defaultGrain: true,
  },
  {
    id: 'cinema-wall',
    label: 'Muro Cine',
    description: 'Cinco tiras panorámicas inclinadas con tus portadas',
    defaultFilterId: 'cinema',
    defaultBlur: 0,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 40,
    defaultGrain: true,
  },
  {
    id: 'angled-ribbon',
    label: 'Cinta 6 Fotos',
    description: 'Mosaico ancho de 6 carátulas con inclinación suave',
    defaultFilterId: 'natural',
    defaultBlur: 0,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 34,
    defaultGrain: true,
  },
  {
    id: 'oil-panoramic',
    label: 'Óleo Panorámico',
    description: 'Textura de pintura al óleo horizontal de cuarto editorial',
    defaultFilterId: 'warm-film',
    defaultBlur: 2,
    defaultPaint: 68,
    defaultInkBleed: 0,
    defaultTint: 32,
    defaultGrain: true,
  },
  {
    id: 'ink-horizon',
    label: 'Ink Bleed Wide',
    description: 'Tinta húmeda expandida sobre lienzo editorial ancho',
    defaultFilterId: 'gallery-cream',
    defaultBlur: 0,
    defaultPaint: 0,
    defaultInkBleed: 72,
    defaultTint: 24,
    defaultGrain: true,
  },
  {
    id: 'fluted-wide',
    label: 'Cristal Estriado',
    description: 'Veinte láminas de vidrio óptico acanalado en panorámica',
    defaultFilterId: 'duotone-lavender',
    defaultBlur: 10,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 34,
    defaultGrain: false,
  },
  {
    id: 'motion-wide',
    label: 'Barrido Cine',
    description: 'Desenfoque direccional de alta velocidad en horizonte',
    defaultFilterId: 'midnight',
    defaultBlur: 24,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 36,
    defaultGrain: true,
  },
  {
    id: 'split-duo-wide',
    label: 'Dúo Panorámico',
    description: 'Dos portadas enfrentadas: izquierda nítida y derecha atmosférica',
    defaultFilterId: 'duotone-emerald',
    defaultBlur: 14,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 36,
    defaultGrain: false,
  },
  {
    id: 'film-strip-wide',
    label: 'Carrete 35mm',
    description: 'Cuatro fotogramas de película 35mm con perforaciones arriba y abajo',
    defaultFilterId: 'mono-noir',
    defaultBlur: 0,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 30,
    defaultGrain: true,
  },
  {
    id: 'polaroid-line',
    label: 'Polaroids Wide',
    description: 'Cuatro fotos reveladas en abanico panorámico',
    defaultFilterId: 'warm-film',
    defaultBlur: 14,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 44,
    defaultGrain: true,
  },
  {
    id: 'spotlight-stage',
    label: 'Foco Escenario',
    description: 'Foco luminoso teatral con halo envolvente de portada',
    defaultFilterId: 'duotone-cobalt',
    defaultBlur: 18,
    defaultPaint: 0,
    defaultInkBleed: 0,
    defaultTint: 42,
    defaultGrain: false,
  },
  {
    id: 'monochrome-noir',
    label: 'Noir Editorial',
    description: 'Blanco y negro dramático en formato cinemascope limpio',
    defaultFilterId: 'mono-noir',
    defaultBlur: 4,
    defaultPaint: 0,
    defaultInkBleed: 16,
    defaultTint: 48,
    defaultGrain: true,
  },
] as const;

export type CoverBannerTemplateId = (typeof COVER_BANNER_PRESETS)[number]['id'];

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

function renderBannerTile(
  clipId: string,
  src: string | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
  fallbackFill: string
): string {
  const safeSrc = src && src.startsWith('data:image/') ? escapeXml(src) : '';
  const body = safeSrc
    ? `<image href="${safeSrc}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})"/>`
    : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fallbackFill}"/>`;
  return `
    <clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/></clipPath>
    ${body}
  `;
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
  const hazeAlpha = Math.max(0.05, Math.min(0.88, tintOpacity / 100));
  const grainEnabled = config.grainEnabled ?? preset.defaultGrain;

  const hero = pickAt(0);
  const second = pickAt(1) ?? hero;
  const third = pickAt(2) ?? hero;

  let bodySvg = '';
  let extraDefs = '';

  if (preset.id === 'cinema-wall') {
    const stripW = 224;
    const gap = 16;
    const panels: string[] = [];
    for (let i = 0; i < 5; i++) {
      panels.push(
        renderBannerTile(
          `bcw-${i}`,
          pickAt(i),
          14 + i * (stripW + gap),
          -30,
          stripW,
          460,
          16,
          '#191922'
        )
      );
    }
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(
        `<g transform="translate(${Math.round(panShiftX * 0.4)}, ${Math.round(panShiftY * 0.4)}) rotate(-4 600 200)">${panels.join('\n')}</g>`,
        [activeGradeId]
      )}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'angled-ribbon') {
    const tiles: string[] = [];
    for (let i = 0; i < 6; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      tiles.push(
        renderBannerTile(
          `bar-${i}`,
          pickAt(i),
          -40 + col * 430,
          -40 + row * 240,
          412,
          224,
          18,
          '#181820'
        )
      );
    }
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(
        `<g transform="translate(${Math.round(panShiftX * 0.4)}, ${Math.round(panShiftY * 0.4)}) rotate(-5 600 200)">${tiles.join('\n')}</g>`,
        [activeGradeId]
      )}
      <rect width="1200" height="400" fill="${c1}" fill-opacity="${(hazeAlpha * 0.48).toFixed(2)}"/>
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'oil-panoramic') {
    extraDefs = `<filter id="bnOilFilter" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="turbulence" baseFrequency="0.02" numOctaves="3" seed="14" result="bnBrush"/><feDisplacementMap in="SourceGraphic" in2="bnBrush" scale="26" xChannelSelector="R" yChannelSelector="G"/><feColorMatrix type="saturate" values="1.28"/></filter>`;
    const canvas = hero
      ? `<image href="${escapeXml(hero)}" x="${-140 + panShiftX}" y="${-160 + panShiftY}" width="1480" height="720" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="1200" height="400" fill="${c2}"/>`;
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(canvas, ['bnOilFilter', activeGradeId])}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'ink-horizon') {
    const paperBg = filterSpec.isLight ? c1 : '#F2EDE2';
    extraDefs = `<filter id="bnInkFilter" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.028" numOctaves="3" seed="6" result="bnInkN"/><feDisplacementMap in="SourceGraphic" in2="bnInkN" scale="18" xChannelSelector="R" yChannelSelector="B"/></filter>`;
    const art = hero
      ? `<image href="${escapeXml(hero)}" x="${80 + panShiftX}" y="${-40 + panShiftY}" width="1040" height="480" preserveAspectRatio="xMidYMid slice" opacity="0.82"/>`
      : `<rect x="100" y="36" width="1000" height="328" rx="28" fill="#18181D" opacity="0.8"/>`;
    bodySvg = `
      <rect width="1200" height="400" fill="${paperBg}"/>
      ${wrapFilters(art, ['bnInkFilter', activeGradeId || 'bnMonoFilter'])}
      <rect width="1200" height="400" fill="${paperBg}" fill-opacity="${(hazeAlpha * 0.42).toFixed(2)}"/>
    `;
  } else if (preset.id === 'fluted-wide') {
    const count = 20;
    const fw = 1200 / count;
    const slices: string[] = [];
    for (let i = 0; i < count; i++) {
      const fx = Math.round(i * fw);
      const w = Math.ceil(fw) + 1;
      const src = i % 3 === 0 ? second : hero;
      const sx = -100 + panShiftX + (i % 2 === 0 ? -12 : 12);
      slices.push(
        `<clipPath id="bf-${i}"><rect x="${fx}" y="0" width="${w}" height="400"/></clipPath>
         <g clip-path="url(#bf-${i})">
           ${
             src
               ? `<image href="${escapeXml(src)}" x="${sx}" y="${-120 + panShiftY}" width="1400" height="640" preserveAspectRatio="xMidYMid slice"/>`
               : `<rect x="${fx}" y="0" width="${w}" height="400" fill="${i % 2 === 0 ? c2 : c1}"/>`
           }
           <rect x="${fx}" y="0" width="${w}" height="400" fill="url(#bnFluteGrad)" opacity="${i % 2 === 0 ? '0.45' : '0.26'}"/>
         </g>`
      );
    }
    extraDefs = `<filter id="bnPrismBlur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${Math.max(4, blurAmount)}"/></filter><linearGradient id="bnFluteGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#FFF" stop-opacity="0.34"/><stop offset="50%" stop-color="#FFF" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.42"/></linearGradient>`;
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(slices.join('\n'), ['bnPrismBlur', activeGradeId])}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'motion-wide') {
    extraDefs = `<filter id="bnMotionBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${Math.max(16, blurAmount + 8)} 2"/></filter>`;
    const bg = hero
      ? `<image href="${escapeXml(hero)}" x="${-160 + panShiftX}" y="${-140 + panShiftY}" width="1520" height="680" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="1200" height="400" fill="${c2}"/>`;
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(bg, ['bnMotionBlur', activeGradeId])}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'split-duo-wide') {
    extraDefs = `<filter id="bnDuetBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${Math.max(8, blurAmount)}"/></filter>`;
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(renderBannerTile('bsd-l', hero, 0, 0, 594, 400, 0, '#18181E'), [activeGradeId])}
      ${wrapFilters(renderBannerTile('bsd-r', second, 606, 0, 594, 400, 0, '#14141B'), ['bnDuetBlur', activeGradeId])}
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
      frames.push(
        renderBannerTile(`bfm-${i}`, pickAt(i), 36 + i * 288, 44, 266, 312, 10, '#1A1A22')
      );
    }
    bodySvg = `
      <rect width="1200" height="400" fill="#09090D"/>
      ${sprockets.join('\n')}
      ${wrapFilters(frames.join('\n'), [activeGradeId])}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'polaroid-line') {
    extraDefs = `<filter id="bnPolBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${Math.max(8, blurAmount)}"/></filter><filter id="bnPolShadow" x="-15%" y="-15%" width="135%" height="135%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="0.62"/></filter>`;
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
      .map(
        (card, idx) => `
          <g transform="translate(${card.x}, ${card.y}) rotate(${card.rot})" filter="url(#bnPolShadow)">
            <rect x="-102" y="-114" width="204" height="232" rx="10" fill="#F3EFE6"/>
            ${wrapFilters(renderBannerTile(`bpl-${idx}`, card.src, -88, -100, 176, 176, 5, '#1D1D24'), [activeGradeId])}
          </g>`
      )
      .join('\n');
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(bg, ['bnPolBlur'])}
      <rect width="1200" height="400" fill="${c1}" fill-opacity="${(hazeAlpha * 0.65).toFixed(2)}"/>
      ${polMarkup}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'spotlight-stage') {
    extraDefs = `<filter id="bnStageBlur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${Math.max(12, blurAmount)}"/></filter><filter id="bnStageDrop" x="-15%" y="-15%" width="135%" height="135%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="${c3}" flood-opacity="0.45"/></filter>`;
    const bg = hero
      ? `<image href="${escapeXml(hero)}" x="${-120 + panShiftX}" y="${-160 + panShiftY}" width="1440" height="720" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="1200" height="400" fill="${c2}"/>`;
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(bg, ['bnStageBlur', activeGradeId])}
      <circle cx="${Math.round(focalX * 1200)}" cy="${Math.round(focalY * 400)}" r="320" fill="${c3}" fill-opacity="0.28"/>
      <rect width="1200" height="400" fill="${c1}" fill-opacity="${(hazeAlpha * 0.55).toFixed(2)}"/>
      ${wrapFilters(
        `<g>
           ${renderBannerTile('bst-hero', hero, Math.round(focalX * 1200 - 135), 65, 270, 270, 20, '#1D1D24')}
           <rect x="${Math.round(focalX * 1200 - 135)}" y="65" width="270" height="270" rx="20" fill="none" stroke="rgba(255,255,255,0.34)" stroke-width="1.8"/>
         </g>`,
        ['bnStageDrop', activeGradeId]
      )}
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else if (preset.id === 'monochrome-noir') {
    const blurN = Math.max(2, blurAmount);
    extraDefs = `<filter id="bnNoirBlur" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${blurN}"/></filter>`;
    const bg = hero
      ? `<image href="${escapeXml(hero)}" x="${-140 + panShiftX}" y="${-160 + panShiftY}" width="1480" height="720" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="1200" height="400" fill="#18181D"/>`;
    bodySvg = `
      <rect width="1200" height="400" fill="#070709"/>
      ${wrapFilters(bg, ['bnNoirBlur', 'bnMonoFilter'])}
      <rect width="1200" height="400" fill="#070709" fill-opacity="${(hazeAlpha * 0.52).toFixed(2)}"/>
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  } else {
    // PANORAMIC AURA (default)
    extraDefs = `<filter id="bnAuraBlur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${Math.max(12, blurAmount)}"/></filter>`;
    const p1 = hero
      ? `<image href="${escapeXml(hero)}" x="${-150 + panShiftX}" y="${-180 + panShiftY}" width="1500" height="760" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect width="1200" height="400" fill="${c2}"/>`;
    const p2 =
      second && second !== hero
        ? `<image href="${escapeXml(second)}" x="${440 + Math.round(panShiftX * 0.5)}" y="${-100 + panShiftY}" width="840" height="600" preserveAspectRatio="xMidYMid slice" opacity="0.52"/>`
        : '';
    bodySvg = `
      <rect width="1200" height="400" fill="${c1}"/>
      ${wrapFilters(`${p1}${p2}`, ['bnAuraBlur', activeGradeId])}
      <circle cx="${Math.round(focalX * 1200)}" cy="${Math.round(focalY * 400)}" r="340" fill="${c2}" fill-opacity="0.28"/>
      <rect width="1200" height="400" fill="url(#bnEdgeVignette)"/>
    `;
  }

  const globalFx: string[] = [];
  if (paintAmount > 0 && preset.id !== 'oil-panoramic') globalFx.push('bnGlobalPaint');
  if (inkBleedAmount > 0 && preset.id !== 'ink-horizon') globalFx.push('bnGlobalInk');

  const [r1, g1, b1] = hexToRgbTuple(c1);
  const [r2, g2, b2] = hexToRgbTuple(c2);
  const [r3, g3, b3] = hexToRgbTuple(c3);

  const paintScale = Math.max(4, Math.round((paintAmount / 100) * 28));
  const inkScale = Math.max(3, Math.round((inkBleedAmount / 100) * 20));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 400" width="1200" height="400">
  <defs>
    ${extraDefs}
    <linearGradient id="bnEdgeVignette" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#050508" stop-opacity="0.22"/>
      <stop offset="55%" stop-color="#050508" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#050508" stop-opacity="0.72"/>
    </linearGradient>
    <filter id="bnMonoFilter"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="gamma" amplitude="1.05" exponent="1.05"/><feFuncG type="gamma" amplitude="1.05" exponent="1.05"/><feFuncB type="gamma" amplitude="1.05" exponent="1.05"/></feComponentTransfer></filter>
    <filter id="bnWarmFilter"><feColorMatrix type="matrix" values="1.12 0.06 0 0 0.02  0 1.02 0 0 0.01  0 0 0.86 0 0  0 0 0 1 0"/></filter>
    <filter id="bnCinemaFilter"><feColorMatrix type="matrix" values="0.96 0 0 0 0  0 1.04 0.04 0 0  0.04 0.04 1.12 0 0.02  0 0 0 1 0"/></filter>
    <filter id="bnDuotoneFilter" color-interpolation-filters="sRGB">
      <feColorMatrix type="matrix" values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 1 0"/>
      <feComponentTransfer>
        <feFuncR type="table" tableValues="${(r1 / 255).toFixed(3)} ${(r2 / 255).toFixed(3)} ${(r3 / 255).toFixed(3)}"/>
        <feFuncG type="table" tableValues="${(g1 / 255).toFixed(3)} ${(g2 / 255).toFixed(3)} ${(g3 / 255).toFixed(3)}"/>
        <feFuncB type="table" tableValues="${(b1 / 255).toFixed(3)} ${(b2 / 255).toFixed(3)} ${(b3 / 255).toFixed(3)}"/>
      </feComponentTransfer>
    </filter>
    <filter id="bnGlobalPaint" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="turbulence" baseFrequency="0.022" numOctaves="2" seed="9" result="bpN"/>
      <feDisplacementMap in="SourceGraphic" in2="bpN" scale="${paintScale}" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="bnGlobalInk" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.032" numOctaves="3" seed="4" result="biN"/>
      <feDisplacementMap in="SourceGraphic" in2="biN" scale="${inkScale}" xChannelSelector="R" yChannelSelector="B"/>
    </filter>
    ${
      grainEnabled
        ? `<filter id="bnGrain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.06"/></feComponentTransfer></filter>`
        : ''
    }
  </defs>
  ${wrapFilters(bodySvg, globalFx)}
  ${grainEnabled ? '<rect width="1200" height="400" filter="url(#bnGrain)" opacity="0.56"/>' : ''}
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
  };
}
