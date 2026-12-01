import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const outDir = resolve(repoRoot, 'docs', 'assets');
const logoPathsSrc = readFileSync(
  resolve(repoRoot, 'apps', 'web', 'src', 'components', 'pmusic-logo-paths.ts'),
  'utf-8'
);

function extractConstString(name) {
  const re = new RegExp(`export const ${name} = '([^']+)';`);
  const match = logoPathsSrc.match(re);
  if (!match?.[1]) {
    throw new Error(`Could not extract ${name} from pmusic-logo-paths.ts`);
  }
  return match[1];
}

const P_MARK_PATH = extractConstString('PMUSIC_P_MARK_PATH');
const WORDMARK_PATH = extractConstString('PMUSIC_WORDMARK_PATH');

const ROUNDED_FONT =
  "'Bricolage Grotesque', 'Plus Jakarta Sans', 'Arial Rounded MT Bold', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

function escXml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function makeMonochromeBubble(cx, cy, r, c1, c2, id, opacity = 0.9, cls = '') {
  const glossPath = `M ${cx - r * 0.56} ${cy - r * 0.28} A ${r * 0.62} ${r * 0.62} 0 0 1 ${cx + r * 0.22} ${cy - r * 0.62}`;
  return `
  <g ${cls ? `class="${cls}"` : ''} opacity="${opacity}">
    <defs>
      <radialGradient id="${id}" cx="32%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.94" />
        <stop offset="38%" stop-color="${c1}" stop-opacity="0.90" />
        <stop offset="100%" stop-color="${c2}" stop-opacity="0.96" />
      </radialGradient>
    </defs>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id})" stroke="#FFFFFF" stroke-opacity="0.52" stroke-width="1.8" />
    <path d="${glossPath}" fill="none" stroke="#FFFFFF" stroke-opacity="0.74" stroke-width="${Math.max(2.5, r * 0.1)}" stroke-linecap="round" />
    <circle cx="${cx - r * 0.36}" cy="${cy - r * 0.36}" r="${Math.max(3, r * 0.11)}" fill="#FFFFFF" fill-opacity="0.86" />
  </g>`;
}

function makePill(x, y, label, fill, fillOpacity, stroke, strokeOpacity, textColor, width) {
  const h = 42;
  const r = h / 2;
  const cx = x + width / 2;
  const ty = y + 27;
  return `
  <g>
    <rect x="${x}" y="${y}" width="${width}" height="${h}" rx="${r}" fill="${fill}" fill-opacity="${fillOpacity}" stroke="${stroke}" stroke-opacity="${strokeOpacity}" stroke-width="1.5" />
    <text x="${cx}" y="${ty}" text-anchor="middle" font-family="${ROUNDED_FONT}" font-size="18" font-weight="800" fill="${textColor}">${escXml(label)}</text>
  </g>`;
}

