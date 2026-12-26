import type {
  AlbumDetail,
  AlbumSummary,
  ArtistDetail,
  ArtistSummary,
  HomeFeedResult,
  PlaylistDetail,
  PlaylistSummary,
  RelatedResult,
  SearchFilter,
  SearchResultBundle,
  Track,
  TrackCreditPerson,
  TrackCredits,
} from '@pmusic/core';

/**
 * Catálogo real y gratuito (sin claves) basado en la API pública de Deezer:
 * millones de canciones, artistas, álbumes y listas con carátulas oficiales.
 * El audio completo se resuelve aparte (YouTube) en el proxy de streaming.
 */
const DEEZER_COVER_HASH_RE = /\/images\/cover\/([a-f0-9]{16,})\//i;

export function filterWaterfallAlbumSingles<
  T extends { id: string; title: string; thumbnailUrl?: string; releaseDate?: string; year?: number }
>(albums: T[], singles: T[]): T[] {
  if (!albums.length || !singles.length) return singles;
  const parseTs = (iso?: string): number | null => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
    const ms = Date.parse(iso.slice(0, 10));
    return Number.isFinite(ms) ? ms : null;
  };
  const albumByCover = new Map<string, Array<{ ts: number | null; year?: number }>>();
  for (const al of albums) {
    const m = (al.thumbnailUrl ?? '').match(DEEZER_COVER_HASH_RE);
    if (!m?.[1]) continue;
    const hash = m[1].toLowerCase();
    const list = albumByCover.get(hash) ?? [];
    list.push({ ts: parseTs(al.releaseDate), year: al.year });
    albumByCover.set(hash, list);
  }
  const WATERFALL_WINDOW_MS = 21 * 86_400_000;
  return singles.filter((sg) => {
    const m = (sg.thumbnailUrl ?? '').match(DEEZER_COVER_HASH_RE);
    if (!m?.[1]) return true;
    const candidates = albumByCover.get(m[1].toLowerCase());
    if (!candidates?.length) return true;
    const sTs = parseTs(sg.releaseDate);
    for (const al of candidates) {
      if (sTs !== null && al.ts !== null) {
        if (Math.abs(sTs - al.ts) <= WATERFALL_WINDOW_MS) return false;
      } else if (!sg.year || !al.year || sg.year === al.year) {
        return false;
      }
    }
    return true;
  });
}

const API = 'https://api.deezer.com';
const YTM_WEB_REMIX_CLIENT = {
  clientName: 'WEB_REMIX',
  clientVersion: '1.20250310.01.00',
  hl: 'es',
  gl: 'ES',
};
const YTM_CONSENT_COOKIE =
  'CONSENT=PENDING+987; SOCS=CAESHAgBEhJnd3NfMjAyNDAxMDEtMF9SQzIaAmVzIAEaBgiA_LyaBg';

function buildYtmRequestHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  // In Node/sidecar, attach EU consent + YTMusic client headers so music.youtube.com responds in ~250-450ms instead of stalling.
  // In browser/Android WebView, proxyFetch intercepts the URL and native /api/ytm-proxy attaches these headers server-side.
  if (typeof window === 'undefined') {
    headers['User-Agent'] =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    headers['Origin'] = 'https://music.youtube.com';
    headers['Referer'] = 'https://music.youtube.com/';
    headers['X-YouTube-Client-Name'] = '67';
    headers['X-YouTube-Client-Version'] = YTM_WEB_REMIX_CLIENT.clientVersion;
    headers['Cookie'] = YTM_CONSENT_COOKIE;
  }
  return headers;
}

export function parseYtmPlayCount(text: string): number {
  if (!text) return 0;
  const m = text.match(
    /([\d.,]+)\s*([kmb])?\s*(?:de\s+)?(?:reproducciones|visualizaciones|plays|views|vistas)/i
  );
  if (!m?.[1]) return 0;
  let numStr = m[1].trim();
  if (numStr.includes('.') && numStr.includes(',')) {
    numStr = numStr.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(numStr)) {
    numStr = numStr.replace(/\./g, '');
  } else {
    numStr = numStr.replace(',', '.');
  }
  const val = Number.parseFloat(numStr);
  if (!Number.isFinite(val) || val <= 0) return 0;
  const unit = (m[2] ?? '').toLowerCase();
  if (unit === 'k') return Math.round(val * 1_000);
  if (unit === 'm') return Math.round(val * 1_000_000);
  if (unit === 'b') return Math.round(val * 1_000_000_000);
  return Math.round(val);
}

export function ytPlaysToPopularity(plays: number, isOfficialSong = true): number {
  if (!Number.isFinite(plays) || plays <= 0) return 0;
  const raw = Math.round((Math.log10(plays + 1) - 2.4) * 145_000);
  const clamped = Math.min(990_000, Math.max(15_000, raw));
  return isOfficialSong ? clamped : Math.round(clamped * 0.85);
}

function parseYtmDurationText(text: string): number {
  const m = text.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/);
  if (!m) return 0;
  if (m[3] !== undefined) {
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Smooth high-resolution popularity boost curve (0..180) mapped from Deezer rank / YTMusic plays scale (0..1,000,000).
 * Gives genuine hits clean separation over obscure 15k-50k covers/bootlegs.
 */
export function computeTrackPopularityBoost(pop?: number): number {
  if (typeof pop !== 'number' || !Number.isFinite(pop) || pop <= 0) return 0;
  const norm = Math.min(1, pop / 1_000_000);
  return Math.round(Math.pow(norm, 0.72) * 215);
}

function collectObjectsByKey(
  root: unknown,
  targetKey: string,
  out: Array<Record<string, any>> = [],
  depth = 0,
  maxItems = 60
): Array<Record<string, any>> {
  if (!root || typeof root !== 'object' || depth > 24 || out.length >= maxItems) return out;
  if (Array.isArray(root)) {
    for (const item of root) collectObjectsByKey(item, targetKey, out, depth + 1, maxItems);
    return out;
  }
  const rec = root as Record<string, any>;
  for (const [k, v] of Object.entries(rec)) {
    if (k === targetKey && v && typeof v === 'object') {
      out.push(v as Record<string, any>);
    }
    if (v && typeof v === 'object') {
      collectObjectsByKey(v, targetKey, out, depth + 1, maxItems);
    }
  }
  return out;
}

function readRunsText(node: any): string {
  if (!node || !Array.isArray(node.runs)) return '';
  return node.runs.map((r: any) => String(r?.text ?? '')).join('').trim();
}

function upscaleYtmImageUrl(url: string, targetW: number, targetH: number): string {
  if (!url) return '';
  if (/=w\d+-h\d+/.test(url)) {
    return url.replace(/=w\d+-h\d+[^?#]*/, `=w${targetW}-h${targetH}-p-l90-rj`);
  }
  return url;
}

const CANONICAL_ARTIST_ALIASES: Record<
  string,
  { canonicalName: string; canonicalDeezerId: string }
> = {
  'cruz cafune': { canonicalName: 'Cruzzi', canonicalDeezerId: '73148212' },
  cruzzi: { canonicalName: 'Cruzzi', canonicalDeezerId: '73148212' },
};

const CANONICAL_ARTIST_ID_REDIRECTS: Record<string, string> = {
  '10125390': '73148212',
};

const MERGED_CANONICAL_ARTIST_IDS: Record<string, readonly string[]> = {
  '73148212': ['73148212', '10125390'],
};

export function canonicalizeArtistIdentity(
  id?: string,
  name?: string
): { id?: string; name: string } {
  const rawName = (name ?? '').trim();
  const rawId = id ? String(id).trim() : undefined;
  const norm = rawName ? normalizeSearchStr(rawName) : '';
  const alias = norm ? CANONICAL_ARTIST_ALIASES[norm] : undefined;
  if (alias) {
    const nextId =
      !rawId || rawId === '10125390' || /^\d+$/.test(rawId)
        ? alias.canonicalDeezerId
        : rawId;
    return { id: nextId, name: alias.canonicalName };
  }
  if (rawId && CANONICAL_ARTIST_ID_REDIRECTS[rawId]) {
    return { id: CANONICAL_ARTIST_ID_REDIRECTS[rawId], name: rawName || 'Cruzzi' };
  }
  return rawId ? { id: rawId, name: rawName } : { name: rawName };
}

/**
 * Parses YouTube Music artist subtitle audience counts such as
 * "Artista • 1,07 M usuarios mensuales", "236 K suscriptores", or "1 suscriptor".
 */
export function parseYtmAudienceCount(text: string): number {
  if (!text) return 0;
  const m = text.match(/([\d.,]+)\s*([kmb])?\s*(?:usuarios mensuales|oyentes mensuales|monthly listeners|suscriptor(?:es)?|subscriber(?:s)?)/i);
  if (!m || !m[1]) return 0;
  const numStr = m[1].replace(/\./g, '').replace(',', '.');
  const val = Number.parseFloat(numStr);
  if (!Number.isFinite(val)) return 0;
  const unit = (m[2] ?? '').toLowerCase();
  if (unit === 'k') return Math.round(val * 1_000);
  if (unit === 'm') return Math.round(val * 1_000_000);
  if (unit === 'b') return Math.round(val * 1_000_000_000);
  return Math.round(val);
}

function pickPreferredThumb(
  thumbs: unknown,
  idealWidth = 1440
): { url: string; width: number; height: number } | null {
  if (!Array.isArray(thumbs) || thumbs.length === 0) return null;
  const parsed: Array<{ url: string; width: number; height: number }> = [];
  for (const t of thumbs) {
    if (!t || typeof t !== 'object') continue;
    const url = String((t as any).url ?? '').trim();
    if (!url) continue;
    const width = Number((t as any).width ?? 0);
    const height = Number((t as any).height ?? 0);
    parsed.push({ url, width, height });
  }
  if (parsed.length === 0) return null;
  const fitting = parsed
    .filter((t) => t.width >= idealWidth)
    .sort((a, b) => a.width - b.width);
  if (fitting.length > 0) return fitting[0]!;
  return parsed.sort((a, b) => b.width - a.width)[0]!;
}

/** Rejects Deezer empty-hash artist placeholders that return broken or generic blank silhouette URLs. */
export function sanitizeArtistImageUrl(rawUrl?: string | null): string {
  const url = String(rawUrl ?? '').trim();
  if (!url) return '';
  if (/images\/artist\/\/|\/artist\/d41d8cd98f00b204e9800998ecf8427e/i.test(url)) {
    return '';
  }
  return url;
}

export interface ParsedYouTubeCredits {
  performers: TrackCreditPerson[];
  producers: string[];
  composers: string[];
  lyricists: string[];
  engineers: string[];
  label?: string;
  distributor?: string;
  releaseDate?: string;
}

/**
 * Parses structured DDEX credits from YouTube auto-generated "Provided to YouTube by ..." descriptions
 * (Producer, Composer, Lyricist, Mixer, Mastering Engineer, label ℗, release date, distributor).
 */
export function parseYouTubeDescriptionCredits(shortDescription: string): ParsedYouTubeCredits {
  const performers: TrackCreditPerson[] = [];
  const producers: string[] = [];
  const composers: string[] = [];
  const lyricists: string[] = [];
  const engineers: string[] = [];
  let label: string | undefined;
  let distributor: string | undefined;
  let releaseDate: string | undefined;

  if (!shortDescription) {
    return { performers, producers, composers, lyricists, engineers };
  }

  const seenPerf = new Set<string>();
  const seenProd = new Set<string>();
  const seenComp = new Set<string>();
  const seenLyric = new Set<string>();
  const seenEng = new Set<string>();

  const pushUnique = (list: string[], seen: Set<string>, rawVal: string) => {
    const clean = rawVal.trim().replace(/^[,;·]+|[,;·]+$/g, '').trim();
    if (!clean || /^auto-generated/i.test(clean)) return;
    const key = normalizeSearchStr(clean);
    if (!key || seen.has(key)) return;
    seen.add(key);
    list.push(clean);
  };

  const pushPerformer = (rawVal: string, roleLabel: string) => {
    const clean = rawVal.trim();
    if (!clean) return;
    const key = `${normalizeSearchStr(clean)}::${roleLabel.toLowerCase()}`;
    if (!key || seenPerf.has(key)) return;
    seenPerf.add(key);
    performers.push({ name: clean, role: roleLabel });
  };

  const splitCreditNames = (raw: string): string[] =>
    raw
      .split(/\s*(?:,|;|\/|\sy\s|\sand\s)\s*/i)
      .map((s) => s.trim())
      .filter(Boolean);

  const lines = shortDescription.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^provided to youtube by\s+/i.test(line)) {
      const dist = line.replace(/^provided to youtube by\s+/i, '').trim();
      if (dist && !distributor) distributor = dist;
      continue;
    }

    if (/^℗\s*/.test(line)) {
      const cleaned = line
        .replace(/^℗\s*/, '')
        .replace(/^\d{4}\s+/, '')
        .trim();
      if (cleaned && !label) label = cleaned;
      continue;
    }

    if (/^released on\s*:/i.test(line)) {
      const dt = line.replace(/^released on\s*:\s*/i, '').trim();
      if (dt && !releaseDate) releaseDate = dt;
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0 || colonIdx > 48) continue;
    const rawRole = line.slice(0, colonIdx).trim();
    const rawNames = line.slice(colonIdx + 1).trim();
    if (!rawNames) continue;
    const roleLower = rawRole.toLowerCase();

    if (
      /^(?:co[- ]?)?producer$|^executive producer$|^additional producer$|^vocal producer$|^beatmaker$|^producci[oó]n$|^productor/i.test(
        roleLower
      )
    ) {
      for (const n of splitCreditNames(rawNames)) pushUnique(producers, seenProd, n);
      continue;
    }

    if (/composer\s*[,&/]?\s*lyricist|writer\s*[,&/]?\s*composer/i.test(roleLower)) {
      for (const n of splitCreditNames(rawNames)) {
        pushUnique(composers, seenComp, n);
        pushUnique(lyricists, seenLyric, n);
      }
      continue;
    }

    if (/^(?:composer|music|composici[oó]n|compositor)/i.test(roleLower)) {
      for (const n of splitCreditNames(rawNames)) pushUnique(composers, seenComp, n);
      continue;
    }

    if (/^(?:lyricist|author|writer|songwriter|text|letra|letrista)/i.test(roleLower)) {
      for (const n of splitCreditNames(rawNames)) pushUnique(lyricists, seenLyric, n);
      continue;
    }

    if (
      /mixer|mixing|masterer|mastering|recording engineer|sound engineer|studio personnel|\bengineer\b/i.test(
        roleLower
      )
    ) {
      for (const n of splitCreditNames(rawNames)) {
        pushUnique(engineers, seenEng, `${n} (${rawRole})`);
      }
      continue;
    }

    if (/associated performer|vocals|featured artist|main artist|background vocals/i.test(roleLower)) {
      const roleLabel = /featured/i.test(roleLower)
        ? 'Artista invitado'
        : /vocal/i.test(roleLower)
          ? 'Voz'
          : 'Intérprete';
      for (const n of splitCreditNames(rawNames)) pushPerformer(n, roleLabel);
    }
  }

  return {
    performers,
    producers,
    composers,
    lyricists,
    engineers,
    ...(label ? { label } : {}),
    ...(distributor ? { distributor } : {}),
    ...(releaseDate ? { releaseDate } : {}),
  };
}

export const DZ_PREFIX = 'dz:';
export const toTrackId = (dzId: number | string): string => `${DZ_PREFIX}${dzId}`;
export const isDeezerTrackId = (id: string): boolean => id.startsWith(DZ_PREFIX);

/**
 * Extracts featured artist names from song titles like
 * "Cayó La Noche (feat. Cruzzi, Abhir Hathi, Bejo) [Remix]" or "Song ft. Artist1 & Artist2".
 */
export function parseFeaturedArtistsFromTitle(title: string): string[] {
  if (!title) return [];
  const results: string[] = [];
  const bracketRe = /[([]\s*(?:feat\.?|ft\.?|featuring|with|con)\s+([^)\]]+)[)\]]/gi;
  const inlineRe = /(?:^|\s)(?:feat\.?|ft\.?|featuring)\s+([^(\[]+)$/i;

  const pushChunk = (raw: string) => {
    const cleaned = raw
      .replace(/\s*(?:remix|version|versión|en vivo|live|official.*|audio.*|video.*)$/i, '')
      .trim();
    if (!cleaned) return;
    const parts = cleaned.split(/\s*(?:,|&|\/|\sy\s|\sx\s|\+)\s*/i);
    for (const part of parts) {
      const name = part.replace(/^["']|["']$/g, '').trim();
      if (
        name.length >= 2 &&
        !/^(?:remix|edit|version|versión|prod\.?|official|video|audio)$/i.test(name) &&
        !results.some((r) => r.toLowerCase() === name.toLowerCase())
      ) {
        results.push(name);
      }
    }
  };

  let m: RegExpExecArray | null;
  while ((m = bracketRe.exec(title)) !== null) {
    if (m[1]) pushChunk(m[1]);
  }
  const stripped = title.replace(bracketRe, '').trim();
  const inMatch = inlineRe.exec(stripped);
  if (inMatch?.[1]) {
    pushChunk(inMatch[1]);
  }
  return results;
}

type Json = Record<string, any>;

export function normalizeReleaseTitle(title: string): string {
  return String(title ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*(?:feat\.?|ft\.?|con|with|deluxe|edici[oó]n|explicit|remix|remaster|version|versi[oó]n)[^)]*\)/gi, ' ')
    .replace(/\[[^\]]*(?:deluxe|explicit|remix|remaster|version|versi[oó]n)[^\]]*\]/gi, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSearchStr(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Folds stylized artist/song punctuation (e.g. "FE!N" -> "fein", "P!NK" -> "pink",
 * "A$AP" -> "asap", "D.Valentino" -> "dvalentino", "M.D.L.R" -> "mdlr", "Don't" -> "dont")
 * while keeping normal words intact.
 */
function foldStylizedSearchStr(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(?<=[a-z0-9])!(?=[a-z0-9])/g, 'i')
    .replace(/(?<=[a-z0-9])\$/g, 's')
    .replace(/\$(?=[a-z0-9])/g, 's')
    .replace(/(?<=[a-z0-9])@(?=[a-z0-9])/g, 'a')
    .replace(/['’]/g, '')
    .replace(/(?<=[a-z0-9])\.(?=[a-z0-9])/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function collapseSearchStr(input: string): string {
  return foldStylizedSearchStr(input).replace(/\s+/g, '');
}

function tokenizeSearchStr(input: string): string[] {
  const clean = normalizeSearchStr(input);
  return clean ? clean.split(' ') : [];
}

function expandStylizedTokens(input: string): string[] {
  const out = new Set<string>();
  for (const t of tokenizeSearchStr(input)) {
    if (t) out.add(t);
  }
  const folded = foldStylizedSearchStr(input);
  if (folded) {
    for (const t of folded.split(' ')) {
      if (t) out.add(t);
    }
  }
  // Music synonym/stem expansion ("bzrp" <-> "bizarrap", "sesion"/"sessions" <-> "session")
  for (const t of Array.from(out)) {
    if (t === 'bzrp') out.add('bizarrap');
    else if (t === 'bizarrap') out.add('bzrp');
    else if (t === 'sesion' || t === 'sesiones' || t === 'sessions') out.add('session');
    else if (t === 'session') out.add('sesion');
  }
  return Array.from(out);
}

/** Strips featured artist parentheticals while keeping edition tags like (Remix) / [Remix] intact. */
function stripFeaturedFromTitle(title: string): string {
  return String(title ?? '')
    .replace(/\s*[([]\s*(?:feat\.?|ft\.?|featuring|with|con)\s+[^)\]]+[)\]]/gi, '')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+[^(\[]+$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function boundedEditDistance(a: string, b: string, maxDist = 2): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  if (m === 0) return n <= maxDist ? n : maxDist + 1;
  if (n === 0) return m <= maxDist ? m : maxDist + 1;

  // Adjacent single transposition (e.g. "ligths" <-> "lights") = distance 1
  if (m === n) {
    let diffs = 0;
    let first = -1;
    let second = -1;
    for (let i = 0; i < m; i++) {
      if (a[i] !== b[i]) {
        diffs++;
        if (first === -1) first = i;
        else if (second === -1) second = i;
      }
    }
    if (diffs === 2 && second === first + 1 && a[first] === b[second] && a[second] === b[first]) {
      return 1;
    }
  }

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n]!;
}

function scoreFuzzyWord(qTok: string, targetWords: ReadonlySet<string>, targetNorm: string): number {
  if (!qTok) return 0;
  if (targetWords.has(qTok)) return 1.0;
  let best = 0;
  for (const w of targetWords) {
    if (!w) continue;
    if (qTok.length >= 3 && w.startsWith(qTok)) {
      best = Math.max(best, 0.85);
      continue;
    }
    if (qTok.length >= 4 && Math.abs(w.length - qTok.length) <= 2) {
      const maxD = qTok.length >= 7 ? 2 : 1;
      const d = boundedEditDistance(qTok, w, maxD);
      if (d === 1) best = Math.max(best, 0.72);
      else if (d === 2 && qTok.length >= 7) best = Math.max(best, 0.45);
    }
  }
  if (best === 0 && qTok.length >= 3 && targetNorm.includes(qTok)) {
    best = 0.5;
  }
  return best;
}

export const SEARCH_CONNECTOR_STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'de', 'del', 'al', 'en', 'y', 'e', 'o', 'a',
  'un', 'una', 'unos', 'unas', 'con', 'por', 'para', 'the', 'of', 'and',
  'to', 'in', 'by', 'ft', 'feat', 'featuring',
]);

const LEADING_ARTICLE_RE = /^(?:un|una|unos|unas|el|la|los|las|the|a|an)\s+/i;

function stripLeadingArticle(normText: string): string {
  const stripped = normText.replace(LEADING_ARTICLE_RE, '').trim();
  return stripped.length >= 2 ? stripped : normText;
}

const LOW_QUALITY_COVER_RE =
  /\b(karaoke|tribute|tributo|cover\s+version|cover\s+of|covers?\s+vol|piano\s+cover|lullaby|8-?bit|ringtone|music\s+box|made\s+famous\s+by|originally\s+performed\s+by|in\s+the\s+style\s+of|homenaje\s+a|m[uú]sica\s+variada\s+rom[aá]ntica|pop\s+rock\s+espa[ñn]ol\s+de\s+los|sweet\s+little\s+band|rockabye\s+baby|vitamin\s+string|twinkle\s+twinkle|parodia|parody|reacci[oó]n|reaction|modo\s+letra)\b|\(\s*cover\b|\[\s*cover\b/i;

const UNREQUESTED_ALT_VERSION_RE =
  /\b(live|en\s+vivo|en\s+directo|directo|en\s+concierto|concierto|ac[uú]stic[oa]|acoustic|unplugged|versi[oó]n\s+cumbia|cumbia|salsa|bachata|mariachi|banda|llanera|hardstyle|techno|tabata|sped\s+up|slowed|nightcore|8d|instrumental|remix|mashup|demo|ensayo|rehearsal|cover)\b|\sx\s+.*(?:\bft\.?\b|\bfeat\.?\b|-)/i;

const YTM_NOISE_VIDEO_RE =
  /\b(parodia|parody|reacci[oó]n|reaction|karaoke|modo\s+letra|show\s+la\s+velada|live\s+tour|en\s+concierto|cover\s+by|tutorial|guitar\s+lesson|piano\s+tutorial|sped\s+up|slowed|8d\s+audio|nightcore|mashup)\b|\(\s*(?:letra|lyrics?)\s*\)|\[\s*(?:letra|lyrics?)\s*\]|\sx\s+.*(?:\bft\.?\b|\bfeat\.?\b|-)/i;

const YTM_VIDEO_NOISE_SUFFIX_RE =
  /\s*(?:[([]\s*(?:videoclip(?:\s+oficial)?|video\s+oficial|official\s+(?:music\s+)?video|official\s+audio|audio\s+oficial|lyric\s+video|letra|visualizer|hd|4k)\s*[)\]]|\|\s*(?:video\s+oficial|official\s+video).*)$/gi;

const ARTIST_CREDIT_SPLIT_RE = /\s*(?:,|&|\/|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\bwith\b|\bcon\b|\bx\b)\s*/i;

/**
 * Spotify/Apple-grade strict artist identity matching.
 * Never uses loose substring `.includes()` so homonyms, partial words, or tributes never leak into a profile.
 */
export function isStrictArtistMatch(
  candidateName: string,
  targetName: string,
  candidateId?: string,
  allowedIds?: ReadonlySet<string>
): boolean {
  if (candidateId && allowedIds?.has(String(candidateId))) {
    return true;
  }
  const cleanCand = String(candidateName ?? '').trim();
  const cleanTarget = String(targetName ?? '').trim();
  if (!cleanCand || !cleanTarget) return false;
  if (LOW_QUALITY_COVER_RE.test(cleanCand) && !LOW_QUALITY_COVER_RE.test(cleanTarget)) {
    return false;
  }
  const normTarget = normalizeSearchStr(cleanTarget);
  if (!normTarget) return false;
  const targetAlias = CANONICAL_ARTIST_ALIASES[normTarget];
  const targetAliasNorm = targetAlias ? normalizeSearchStr(targetAlias.canonicalName) : '';

  const checkSingle = (namePart: string): boolean => {
    const kn = normalizeSearchStr(namePart);
    if (!kn) return false;
    if (kn === normTarget) return true;
    if (targetAliasNorm && kn === targetAliasNorm) return true;
    const candAlias = CANONICAL_ARTIST_ALIASES[kn];
    if (candAlias && targetAlias && candAlias.canonicalDeezerId === targetAlias.canonicalDeezerId) {
      return true;
    }
    if (candAlias && normalizeSearchStr(candAlias.canonicalName) === normTarget) {
      return true;
    }
    return false;
  };

  if (checkSingle(cleanCand)) return true;
  const parts = cleanCand.split(ARTIST_CREDIT_SPLIT_RE).map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1) {
    return parts.some(checkSingle);
  }
  return false;
}

export interface ParsedNaturalMusicQuery {
  normalized: string;
  significantTokens: string[];
  strippedQuery: string;
  structuredPairs: Array<{ track: string; artist: string }>;
}

/**
 * Parses natural Spanish/English search phrases such as "zapatillas del canto del loco"
 * into clean stripped queries and structured { track, artist } pairs.
 */
export function parseNaturalMusicQuery(rawQ: string): ParsedNaturalMusicQuery {
  const trimmed = String(rawQ ?? '').trim();
  const normalized = normalizeSearchStr(trimmed);
  const allTokens = normalized ? normalized.split(' ') : [];
  const sigRaw = allTokens.filter((t) => !SEARCH_CONNECTOR_STOPWORDS.has(t));
  const significantTokens = sigRaw.length > 0 ? sigRaw : allTokens;

  const structuredPairs: Array<{ track: string; artist: string }> = [];
  const seenPairs = new Set<string>();
  const pushPair = (track: string, artist: string) => {
    const tr = track.trim();
    const ar = artist.trim();
    if (!tr || !ar) return;
    const key = `${normalizeSearchStr(tr)}::${normalizeSearchStr(ar)}`;
    if (seenPairs.has(key)) return;
    seenPairs.add(key);
    structuredPairs.push({ track: tr, artist: ar });
  };

  // Detect Spanish/English prepositional song-by-artist connectors ("zapatillas del canto del loco")
  let strippedQuery = trimmed;
  const connectorRe = /\s+(del|de\s+el|de\s+la|de\s+los|de\s+las|de|por|by)\s+/i;
  const connMatch = connectorRe.exec(trimmed);
  if (connMatch && connMatch.index > 0) {
    const left = trimmed.slice(0, connMatch.index).trim();
    const connector = connMatch[1]!.toLowerCase().replace(/\s+/g, ' ');
    const right = trimmed.slice(connMatch.index + connMatch[0].length).trim();
    if (left && right) {
      if (connector === 'del' || connector === 'de el') {
        pushPair(left, `el ${right}`);
        pushPair(left, right);
        strippedQuery = `${left} el ${right}`;
      } else if (connector === 'de la') {
        pushPair(left, `la ${right}`);
        pushPair(left, right);
        strippedQuery = `${left} la ${right}`;
      } else if (connector === 'de los') {
        pushPair(left, `los ${right}`);
        pushPair(left, right);
        strippedQuery = `${left} los ${right}`;
      } else if (connector === 'de las') {
        pushPair(left, `las ${right}`);
        pushPair(left, right);
        strippedQuery = `${left} las ${right}`;
      } else {
        pushPair(left, right);
        strippedQuery = `${left} ${right}`;
      }
    }
  } else if (allTokens.length >= 2) {
    pushPair(allTokens.slice(1).join(' '), allTokens[0]!);
    pushPair(allTokens.slice(0, -1).join(' '), allTokens[allTokens.length - 1]!);
  }

  return {
    normalized,
    significantTokens,
    strippedQuery: strippedQuery.trim() || trimmed,
    structuredPairs,
  };
}

function expandArtistNamesWithAliases(artistNames: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of artistNames) {
    const clean = String(raw ?? '').trim();
    if (!clean) continue;
    out.add(clean);
    const norm = normalizeSearchStr(clean);
    if (norm === 'cruzzi') {
      out.add('Cruz Cafune');
    } else if (norm === 'cruz cafune') {
      out.add('Cruzzi');
    }
  }
  return Array.from(out);
}

function scoreFieldTokens(
  queryTokens: readonly string[],
  normQuery: string,
  title: string,
  artistNames: readonly string[],
  albumName?: string
): number {
  if (!normQuery || queryTokens.length === 0) return 0;
  const sigRaw = queryTokens.filter((t) => !SEARCH_CONNECTOR_STOPWORDS.has(t));
  const evalTokens = sigRaw.length > 0 ? sigRaw : queryTokens;

  const foldedQuery = foldStylizedSearchStr(normQuery);
  const collapsedQuery = foldedQuery.replace(/\s+/g, '');

  const normTitle = normalizeSearchStr(title);
  const foldedTitle = foldStylizedSearchStr(title);
  const cleanTitleNoFeat = normalizeSearchStr(stripFeaturedFromTitle(title));
  const foldedCleanTitleNoFeat = foldStylizedSearchStr(stripFeaturedFromTitle(title));
  const titleWords = new Set(expandStylizedTokens(title));

  const expandedArtistList = expandArtistNamesWithAliases(artistNames);
  const normArtists = expandedArtistList.map((n) => normalizeSearchStr(n)).filter(Boolean);
  const collapsedArtists = expandedArtistList.map((n) => collapseSearchStr(n)).filter(Boolean);
  const artistWordSet = new Set(expandedArtistList.flatMap((a) => expandStylizedTokens(a)));
  const normArtistJoined = normArtists.join(' ');
  const normAlbum = albumName ? normalizeSearchStr(albumName) : '';
  const albumWords = new Set(albumName ? expandStylizedTokens(albumName) : []);

  const normTitleCore = stripLeadingArticle(normTitle);
  const cleanTitleCore = stripLeadingArticle(cleanTitleNoFeat);
  const foldedTitleCore = stripLeadingArticle(foldedCleanTitleNoFeat);
  const normQueryCore = stripLeadingArticle(normQuery);
  const foldedQueryCore = stripLeadingArticle(foldedQuery);
  let score = 0;

  const isExactTitle =
    normTitle === normQuery ||
    foldedTitle === foldedQuery ||
    cleanTitleNoFeat === normQuery ||
    foldedCleanTitleNoFeat === foldedQuery ||
    (normQueryCore.length >= 4 &&
      (normTitleCore === normQueryCore ||
        cleanTitleCore === normQueryCore ||
        foldedTitleCore === foldedQueryCore));

  if (isExactTitle) {
    // On single-word queries (e.g. "blinding"), leave headroom so mega-hit prefix titles ("Blinding Lights") can compete via popularity
    score += evalTokens.length === 1 ? 165 : 180;
  } else if (
    evalTokens.length === 1 &&
    normQuery.length >= 4 &&
    (normTitle.startsWith(`${normQuery} `) ||
      foldedTitle.startsWith(`${foldedQuery} `) ||
      cleanTitleCore.startsWith(`${normQueryCore} `))
  ) {
    score += 115;
  } else if (
    foldedQuery.length >= 5 &&
    (boundedEditDistance(foldedQuery, foldedCleanTitleNoFeat, 1) <= 1 ||
      (foldedQueryCore.length >= 5 && boundedEditDistance(foldedQueryCore, foldedTitleCore, 1) <= 1))
  ) {
    // 1-edit / transposition whole-title match (e.g. "blinding ligths" -> "blinding lights")
    score += 145;
  }

  if (collapsedArtists.some((a) => a === collapsedQuery)) score += 155;
  for (const a of normArtists) {
    if (
      `${a} ${normTitle}` === normQuery ||
      `${normTitle} ${a}` === normQuery ||
      `${a} ${cleanTitleNoFeat}` === normQuery ||
      `${cleanTitleNoFeat} ${a}` === normQuery
    ) {
      score += 185;
      break;
    }
  }

  let matchedInTitleCount = 0;
  let matchedInArtistCount = 0;
  let totalCoveredTokens = 0;

  for (const rawTok of evalTokens) {
    const tokVariants = expandStylizedTokens(rawTok);
    let titleSim = 0;
    let artistSim = 0;
    let albumSim = 0;
    for (const v of tokVariants) {
      titleSim = Math.max(titleSim, scoreFuzzyWord(v, titleWords, foldedTitle));
      artistSim = Math.max(artistSim, scoreFuzzyWord(v, artistWordSet, normArtistJoined));
      if (normAlbum) {
        albumSim = Math.max(albumSim, scoreFuzzyWord(v, albumWords, normAlbum));
      }
    }

    if (titleSim === 1.0) {
      matchedInTitleCount++;
      score += 36;
    } else if (titleSim >= 0.72) {
      matchedInTitleCount++;
      score += Math.round(36 * titleSim);
    } else if (titleSim > 0) {
      score += Math.round(12 * titleSim);
    }

    if (titleSim < 0.72) {
      if (artistSim === 1.0) {
        matchedInArtistCount++;
        score += 32;
      } else if (artistSim >= 0.72) {
        matchedInArtistCount++;
        score += Math.round(32 * artistSim);
      } else if (artistSim > 0) {
        score += Math.round(10 * artistSim);
      }
    }

    if (titleSim < 0.72 && artistSim < 0.72 && albumSim >= 0.72) {
      score += 14;
    }

    if (titleSim >= 0.72 || artistSim >= 0.72 || albumSim >= 0.72) {
      totalCoveredTokens++;
    }
  }

  // Split Artist + Track intent (e.g. "zapatillas del canto del loco" -> zapatillas in title AND canto/loco in artist)
  // Do NOT trigger when every query token already matched inside the song title (prevents
  // "Blinding Lights" by "The Northern Lights Quintet" from beating The Weeknd).
  if (
    evalTokens.length >= 2 &&
    matchedInTitleCount >= 1 &&
    matchedInArtistCount >= 1 &&
    matchedInTitleCount < evalTokens.length
  ) {
    score += 150;
    if (totalCoveredTokens === evalTokens.length) {
      score += 45;
    }
  } else if (totalCoveredTokens === evalTokens.length) {
    score += 95;
  }

  // Boost clean exact/prefix matches on title when single or short query (ignoring leading article)
  if (
    normTitle.startsWith(normQuery) ||
    foldedTitle.startsWith(foldedQuery) ||
    (normQueryCore.length >= 4 && normTitleCore.startsWith(normQueryCore))
  ) {
    score += 18;
  }
  if (normArtists.some((a) => a === normQuery)) {
    score += 145;
  } else if (
    evalTokens.length === 1 &&
    normQuery.length >= 3 &&
    normArtists.some((a) => a.startsWith(normQuery))
  ) {
    // Prefix artist typing (e.g. "quev" -> Quevedo, "biz" -> Bizarrap)
    score += 55;
  }

  return score;
}

export function scoreTrackForQuery(track: Track, query: string): number {
  const normQuery = normalizeSearchStr(query);
  const queryTokens = tokenizeSearchStr(query);
  let score = scoreFieldTokens(
    queryTokens,
    normQuery,
    track.title,
    track.artists.map((a) => a.name),
    track.album?.name
  );
  const hay = `${track.title} ${track.artists.map((a) => a.name).join(' ')} ${track.album?.name ?? ''}`;
  if (LOW_QUALITY_COVER_RE.test(hay) && !LOW_QUALITY_COVER_RE.test(query)) {
    score -= 180;
  } else if (UNREQUESTED_ALT_VERSION_RE.test(track.title) && !UNREQUESTED_ALT_VERSION_RE.test(query)) {
    score -= 65;
  }
  return score;
}

export function scoreAlbumForQuery(album: AlbumSummary, query: string): number {
  const normQuery = normalizeSearchStr(query);
  const queryTokens = tokenizeSearchStr(query);
  const base = scoreFieldTokens(
    queryTokens,
    normQuery,
    album.title,
    album.artists.map((a) => a.name)
  );
  // Slight adjustment so exact song matches beat album cards when both exist
  return base > 0 ? base - 8 : 0;
}

export function scoreArtistForQuery(artist: ArtistSummary, query: string): number {
  const normQuery = normalizeSearchStr(query);
  const collapsedQuery = collapseSearchStr(query);
  const queryTokens = tokenizeSearchStr(query);
  if (!normQuery || queryTokens.length === 0) return 0;
  const normName = normalizeSearchStr(artist.name);
  const collapsedName = collapseSearchStr(artist.name);
  const queryAlias = CANONICAL_ARTIST_ALIASES[normQuery]?.canonicalName;
  const artistAlias = CANONICAL_ARTIST_ALIASES[normName]?.canonicalName;
  if (
    normName === normQuery ||
    (queryAlias && normalizeSearchStr(queryAlias) === normName) ||
    (queryAlias && artistAlias && queryAlias === artistAlias) ||
    (collapsedQuery.length >= 4 && collapsedName === collapsedQuery)
  ) {
    return 640;
  }
  const expandedNames = expandArtistNamesWithAliases([artist.name]);
  const nameWords = new Set(expandedNames.flatMap((n) => expandStylizedTokens(n)));
  const wordHits = queryTokens.filter((t) => nameWords.has(t)).length;
  if (wordHits === queryTokens.length) return 560;
  // Fuzzy exact artist match (e.g. "qeuvedo" -> "Quevedo", "bad buny" -> "Bad Bunny", "cruz cafne" -> "Cruz Cafuné")
  for (const cand of expandedNames) {
    const colCand = collapseSearchStr(cand);
    if (collapsedQuery.length >= 4 && colCand.length >= 4) {
      const dist = boundedEditDistance(collapsedQuery, colCand, collapsedQuery.length >= 7 ? 2 : 1);
      if (dist === 1) return 520;
      if (dist === 2 && collapsedQuery.length >= 7) return 440;
    }
  }
  if (
    collapsedQuery.length >= 3 &&
    (collapsedName.startsWith(collapsedQuery) || collapsedQuery === collapsedName)
  ) {
    return 320;
  }
  if (
    collapsedQuery.length >= 4 &&
    (collapsedName.includes(collapsedQuery) || collapsedQuery.includes(collapsedName))
  ) {
    return 240;
  }
  if (normName.includes(normQuery) || normQuery.includes(normName)) return 140;
  return wordHits * 28;
}

const GENRE_CHART_MAP: Record<string, number> = {
  'género: latino': 197,
  'género: reggaetón': 122,
  'género: rap & hip-hop': 116,
  'género: pop': 132,
  'género: electrónica': 106,
  'género: r&b': 165,
  'género: dance': 113,
  'género: rock': 152,
};

export interface SwrLruOptions {
  maxEntries: number;
  freshTtlMs: number;
  staleTtlMs: number;
}

interface SwrCacheEntry<T> {
  at: number;
  value: T;
}

/**
 * Stale-While-Revalidate LRU cache with in-flight request deduplication.
 * Fresh hits return immediately; stale hits return immediately while triggering
 * a deduplicated background refresh.
 */
export class SwrLruCache<T> {
  private readonly entries = new Map<string, SwrCacheEntry<T>>();
  private readonly inFlight = new Map<string, Promise<T>>();
  private readonly revalidating = new Map<string, Promise<void>>();
  private readonly maxEntries: number;
  private readonly freshTtlMs: number;
  private readonly staleTtlMs: number;

  public constructor(options: SwrLruOptions) {
    this.maxEntries = Math.max(1, options.maxEntries);
    this.freshTtlMs = Math.max(0, options.freshTtlMs);
    this.staleTtlMs = Math.max(this.freshTtlMs, options.staleTtlMs);
  }

  public get size(): number {
    return this.entries.size;
  }

  public peek(key: string): { value: T; fresh: boolean; stale: boolean } | null {
    const hit = this.entries.get(key);
    if (!hit) return null;
    // Touch LRU order
    this.entries.delete(key);
    this.entries.set(key, hit);
    const age = Date.now() - hit.at;
    if (age <= this.freshTtlMs) {
      return { value: hit.value, fresh: true, stale: false };
    }
    if (age <= this.staleTtlMs) {
      return { value: hit.value, fresh: false, stale: true };
    }
    this.entries.delete(key);
    return null;
  }

  public set(key: string, value: T): void {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    }
    this.entries.set(key, { at: Date.now(), value });
    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }
  }

  public delete(key: string): void {
    this.entries.delete(key);
  }

  public clear(): void {
    this.entries.clear();
  }

  public revalidate(key: string, loader: () => Promise<T>): void {
    if (this.revalidating.has(key) || this.inFlight.has(key)) return;
    const job = (async () => {
      try {
        const value = await loader();
        this.set(key, value);
      } catch {
        // Keep stale value on background refresh failure
      } finally {
        this.revalidating.delete(key);
      }
    })();
    this.revalidating.set(key, job);
  }

  public async getOrLoad(
    key: string,
    loader: (isBackgroundRefresh: boolean) => Promise<T>,
    options?: { bypassInFlight?: boolean; cacheResult?: (val: T) => boolean }
  ): Promise<T> {
    const peeked = this.peek(key);
    if (peeked) {
      if (peeked.stale) {
        this.revalidate(key, () => loader(true));
      }
      return peeked.value;
    }

    if (!options?.bypassInFlight) {
      const pending = this.inFlight.get(key);
      if (pending) return pending;
    }

    const exec = (async () => {
      const value = await loader(false);
      if (!options?.cacheResult || options.cacheResult(value)) {
        this.set(key, value);
      }
      return value;
    })();

    if (!options?.bypassInFlight) {
      this.inFlight.set(key, exec);
    }
    try {
      return await exec;
    } finally {
      if (!options?.bypassInFlight && this.inFlight.get(key) === exec) {
        this.inFlight.delete(key);
      }
    }
  }
}

