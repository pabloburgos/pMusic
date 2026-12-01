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
  "'Bricolage Grotesque', 'Arial Rounded MT Bold', 'Nunito', 'Quicksand', 'SF Pro Rounded', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

function escXml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function makeBubble(cx, cy, r, c1, c2, id, opacity = 0.92, cls = '') {
  const glossPath = `M ${cx - r * 0.56} ${cy - r * 0.28} A ${r * 0.62} ${r * 0.62} 0 0 1 ${cx + r * 0.22} ${cy - r * 0.62}`;
  return `
  <g ${cls ? `class="${cls}"` : ''} opacity="${opacity}">
    <defs>
      <radialGradient id="${id}" cx="32%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.92" />
        <stop offset="32%" stop-color="${c1}" stop-opacity="0.88" />
        <stop offset="100%" stop-color="${c2}" stop-opacity="0.95" />
      </radialGradient>
    </defs>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id})" stroke="#FFFFFF" stroke-opacity="0.58" stroke-width="2" />
    <path d="${glossPath}" fill="none" stroke="#FFFFFF" stroke-opacity="0.72" stroke-width="${Math.max(2.5, r * 0.1)}" stroke-linecap="round" />
    <circle cx="${cx - r * 0.36}" cy="${cy - r * 0.36}" r="${Math.max(3, r * 0.11)}" fill="#FFFFFF" fill-opacity="0.84" />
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
  const bg1 = isDark ? '#1B1F3B' : '#F4F0FF';
  const bg2 = isDark ? '#24294F' : '#E7F3FF';
  const bg3 = isDark ? '#2E224A' : '#FFF0F7';
  const frameStrokeOpacity = isDark ? '0.16' : '0.92';

  const cardFillOpacity = isDark ? '0.10' : '0.76';
  const cardStrokeOpacity = isDark ? '0.28' : '0.96';
  const wordmarkFill = isDark ? '#FFFFFF' : '#181C3A';
  const subtitleColor = isDark ? '#E6E9FF' : '#2E3459';

  const pillFill = '#FFFFFF';
  const pillFillOp = isDark ? '0.14' : '0.88';
  const pillStroke = isDark ? '#FFFFFF' : '#818CF8';
  const pillStrokeOp = isDark ? '0.28' : '0.32';
  const pillText = isDark ? '#F5F7FF' : '#252B52';

  const eqBgOp = isDark ? '0.13' : '0.84';
  const eqStrokeOp = isDark ? '0.25' : '0.95';

  // Authentic pMusic wordmark scaled cleanly to ~434 x 128 inside centerpiece
  const wmScale = 0.64;
  const wmW = 677.6 * wmScale;
  const wmX = (1200 - wmW) / 2;
  const wmY = 84;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="440" viewBox="0 0 1200 440" role="img" aria-labelledby="heroTitle heroDesc">
  <title id="heroTitle">pMusic — Reproductor de música multiplataforma</title>
  <desc id="heroDesc">Banner estilo burbujas Liquid Glass de pMusic con el logotipo grueso oficial y compatibilidad para Windows, Android y Web.</desc>

  <defs>
    <linearGradient id="bgGrad-${theme}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg1}" />
      <stop offset="52%" stop-color="${bg2}" />
      <stop offset="100%" stop-color="${bg3}" />
    </linearGradient>
    <radialGradient id="glowLeft-${theme}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#818CF8" stop-opacity="${isDark ? '0.45' : '0.38'}" />
      <stop offset="100%" stop-color="#818CF8" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="glowRight-${theme}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#F472B6" stop-opacity="${isDark ? '0.38' : '0.34'}" />
      <stop offset="100%" stop-color="#F472B6" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="glowBottom-${theme}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#38BDF8" stop-opacity="${isDark ? '0.36' : '0.32'}" />
      <stop offset="100%" stop-color="#38BDF8" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="cardGloss-${theme}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="${isDark ? '0.18' : '0.55'}" />
      <stop offset="48%" stop-color="#FFFFFF" stop-opacity="0" />
    </linearGradient>
    <style>
      @keyframes floatSlow {
        0%, 100% { transform: translateY(0px); }
        50% { transform: translateY(-9px); }
      }
      @keyframes floatAlt {
        0%, 100% { transform: translateY(0px); }
        50% { transform: translateY(8px); }
      }
      .b-a { animation: floatSlow 5.2s ease-in-out infinite; }
      .b-b { animation: floatAlt 6.4s ease-in-out infinite; }
    </style>
  </defs>

  <!-- Soft bubbly sky/twilight canvas (non-OLED) -->
  <rect x="4" y="4" width="1192" height="432" rx="38" fill="url(#bgGrad-${theme})" stroke="#FFFFFF" stroke-opacity="${frameStrokeOpacity}" stroke-width="2" />
  <circle cx="220" cy="120" r="240" fill="url(#glowLeft-${theme})" />
  <circle cx="990" cy="115" r="230" fill="url(#glowRight-${theme})" />
  <circle cx="620" cy="370" r="250" fill="url(#glowBottom-${theme})" />

  <!-- Floating glossy glass bubbles around the centerpiece -->
  ${makeBubble(108, 104, 46, '#A5F3FC', '#38BDF8', `b1-${theme}`, 0.9, 'b-a')}
  ${makeBubble(142, 336, 34, '#DDD6FE', '#818CF8', `b2-${theme}`, 0.86, 'b-b')}
  ${makeBubble(68, 260, 20, '#FDE68A', '#F59E0B', `b3-${theme}`, 0.88, 'b-a')}
  ${makeBubble(1092, 108, 50, '#FBCFE8', '#EC4899', `b4-${theme}`, 0.88, 'b-b')}
  ${makeBubble(1054, 338, 36, '#A7F3D0', '#10B981', `b5-${theme}`, 0.88, 'b-a')}
  ${makeBubble(1136, 262, 22, '#BFDBFE', '#60A5FA', `b6-${theme}`, 0.86, 'b-b')}
  ${makeBubble(268, 38, 17, '#FDE68A', '#FB7185', `b7-${theme}`, 0.84, 'b-b')}
  ${makeBubble(940, 396, 15, '#DDD6FE', '#A78BFA', `b8-${theme}`, 0.84, 'b-a')}

  <!-- Decorative glossy equalizer bubbles -->
  <g transform="translate(68 176)" class="b-b">
    <rect x="0" y="0" width="76" height="54" rx="27" fill="#FFFFFF" fill-opacity="${eqBgOp}" stroke="#FFFFFF" stroke-opacity="${eqStrokeOp}" stroke-width="1.5" />
    <rect x="20" y="20" width="6" height="16" rx="3" fill="#38BDF8" />
    <rect x="30" y="13" width="6" height="30" rx="3" fill="#818CF8" />
    <rect x="40" y="17" width="6" height="22" rx="3" fill="#F472B6" />
    <rect x="50" y="22" width="6" height="12" rx="3" fill="#34D399" />
  </g>
  <g transform="translate(1056 202)" class="b-a">
    <rect x="0" y="0" width="76" height="54" rx="27" fill="#FFFFFF" fill-opacity="${eqBgOp}" stroke="#FFFFFF" stroke-opacity="${eqStrokeOp}" stroke-width="1.5" />
    <rect x="20" y="22" width="6" height="12" rx="3" fill="#34D399" />
    <rect x="30" y="15" width="6" height="26" rx="3" fill="#38BDF8" />
    <rect x="40" y="12" width="6" height="32" rx="3" fill="#818CF8" />
    <rect x="50" y="19" width="6" height="18" rx="3" fill="#F472B6" />
  </g>

  <!-- Central frosted glass bubble panel -->
  <rect x="172" y="46" width="856" height="348" rx="54" fill="#FFFFFF" fill-opacity="${cardFillOpacity}" stroke="#FFFFFF" stroke-opacity="${cardStrokeOpacity}" stroke-width="2" />
  <rect x="172" y="46" width="856" height="348" rx="54" fill="url(#cardGloss-${theme})" />

  <!-- Authentic chunky pMusic vector wordmark -->
  <g transform="translate(${wmX.toFixed(1)} ${wmY}) scale(${wmScale})">
    <path d="${WORDMARK_PATH}" fill="${wordmarkFill}" fill-rule="evenodd" />
  </g>

  <!-- Bold rounded subtitle (kept well within 856px card) -->
  <text x="600" y="266" text-anchor="middle" font-family="${ROUNDED_FONT}" font-size="26" font-weight="800" fill="${subtitleColor}">
    Tu m&#250;sica en alta calidad · Windows, Android y Web
  </text>

  <!-- Feature bubble pills row (symmetrically centered around x=600) -->
  ${makePill(224, 304, 'v0.25.4', pillFill, pillFillOp, pillStroke, pillStrokeOp, pillText, 118)}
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
    c1: '#60A5FA',
    c2: '#3B82F6',
    icon: `<rect x="20" y="25" width="6" height="15" rx="3" fill="#FFFFFF" />
           <rect x="29" y="17" width="6" height="31" rx="3" fill="#FFFFFF" />
           <rect x="38" y="21" width="6" height="23" rx="3" fill="#FFFFFF" />`,
  },
  {
    title: 'Estética con Burbujas',
    line1: 'Liquid Glass, Frosted o',
    line2: 'Normal con selección múltiple.',
    c1: '#F472B6',
    c2: '#EC4899',
    icon: `<circle cx="27" cy="36" r="10" fill="#FFFFFF" fill-opacity="0.94" />
           <circle cx="40" cy="23" r="6" fill="#FFFFFF" fill-opacity="0.86" />`,
  },
  {
    title: 'Radar 15 Días y Mixes',
    line1: 'Daily Mix y Discover de 100',
    line2: 'temas más últimos estrenos.',
    c1: '#FBBF24',
    c2: '#F59E0B',
    icon: `<circle cx="32" cy="32" r="12" fill="none" stroke="#FFFFFF" stroke-width="3.6" />
           <circle cx="32" cy="32" r="4.6" fill="#FFFFFF" />`,
  },
  {
    title: 'pMusic Connect y Jams',
    line1: 'Control remoto en vivo y',
    line2: 'Jams con amigos y letras.',
    c1: '#A78BFA',
    c2: '#7C3AED',
    icon: `<circle cx="24" cy="32" r="7" fill="#FFFFFF" />
           <circle cx="41" cy="24" r="5" fill="#FFFFFF" fill-opacity="0.92" />
           <circle cx="41" cy="40" r="5" fill="#FFFFFF" fill-opacity="0.92" />`,
  },
  {
    title: 'Waze y Android Auto',
    line1: 'MediaBrowserService nativo',
    line2: 'con cola, carátulas y listas.',
    c1: '#34D399',
    c2: '#10B981',
    icon: `<rect x="18" y="22" width="28" height="19" rx="7" fill="none" stroke="#FFFFFF" stroke-width="3.2" />
           <circle cx="26" cy="31.5" r="2.8" fill="#FFFFFF" />
           <circle cx="38" cy="31.5" r="2.8" fill="#FFFFFF" />`,
  },
  {
    title: 'Caché Offline y OTA',
    line1: 'Descargas paralelas y',
    line2: 'mejoras OTA sin reinstalar.',
    c1: '#38BDF8',
    c2: '#0284C7',
    icon: `<path d="M32 19 L32 37 M24 30 L32 38 L40 30 M21 43 L43 43" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />`,
  },
];

function buildFeaturesSvg(theme) {
  const isDark = theme === 'dark';
  const bg = isDark ? '#1D213D' : '#F4F6FF';
  const bgStroke = isDark ? '#FFFFFF' : '#818CF8';
  const bgStrokeOp = isDark ? '0.14' : '0.24';
  const cardFill = '#FFFFFF';
  const cardFillOp = isDark ? '0.09' : '0.92';
  const cardStroke = isDark ? '#FFFFFF' : '#C7D2FE';
  const cardStrokeOp = isDark ? '0.20' : '0.88';
  const titleColor = isDark ? '#FFFFFF' : '#181C3A';
  const bodyColor = isDark ? '#D7DCF8' : '#3E456B';

  const cards = FEATURES.map((feat, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = 22 + col * 392;
    const y = 22 + row * 246;
    const gid = `feat-g-${idx}-${theme}`;
    return `
  <g transform="translate(${x} ${y})">
    <defs>
      <linearGradient id="${gid}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${feat.c1}" />
        <stop offset="100%" stop-color="${feat.c2}" />
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="372" height="224" rx="30" fill="${cardFill}" fill-opacity="${cardFillOp}" stroke="${cardStroke}" stroke-opacity="${cardStrokeOp}" stroke-width="1.8" />
    <circle cx="58" cy="58" r="44" fill="${feat.c1}" fill-opacity="${isDark ? '0.18' : '0.16'}" />
    <g transform="translate(26 26)">
      <rect x="0" y="0" width="64" height="64" rx="22" fill="url(#${gid})" />
      <path d="M10 9 Q32 4 54 9" fill="none" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="2.5" stroke-linecap="round" />
      ${feat.icon}
    </g>
    <text x="26" y="130" font-family="${ROUNDED_FONT}" font-size="23" font-weight="800" fill="${titleColor}">${escXml(feat.title)}</text>
    <text x="26" y="165" font-family="${ROUNDED_FONT}" font-size="20" font-weight="600" fill="${bodyColor}">${escXml(feat.line1)}</text>
    <text x="26" y="194" font-family="${ROUNDED_FONT}" font-size="20" font-weight="600" fill="${bodyColor}">${escXml(feat.line2)}</text>
  </g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="516" viewBox="0 0 1200 516" role="img" aria-labelledby="featTitle featDesc">
  <title id="featTitle">Funciones principales de pMusic</title>
  <desc id="featDesc">Cuadrícula de 6 burbujas con las capacidades principales de pMusic: audio FLAC, interfaz adaptativa, radar de estrenos, Connect, Waze y actualizaciones OTA.</desc>
  <rect x="2" y="2" width="1196" height="512" rx="34" fill="${bg}" stroke="${bgStroke}" stroke-opacity="${bgStrokeOp}" stroke-width="1.8" />
  ${cards}
</svg>`;
}

function buildCtaSvg({ id, label, c1, c2, icon }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="276" height="58" viewBox="0 0 276 58" role="img" aria-labelledby="ctaTitle-${id}">
  <title id="ctaTitle-${id}">${escXml(label)}</title>
  <defs>
    <linearGradient id="ctaGrad-${id}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}" />
      <stop offset="100%" stop-color="${c2}" />
    </linearGradient>
  </defs>
  <rect x="2" y="2" width="272" height="54" rx="27" fill="url(#ctaGrad-${id})" stroke="#FFFFFF" stroke-opacity="0.48" stroke-width="1.5" />
  <path d="M30 11 Q138 6 246 11" fill="none" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="2" stroke-linecap="round" />
  ${icon}
  <text x="154" y="36" text-anchor="middle" font-family="${ROUNDED_FONT}" font-size="18" font-weight="800" fill="#FFFFFF">${escXml(label)}</text>
</svg>`;
}