function buildHeroSvg(theme) {
  const isDark = theme === 'dark';
  const bg1 = isDark ? '#1B1B22' : '#F3F3F7';
  const bg2 = isDark ? '#24242E' : '#EAEAF0';
  const bg3 = isDark ? '#17171D' : '#F6F6FA';
  const frameStrokeOpacity = isDark ? '0.18' : '0.88';

  const cardFill = isDark ? '#1C1C24' : '#FFFFFF';
  const cardFillOp = isDark ? '0.78' : '0.82';
  const cardStroke = isDark ? '#FFFFFF' : '#D4D4DC';
  const cardStrokeOp = isDark ? '0.24' : '0.92';
  const wordmarkFill = isDark ? '#FFFFFF' : '#141419';
  const subtitleColor = isDark ? '#E4E4EC' : '#353540';

  const pillFill = '#FFFFFF';
  const pillFillOp = isDark ? '0.11' : '0.90';
  const pillStroke = isDark ? '#FFFFFF' : '#C8C8D2';
  const pillStrokeOp = isDark ? '0.26' : '0.90';
  const pillText = isDark ? '#F5F5F8' : '#1A1A22';

  const wmScale = 0.64;
  const wmW = 677.6 * wmScale;
  const wmX = (1200 - wmW) / 2;
  const wmY = 84;

  const bubblePrimary = isDark ? ['#F4F4F8', '#9B9BA8'] : ['#FFFFFF', '#D2D2DC'];
  const bubbleSmoke = isDark ? ['#4A4A58', '#22222C'] : ['#E2E2EA', '#B4B4C2'];

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="440" viewBox="0 0 1200 440" role="img" aria-labelledby="heroTitle heroDesc">
  <title id="heroTitle">pMusic — Reproductor de música multiplataforma</title>
  <desc id="heroDesc">Banner monocromo en estilo burbujas Liquid Glass de pMusic para Windows, Android y Web.</desc>

  <defs>
    <linearGradient id="bgGrad-${theme}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg1}" />
      <stop offset="52%" stop-color="${bg2}" />
      <stop offset="100%" stop-color="${bg3}" />
    </linearGradient>
    <radialGradient id="glowCenter-${theme}" cx="50%" cy="45%" r="55%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="${isDark ? '0.12' : '0.55'}" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
    </radialGradient>
  </defs>

  <rect x="4" y="4" width="1192" height="432" rx="38" fill="url(#bgGrad-${theme})" stroke="#FFFFFF" stroke-opacity="${frameStrokeOpacity}" stroke-width="2" />
  <circle cx="600" cy="210" r="380" fill="url(#glowCenter-${theme})" />

  <!-- Pure monochrome ceramic white & smoked-silver bubbles -->
  ${makeMonochromeBubble(108, 108, 48, bubblePrimary[0], bubblePrimary[1], `b1-${theme}`, 0.92)}
  ${makeMonochromeBubble(142, 336, 34, bubbleSmoke[0], bubbleSmoke[1], `b2-${theme}`, 0.88)}
  ${makeMonochromeBubble(68, 256, 20, bubblePrimary[0], bubblePrimary[1], `b3-${theme}`, 0.85)}
  ${makeMonochromeBubble(1092, 112, 50, bubblePrimary[0], bubblePrimary[1], `b4-${theme}`, 0.90)}
  ${makeMonochromeBubble(1054, 338, 36, bubbleSmoke[0], bubbleSmoke[1], `b5-${theme}`, 0.88)}
  ${makeMonochromeBubble(1136, 260, 22, bubblePrimary[0], bubblePrimary[1], `b6-${theme}`, 0.85)}

  <rect x="172" y="46" width="856" height="348" rx="54" fill="${cardFill}" fill-opacity="${cardFillOp}" stroke="${cardStroke}" stroke-opacity="${cardStrokeOp}" stroke-width="2" />

  <g transform="translate(${wmX.toFixed(1)} ${wmY}) scale(${wmScale})">
    <path d="${WORDMARK_PATH}" fill="${wordmarkFill}" fill-rule="evenodd" />
  </g>

  <text x="600" y="266" text-anchor="middle" font-family="${ROUNDED_FONT}" font-size="25" font-weight="800" fill="${subtitleColor}">
    Tu m&#250;sica en alta calidad · Windows, Android y Web
  </text>

  ${makePill(224, 304, 'v0.25.4', '#FFFFFF', '0.96', '#FFFFFF', '1', '#111116', 118)}
  ${makePill(358, 304, 'FLAC Lossless', pillFill, pillFillOp, pillStroke, pillStrokeOp, pillText, 176)}
  ${makePill(550, 304, 'pMusic Connect', pillFill, pillFillOp, pillStroke, pillStrokeOp, pillText, 192)}
  ${makePill(758, 304, 'Waze & Android Auto', pillFill, pillFillOp, pillStroke, pillStrokeOp, pillText, 218)}
</svg>`;
}

const FEATURES = [
  {
    title: 'Audio FLAC & Hi-Res',
    line1: 'Calidad instantánea,',
    line2: 'crossfade y nivel RMS real.',
    icon: (c) => `<rect x="20" y="25" width="6" height="15" rx="3" fill="${c}" />
           <rect x="29" y="17" width="6" height="31" rx="3" fill="${c}" />
           <rect x="38" y="21" width="6" height="23" rx="3" fill="${c}" />`,
  },
  {
    title: 'Estética Liquid Glass',
    line1: 'Modos Liquid, Frosted o',
    line2: 'Normal con selección múltiple.',
    icon: (c) => `<circle cx="27" cy="36" r="10" fill="${c}" fill-opacity="0.94" />
           <circle cx="40" cy="23" r="6" fill="${c}" fill-opacity="0.82" />`,
  },
  {
    title: 'Radar 15 Días y Mixes',
    line1: 'Daily Mix y Discover de 100',
    line2: 'temas más últimos estrenos.',
    icon: (c) => `<circle cx="32" cy="32" r="12" fill="none" stroke="${c}" stroke-width="3.6" />
           <circle cx="32" cy="32" r="4.6" fill="${c}" />`,
  },
  {
    title: 'pMusic Connect y Jams',
    line1: 'Control remoto en vivo y',
    line2: 'Jams con amigos y letras.',
    icon: (c) => `<circle cx="24" cy="32" r="7" fill="${c}" />
           <circle cx="41" cy="24" r="5" fill="${c}" fill-opacity="0.92" />
           <circle cx="41" cy="40" r="5" fill="${c}" fill-opacity="0.92" />`,
  },
  {
    title: 'Waze y Android Auto',
    line1: 'MediaBrowserService nativo',
    line2: 'con cola, carátulas y listas.',
    icon: (c) => `<rect x="18" y="22" width="28" height="19" rx="7" fill="none" stroke="${c}" stroke-width="3.2" />
           <circle cx="26" cy="31.5" r="2.8" fill="${c}" />
           <circle cx="38" cy="31.5" r="2.8" fill="${c}" />`,
  },
  {
    title: 'Caché Offline y OTA',
    line1: 'Descargas paralelas y',
    line2: 'mejoras OTA sin reinstalar.',
    icon: (c) => `<path d="M32 19 L32 37 M24 30 L32 38 L40 30 M21 43 L43 43" fill="none" stroke="${c}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />`,
  },
];