function linkTimeoutSignal(
  outerSignal: AbortSignal | undefined,
  timeoutMs: number
): { signal: AbortSignal; cleanup: () => void } {
  const ctrl = new AbortController();
  if (outerSignal?.aborted) {
    ctrl.abort();
    return { signal: ctrl.signal, cleanup: () => {} };
  }
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onOuter = () => ctrl.abort();
  outerSignal?.addEventListener('abort', onOuter, { once: true });
  return {
    signal: ctrl.signal,
    cleanup: () => {
      clearTimeout(timer);
      outerSignal?.removeEventListener('abort', onOuter);
    },
  };
}

export class DeezerCatalog {
  private readonly fetchFn: typeof fetch;
  private readonly cache = new SwrLruCache<Json>({
    maxEntries: 220,
    freshTtlMs: 3 * 60_000,
    staleTtlMs: 20 * 60_000,
  });
  private readonly searchCache = new SwrLruCache<SearchResultBundle>({
    maxEntries: 128,
    freshTtlMs: 5 * 60_000,
    staleTtlMs: 60 * 60_000,
  });
  private readonly suggestionsCache = new SwrLruCache<string[]>({
    maxEntries: 128,
    freshTtlMs: 5 * 60_000,
    staleTtlMs: 60 * 60_000,
  });
  private readonly homeCache = new SwrLruCache<HomeFeedResult>({
    maxEntries: 8,
    freshTtlMs: 3 * 60_000,
    staleTtlMs: 30 * 60_000,
  });
  private readonly exploreCache = new SwrLruCache<HomeFeedResult>({
    maxEntries: 8,
    freshTtlMs: 5 * 60_000,
    staleTtlMs: 60 * 60_000,
  });
  private readonly ytmVisualsCache = new Map<
    string,
    {
      at: number;
      data: {
        avatarUrl?: string;
        bannerUrl?: string;
        listenersText?: string;
        bio?: string;
        ytmAlbumTitles?: string[];
        ytmSingleOrEpTitles?: string[];
        ytmHasFullDiscography?: boolean;
      } | null;
    }
  >();