function buildFooterSvg(theme) {
  const isDark = theme === 'dark';
  const bg1 = isDark ? '#1E2342' : '#EEF2FF';
  const bg2 = isDark ? '#2B2248' : '#FDF2F8';
  const stroke = isDark ? '#FFFFFF' : '#818CF8';
  const strokeOp = isDark ? '0.18' : '0.28';
  const sqFill = isDark ? '#2F3666' : '#1E2448';
  const titleColor = isDark ? '#FFFFFF' : '#181C3A';
  const subColor = isDark ? '#D3DAFA' : '#434B73';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="140" viewBox="0 0 1200 140" role="img" aria-labelledby="footTitle footDesc">
  <title id="footTitle">pMusic — Pie de página</title>
  <desc id="footDesc">Logotipo pMusic en burbuja redondeada con información de cierre del proyecto.</desc>
  <defs>
    <linearGradient id="footGrad-${theme}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg1}" />
      <stop offset="100%" stop-color="${bg2}" />
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="1192" height="132" rx="34" fill="url(#footGrad-${theme})" stroke="${stroke}" stroke-opacity="${strokeOp}" stroke-width="1.8" />
  ${makeBubble(1108, 44, 24, '#FBCFE8', '#EC4899', `fb1-${theme}`, 0.85)}
  ${makeBubble(1148, 92, 16, '#A5F3FC', '#38BDF8', `fb2-${theme}`, 0.85)}
  ${makeBubble(56, 44, 18, '#DDD6FE', '#818CF8', `fb3-${theme}`, 0.82)}

  <!-- Authentic chunky p mark inside rounded squircle bubble -->
  <rect x="88" y="34" width="72" height="72" rx="24" fill="${sqFill}" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1.8" />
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
    c1: '#6366F1',
    c2: '#3B82F6',
    icon: `<rect x="26" y="20" width="8" height="8" rx="2" fill="#FFFFFF" />
           <rect x="36" y="20" width="8" height="8" rx="2" fill="#FFFFFF" />
           <rect x="26" y="30" width="8" height="8" rx="2" fill="#FFFFFF" />
           <rect x="36" y="30" width="8" height="8" rx="2" fill="#FFFFFF" />`,
  }),
  'utf-8'
);

writeFileSync(
  resolve(outDir, 'pmusic-cta-android.svg'),
  buildCtaSvg({
    id: 'and',
    label: 'Android · APK v0.25.4',
    c1: '#10B981',
    c2: '#0D9488',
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
    c1: '#EC4899',
    c2: '#8B5CF6',
    icon: `<circle cx="35" cy="29" r="10" fill="none" stroke="#FFFFFF" stroke-width="2.4" />
           <polygon points="33,25 40,29 33,33" fill="#FFFFFF" />`,
  }),
  'utf-8'
);

console.log('Generated 9 bubbly pMusic SVG assets in docs/assets/');