function buildFeaturesSvg(theme) {
  const isDark = theme === 'dark';
  const bg = isDark ? '#1A1A22' : '#F3F3F7';
  const bgStroke = isDark ? '#FFFFFF' : '#D4D4DC';
  const bgStrokeOp = isDark ? '0.16' : '0.90';
  const cardFill = '#FFFFFF';
  const cardFillOp = isDark ? '0.07' : '0.94';
  const cardStroke = isDark ? '#FFFFFF' : '#DCDCE4';
  const cardStrokeOp = isDark ? '0.16' : '0.95';
  const titleColor = isDark ? '#FFFFFF' : '#121218';
  const bodyColor = isDark ? '#B9B9C6' : '#4E4E5A';

  const pillG1 = isDark ? '#FFFFFF' : '#262630';
  const pillG2 = isDark ? '#D2D2DC' : '#111116';
  const iconColor = isDark ? '#141419' : '#FFFFFF';
  const pillStroke = isDark ? '#FFFFFF' : '#3A3A46';

  const cards = FEATURES.map((feat, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = 22 + col * 392;
    const y = 22 + row * 246;
    const gid = `mono-badge-${idx}-${theme}`;
    return `
  <g transform="translate(${x} ${y})">
    <defs>
      <linearGradient id="${gid}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${pillG1}" />
        <stop offset="100%" stop-color="${pillG2}" />
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="372" height="224" rx="30" fill="${cardFill}" fill-opacity="${cardFillOp}" stroke="${cardStroke}" stroke-opacity="${cardStrokeOp}" stroke-width="1.8" />
    <circle cx="58" cy="58" r="42" fill="#FFFFFF" fill-opacity="${isDark ? '0.06' : '0.0'}" />
    <g transform="translate(26 26)">
      <rect x="0" y="0" width="64" height="64" rx="22" fill="url(#${gid})" stroke="${pillStroke}" stroke-opacity="0.35" stroke-width="1.2" />
      <path d="M10 9 Q32 4 54 9" fill="none" stroke="#FFFFFF" stroke-opacity="${isDark ? '0.85' : '0.32'}" stroke-width="2.2" stroke-linecap="round" />
      ${feat.icon(iconColor)}
    </g>
    <text x="26" y="130" font-family="${ROUNDED_FONT}" font-size="23" font-weight="800" fill="${titleColor}">${escXml(feat.title)}</text>
    <text x="26" y="165" font-family="${ROUNDED_FONT}" font-size="20" font-weight="600" fill="${bodyColor}">${escXml(feat.line1)}</text>
    <text x="26" y="194" font-family="${ROUNDED_FONT}" font-size="20" font-weight="600" fill="${bodyColor}">${escXml(feat.line2)}</text>
  </g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="516" viewBox="0 0 1200 516" role="img" aria-labelledby="featTitle featDesc">
  <title id="featTitle">Funciones principales de pMusic</title>
  <desc id="featDesc">Cuadrícula monocromo en burbujas Liquid Glass con las 6 capacidades principales de pMusic.</desc>
  <rect x="2" y="2" width="1196" height="512" rx="34" fill="${bg}" stroke="${bgStroke}" stroke-opacity="${bgStrokeOp}" stroke-width="1.8" />
  ${cards}
</svg>`;
}

function buildCtaSvg({ id, label, primary, icon }) {
  const c1 = primary ? '#FFFFFF' : '#262630';
  const c2 = primary ? '#E6E6EE' : '#16161C';
  const stroke = primary ? '#D0D0DC' : '#FFFFFF';
  const strokeOp = primary ? '0.95' : '0.26';
  const textFill = primary ? '#111116' : '#FFFFFF';
  const sheenOp = primary ? '0.85' : '0.32';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="276" height="58" viewBox="0 0 276 58" role="img" aria-labelledby="ctaTitle-${id}">
  <title id="ctaTitle-${id}">${escXml(label)}</title>
  <defs>
    <linearGradient id="ctaGrad-${id}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${c1}" />
      <stop offset="100%" stop-color="${c2}" />
    </linearGradient>
  </defs>
  <rect x="2" y="2" width="272" height="54" rx="27" fill="url(#ctaGrad-${id})" stroke="${stroke}" stroke-opacity="${strokeOp}" stroke-width="1.6" />
  <path d="M30 11 Q138 6 246 11" fill="none" stroke="#FFFFFF" stroke-opacity="${sheenOp}" stroke-width="2" stroke-linecap="round" />
  ${icon}
  <text x="154" y="36" text-anchor="middle" font-family="${ROUNDED_FONT}" font-size="18" font-weight="800" fill="${textFill}">${escXml(label)}</text>
</svg>`;
}

function buildFooterSvg(theme) {
  const isDark = theme === 'dark';
  const bg1 = isDark ? '#1E1E26' : '#F4F4F8';
  const bg2 = isDark ? '#15151B' : '#EAEAF0';
  const stroke = isDark ? '#FFFFFF' : '#D4D4DC';
  const strokeOp = isDark ? '0.18' : '0.90';
  const sqFill = isDark ? '#2B2B36' : '#16161D';
  const titleColor = isDark ? '#FFFFFF' : '#141419';
  const subColor = isDark ? '#B9B9C6' : '#525260';
  const bubbleLight = isDark ? ['#F4F4F8', '#9898A6'] : ['#FFFFFF', '#CECED8'];

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="140" viewBox="0 0 1200 140" role="img" aria-labelledby="footTitle footDesc">
  <title id="footTitle">pMusic — Pie de página</title>
  <desc id="footDesc">Logotipo pMusic en burbuja monocromo con información de cierre del proyecto.</desc>
  <defs>
    <linearGradient id="footGrad-${theme}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg1}" />
      <stop offset="100%" stop-color="${bg2}" />
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="1192" height="132" rx="34" fill="url(#footGrad-${theme})" stroke="${stroke}" stroke-opacity="${strokeOp}" stroke-width="1.8" />
  ${makeMonochromeBubble(1108, 44, 24, bubbleLight[0], bubbleLight[1], `fb1-${theme}`, 0.85)}
  ${makeMonochromeBubble(1148, 92, 16, bubbleLight[0], bubbleLight[1], `fb2-${theme}`, 0.80)}
  ${makeMonochromeBubble(56, 44, 18, bubbleLight[0], bubbleLight[1], `fb3-${theme}`, 0.80)}

  <rect x="88" y="34" width="72" height="72" rx="24" fill="${sqFill}" stroke="#FFFFFF" stroke-opacity="0.32" stroke-width="1.8" />
  <g transform="translate(106 47) scale(0.23)">
    <path d="${P_MARK_PATH}" fill="#FFFFFF" fill-rule="evenodd" />
  </g>

  <text x="184" y="65" font-family="${ROUNDED_FONT}" font-size="25" font-weight="800" fill="${titleColor}">
    pMusic v0.25.4 · Hecho para disfrutar tu m&#250;sica sin distracciones
  </text>
  <text x="184" y="96" font-family="${ROUNDED_FONT}" font-size="19" font-weight="600" fill="${subColor}">
    Windows Desktop · Android Nativo + Waze y Android Auto · Web Player · Licencia MIT
  </text>
</svg>`;
}

mkdirSync(outDir, { recursive: true });

writeFileSync(resolve(outDir, 'pmusic-hero-light.svg'), buildHeroSvg('light'), 'utf-8');
writeFileSync(resolve(outDir, 'pmusic-hero-dark.svg'), buildHeroSvg('dark'), 'utf-8');
writeFileSync(resolve(outDir, 'pmusic-features-light.svg'), buildFeaturesSvg('light'), 'utf-8');
writeFileSync(resolve(outDir, 'pmusic-features-dark.svg'), buildFeaturesSvg('dark'), 'utf-8');
writeFileSync(resolve(outDir, 'pmusic-footer-light.svg'), buildFooterSvg('light'), 'utf-8');
writeFileSync(resolve(outDir, 'pmusic-footer-dark.svg'), buildFooterSvg('dark'), 'utf-8');

writeFileSync(
  resolve(outDir, 'pmusic-cta-windows.svg'),
  buildCtaSvg({
    id: 'win',
    label: 'Windows · Setup .exe',
    primary: true,
    icon: `<rect x="26" y="20" width="8" height="8" rx="2" fill="#111116" />
           <rect x="36" y="20" width="8" height="8" rx="2" fill="#111116" />
           <rect x="26" y="30" width="8" height="8" rx="2" fill="#111116" />
           <rect x="36" y="30" width="8" height="8" rx="2" fill="#111116" />`,
  }),
  'utf-8'
);

writeFileSync(
  resolve(outDir, 'pmusic-cta-android.svg'),
  buildCtaSvg({
    id: 'and',
    label: 'Android · APK v0.25.4',
    primary: false,
    icon: `<rect x="28" y="18" width="14" height="22" rx="4" fill="none" stroke="#FFFFFF" stroke-width="2.4" />
           <circle cx="35" cy="35" r="1.8" fill="#FFFFFF" />`,
  }),
  'utf-8'
);

writeFileSync(
  resolve(outDir, 'pmusic-cta-web.svg'),
  buildCtaSvg({
    id: 'web',
    label: 'Abrir Web Player',
    primary: false,
    icon: `<circle cx="35" cy="29" r="10" fill="none" stroke="#FFFFFF" stroke-width="2.4" />
           <polygon points="33,25 40,29 33,33" fill="#FFFFFF" />`,
  }),
  'utf-8'
);

console.log('Generated 9 monochrome pMusic SVG assets in docs/assets/');