  private readPersistedYtmVisuals(normKey: string): {
    avatarUrl?: string;
    bannerUrl?: string;
    listenersText?: string;
  } | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem('pmusic:ytm-artist-visuals:v1');
      if (!raw) return null;
      const map = JSON.parse(raw) as Record<
        string,
        { at: number; avatarUrl?: string; bannerUrl?: string; listenersText?: string }
      >;
      const hit = map?.[normKey];
      if (!hit || typeof hit.at !== 'number' || Date.now() - hit.at > 24 * 3600_000) {
        return null;
      }
      return {
        avatarUrl: hit.avatarUrl,
        bannerUrl: hit.bannerUrl,
        listenersText: hit.listenersText,
      };
    } catch {
      return null;
    }
  }

  private writePersistedYtmVisuals(
    normKey: string,
    data: { avatarUrl?: string; bannerUrl?: string; listenersText?: string }
  ): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      if (!data.bannerUrl && !data.avatarUrl && !data.listenersText) return;
      const raw = window.localStorage.getItem('pmusic:ytm-artist-visuals:v1');
      const map: Record<
        string,
        { at: number; avatarUrl?: string; bannerUrl?: string; listenersText?: string }
      > = raw ? JSON.parse(raw) : {};
      map[normKey] = {
        at: Date.now(),
        ...(data.avatarUrl ? { avatarUrl: data.avatarUrl } : {}),
        ...(data.bannerUrl ? { bannerUrl: data.bannerUrl } : {}),
        ...(data.listenersText ? { listenersText: data.listenersText } : {}),
      };
      const keys = Object.keys(map);
      if (keys.length > 120) {
        keys
          .sort((a, b) => (map[a]?.at ?? 0) - (map[b]?.at ?? 0))
          .slice(0, keys.length - 120)
          .forEach((k) => {
            delete map[k];
          });
      }
      window.localStorage.setItem('pmusic:ytm-artist-visuals:v1', JSON.stringify(map));
    } catch {
      // ignore quota / SSR errors
    }
  }
  private readonly artistDetailCache = new SwrLruCache<ArtistDetail>({
    maxEntries: 64,
    freshTtlMs: 10 * 60_000,
    staleTtlMs: 2 * 3600_000,
  });
  private readonly artistNameIdCache = new SwrLruCache<string>({
    maxEntries: 128,
    freshTtlMs: 30 * 60_000,
    staleTtlMs: 6 * 3600_000,
  });
  private readonly albumDetailCache = new SwrLruCache<AlbumDetail>({
    maxEntries: 64,
    freshTtlMs: 15 * 60_000,
    staleTtlMs: 4 * 3600_000,
  });
  private readonly albumQueryCache = new SwrLruCache<AlbumDetail>({
    maxEntries: 64,
    freshTtlMs: 15 * 60_000,
    staleTtlMs: 4 * 3600_000,
  });
  private readonly playlistDetailCache = new SwrLruCache<PlaylistDetail>({
    maxEntries: 32,
    freshTtlMs: 10 * 60_000,
    staleTtlMs: 60 * 60_000,
  });
  private readonly relatedCache = new SwrLruCache<RelatedResult>({
    maxEntries: 64,
    freshTtlMs: 10 * 60_000,
    staleTtlMs: 2 * 3600_000,
  });
  private readonly creditsCache = new Map<string, { at: number; credits: TrackCredits }>();
  private readonly spotifyAvatarCache = new Map<string, { at: number; url: string | null }>();
  private readonly inFlightSpotifyAvatar = new Map<string, Promise<string | null>>();
  private readonly appleArtistVisualsCache = new Map<
    string,
    { at: number; visuals: { avatarUrl: string; bannerUrl: string } | null }
  >();
  private readonly inFlightAppleVisuals = new Map<
    string,
    Promise<{ avatarUrl: string; bannerUrl: string } | null>
  >();
  private mbNextAllowedAtMs = 0;
  private activeDeezerReqs = 0;
  private readonly deezerQueue: Array<() => void> = [];

  public constructor(fetchFn?: typeof fetch) {
    this.fetchFn = fetchFn ?? globalThis.fetch.bind(globalThis);
  }

  private async acquireDeezerSlot(): Promise<void> {
    if (this.activeDeezerReqs < 16) {
      this.activeDeezerReqs++;
      return;
    }
    await new Promise<void>((resolve) => {
      this.deezerQueue.push(resolve);
    });
    this.activeDeezerReqs++;
  }

  private releaseDeezerSlot(): void {
    this.activeDeezerReqs = Math.max(0, this.activeDeezerReqs - 1);
    const next = this.deezerQueue.shift();
    if (next) next();
  }

  private async fetchDeezerRaw(path: string, signal?: AbortSignal, timeoutMs = 1500): Promise<Json> {
    const backoffMs = [0, 260];
    for (let attempt = 0; attempt < backoffMs.length; attempt++) {
      if (signal?.aborted) throw new Error('Aborted');
      if (backoffMs[attempt]! > 0) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, backoffMs[attempt]!);
          signal?.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
        });
        if (signal?.aborted) throw new Error('Aborted');
      }
      await this.acquireDeezerSlot();
      let shouldRetry = false;
      const linked = linkTimeoutSignal(signal, timeoutMs);
      try {
        const res = await this.fetchFn(`${API}${path}`, { signal: linked.signal });
        if (res.status === 429 && attempt < backoffMs.length - 1) {
          shouldRetry = true;
        } else {
          if (!res.ok) throw new Error(`Deezer ${res.status}`);
          const data = (await res.json()) as Json;
          if (data?.error) {
            if (Number(data.error?.code) === 4 && attempt < backoffMs.length - 1) {
              shouldRetry = true;
            } else {
              throw new Error(String(data.error?.message ?? 'Deezer error'));
            }
          } else {
            return data;
          }
        }
      } finally {
        linked.cleanup();
        this.releaseDeezerSlot();
      }
      if (shouldRetry) continue;
    }
    throw new Error('Deezer quota exceeded');
  }

  private async get(path: string, signal?: AbortSignal, timeoutMs = 1500): Promise<Json> {
    return this.cache.getOrLoad(
      path,
      (isBg) => this.fetchDeezerRaw(path, isBg ? undefined : signal, timeoutMs),
      { bypassInFlight: Boolean(signal) }
    );
  }

  private async runTimedGet(path: string, timeoutMs = 1100, signal?: AbortSignal): Promise<Json | null> {
    const linked = linkTimeoutSignal(signal, timeoutMs);
    try {
      return await this.get(path, linked.signal, timeoutMs);
    } catch {
      return null;
    } finally {
      linked.cleanup();
    }
  }

  public mapTrack(t: Json, albumOverride?: Json): Track {
    const album = t.album ?? albumOverride;
    const rawList: Array<{ id?: string; name: string }> = [];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();

    const pushArtist = (idVal: unknown, nameVal: unknown) => {
      const rawName = typeof nameVal === 'string' ? nameVal.trim() : '';
      if (!rawName) return;
      const rawId =
        idVal !== undefined && idVal !== null && String(idVal).trim()
          ? String(idVal).trim()
          : undefined;
      const canon = canonicalizeArtistIdentity(rawId, rawName);
      const name = canon.name;
      const id = canon.id;
      const lower = name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      const hasTokenOverlap = Array.from(seenNames).some(
        (existing) => existing === lower || existing.startsWith(`${lower} `) || lower.startsWith(`${existing} `)
      );
      if ((id && seenIds.has(id)) || seenNames.has(lower) || hasTokenOverlap) return;
      if (id) seenIds.add(id);
      seenNames.add(lower);
      rawList.push(id ? { id, name } : { name });
    };

    if (t.artist) pushArtist(t.artist.id, t.artist.name);
    if (Array.isArray(t.contributors)) {
      for (const c of t.contributors) {
        if (c) pushArtist(c.id, c.name);
      }
    }
    const extraFeatured = parseFeaturedArtistsFromTitle(
      String(t.title ?? t.title_short ?? '')
    );
    for (const extraName of extraFeatured) {
      pushArtist(undefined, extraName);
    }

    const rawTitle = String(t.title ?? t.title_short ?? '');
    const shortTitle = String(t.title_short ?? t.title ?? '');
    const hasRemixOrVersionInFullTitle =
      rawTitle.length > shortTitle.length &&
      /\b(?:remix|version|versión|live|en\s+vivo|en\s+directo|directo|en\s+concierto|concierto|acústico|acoustic|unplugged|cumbia|salsa|bachata|mariachi|banda|instrumental|karaoke|tributo|tribute|cover|edit|vip|session|sesión|demo)\b/i.test(rawTitle);
    const rawRank = Number(t.rank ?? 0);
    const popularity = Number.isFinite(rawRank) && rawRank > 0 ? rawRank : undefined;

    const maxAllowedIso = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const validReleaseDates = [t?.release_date, album?.release_date, t?.album?.release_date]
      .map((val) => (typeof val === 'string' ? val.trim().slice(0, 10) : ''))
      .filter((val) => /^\d{4}-\d{2}-\d{2}$/.test(val) && val <= maxAllowedIso)
      .sort((a, b) => b.localeCompare(a));
    const rawReleaseDate = validReleaseDates[0];

    return {
      id: toTrackId(t.id),
      title: hasRemixOrVersionInFullTitle ? rawTitle : shortTitle,
      artists: rawList.length ? rawList : [{ name: 'Artista' }],
      album: album ? { id: String(album.id), name: String(album.title) } : undefined,
      durationSec: Number(t.duration) || 200,
      thumbnailUrl: album?.cover_medium ?? album?.cover ?? '',
      thumbnailHighUrl: album?.cover_xl ?? album?.cover_big ?? album?.cover_medium,
      isExplicit: Boolean(t.explicit_lyrics),
      source: 'ytmusic',
      releaseYear: rawReleaseDate
        ? Number(rawReleaseDate.slice(0, 4))
        : album?.release_date
          ? Number(String(album.release_date).slice(0, 4))
          : undefined,
      ...(rawReleaseDate ? { releaseDate: rawReleaseDate } : {}),
      ...(popularity !== undefined ? { popularity } : {}),
    };
  }

  private async enrichTracks(
    rawTracks: Json[],
    mappedTracks: Track[],
    maxCount = 12,
    signal?: AbortSignal,
    timeoutMs = 600,
    concurrency = 6,
    totalBudgetMs?: number
  ): Promise<Track[]> {
    const out = [...mappedTracks];
    const indicesToEnrich: number[] = [];
    const cap = Math.min(rawTracks.length, out.length, maxCount);
    for (let i = 0; i < cap; i++) {
      const raw = rawTracks[i];
      if (raw?.id && !Array.isArray(raw.contributors)) {
        indicesToEnrich.push(i);
      }
    }
    if (indicesToEnrich.length === 0) return out;

    const deadlineAt = totalBudgetMs ? Date.now() + totalBudgetMs : Number.POSITIVE_INFINITY;
    const enrichOne = async (idx: number) => {
      const raw = rawTracks[idx];
      const existing = out[idx];
      if (!raw?.id || !existing) return;
      const remaining = totalBudgetMs ? Math.max(80, deadlineAt - Date.now()) : timeoutMs;
      const perReqTimeout = Math.min(timeoutMs, remaining);
      const linked = linkTimeoutSignal(signal, perReqTimeout);
      try {
        const full = await this.get(`/track/${encodeURIComponent(String(raw.id))}`, linked.signal, perReqTimeout);
        const fullMapped = this.mapTrack(full, raw.album);
        const merged = [...fullMapped.artists];
        const have = new Set(merged.map((a) => a.name.toLowerCase()));
        for (const orig of existing.artists) {
          if (!have.has(orig.name.toLowerCase())) {
            merged.push(orig);
            have.add(orig.name.toLowerCase());
          }
        }
        const shouldUpgradeDate =
          Boolean(fullMapped.releaseDate) &&
          (!existing.releaseDate || fullMapped.releaseDate! > existing.releaseDate);
        out[idx] = {
          ...existing,
          artists: merged.length > 0 ? merged : existing.artists,
          ...(shouldUpgradeDate
            ? {
                releaseDate: fullMapped.releaseDate,
                releaseYear: fullMapped.releaseYear ?? existing.releaseYear,
              }
            : {}),
        };
      } catch {
        // Ignore timeout / network error per track and keep original mapped artists
      } finally {
        linked.cleanup();
      }
    };

    for (let i = 0; i < indicesToEnrich.length; i += concurrency) {
      if (signal?.aborted || Date.now() >= deadlineAt) break;
      await Promise.allSettled(indicesToEnrich.slice(i, i + concurrency).map(enrichOne));
    }
    return out;
  }

  private mapArtist(a: Json): ArtistSummary {
    const canon = canonicalizeArtistIdentity(String(a.id), String(a.name));
    return {
      id: canon.id ?? String(a.id),
      name: canon.name || String(a.name),
      thumbnailUrl: sanitizeArtistImageUrl(a.picture_big ?? a.picture_medium ?? a.picture ?? ''),
      subscribersText: a.nb_fan ? `${Number(a.nb_fan).toLocaleString('es-ES')} fans` : undefined,
    };
  }

  private mapAlbum(a: Json, artist?: Json): AlbumSummary {
    const artistList: Array<{ id?: string; name: string }> = [];
    const seen = new Set<string>();
    const pushAr = (rawAr: Json | undefined) => {
      const rawName = typeof rawAr?.name === 'string' ? rawAr.name.trim() : '';
      if (!rawName) return;
      const rawId =
        rawAr?.id !== undefined && rawAr?.id !== null && String(rawAr.id).trim()
          ? String(rawAr.id).trim()
          : undefined;
      const canon = canonicalizeArtistIdentity(rawId, rawName);
      const norm = normalizeSearchStr(canon.name);
      if (!norm || seen.has(norm)) return;
      seen.add(norm);
      artistList.push(canon.id ? { id: canon.id, name: canon.name } : { name: canon.name });
    };
    if (a.artist) pushAr(a.artist);
    if (Array.isArray(a.contributors)) {
      for (const c of a.contributors) pushAr(c);
    }
    if (artist) pushAr(artist);
    const rawReleaseDate =
      typeof a?.release_date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(a.release_date.trim())
        ? a.release_date.trim().slice(0, 10)
        : undefined;
    const rawRecType = String(a?.record_type ?? '').trim().toLowerCase();
    const recordType =
      rawRecType === 'album' ||
      rawRecType === 'ep' ||
      rawRecType === 'single' ||
      rawRecType === 'compile'
        ? rawRecType
        : undefined;
    const nbTracksRaw = Number(a?.nb_tracks);
    const trackCount =
      Number.isFinite(nbTracksRaw) && nbTracksRaw > 0 ? Math.round(nbTracksRaw) : undefined;
    return {
      id: String(a.id),
      title: String(a.title),
      artists: artistList,
      year: rawReleaseDate
        ? Number(rawReleaseDate.slice(0, 4))
        : a.release_date
          ? Number(String(a.release_date).slice(0, 4))
          : undefined,
      ...(rawReleaseDate ? { releaseDate: rawReleaseDate } : {}),
      ...(recordType ? { recordType } : {}),
      ...(trackCount ? { trackCount } : {}),
      thumbnailUrl: a.cover_big ?? a.cover_medium ?? a.cover ?? '',
    };
  }

  private mapPlaylist(p: Json): PlaylistSummary {
    return {
      id: String(p.id),
      title: String(p.title),
      author: p.user?.name ?? 'Deezer',
      trackCount: p.nb_tracks,
      thumbnailUrl: p.picture_big ?? p.picture_medium ?? '',
      source: 'ytmusic',
    };
  }

  private async searchItunesCatalogFallback(
    query: string,
    signal?: AbortSignal
  ): Promise<Track[]> {
    const cleanQ = query.trim();
    if (!cleanQ || signal?.aborted) return [];
    const fetchCountry = async (country: string): Promise<Track[]> => {
      const linked = linkTimeoutSignal(signal, 1100);
      try {
        const res = await this.fetchFn(
          `https://itunes.apple.com/search?term=${encodeURIComponent(cleanQ)}&entity=song&country=${country}&limit=15`,
          { signal: linked.signal }
        );
        if (!res.ok) return [];
        const json = (await res.json()) as { results?: Array<Record<string, any>> };
        const rows = Array.isArray(json?.results) ? json.results : [];
        const out: Track[] = [];
        for (const row of rows) {
          const trackId = String(row?.trackId ?? '').trim();
          const title = String(row?.trackName ?? '').trim();
          const artistRaw = String(row?.artistName ?? '').trim();
          if (!trackId || !title || !artistRaw) continue;
          const art100 = String(row?.artworkUrl100 ?? row?.artworkUrl60 ?? '').trim();
          const artHigh = art100 ? art100.replace(/\/\d+x\d+bb\./, '/600x600bb.') : '';
          const relDateRaw = String(row?.releaseDate ?? '').trim().slice(0, 10);
          const validDate = /^\d{4}-\d{2}-\d{2}$/.test(relDateRaw) ? relDateRaw : undefined;
          const artists = artistRaw
            .split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b)\s*/i)
            .map((s) => s.trim())
            .filter(Boolean)
            .map((name) => ({ name }));
          out.push({
            id: `it_${trackId}`,
            title,
            artists: artists.length > 0 ? artists : [{ name: artistRaw }],
            album: row?.collectionName
              ? {
                  id: row?.collectionId ? `it_alb_${row.collectionId}` : `it_alb_${trackId}`,
                  name: String(row.collectionName),
                }
              : undefined,
            durationSec: Math.max(30, Math.round(Number(row?.trackTimeMillis ?? 180_000) / 1000)),
            thumbnailUrl: artHigh || art100,
            thumbnailHighUrl: artHigh || art100,
            isExplicit: String(row?.trackExplicitness ?? '').toLowerCase() === 'explicit',
            source: 'youtube',
            ...(validDate ? { releaseDate: validDate, releaseYear: Number(validDate.slice(0, 4)) } : {}),
          });
        }
        return out;
      } catch {
        return [];
      } finally {
        linked.cleanup();
      }
    };
    const esTracks = await fetchCountry('ES');
    if (esTracks.length > 0) return esTracks;
    return fetchCountry('US');
  }

  /**
   * Direct, zero-overhead YouTube Music WEB_REMIX search using EU consent cookies.
   * Runs on BOTH Desktop (Node sidecar) and Android Mobile (via `/api/ytm-proxy`) in ~250-550ms
   * with Google spell-correction, official Art Tracks, play counts, and monthly listeners.
   */
  private async searchYtMusicCatalog(
    query: string,
    filter: SearchFilter,
    signal?: AbortSignal,
    timeoutMs = 700
  ): Promise<{
    songs: Track[];
    artists: Array<{ name: string; browseId?: string; thumbnailUrl: string; subscribersText?: string; audienceCount: number }>;
    topCardTrackKey?: string;
    topCardArtistNorm?: string;
  }> {
    const empty = { songs: [] as Track[], artists: [] as Array<{ name: string; browseId?: string; thumbnailUrl: string; subscribersText?: string; audienceCount: number }> };
    const cleanQ = query.trim();
    if (!cleanQ || signal?.aborted) return empty;
    const allowNoiseInQuery = YTM_NOISE_VIDEO_RE.test(cleanQ);
    const linked = linkTimeoutSignal(signal, timeoutMs);
    try {
      const bodyObj: Record<string, unknown> = {
        context: { client: YTM_WEB_REMIX_CLIENT },
        query: cleanQ,
      };
      // When specifically filtering songs, pass official YTMusic Songs filter param;
      // for 'all', omit params so we receive BOTH the spell-corrected Top Result Card AND official songs/artists.
      if (filter === 'song') {
        bodyObj.params = 'EgWKAQIIAWoMEAMQBBAJEAoQBRAV';
      }
      const res = await this.fetchFn('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
        method: 'POST',
        headers: buildYtmRequestHeaders(),
        body: JSON.stringify(bodyObj),
        signal: linked.signal,
      });
      if (!res.ok) return empty;
      const json = (await res.json()) as Json;
      const tabs = json?.contents?.tabbedSearchResultsRenderer?.tabs;
      const sections: Json[] = Array.isArray(tabs)
        ? (tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents ?? [])
        : [];
      if (!Array.isArray(sections) || sections.length === 0) return empty;

      const songs: Track[] = [];
      const seenVidIds = new Set<string>();
      const artists: Array<{
        name: string;
        browseId?: string;
        thumbnailUrl: string;
        subscribersText?: string;
        audienceCount: number;
      }> = [];
      const seenArtistNorms = new Set<string>();
      let topCardTrackKey: string | undefined;
      let topCardArtistNorm: string | undefined;

      const extractArtistRefsFromRuns = (runs: unknown, fallbackText: string): Array<{ id?: string; name: string }> => {
        const out: Array<{ id?: string; name: string }> = [];
        const seen = new Set<string>();
        if (Array.isArray(runs)) {
          for (const run of runs) {
            const pageType =
              run?.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs
                ?.browseEndpointContextMusicConfig?.pageType;
            if (pageType === 'MUSIC_PAGE_TYPE_ARTIST') {
              const rawName = String(run?.text ?? '').trim();
              if (!rawName) continue;
              const canon = canonicalizeArtistIdentity(undefined, rawName);
              const k = normalizeSearchStr(canon.name);
              if (k && !seen.has(k)) {
                seen.add(k);
                out.push(canon.id ? { id: canon.id, name: canon.name } : { name: canon.name });
              }
            }
          }
        }
        if (out.length > 0) return out;
        // Fallback: parse middle segment between "Canción • <artist> • 3:24"
        const segments = fallbackText
          .split(/\s*[•·]\s*/)
          .map((s) => s.trim())
          .filter(Boolean);
        for (const seg of segments) {
          if (/^(?:canci[oó]n|song|v[ií]deo|video|artista|artist|[aá]lbum|album|single|ep|playlist)$/i.test(seg)) {
            continue;
          }
          if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(seg) || /^\d{4}$/.test(seg)) continue;
          if (/(?:reproducciones|visualizaciones|plays|views|usuarios mensuales|oyentes|suscriptores)/i.test(seg)) {
            continue;
          }
          const canon = canonicalizeArtistIdentity(undefined, seg);
          const k = normalizeSearchStr(canon.name);
          if (k && !seen.has(k)) {
            seen.add(k);
            out.push(canon.id ? { id: canon.id, name: canon.name } : { name: canon.name });
          }
          break;
        }
        return out;
      };

      const pushYtmArtist = (
        rawName: string,
        subText: string,
        thumbUrl: string,
        browseId?: string,
        isTopCard = false
      ) => {
        const cleanName = rawName.trim();
        if (!cleanName || /-\s*tema$/i.test(cleanName)) return;
        const canon = canonicalizeArtistIdentity(undefined, cleanName);
        const norm = normalizeSearchStr(canon.name);
        if (!norm || seenArtistNorms.has(norm)) return;
        seenArtistNorms.add(norm);
        const audienceCount = parseYtmAudienceCount(subText);
        const listenersMatch = subText.match(
          /([\d.,]+\s*[kmb]?\s*(?:usuarios mensuales|oyentes mensuales|monthly listeners|suscriptor(?:es)?|subscriber(?:s)?))/i
        );
        const subscribersText = listenersMatch?.[1]?.trim();
        const upscaledThumb = thumbUrl ? upscaleYtmImageUrl(thumbUrl, 544, 544) : '';
        artists.push({
          name: canon.name,
          ...(browseId ? { browseId } : {}),
          thumbnailUrl: upscaledThumb,
          ...(subscribersText ? { subscribersText } : {}),
          audienceCount,
        });
        if (isTopCard) {
          topCardArtistNorm = norm;
        }
        // Populate in-memory YTM visuals cache for free so subsequent lookups are 0ms
        if (subscribersText || upscaledThumb) {
          const existingVis = this.ytmVisualsCache.get(norm)?.data;
          if (!existingVis || (!existingVis.listenersText && subscribersText)) {
            this.ytmVisualsCache.set(norm, {
              at: Date.now(),
              data: {
                ...existingVis,
                ...(upscaledThumb && !existingVis?.avatarUrl ? { avatarUrl: upscaledThumb } : {}),
                ...(subscribersText ? { listenersText: subscribersText } : {}),
              },
            });
          }
        }
      };

      const pushYtmTrack = (opts: {
        videoId: string;
        rawTitle: string;
        artistRefs: Array<{ id?: string; name: string }>;
        subText: string;
        playsText: string;
        thumbUrl: string;
        isOfficialSong: boolean;
        isTopCard?: boolean;
      }) => {
        const vid = opts.videoId.trim();
        if (!/^[a-zA-Z0-9_-]{11}$/.test(vid) || seenVidIds.has(vid)) return;
        let title = opts.rawTitle.trim();
        if (!title) return;
        if (!opts.isOfficialSong && !allowNoiseInQuery && YTM_NOISE_VIDEO_RE.test(`${title} ${opts.subText}`)) {
          return;
        }
        if (!opts.isOfficialSong) {
          const stripped = title.replace(YTM_VIDEO_NOISE_SUFFIX_RE, '').trim();
          if (stripped.length >= 2) title = stripped;
        }
        const extraFeat = parseFeaturedArtistsFromTitle(title);
        const mergedArtists = [...opts.artistRefs];
        const haveAr = new Set(mergedArtists.map((a) => normalizeSearchStr(a.name)));
        for (const fn of extraFeat) {
          const c = canonicalizeArtistIdentity(undefined, fn);
          const k = normalizeSearchStr(c.name);
          if (k && !haveAr.has(k)) {
            haveAr.add(k);
            mergedArtists.push(c.id ? { id: c.id, name: c.name } : { name: c.name });
          }
        }
        if (mergedArtists.length === 0) return;

        const plays = parseYtmPlayCount(opts.playsText) || parseYtmPlayCount(opts.subText);
        const popularity =
          plays > 0
            ? ytPlaysToPopularity(plays, opts.isOfficialSong)
            : opts.isTopCard && opts.isOfficialSong
              ? 680_000
              : opts.isOfficialSong
                ? 220_000
                : 120_000;
        const durationSec = parseYtmDurationText(opts.subText) || 195;
        const thumbHigh = opts.thumbUrl ? upscaleYtmImageUrl(opts.thumbUrl, 544, 544) : '';
        const thumbMed = opts.thumbUrl ? upscaleYtmImageUrl(opts.thumbUrl, 250, 250) : '';

        seenVidIds.add(vid);
        const track: Track = {
          id: vid,
          title,
          artists: mergedArtists,
          durationSec,
          thumbnailUrl: thumbMed || opts.thumbUrl,
          ...(thumbHigh ? { thumbnailHighUrl: thumbHigh } : {}),
          source: 'ytmusic',
          popularity,
        };
        songs.push(track);
        if (opts.isTopCard && !topCardTrackKey) {
          topCardTrackKey = `${stripLeadingArticle(foldStylizedSearchStr(stripFeaturedFromTitle(title)))}::${normalizeSearchStr(mergedArtists[0]?.name ?? '')}`;
        }
      };

      for (const sec of sections) {
        const card = sec?.musicCardShelfRenderer;
        if (card) {
          const cardTitle = readRunsText(card.title);
          const cardSubRuns = card.subtitle?.runs;
          const cardSub = readRunsText(card.subtitle);
          const cardThumb =
            pickPreferredThumb(card.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails, 400)?.url ?? '';
          const cardVid = String(
            card.onTap?.watchEndpoint?.videoId ??
              card.title?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId ??
              ''
          ).trim();
          const cardBrowseId = String(
            card.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ?? ''
          ).trim();
          const cardPageType = String(
            card.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint
              ?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType ?? ''
          );

          if (cardPageType === 'MUSIC_PAGE_TYPE_ARTIST' || /^artista\b|^artist\b/i.test(cardSub)) {
            pushYtmArtist(cardTitle, cardSub, cardThumb, cardBrowseId || undefined, true);
          } else if (cardVid) {
            const isSong = /^(?:canci[oó]n|song)\b/i.test(cardSub);
            const artistRefs = extractArtistRefsFromRuns(cardSubRuns, cardSub);
            pushYtmTrack({
              videoId: cardVid,
              rawTitle: cardTitle,
              artistRefs,
              subText: cardSub,
              playsText: cardSub,
              thumbUrl: cardThumb,
              isOfficialSong: isSong,
              isTopCard: true,
            });
          }
        }

        const list = sec?.musicShelfRenderer?.contents ?? sec?.itemSectionRenderer?.contents ?? [];
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          if (songs.length >= 16 && artists.length >= 4) break;
          const r = item?.musicResponsiveListItemRenderer;
          if (!r) continue;
          const f0Node = r.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text;
          const f1Node = r.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text;
          const f2Node = r.flexColumns?.[2]?.musicResponsiveListItemFlexColumnRenderer?.text;
          const f0 = readRunsText(f0Node);
          const f1 = readRunsText(f1Node);
          const f2 = readRunsText(f2Node);
          const thumbUrl =
            pickPreferredThumb(r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails, 400)?.url ?? '';
          const vid = String(
            r.playlistItemData?.videoId ??
              r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
                ?.playNavigationEndpoint?.watchEndpoint?.videoId ??
              f0Node?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId ??
              ''
          ).trim();
          const browseId = String(r.navigationEndpoint?.browseEndpoint?.browseId ?? '').trim();

          if (!vid && browseId && /^(?:artista|artist)\b/i.test(f1)) {
            pushYtmArtist(f0, f1, thumbUrl, browseId, false);
            continue;
          }
          if (vid) {
            const isVideo = /^(?:v[ií]deo|video)\b/i.test(f1);
            const isSong = /^(?:canci[oó]n|song)\b/i.test(f1) || (!isVideo && filter === 'song');
            // Prefer official songs; only keep videos if we need recall or filter is video
            if (!isSong && filter !== 'video' && songs.length >= 8) continue;
            const artistRefs = extractArtistRefsFromRuns(f1Node?.runs, f1);
            pushYtmTrack({
              videoId: vid,
              rawTitle: f0,
              artistRefs,
              subText: f1,
              playsText: f2 || f1,
              thumbUrl,
              isOfficialSong: isSong,
            });
          }
        }
      }

      return { songs, artists, topCardTrackKey, topCardArtistNorm };
    } catch {
      return empty;
    } finally {
      linked.cleanup();
    }
  }

  public async search(query: string, filter: SearchFilter = 'all', signal?: AbortSignal): Promise<SearchResultBundle> {
    if (!query.trim()) {
      const emptyKey = `__empty__::${filter}`;
      return this.searchCache.getOrLoad(
        emptyKey,
        async (isBg) => {
          const reqSig = isBg ? undefined : signal;
          const [tracks, latinoTracks, artists, albums, playlists] = await Promise.all([
            this.runTimedGet('/chart/0/tracks?limit=25', 1200, reqSig),
            this.runTimedGet('/chart/197/tracks?limit=15', 1000, reqSig),
            this.runTimedGet('/chart/0/artists?limit=12', 1100, reqSig),
            this.runTimedGet('/chart/0/albums?limit=12', 1100, reqSig),
            this.runTimedGet('/chart/0/playlists?limit=10', 1000, reqSig),
          ]);
          const rawTracks = [...(latinoTracks?.data ?? []), ...(tracks?.data ?? [])];
          const seenTrackIds = new Set<string>();
          const rawUnique: Json[] = [];
          const songs: Track[] = [];
          for (const t of rawTracks) {
            const mapped = this.mapTrack(t);
            if (!seenTrackIds.has(mapped.id)) {
              seenTrackIds.add(mapped.id);
              rawUnique.push(t);
              songs.push(mapped);
            }
          }
          const bundle: SearchResultBundle = {
            query,
            topResult: songs[0] ? { kind: 'song', item: songs[0] } : undefined,
            songs,
            videos: songs.slice(0, 4),
            artists: (artists?.data ?? []).map((a: Json) => this.mapArtist(a)),
            albums: (albums?.data ?? []).map((a: Json) => this.mapAlbum(a)),
            playlists: (playlists?.data ?? []).map((p: Json) => this.mapPlaylist(p)),
          };
          // Off-critical-path lazy contributor enrichment updates cache in background
          if (rawUnique.length > 0 && !reqSig?.aborted) {
            void this.enrichTracks(rawUnique, songs, 6, undefined, 450, 6, 600)
              .then((enriched) => {
                this.searchCache.set(emptyKey, {
                  ...bundle,
                  topResult: enriched[0] ? { kind: 'song', item: enriched[0] } : bundle.topResult,
                  songs: enriched,
                  videos: enriched.slice(0, 4),
                });
              })
              .catch(() => {});
          }
          return bundle;
        },
        { bypassInFlight: Boolean(signal) }
      );
    }

    const genreId = GENRE_CHART_MAP[query.trim().toLowerCase()];
    if (genreId) {
      const genreKey = `__genre__::${filter}::${genreId}`;
      return this.searchCache.getOrLoad(
        genreKey,
        async (isBg) => {
          const reqSig = isBg ? undefined : signal;
          const [tracks, artists, albums, playlists] = await Promise.all([
            this.runTimedGet(`/chart/${genreId}/tracks?limit=30`, 1200, reqSig),
            this.runTimedGet(`/chart/${genreId}/artists?limit=8`, 1000, reqSig),
            this.runTimedGet(`/chart/${genreId}/albums?limit=10`, 1000, reqSig),
            this.runTimedGet(`/chart/${genreId}/playlists?limit=8`, 1000, reqSig),
          ]);
          const rawGenreTracks = tracks?.data ?? [];
          const songs: Track[] = rawGenreTracks.map((t: Json) => this.mapTrack(t));
          const artistList = (artists?.data ?? []).map((a: Json) => this.mapArtist(a));
          const bundle: SearchResultBundle = {
            query,
            topResult: songs[0]
              ? { kind: 'song', item: songs[0] }
              : artistList[0]
                ? { kind: 'artist', item: artistList[0] }
                : undefined,
            songs,
            videos: songs.slice(0, 4),
            artists: artistList,
            albums: (albums?.data ?? []).map((a: Json) => this.mapAlbum(a)),
            playlists: (playlists?.data ?? []).map((p: Json) => this.mapPlaylist(p)),
          };
          if (rawGenreTracks.length > 0 && !reqSig?.aborted) {
            void this.enrichTracks(rawGenreTracks, songs, 6, undefined, 450, 6, 600)
              .then((enriched) => {
                this.searchCache.set(genreKey, {
                  ...bundle,
                  topResult: enriched[0]
                    ? { kind: 'song', item: enriched[0] }
                    : artistList[0]
                      ? { kind: 'artist', item: artistList[0] }
                      : undefined,
                  songs: enriched,
                  videos: enriched.slice(0, 4),
                });
              })
              .catch(() => {});
          }
          return bundle;
        },
        { bypassInFlight: Boolean(signal) }
      );
    }

    const rawQ = query.trim();
    const searchCacheKey = `${filter}::${normalizeSearchStr(rawQ)}`;
    const q = encodeURIComponent(rawQ);
    const tokens = tokenizeSearchStr(rawQ);
    const want = (f: SearchFilter) => filter === 'all' || filter === f;

    return this.searchCache.getOrLoad(
      searchCacheKey,
      async (isBg) => {
        const reqSig = isBg ? undefined : signal;
        const isFastSongQuery = filter === 'song' && tokens.length >= 2;
        const wantSongsOrVideos = want('song') || want('video');

        // Compute alias, punctuated artist variants & structured multi-token queries BEFORE Wave 1
        // so every independent upstream call fires in one parallel wave with tight timeouts.
        const normQueryLower = normalizeSearchStr(rawQ);
        let aliasQuery: string | null = null;
        if (normQueryLower.includes('cruzzi')) {
          aliasQuery = rawQ.replace(/cruzzi/gi, 'Cruz Cafuné');
        } else if (normQueryLower.includes('cruz cafune')) {
          aliasQuery = rawQ.replace(/cruz\s*cafun[eé]/gi, 'Cruzzi');
        }
        const hasAlias = Boolean(aliasQuery && aliasQuery.trim().toLowerCase() !== rawQ.toLowerCase());
        const aq = hasAlias ? encodeURIComponent(aliasQuery!.trim()) : '';

        const dotVariants: string[] = [];
        if (tokens.length === 1 && tokens[0] && tokens[0].length >= 4 && (want('artist') || want('song'))) {
          const tok = tokens[0];
          if (!tok.startsWith('d')) {
            dotVariants.push(`D.${rawQ}`);
          } else if (tok.length >= 5) {
            dotVariants.push(`d.${rawQ.slice(1)}`);
          }
        }

        const rawArtistRows: Json[] = [];
        const extraDotArtists: Json[] = [];
        const extraArtistTracks: Json[] = [];
        const aliasAlbums: Json[] = [];
        const structuredTracks: Array<Json | null> = [];
        const parsedNat = parseNaturalMusicQuery(rawQ);
        const hasStrippedVariant =
          parsedNat.strippedQuery.trim().toLowerCase() !== rawQ.toLowerCase() &&
          parsedNat.strippedQuery.trim().length >= 2;
        const shouldFireStructuredWave1 = wantSongsOrVideos && parsedNat.structuredPairs.length > 0;
        const wave1Pairs = shouldFireStructuredWave1 ? parsedNat.structuredPairs.slice(0, 2) : [];
        const shouldFireItunesWave1 =
          wantSongsOrVideos && (tokens.length >= 2 || rawQ.length >= 4);
        const shouldFireYtmWave1 =
          (wantSongsOrVideos || want('artist')) && rawQ.length >= 2 && !isFastSongQuery;
        let wave1ItunesTracks: Track[] = [];
        let wave1ItunesAttempted = false;
        let wave1Ytm: {
          songs: Track[];
          artists: Array<{
            name: string;
            browseId?: string;
            thumbnailUrl: string;
            subscribersText?: string;
            audienceCount: number;
          }>;
          topCardTrackKey?: string;
          topCardArtistNorm?: string;
        } = { songs: [], artists: [] };

        const [songs, artists, albums, playlists] = await Promise.all([
          wantSongsOrVideos
            ? this.runTimedGet(`/search?q=${q}&limit=${isFastSongQuery ? 12 : 25}`, isFastSongQuery ? 1050 : 1150, reqSig)
            : Promise.resolve(null),
          want('artist')
            ? this.runTimedGet(`/search/artist?q=${q}&limit=25`, 1150, reqSig)
            : Promise.resolve(null),
          want('album') || (!isFastSongQuery && wantSongsOrVideos && tokens.length >= 2)
            ? this.runTimedGet(`/search/album?q=${q}&limit=10`, 900, reqSig)
            : Promise.resolve(null),
          want('playlist')
            ? this.runTimedGet(`/search/playlist?q=${q}&limit=8`, 850, reqSig)
            : Promise.resolve(null),
          // Natural Spanish/English stripped query (e.g. "zapatillas el canto del loco") in Wave 1
          ...(hasStrippedVariant && wantSongsOrVideos
            ? [
                this.runTimedGet(
                  `/search?q=${encodeURIComponent(parsedNat.strippedQuery)}&limit=15`,
                  850,
                  reqSig
                ).then((res) => {
                  if (res) structuredTracks.push(res);
                  return null;
                }),
              ]
            : []),
          // Structured artist+track queries fired in parallel inside Wave 1 (eliminates Wave 2 waterfall)
          ...wave1Pairs.map((pair) =>
            this.runTimedGet(
              `/search/track?q=${encodeURIComponent(`artist:"${pair.artist}" track:"${pair.track}"`)}&limit=8`,
              800,
              reqSig
            ).then((res) => {
              if (res) structuredTracks.push(res);
              return null;
            })
          ),
          // Parallel iTunes Spain catalog lookup in Wave 1 so Spanish classics always appear instantly
          ...(shouldFireItunesWave1
            ? [
                (() => {
                  wave1ItunesAttempted = true;
                  const linkedIt = linkTimeoutSignal(reqSig, 850);
                  const itQuery = hasStrippedVariant ? parsedNat.strippedQuery : rawQ;
                  return this.searchItunesCatalogFallback(itQuery, linkedIt.signal)
                    .then((res) => {
                      wave1ItunesTracks = res;
                      return null;
                    })
                    .catch(() => null)
                    .finally(() => linkedIt.cleanup());
                })(),
              ]
            : []),
          // Parallel YTMusic WEB_REMIX search in Wave 1 (Google spell-correction, official Art Tracks, monthly listeners & YT-only hits!)
          ...(shouldFireYtmWave1
            ? [
                this.searchYtMusicCatalog(rawQ, filter, reqSig, 750)
                  .then((res) => {
                    wave1Ytm = res;
                    return null;
                  })
                  .catch(() => null),
              ]
            : []),
          // Companion alias queries in parallel inside Wave 1
          ...(hasAlias
            ? [
                wantSongsOrVideos
                  ? this.runTimedGet(`/search?q=${aq}&limit=12`, 650, reqSig).then((res) => {
                      for (const t of res?.data ?? []) extraArtistTracks.push(t);
                      return null;
                    })
                  : Promise.resolve(null),
                want('artist')
                  ? this.runTimedGet(`/search/artist?q=${aq}&limit=8`, 650, reqSig).then((res) => {
                      for (const row of res?.data ?? []) extraDotArtists.push(row);
                      return null;
                    })
                  : Promise.resolve(null),
                want('album')
                  ? this.runTimedGet(`/search/album?q=${aq}&limit=8`, 650, reqSig).then((res) => {
                      for (const al of res?.data ?? []) aliasAlbums.push(al);
                      return null;
                    })
                  : Promise.resolve(null),
              ]
            : []),
          // Punctuated artist variants in parallel inside Wave 1
          ...dotVariants.map((variant) =>
            this.runTimedGet(`/search/artist?q=${encodeURIComponent(variant)}&limit=6`, 550, reqSig).then((res) => {
              for (const row of res?.data ?? []) extraDotArtists.push(row);
              return null;
            })
          ),
        ]);

        for (const row of artists?.data ?? []) rawArtistRows.push(row);

        // Deduplicate artists by BOTH canonical ID AND normalized canonical name
        // (prevents duplicate Cruzzi/Quevedo/Cruz homonym rows from crowding out real artists)
        const artistByCanonicalId = new Map<string, Json>();
        const artistByNormName = new Map<string, Json>();
        const combinedRawArtists: Json[] = [];
        for (const row of [...rawArtistRows, ...extraDotArtists]) {
          const rawIdStr = row?.id ? String(row.id) : '';
          if (!rawIdStr) continue;
          const canon = canonicalizeArtistIdentity(rawIdStr, String(row?.name ?? ''));
          const canonIdStr = canon.id ?? CANONICAL_ARTIST_ID_REDIRECTS[rawIdStr] ?? rawIdStr;
          const normCanonName = normalizeSearchStr(canon.name);
          const existing =
            artistByCanonicalId.get(canonIdStr) ??
            (normCanonName ? artistByNormName.get(normCanonName) : undefined);
          if (!existing) {
            const clone: Json = { ...row, id: canonIdStr, name: canon.name || row.name };
            artistByCanonicalId.set(canonIdStr, clone);
            if (normCanonName) artistByNormName.set(normCanonName, clone);
            combinedRawArtists.push(clone);
          } else {
            const incomingFans = Number(row.nb_fan) || 0;
            const prevFans = Number(existing.nb_fan) || 0;
            if (String(row.id) === canonIdStr || incomingFans > prevFans) {
              existing.id = canonIdStr;
              existing.name = canon.name || row.name;
              if (row.picture_xl) existing.picture_xl = row.picture_xl;
              if (row.picture_big) existing.picture_big = row.picture_big;
              if (row.picture_medium) existing.picture_medium = row.picture_medium;
            }
            existing.nb_fan = Math.max(prevFans, incomingFans) + (CANONICAL_ARTIST_ID_REDIRECTS[rawIdStr] ? Math.min(prevFans, incomingFans) : 0);
          }
        }

        // Attach Wave 1 YTMusic artist metadata (monthly listeners & avatar) or add YTMusic-only artists (e.g. typos)
        const ytmArtistMetaByNorm = new Map<
          string,
          { subscribersText?: string; thumbnailUrl: string; audienceCount: number }
        >();
        for (const yAr of wave1Ytm.artists) {
          const normY = normalizeSearchStr(yAr.name);
          if (!normY) continue;
          ytmArtistMetaByNorm.set(normY, {
            subscribersText: yAr.subscribersText,
            thumbnailUrl: yAr.thumbnailUrl,
            audienceCount: yAr.audienceCount,
          });
          if (!artistByNormName.has(normY) && want('artist')) {
            const synth: Json = {
              id: yAr.browseId ?? `ytm_ar_${normY.replace(/\s+/g, '_')}`,
              name: yAr.name,
              nb_fan: Math.round(yAr.audienceCount * 0.15),
              picture_big: yAr.thumbnailUrl,
              _ytmSubscribersText: yAr.subscribersText,
            };
            artistByNormName.set(normY, synth);
            combinedRawArtists.push(synth);
          }
        }

        const albumListRaw: Json[] = [...(albums?.data ?? []), ...aliasAlbums];
        const primaryRawSongs: Json[] = songs?.data ?? [];
        const structuredRawSongs: Json[] = structuredTracks.flatMap((sRes) => sRes?.data ?? []);
        const bestPrimaryScore = [...primaryRawSongs, ...structuredRawSongs].reduce((best, raw) => {
          const s = scoreTrackForQuery(this.mapTrack(raw), rawQ);
          return s > best ? s : best;
        }, 0);

        const dotMatchedArtists =
          wantSongsOrVideos
            ? extraDotArtists
                .filter((raw) => scoreArtistForQuery(this.mapArtist(raw), rawQ) >= 120)
                .slice(0, 2)
            : [];

        // On short single-token prefix queries (e.g. "quev" -> Quevedo, "biz" -> Bizarrap),
        // fetch the superstar prefix artist's top tracks when Wave 1 returned few songs by them.
        const normQWave2 = normalizeSearchStr(rawQ);
        const topPrefixSuperstar =
          wantSongsOrVideos && tokens.length === 1 && normQWave2.length >= 3
            ? combinedRawArtists
                .filter((raw) => {
                  const n = normalizeSearchStr(String(raw?.name ?? ''));
                  const fans = Number(raw?.nb_fan) || 0;
                  return (
                    /^\d+$/.test(String(raw?.id ?? '')) &&
                    fans >= 40_000 &&
                    n.startsWith(normQWave2) &&
                    n !== normQWave2
                  );
                })
                .sort((a, b) => (Number(b.nb_fan) || 0) - (Number(a.nb_fan) || 0))[0]
            : undefined;
        const needPrefixArtistTopTracks = Boolean(
          topPrefixSuperstar &&
            primaryRawSongs.filter((t) => {
              const arNorm = normalizeSearchStr(String(t?.artist?.name ?? ''));
              return arNorm === normalizeSearchStr(String(topPrefixSuperstar.name ?? '')) && (Number(t?.rank) || 0) >= 100_000;
            }).length < 2
        );

        const candidateAlbumTracks: Json[] = [];
        const hasStrongExactAlbumMatch =
          albumListRaw.length > 0 &&
          bestPrimaryScore < 270 &&
          albumListRaw.some((al) => scoreAlbumForQuery(this.mapAlbum(al), rawQ) >= 160);
        const needAlbumExpansion =
          wantSongsOrVideos &&
          tokens.length >= 2 &&
          albumListRaw.length > 0 &&
          (bestPrimaryScore < 165 || hasStrongExactAlbumMatch);

        // Dependent Wave 2 (only ID-dependent lookups when Wave 1 didn't already yield a strong track match)
        if (dotMatchedArtists.length > 0 || needAlbumExpansion || needPrefixArtistTopTracks) {
          const wave2Calls: Array<Promise<void>> = dotMatchedArtists.map((ar) =>
            this.runTimedGet(`/artist/${encodeURIComponent(String(ar.id))}/top?limit=5`, 450, reqSig).then((res) => {
              for (const t of res?.data ?? []) extraArtistTracks.push(t);
            })
          );

          if (needPrefixArtistTopTracks && topPrefixSuperstar?.id) {
            wave2Calls.push(
              this.runTimedGet(
                `/artist/${encodeURIComponent(String(topPrefixSuperstar.id))}/top?limit=8`,
                400,
                reqSig
              ).then((res) => {
                for (const t of res?.data ?? []) extraArtistTracks.push(t);
              })
            );
          }

          if (needAlbumExpansion) {
            const matchingAlbums = albumListRaw
              .map((al) => ({
                al,
                score: scoreAlbumForQuery(this.mapAlbum(al), rawQ),
              }))
              .filter((entry) => entry.score >= 60)
              .sort((a, b) => b.score - a.score)
              .slice(0, 2);

            for (const { al } of matchingAlbums) {
              wave2Calls.push(
                this.runTimedGet(`/album/${encodeURIComponent(String(al.id))}/tracks?limit=20`, 550, reqSig).then(
                  (res) => {
                    const list = (res?.data ?? []).map((t: Json) => ({
                      ...t,
                      artist: t.artist ?? al.artist,
                      album: t.album ?? al,
                    }));
                    candidateAlbumTracks.push(...list);
                  }
                )
              );
            }
          }

          if (wave2Calls.length > 0) {
            await Promise.all(wave2Calls);
          }
        }

        const mergedRaw: Json[] = [];
        const seenRawIds = new Set<string>();
        const pushRawUnique = (list: Json[]) => {
          for (const item of list) {
            if (!item || !item.id) continue;
            const idStr = String(item.id);
            if (seenRawIds.has(idStr)) continue;
            seenRawIds.add(idStr);
            mergedRaw.push(item);
          }
        };

        pushRawUnique(structuredRawSongs);
        pushRawUnique(candidateAlbumTracks);
        pushRawUnique(extraArtistTracks);
        pushRawUnique(primaryRawSongs);

        // Normalize a track signature for cross-source deduplication (Deezer + YTMusic + iTunes).
        // Normalizes "Vol. 52/66" -> "vol 52", strips "(feat. ...)", folds stylized punctuation ("FE!N" -> "fein").
        const normalizeDedupeTitle = (title: string): string =>
          stripLeadingArticle(
            foldStylizedSearchStr(
              stripFeaturedFromTitle(title)
                .replace(/\bvol\.?\s*(\d+)\s*\/\s*\d+\b/gi, 'vol $1')
                .replace(YTM_VIDEO_NOISE_SUFFIX_RE, '')
            )
          );

        const canonicalArtistNormSet = (track: Track): Set<string> => {
          const out = new Set<string>();
          for (const a of track.artists) {
            const c = canonicalizeArtistIdentity(a.id, a.name);
            const n = normalizeSearchStr(c.name);
            if (n) out.add(n);
          }
          return out;
        };

        const VERSION_VARIANT_RE = /\b(remix|live|en\s+vivo|en\s+directo|directo|ac[uú]stic[oa]|acoustic|unplugged|cumbia|salsa|sped\s+up|slowed|instrumental|karaoke)\b/i;
        const tracksRepresentSameSong = (a: Track, b: Track): boolean => {
          // Never collapse a Remix/Live/Acoustic edition into the original version (prevents artist leakage like ROSALÍA onto original Blinding Lights)
          if (VERSION_VARIANT_RE.test(a.title) !== VERSION_VARIANT_RE.test(b.title)) return false;
          const ta = normalizeDedupeTitle(a.title);
          const tb = normalizeDedupeTitle(b.title);
          if (!ta || !tb) return false;
          if (ta !== tb) {
            // Only allow prefix match for session numbering variants (e.g. "vol 52" vs "vol 52 66")
            const shortT = ta.length <= tb.length ? ta : tb;
            const longT = ta.length <= tb.length ? tb : ta;
            const tail = longT.startsWith(`${shortT} `) ? longT.slice(shortT.length + 1).trim() : '';
            if (!(/^\d{1,3}$/.test(tail) && /\bvol\s+\d+$/.test(shortT))) return false;
          }
          const arA = canonicalArtistNormSet(a);
          const arB = canonicalArtistNormSet(b);
          for (const k of arA) {
            if (arB.has(k)) return true;
          }
          return false;
        };

        const mergeArtistListsSafe = (existingTrack: Track, extra: Track['artists']): Track['artists'] => {
          const out = [...existingTrack.artists];
          const seen = new Set(
            existingTrack.artists.map((a) => normalizeSearchStr(canonicalizeArtistIdentity(a.id, a.name).name))
          );
          const existingTitleNorm = normalizeSearchStr(existingTrack.title);
          for (const a of extra) {
            const canon = canonicalizeArtistIdentity(a.id, a.name);
            const k = normalizeSearchStr(canon.name);
            if (!k || seen.has(k)) continue;
            // Only enrich missing artist credits when the artist is explicitly named in the track's own title
            // (e.g. "Quevedo: Bzrp Music Sessions, Vol. 52/66" -> adds Quevedo; never leaks duet/live guest onto solo original)
            const aliasNorms = expandArtistNamesWithAliases([canon.name]).map((n) => normalizeSearchStr(n));
            const mentionedInTitle = aliasNorms.some((an) => an.length >= 3 && existingTitleNorm.includes(an));
            if (!mentionedInTitle) continue;
            seen.add(k);
            out.push(canon.id ? { id: canon.id, name: canon.name } : { name: canon.name });
          }
          return out;
        };

        interface RankedTrackCandidate {
          track: Track;
          idx: number;
          baseScore: number;
          consensusBoost: number;
          sourceKind: 'deezer' | 'ytmusic' | 'itunes';
        }

        const candidates: RankedTrackCandidate[] = [];
        const addOrMergeCandidate = (
          incoming: Track,
          sourceKind: 'deezer' | 'ytmusic' | 'itunes',
          extraBoost = 0
        ) => {
          const matchIdx = candidates.findIndex((c) => tracksRepresentSameSong(c.track, incoming));
          if (matchIdx !== -1) {
            const existing = candidates[matchIdx]!;
            // Prefer Deezer as canonical track (rich album/artist IDs & crisp artwork),
            // safely enriching only title-mentioned featured/session artists (e.g. Quevedo on Bizarrap Vol. 52)
            const mergedArtists = mergeArtistListsSafe(existing.track, incoming.artists);
            const bestPop = Math.max(existing.track.popularity ?? 0, incoming.popularity ?? 0) || undefined;
            const upgradedTrack: Track = {
              ...existing.track,
              artists: mergedArtists,
              ...(bestPop !== undefined ? { popularity: bestPop } : {}),
              thumbnailUrl: existing.track.thumbnailUrl || incoming.thumbnailUrl,
              thumbnailHighUrl:
                existing.track.thumbnailHighUrl ||
                incoming.thumbnailHighUrl ||
                existing.track.thumbnailUrl ||
                incoming.thumbnailUrl,
            };
            existing.track = upgradedTrack;
            existing.baseScore =
              scoreTrackForQuery(upgradedTrack, rawQ) + computeTrackPopularityBoost(upgradedTrack.popularity);
            existing.consensusBoost = Math.min(130, existing.consensusBoost + extraBoost);
            return;
          }
          const score =
            scoreTrackForQuery(incoming, rawQ) + computeTrackPopularityBoost(incoming.popularity);
          candidates.push({
            track: incoming,
            idx: candidates.length,
            baseScore: score,
            consensusBoost: extraBoost,
            sourceKind,
          });
        };

        // 1. Deezer tracks first (canonical metadata + real Deezer popularity rank)
        for (const raw of mergedRaw) {
          addOrMergeCandidate(this.mapTrack(raw), 'deezer', 0);
        }

        // 2. YTMusic tracks from Wave 1 (Google spell-correction, official Art Tracks, YT-only tracks)
        if (wantSongsOrVideos && wave1Ytm.songs.length > 0) {
          wave1Ytm.songs.forEach((ytTrack, ytIdx) => {
            const ytSig = `${stripLeadingArticle(foldStylizedSearchStr(stripFeaturedFromTitle(ytTrack.title)))}::${normalizeSearchStr(ytTrack.artists[0]?.name ?? '')}`;
            const isTopCard = Boolean(wave1Ytm.topCardTrackKey && ytSig === wave1Ytm.topCardTrackKey);
            const boost = isTopCard ? 95 : Math.max(15, 55 - ytIdx * 6);
            addOrMergeCandidate(ytTrack, 'ytmusic', boost);
          });
        }

        // 3. iTunes ES/US tracks (Wave 1 or fallback if Deezer + YTMusic returned few results)
        const bestPreItunesScore = candidates.reduce((m, c) => Math.max(m, c.baseScore), 0);
        const topPreIsLowQualityCover = Boolean(
          candidates[0] &&
            LOW_QUALITY_COVER_RE.test(
              `${candidates[0].track.title} ${candidates[0].track.artists.map((a) => a.name).join(' ')} ${candidates[0].track.album?.name ?? ''}`
            ) &&
            !LOW_QUALITY_COVER_RE.test(rawQ)
        );
        let itunesTracksToMerge = wave1ItunesTracks;
        if (
          wantSongsOrVideos &&
          !reqSig?.aborted &&
          !wave1ItunesAttempted &&
          itunesTracksToMerge.length === 0 &&
          (candidates.length < 5 || bestPreItunesScore < 210 || topPreIsLowQualityCover)
        ) {
          itunesTracksToMerge = await this.searchItunesCatalogFallback(rawQ, reqSig);
        }
        if (wantSongsOrVideos && itunesTracksToMerge.length > 0) {
          itunesTracksToMerge.forEach((itTrack, itIdx) => {
            // Keep iTunes-only unranked boost modest so misspelled/obscure iTunes bootlegs never beat Deezer/YTMusic hits
            const itOrderBoost = Math.max(0, 32 - itIdx * 4);
            addOrMergeCandidate(itTrack, 'itunes', itOrderBoost);
          });
        }

        candidates.sort(
          (a, b) =>
            b.baseScore + b.consensusBoost - (a.baseScore + a.consensusBoost) || a.idx - b.idx
        );
        const songList = candidates.map((c) => c.track);

        // Count ONLY authentic/popular song hits per artist so 0-pop iTunes noise ("Quev") doesn't protect ghost artists
        const songHitsByArtistNorm = new Map<string, number>();
        for (const s of songList) {
          const isSubstantial = (s.popularity ?? 0) >= 40_000 || isDeezerTrackId(s.id);
          if (!isSubstantial) continue;
          for (const ar of s.artists) {
            const norm = normalizeSearchStr(canonicalizeArtistIdentity(ar.id, ar.name).name);
            if (norm) songHitsByArtistNorm.set(norm, (songHitsByArtistNorm.get(norm) ?? 0) + 1);
          }
        }

        const normQForRank = normalizeSearchStr(rawQ);
        const collapsedQForRank = collapseSearchStr(rawQ);
        let maxPrefixFans = 0;
        let hasActiveMajorPrefixArtist = false;
        for (const raw of combinedRawArtists) {
          const arName = String(raw?.name ?? '');
          const normAr = normalizeSearchStr(arName);
          const colAr = collapseSearchStr(arName);
          const fans = Number(raw?.nb_fan) || 0;
          const isStrictPrefix =
            (normQForRank.length >= 3 && normAr.startsWith(normQForRank) && normAr !== normQForRank) ||
            (collapsedQForRank.length >= 3 && colAr.startsWith(collapsedQForRank) && colAr !== collapsedQForRank);
          if (isStrictPrefix) {
            if (fans > maxPrefixFans) maxPrefixFans = fans;
            if (fans >= 1500 || (songHitsByArtistNorm.get(normAr) ?? 0) >= 2) {
              hasActiveMajorPrefixArtist = true;
            }
          }
        }

        const artistRanked = combinedRawArtists
          .map((raw: Json, idx: number) => {
            const artist = this.mapArtist(raw);
            const normName = normalizeSearchStr(artist.name);
            const ytmMeta = ytmArtistMetaByNorm.get(normName);
            const mergedArtist: ArtistSummary = {
              ...artist,
              thumbnailUrl: sanitizeArtistImageUrl(ytmMeta?.thumbnailUrl) || artist.thumbnailUrl,
              subscribersText:
                ytmMeta?.subscribersText ??
                (typeof raw._ytmSubscribersText === 'string' ? raw._ytmSubscribersText : undefined) ??
                artist.subscribersText,
            };
            const fans = Math.max(
              Number(raw.nb_fan) || 0,
              ytmMeta ? Math.round(ytmMeta.audienceCount * 0.15) : 0
            );
            const songHits = songHitsByArtistNorm.get(normName) ?? 0;
            let baseScore = scoreArtistForQuery(mergedArtist, rawQ);
            // Prevent empty/tiny ghost profiles (e.g. "Quev", "Queve", "BIZ") from beating superstars ("Quevedo", "Bizarrap")
            if (
              baseScore >= 600 &&
              songHits === 0 &&
              ((fans < 300 && (maxPrefixFans >= 1500 || hasActiveMajorPrefixArtist)) ||
                (fans < 20_000 && maxPrefixFans >= Math.max(50_000, fans * 25)))
            ) {
              baseScore = 180;
            }
            // Boost when YTMusic explicitly identified this artist as the Top Card (e.g. typos "qeuvedo", "cruz cafne")
            const ytmTopArtistBonus =
              wave1Ytm.topCardArtistNorm && wave1Ytm.topCardArtistNorm === normName ? 140 : 0;
            const fanBoost = Math.log10(Math.max(1, fans) + 1) * 16;
            const hitBoost = Math.min(4, songHits) * 24;
            return {
              artist: mergedArtist,
              fans,
              songHits,
              normName,
              idx,
              score: baseScore + ytmTopArtistBonus + fanBoost + hitBoost,
            };
          })
          .filter(
            (entry) =>
              !(
                entry.fans === 0 &&
                entry.songHits === 0 &&
                entry.normName === normQForRank &&
                maxPrefixFans >= 5000
              )
          )
          .sort(
            (a: { score: number; idx: number }, b: { score: number; idx: number }) =>
              b.score - a.score || a.idx - b.idx
          );
        const artistList = artistRanked.map((x: { artist: ArtistSummary }) => x.artist);

        // Promote shared joint-album collaborators discovered in search tracks onto album summaries
        const albumExtraArtists = new Map<string, Map<string, { ref: { id?: string; name: string }; count: number }>>();
        for (const song of songList) {
          const aid = song.album?.id;
          if (!aid || song.artists.length < 2) continue;
          let arMap = albumExtraArtists.get(aid);
          if (!arMap) {
            arMap = new Map();
            albumExtraArtists.set(aid, arMap);
          }
          for (const a of song.artists) {
            const norm = normalizeSearchStr(a.name);
            if (!norm) continue;
            const prev = arMap.get(norm);
            arMap.set(norm, { ref: prev?.ref ?? a, count: (prev?.count ?? 0) + 1 });
          }
        }

        const albumList = (want('album') ? albumListRaw : [])
          .map((a: Json) => {
            const mapped = this.mapAlbum(a);
            const extras = albumExtraArtists.get(mapped.id);
            if (!extras) return mapped;
            const have = new Set(mapped.artists.map((x) => normalizeSearchStr(x.name)));
            const promoted = [...mapped.artists];
            for (const [norm, entry] of extras.entries()) {
              if (entry.count >= 2 && !have.has(norm)) {
                have.add(norm);
                promoted.push(entry.ref);
              }
            }
            return promoted.length > mapped.artists.length ? { ...mapped, artists: promoted } : mapped;
          })
          .map((album: AlbumSummary, idx: number) => ({
            album,
            idx,
            score: scoreAlbumForQuery(album, rawQ),
          }))
          .sort(
            (a: { score: number; idx: number }, b: { score: number; idx: number }) =>
              b.score - a.score || a.idx - b.idx
          )
          .map((x: { album: AlbumSummary }) => x.album);

        const topSong = songList[0];
        let topArtist = artistList[0];
        if (topArtist) {
          const topNormKey = normalizeSearchStr(topArtist.name);
          const cachedMem = this.ytmVisualsCache.get(topNormKey)?.data;
          const ytmFast =
            cachedMem && (cachedMem.bannerUrl || cachedMem.avatarUrl || cachedMem.listenersText)
              ? cachedMem
              : this.readPersistedYtmVisuals(topNormKey);
          if (ytmFast) {
            const unifiedAvatar =
              sanitizeArtistImageUrl(ytmFast.avatarUrl) ||
              sanitizeArtistImageUrl(ytmFast.bannerUrl) ||
              topArtist.thumbnailUrl;
            const unifiedArtist: ArtistSummary = {
              ...topArtist,
              thumbnailUrl: unifiedAvatar,
              ...(ytmFast.listenersText ? { subscribersText: ytmFast.listenersText } : {}),
            };
            topArtist = unifiedArtist;
            artistList[0] = unifiedArtist;
          } else if (artistRanked[0] && artistRanked[0].score >= 280 && !reqSig?.aborted) {
            // Non-blocking background refresh (never stall search response for 1.2s waiting on banner/browse!)
            const artistNameForBg = topArtist.name;
            void this.fetchYtMusicArtistVisuals(artistNameForBg).catch(() => {});
          }
        }
        const topArtistFans = artistRanked[0]?.fans ?? 0;
        const topArtistSongHits = artistRanked[0]?.songHits ?? 0;
        const topAlbum = albumList[0];

        const normQ = normalizeSearchStr(rawQ);
        const foldedQ = foldStylizedSearchStr(rawQ);
        const qTokens = tokenizeSearchStr(rawQ);
        const topSongCleanTitle = topSong ? normalizeSearchStr(stripFeaturedFromTitle(topSong.title)) : '';
        const topSongFoldedTitle = topSong ? foldStylizedSearchStr(stripFeaturedFromTitle(topSong.title)) : '';
        const topSongTitleWords = new Set(topSong ? expandStylizedTokens(topSong.title) : []);
        const topSongTitleHits = qTokens.filter((t) =>
          expandStylizedTokens(t).some((v) => topSongTitleWords.has(v))
        ).length;
        const topSongIsExactTitle = Boolean(
          topSong &&
            (topSongCleanTitle === normQ ||
              topSongFoldedTitle === foldedQ ||
              (normQ.length >= 4 && stripLeadingArticle(topSongCleanTitle) === stripLeadingArticle(normQ)))
        );
        const topSongIsTitleIntent = Boolean(
          topSong &&
            (topSongIsExactTitle ||
              (normQ.length >= 3 && (topSongCleanTitle.startsWith(normQ) || topSongFoldedTitle.startsWith(foldedQ))) ||
              (qTokens.length >= 2 && topSongTitleHits >= 1) ||
              (qTokens.length === 1 && topSongTitleHits === 1))
        );

        const rawSongScore = topSong
          ? scoreTrackForQuery(topSong, rawQ) + computeTrackPopularityBoost(topSong.popularity)
          : -1;
        const songScore = topSong
          ? topSongIsTitleIntent
            ? rawSongScore
            : Math.min(rawSongScore, 340)
          : -1;
        const rawArtistScore = topArtist ? scoreArtistForQuery(topArtist, rawQ) : -1;
        const isCompoundCollabArtist = Boolean(topArtist && /,|&|\bfeat\.?\b/i.test(topArtist.name));
        const isObscureHomonymEclipsedByHit = Boolean(
          topArtist &&
            topSong &&
            ((isCompoundCollabArtist && topArtistFans < 25_000 && songScore >= 240) ||
              (topSongIsExactTitle &&
                topArtistSongHits === 0 &&
                (topArtistFans < 500 || (topArtistFans < 30_000 && (topSong.popularity ?? 0) >= 50_000))))
        );
        const artistScore = isObscureHomonymEclipsedByHit
          ? Math.min(rawArtistScore, Math.max(0, songScore - 20))
          : rawArtistScore;
        const albumScore = topAlbum ? scoreAlbumForQuery(topAlbum, rawQ) : -1;

        let topResult: SearchResultBundle['topResult'];
        if (artistScore >= songScore && artistScore >= albumScore && topArtist) {
          topResult = { kind: 'artist', item: topArtist };
        } else if (songScore >= albumScore && topSong) {
          topResult = { kind: 'song', item: topSong };
        } else if (topAlbum) {
          topResult = { kind: 'album', item: topAlbum };
        } else if (topSong) {
          topResult = { kind: 'song', item: topSong };
        } else if (topArtist) {
          topResult = { kind: 'artist', item: topArtist };
        }

        return {
          query,
          topResult,
          songs: songList,
          videos: songList.slice(0, 4),
          artists: artistList,
          albums: albumList,
          playlists: (playlists?.data ?? []).map((p: Json) => this.mapPlaylist(p)),
        };
      },
      {
        bypassInFlight: Boolean(signal),
        cacheResult: (b) => b.songs.length > 0 || b.artists.length > 0 || b.albums.length > 0 || b.playlists.length > 0,
      }
    );
  }

  public async suggestions(input: string, signal?: AbortSignal): Promise<string[]> {
    const clean = input.trim();
    if (!clean) return [];
    const key = normalizeSearchStr(clean);
    return this.suggestionsCache.getOrLoad(
      key,
      async (isBg) => {
        const reqSig = isBg ? undefined : signal;
        const linked = linkTimeoutSignal(reqSig, 600);
        try {
          const data = await this.get(
            `/search/autocomplete?q=${encodeURIComponent(clean)}&limit=6`,
            linked.signal,
            600
          );
          const out = new Set<string>();
          for (const a of data.artists?.data ?? []) out.add(a.name);
          for (const t of data.tracks?.data ?? []) {
            out.add(`${t.title_short ?? t.title} - ${t.artist?.name ?? ''}`.trim());
          }
          return [...out].slice(0, 8);
        } catch {
          return [];
        } finally {
          linked.cleanup();
        }
      },
      {
        bypassInFlight: Boolean(signal),
        cacheResult: (list) => list.length > 0,
      }
    );
  }

  public async home(signal?: AbortSignal): Promise<HomeFeedResult> {
    return this.homeCache.getOrLoad(
      'home',
      async (isBg) => {
        const reqSig = isBg ? undefined : signal;
        const [chartTracks, chartArtists, chartAlbums, chartPlaylists] = await Promise.all([
          this.get('/chart/0/tracks?limit=30', reqSig, 1300),
          this.get('/chart/0/artists?limit=12', reqSig, 1300),
          this.get('/chart/0/albums?limit=12', reqSig, 1300),
          this.get('/chart/0/playlists?limit=10', reqSig, 1300),
        ]);
        const rawChartTracks = chartTracks.data ?? [];
        const initialTracks: Track[] = rawChartTracks.map((t: Json) => this.mapTrack(t));
        const feed = {
          moods: ['Para ti', 'Tendencias', 'Reggaeton', 'Pop', 'Hip-Hop', 'Electrónica'],
          shelves: [
            { title: 'Éxitos del momento', items: initialTracks },
            { title: 'Artistas del momento', items: (chartArtists.data ?? []).map((a: Json) => this.mapArtist(a)) },
            { title: 'Álbumes populares', items: (chartAlbums.data ?? []).map((a: Json) => this.mapAlbum(a)) },
            { title: 'Listas para descubrir', items: (chartPlaylists.data ?? []).map((p: Json) => this.mapPlaylist(p)) },
          ],
        } as HomeFeedResult;
        // Move slow per-track enrichment off critical path; refresh SWR cache lazily
        if (rawChartTracks.length > 0 && !reqSig?.aborted) {
          void this.enrichTracks(rawChartTracks, initialTracks, 10, undefined, 500, 6, 700)
            .then((enriched) => {
              this.homeCache.set('home', {
                moods: feed.moods,
                shelves: [
                  { title: 'Éxitos del momento', items: enriched },
                  ...feed.shelves.slice(1),
                ],
              } as HomeFeedResult);
            })
            .catch(() => {});
        }
        return feed;
      },
      { bypassInFlight: Boolean(signal) }
    );
  }

  public async explore(signal?: AbortSignal): Promise<HomeFeedResult> {
    return this.exploreCache.getOrLoad(
      'explore',
      async (isBg) => {
        const reqSig = isBg ? undefined : signal;
        const [latinoTracks, rapTracks, popTracks, chartArtists, chartAlbums, chartPlaylists] =
          await Promise.all([
            this.runTimedGet('/chart/197/tracks?limit=20', 1200, reqSig),
            this.runTimedGet('/chart/116/tracks?limit=16', 1200, reqSig),
            this.runTimedGet('/chart/132/tracks?limit=16', 1200, reqSig),
            this.runTimedGet('/chart/0/artists?limit=16', 1200, reqSig),
            this.runTimedGet('/chart/0/albums?limit=16', 1200, reqSig),
            this.runTimedGet('/chart/0/playlists?limit=12', 1200, reqSig),
          ]);
        const seenIds = new Set<string>();
        const trendingTracks: Track[] = [];
        for (const raw of [
          ...(latinoTracks?.data ?? []),
          ...(rapTracks?.data ?? []),
          ...(popTracks?.data ?? []),
        ]) {
          const mapped = this.mapTrack(raw);
          if (seenIds.has(mapped.id)) continue;
          seenIds.add(mapped.id);
          trendingTracks.push(mapped);
        }
        return {
          moods: ['Para ti', 'Tendencias', 'Latino', 'Hip-Hop', 'Pop', 'Electrónica'],
          shelves: [
            { title: 'Novedades y tendencias', items: trendingTracks.slice(0, 24) },
            {
              title: 'Artistas para descubrir',
              items: (chartArtists?.data ?? []).map((a: Json) => this.mapArtist(a)),
            },
            {
              title: 'Álbumes destacados',
              items: (chartAlbums?.data ?? []).map((a: Json) => this.mapAlbum(a)),
            },
            {
              title: 'Listas editoriales',
              items: (chartPlaylists?.data ?? []).map((p: Json) => this.mapPlaylist(p)),
            },
          ],
        } as HomeFeedResult;
      },
      { bypassInFlight: Boolean(signal) }
    );
  }

  public async fetchSpotifyPortraitById(
    spotifyId: string,
    signal?: AbortSignal
  ): Promise<string | null> {
    const cleanId = spotifyId.trim();
    if (!/^[A-Za-z0-9]{22}$/.test(cleanId)) return null;

    // Primary: lightweight Spotify oEmbed endpoint (returns official ab676161 artist portrait)
    try {
      const oembedRes = await this.fetchFn(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/artist/${cleanId}`)}`,
        { headers: { Accept: 'application/json' }, signal }
      );
      if (oembedRes.ok) {
        const oembed = (await oembedRes.json()) as { thumbnail_url?: string };
        const rawThumb = String(oembed?.thumbnail_url ?? '').trim();
        if (rawThumb.includes('ab676161')) {
          const upgraded = rawThumb
            .replace(
              /^https:\/\/image-cdn-[a-z0-9]+\.spotifycdn\.com\/image\//i,
              'https://i.scdn.co/image/'
            )
            .replace('ab67616100005174', 'ab6761610000e5eb')
            .replace('ab6761610000f178', 'ab6761610000e5eb');
          return upgraded;
        }
      }
    } catch {
      // fall through to open.spotify.com og:image
    }

    // Fallback: OpenGraph metadata on open.spotify.com/artist/<id>
    try {
      const spHtmlRes = await this.fetchFn(`https://open.spotify.com/artist/${cleanId}`, {
        headers: { 'User-Agent': 'facebookexternalhit/1.1' },
        signal,
      });
      if (!spHtmlRes.ok) return null;
      const html = await spHtmlRes.text();
      const ogImg =
        html.match(/property=["']og:image["']\s+content=["'](https:\/\/i\.scdn\.co\/image\/ab676161[^"']+)["']/i)?.[1] ??
        html.match(/content=["'](https:\/\/i\.scdn\.co\/image\/ab676161[^"']+)["']\s+property=["']og:image["']/i)?.[1] ??
        null;
      if (!ogImg || /download-page-image/i.test(ogImg)) return null;
      return ogImg;
    } catch {
      return null;
    }
  }

  private async waitForMusicBrainzSlot(signal?: AbortSignal): Promise<void> {
    if (this.fetchFn !== globalThis.fetch) return;
    const now = Date.now();
    const waitMs = Math.max(0, this.mbNextAllowedAtMs - now);
    this.mbNextAllowedAtMs = Math.max(now, this.mbNextAllowedAtMs) + 1150;
    if (waitMs <= 0) return;
    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('Aborted'));
        return;
      }
      const t = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, waitMs);
      const onAbort = () => {
        clearTimeout(t);
        reject(new Error('Aborted'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  private buildArtistQueryCandidates(artistName: string): string[] {
    const clean = artistName.trim();
    if (!clean) return [];
    const norm = normalizeSearchStr(clean);
    const out = [clean];
    if (norm === 'cruzzi') out.push('Cruz Cafuné');
    else if (norm === 'cruz cafune') out.push('Cruzzi');
    return out;
  }

  public async fetchSpotifyArtistAvatar(
    artistName: string,
    signal?: AbortSignal,
    options?: { allowMusicBrainz?: boolean }
  ): Promise<string | null> {
    const cleanName = artistName.trim();
    if (!cleanName) return null;
    const normKey = normalizeSearchStr(cleanName);
    const cached = this.spotifyAvatarCache.get(normKey);
    if (cached) {
      const ttl = cached.url ? 24 * 3600_000 : 10 * 60_000;
      if (Date.now() - cached.at < ttl) {
        return cached.url;
      }
    }

    if (!signal) {
      const pending = this.inFlightSpotifyAvatar.get(normKey);
      if (pending) return pending;
    }

    const candidates = this.buildArtistQueryCandidates(cleanName);
    const acceptedNorms = new Set(candidates.map((c) => normalizeSearchStr(c)));
    const allowMusicBrainz = options?.allowMusicBrainz !== false;

    const exec = (async (): Promise<string | null> => {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), allowMusicBrainz ? 4800 : 2200) : null;
      const onOuter = () => ctrl?.abort();
      signal?.addEventListener('abort', onOuter, { once: true });
      const effectiveSignal = ctrl?.signal ?? signal;

      try {
        const wdHeaders = {
          Accept: 'application/json',
          'User-Agent': 'pMusicDesktop/0.18.7 (https://github.com/pabloburgos/pMusic)',
        };

        // Tier 1: Wikidata P1902 (Spotify artist ID) — fast, high coverage, no strict 1-req/s throttle
        for (const candName of candidates) {
          try {
            const wdSearchRes = await this.fetchFn(
              `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(candName)}&language=es&format=json&limit=5`,
              { headers: wdHeaders, signal: effectiveSignal }
            );
            if (!wdSearchRes.ok) continue;
            const wdSearch = (await wdSearchRes.json()) as {
              search?: Array<{ id?: string; label?: string }>;
            };
            const qids = (wdSearch?.search ?? [])
              .map((item) => String(item?.id ?? '').trim())
              .filter(Boolean);
            if (qids.length === 0) continue;

            const wdEntRes = await this.fetchFn(
              `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(qids.join('|'))}&props=claims|labels|aliases&languages=es|en&format=json`,
              { headers: wdHeaders, signal: effectiveSignal }
            );
            if (!wdEntRes.ok) continue;
            const wdEnt = (await wdEntRes.json()) as {
              entities?: Record<
                string,
                {
                  labels?: Record<string, { value?: string }>;
                  aliases?: Record<string, Array<{ value?: string }>>;
                  claims?: {
                    P1902?: Array<{ mainsnak?: { datavalue?: { value?: string } } }>;
                  };
                }
              >;
            };

            let matchedSpId: string | null = null;
            for (const qid of qids) {
              const entity = wdEnt?.entities?.[qid];
              if (!entity) continue;
              const labelNames = [
                entity.labels?.es?.value ?? '',
                entity.labels?.en?.value ?? '',
                ...(entity.aliases?.es ?? []).map((a) => a.value ?? ''),
                ...(entity.aliases?.en ?? []).map((a) => a.value ?? ''),
              ].filter(Boolean);
              const isExactArtist = labelNames.some((n) => acceptedNorms.has(normalizeSearchStr(n)));
              if (!isExactArtist) continue;

              const spId = String(
                entity.claims?.P1902?.[0]?.mainsnak?.datavalue?.value ?? ''
              ).trim();
              if (/^[A-Za-z0-9]{22}$/.test(spId)) {
                matchedSpId = spId;
                break;
              }
            }

            if (matchedSpId) {
              const portraitUrl = await this.fetchSpotifyPortraitById(matchedSpId, effectiveSignal);
              if (portraitUrl) {
                this.spotifyAvatarCache.set(normKey, { at: Date.now(), url: portraitUrl });
                if (this.spotifyAvatarCache.size > 160) {
                  const oldest = this.spotifyAvatarCache.keys().next().value;
                  if (oldest) this.spotifyAvatarCache.delete(oldest);
                }
                return portraitUrl;
              }
            }
          } catch {
            // continue to next candidate or tier
          }
        }

        // Tier 2: Rate-limited MusicBrainz url-rels fallback
        if (allowMusicBrainz) {
          const mbHeaders = {
            Accept: 'application/json',
            'User-Agent': 'pMusicDesktop/0.18.7 ( https://github.com/pabloburgos/pMusic )',
          };
          for (const candName of candidates) {
            try {
              await this.waitForMusicBrainzSlot(effectiveSignal);
              const searchRes = await this.fetchFn(
                `https://musicbrainz.org/ws/2/artist?query=artist:${encodeURIComponent(`"${candName}"`)}&fmt=json&limit=3`,
                { headers: mbHeaders, signal: effectiveSignal }
              );
              if (!searchRes.ok) continue;
              const mbJson = (await searchRes.json()) as {
                artists?: Array<{ id?: string; name?: string; score?: number }>;
              };
              const artistsList = Array.isArray(mbJson?.artists) ? mbJson.artists : [];
              const bestMb = artistsList.find((ar) =>
                acceptedNorms.has(normalizeSearchStr(String(ar.name ?? '')))
              );
              const mbId = bestMb?.id;
              if (!mbId) continue;

              await this.waitForMusicBrainzSlot(effectiveSignal);
              const relRes = await this.fetchFn(
                `https://musicbrainz.org/ws/2/artist/${encodeURIComponent(mbId)}?inc=url-rels&fmt=json`,
                { headers: mbHeaders, signal: effectiveSignal }
              );
              if (!relRes.ok) continue;
              const relJson = (await relRes.json()) as {
                relations?: Array<{ url?: { resource?: string } }>;
              };
              const spUrl = (relJson?.relations ?? [])
                .map((r) => String(r?.url?.resource ?? '').trim())
                .find((u) => /https?:\/\/open\.spotify\.com\/artist\/([A-Za-z0-9]{22})/i.test(u));
              const spId = spUrl?.match(/artist\/([A-Za-z0-9]{22})/i)?.[1];
              if (!spId) continue;

              const portraitUrl = await this.fetchSpotifyPortraitById(spId, effectiveSignal);
              if (portraitUrl) {
                this.spotifyAvatarCache.set(normKey, { at: Date.now(), url: portraitUrl });
                if (this.spotifyAvatarCache.size > 160) {
                  const oldest = this.spotifyAvatarCache.keys().next().value;
                  if (oldest) this.spotifyAvatarCache.delete(oldest);
                }
                return portraitUrl;
              }
            } catch {
              // continue to next candidate
            }
          }
        }

        this.spotifyAvatarCache.set(normKey, { at: Date.now(), url: null });
        return null;
      } catch {
        return null;
      } finally {
        if (timer) clearTimeout(timer);
        signal?.removeEventListener('abort', onOuter);
      }
    })();

    if (!signal) {
      this.inFlightSpotifyAvatar.set(normKey, exec);
    }
    try {
      return await exec;
    } finally {
      this.inFlightSpotifyAvatar.delete(normKey);
    }
  }

  public async fetchAppleMusicArtistVisuals(
    artistName: string,
    signal?: AbortSignal
  ): Promise<{ avatarUrl: string; bannerUrl: string } | null> {
    const cleanName = artistName.trim();
    if (!cleanName) return null;
    const normKey = normalizeSearchStr(cleanName);
    const cached = this.appleArtistVisualsCache.get(normKey);
    if (cached) {
      const ttl = cached.visuals ? 24 * 3600_000 : 10 * 60_000;
      if (Date.now() - cached.at < ttl) {
        return cached.visuals;
      }
    }

    if (!signal) {
      const pending = this.inFlightAppleVisuals.get(normKey);
      if (pending) return pending;
    }

    const candidates = this.buildArtistQueryCandidates(cleanName);
    const acceptedNorms = new Set(candidates.map((c) => normalizeSearchStr(c)));

    const exec = (async (): Promise<{ avatarUrl: string; bannerUrl: string } | null> => {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 2400) : null;
      const onOuter = () => ctrl?.abort();
      signal?.addEventListener('abort', onOuter, { once: true });
      const effectiveSignal = ctrl?.signal ?? signal;

      try {
        for (const candName of candidates) {
          const itunesRes = await this.fetchFn(
            `https://itunes.apple.com/search?term=${encodeURIComponent(candName)}&entity=musicArtist&limit=5&country=ES`,
            { signal: effectiveSignal }
          );
          if (!itunesRes.ok) continue;
          const itunesJson = (await itunesRes.json()) as {
            results?: Array<{ artistName?: string; artistLinkUrl?: string }>;
          };
          const match = (itunesJson?.results ?? []).find(
            (r) =>
              Boolean(r?.artistLinkUrl) &&
              acceptedNorms.has(normalizeSearchStr(String(r?.artistName ?? '')))
          );
          const artistLinkUrl = match?.artistLinkUrl?.trim();
          if (!artistLinkUrl) continue;

          const amRes = await this.fetchFn(artistLinkUrl, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            },
            signal: effectiveSignal,
          });
          if (!amRes.ok) continue;
          const html = await amRes.text();
          const rawOg =
            html.match(/property=["']og:image["']\s+content=["'](https:\/\/is\d+-ssl\.mzstatic\.com\/image\/thumb\/[^"']+)["']/i)?.[1] ??
            html.match(/content=["'](https:\/\/is\d+-ssl\.mzstatic\.com\/image\/thumb\/[^"']+)["']\s+property=["']og:image["']/i)?.[1] ??
            null;
          if (!rawOg) continue;

          // Strip trailing size/cw OpenGraph badge segment so we get clean studio portrait crops
          const base = rawOg.replace(/\/[^/]+$/, '');
          if (!base.includes('mzstatic.com/image/thumb/')) continue;
          const visuals = {
            avatarUrl: `${base}/800x800cc.webp`,
            bannerUrl: `${base}/1200x1200bb.jpg`,
          };
          this.appleArtistVisualsCache.set(normKey, { at: Date.now(), visuals });
          if (this.appleArtistVisualsCache.size > 160) {
            const oldest = this.appleArtistVisualsCache.keys().next().value;
            if (oldest) this.appleArtistVisualsCache.delete(oldest);
          }
          return visuals;
        }

        this.appleArtistVisualsCache.set(normKey, { at: Date.now(), visuals: null });
        return null;
      } catch {
        return null;
      } finally {
        if (timer) clearTimeout(timer);
        signal?.removeEventListener('abort', onOuter);
      }
    })();

    if (!signal) {
      this.inFlightAppleVisuals.set(normKey, exec);
    }
    try {
      return await exec;
    } finally {
      this.inFlightAppleVisuals.delete(normKey);
    }
  }

  private async enrichArtistListWithPreferredPortraits(
    artists: ArtistSummary[],
    maxCount = 4,
    timeoutMs = 900,
    signal?: AbortSignal
  ): Promise<ArtistSummary[]> {
    if (artists.length === 0 || maxCount <= 0) return artists;
    const count = Math.min(maxCount, artists.length);
    const out = [...artists];
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const onOuter = () => ctrl?.abort();
    signal?.addEventListener('abort', onOuter, { once: true });

    const jobs = out.slice(0, count).map(async (artist, idx) => {
      if (!artist?.name) return;
      try {
        const sp = await this.fetchSpotifyArtistAvatar(artist.name, ctrl?.signal ?? signal, {
          allowMusicBrainz: false,
        });
        const cleanSp = sanitizeArtistImageUrl(sp);
        if (cleanSp) {
          out[idx] = { ...artist, thumbnailUrl: cleanSp };
          return;
        }
        const apple = await this.fetchAppleMusicArtistVisuals(artist.name, ctrl?.signal ?? signal);
        const cleanApple = sanitizeArtistImageUrl(apple?.avatarUrl);
        if (cleanApple) {
          out[idx] = { ...artist, thumbnailUrl: cleanApple };
        }
      } catch {
        // keep original thumbnail on timeout/failure
      }
    });

    try {
      let timer: ReturnType<typeof setTimeout> | null = null;
      await Promise.race([
        Promise.allSettled(jobs),
        new Promise<void>((resolve) => {
          timer = setTimeout(() => {
            ctrl?.abort();
            resolve();
          }, timeoutMs);
        }),
      ]);
      if (timer) clearTimeout(timer);
    } finally {
      signal?.removeEventListener('abort', onOuter);
    }
    return out;
  }

  private async fetchAppleArtistCatalog(
    artistName: string,
    signal?: AbortSignal
  ): Promise<{
    appleArtistId: string;
    artistName: string;
    albumTrackCounts: Map<string, number>;
    verifiedAlbumTitles: Set<string>;
    verifiedSingleEpTitles: Set<string>;
    albums: AlbumSummary[];
    singles: AlbumSummary[];
    topSongs: Track[];
  } | null> {
    const cleanName = String(artistName ?? '').trim();
    if (!cleanName || signal?.aborted) return null;
    const searchQ = canonicalizeArtistIdentity(undefined, cleanName).name === 'Cruzzi' ? 'Cruz Cafuné' : cleanName;
    const normTarget = normalizeSearchStr(cleanName);

    const linkedSearch = linkTimeoutSignal(signal, 2500);
    let appleArtistId = '';
    let resolvedArtistName = cleanName;
    try {
      const res = await this.fetchFn(
        `https://itunes.apple.com/search?term=${encodeURIComponent(searchQ)}&entity=musicArtist&country=ES&limit=12`,
        { signal: linkedSearch.signal }
      );
      if (!res.ok) return null;
      const json = (await res.json()) as { results?: Array<Record<string, any>> };
      const rows = Array.isArray(json?.results) ? json.results : [];
      const strictMatches = rows.filter((row) => {
        const candName = String(row?.artistName ?? '').trim();
        if (!candName || !row?.artistId) return false;
        if (LOW_QUALITY_COVER_RE.test(candName) && !LOW_QUALITY_COVER_RE.test(cleanName)) return false;
        return isStrictArtistMatch(candName, cleanName) || isStrictArtistMatch(candName, searchQ);
      });
      if (strictMatches.length === 0) return null;
      const exactBest =
        strictMatches.find((r) => normalizeSearchStr(String(r.artistName ?? '')) === normTarget) ??
        strictMatches[0]!;
      appleArtistId = String(exactBest.artistId);
      resolvedArtistName = String(exactBest.artistName ?? cleanName).trim() || cleanName;
    } catch {
      return null;
    } finally {
      linkedSearch.cleanup();
    }

    if (!appleArtistId || signal?.aborted) return null;

    const linkedLookup = linkTimeoutSignal(signal, 2500);
    try {
      const [albRes, songRes] = await Promise.all([
        this.fetchFn(
          `https://itunes.apple.com/lookup?id=${encodeURIComponent(appleArtistId)}&entity=album&country=ES&limit=150`,
          { signal: linkedLookup.signal }
        ).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        this.fetchFn(
          `https://itunes.apple.com/lookup?id=${encodeURIComponent(appleArtistId)}&entity=song&country=ES&limit=40`,
          { signal: linkedLookup.signal }
        ).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);

      const isJunkRelease = (title: string, collectionType?: string, arName?: string): boolean => {
        if (collectionType && collectionType.toLowerCase() === 'compilation') return true;
        if (arName && /\b(?:various artists|varios artistas)\b/i.test(arName)) return true;
        const hay = `${title} ${arName ?? ''}`;
        return (
          (LOW_QUALITY_COVER_RE.test(hay) && !LOW_QUALITY_COVER_RE.test(cleanName)) ||
          /\b(?:hits\s*20\d{2}|éxitos\s*20\d{2}|exitos\s*20\d{2}|summer\s*hits|lo\s*mejor\s*de|megamix|soundtrack\s*collection)\b/i.test(hay)
        );
      };

      const albumTrackCounts = new Map<string, number>();
      const verifiedAlbumTitles = new Set<string>();
      const verifiedSingleEpTitles = new Set<string>();
      const albums: AlbumSummary[] = [];
      const singles: AlbumSummary[] = [];
      const seenColl = new Set<string>();

      const albRows: Array<Record<string, any>> = Array.isArray((albRes as any)?.results)
        ? (albRes as any).results
        : [];
      for (const row of albRows) {
        if (row?.wrapperType !== 'collection' || !row?.collectionName) continue;
        const rowArId = String(row?.artistId ?? '');
        const rowArName = String(row?.artistName ?? '').trim();
        if (rowArId !== appleArtistId && !isStrictArtistMatch(rowArName, cleanName) && !isStrictArtistMatch(rowArName, searchQ)) {
          continue;
        }
        const rawColl = String(row.collectionName).trim();
        if (isJunkRelease(rawColl, typeof row?.collectionType === 'string' ? row.collectionType : undefined, rowArName)) {
          continue;
        }
        const isSingleSuffix = /\s*-\s*single\s*$/i.test(rawColl);
        const isEpSuffix = /\s*-\s*ep\s*$/i.test(rawColl);
        const cleanColl = rawColl.replace(/\s*-\s*(?:single|ep)\s*$/i, '').trim();
        const normColl = normalizeReleaseTitle(cleanColl);
        if (!normColl) continue;
        const tc = Number(row?.trackCount ?? 0);
        if (Number.isFinite(tc) && tc > 0) {
          const prev = albumTrackCounts.get(normColl) ?? 0;
          if (tc > prev) albumTrackCounts.set(normColl, Math.round(tc));
        }
        const isSingleOrEp = isSingleSuffix || isEpSuffix || (Number.isFinite(tc) && tc > 0 && tc <= 6);
        if (isSingleOrEp) verifiedSingleEpTitles.add(normColl);
        else verifiedAlbumTitles.add(normColl);

        if (seenColl.has(normColl)) continue;
        seenColl.add(normColl);
        const art100 = String(row?.artworkUrl100 ?? row?.artworkUrl60 ?? '').trim();
        const artHigh = art100 ? art100.replace(/\/\d+x\d+bb\./, '/600x600bb.') : '';
        const relDateRaw = String(row?.releaseDate ?? '').trim().slice(0, 10);
        const relDate = /^\d{4}-\d{2}-\d{2}$/.test(relDateRaw) ? relDateRaw : undefined;
        const summary: AlbumSummary = {
          id: row?.collectionId ? `it_alb_${row.collectionId}` : `it_alb_${normColl}`,
          title: cleanColl,
          artists: [{ id: appleArtistId, name: resolvedArtistName }],
          thumbnailUrl: artHigh || art100,
          ...(relDate ? { releaseDate: relDate, year: Number(relDate.slice(0, 4)) } : {}),
          ...(Number.isFinite(tc) && tc > 0 ? { trackCount: Math.round(tc) } : {}),
          recordType: isSingleOrEp
            ? tc > 1 || isEpSuffix
              ? 'ep'
              : 'single'
            : 'album',
        };
        if (isSingleOrEp) singles.push(summary);
        else albums.push(summary);
      }

      const sortNewest = (list: AlbumSummary[]) =>
        list.sort((a, b) => (b.releaseDate ?? `${b.year ?? 0}-01-01`).localeCompare(a.releaseDate ?? `${a.year ?? 0}-01-01`));
      sortNewest(albums);
      sortNewest(singles);

      const topSongs: Track[] = [];
      const seenSongs = new Set<string>();
      const songRows: Array<Record<string, any>> = Array.isArray((songRes as any)?.results)
        ? (songRes as any).results
        : [];
      for (const row of songRows) {
        if (row?.wrapperType !== 'track' || row?.kind !== 'song' || !row?.trackName) continue;
        const rowArId = String(row?.artistId ?? '');
        const rowArName = String(row?.artistName ?? '').trim();
        if (rowArId !== appleArtistId && !isStrictArtistMatch(rowArName, cleanName) && !isStrictArtistMatch(rowArName, searchQ)) {
          continue;
        }
        const title = String(row.trackName).trim();
        if (isJunkRelease(String(row?.collectionName ?? ''), undefined, rowArName)) continue;
        if (LOW_QUALITY_COVER_RE.test(title) && !LOW_QUALITY_COVER_RE.test(cleanName)) continue;
        const normTitle = normalizeReleaseTitle(title);
        if (!normTitle || seenSongs.has(normTitle)) continue;
        seenSongs.add(normTitle);
        const art100 = String(row?.artworkUrl100 ?? row?.artworkUrl60 ?? '').trim();
        const artHigh = art100 ? art100.replace(/\/\d+x\d+bb\./, '/600x600bb.') : '';
        const relDateRaw = String(row?.releaseDate ?? '').trim().slice(0, 10);
        const relDate = /^\d{4}-\d{2}-\d{2}$/.test(relDateRaw) ? relDateRaw : undefined;
        const artistsParsed = rowArName
          .split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b)\s*/i)
          .map((s) => s.trim())
          .filter(Boolean)
          .map((name) => ({ name }));
        topSongs.push({
          id: row?.trackId ? `it_${row.trackId}` : `it_${normTitle}`,
          title,
          artists: artistsParsed.length > 0 ? artistsParsed : [{ id: appleArtistId, name: resolvedArtistName }],
          album: row?.collectionName
            ? {
                id: row?.collectionId ? `it_alb_${row.collectionId}` : `it_alb_${normTitle}`,
                name: String(row.collectionName).replace(/\s*-\s*(?:single|ep)\s*$/i, '').trim(),
              }
            : undefined,
          durationSec: Math.max(30, Math.round(Number(row?.trackTimeMillis ?? 180_000) / 1000)),
          thumbnailUrl: artHigh || art100,
          thumbnailHighUrl: artHigh || art100,
          isExplicit: String(row?.trackExplicitness ?? '').toLowerCase() === 'explicit',
          source: 'youtube',
          ...(relDate ? { releaseDate: relDate, releaseYear: Number(relDate.slice(0, 4)) } : {}),
        });
      }

      return {
        appleArtistId,
        artistName: resolvedArtistName,
        albumTrackCounts,
        verifiedAlbumTitles,
        verifiedSingleEpTitles,
        albums,
        singles,
        topSongs,
      };
    } catch {
      return null;
    } finally {
      linkedLookup.cleanup();
    }
  }

  public async artistByName(name: string, signal?: AbortSignal): Promise<ArtistDetail> {
    const canon = canonicalizeArtistIdentity(undefined, name);
    const cleaned = (canon.name || name).trim();
    const cacheKey = normalizeSearchStr(cleaned);
    if (canon.id) {
      return this.artist(canon.id, signal, canon.name);
    }
    const cachedId = this.artistNameIdCache.peek(cacheKey);
    if (cachedId) {
      if (cachedId.stale) {
        this.artistNameIdCache.revalidate(cacheKey, async () => {
          const r = await this.get(`/search/artist?q=${encodeURIComponent(cleaned)}&limit=15`, undefined, 3000);
          const rows = ((r.data ?? []) as Json[]).filter((a) => !LOW_QUALITY_COVER_RE.test(String(a?.name ?? '')));
          return rows[0]?.id ? String(rows[0].id) : cachedId.value;
        });
      }
      return this.artist(cachedId.value, signal, canon.name);
    }

    let list: Json[] = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await this.get(`/search/artist?q=${encodeURIComponent(cleaned)}&limit=20`, signal, 3200);
        list = (res.data ?? []) as Json[];
        if (list.length > 0) break;
      } catch {
        if (signal?.aborted || attempt === 1) break;
        await new Promise((r) => setTimeout(r, 150));
      }
    }

    const cleanList = list.filter(
      (a) => a?.id && (!LOW_QUALITY_COVER_RE.test(String(a?.name ?? '')) || LOW_QUALITY_COVER_RE.test(cleaned))
    );
    const normTarget = normalizeSearchStr(cleaned);
    const exactMatches = cleanList
      .filter((a) => {
        const mappedName = canonicalizeArtistIdentity(String(a.id), String(a.name ?? '')).name;
        return normalizeSearchStr(mappedName) === normTarget;
      })
      .sort((a, b) => (Number(b.nb_fan) || 0) - (Number(a.nb_fan) || 0));

    const best =
      exactMatches[0] ??
      [...cleanList]
        .filter((a) => scoreArtistForQuery(this.mapArtist(a), cleaned) >= 240)
        .sort((a, b) => {
          const sA =
            scoreArtistForQuery(this.mapArtist(a), cleaned) +
            Math.log10(Math.max(1, Number(a.nb_fan) || 0) + 1) * 18;
          const sB =
            scoreArtistForQuery(this.mapArtist(b), cleaned) +
            Math.log10(Math.max(1, Number(b.nb_fan) || 0) + 1) * 18;
          return sB - sA;
        })[0];

    if (best?.id) {
      const resolvedId = String(best.id);
      if (cacheKey) this.artistNameIdCache.set(cacheKey, resolvedId);
      return this.artist(resolvedId, signal, canon.name);
    }

    // Authentic Apple Music fallback when Deezer artist search misses or times out (never returns wrong artist)
    const [appleCat, ytmVis] = await Promise.all([
      this.fetchAppleArtistCatalog(cleaned, signal).catch(() => null),
      this.fetchYtMusicArtistVisuals(cleaned, signal).catch(() => null),
    ]);
    if (appleCat && (appleCat.topSongs.length > 0 || appleCat.albums.length > 0 || appleCat.singles.length > 0)) {
      const thumb =
        sanitizeArtistImageUrl(ytmVis?.avatarUrl) ||
        appleCat.albums[0]?.thumbnailUrl ||
        appleCat.topSongs[0]?.thumbnailUrl ||
        '';
      const banner =
        sanitizeArtistImageUrl(ytmVis?.bannerUrl) ||
        sanitizeArtistImageUrl(ytmVis?.avatarUrl) ||
        thumb;
      return {
        artist: {
          id: `it_art_${appleCat.appleArtistId}`,
          name: appleCat.artistName,
          thumbnailUrl: thumb,
          ...(ytmVis?.listenersText ? { subscribersText: ytmVis.listenersText } : {}),
        },
        bannerUrl: banner || undefined,
        description: ytmVis?.bio || ytmVis?.listenersText || '',
        topSongs: appleCat.topSongs,
        appearances: [],
        albums: appleCat.albums,
        singles: appleCat.singles,
        relatedArtists: [],
      };
    }

    throw new Error(`Artista no encontrado: ${name}`);
  }

  private async fetchYtMusicArtistVisuals(
    artistName: string,
    signal?: AbortSignal
  ): Promise<{
    avatarUrl?: string;
    bannerUrl?: string;
    listenersText?: string;
    bio?: string;
    ytmAlbumTitles?: string[];
    ytmSingleOrEpTitles?: string[];
    ytmHasFullDiscography?: boolean;
  } | null> {
    const cleanName = artistName.trim();
    if (!cleanName) return null;

    const normCacheKey = normalizeSearchStr(cleanName);
    const cachedYtm = this.ytmVisualsCache.get(normCacheKey);
    if (cachedYtm && Date.now() - cachedYtm.at < 30 * 60_000) {
      return cachedYtm.data;
    }

    const ytmPost = async (
      ep: 'search' | 'browse',
      bodyObj: Record<string, unknown>,
      timeoutMs = 2400
    ) => {
      const linked = linkTimeoutSignal(signal, timeoutMs);
      try {
        const res = await this.fetchFn(`https://music.youtube.com/youtubei/v1/${ep}?prettyPrint=false`, {
          method: 'POST',
          headers: buildYtmRequestHeaders(),
          body: JSON.stringify({ context: { client: YTM_WEB_REMIX_CLIENT }, ...bodyObj }),
          signal: linked.signal,
        });
        if (!res.ok) return null;
        return (await res.json()) as Json;
      } catch {
        return null;
      } finally {
        linked.cleanup();
      }
    };

    try {
      const ytmStartedAt = Date.now();
      const searchJson = await ytmPost('search', {
        query: cleanName,
        params: 'EgWKAQIgAWoMEAMQBBAJEAoQBRAV',
      }, 2400);
      if (!searchJson) {
        return this.readPersistedYtmVisuals(normCacheKey);
      }

      const items = collectObjectsByKey(searchJson, 'musicResponsiveListItemRenderer');
      const wantNorm = normalizeSearchStr(cleanName);
      const wantCollapsed = collapseSearchStr(cleanName);
      const aliasNorm = CANONICAL_ARTIST_ALIASES[wantNorm]
        ? normalizeSearchStr(CANONICAL_ARTIST_ALIASES[wantNorm]!.canonicalName)
        : '';
      let chosen: Record<string, any> | null = null;
      let chosenScore = -Infinity;
      for (const item of items) {
        const browseId = String(
          item?.navigationEndpoint?.browseEndpoint?.browseId ?? ''
        ).trim();
        if (!browseId) continue;
        const flex0 = readRunsText(
          item?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text
        );
        const flex1 = readRunsText(
          item?.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text
        );
        const normFlex = normalizeSearchStr(flex0);
        const flexCollapsed = collapseSearchStr(flex0);
        const normSub = normalizeSearchStr(flex1);

        let score = 0;
        if (
          normFlex === wantNorm ||
          (aliasNorm && normFlex === aliasNorm) ||
          (wantCollapsed.length >= 3 && flexCollapsed === wantCollapsed)
        ) {
          score += 320;
        } else {
          // Strict name match required so ghost/partial names ("Queve") never steal real artist visuals ("Quevedo")
          continue;
        }
        if (/\b(?:artista|artist)\b/.test(normSub)) score += 90;
        if (/\b(?:usuarios mensuales|oyentes mensuales|monthly listeners)\b/.test(normSub)) {
          score += 110;
        }
        if (/\bperfil\b/.test(normSub) || /-\s*tema$/.test(normFlex)) {
          score -= 160;
        }
        const audience = parseYtmAudienceCount(flex1);
        if (audience > 0) {
          score += Math.log10(audience + 1) * 35;
        }
        if (score > chosenScore) {
          chosenScore = score;
          chosen = item;
        }
      }
      if (!chosen) return null;

      const searchThumbRaw = pickPreferredThumb(
        chosen?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails,
        640
      );
      const searchAvatarUrl = searchThumbRaw
        ? upscaleYtmImageUrl(searchThumbRaw.url, 640, 640)
        : undefined;
      const browseId = String(chosen?.navigationEndpoint?.browseEndpoint?.browseId ?? '').trim();
      if (!browseId) {
        return searchAvatarUrl ? { avatarUrl: searchAvatarUrl } : null;
      }

      const browseJson = await ytmPost('browse', { browseId }, 2200);
      const header =
        browseJson?.header?.musicImmersiveHeaderRenderer ??
        browseJson?.header?.musicVisualHeaderRenderer ??
        collectObjectsByKey(browseJson, 'musicImmersiveHeaderRenderer')[0] ??
        collectObjectsByKey(browseJson, 'musicVisualHeaderRenderer')[0] ??
        null;

      const bannerBest = pickPreferredThumb(
        header?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails,
        1440
      );
      const bannerUrl = bannerBest
        ? upscaleYtmImageUrl(bannerBest.url, 1440, 600)
        : searchAvatarUrl;

      const listenersText =
        readRunsText(header?.monthlyListenerCount) ||
        readRunsText(header?.subscriptionButton?.subscribeButtonRenderer?.longSubscriberCountText) ||
        readRunsText(header?.subscriptionButton?.subscribeButtonRenderer?.subscriberCountText) ||
        undefined;
      const bio = readRunsText(header?.description) || undefined;

      // Also extract verified official release titles & album/single-EP split from YTM artist shelves
      const ytmAlbumTitlesSet = new Set<string>();
      const ytmSingleOrEpTitlesSet = new Set<string>();
      const moreBrowseIds = new Set<string>();
      let ytmHasFullDiscography = false;

      const shelves = collectObjectsByKey(browseJson, 'musicCarouselShelfRenderer', [], 0, 30);
      for (const shelf of shelves) {
        const headerRenderer = shelf?.header?.musicCarouselShelfBasicHeaderRenderer;
        const shelfTitle = readRunsText(headerRenderer?.title).toLowerCase();
        const isAlbumShelf = /^[áa]lbum(?:es)?\b|\balbums\b/.test(shelfTitle);
        const isSingleOrEpShelf = /^(?:single|sencillo|ep)/.test(shelfTitle);
        if (!isAlbumShelf && !isSingleOrEpShelf) continue;

        const targetSet = isAlbumShelf ? ytmAlbumTitlesSet : ytmSingleOrEpTitlesSet;
        const shelfItems = Array.isArray(shelf?.contents) ? shelf.contents : [];
        for (const entry of shelfItems) {
          const twoRow = entry?.musicTwoRowItemRenderer;
          if (!twoRow) continue;
          const normTitle = normalizeReleaseTitle(readRunsText(twoRow.title));
          if (normTitle) targetSet.add(normTitle);
        }

        const moreId = String(
          headerRenderer?.moreContentButton?.buttonRenderer?.navigationEndpoint?.browseEndpoint?.browseId ?? ''
        ).trim();
        if (moreId) moreBrowseIds.add(moreId);
      }

      if (moreBrowseIds.size > 0 && Date.now() - ytmStartedAt < 2600) {
        const moreResults = await Promise.allSettled(
          Array.from(moreBrowseIds)
            .slice(0, 2)
            .map((mid) => ytmPost('browse', { browseId: mid }, 1200))
        );
        for (const r of moreResults) {
          if (r.status !== 'fulfilled' || !r.value) continue;
          const twoRows = collectObjectsByKey(r.value, 'musicTwoRowItemRenderer', [], 0, 220);
          if (twoRows.length > 0) ytmHasFullDiscography = true;
          for (const twoRow of twoRows) {
            const normTitle = normalizeReleaseTitle(readRunsText(twoRow.title));
            if (!normTitle) continue;
            const sub = readRunsText(twoRow.subtitle).toLowerCase();
            if (/\b(?:[áa]lbum|album)\b/.test(sub)) {
              ytmAlbumTitlesSet.add(normTitle);
            } else {
              ytmSingleOrEpTitlesSet.add(normTitle);
            }
          }
        }
      }

      const result = {
        avatarUrl: searchAvatarUrl || bannerUrl,
        bannerUrl,
        listenersText,
        bio,
        ytmAlbumTitles: Array.from(ytmAlbumTitlesSet),
        ytmSingleOrEpTitles: Array.from(ytmSingleOrEpTitlesSet),
        ytmHasFullDiscography,
      };
      this.ytmVisualsCache.set(normCacheKey, { at: Date.now(), data: result });
      this.writePersistedYtmVisuals(normCacheKey, result);
      if (this.ytmVisualsCache.size > 120) {
        const oldest = this.ytmVisualsCache.keys().next().value;
        if (oldest) this.ytmVisualsCache.delete(oldest);
      }
      return result;
    } catch {
      return null;
    }
  }

  public async artist(id: string, signal?: AbortSignal, hintName?: string): Promise<ArtistDetail> {
    const cleanInputId = id.replace(/^(?:dz_art:|dz-art-|dz:)/, '').trim();
    const resolvedId = CANONICAL_ARTIST_ID_REDIRECTS[cleanInputId] ?? cleanInputId;

    return this.artistDetailCache.getOrLoad(
      resolvedId,
      async (isBg) => {
        const reqSig = isBg ? undefined : signal;
        const fetchArtistWithRetry = async (): Promise<Json> => {
          try {
            const first = await this.get(`/artist/${encodeURIComponent(resolvedId)}`, reqSig, 3500);
            if (first && !first.error && first.id) return first;
          } catch {
            if (reqSig?.aborted) throw new Error('Aborted');
          }
          await new Promise((r) => setTimeout(r, 150));
          const retry = await this.get(`/artist/${encodeURIComponent(resolvedId)}`, reqSig, 3500);
          if (!retry || retry.error || !retry.id) {
            throw new Error(`Artista inválido: ${resolvedId}`);
          }
          return retry;
        };
        const artistPromise = fetchArtistWithRetry();
        const canonHint = hintName?.trim()
          ? canonicalizeArtistIdentity(resolvedId, hintName.trim()).name
          : resolvedId === '73148212'
            ? 'Cruzzi'
            : '';
        const ytmVisualsPromise = canonHint
          ? this.fetchYtMusicArtistVisuals(canonHint, reqSig).catch(() => null)
          : artistPromise
              .then((a) =>
                a?.name
                  ? this.fetchYtMusicArtistVisuals(
                      canonicalizeArtistIdentity(resolvedId, String(a.name)).name,
                      reqSig
                    )
                  : null
              )
              .catch(() => null);

        const sourceIds = MERGED_CANONICAL_ARTIST_IDS[resolvedId] ?? [resolvedId];
        const topTracksPromise = Promise.all(
          sourceIds.map((sid) =>
            this.get(`/artist/${encodeURIComponent(sid)}/top?limit=50`, reqSig, 3500)
              .then((top) => (top?.data ?? []) as Json[])
              .catch(() => [] as Json[])
          )
        ).then(async (rawLists) => {
          const mergedRawTop: Json[] = [];
          const seenTrackIds = new Set<string>();
          const seenTitleArtist = new Set<string>();
          for (const list of rawLists) {
            for (const t of list) {
              if (!t?.id) continue;
              const mapped = this.mapTrack(t);
              const sig = `${normalizeSearchStr(mapped.title)}::${normalizeSearchStr(mapped.artists[0]?.name ?? '')}`;
              if (seenTrackIds.has(mapped.id) || (sig !== '::' && seenTitleArtist.has(sig))) {
                continue;
              }
              seenTrackIds.add(mapped.id);
              if (sig !== '::') seenTitleArtist.add(sig);
              mergedRawTop.push(t);
              if (mergedRawTop.length >= 50) break;
            }
            if (mergedRawTop.length >= 50) break;
          }
          return this.enrichTracks(
            mergedRawTop,
            mergedRawTop.map((t: Json) => this.mapTrack(t)),
            6,
            reqSig,
            450,
            6,
            500
          );
        });

        const albumsPromise = Promise.all(
          sourceIds.map((sid) =>
            this.get(`/artist/${encodeURIComponent(sid)}/albums?limit=80`, reqSig, 3500)
              .then((res) => (Array.isArray(res?.data) ? (res.data as Json[]) : []))
              .catch(() => [] as Json[])
          )
        ).then((lists) => lists.flat());

        const lookupNamePromise: Promise<string> = canonHint
          ? Promise.resolve(canonHint)
          : artistPromise
              .then((artObj) =>
                artObj?.name
                  ? canonicalizeArtistIdentity(resolvedId, String(artObj.name)).name
                  : ''
              )
              .catch(() => '');

        const appleCatalogPromise = lookupNamePromise.then((name) =>
          name.trim() ? this.fetchAppleArtistCatalog(name.trim(), reqSig).catch(() => null) : null
        );

        const rawAppearancesPromise = (async (): Promise<Track[]> => {
          try {
            const targetName = (await lookupNamePromise).trim();
            if (!targetName) return [];
            const searchQ = targetName === 'Cruzzi' ? 'Cruz Cafuné' : targetName;
            const isCompilationOrJunkAppearance = (
              albumTitle: string,
              trackTitle: string,
              collectionType?: string
            ): boolean => {
              if (collectionType && collectionType.toLowerCase() === 'compilation') return true;
              const hay = `${albumTitle} ${trackTitle}`.toLowerCase();
              return /\b(?:various artists|varios artistas|hits\s*20\d{2}|éxitos\s*20\d{2}|exitos\s*20\d{2}|top\s*(?:50|100|hits)|summer\s*hits|best\s*of|lo\s*mejor\s*de|karaoke|tribute|sped\s*up|slowed(?:\s*\+\s*reverb)?|8d\s*audio|dj\s*mix|megamix|soundtrack\s*collection)\b/i.test(
                hay
              );
            };

            const linkedSearch = linkTimeoutSignal(reqSig, 1150);
            const linkedItunes = linkTimeoutSignal(reqSig, 1150);

            interface ItunesSongHit {
              trackId: string;
              trackName: string;
              artistName: string;
              collectionName: string;
              collectionType?: string;
              artworkUrl: string;
              durationSec: number;
              releaseDate: string;
            }
            const fetchItunesSongs = async (): Promise<ItunesSongHit[]> => {
              try {
                const itRes = await this.fetchFn(
                  `https://itunes.apple.com/search?term=${encodeURIComponent(searchQ)}&entity=song&country=ES&limit=80`,
                  { signal: linkedItunes.signal }
                );
                if (!itRes.ok) return [];
                const itJson = (await itRes.json()) as { results?: Array<Record<string, any>> };
                const maxAllowedIso = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
                return (Array.isArray(itJson?.results) ? itJson.results : [])
                  .map((row): ItunesSongHit => {
                    const art100 = String(row?.artworkUrl100 ?? row?.artworkUrl60 ?? '').trim();
                    const artHigh = art100 ? art100.replace(/\/\d+x\d+bb\./, '/600x600bb.') : '';
                    return {
                      trackId: String(row?.trackId ?? '').trim(),
                      trackName: String(row?.trackName ?? '').trim(),
                      artistName: String(row?.artistName ?? '').trim(),
                      collectionName: String(row?.collectionName ?? '').trim(),
                      collectionType: typeof row?.collectionType === 'string' ? row.collectionType : undefined,
                      artworkUrl: artHigh || art100,
                      durationSec: Math.max(30, Math.round(Number(row?.trackTimeMillis ?? 180_000) / 1000)),
                      releaseDate: String(row?.releaseDate ?? '').trim().slice(0, 10),
                    };
                  })
                  .filter(
                    (row) =>
                      row.trackName.length > 0 &&
                      row.artistName.length > 0 &&
                      /^\d{4}-\d{2}-\d{2}$/.test(row.releaseDate) &&
                      row.releaseDate <= maxAllowedIso &&
                      !isCompilationOrJunkAppearance(row.collectionName, row.trackName, row.collectionType)
                  );
              } catch {
                return [];
              } finally {
                linkedItunes.cleanup();
              }
            };

            let rawHits: Json[] = [];
            let itunesHits: ItunesSongHit[] = [];
            try {
              const [dzGeneralRes, dzArtistRes, itRes] = await Promise.all([
                this.get(
                  `/search/track?q=${encodeURIComponent(searchQ)}&limit=40`,
                  linkedSearch.signal,
                  1150
                ).catch(() => null),
                this.get(
                  `/search/track?q=${encodeURIComponent(`artist:"${searchQ}"`)}&limit=40`,
                  linkedSearch.signal,
                  1150
                ).catch(() => null),
                fetchItunesSongs(),
              ]);
              const mergedRaw = [
                ...(Array.isArray(dzGeneralRes?.data) ? (dzGeneralRes.data as Json[]) : []),
                ...(Array.isArray(dzArtistRes?.data) ? (dzArtistRes.data as Json[]) : []),
              ];
              const seenDzIds = new Set<string>();
              rawHits = mergedRaw.filter((item) => {
                const idStr = String(item?.id ?? '');
                if (!idStr || seenDzIds.has(idStr)) return false;
                seenDzIds.add(idStr);
                const alTitle = String(item?.album?.title ?? '');
                const trTitle = String(item?.title ?? '');
                return !isCompilationOrJunkAppearance(alTitle, trTitle);
              });
              itunesHits = itRes;
            } finally {
              linkedSearch.cleanup();
            }

            const sourceIdSet = new Set(sourceIds);
            const matchesTargetArtist = (n: string, candId?: string): boolean =>
              isStrictArtistMatch(n, targetName, candId, sourceIdSet);

            const stripTitleExtras = (title: string): string =>
              normalizeSearchStr(
                title
                  .replace(/\s*\((?:feat\.?|ft\.?|with|con)\b[^)]*\)/gi, '')
                  .replace(/\s*\[[^\]]*\]/g, '')
              );

            const existingTitleSet = new Set(rawHits.map((t) => stripTitleExtras(String(t?.title ?? ''))));
            const authenticItunesCollabs = itunesHits
              .filter((it) => {
                const featuredNames = parseFeaturedArtistsFromTitle(it.trackName);
                const involvesTarget =
                  isStrictArtistMatch(it.artistName, targetName) ||
                  featuredNames.some((fn) => isStrictArtistMatch(fn, targetName));
                if (!involvesTarget) return false;
                const firstArtist = it.artistName.split(ARTIST_CREDIT_SPLIT_RE)[0]?.trim() ?? '';
                const isCollabOrGuest =
                  !matchesTargetArtist(firstArtist) ||
                  /\((?:feat\.?|ft\.?|with|con)\b/i.test(it.trackName) ||
                  /[,&]/.test(it.artistName);
                return isCollabOrGuest;
              })
              .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));

            const recentItunesTitleSet = new Set(
              authenticItunesCollabs.slice(0, 12).map((it) => stripTitleExtras(it.trackName)).filter(Boolean)
            );

            const missingRecentItunes = authenticItunesCollabs
              .filter((it) => {
                const stripped = stripTitleExtras(it.trackName);
                return Boolean(stripped) && !existingTitleSet.has(stripped);
              })
              .slice(0, 8);

            if (missingRecentItunes.length > 0) {
              const extraRes = await Promise.allSettled(
                missingRecentItunes.map(async (it) => {
                  const cleanTitle = it.trackName
                    .replace(/\s*\((?:feat\.?|ft\.?|with|con)\b[^)]*\)/gi, '')
                    .trim();
                  const firstArtist = it.artistName.split(/\s*(?:,|&|\bx\b)\s*/i)[0]?.trim() ?? '';
                  const linkedSub = linkTimeoutSignal(reqSig, 700);
                  try {
                    const r = await this.get(
                      `/search/track?q=${encodeURIComponent(`${firstArtist} ${cleanTitle}`)}&limit=3`,
                      linkedSub.signal,
                      700
                    );
                    return Array.isArray(r?.data) ? (r.data as Json[]) : [];
                  } catch {
                    return [] as Json[];
                  } finally {
                    linkedSub.cleanup();
                  }
                })
              );
              const seenRawIds = new Set(rawHits.map((t) => String(t?.id ?? '')));
              for (const er of extraRes) {
                if (er.status !== 'fulfilled') continue;
                for (const item of er.value) {
                  const alTitle = String(item?.album?.title ?? '');
                  const trTitle = String(item?.title ?? '');
                  if (
                    item?.id &&
                    !seenRawIds.has(String(item.id)) &&
                    !isCompilationOrJunkAppearance(alTitle, trTitle)
                  ) {
                    seenRawIds.add(String(item.id));
                    rawHits.push(item);
                  }
                }
              }
            }

            const itunesDateByTitle = new Map<string, string>();
            for (const it of authenticItunesCollabs) {
              const key = stripTitleExtras(it.trackName);
              if (!key) continue;
              const prev = itunesDateByTitle.get(key);
              if (!prev || it.releaseDate > prev) {
                itunesDateByTitle.set(key, it.releaseDate);
              }
            }

            const candidates = rawHits
              .filter((t) => {
                if (!t?.id) return false;
                const mainId = String(t?.artist?.id ?? '');
                const titleStr = String(t?.title ?? '');
                const alTitle = String(t?.album?.title ?? '');
                if (isCompilationOrJunkAppearance(alTitle, titleStr)) return false;
                return (
                  !sourceIdSet.has(mainId) ||
                  /\((?:feat\.?|ft\.?|with|con)\b/i.test(titleStr)
                );
              })
              .sort((x, y) => {
                const tx = stripTitleExtras(String(x?.title ?? ''));
                const ty = stripTitleExtras(String(y?.title ?? ''));
                const itX = itunesDateByTitle.get(tx) ?? '';
                const itY = itunesDateByTitle.get(ty) ?? '';
                if (itX || itY) {
                  if (itX && !itY) return -1;
                  if (itY && !itX) return 1;
                  const dCmp = itY.localeCompare(itX);
                  if (dCmp !== 0) return dCmp;
                }
                const matchX = recentItunesTitleSet.has(tx) ? 1 : 0;
                const matchY = recentItunesTitleSet.has(ty) ? 1 : 0;
                if (matchX !== matchY) return matchY - matchX;
                return Number(y?.id ?? 0) - Number(x?.id ?? 0);
              })
              .slice(0, 12);

            const enriched = candidates.length
              ? await this.enrichTracks(
                  candidates,
                  candidates.map((t) => this.mapTrack(t)),
                  10,
                  reqSig,
                  550,
                  6,
                  600
                )
              : [];

            const seenKey = new Set<string>();
            const kept: Track[] = [];
            for (const tr of enriched) {
              if (isCompilationOrJunkAppearance(tr.album?.name ?? '', tr.title)) continue;
              const involvesArtist = tr.artists.some((ar) =>
                matchesTargetArtist(ar.name, ar.id)
              );
              if (!involvesArtist) continue;
              const isGuestOrCollab =
                tr.artists.length > 1 ||
                !matchesTargetArtist(tr.artists[0]?.name ?? '', tr.artists[0]?.id);
              if (!isGuestOrCollab) continue;
              const dedupKey = `${stripTitleExtras(tr.title)}::${normalizeSearchStr(tr.artists[0]?.name ?? '')}`;
              if (seenKey.has(dedupKey)) continue;
              seenKey.add(dedupKey);

              const itDate = itunesDateByTitle.get(stripTitleExtras(tr.title));
              const upgradedTrack: Track =
                itDate && (!tr.releaseDate || itDate > tr.releaseDate)
                  ? {
                      ...tr,
                      releaseDate: itDate,
                      releaseYear: Number(itDate.slice(0, 4)),
                    }
                  : tr;
              kept.push(upgradedTrack);
            }

            const keptStrippedTitles = new Set(kept.map((t) => stripTitleExtras(t.title)));
            for (const it of authenticItunesCollabs.slice(0, 5)) {
              const stripped = stripTitleExtras(it.trackName);
              if (!stripped || keptStrippedTitles.has(stripped)) continue;
              keptStrippedTitles.add(stripped);
              const parsedArtists = it.artistName
                .split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b)\s*/i)
                .map((n) => n.trim())
                .filter(Boolean)
                .map((name) => ({ name }));
              kept.push({
                id: it.trackId ? `it_${it.trackId}` : `it_${Date.parse(it.releaseDate)}_${kept.length}`,
                title: it.trackName,
                artists: parsedArtists.length ? parsedArtists : [{ name: it.artistName }],
                album: it.collectionName
                  ? { id: it.trackId ? `it_alb_${it.trackId}` : 'it_alb_0', name: it.collectionName }
                  : undefined,
                durationSec: it.durationSec || 180,
                thumbnailUrl: it.artworkUrl,
                thumbnailHighUrl: it.artworkUrl,
                source: 'youtube',
                releaseDate: it.releaseDate,
                releaseYear: Number(it.releaseDate.slice(0, 4)),
              });
            }

            kept.sort((x, y) => {
              const xExact = Boolean(x.releaseDate && /^\d{4}-\d{2}-\d{2}/.test(x.releaseDate));
              const yExact = Boolean(y.releaseDate && /^\d{4}-\d{2}-\d{2}/.test(y.releaseDate));
              if (xExact !== yExact) return xExact ? -1 : 1;
              const dx = x.releaseDate ?? `${x.releaseYear ?? 0}-01-01`;
              const dy = y.releaseDate ?? `${y.releaseYear ?? 0}-01-01`;
              const cmp = dy.localeCompare(dx);
              if (cmp !== 0) return cmp;
              const nx = Number.parseInt(x.id.replace(/\D/g, ''), 10) || 0;
              const ny = Number.parseInt(y.id.replace(/\D/g, ''), 10) || 0;
              return ny - nx;
            });
            return kept;
          } catch {
            return [];
          }
        })();

        const appearancesPromise = Promise.race([
          rawAppearancesPromise,
          new Promise<Track[]>((resolve) => setTimeout(() => resolve([]), 1450)),
        ]);

        const [a, rawTopSongs, mergedRawReleases, related, ytmVisuals, appearances, appleCatalog] =
          await Promise.all([
            artistPromise,
            topTracksPromise,
            albumsPromise,
            this.get(`/artist/${encodeURIComponent(resolvedId)}/related?limit=10`, reqSig, 1200).catch(() => ({ data: [] })),
            ytmVisualsPromise,
            appearancesPromise,
            appleCatalogPromise,
          ]);

        const baseArtist = this.mapArtist(a);
        const targetArtistName = baseArtist.name || canonHint;
        const sourceIdSetStrict = new Set(sourceIds);
        const artist: ArtistSummary = {
          ...baseArtist,
          thumbnailUrl:
            sanitizeArtistImageUrl(ytmVisuals?.avatarUrl) ||
            baseArtist.thumbnailUrl,
          subscribersText: ytmVisuals?.listenersText || baseArtist.subscribersText,
        };

        // Strict Spotify/Apple-grade topSongs verification: only genuine studio credits by THIS artist
        const seenTopNormTitles = new Set<string>();
        const topSongs: Track[] = [];
        for (const tr of rawTopSongs) {
          const hay = `${tr.title} ${tr.album?.name ?? ''}`;
          if (LOW_QUALITY_COVER_RE.test(hay) && !LOW_QUALITY_COVER_RE.test(targetArtistName)) continue;
          const credited = tr.artists.some((ar) =>
            isStrictArtistMatch(ar.name, targetArtistName, ar.id, sourceIdSetStrict)
          );
          if (!credited) continue;
          const normTitle = normalizeReleaseTitle(tr.title);
          if (normTitle && seenTopNormTitles.has(normTitle)) continue;
          if (normTitle) seenTopNormTitles.add(normTitle);
          topSongs.push(tr);
        }
        if (topSongs.length < 3 && appleCatalog?.topSongs?.length) {
          for (const itTr of appleCatalog.topSongs) {
            const normTitle = normalizeReleaseTitle(itTr.title);
            if (!normTitle || seenTopNormTitles.has(normTitle)) continue;
            seenTopNormTitles.add(normTitle);
            topSongs.push(itTr);
            if (topSongs.length >= 25) break;
          }
        }

        const rawReleases = mergedRawReleases;
        const appleAlbumSet = appleCatalog?.verifiedAlbumTitles ?? new Set<string>();
        const appleSingleSet = appleCatalog?.verifiedSingleEpTitles ?? new Set<string>();
        const appleAllSet = new Set<string>([...appleAlbumSet, ...appleSingleSet]);
        const hasAppleCatalog = appleAllSet.size >= 3;
        const ytmAlbumSet = new Set(ytmVisuals?.ytmAlbumTitles ?? []);
        const ytmSingleSet = new Set(ytmVisuals?.ytmSingleOrEpTitles ?? []);
        const ytmAllSet = new Set<string>([...ytmAlbumSet, ...ytmSingleSet]);
        const hasYtmCatalog = ytmAllSet.size >= 2;
        const itunesTrackCountByTitle = appleCatalog?.albumTrackCounts ?? new Map<string, number>();
        const artistFans = Number(a?.nb_fan ?? 0);

        const matchesCatalogSet = (normTitle: string, set: Set<string>): boolean => {
          if (!normTitle) return false;
          if (set.has(normTitle)) return true;
          if (normTitle.length < 4) return false;
          for (const entry of set) {
            if (entry.length >= 4 && (entry.startsWith(normTitle) || normTitle.startsWith(entry))) {
              return true;
            }
          }
          return false;
        };

        const isReleaseJunk = (title: string, arName?: string): boolean => {
          const hay = `${title} ${arName ?? ''}`;
          if (/\b(?:various artists|varios artistas)\b/i.test(arName ?? '')) return true;
          if (LOW_QUALITY_COVER_RE.test(hay) && !LOW_QUALITY_COVER_RE.test(targetArtistName)) return true;
          return /\b(?:hits\s*20\d{2}|éxitos\s*20\d{2}|exitos\s*20\d{2}|summer\s*hits|lo\s*mejor\s*de|megamix|soundtrack\s*collection)\b/i.test(hay);
        };

        const keptByTitle = new Map<string, Json>();
        const recentCutoffMs = Date.now() - 30 * 86_400_000;
        for (const al of rawReleases) {
          const recType = String(al?.record_type ?? '').toLowerCase();
          if (recType === 'compile') continue;
          const relArName = typeof al?.artist?.name === 'string' ? al.artist.name.trim() : '';
          const relArId = al?.artist?.id ? String(al.artist.id).trim() : undefined;
          if (isReleaseJunk(String(al?.title ?? ''), relArName)) continue;
          if (
            (relArName || relArId) &&
            !isStrictArtistMatch(relArName || targetArtistName, targetArtistName, relArId, sourceIdSetStrict)
          ) {
            continue;
          }
          const normTitle = normalizeReleaseTitle(String(al?.title ?? ''));
          if (!normTitle) continue;
          const fans = Number(al?.fans ?? 0);
          const relDateStr = typeof al?.release_date === 'string' ? al.release_date.trim().slice(0, 10) : '';
          const relMs = /^\d{4}-\d{2}-\d{2}$/.test(relDateStr) ? Date.parse(`${relDateStr}T00:00:00Z`) : 0;
          const isRecentRelease = relMs > recentCutoffMs;

          // Primary: curated Apple Music homonym guard; Secondary fallback: YTMusic official discography when Apple unavailable
          if (hasAppleCatalog) {
            if (artistFans >= 5000 && !isRecentRelease && fans < 30 && !matchesCatalogSet(normTitle, appleAllSet)) {
              continue;
            }
          } else if (hasYtmCatalog) {
            const matchedYtm = matchesCatalogSet(normTitle, ytmAllSet);
            if (!matchedYtm) {
              if (isRecentRelease) {
                if (artistFans >= 1500 && fans === 0) continue;
              } else if (ytmVisuals?.ytmHasFullDiscography) {
                if (fans < 150) continue;
              } else if (artistFans >= 1500 && fans < 25) {
                continue;
              }
            }
          }

          const prev = keptByTitle.get(normTitle);
          if (!prev) {
            keptByTitle.set(normTitle, al);
          } else {
            const prevFans = Number(prev?.fans ?? 0);
            const prevDate = String(prev?.release_date ?? '');
            const nextDate = String(al?.release_date ?? '');
            if (fans > prevFans || (fans === prevFans && nextDate.localeCompare(prevDate) > 0)) {
              keptByTitle.set(normTitle, al);
            }
          }
        }

        const filteredReleases = Array.from(keptByTitle.values());
        const sortNewestFirst = (list: Json[]) =>
          [...list].sort((x, y) => {
            const dx = String(x.release_date ?? '');
            const dy = String(y.release_date ?? '');
            return dy.localeCompare(dx);
          });

        const isAlbumRelease = (al: Json): boolean => {
          const normTitle = normalizeReleaseTitle(String(al?.title ?? ''));
          const recType = String(al?.record_type ?? '').toLowerCase();
          if (hasAppleCatalog) {
            if (matchesCatalogSet(normTitle, appleAlbumSet)) return true;
            if (matchesCatalogSet(normTitle, appleSingleSet)) return false;
          } else if (hasYtmCatalog) {
            if (matchesCatalogSet(normTitle, ytmAlbumSet)) return true;
            if (matchesCatalogSet(normTitle, ytmSingleSet)) return false;
          }
          return recType !== 'single' && recType !== 'ep';
        };

        let albumsList = sortNewestFirst(
          filteredReleases.filter((al) => isAlbumRelease(al))
        ).map((al) => this.mapAlbum(al, a));

        const rawSinglesList = sortNewestFirst(
          filteredReleases.filter((al) => !isAlbumRelease(al))
        ).map((al) => this.mapAlbum(al, a));
        const trackPoolByAlbumId = new Map<string, Set<string>>();
        const trackPoolByAlbumTitle = new Map<string, Set<string>>();
        for (const tr of [...topSongs, ...appearances]) {
          const tKey = `${tr.id || ''}:${tr.title.trim().toLowerCase()}`;
          if (tr.album?.id) {
            const set = trackPoolByAlbumId.get(tr.album.id) ?? new Set<string>();
            set.add(tKey);
            trackPoolByAlbumId.set(tr.album.id, set);
          }
          if (tr.album?.name) {
            const normName = normalizeReleaseTitle(
              tr.album.name.replace(/\s*-\s*(?:single|ep)\s*$/i, '').trim()
            );
            if (normName) {
              const set = trackPoolByAlbumTitle.get(normName) ?? new Set<string>();
              set.add(tKey);
              trackPoolByAlbumTitle.set(normName, set);
            }
          }
        }

        const filteredSinglesBase = filterWaterfallAlbumSingles(albumsList, rawSinglesList).map((sg) => {
          const cleanTitle = normalizeReleaseTitle(
            sg.title.replace(/\s*-\s*(?:single|ep)\s*$/i, '').trim()
          );
          const poolCount = Math.max(
            trackPoolByAlbumId.get(sg.id)?.size ?? 0,
            trackPoolByAlbumTitle.get(cleanTitle)?.size ?? 0
          );
          const itCount = itunesTrackCountByTitle.get(cleanTitle) ?? 0;
          const bestCount = Math.max(sg.trackCount ?? 0, itCount, poolCount);
          return bestCount > 0 ? { ...sg, trackCount: bestCount } : sg;
        });

        const singlesNeedingTrackCount = filteredSinglesBase
          .filter((sg) => (!sg.trackCount || sg.trackCount <= 1) && sg.recordType !== 'ep' && !/\bep\b/i.test(sg.title))
          .slice(0, 24);
        const dzTrackCountByAlbumId = new Map<string, number>();
        if (singlesNeedingTrackCount.length > 0 && !reqSig?.aborted) {
          for (let i = 0; i < singlesNeedingTrackCount.length; i += 6) {
            if (reqSig?.aborted) break;
            const batch = singlesNeedingTrackCount.slice(i, i + 6);
            await Promise.allSettled(
              batch.map(async (sg) => {
                const cachedAlbum = this.albumDetailCache.peek(sg.id)?.value;
                if (cachedAlbum?.tracks?.length) {
                  dzTrackCountByAlbumId.set(sg.id, cachedAlbum.tracks.length);
                  return;
                }
                const alJson = await this.get(`/album/${encodeURIComponent(sg.id)}`, reqSig, 1200).catch(() => null);
                const nb = Number(alJson?.nb_tracks ?? alJson?.tracks?.data?.length ?? 0);
                if (Number.isFinite(nb) && nb > 0) {
                  dzTrackCountByAlbumId.set(sg.id, Math.round(nb));
                }
              })
            );
          }
        }

        let singlesList: AlbumSummary[] = filteredSinglesBase.map((sg) => {
          const dzCount = dzTrackCountByAlbumId.get(sg.id) ?? 0;
          const trackCount = Math.max(sg.trackCount ?? 0, dzCount) || undefined;
          const isEp =
            (typeof trackCount === 'number' && trackCount > 1) ||
            sg.recordType === 'ep' ||
            /\bep\b/i.test(sg.title);
          return {
            ...sg,
            ...(trackCount ? { trackCount } : {}),
            recordType: (isEp ? 'ep' : 'single') as AlbumSummary['recordType'],
          };
        });

        if (albumsList.length === 0 && singlesList.length === 0 && appleCatalog) {
          albumsList = appleCatalog.albums;
          singlesList = appleCatalog.singles;
        }

        const sanitizedBanner =
          sanitizeArtistImageUrl(ytmVisuals?.bannerUrl) ||
          sanitizeArtistImageUrl(ytmVisuals?.avatarUrl) ||
          sanitizeArtistImageUrl(a.picture_xl) ||
          artist.thumbnailUrl;

        return {
          artist,
          bannerUrl: sanitizedBanner || undefined,
          description: ytmVisuals?.bio || artist.subscribersText || '',
          topSongs,
          appearances,
          albums: albumsList,
          singles: singlesList,
          relatedArtists: (related?.data ?? []).map((r: Json) => this.mapArtist(r)),
        } as ArtistDetail;
      },
      {
        bypassInFlight: Boolean(signal),
        cacheResult: (val) =>
          Boolean(val?.artist?.name) &&
          (val.topSongs.length > 0 || val.albums.length > 0 || (val.singles?.length ?? 0) > 0),
      }
    );
  }

  public async album(id: string, signal?: AbortSignal): Promise<AlbumDetail> {
    return this.albumDetailCache.getOrLoad(
      id,
      async (isBg) => {
        const reqSig = isBg ? undefined : signal;
        const a = await this.get(`/album/${encodeURIComponent(id)}`, reqSig, 1400);
        let trackData: Json[] = a.tracks?.data ?? [];
        if (a.nb_tracks && trackData.length < Number(a.nb_tracks)) {
          const fullTracks = await this.get(
            `/album/${encodeURIComponent(id)}/tracks?limit=100`,
            reqSig,
            1300
          ).catch(() => null);
          if (Array.isArray(fullTracks?.data) && fullTracks.data.length > trackData.length) {
            trackData = fullTracks.data;
          }
        }
        const rawTracks = trackData.map((t: Json) => ({
          ...t,
          artist: t.artist ?? a.artist,
          album: t.album ?? a,
        }));
        const mappedInitial = rawTracks.map((t: Json) => this.mapTrack(t, a));
        const tracks = await this.enrichTracks(
          rawTracks,
          mappedInitial,
          30,
          reqSig,
          450,
          8,
          550
        );

        const buildDetail = (resolvedTracks: Track[]): AlbumDetail => {
          const mappedAlbum = this.mapAlbum(a);
          if (resolvedTracks.length >= 2) {
            const collabCounts = new Map<string, { ref: { id?: string; name: string }; count: number }>();
            for (const tr of resolvedTracks) {
              const seenInTrack = new Set<string>();
              for (const ar of tr.artists) {
                const norm = normalizeSearchStr(ar.name);
                if (!norm || seenInTrack.has(norm)) continue;
                seenInTrack.add(norm);
                const prev = collabCounts.get(norm);
                collabCounts.set(norm, { ref: prev?.ref ?? ar, count: (prev?.count ?? 0) + 1 });
              }
            }
            const threshold = Math.max(2, Math.ceil(resolvedTracks.length * 0.6));
            const existingNorms = new Set(mappedAlbum.artists.map((x) => normalizeSearchStr(x.name)));
            const promoted = [...mappedAlbum.artists];
            const candidates = Array.from(collabCounts.entries())
              .filter(([norm, info]) => info.count >= threshold && !existingNorms.has(norm))
              .sort((x, y) => y[1].count - x[1].count);
            for (const [norm, info] of candidates) {
              existingNorms.add(norm);
              promoted.push(info.ref);
            }
            mappedAlbum.artists = promoted;
          }
          return { album: mappedAlbum, tracks: resolvedTracks };
        };

        return buildDetail(tracks);
      },
      { bypassInFlight: Boolean(signal) }
    );
  }

  public async albumByQuery(title: string, artist?: string, signal?: AbortSignal): Promise<AlbumDetail | null> {
    const cleanTitle = title.trim();
    if (!cleanTitle) return null;
    const queries = Array.from(
      new Set([artist ? `${cleanTitle} ${artist}` : cleanTitle, cleanTitle].map((q) => q.trim()).filter(Boolean))
    );
    const cacheKey = normalizeSearchStr(queries[0]!);
    const cached = this.albumQueryCache.peek(cacheKey);
    if (cached) {
      if (cached.stale) {
        this.albumQueryCache.revalidate(cacheKey, async () => {
          const fresh = await this.albumByQueryUncached(queries, undefined);
          return fresh ?? cached.value;
        });
      }
      return cached.value;
    }
    const detail = await this.albumByQueryUncached(queries, signal);
    if (detail) {
      this.albumQueryCache.set(cacheKey, detail);
    }
    return detail;
  }

  private async albumByQueryUncached(queries: string[], signal?: AbortSignal): Promise<AlbumDetail | null> {
    // Fire query variants in parallel instead of sequential loop
    const responses = await Promise.all(
      queries.map((q) =>
        this.runTimedGet(`/search/album?q=${encodeURIComponent(q)}&limit=12`, 1100, signal)
      )
    );
    for (let i = 0; i < queries.length; i++) {
      const list: Json[] = responses[i]?.data ?? [];
      if (list.length === 0) continue;
      const scored = list
        .map((al) => ({
          al,
          score: scoreAlbumForQuery(this.mapAlbum(al), queries[i]!),
        }))
        .sort((a, b) => b.score - a.score);
      const best = scored[0]?.al;
      if (best?.id) {
        return this.album(String(best.id), signal);
      }
    }
    return null;
  }

  public async playlist(id: string, maxItems = 100, signal?: AbortSignal): Promise<PlaylistDetail> {
    const cleanId = id.replace(/^VL/, '');
    const cacheKey = `${cleanId}::${maxItems}`;
    return this.playlistDetailCache.getOrLoad(
      cacheKey,
      async (isBg) => {
        const reqSig = isBg ? undefined : signal;
        const p = await this.get(`/playlist/${encodeURIComponent(cleanId)}`, reqSig, 1400);
        const rawTracks = (p.tracks?.data ?? []).slice(0, maxItems);
        const tracks = await this.enrichTracks(
          rawTracks,
          rawTracks.map((t: Json) => this.mapTrack(t)),
          12,
          reqSig,
          400,
          6,
          450
        );
        return {
          playlist: this.mapPlaylist(p),
          tracks,
        } as PlaylistDetail;
      },
      { bypassInFlight: Boolean(signal) }
    );
  }

  public async related(trackId: string, signal?: AbortSignal): Promise<RelatedResult> {
    const raw = trackId.replace(DZ_PREFIX, '');
    return this.relatedCache.getOrLoad(
      raw,
      async (isBg) => {
        const reqSig = isBg ? undefined : signal;
        const t = await this.get(`/track/${encodeURIComponent(raw)}`, reqSig, 1200);
        const seedTrackId = toTrackId(raw);
        const seedArtistId = t?.artist?.id ? String(t.artist.id) : '';
        const seedArtistName = String(t?.artist?.name ?? '').trim();
        const seedAlbumId = t?.album?.id ? String(t.album.id) : '';

        const [relRes, radioRes, artistTopRes, albumRes, playlistSearchRes] = await Promise.allSettled([
          seedArtistId
            ? this.get(`/artist/${encodeURIComponent(seedArtistId)}/related?limit=10`, reqSig, 1100)
            : Promise.resolve({ data: [] }),
          seedArtistId
            ? this.get(`/artist/${encodeURIComponent(seedArtistId)}/radio?limit=25`, reqSig, 1100)
            : Promise.resolve({ data: [] }),
          seedArtistId
            ? this.get(`/artist/${encodeURIComponent(seedArtistId)}/top?limit=15`, reqSig, 1100)
            : Promise.resolve({ data: [] }),
          seedAlbumId
            ? this.get(`/album/${encodeURIComponent(seedAlbumId)}`, reqSig, 1100)
            : Promise.resolve(null),
          seedArtistName
            ? this.get(`/search/playlist?q=${encodeURIComponent(seedArtistName)}&limit=6`, reqSig, 1000)
            : Promise.resolve({ data: [] }),
        ]);

        const relArtistsRaw: Json[] =
          relRes.status === 'fulfilled' && Array.isArray(relRes.value?.data) ? relRes.value.data : [];
        const radioRaw: Json[] =
          radioRes.status === 'fulfilled' && Array.isArray(radioRes.value?.data)
            ? radioRes.value.data
            : [];
        const artistTopRaw: Json[] =
          artistTopRes.status === 'fulfilled' && Array.isArray(artistTopRes.value?.data)
            ? artistTopRes.value.data
            : [];
        const albumData: Json | null = albumRes.status === 'fulfilled' ? albumRes.value : null;
        const playlistsRaw: Json[] =
          playlistSearchRes.status === 'fulfilled' && Array.isArray(playlistSearchRes.value?.data)
            ? playlistSearchRes.value.data
            : [];

        const collabIds: string[] = [];
        const collabSet = new Set<string>();
        const addCollabId = (idVal: unknown) => {
          const idStr = idVal !== undefined && idVal !== null ? String(idVal).trim() : '';
          if (!idStr || idStr === seedArtistId || collabSet.has(idStr)) return;
          collabSet.add(idStr);
          collabIds.push(idStr);
        };

        if (Array.isArray(t?.contributors)) {
          for (const c of t.contributors) addCollabId(c?.id);
        }
        for (const topItem of artistTopRaw) {
          if (topItem?.artist?.id) addCollabId(topItem.artist.id);
          if (Array.isArray(topItem?.contributors)) {
            for (const c of topItem.contributors) addCollabId(c?.id);
          }
        }

        if (collabIds.length < 3) {
          const candidateNames: string[] = [
            ...parseFeaturedArtistsFromTitle(String(t?.title ?? '')),
            ...artistTopRaw.slice(0, 6).flatMap((x) => parseFeaturedArtistsFromTitle(String(x?.title ?? ''))),
          ].filter(
            (name, idx, arr) =>
              name.toLowerCase() !== seedArtistName.toLowerCase() &&
              arr.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === idx
          );
          if (candidateNames.length > 0) {
            const lookedUp = await Promise.allSettled(
              candidateNames.slice(0, 3).map((name) =>
                this.get(`/search/artist?q=${encodeURIComponent(name)}&limit=3`, reqSig, 850)
              )
            );
            for (let i = 0; i < lookedUp.length; i++) {
              const item = lookedUp[i];
              if (item?.status !== 'fulfilled') continue;
              const hits: Json[] = item.value?.data ?? [];
              const want = candidateNames[i]!.toLowerCase();
              const exact =
                hits.find((a) => String(a?.name ?? '').trim().toLowerCase() === want) ?? hits[0];
              if (exact?.id) addCollabId(exact.id);
            }
          }
        }

        const peerIdsToFetch = [
          ...collabIds.slice(0, 4),
          ...relArtistsRaw
            .map((a) => String(a?.id ?? '').trim())
            .filter((idStr) => idStr && idStr !== seedArtistId && !collabSet.has(idStr))
            .slice(0, 4),
        ];

        const scenePlaylists = playlistsRaw
          .filter((p) => {
            const n = Number(p?.nb_tracks ?? 0);
            return p?.id && n >= 5 && n <= 180;
          })
          .slice(0, 2);

        const [peerTopResponses, playlistResponses] = await Promise.all([
          Promise.allSettled(
            peerIdsToFetch.map((idStr) =>
              this.get(`/artist/${encodeURIComponent(idStr)}/top?limit=5`, reqSig, 950)
            )
          ),
          Promise.allSettled(
            scenePlaylists.map((p) =>
              this.get(`/playlist/${encodeURIComponent(String(p.id))}/tracks?limit=40`, reqSig, 950)
            )
          ),
        ]);

        const collabTracks: Track[] = [];
        const relArtistTracks: Track[] = [];
        peerTopResponses.forEach((res, idx) => {
          if (res.status !== 'fulfilled' || !Array.isArray(res.value?.data)) return;
          const mapped = res.value.data.map((x: Json) => this.mapTrack(x));
          if (idx < collabIds.slice(0, 4).length) {
            collabTracks.push(...mapped);
          } else {
            relArtistTracks.push(...mapped);
          }
        });

        const playlistSceneTracks: Track[] = [];
        playlistResponses.forEach((res, idx) => {
          if (res.status !== 'fulfilled' || !Array.isArray(res.value?.data)) return;
          const rawItems: Json[] = res.value.data;
          const plTitle = String(scenePlaylists[idx]?.title ?? '').toLowerCase();
          const seedLower = seedArtistName.toLowerCase();
          const containsSeed =
            (seedLower.length >= 3 && plTitle.includes(seedLower)) ||
            rawItems.some(
              (item) =>
                (seedArtistId && String(item?.artist?.id ?? '') === seedArtistId) ||
                (seedLower && String(item?.artist?.name ?? '').toLowerCase() === seedLower)
            );
          if (!containsSeed) return;
          playlistSceneTracks.push(...rawItems.map((x: Json) => this.mapTrack(x)));
        });

        const radioTracks = radioRaw.map((x: Json) => this.mapTrack(x));
        const seedOtherTracks = artistTopRaw
          .map((x: Json) => this.mapTrack(x))
          .filter((tr) => !seedAlbumId || tr.album?.id !== seedAlbumId);

        const preCount =
          collabTracks.length +
          relArtistTracks.length +
          playlistSceneTracks.length +
          radioTracks.length +
          seedOtherTracks.length;
        const genreTracks: Track[] = [];
        const genreId = Number(albumData?.genres?.data?.[0]?.id ?? albumData?.genre_id ?? -1);
        if (preCount < 8 && Number.isFinite(genreId) && genreId > 0) {
          const genreRes = await this.get(`/chart/${genreId}/tracks?limit=15`, reqSig, 950).catch(() => ({
            data: [],
          }));
          if (Array.isArray(genreRes?.data)) {
            genreTracks.push(...genreRes.data.map((x: Json) => this.mapTrack(x)));
          }
        }

        const pools: Track[][] = [
          collabTracks,
          playlistSceneTracks,
          relArtistTracks,
          radioTracks,
          seedOtherTracks,
          genreTracks,
        ];
        const cursors = pools.map(() => 0);
        const seenIds = new Set<string>([seedTrackId]);
        const seenTitleArtist = new Set<string>();
        if (t?.title && seedArtistName) {
          seenTitleArtist.add(
            `${String(t.title).trim().toLowerCase()}::${seedArtistName.toLowerCase()}`
          );
        }
        const artistCounts = new Map<string, number>();
        const mixed: Track[] = [];

        let progressed = true;
        while (mixed.length < 30 && progressed) {
          progressed = false;
          for (let pIdx = 0; pIdx < pools.length && mixed.length < 30; pIdx++) {
            const pool = pools[pIdx]!;
            while (cursors[pIdx]! < pool.length) {
              const cand = pool[cursors[pIdx]!]!;
              cursors[pIdx]!++;
              if (!cand?.id || seenIds.has(cand.id)) continue;
              const primaryArtist = (cand.artists[0]?.name ?? '').trim().toLowerCase();
              const normKey = `${cand.title.trim().toLowerCase()}::${primaryArtist}`;
              if (seenTitleArtist.has(normKey)) continue;
              const aCount = artistCounts.get(primaryArtist) ?? 0;
              const maxForArtist =
                seedArtistName && primaryArtist === seedArtistName.toLowerCase() ? 3 : 2;
              if (primaryArtist && aCount >= maxForArtist) continue;
              seenIds.add(cand.id);
              seenTitleArtist.add(normKey);
              if (primaryArtist) artistCounts.set(primaryArtist, aCount + 1);
              mixed.push(cand);
              progressed = true;
              break;
            }
          }
        }

        return {
          tracks: mixed,
          artists: relArtistsRaw.map((r: Json) => this.mapArtist(r)),
          playlists: [],
        } as RelatedResult;
      },
      { bypassInFlight: Boolean(signal) }
    );
  }

  public async track(trackId: string, signal?: AbortSignal): Promise<Track> {
    const t = await this.get(`/track/${encodeURIComponent(trackId.replace(DZ_PREFIX, ''))}`, signal);
    return this.mapTrack(t);
  }

  public async getTrack(trackId: string, signal?: AbortSignal): Promise<Track | null> {
    try {
      return await this.track(trackId, signal);
    } catch {
      return null;
    }
  }

  private async fetchYouTubeTrackCredits(
    title: string,
    artist?: string,
    signal?: AbortSignal
  ): Promise<ParsedYouTubeCredits | null> {
    const cleanTitle = title.trim();
    if (!cleanTitle) return null;

    const postWithTimeout = async (url: string, bodyObj: Record<string, unknown>, timeoutMs = 1800) => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      const onOuterAbort = () => controller?.abort();
      signal?.addEventListener('abort', onOuterAbort, { once: true });
      try {
        const res = await this.fetchFn(url, {
          method: 'POST',
          headers: url.includes('music.youtube.com')
            ? buildYtmRequestHeaders()
            : { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyObj),
          signal: controller?.signal ?? signal,
        });
        if (!res.ok) return null;
        return (await res.json()) as Json;
      } catch {
        return null;
      } finally {
        if (timer) clearTimeout(timer);
        signal?.removeEventListener('abort', onOuterAbort);
      }
    };

    try {
      const primaryArtist = (artist ?? '').split(',')[0]?.trim() ?? '';
      const q = primaryArtist ? `${primaryArtist} ${cleanTitle}` : cleanTitle;
      const searchJson = await postWithTimeout(
        'https://music.youtube.com/youtubei/v1/search?prettyPrint=false',
        {
          context: { client: YTM_WEB_REMIX_CLIENT },
          query: q,
          params: 'EgWKAQIIAWoMEAMQBBAJEAoQBRAV',
        },
        1800
      );
      if (!searchJson) return null;

      const items = collectObjectsByKey(searchJson, 'musicResponsiveListItemRenderer', [], 0, 20);
      const wantTitleNorm = normalizeSearchStr(cleanTitle);
      const wantArtistNorm = normalizeSearchStr(primaryArtist);

      let chosenVideoId = '';
      let bestCandidateScore = -1;
      for (const item of items) {
        const vid = String(
          item?.playlistItemData?.videoId ??
            item?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ??
            ''
        ).trim();
        if (!vid || !/^[a-zA-Z0-9_-]{11}$/.test(vid)) continue;
        const tText = normalizeSearchStr(
          readRunsText(item?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text)
        );
        const subText = normalizeSearchStr(
          readRunsText(item?.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text)
        );
        let sc = 0;
        if (tText === wantTitleNorm) sc += 100;
        else if (wantTitleNorm && (tText.includes(wantTitleNorm) || wantTitleNorm.includes(tText))) sc += 50;
        if (wantArtistNorm && subText.includes(wantArtistNorm)) sc += 60;
        if (sc > bestCandidateScore) {
          bestCandidateScore = sc;
          chosenVideoId = vid;
        }
      }

      if (!chosenVideoId) {
        const m = JSON.stringify(searchJson).match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
        chosenVideoId = m?.[1] ?? '';
      }
      if (!chosenVideoId) return null;

      const playerJson = await postWithTimeout(
        'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
        {
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: '2.20250310.01.00',
              hl: 'en',
              gl: 'US',
            },
          },
          videoId: chosenVideoId,
        },
        1800
      );
      const desc = String(playerJson?.videoDetails?.shortDescription ?? '');
      if (!desc) return null;
      return parseYouTubeDescriptionCredits(desc);
    } catch {
      return null;
    }
  }

  /** Fetches rich song credits (performers with roles, producers, composers, lyricists, engineers, label, ISRC, release date). */
  public async trackCredits(
    trackId: string,
    hint?: { title?: string; artist?: string },
    signal?: AbortSignal
  ): Promise<TrackCredits | null> {
    const cacheKey = `${trackId}::${hint?.title ?? ''}::${hint?.artist ?? ''}`;
    const hit = this.creditsCache.get(cacheKey);
    if (hit && Date.now() - hit.at < 30 * 60_000) return hit.credits;

    const deezerTask = (async () => {
      let rawTrack: Json | null = null;
      try {
        if (isDeezerTrackId(trackId) || /^\d+$/.test(trackId)) {
          rawTrack = await this.get(
            `/track/${encodeURIComponent(trackId.replace(DZ_PREFIX, ''))}`,
            signal
          );
        } else if (hint?.title) {
          const q = `${hint.title} ${hint.artist ?? ''}`.trim();
          const sr = await this.get(`/search/track?q=${encodeURIComponent(q)}&limit=5`, signal);
          const list = Array.isArray(sr?.data) ? (sr.data as Json[]) : [];
          const normReqTitle = normalizeSearchStr(hint.title);
          const best =
            list.find((item) => normalizeSearchStr(String(item?.title ?? '')) === normReqTitle) ??
            list[0];
          if (best?.id) {
            rawTrack = await this.get(`/track/${encodeURIComponent(String(best.id))}`, signal);
          }
        }
      } catch {
        rawTrack = null;
      }

      let rawAlbum: Json | null = null;
      if (rawTrack?.album?.id) {
        rawAlbum = await this.get(
          `/album/${encodeURIComponent(String(rawTrack.album.id))}`,
          signal
        ).catch(() => null);
      }
      return { rawTrack, rawAlbum };
    })();

    const ytHintTitle = hint?.title?.trim() ?? '';
    const ytTask = ytHintTitle
      ? this.fetchYouTubeTrackCredits(ytHintTitle, hint?.artist, signal).catch(() => null)
      : deezerTask.then(({ rawTrack }) =>
          rawTrack?.title
            ? this.fetchYouTubeTrackCredits(
                String(rawTrack.title),
                String(rawTrack.artist?.name ?? ''),
                signal
              ).catch(() => null)
            : null
        );

    const [{ rawTrack, rawAlbum }, ytCredits] = await Promise.all([deezerTask, ytTask]);

    if (!rawTrack && !hint?.title && !ytCredits) return null;

    const performers: TrackCreditPerson[] = [];
    const seenPerformers = new Set<string>();
    const pushPerformer = (nameVal: unknown, roleVal: unknown, idVal?: unknown) => {
      const name = typeof nameVal === 'string' ? nameVal.trim() : '';
      if (!name) return;
      const key = normalizeSearchStr(name);
      if (!key || seenPerformers.has(key)) return;
      seenPerformers.add(key);
      const rawRole = typeof roleVal === 'string' ? roleVal.trim() : '';
      const role =
        !rawRole || /^main$/i.test(rawRole)
          ? 'Artista principal'
          : /^featured?$/i.test(rawRole)
            ? 'Artista invitado'
            : rawRole;
      const id =
        idVal !== undefined && idVal !== null && String(idVal).trim()
          ? String(idVal).trim()
          : undefined;
      performers.push({ name, role, ...(id ? { id } : {}) });
    };

    if (rawTrack?.artist) {
      pushPerformer(rawTrack.artist.name, 'Artista principal', rawTrack.artist.id);
    }
    if (Array.isArray(rawTrack?.contributors)) {
      for (const c of rawTrack.contributors) {
        if (c) pushPerformer(c.name, c.role, c.id);
      }
    }
    const titleStr = String(rawTrack?.title ?? hint?.title ?? 'Pista');
    for (const feat of parseFeaturedArtistsFromTitle(titleStr)) {
      pushPerformer(feat, 'Artista invitado');
    }
    if (ytCredits) {
      for (const yp of ytCredits.performers) {
        pushPerformer(yp.name, yp.role);
      }
    }
    if (performers.length === 0 && hint?.artist) {
      for (const part of hint.artist.split(/\s*(?:,|&)\s*/)) {
        if (part.trim()) pushPerformer(part.trim(), 'Artista principal');
      }
    }

    const composers: string[] = [];
    const lyricists: string[] = [];
    const producers: string[] = [];
    const engineers: string[] = [];
    const seenComposers = new Set<string>();
    const seenLyricists = new Set<string>();
    const seenProducers = new Set<string>();
    const seenEngineers = new Set<string>();
    const pushUnique = (list: string[], seen: Set<string>, nameVal: string) => {
      const clean = nameVal.trim();
      if (!clean) return;
      const k = normalizeSearchStr(clean);
      if (!k || seen.has(k)) return;
      seen.add(k);
      list.push(clean);
    };

    if (ytCredits) {
      for (const p of ytCredits.producers) pushUnique(producers, seenProducers, p);
      for (const c of ytCredits.composers) pushUnique(composers, seenComposers, c);
      for (const l of ytCredits.lyricists) pushUnique(lyricists, seenLyricists, l);
      for (const e of ytCredits.engineers) pushUnique(engineers, seenEngineers, e);
    }

    const isrc = typeof rawTrack?.isrc === 'string' && rawTrack.isrc.trim() ? rawTrack.isrc.trim() : undefined;

    // Optional MusicBrainz lookup by ISRC to enrich or fill composer / lyricist / producer / engineer credits
    if (isrc) {
      const mbCtrl = new AbortController();
      const mbTimer = setTimeout(() => mbCtrl.abort(), 1800);
      try {
        const mbHeaders = {
          Accept: 'application/json',
          'User-Agent': 'pMusic/0.18.5 (https://pmusic.app)',
        };
        const searchRes = await this.fetchFn(
          `https://musicbrainz.org/ws/2/recording?query=isrc:${encodeURIComponent(isrc)}&fmt=json`,
          { headers: mbHeaders, signal: mbCtrl.signal }
        );
        if (searchRes.ok) {
          const mbJson = (await searchRes.json()) as { recordings?: Array<{ id?: string }> };
          const recId = mbJson?.recordings?.[0]?.id;
          if (recId) {
            const relRes = await this.fetchFn(
              `https://musicbrainz.org/ws/2/recording/${encodeURIComponent(recId)}?inc=artist-rels+work-rels+work-level-rels&fmt=json`,
              { headers: mbHeaders, signal: mbCtrl.signal }
            );
            if (relRes.ok) {
              const relData = (await relRes.json()) as { relations?: Array<Record<string, any>> };
              const visitRelations = (rels: Array<Record<string, any>> | undefined) => {
                if (!Array.isArray(rels)) return;
                for (const rel of rels) {
                  const type = String(rel?.type ?? '').toLowerCase();
                  const arName = String(rel?.artist?.name ?? '').trim();
                  if (arName) {
                    if (/composer|arranger/.test(type)) {
                      pushUnique(composers, seenComposers, arName);
                    } else if (/lyricist|author|writer/.test(type)) {
                      pushUnique(lyricists, seenLyricists, arName);
                    } else if (/producer/.test(type)) {
                      pushUnique(producers, seenProducers, arName);
                    } else if (/mix|mastering|engineer|programming|recording/.test(type)) {
                      pushUnique(engineers, seenEngineers, arName);
                    }
                  }
                  if (Array.isArray(rel?.work?.relations)) {
                    visitRelations(rel.work.relations);
                  }
                }
              };
              visitRelations(relData.relations);
            }
          }
        }
      } catch {
        // MusicBrainz is best-effort only; never fail credits endpoint
      } finally {
        clearTimeout(mbTimer);
      }
    }

    const writers: string[] = [];
    const seenWriters = new Set<string>();
    for (const c of composers) pushUnique(writers, seenWriters, c);
    for (const l of lyricists) pushUnique(writers, seenWriters, l);

    const labelStr =
      ytCredits?.label ||
      (typeof rawAlbum?.label === 'string' && rawAlbum.label.trim()
        ? rawAlbum.label.trim()
        : undefined);
    const releaseDate =
      typeof rawTrack?.release_date === 'string' && rawTrack.release_date.trim()
        ? rawTrack.release_date.trim()
        : typeof rawAlbum?.release_date === 'string' && rawAlbum.release_date.trim()
          ? rawAlbum.release_date.trim()
          : ytCredits?.releaseDate;
    const bpmVal =
      typeof rawTrack?.bpm === 'number' && Number.isFinite(rawTrack.bpm) && rawTrack.bpm > 0
        ? Math.round(rawTrack.bpm)
        : undefined;

    const sources: string[] = [];
    if (rawTrack) sources.push('deezer');
    if (ytCredits) sources.push('youtube');
    if (isrc && (composers.length || lyricists.length || producers.length)) {
      sources.push('musicbrainz');
    }

    const credits: TrackCredits = {
      trackId,
      title: titleStr,
      performers,
      writers,
      producers,
      ...(composers.length > 0 ? { composers } : {}),
      ...(lyricists.length > 0 ? { lyricists } : {}),
      ...(engineers.length > 0 ? { engineers } : {}),
      ...(ytCredits?.distributor ? { distributor: ytCredits.distributor } : {}),
      ...(labelStr ? { label: labelStr } : {}),
      source: labelStr ?? 'Catálogo pMusic',
      ...(rawTrack?.album?.title ? { albumTitle: String(rawTrack.album.title) } : {}),
      ...(releaseDate ? { releaseDate } : {}),
      ...(isrc ? { isrc } : {}),
      ...(bpmVal ? { bpm: bpmVal } : {}),
      explicit: Boolean(rawTrack?.explicit_lyrics),
      fetchedFrom: sources.join('+') || 'metadata',
    };

    this.creditsCache.set(cacheKey, { at: Date.now(), credits });
    if (this.creditsCache.size > 40) {
      this.creditsCache.delete(this.creditsCache.keys().next().value as string);
    }
    return credits;
  }

  /** Fragmento de 30 s (siempre disponible) usado como último recurso. */
  public async previewUrl(trackId: string, signal?: AbortSignal): Promise<string | null> {
    const raw = trackId.replace(DZ_PREFIX, '');
    // Sin caché: las URLs de preview caducan.
    const res = await this.fetchFn(`${API}/track/${encodeURIComponent(raw)}`, { signal });
    const t = (await res.json()) as Json;
    return t?.preview || null;
  }
}
