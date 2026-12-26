import {
  AFFINITY_HALF_LIFE_DAYS,
  AFFINITY_SCORE_MAX,
  AFFINITY_SCORE_MIN,
  DEFAULT_SPANISH_URBAN_SEEDS,
  SIGNAL_WEIGHTS,
  clampAffinityScore,
  computeDecayedScore,
  normalizeArtistKey,
  normalizeSearchText,
  type AlbumSummary,
  type ArtistAffinityRecord,
  type ArtistSummary,
  type AutocompleteSuggestion,
  type ExternalReleaseCandidate,
  type FavoriteArtistRecord,
  type HomeEditorialMix,
  type HomeEditorialShelf,
  type IMusicProvider,
  type IRecommendationEngine,
  type ImplicitSignalType,
  type PlayHistoryRecord,
  type RecommendationRerankOptions,
  type RecommendationSignalMeta,
  type SearchResultBundle,
  type SeedArtistConfig,
  type TopResultMatch,
  type Track,
} from '@pmusic/core';

export interface RecommendationStorageAdapter {
  loadAffinities(): Promise<ArtistAffinityRecord[]>;
  saveAffinities(records: ArtistAffinityRecord[]): Promise<void>;
  loadHistory(): Promise<PlayHistoryRecord[]>;
  saveHistory(records: PlayHistoryRecord[]): Promise<void>;
  loadSeeds?(): Promise<SeedArtistConfig[] | null>;
  saveSeeds?(seeds: SeedArtistConfig[]): Promise<void>;
}

export interface RecommendationEngineOptions {
  musicProvider?: Pick<IMusicProvider, 'search' | 'getHomeFeed' | 'getUpNext' | 'getRelated'> &
    Partial<Pick<IMusicProvider, 'getArtist' | 'getAlbum' | 'getReleaseRadar'>>;
  storage?: RecommendationStorageAdapter;
  initialSeeds?: readonly SeedArtistConfig[];
  initialHistory?: readonly PlayHistoryRecord[];
  onAffinityUpdated?: (record: ArtistAffinityRecord) => void;
  onHistoryRecorded?: (record: PlayHistoryRecord) => void;
}

const MIX_PALETTES = [
  '#BF5AF2',
  '#0A84FF',
  '#30D158',
  '#FF9F0A',
  '#FF375F',
  '#5E5CE6',
] as const;

const SPANISH_ACCENT_RE = /[áéíóúüñ¿¡]/i;
const SPANISH_TITLE_WORDS = new Set([
  'de', 'del', 'la', 'las', 'el', 'los', 'en', 'con', 'por', 'para', 'que', 'te', 'me',
  'se', 'mi', 'tu', 'su', 'nos', 'yo', 'un', 'una', 'no', 'si', 'mas', 'como', 'cuando',
  'donde', 'noche', 'noches', 'amor', 'vida', 'dios', 'muevo', 'calle', 'corazon', 'fuego',
  'luna', 'sol', 'mar', 'besos', 'besame', 'ojos', 'boca', 'solo', 'sola', 'nada', 'todo',
  'siempre', 'nunca', 'ahora', 'manana', 'ayer', 'bueno', 'malo', 'diabla', 'normal',
  'invierno', 'contigo', 'sumisa', 'sordo', 'resaca', 'aire', 'cayetano', 'cangrinaje',
  'monaco', 'perro', 'negro', 'nuevayol', 'bala', 'lleve', 'volando', 'dime', 'quiero',
  'sabe', 'pasar', 'gente', 'mira', 'toma', 'dale', 'va', 'voy', 'soy', 'eres', 'pobre',
  'rico', 'oro', 'plata', 'cielo', 'infierno', 'alma', 'mente', 'cuerpo', 'lado', 'verano',
]);
const KNOWN_ES_SCENE_ARTISTS = new Set([
  'cruz cafune', 'la pantera', 'bad bunny', 'quevedo', 'saiko', 'morad', 'rels b',
  'dellafuente', 'feid', 'lucho rk', 'abhir hathi', 'bejo', 'juseph', 'd valentino',
  'dvalentino', 'mvrk', 'came beats', 'bluu', 'sneaky wh', 'beny jr', 'bb trickz',
  'rusowsky', 'judeline', 'ralphie choo', 'rvfv', 'omar montes', 'kidd keo', 'recycled j',
  'kable', 'pablete', 'gonzalo moreno', 'miky woodz', 'eladio carrion', 'myke towers',
  'rauw alejandro', 'rosalia', 'ctangana', 'c tangana', 'alizzz', 'natos y waor', 'ayax',
  'kaze', 'hard gz', 'delao', 'delaossa', 'hoke', 'ill pekeño', 'ill pequeno', 'ergo pro',
  'disobey', 'yung beef', 'sticky ma', 'rojuu', 'maikel delacalle',
  'anuel aa', 'jhayco', 'jhay cortez', 'nicki nicole', 'lia kali', 'la zowi', 'kapo',
  'dei v', 'gonzy', 'sech', 'bad gyal', 'omar courtz', 'jc reyes', 'mora', 'clarent',
  'ryan castro', 'j balvin', 'sfdk', 'nemzzz', 'alvaro diaz', 'tini', 'duki', 'ysy a',
  'emilia', 'young miko', 'bryant myers', 'ozuna', 'arcangel', 'el alfa', 'tokischa',
  'trueno', 'tiago pzk', 'lit killah', 'khea', 'bizarrap', 'tainy', 'kidd voodoo',
  'soge culebra', 'raul clyde', 'kristina', 'ptazeta', 'lola indigo', 'aitana',
  'sen senra', 'ca7riel', 'paco amoroso', 'milo j', 'blessd', 'karol g',
  'anmi', 'cris mj', 'floyymenor', 'yan block', 'yandel', 'chencho corleone',
  'ovy on the drums', 'sky rompiendo', 'tito double p', 'peso pluma', 'junior h',
  'natanael cano', 'fuerza regida', 'darell', 'noriel', 'brytiago', 'juhn', 'lunay',
  'lenny tavarez', 'justin quiles', 'dalex', 'boza', 'beele', 'manuel turizo',
  'danny ocean', 'rusherking', 'bhavi', 'cro', 'c r o', 'neo pistea', 'dillom', 'wos',
  'paulo londra', 'maria becerra', 'cazzu', 'nathy peluso', 'villano antillano',
  '8belial', 'hades66', 'roa', 'latin mafia', 'al safir', 'el bobe', 'cyril kamer',
  'camin', 'pimp flaco', 'kinder malo',
]);

function stripTitleEditionSuffix(title: string): string {
  return title
    .replace(/\s*\([^)]*(?:feat\.?|ft\.?|with|official|video|audio|visualizer|lyric|en vivo|live|remix|version|versión|prod\.?)[^)]*\)/gi, '')
    .replace(/\s*\[[^\]]*(?:feat\.?|ft\.?|with|official|video|audio|visualizer|lyric|en vivo|live|remix|version|versión|prod\.?)[^\]]*\]/gi, '')
    .replace(/\s*-\s*(?:single|ep|official\s+(?:video|audio)|video\s+oficial|visualizer|lyric\s+video|remix)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function collapseNormalized(input: string): string {
  return normalizeSearchText(input).replace(/[^a-z0-9]+/g, '');
}

function hashString32(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const arr = [...items];
  let state = hashString32(seed) || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

export function getDailyMixDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes the weekly release-radar cycle key updating every Thursday at 12:00 local time.
 */
export function getThursdayNoonCycleKey(now: Date = new Date()): string {
  const cursor = new Date(now.getTime());
  const day = cursor.getDay(); // 0=Sun ... 4=Thu ... 6=Sat
  let daysSinceThu = (day - 4 + 7) % 7;
  if (daysSinceThu === 0 && cursor.getHours() < 12) {
    daysSinceThu = 7;
  }
  cursor.setDate(cursor.getDate() - daysSinceThu);
  cursor.setHours(12, 0, 0, 0);
  return `${getDailyMixDateKey(cursor)}-T12`;
}

const SPANISH_SHORT_MONTHS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

export interface MondayWeekWindow {
  startIso: string;
  endIso: string;
  prevStartIso: string;
  prevEndIso: string;
  weekKey: string;
  rangeLabel: string;
}

/**
 * Computes the current Monday-to-Monday release window [startIso, endIso) in local time.
 */
export function getMondayWeekWindow(now: Date = new Date()): MondayWeekWindow {
  const daysSinceMonday = (now.getDay() + 6) % 7; // Mon=0, Tue=1 ... Sun=6
  const start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysSinceMonday,
    0,
    0,
    0,
    0
  );
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7, 0, 0, 0, 0);
  const prevStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7, 0, 0, 0, 0);
  const startIso = getDailyMixDateKey(start);
  const endIso = getDailyMixDateKey(end);
  const prevStartIso = getDailyMixDateKey(prevStart);
  const rangeLabel = `${start.getDate()} ${SPANISH_SHORT_MONTHS[start.getMonth()]} – ${end.getDate()} ${SPANISH_SHORT_MONTHS[end.getMonth()]}`;
  return {
    startIso,
    endIso,
    prevStartIso,
    prevEndIso: startIso,
    weekKey: startIso,
    rangeLabel,
  };
}

export interface RollingDaysWindow {
  startIso: string;
  endIso: string;
  days: number;
  dayKey: string;
  rangeLabel: string;
}

/**
 * Returns a rolling [today - days, tomorrow) YYYY-MM-DD window inclusive of today,
 * updating daily so releases and collaborations within the last N days appear immediately.
 */
export function getRollingDaysWindow(
  now: Date = new Date(),
  days = 10
): RollingDaysWindow {
  const safeDays = Math.max(1, Math.round(days));
  const start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - safeDays,
    0,
    0,
    0,
    0
  );
  const end = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0
  );
  const startIso = getDailyMixDateKey(start);
  const endIso = getDailyMixDateKey(end);
  const dayKey = getDailyMixDateKey(now);
  const rangeLabel = `${start.getDate()} ${SPANISH_SHORT_MONTHS[start.getMonth()]} – Hoy`;
  return {
    startIso,
    endIso,
    days: safeDays,
    dayKey,
    rangeLabel,
  };
}

/**
 * Strict check that a YYYY-MM-DD releaseDate lies inside [startIso, endIso).
 */
export function isReleaseDateInWindow(
  releaseDate: string | undefined,
  startIso: string,
  endIso: string
): boolean {
  if (!releaseDate || typeof releaseDate !== 'string') return false;
  const iso = releaseDate.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  return iso >= startIso && iso < endIso;
}

function isSameArtistAlias(normA: string, normB: string): boolean {
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  if (
    (normA === 'cruz cafune' || normA === 'cruzzi') &&
    (normB === 'cruz cafune' || normB === 'cruzzi')
  ) {
    return true;
  }
  return false;
}

const SYNTHETIC_TRACK_ID_SET = new Set([
  'cc_me_muevo_01',
  'cc_cangrinaje_02',
  'cc_dios_1_03',
  'lp_cayetano_04',
  'lp_una_bala_05',
  'bb_monaco_06',
  'bb_perro_negro_07',
  'qv_columbia_08',
  'sk_supernova_09',
  'mr_pelele_10',
  'df_consentia_11',
  'rb_a_mi_12',
]);

function isBrokenOrSyntheticTrack(t: Track | undefined | null): boolean {
  if (!t || !t.id || !t.title) return true;
  if (SYNTHETIC_TRACK_ID_SET.has(t.id)) return true;
  const thumb = t.thumbnailUrl ?? '';
  if (thumb.includes('unsplash.com')) return true;
  return false;
}

function scoreSpanishTitleCues(title: string): number {
  if (/[šŠčČžŽćĆđĐłŁøØß]/.test(title)) return 0;
  let score = 0;
  const hasEsAccent = SPANISH_ACCENT_RE.test(title);
  if (hasEsAccent) score += 28;
  const words = tokenizeNormalized(title);
  const hitWords = words.filter((w) => SPANISH_TITLE_WORDS.has(w));
  const hasLongEsWord = hitWords.some((w) => w.length >= 4);
  if (hasEsAccent || hasLongEsWord || hitWords.length >= 2) {
    score += Math.min(48, hitWords.length * 16);
  }
  return score;
}

function tokenizeNormalized(input: string): string[] {
  const clean = normalizeSearchText(input)
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean ? clean.split(' ') : [];
}

export interface SearchPersonalSignals {
  likedTrackIds?: ReadonlySet<string>;
  playCountsByTrackId?: ReadonlyMap<string, number>;
  recentSearchQueries?: readonly string[];
  recentTrackIds?: ReadonlySet<string>;
  favoriteArtistKeys?: ReadonlySet<string>;
  personalTracks?: readonly Track[];
}

export function computeBoundedEditDistance(a: string, b: string, maxDist = 2): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  if (m === 0) return n <= maxDist ? n : maxDist + 1;
  if (n === 0) return m <= maxDist ? m : maxDist + 1;

  // Check single adjacent transposition quickly when lengths match
  if (m === n) {
    let diffs = 0;
    let firstDiff = -1;
    let secondDiff = -1;
    for (let i = 0; i < m; i++) {
      if (a[i] !== b[i]) {
        diffs++;
        if (firstDiff === -1) firstDiff = i;
        else if (secondDiff === -1) secondDiff = i;
      }
    }
    if (
      diffs === 2 &&
      secondDiff === firstDiff + 1 &&
      a[firstDiff] === b[secondDiff] &&
      a[secondDiff] === b[firstDiff]
    ) {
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

export function scoreFuzzyTokenMatch(
  queryToken: string,
  targetWords: ReadonlySet<string>,
  targetNorm: string
): number {
  if (!queryToken) return 0;
  if (targetWords.has(queryToken)) return 1.0;

  let best = 0;
  for (const w of targetWords) {
    if (!w) continue;
    if (queryToken.length >= 2 && w.startsWith(queryToken)) {
      best = Math.max(best, 0.85);
      continue;
    }
    if (queryToken.length >= 4 && Math.abs(w.length - queryToken.length) <= 2) {
      const maxDist = queryToken.length >= 7 ? 2 : 1;
      const dist = computeBoundedEditDistance(queryToken, w, maxDist);
      if (dist === 1) best = Math.max(best, 0.68);
      else if (dist === 2 && queryToken.length >= 7) best = Math.max(best, 0.42);
    }
  }
  if (best === 0 && queryToken.length >= 3 && targetNorm.includes(queryToken)) {
    best = 0.55;
  }
  return best;
}

const QUERY_CONNECTOR_STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'de', 'del', 'al', 'en', 'y', 'e', 'o', 'a',
  'un', 'una', 'unos', 'unas', 'con', 'por', 'para', 'the', 'of', 'and',
  'to', 'in', 'by', 'ft', 'feat', 'featuring',
]);

const LEADING_ARTICLE_RE = /^(?:un|una|unos|unas|el|la|los|las|the|a|an)\s+/i;

function stripLeadingArticle(normStr: string): string {
  const stripped = normStr.replace(LEADING_ARTICLE_RE, '').trim();
  return stripped.length >= 2 ? stripped : normStr;
}

function scoreTrackPopularityBoost(track: Track): number {
  const pop = track.popularity;
  if (typeof pop !== 'number' || !Number.isFinite(pop) || pop <= 0) return 0;
  const norm = Math.min(1, pop / 1_000_000);
  return Math.round(Math.pow(norm, 0.72) * 215);
}

const LOW_QUALITY_VERSION_RE =
  /\b(karaoke|tribute|tributo|cover\s+version|cover\s+of|covers?\s+vol|piano\s+cover|lullaby|8-?bit|ringtone|music\s+box|made\s+famous\s+by|originally\s+performed\s+by|in\s+the\s+style\s+of|homenaje\s+a|m[uú]sica\s+variada\s+rom[aá]ntica|pop\s+rock\s+espa[ñn]ol\s+de\s+los|sweet\s+little\s+band|rockabye\s+baby|vitamin\s+string|twinkle\s+twinkle|parodia|parody|reacci[oó]n|reaction|modo\s+letra)\b|\(\s*cover\b|\[\s*cover\b/i;

const UNREQUESTED_ALT_VERSION_RE =
  /\b(live|en\s+vivo|en\s+directo|directo|en\s+concierto|concierto|ac[uú]stic[oa]|acoustic|unplugged|versi[oó]n\s+cumbia|cumbia|salsa|bachata|mariachi|banda|llanera|hardstyle|techno|tabata|sped\s+up|slowed|nightcore|8d|instrumental|remix|mashup|demo|ensayo|rehearsal|cover)\b|\sx\s+.*(?:\bft\.?\b|\bfeat\.?\b|-)/i;

function foldStylizedText(input: string): string {
  return normalizeSearchText(input)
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

function stripFeaturedForMatch(title: string): string {
  return String(title ?? '')
    .replace(/\s*[([]\s*(?:feat\.?|ft\.?|featuring|with|con)\s+[^)\]]+[)\]]/gi, '')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+[^(\[]+$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandMusicTokens(input: string): string[] {
  const out = new Set<string>();
  for (const t of tokenizeNormalized(input)) {
    if (t) out.add(t);
  }
  const folded = foldStylizedText(input);
  if (folded) {
    for (const t of folded.split(' ')) {
      if (t) out.add(t);
    }
  }
  for (const t of Array.from(out)) {
    if (t === 'bzrp') out.add('bizarrap');
    else if (t === 'bizarrap') out.add('bzrp');
    else if (t === 'sesion' || t === 'sesiones' || t === 'sessions') out.add('session');
    else if (t === 'session') out.add('sesion');
  }
  return Array.from(out);
}

function expandArtistAliases(artists: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of artists) {
    const clean = String(raw ?? '').trim();
    if (!clean) continue;
    out.add(clean);
    const k = normalizeArtistKey(clean);
    if (k === 'cruzzi') out.add('Cruz Cafune');
    else if (k === 'cruz cafune') out.add('Cruzzi');
  }
  return Array.from(out);
}

function scoreEntityQueryMatch(
  query: string,
  title: string,
  artists: readonly string[],
  albumName?: string
): number {
  const normQuery = normalizeSearchText(query).replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  const foldedQuery = foldStylizedText(query);
  const collapsedQuery = foldedQuery.replace(/\s+/g, '');
  const queryTokens = tokenizeNormalized(query);
  if (!normQuery || queryTokens.length === 0) return 0;

  const sigTokensRaw = queryTokens.filter((t) => !QUERY_CONNECTOR_STOPWORDS.has(t));
  const evalTokens = sigTokensRaw.length > 0 ? sigTokensRaw : queryTokens;

  const normTitle = normalizeSearchText(title).replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  const foldedTitle = foldStylizedText(title);
  const cleanTitleNoFeat = normalizeSearchText(stripFeaturedForMatch(title))
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const foldedCleanTitle = foldStylizedText(stripFeaturedForMatch(title));
  const titleWords = new Set(expandMusicTokens(title));

  const expandedArtists = expandArtistAliases(artists);
  const normArtists = expandedArtists
    .map((a) => normalizeSearchText(a).replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const collapsedArtists = expandedArtists.map((a) => foldStylizedText(a).replace(/\s+/g, '')).filter(Boolean);
  const artistWords = new Set(expandedArtists.flatMap((a) => expandMusicTokens(a)));
  const normArtistJoined = normArtists.join(' ');
  const albumWords = new Set(albumName ? expandMusicTokens(albumName) : []);
  const normAlbum = albumName ? normalizeSearchText(albumName).replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim() : '';

  const normTitleCore = stripLeadingArticle(normTitle);
  const cleanTitleCore = stripLeadingArticle(cleanTitleNoFeat);
  const foldedTitleCore = stripLeadingArticle(foldedCleanTitle);
  const normQueryCore = stripLeadingArticle(normQuery);
  const foldedQueryCore = stripLeadingArticle(foldedQuery);
  let score = 0;

  const isExactTitle =
    normTitle === normQuery ||
    foldedTitle === foldedQuery ||
    cleanTitleNoFeat === normQuery ||
    foldedCleanTitle === foldedQuery ||
    (normQueryCore.length >= 4 &&
      (normTitleCore === normQueryCore ||
        cleanTitleCore === normQueryCore ||
        foldedTitleCore === foldedQueryCore));

  if (isExactTitle) {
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
    (computeBoundedEditDistance(foldedQuery, foldedCleanTitle, 1) <= 1 ||
      (foldedQueryCore.length >= 5 && computeBoundedEditDistance(foldedQueryCore, foldedTitleCore, 1) <= 1))
  ) {
    score += 145;
  }

  if (collapsedQuery.length >= 4 && collapsedArtists.some((a) => a === collapsedQuery)) {
    score += 155;
  } else if (
    evalTokens.length === 1 &&
    collapsedQuery.length >= 4 &&
    normArtists.some((a) => /^[a-z]\s+/.test(a) && a.slice(2) === normQuery)
  ) {
    // Dotted/single-initial artist names like "D.Valentino" or "C. Tangana" when user types "valentino"
    score += 140;
  }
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

  let matchedTitle = 0;
  let matchedArtist = 0;
  let covered = 0;

  for (const rawTok of evalTokens) {
    const tokVariants = expandMusicTokens(rawTok);
    let titleSim = 0;
    let artistSim = 0;
    let albumSim = 0;
    for (const v of tokVariants) {
      titleSim = Math.max(titleSim, scoreFuzzyTokenMatch(v, titleWords, foldedTitle));
      artistSim = Math.max(artistSim, scoreFuzzyTokenMatch(v, artistWords, normArtistJoined));
      if (normAlbum) {
        albumSim = Math.max(albumSim, scoreFuzzyTokenMatch(v, albumWords, normAlbum));
      }
    }
    const hitAlbum = albumSim >= 0.68;

    if (titleSim === 1.0) {
      matchedTitle++;
      score += 36;
    } else if (titleSim >= 0.68) {
      matchedTitle++;
      score += Math.round(36 * titleSim);
    } else if (titleSim > 0) {
      score += Math.round(14 * titleSim);
    }

    if (titleSim < 0.68) {
      if (artistSim === 1.0) {
        matchedArtist++;
        score += 32;
      } else if (artistSim >= 0.68) {
        matchedArtist++;
        score += Math.round(32 * artistSim);
      } else if (artistSim > 0) {
        score += Math.round(12 * artistSim);
      }
    }

    if (titleSim < 0.68 && artistSim < 0.68 && hitAlbum) {
      score += 14;
    }

    if (titleSim >= 0.68 || artistSim >= 0.68 || hitAlbum) {
      covered++;
    }
  }

  if (
    evalTokens.length >= 2 &&
    matchedTitle >= 1 &&
    matchedArtist >= 1 &&
    matchedTitle < evalTokens.length
  ) {
    score += 150;
    if (covered === evalTokens.length) score += 45;
  } else if (covered === evalTokens.length) {
    score += 95;
  }

  if (
    normTitle.startsWith(normQuery) ||
    foldedTitle.startsWith(foldedQuery) ||
    (normQueryCore.length >= 4 && normTitleCore.startsWith(normQueryCore))
  ) {
    score += 18;
  }
  if (
    evalTokens.length === 1 &&
    normQuery.length >= 3 &&
    normArtists.some((a) => a.startsWith(normQuery) && a !== normQuery)
  ) {
    score += 55;
  }
  const hay = `${title} ${artists.join(' ')} ${albumName ?? ''}`;
  if (LOW_QUALITY_VERSION_RE.test(hay) && !LOW_QUALITY_VERSION_RE.test(query)) {
    score -= 180;
  } else if (UNREQUESTED_ALT_VERSION_RE.test(title) && !UNREQUESTED_ALT_VERSION_RE.test(query)) {
    score -= 65;
  }
  return score;
}

export class RecommendationEngine implements IRecommendationEngine {
  private readonly musicProvider?: RecommendationEngineOptions['musicProvider'];
  private readonly storage?: RecommendationStorageAdapter;
  private readonly onAffinityUpdated?: (record: ArtistAffinityRecord) => void;
  private readonly onHistoryRecorded?: (record: PlayHistoryRecord) => void;

  private seeds = new Map<string, SeedArtistConfig>();
  private affinities = new Map<string, ArtistAffinityRecord>();
  private favoriteArtists = new Map<string, FavoriteArtistRecord>();
  private userLibraryTracks: Track[] = [];
  private userLikedTracks: Track[] = [];
  private history: PlayHistoryRecord[] = [];
  private recentSearchQueries: string[] = [];

  public constructor(options: RecommendationEngineOptions = {}) {
    this.musicProvider = options.musicProvider;
    this.storage = options.storage;
    this.onAffinityUpdated = options.onAffinityUpdated;
    this.onHistoryRecorded = options.onHistoryRecorded;

    const seedList = options.initialSeeds ?? DEFAULT_SPANISH_URBAN_SEEDS;
    for (const seed of seedList) {
      const key = normalizeArtistKey(seed.displayName);
      this.seeds.set(key, { ...seed, artistKey: key });
    }

    if (options.initialHistory) {
      this.history = [...options.initialHistory];
    }
  }

  public async hydrate(): Promise<void> {
    if (!this.storage) return;
    const [storedAffinities, storedHistory, storedSeeds] = await Promise.all([
      this.storage.loadAffinities(),
      this.storage.loadHistory(),
      this.storage.loadSeeds ? this.storage.loadSeeds() : Promise.resolve(null),
    ]);

    if (storedSeeds && storedSeeds.length > 0) {
      this.seeds.clear();
      for (const s of storedSeeds) {
        const key = normalizeArtistKey(s.displayName);
        this.seeds.set(key, { ...s, artistKey: key });
      }
    }

    for (const rec of storedAffinities) {
      this.affinities.set(normalizeArtistKey(rec.artistName || rec.artistKey), rec);
    }

    if (storedHistory.length > 0) {
      const cleanedHistory = storedHistory.filter((h) => !isBrokenOrSyntheticTrack(h?.track));
      this.history = cleanedHistory;
      if (cleanedHistory.length !== storedHistory.length) {
        await this.storage.saveHistory(cleanedHistory);
      }
    }
  }

  public recordSearchQuery(query: string): void {
    const trimmed = query.trim();
    if (!trimmed) return;
    this.recentSearchQueries = [
      trimmed,
      ...this.recentSearchQueries.filter((q) => normalizeSearchText(q) !== normalizeSearchText(trimmed)),
    ].slice(0, 12);
  }

  public getRecentSearchQueries(): string[] {
    return [...this.recentSearchQueries];
  }

  public clearRecentSearchQueries(): void {
    this.recentSearchQueries = [];
  }

  public async recordSignal(
    track: Track,
    signal: ImplicitSignalType,
    meta?: RecommendationSignalMeta
  ): Promise<void> {
    const nowMs = meta?.nowMs ?? Date.now();
    const nowIso = new Date(nowMs).toISOString();

    // Scrub-proof validation for skip_early and complete_listen
    if (
      signal === 'skip_early' &&
      typeof meta?.actualPlayedSec === 'number' &&
      meta.actualPlayedSec >= 20
    ) {
      return;
    }

    if (
      signal === 'complete_listen' &&
      typeof meta?.completionRatio === 'number' &&
      meta.completionRatio < 0.8
    ) {
      return;
    }

    const delta = SIGNAL_WEIGHTS[signal];

    for (const artistRef of track.artists) {
      const key = normalizeArtistKey(artistRef.name);
      if (!key) continue;

      const existing = this.affinities.get(key);
      const seed = this.seeds.get(key);

      let decayedBase = 0;
      if (existing) {
        const lastMs = Date.parse(existing.updatedAt);
        const elapsedDays = Number.isFinite(lastMs)
          ? Math.max(0, (nowMs - lastMs) / 86_400_000)
          : 0;
        decayedBase = computeDecayedScore(existing.score, elapsedDays, AFFINITY_HALF_LIFE_DAYS);
      }

      const nextScore = clampAffinityScore(decayedBase + delta);
      const mergedGenres = Array.from(
        new Set([...(existing?.genres ?? []), ...(seed?.genres ?? []), ...(track.genres ?? [])])
      );

      const updatedRecord: ArtistAffinityRecord = {
        artistKey: key,
        artistName: artistRef.name,
        artistId: artistRef.id ?? existing?.artistId ?? seed?.artistId,
        score: Number(nextScore.toFixed(3)),
        genres: mergedGenres,
        playCount:
          (existing?.playCount ?? 0) +
          (signal === 'complete_listen' || signal === 'repeat_loop' ? 1 : 0),
        skipCount: (existing?.skipCount ?? 0) + (signal === 'skip_early' ? 1 : 0),
        isSeed: Boolean(seed),
        updatedAt: nowIso,
      };

      this.affinities.set(key, updatedRecord);
      this.onAffinityUpdated?.(updatedRecord);
    }

    const completionRatio = Math.max(
      0,
      Math.min(
        1.5,
        meta?.completionRatio ??
          (signal === 'complete_listen' || signal === 'repeat_loop'
            ? 1.0
            : signal === 'skip_early'
              ? 0.1
              : 0.85)
      )
    );
    const playedSec =
      meta?.actualPlayedSec ?? Math.round((track.durationSec || 180) * Math.min(1, completionRatio));

    const historyEntry: PlayHistoryRecord = {
      id: `hist_${nowMs}_${Math.random().toString(36).slice(2, 8)}`,
      trackId: track.id,
      track,
      playedSec,
      completionRatio: Number(completionRatio.toFixed(2)),
      signalType: signal,
      playedAt: nowIso,
    };

    this.history = [historyEntry, ...this.history].slice(0, 200);
    this.onHistoryRecorded?.(historyEntry);

    if (this.storage) {
      await Promise.all([
        this.storage.saveAffinities(Array.from(this.affinities.values())),
        this.storage.saveHistory(this.history),
      ]);
    }
  }

  public setFavoriteArtists(artists: readonly FavoriteArtistRecord[]): void {
    this.favoriteArtists.clear();
    for (const a of artists) {
      const key = normalizeArtistKey(a.artistName);
      if (!key) continue;
      this.favoriteArtists.set(key, a);
    }
  }

  public getFavoriteArtists(): FavoriteArtistRecord[] {
    return Array.from(this.favoriteArtists.values());
  }

  public setUserLibraryContext(ctx: {
    libraryTracks?: readonly Track[];
    likedTracks?: readonly Track[];
  }): void {
    this.userLibraryTracks = (ctx.libraryTracks ?? []).filter(
      (t) => Boolean(t?.id) && !isBrokenOrSyntheticTrack(t)
    );
    this.userLikedTracks = (ctx.likedTracks ?? []).filter(
      (t) => Boolean(t?.id) && !isBrokenOrSyntheticTrack(t)
    );
  }

  public getEffectiveAffinity(artistName: string, nowMs = Date.now()): number {
    const key = normalizeArtistKey(artistName);
    if (!key) return 0;

    const isFavorite =
      this.favoriteArtists.has(key) ||
      Array.from(this.favoriteArtists.keys()).some((fk) => isSameArtistAlias(fk, key));
    const favBoost = isFavorite ? 24 : 0;

    const seed = this.seeds.get(key);
    // Smoothly attenuate seed prior as organic listening history grows, while always retaining base affinity
    const totalPlays = Array.from(this.affinities.values()).reduce(
      (acc, r) => acc + r.playCount,
      0
    );
    const priorAttenuation = 1 / (1 + totalPlays / 250);
    const seedBoost = seed ? seed.priorWeight * Math.max(0.35, priorAttenuation) : 0;

    const record = this.affinities.get(key);
    if (!record) {
      return Number(clampAffinityScore(seedBoost + favBoost).toFixed(3));
    }

    const updatedMs = Date.parse(record.updatedAt);
    const elapsedDays = Number.isFinite(updatedMs)
      ? Math.max(0, (nowMs - updatedMs) / 86_400_000)
      : 0;
    const decayedDynamic = computeDecayedScore(record.score, elapsedDays, AFFINITY_HALF_LIFE_DAYS);

    return Number(
      Math.max(
        AFFINITY_SCORE_MIN,
        Math.min(AFFINITY_SCORE_MAX, decayedDynamic + seedBoost + favBoost)
      ).toFixed(3)
    );
  }

  public rerankTracks(
    candidates: readonly Track[],
    opts: RecommendationRerankOptions = {}
  ): Track[] {
    if (candidates.length <= 1) return [...candidates];
    const nowMs = opts.nowMs ?? Date.now();
    const maxPerArtist = opts.maxPerArtistInWindow ?? 2;
    const limit = opts.limit ?? candidates.length;

    // Collect learned top genres
    const genreWeights = new Map<string, number>();
    for (const seed of this.seeds.values()) {
      for (const g of seed.genres) {
        genreWeights.set(g, (genreWeights.get(g) ?? 0) + seed.priorWeight * 0.25);
      }
    }
    for (const rec of this.affinities.values()) {
      for (const g of rec.genres) {
        genreWeights.set(g, (genreWeights.get(g) ?? 0) + rec.score * 0.3);
      }
    }

    // Check recent early skips to penalize burned/disliked tracks
    const skippedTrackIds = new Set(
      this.history
        .filter((h) => h.signalType === 'skip_early')
        .slice(0, 30)
        .map((h) => h.trackId)
    );

    const scored = candidates.map((track, idx) => {
      const artistScore = track.artists.reduce(
        (maxVal, a) => Math.max(maxVal, this.getEffectiveAffinity(a.name, nowMs)),
        0
      );
      const genreBonus = (track.genres ?? []).reduce(
        (sum, g) => sum + (genreWeights.get(g) ?? 0) * 0.2,
        0
      );
      const skipPenalty = skippedTrackIds.has(track.id) ? -6.0 : 0;
      const positionBonus = Math.max(0, 1.2 - idx * 0.05);

      const queryTrimmed = opts.query?.trim();
      if (queryTrimmed) {
        const queryScore = scoreEntityQueryMatch(
          queryTrimmed,
          track.title,
          track.artists.map((a) => a.name),
          track.album?.name
        );
        const rawSceneFit = this.isSpanishSceneDominant() ? this.scoreTrackSceneFit(track) : 0;
        const popBoost = scoreTrackPopularityBoost(track);
        // Never allow Spanish sceneFit to explode (+400) on unranked iTunes/YT tracks or zero-match songs!
        // Keep it a gentle tie-breaker when queryScore > 0 (slightly larger when neither track has popularity metadata).
        const sceneFit =
          queryScore <= 0
            ? 0
            : popBoost > 0
              ? Math.min(16, Math.round(rawSceneFit * 0.14))
              : Math.min(38, Math.round(rawSceneFit * 0.35));
        return {
          track,
          primaryArtistKey: normalizeArtistKey(track.artists[0]?.name ?? ''),
          queryScore,
          score:
            queryScore +
            popBoost +
            (queryScore > 0 ? artistScore * 0.25 + genreBonus * 0.15 : 0) +
            sceneFit +
            skipPenalty +
            positionBonus * 0.2,
        };
      }

      return {
        track,
        primaryArtistKey: normalizeArtistKey(track.artists[0]?.name ?? ''),
        queryScore: 0,
        score: artistScore + genreBonus + skipPenalty + positionBonus,
      };
    });

    scored.sort((a, b) => b.score - a.score);

    // When a search query is active, preserve top query matches in order instead of pushing them down
    if (opts.query?.trim()) {
      return scored.map((item) => item.track).slice(0, limit);
    }

    // Diversity sliding window constraint so no single artist dominates consecutive slots
    const selected: Track[] = [];
    const deferred: Track[] = [];
    const artistCounts = new Map<string, number>();

    for (const item of scored) {
      const count = artistCounts.get(item.primaryArtistKey) ?? 0;
      if (count < maxPerArtist) {
        selected.push(item.track);
        artistCounts.set(item.primaryArtistKey, count + 1);
      } else {
        deferred.push(item.track);
      }
    }

    return [...selected, ...deferred].slice(0, limit);
  }

  public rankAutocomplete(
    query: string,
    remoteSuggestions: readonly string[],
    personalSignals?: SearchPersonalSignals
  ): AutocompleteSuggestion[] {
    const normQuery = normalizeSearchText(query);
    const queryTokens = tokenizeNormalized(query);
    const pool = new Map<string, AutocompleteSuggestion>();

    // 1. Favorite, seed & high-affinity artists matching query (exact, prefix, or 1-edit fuzzy)
    const rankedArtists = this.getRankedArtists();
    for (const artist of rankedArtists) {
      const normArtist = normalizeSearchText(artist.name);
      const artistWords = new Set(tokenizeNormalized(artist.name));
      const directMatch =
        !normQuery || normArtist.includes(normQuery) || normQuery.includes(normArtist);
      const fuzzyMatch =
        !directMatch &&
        queryTokens.length > 0 &&
        queryTokens.every((t) => scoreFuzzyTokenMatch(t, artistWords, normArtist) >= 0.68);
      if (directMatch || fuzzyMatch) {
        const prefixBonus = normQuery && normArtist.startsWith(normQuery) ? 6 : directMatch ? 2.5 : 1.5;
        const favBonus = this.favoriteArtists.has(normalizeArtistKey(artist.name)) ? 10 : 0;
        pool.set(normArtist, {
          text: artist.name,
          kind: 'artist',
          boostScore: Number((artist.affinity + prefixBonus + favBonus).toFixed(2)),
        });
      }
    }

    // 2. Recent search history (prioritized over generic suggestions)
    const recentSources = [
      ...(personalSignals?.recentSearchQueries ?? []),
      ...this.recentSearchQueries,
    ];
    for (let i = 0; i < recentSources.length; i++) {
      const histQuery = recentSources[i]!;
      const normHist = normalizeSearchText(histQuery);
      if (!normHist) continue;
      const histWords = new Set(tokenizeNormalized(histQuery));
      const hits =
        !normQuery ||
        normHist.includes(normQuery) ||
        (queryTokens.length > 0 && queryTokens.every((t) => scoreFuzzyTokenMatch(t, histWords, normHist) >= 0.68));
      if (hits && !pool.has(normHist)) {
        pool.set(normHist, {
          text: histQuery,
          kind: 'history',
          boostScore: Number((9.5 - Math.min(2, i * 0.2)).toFixed(2)),
        });
      }
    }

    // 3. Personal tracks (liked + recently played)
    for (const tr of personalSignals?.personalTracks ?? []) {
      const artistStr = tr.artists[0]?.name ?? '';
      const label = artistStr ? `${tr.title} - ${artistStr}` : tr.title;
      const normLabel = normalizeSearchText(label);
      if (!normLabel || pool.has(normLabel)) continue;
      const score = normQuery ? scoreEntityQueryMatch(query, tr.title, tr.artists.map((a) => a.name)) : 40;
      if (score >= 28) {
        const isLiked = personalSignals?.likedTrackIds?.has(tr.id);
        pool.set(normLabel, {
          text: label,
          kind: 'suggestion',
          boostScore: Number((7.5 + (isLiked ? 2 : 0) + Math.min(3, score / 100)).toFixed(2)),
        });
      }
    }

    // 4. Remote suggestions boosted by matching artist affinity
    for (let i = 0; i < remoteSuggestions.length; i++) {
      const text = remoteSuggestions[i]!.trim();
      if (!text) continue;
      const normText = normalizeSearchText(text);
      if (pool.has(normText)) continue;

      let boost = Math.max(0.5, 4 - i * 0.4);
      for (const artist of rankedArtists) {
        if (normText.includes(normalizeSearchText(artist.name))) {
          boost += Math.max(0, artist.affinity * 0.6);
          break;
        }
      }
      pool.set(normText, {
        text,
        kind: 'suggestion',
        boostScore: Number(boost.toFixed(2)),
      });
    }

    return Array.from(pool.values())
      .sort((a, b) => b.boostScore - a.boostScore)
      .slice(0, 8);
  }

  private isSpanishSceneDominant(): boolean {
    const checkGenres = (genres: readonly string[]) =>
      genres.some((g) => /urbano|trap_canarias|reggaeton|latin|flamenco|pop_es|es/i.test(g));
    for (const s of this.seeds.values()) {
      if (checkGenres(s.genres)) return true;
    }
    for (const rec of this.affinities.values()) {
      if (rec.score >= 2 && checkGenres(rec.genres)) return true;
    }
    return false;
  }

  private scoreTrackSceneFit(track: Track): number {
    let score = scoreSpanishTitleCues(track.title);
    if (track.album?.name) {
      score += Math.round(scoreSpanishTitleCues(track.album.name) * 0.5);
    }
    const hasSceneArtist = track.artists.some((a) => {
      const k = normalizeArtistKey(a.name);
      const ck = collapseNormalized(a.name);
      return (
        KNOWN_ES_SCENE_ARTISTS.has(k) ||
        KNOWN_ES_SCENE_ARTISTS.has(ck) ||
        this.getEffectiveAffinity(a.name) >= 3
      );
    });
    if (hasSceneArtist) score += 75;
    if ((track.genres ?? []).some((g) => /urbano|trap_canarias|reggaeton|latin/i.test(g))) {
      score += 25;
    }
    return score;
  }

  private scoreArtistSceneBonus(
    artist: ArtistSummary,
    trackSceneMap?: Map<string, number>
  ): number {
    if (!this.isSpanishSceneDominant()) return 0;
    const key = normalizeArtistKey(artist.name);
    const cKey = collapseNormalized(artist.name);
    let bonus = 0;
    if (KNOWN_ES_SCENE_ARTISTS.has(key) || KNOWN_ES_SCENE_ARTISTS.has(cKey)) {
      bonus += 90;
    }
    if (trackSceneMap) {
      const trackCue = Math.max(trackSceneMap.get(key) ?? 0, trackSceneMap.get(cKey) ?? 0);
      bonus += Math.min(85, trackCue);
    }
    return bonus;
  }

  private scoreTrackPersonalBonus(
    track: Track,
    matchScore: number,
    personalSignals?: SearchPersonalSignals
  ): number {
    if (!personalSignals || (matchScore <= 0 && personalSignals)) {
      if (!personalSignals) return 0;
    }
    if (matchScore <= 0) return 0;
    let bonus = 0;
    if (personalSignals.likedTrackIds?.has(track.id)) bonus += 115;
    const playCount = personalSignals.playCountsByTrackId?.get(track.id) ?? 0;
    if (playCount > 0) bonus += Math.min(75, playCount * 15);
    if (personalSignals.recentTrackIds?.has(track.id)) bonus += 45;
    if (personalSignals.favoriteArtistKeys?.size) {
      const isFavArtist = track.artists.some((a) =>
        personalSignals.favoriteArtistKeys!.has(normalizeArtistKey(a.name))
      );
      if (isFavArtist) bonus += 45;
    }
    return bonus;
  }

  public rerankSearchBundle(
    query: string,
    bundle: SearchResultBundle,
    personalSignals?: SearchPersonalSignals
  ): SearchResultBundle {
    const baseSongs = this.rerankTracks(bundle.songs, { query });
    const normQuery = normalizeSearchText(query);
    const collapsedQuery = collapseNormalized(query);
    const queryTokens = tokenizeNormalized(query);

    const songs = personalSignals
      ? [...baseSongs]
          .map((track, idx) => {
            const qScore = normQuery
              ? scoreEntityQueryMatch(
                  query,
                  track.title,
                  track.artists.map((a) => a.name),
                  track.album?.name
                )
              : 100;
            const pBonus =
              qScore >= 60
                ? this.scoreTrackPersonalBonus(track, qScore, personalSignals)
                : 0;
            const affBonus =
              qScore >= 140
                ? Math.min(
                    50,
                    track.artists.reduce((m, a) => Math.max(m, this.getEffectiveAffinity(a.name)), 0) * 5
                  )
                : 0;
            const cappedPersonal = qScore >= 140 ? Math.min(110, pBonus + affBonus) : Math.min(35, pBonus);
            const popBoost = scoreTrackPopularityBoost(track);
            return { track, idx, score: qScore + popBoost + cappedPersonal - idx * 1.4 };
          })
          .sort((a, b) => b.score - a.score || a.idx - b.idx)
          .map((x) => x.track)
      : baseSongs;

    const trackSceneMap = new Map<string, number>();
    const songArtistNames = new Set<string>();
    for (const song of songs) {
      const cue = this.scoreTrackSceneFit(song);
      for (const a of song.artists) {
        const k = normalizeArtistKey(a.name);
        const ck = collapseNormalized(a.name);
        if (k) songArtistNames.add(k);
        if (ck) songArtistNames.add(ck);
        if (cue > 0) {
          trackSceneMap.set(k, Math.max(trackSceneMap.get(k) ?? 0, cue));
          trackSceneMap.set(ck, Math.max(trackSceneMap.get(ck) ?? 0, cue));
        }
      }
    }

    const artists = [...bundle.artists]
      .map((artist, idx) => {
        const normName = normalizeSearchText(artist.name);
        const collapsedName = collapseNormalized(artist.name);
        const expandedArtistNames = expandArtistAliases([artist.name]);
        const artistWordSet = new Set(expandedArtistNames.flatMap((n) => expandMusicTokens(n)));
        const isExactAliasMatch =
          normQuery.length > 0 &&
          (normName === normQuery ||
            isSameArtistAlias(normName, normQuery) ||
            (collapsedQuery.length >= 4 && collapsedName === collapsedQuery));
        let matchScore = 0;
        if (isExactAliasMatch) {
          matchScore = 195;
        } else if (
          queryTokens.length > 0 &&
          queryTokens.every((t) => artistWordSet.has(t))
        ) {
          matchScore = 170;
        } else if (
          normQuery.length >= 3 &&
          (normName.startsWith(normQuery) || collapsedName.startsWith(collapsedQuery))
        ) {
          matchScore = 165;
        } else if (
          normQuery.length > 0 &&
          (normName.includes(normQuery) ||
            (collapsedQuery.length >= 4 && collapsedName.includes(collapsedQuery)))
        ) {
          matchScore = 115;
        } else if (normQuery.length > 0 && normQuery.includes(normName) && normName.length >= 4) {
          matchScore = 80;
        } else if (queryTokens.length > 0) {
          const sims = queryTokens.map((t) => scoreFuzzyTokenMatch(t, artistWordSet, normName));
          if (sims.every((s) => s >= 0.68)) {
            const avg = sims.reduce((acc, v) => acc + v, 0) / sims.length;
            matchScore = Math.round(165 * avg);
          } else if (
            collapsedQuery.length >= 4 &&
            expandedArtistNames.some(
              (cand) => computeBoundedEditDistance(collapsedQuery, collapseNormalized(cand), 1) <= 1
            )
          ) {
            matchScore = 155;
          }
        }
        const appearsInSongs =
          songArtistNames.has(normalizeArtistKey(artist.name)) ||
          songArtistNames.has(collapsedName);
        if (normQuery.length > 0 && matchScore === 0 && !appearsInSongs) {
          return null;
        }
        const aff = this.getEffectiveAffinity(artist.name);
        const isFavArtist =
          this.favoriteArtists.has(normalizeArtistKey(artist.name)) ||
          Boolean(personalSignals?.favoriteArtistKeys?.has(normalizeArtistKey(artist.name)));
        const subs = this.parseSubscribersCount(artist.subscribersText);
        const subsBonus = subs !== null && subs > 0 ? Math.min(48, Math.log10(subs + 1) * 7) : 0;
        const affinityBonus = matchScore > 0 ? aff * 4 + (isFavArtist ? 110 : 0) : 0;
        const sceneBonus = matchScore > 0 ? this.scoreArtistSceneBonus(artist, trackSceneMap) : 0;
        return {
          artist,
          idx,
          score: matchScore + subsBonus + affinityBonus + sceneBonus,
        };
      })
      .filter((x): x is { artist: ArtistSummary; idx: number; score: number } => x !== null)
      .sort((a, b) => b.score - a.score || a.idx - b.idx)
      .map((x) => x.artist);

    const albums = [...bundle.albums]
      .map((album, idx) => {
        const qScore = scoreEntityQueryMatch(
          query,
          album.title,
          album.artists.map((a) => a.name)
        );
        const esBonus = this.isSpanishSceneDominant()
          ? Math.round(scoreSpanishTitleCues(album.title) * 0.4)
          : 0;
        return { album, idx, score: qScore + esBonus };
      })
      .sort((a, b) => b.score - a.score || a.idx - b.idx)
      .map((x) => x.album);

    const reranked: SearchResultBundle = {
      ...bundle,
      songs,
      artists,
      albums,
    };
    const topResult = this.selectBestResult(query, reranked, personalSignals);
    return {
      ...reranked,
      topResult,
    };
  }

  private parseSubscribersCount(text?: string): number | null {
    if (!text) return null;
    const m = text.match(/([\d.,]+)\s*([kmb]|mil)?/i);
    if (!m || !m[1]) return null;
    let numStr = m[1];
    if (numStr.includes('.') && numStr.includes(',')) {
      numStr = numStr.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(numStr)) {
      numStr = numStr.replace(/\./g, '');
    } else {
      numStr = numStr.replace(',', '.');
    }
    const val = Number.parseFloat(numStr);
    if (!Number.isFinite(val)) return null;
    const unit = (m[2] ?? '').toLowerCase();
    if (unit === 'k' || unit === 'mil') return Math.round(val * 1_000);
    if (unit === 'm') return Math.round(val * 1_000_000);
    if (unit === 'b') return Math.round(val * 1_000_000_000);
    return Math.round(val);
  }

  public selectBestResult(
    query: string,
    bundle: SearchResultBundle,
    personalSignals?: SearchPersonalSignals
  ): TopResultMatch | undefined {
    const normQuery = normalizeSearchText(query);
    const foldedQuery = foldStylizedText(query);
    const collapsedQuery = foldedQuery.replace(/\s+/g, '');
    const queryTokens = tokenizeNormalized(query);
    const spanishDom = this.isSpanishSceneDominant();

    const trackSceneMap = new Map<string, number>();
    const hasAnyPopularity = bundle.songs.some((s) => typeof s.popularity === 'number' && s.popularity > 0);
    const artistSubstantialHits = new Map<string, number>();
    let bestExactSongPop = 0;

    for (const s of bundle.songs) {
      const cue = this.scoreTrackSceneFit(s);
      const isSubstantial = !hasAnyPopularity || (s.popularity ?? 0) >= 40_000;
      const cleanT = foldStylizedText(stripFeaturedForMatch(s.title));
      if (
        normQuery.length >= 3 &&
        (cleanT === foldedQuery ||
          (foldedQuery.length >= 4 && stripLeadingArticle(cleanT) === stripLeadingArticle(foldedQuery)))
      ) {
        bestExactSongPop = Math.max(bestExactSongPop, s.popularity ?? 0);
      }
      for (const a of s.artists) {
        const k = normalizeArtistKey(a.name);
        const ck = collapseNormalized(a.name);
        if (isSubstantial) {
          if (k) artistSubstantialHits.set(k, (artistSubstantialHits.get(k) ?? 0) + 1);
          if (ck && ck !== k) artistSubstantialHits.set(ck, (artistSubstantialHits.get(ck) ?? 0) + 1);
        }
        if (cue > 0) {
          trackSceneMap.set(k, Math.max(trackSceneMap.get(k) ?? 0, cue));
          trackSceneMap.set(ck, Math.max(trackSceneMap.get(ck) ?? 0, cue));
        }
      }
    }

    let maxPrefixArtistSubs = 0;
    for (const ar of bundle.artists) {
      const n = normalizeSearchText(ar.name);
      const cn = collapseNormalized(ar.name);
      if (
        (normQuery.length >= 3 && n.startsWith(normQuery) && n !== normQuery) ||
        (collapsedQuery.length >= 3 && cn.startsWith(collapsedQuery) && cn !== collapsedQuery)
      ) {
        const s = this.parseSubscribersCount(ar.subscribersText) ?? 0;
        if (s > maxPrefixArtistSubs) maxPrefixArtistSubs = s;
      }
    }

    let bestCandidate: TopResultMatch | undefined;
    let bestScore = -Infinity;

    for (const artist of bundle.artists) {
      const normName = normalizeSearchText(artist.name);
      const collapsedName = collapseNormalized(artist.name);
      const expandedArtistNames = expandArtistAliases([artist.name]);
      const exact =
        normQuery.length > 0 &&
        (normName === normQuery ||
          isSameArtistAlias(normName, normQuery) ||
          (collapsedQuery.length >= 4 && collapsedName === collapsedQuery))
          ? 660
          : 0;
      const artistWordSet = new Set(expandedArtistNames.flatMap((n) => expandMusicTokens(n)));
      const allTokensInArtist =
        queryTokens.length > 0 && queryTokens.every((t) => artistWordSet.has(t)) ? 560 : 0;
      const rawAffinity = this.getEffectiveAffinity(artist.name);
      const subs = this.parseSubscribersCount(artist.subscribersText);
      const isPrefixMatch =
        normQuery.length >= 3 &&
        (normName.startsWith(normQuery) || collapsedName.startsWith(collapsedQuery));
      const favoritePrefixBoost =
        isPrefixMatch && rawAffinity >= 2
          ? 560 + Math.min(200, rawAffinity * 20)
          : isPrefixMatch && subs !== null && subs >= 50_000
            ? 560
            : 0;
      const partial =
        exact === 0 && normQuery.length > 0 && normName.includes(normQuery)
          ? 140
          : exact === 0 && normQuery.length > 0 && normQuery.includes(normName) && normName.length >= 4
            ? 80
            : 0;
      let fuzzyArtist = 0;
      if (exact === 0 && allTokensInArtist === 0 && queryTokens.length > 0) {
        const sims = queryTokens.map((t) => scoreFuzzyTokenMatch(t, artistWordSet, normName));
        if (sims.every((s) => s >= 0.68)) {
          const avg = sims.reduce((acc, v) => acc + v, 0) / sims.length;
          fuzzyArtist = Math.round(620 * avg);
        } else if (
          collapsedQuery.length >= 4 &&
          expandedArtistNames.some(
            (cand) => computeBoundedEditDistance(collapsedQuery, collapseNormalized(cand), 1) <= 1
          )
        ) {
          fuzzyArtist = 530;
        }
      }
      let textMatch = Math.max(exact, allTokensInArtist, favoritePrefixBoost, fuzzyArtist, partial);
      if (normQuery.length > 0 && textMatch === 0) {
        continue;
      }
      const artistKey = normalizeArtistKey(artist.name);
      const songHits = Math.max(
        artistSubstantialHits.get(artistKey) ?? 0,
        artistSubstantialHits.get(collapsedName) ?? 0
      );
      const isCompoundCollabArtist = /,|&|\bfeat\.?\b/i.test(artist.name);
      if (isCompoundCollabArtist && (subs === null || subs < 25_000) && bundle.songs.length > 0) {
        // Fake compound artist profiles (e.g. "Bizarrap, Quevedo", "Bizarrap & Shakira") must never hijack the actual song
        textMatch = Math.min(textMatch, 360);
      } else if (subs !== null && subs < 500 && rawAffinity <= 0) {
        textMatch = Math.min(textMatch, 420);
      } else if (
        subs !== null &&
        subs < 30_000 &&
        songHits === 0 &&
        rawAffinity <= 0 &&
        bestExactSongPop >= 50_000
      ) {
        // Obscure homonym artists named after famous songs ("Blinding Lights", "Bohemian Rhapsody") must not hijack the hit song
        textMatch = Math.min(textMatch, 410);
      } else if (
        exact > 0 &&
        subs !== null &&
        subs < 20_000 &&
        songHits === 0 &&
        maxPrefixArtistSubs >= Math.max(50_000, subs * 25)
      ) {
        // Tiny exact-name artists (e.g. "BIZ", "Quev") eclipsed by a superstar prefix artist ("Bizarrap", "Quevedo")
        textMatch = Math.min(textMatch, 260);
      }
      const isFavArtist =
        this.favoriteArtists.has(artistKey) ||
        Boolean(personalSignals?.favoriteArtistKeys?.has(artistKey));
      const affinity = Math.min(120, Math.max(-40, rawAffinity * 3)) + (isFavArtist ? 85 : 0);
      const subsTie = subs !== null && subs > 0 ? Math.min(45, Math.log10(subs + 1) * 6) : 0;
      const sceneBonus = this.scoreArtistSceneBonus(artist, trackSceneMap) * 0.6;
      const score = textMatch + subsTie + affinity + sceneBonus;
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = { kind: 'artist', item: artist };
      }
    }

    for (const song of bundle.songs) {
      const queryMatch = scoreEntityQueryMatch(
        query,
        song.title,
        song.artists.map((a) => a.name),
        song.album?.name
      );
      if (normQuery.length > 0 && queryMatch === 0) {
        continue;
      }
      const normTitle = normalizeSearchText(song.title);
      const foldedCleanTitle = foldStylizedText(stripFeaturedForMatch(song.title));
      const titleWordSet = new Set(expandMusicTokens(song.title));
      const titleWordHits = queryTokens.filter((t) =>
        expandMusicTokens(t).some((v) => scoreFuzzyTokenMatch(v, titleWordSet, foldedCleanTitle) >= 0.68)
      ).length;
      const isTitleMatched =
        normQuery.length > 0 &&
        (normTitle === normQuery ||
          foldedCleanTitle === foldedQuery ||
          (normQuery.length >= 3 && (normTitle.startsWith(normQuery) || foldedCleanTitle.startsWith(foldedQuery))) ||
          titleWordHits > 0);
      const cappedQueryMatch = isTitleMatched ? queryMatch + 160 : Math.min(queryMatch, 320);
      const artistAffinity =
        song.artists.reduce(
          (m, a) => Math.max(m, this.getEffectiveAffinity(a.name)),
          0
        ) * 0.35;
      const personalBonus = this.scoreTrackPersonalBonus(song, queryMatch, personalSignals) * 0.65;
      const sceneFit = spanishDom
        ? Math.min(14, Math.round(this.scoreTrackSceneFit(song) * 0.12))
        : 0;
      const popBoost = scoreTrackPopularityBoost(song);
      const score = cappedQueryMatch + popBoost + artistAffinity + personalBonus + sceneFit;
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = { kind: 'song', item: song };
      }
    }

    for (const album of bundle.albums) {
      const queryMatch = scoreEntityQueryMatch(
        query,
        album.title,
        album.artists.map((a) => a.name)
      );
      const artistAffinity =
        album.artists.reduce(
          (m, a) => Math.max(m, this.getEffectiveAffinity(a.name)),
          0
        ) * 0.25;
      // Slightly prefer matching the song over the album card when both cover the query
      const score = (queryMatch > 0 ? queryMatch - 10 : 0) + artistAffinity;
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = { kind: 'album', item: album };
      }
    }

    return bestCandidate ?? (bundle.songs[0] ? { kind: 'song', item: bundle.songs[0] } : undefined);
  }

  public async buildHomeShelves(signal?: AbortSignal): Promise<HomeEditorialShelf[]> {
    const now = new Date();
    const dailyKey = getDailyMixDateKey(now);
    const rollingWin = getRollingDaysWindow(now, 15);
    const rolling30Win = getRollingDaysWindow(now, 30);
    const currentYear = now.getFullYear();

    const makeTrackKey = (t: Track): string =>
      `${normalizeSearchText(t.title)}::${normalizeArtistKey(t.artists[0]?.name ?? '')}`;

    // Collect genuine user tracks from playlists, likes, and non-skip real play history
    const realHistoryTracks = this.history
      .filter((h) => h.signalType !== 'skip_early' && !isBrokenOrSyntheticTrack(h.track))
      .map((h) => h.track);
    const userOwnedTracksMap = new Map<string, Track>();
    const userOwnedKeys = new Set<string>();
    for (const t of [...this.userLikedTracks, ...this.userLibraryTracks, ...realHistoryTracks]) {
      if (!t?.id || isBrokenOrSyntheticTrack(t)) continue;
      const tk = makeTrackKey(t);
      if (!userOwnedTracksMap.has(t.id)) {
        userOwnedTracksMap.set(t.id, t);
      }
      userOwnedKeys.add(tk);
    }
    const userOwnedTracks = Array.from(userOwnedTracksMap.values());

    // Build genuine user artist taste profile:
    // 1. Explicit hearted favorite artists
    // 2. Artists with tracks in playlists / liked tracks (weighted by song count)
    // 3. Organic listened artists (playCount > 0 or non-seed score > 0)
    const artistStats = new Map<string, { displayName: string; id?: string; weight: number }>();
    const bumpUserArtist = (name?: string, delta = 1, id?: string) => {
      if (!name) return;
      const k = normalizeArtistKey(name);
      if (!k) return;
      const existing = artistStats.get(k);
      if (existing) {
        existing.weight += delta;
        if (!existing.id && id) existing.id = id;
      } else {
        artistStats.set(k, { displayName: name.trim(), id, weight: delta });
      }
    };

    for (const fa of this.favoriteArtists.values()) {
      bumpUserArtist(fa.artistName, 50, fa.artistId);
    }
    for (const t of this.userLikedTracks) {
      for (const a of t.artists) bumpUserArtist(a.name, 6, a.id);
    }
    for (const t of this.userLibraryTracks) {
      for (const a of t.artists) bumpUserArtist(a.name, 4, a.id);
    }
    for (const h of this.history) {
      if (h.signalType === 'skip_early' || isBrokenOrSyntheticTrack(h.track)) continue;
      for (const a of h.track.artists) bumpUserArtist(a.name, 2.5, a.id);
    }
    for (const rec of this.affinities.values()) {
      if (rec.playCount > 0 || (!rec.isSeed && rec.score > 0)) {
        bumpUserArtist(rec.artistName, Math.max(1, rec.score * 0.8 + rec.playCount * 2), rec.artistId);
      }
    }

    const hasRealUserTaste = artistStats.size > 0 || userOwnedTracks.length > 0;
    const rankedRealArtists = Array.from(artistStats.entries())
      .sort((a, b) => b[1].weight - a[1].weight)
      .map(([, v]) => v);

    const userCoreArtists: Array<{ displayName: string; id?: string }> = [...rankedRealArtists];
    const seenCoreKeys = new Set(userCoreArtists.map((a) => normalizeArtistKey(a.displayName)));
    if (!hasRealUserTaste) {
      for (const def of ['Cruzzi', 'La Pantera', 'Bad Bunny', 'Quevedo', 'Rels B', 'Saiko']) {
        const k = normalizeArtistKey(def);
        if (!seenCoreKeys.has(k)) {
          seenCoreKeys.add(k);
          userCoreArtists.push({ displayName: def });
        }
      }
    }

    const topArtist1 = userCoreArtists[0]?.displayName ?? 'Cruzzi';
    const topArtist2 = userCoreArtists[1]?.displayName ?? topArtist1;
    const topArtist3 = userCoreArtists[2]?.displayName ?? topArtist2;
    const topArtist4 = userCoreArtists[3]?.displayName ?? topArtist1;
    const topArtist5 = userCoreArtists[4]?.displayName ?? topArtist3;

    // Allowed artists set starts from user's own artists and expands only through real relatedArtists / collaborations
    const allowedTasteKeys = new Set<string>();
    const addAllowedArtist = (name?: string) => {
      if (!name) return;
      const k = normalizeArtistKey(name);
      if (k) allowedTasteKeys.add(k);
    };
    for (const a of userCoreArtists) addAllowedArtist(a.displayName);

    const isAllowedTrack = (t: Track | undefined | null): t is Track => {
      if (!t || !t.id || isBrokenOrSyntheticTrack(t)) return false;
      if (allowedTasteKeys.size === 0) return true;
      return t.artists.some((a) => {
        const ak = normalizeArtistKey(a.name);
        for (const allowed of allowedTasteKeys) {
          if (isSameArtistAlias(ak, allowed)) return true;
        }
        return false;
      });
    };

    const collectedTrackMap = new Map<string, Track>();
    const collectedByTitleKey = new Set<string>();
    const pushTrack = (
      t: Track | undefined | null,
      forceAllow = false,
      allowSynthetic = false
    ) => {
      if (!t || !t.id || !t.title) return;
      if (!allowSynthetic && isBrokenOrSyntheticTrack(t)) return;
      if (!forceAllow && hasRealUserTaste && !isAllowedTrack(t)) return;
      if (collectedTrackMap.has(t.id)) return;
      const tk = makeTrackKey(t);
      if (tk !== '::' && collectedByTitleKey.has(tk)) return;
      if (tk !== '::') collectedByTitleKey.add(tk);
      collectedTrackMap.set(t.id, t);
    };

    for (const t of userOwnedTracks) {
      pushTrack(t, true);
    }

    const recentReleasesMap = new Map<string, Track>();
    const recentTrackMeta = new Map<string, { tasteTier: number; source: string }>();
    const offGenreFallbackTracks = new Map<string, Track>();
    const collectedAlbums: AlbumSummary[] = [];
    const seenAlbumKeys = new Set<string>();
    const seenAlbumCoverKeys = new Set<string>();
    const isSingleOrTrackLikeAlbum = (al: AlbumSummary): boolean => {
      if (al.recordType === 'single') return true;
      if (typeof al.trackCount === 'number' && al.trackCount > 0 && al.trackCount <= 1) {
        return true;
      }
      const title = (al.title ?? '').trim();
      if (!title) return true;
      if (/\s*[-–—]\s*single\b/i.test(title)) return true;
      if (/\(\s*(?:feat\.?|ft\.?|with)\s+[^)]+\)/i.test(title)) return true;
      if (/\[\s*(?:feat\.?|ft\.?|with)\s+[^\]]+\]/i.test(title)) return true;
      return false;
    };
    const extractAlbumCoverSignature = (url?: string): string => {
      const clean = (url ?? '').trim();
      if (!clean) return '';
      const dzCover = clean.match(/\/cover\/([a-f0-9]{16,})/i);
      if (dzCover?.[1]) return `dz:${dzCover[1].toLowerCase()}`;
      return clean
        .replace(/\?.*$/, '')
        .replace(/\/\d+x\d+(?:-\d+-\d+-\d+-\d+)?(?=\.[a-z]+$)/i, '/_')
        .toLowerCase();
    };
    const pushAlbum = (al: AlbumSummary | undefined | null, forceAllow = false) => {
      if (!al || !al.id || !al.title) return;
      if (isSingleOrTrackLikeAlbum(al)) return;
      const belongs =
        forceAllow ||
        !hasRealUserTaste ||
        al.artists.some((a) => {
          const ak = normalizeArtistKey(a.name);
          for (const allowed of allowedTasteKeys) {
            if (isSameArtistAlias(ak, allowed)) return true;
          }
          return false;
        });
      if (!belongs) return;
      const leadArtistKey = normalizeArtistKey(al.artists[0]?.name ?? '');
      const aKey = `${normalizeSearchText(al.title)}::${leadArtistKey}`;
      const coverSig = extractAlbumCoverSignature(al.thumbnailUrl);
      const coverKey = coverSig ? `${leadArtistKey}::${coverSig}` : '';
      if (
        seenAlbumKeys.has(al.id) ||
        seenAlbumKeys.has(aKey) ||
        (coverKey && seenAlbumCoverKeys.has(coverKey))
      ) {
        return;
      }
      seenAlbumKeys.add(al.id);
      seenAlbumKeys.add(aKey);
      if (coverKey) seenAlbumCoverKeys.add(coverKey);
      collectedAlbums.push(al);
    };

    const emergingArtistsPool = new Map<string, { id?: string; name: string; score: number }>();
    const queueEmergingArtist = (name?: string, id?: string, score = 10) => {
      if (!name) return;
      const k = normalizeArtistKey(name);
      if (!k) return;
      addAllowedArtist(name);
      const prev = emergingArtistsPool.get(k);
      if (!prev || score > prev.score) {
        emergingArtistsPool.set(k, { id: id ?? prev?.id, name: name.trim(), score });
      }
    };

    const heardIds = new Set(this.history.map((h) => h.trackId));
    const heardKeys = new Set(this.history.map((h) => makeTrackKey(h.track)));
    const isUnheard = (t: Track): boolean => {
      if (heardIds.has(t.id)) return false;
      return !heardKeys.has(makeTrackKey(t));
    };
    const isInUserLibrary = (t: Track): boolean =>
      userOwnedTracksMap.has(t.id) || userOwnedKeys.has(makeTrackKey(t));

    if (this.musicProvider) {
      const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T | null> =>
        Promise.race([
          promise.catch(() => null),
          new Promise<null>((resolveTimeout) => setTimeout(() => resolveTimeout(null), ms)),
        ]);

      const runBoundedBatch = async <TItem, TOut>(
        items: readonly TItem[],
        concurrency: number,
        perItemMs: number,
        fn: (item: TItem, idx: number) => Promise<TOut>
      ): Promise<Array<TOut | null>> => {
        if (items.length === 0) return [];
        const results: Array<TOut | null> = new Array(items.length).fill(null);
        let cursor = 0;
        const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
          while (cursor < items.length) {
            if (signal?.aborted) break;
            const myIdx = cursor++;
            if (myIdx >= items.length) break;
            results[myIdx] = await withTimeout(fn(items[myIdx]!, myIdx), perItemMs);
          }
        });
        await Promise.all(workers);
        return results;
      };

      const coreBatch = userCoreArtists.slice(0, 10);
      const tailCoreArtists = userCoreArtists.slice(10, 90);
      const rotationSlot = Math.floor(now.getTime() / (6 * 60 * 60 * 1000));
      const rotationOffset = tailCoreArtists.length > 0 ? (rotationSlot * 12) % tailCoreArtists.length : 0;
      const rotatingLibraryBatch: Array<{ displayName: string; id?: string }> = [];
      for (let i = 0; i < Math.min(12, tailCoreArtists.length); i++) {
        rotatingLibraryBatch.push(tailCoreArtists[(rotationOffset + i) % tailCoreArtists.length]!);
      }
      const wave1Artists = [...coreBatch, ...rotatingLibraryBatch];
      const seedTrackCandidates = seededShuffle(userOwnedTracks, `seeds:${dailyKey}`).slice(0, 4);

      // Wave 1: Bounded parallel fetch of core + rotating playlist/library artists (avoids Deezer 50req/5s quota bursts), track radios, and external radar
      const [artistDetailsRaw, relatedTrackRaw, externalRadarRaw] = await Promise.all([
        runBoundedBatch(wave1Artists, 3, 4500, (a): Promise<unknown> =>
          typeof this.musicProvider!.getArtist === 'function'
            ? this.musicProvider!.getArtist!(a.id || a.displayName, signal, { name: a.displayName })
            : this.musicProvider!.search(a.displayName, 'song', signal)
        ),
        runBoundedBatch(seedTrackCandidates, 4, 2600, (t) =>
          this.musicProvider!.getRelated(t.id, signal)
        ),
        typeof this.musicProvider.getReleaseRadar === 'function'
          ? withTimeout(this.musicProvider.getReleaseRadar(signal), 12000).then((r) => r ?? [])
          : Promise.resolve([] as ExternalReleaseCandidate[]),
      ]);

      const artistDetails = artistDetailsRaw.map((val) =>
        val
          ? ({ status: 'fulfilled', value: val } as PromiseFulfilledResult<any>)
          : ({ status: 'rejected', reason: null } as PromiseRejectedResult)
      );
      const relatedTrackRes = relatedTrackRaw.map((val) =>
        val
          ? ({ status: 'fulfilled', value: val } as PromiseFulfilledResult<any>)
          : ({ status: 'rejected', reason: null } as PromiseRejectedResult)
      );

      const recentAlbumCandidates: AlbumSummary[] = [];

      for (const r of artistDetails) {
        if (r.status !== 'fulfilled' || !r.value) continue;
        const val = r.value as any;
        if (Array.isArray(val.topSongs)) {
          // ArtistDetail
          for (const t of val.topSongs) {
            for (const co of t.artists ?? []) addAllowedArtist(co.name);
            if (
              isReleaseDateInWindow(t.releaseDate, rollingWin.startIso, rollingWin.endIso) &&
              !recentReleasesMap.has(t.id)
            ) {
              recentReleasesMap.set(t.id, t);
              recentTrackMeta.set(t.id, { tasteTier: 3, source: 'artist_top_songs' });
            }
            pushTrack(t, true);
          }
          for (const ap of (val.appearances ?? []) as Track[]) {
            if (isBrokenOrSyntheticTrack(ap)) continue;
            for (const co of ap.artists ?? []) addAllowedArtist(co.name);
            if (
              isReleaseDateInWindow(ap.releaseDate, rollingWin.startIso, rollingWin.endIso) &&
              !recentReleasesMap.has(ap.id)
            ) {
              recentReleasesMap.set(ap.id, ap);
              recentTrackMeta.set(ap.id, { tasteTier: 3, source: 'artist_appearances' });
            }
            pushTrack(ap, true);
          }
          for (const rel of val.relatedArtists ?? []) {
            queueEmergingArtist(rel.name, rel.id, seenCoreKeys.has(normalizeArtistKey(rel.name)) ? 4 : 25);
          }
          for (const al of val.albums ?? []) {
            pushAlbum(al, true);
          }
          const combinedRels = [...(val.singles ?? []), ...(val.albums ?? [])];
          for (const al of combinedRels) {
            if (
              (al.year ?? 0) >= currentYear - 1 ||
              isReleaseDateInWindow(al.releaseDate, rolling30Win.startIso, rolling30Win.endIso)
            ) {
              recentAlbumCandidates.push(al);
            }
          }
        } else if (Array.isArray(val.songs)) {
          // Fallback SearchResultBundle
          for (const t of val.songs) {
            if (
              isReleaseDateInWindow(t.releaseDate, rollingWin.startIso, rollingWin.endIso) &&
              (!hasRealUserTaste || isAllowedTrack(t)) &&
              !recentReleasesMap.has(t.id)
            ) {
              recentReleasesMap.set(t.id, t);
              recentTrackMeta.set(t.id, { tasteTier: 3, source: 'artist_search_songs' });
            }
            pushTrack(t);
          }
          for (const al of val.albums ?? []) {
            pushAlbum(al);
          }
        }
      }

      for (const rel of relatedTrackRes) {
        if (rel.status !== 'fulfilled' || !rel.value) continue;
        for (const t of rel.value.tracks ?? []) {
          for (const a of t.artists ?? []) {
            queueEmergingArtist(a.name, a.id, seenCoreKeys.has(normalizeArtistKey(a.name)) ? 5 : 22);
          }
          pushTrack(t, true);
        }
        for (const ar of rel.value.artists ?? []) {
          queueEmergingArtist(ar.name, ar.id, seenCoreKeys.has(normalizeArtistKey(ar.name)) ? 5 : 28);
        }
      }

      // Score and filter external release radar (Apple ES / Deezer Novedades ES / Spotify / LaHiguera) with instant zero-search fast path for pre-built tracks
      const existingRecentKeys = new Set(
        Array.from(recentReleasesMap.values())
          .filter((t) => isReleaseDateInWindow(t.releaseDate, rollingWin.startIso, rollingWin.endIso))
          .map((t) => makeTrackKey(t))
      );
      const favArtistNorms = new Set(
        Array.from(this.favoriteArtists.values()).map((fa) => normalizeArtistKey(fa.artistName))
      );
      const isArtistInSet = (ak: string, set: Set<string>): boolean => {
        if (!ak) return false;
        if (set.has(ak)) return true;
        for (const k of set) {
          if (isSameArtistAlias(ak, k)) return true;
        }
        return false;
      };
      const isSpanishUrbanUser =
        !hasRealUserTaste ||
        Array.from(seenCoreKeys).some(
          (k) => KNOWN_ES_SCENE_ARTISTS.has(k) || (k === 'cruzzi' && KNOWN_ES_SCENE_ARTISTS.has('cruz cafune'))
        ) ||
        Array.from(favArtistNorms).some(
          (k) => KNOWN_ES_SCENE_ARTISTS.has(k) || (k === 'cruzzi' && KNOWN_ES_SCENE_ARTISTS.has('cruz cafune'))
        ) ||
        userOwnedTracks.some((t) => this.scoreTrackSceneFit(t) >= 30);

      const SPANISH_LATIN_RADAR_SOURCES = new Set([
        'spotify_novedades_es',
        'spotify_novedades_latin',
        'spotify_pegao',
        'deezer_novedades_es',
        'apple_es_top',
        'lahiguera_novedades',
        'lahiguera_canciones',
      ]);
      const GLOBAL_POP_RADAR_SOURCES = new Set(['spotify_nmf', 'deezer_radar_weekly']);

      const classifyRadarTasteTier = (artistNames: readonly string[], source: string): number => {
        for (const rawName of artistNames) {
          const subNames = rawName.split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bcon\b)\s*/i);
          const candidatesForArtist = subNames.length > 1 ? [rawName, ...subNames] : [rawName];
          for (const candName of candidatesForArtist) {
            const ak = normalizeArtistKey(candName);
            if (!ak) continue;
            if (hasRealUserTaste && (isArtistInSet(ak, favArtistNorms) || isArtistInSet(ak, seenCoreKeys))) {
              return 3;
            }
          }
        }
        for (const rawName of artistNames) {
          const subNames = rawName.split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bcon\b)\s*/i);
          const candidatesForArtist = subNames.length > 1 ? [rawName, ...subNames] : [rawName];
          for (const candName of candidatesForArtist) {
            const ak = normalizeArtistKey(candName);
            if (!ak) continue;
            if (
              isArtistInSet(ak, allowedTasteKeys) ||
              emergingArtistsPool.has(ak) ||
              (isSpanishUrbanUser &&
                (KNOWN_ES_SCENE_ARTISTS.has(ak) ||
                  Array.from(KNOWN_ES_SCENE_ARTISTS).some((sk) => isSameArtistAlias(ak, sk))))
            ) {
              return 2;
            }
          }
        }
        if (!hasRealUserTaste) return 1;
        if (isSpanishUrbanUser) {
          return SPANISH_LATIN_RADAR_SOURCES.has(source) ? 1 : 0;
        }
        return GLOBAL_POP_RADAR_SOURCES.has(source) ? 1 : 1;
      };

      const rawRadarList = Array.isArray(externalRadarRaw) ? externalRadarRaw : [];

      // Zero-search fast path: pre-built playable tracks within the 15-day window are routed by tasteTier
      // so off-genre global pop never pollutes allowedTasteKeys or crowds out scene/library tracks.
      for (const cand of rawRadarList) {
        const preTrack = cand?.track;
        if (!preTrack || isBrokenOrSyntheticTrack(preTrack)) continue;
        const effectiveDate =
          preTrack.releaseDate && isReleaseDateInWindow(preTrack.releaseDate, rollingWin.startIso, rollingWin.endIso)
            ? preTrack.releaseDate
            : cand.releaseDate && isReleaseDateInWindow(cand.releaseDate, rollingWin.startIso, rollingWin.endIso)
              ? cand.releaseDate
              : undefined;
        if (!effectiveDate) continue;
        const mergedTrackArtists = [...(preTrack.artists ?? [])];
        const existingArtistKeys = new Set(
          mergedTrackArtists.flatMap((a) =>
            a.name
              .split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bcon\b)\s*/i)
              .map((p) => normalizeArtistKey(p))
              .filter(Boolean)
          )
        );
        for (const candArtistName of cand.artists ?? []) {
          const ck = normalizeArtistKey(candArtistName);
          if (ck && !existingArtistKeys.has(ck)) {
            existingArtistKeys.add(ck);
            mergedTrackArtists.push({ name: candArtistName });
          }
        }
        const resolvedTrack: Track = {
          ...preTrack,
          artists: mergedTrackArtists,
          releaseDate: effectiveDate,
          releaseYear: Number.parseInt(effectiveDate.slice(0, 4), 10) || preTrack.releaseYear || currentYear,
        };
        const tier = classifyRadarTasteTier(
          resolvedTrack.artists.map((a) => a.name),
          cand.source
        );
        const prevMeta = recentTrackMeta.get(resolvedTrack.id);
        if (!prevMeta || tier >= prevMeta.tasteTier) {
          recentTrackMeta.set(resolvedTrack.id, { tasteTier: tier, source: cand.source });
        }
        if (tier >= 2 || !hasRealUserTaste) {
          for (const a of resolvedTrack.artists) addAllowedArtist(a.name);
        }
        const candKey = `${normalizeSearchText(resolvedTrack.title)}::${normalizeArtistKey(resolvedTrack.artists[0]?.name ?? cand.artists?.[0] ?? '')}`;
        if (tier >= 1) {
          if (candKey !== '::') existingRecentKeys.add(candKey);
          if (!recentReleasesMap.has(resolvedTrack.id)) {
            recentReleasesMap.set(resolvedTrack.id, resolvedTrack);
          }
          pushTrack(resolvedTrack, true);
        } else {
          if (!offGenreFallbackTracks.has(resolvedTrack.id)) {
            offGenreFallbackTracks.set(resolvedTrack.id, resolvedTrack);
          }
        }
      }

      const allowEditorialFill = rawRadarList.length >= 12;
      const matchedRadarCandidates = rawRadarList
        .map((cand) => {
          if (!cand?.title || !Array.isArray(cand.artists) || cand.artists.length === 0) return null;
          if (cand.track && !isBrokenOrSyntheticTrack(cand.track)) return null;
          if (cand.releaseDate && cand.releaseDate < rollingWin.startIso) return null;
          const candKey = `${normalizeSearchText(cand.title)}::${normalizeArtistKey(cand.artists[0] ?? '')}`;
          if (existingRecentKeys.has(candKey)) return null;

          let tasteScore = 0;
          let matchedArtistName: string | undefined;
          let bestTierWeight = 0;
          for (const rawName of cand.artists) {
            const subNames = rawName.split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bcon\b)\s*/i);
            const candidatesForArtist = subNames.length > 1 ? [rawName, ...subNames] : [rawName];
            for (const aName of candidatesForArtist) {
              const ak = normalizeArtistKey(aName);
              if (!ak) continue;
              if (isArtistInSet(ak, favArtistNorms) || isArtistInSet(ak, seenCoreKeys)) {
                tasteScore += 120;
                if (120 > bestTierWeight) {
                  bestTierWeight = 120;
                  matchedArtistName = aName;
                }
              } else if (isArtistInSet(ak, allowedTasteKeys) || emergingArtistsPool.has(ak)) {
                tasteScore += 68;
                if (68 > bestTierWeight) {
                  bestTierWeight = 68;
                  matchedArtistName = aName;
                }
              } else if (
                isSpanishUrbanUser &&
                (KNOWN_ES_SCENE_ARTISTS.has(ak) ||
                  Array.from(KNOWN_ES_SCENE_ARTISTS).some((sk) => isSameArtistAlias(ak, sk)))
              ) {
                tasteScore += 55;
                if (55 > bestTierWeight) {
                  bestTierWeight = 55;
                  matchedArtistName = aName;
                }
              }
            }
          }
          // Tier 4 broad fresh editorial fill so Descubre lo Nuevo reaches up to 50 tracks cleanly
          const isTier4AllowedSource =
            hasRealUserTaste && isSpanishUrbanUser
              ? cand.source === 'apple_es_top' ||
                cand.source === 'deezer_novedades_es' ||
                cand.source === 'spotify_novedades_es' ||
                cand.source === 'spotify_novedades_latin' ||
                cand.source === 'spotify_pegao' ||
                cand.source === 'lahiguera_canciones'
              : cand.source === 'apple_es_top' ||
                cand.source === 'deezer_novedades_es' ||
                cand.source === 'spotify_novedades_es' ||
                cand.source === 'spotify_novedades_latin' ||
                cand.source === 'lahiguera_canciones' ||
                cand.source === 'deezer_radar_weekly' ||
                cand.source === 'spotify_nmf';
          if (tasteScore <= 0 && allowEditorialFill && cand.releaseDate && isTier4AllowedSource) {
            tasteScore =
              cand.source === 'apple_es_top' ||
              cand.source === 'spotify_novedades_es' ||
              cand.source === 'spotify_novedades_latin'
                ? 26
                : 18;
            matchedArtistName = cand.artists[0]!;
          }
          if (tasteScore <= 0) return null;
          const hasStrongTasteOrScene = tasteScore >= 55;
          const pegaoBonus = cand.source === 'spotify_pegao' && hasStrongTasteOrScene ? 35 : 0;
          const datedFreshBonus = cand.releaseDate
            ? 120
            : cand.source === 'spotify_pegao' && hasStrongTasteOrScene
              ? 35
              : -80;
          return {
            cand,
            candKey,
            matchedArtistName: cand.artists[0] ?? matchedArtistName!,
            score: tasteScore + pegaoBonus + datedFreshBonus + cand.priority * 0.4,
          };
        })
        .filter(
          (
            x
          ): x is {
            cand: ExternalReleaseCandidate;
            candKey: string;
            matchedArtistName: string;
            score: number;
          } => Boolean(x)
        )
        .sort((a, b) => b.score - a.score);

      const dedupedRadarTargets: Array<{ cand: ExternalReleaseCandidate; queryArtist: string }> = [];
      const seenRadarTargetKeys = new Set<string>();
      for (const item of matchedRadarCandidates) {
        if (seenRadarTargetKeys.has(item.candKey)) continue;
        seenRadarTargetKeys.add(item.candKey);
        dedupedRadarTargets.push({ cand: item.cand, queryArtist: item.matchedArtistName });
        if (dedupedRadarTargets.length >= 28) break;
      }

      // Wave 2: Prioritize rolling 15-day (then 30-day) releases, resolve taste-matched radar drops, and emerging artists
      const allCandidateAlbums = [...recentAlbumCandidates, ...collectedAlbums].filter(
        (a, idx, arr) => arr.findIndex((x) => x.id === a.id) === idx
      );
      const recentWindowAlbums = allCandidateAlbums.filter((al) =>
        isReleaseDateInWindow(al.releaseDate, rollingWin.startIso, rollingWin.endIso)
      );
      const fallback30Albums =
        recentWindowAlbums.length >= 6
          ? []
          : allCandidateAlbums.filter(
              (al) =>
                !recentWindowAlbums.some((w) => w.id === al.id) &&
                isReleaseDateInWindow(al.releaseDate, rolling30Win.startIso, rolling30Win.endIso)
            );
      const prioritizedWindowAlbums = [...recentWindowAlbums, ...fallback30Albums];
      const nonWindowNewest = allCandidateAlbums
        .filter((al) => !prioritizedWindowAlbums.some((w) => w.id === al.id))
        .sort((a, b) => {
          const da = a.releaseDate ?? `${a.year ?? 0}-01-01`;
          const db = b.releaseDate ?? `${b.year ?? 0}-01-01`;
          return db.localeCompare(da);
        })
        .slice(0, prioritizedWindowAlbums.length < 4 ? 8 : 4);
      const newestReleaseTargets = [...prioritizedWindowAlbums.slice(0, 10), ...nonWindowNewest].slice(0, 14);
      const fetchedAlbumIds = new Set(newestReleaseTargets.map((al) => al.id));

      const emergingTargets = seededShuffle(
        Array.from(emergingArtistsPool.values())
          .filter((a) => !seenCoreKeys.has(normalizeArtistKey(a.name)))
          .sort((a, b) => b.score - a.score)
          .slice(0, 14),
        `emg:${dailyKey}`
      ).slice(0, 6);

      const extraTargets =
        emergingTargets.length > 0
          ? emergingTargets
          : coreBatch.slice(0, 4).map((a) => ({ id: a.id, name: a.displayName, score: 10 }));

      const [albumDetailRaw, emergingRaw, radarResolveRaw] = await Promise.all([
        typeof this.musicProvider.getAlbum === 'function' && newestReleaseTargets.length > 0
          ? runBoundedBatch(newestReleaseTargets, 4, 2800, (al) =>
              this.musicProvider!.getAlbum!(al.id, signal)
            )
          : Promise.resolve([]),
        runBoundedBatch(extraTargets, 3, 2600, (a): Promise<unknown> =>
          typeof this.musicProvider!.getArtist === 'function'
            ? this.musicProvider!.getArtist!(a.id || a.name, signal, { name: a.name })
            : this.musicProvider!.search(a.name, 'song', signal)
        ),
        dedupedRadarTargets.length > 0
          ? runBoundedBatch(dedupedRadarTargets, 4, 4000, (target) =>
              this.musicProvider!.search(
                `${target.queryArtist} ${target.cand.title}`.trim(),
                'song',
                signal
              )
            )
          : Promise.resolve([]),
      ]);

      const albumDetailRes = albumDetailRaw.map((val) =>
        val
          ? ({ status: 'fulfilled', value: val } as PromiseFulfilledResult<any>)
          : ({ status: 'rejected', reason: null } as PromiseRejectedResult)
      );
      const emergingRes = emergingRaw.map((val) =>
        val
          ? ({ status: 'fulfilled', value: val } as PromiseFulfilledResult<any>)
          : ({ status: 'rejected', reason: null } as PromiseRejectedResult)
      );
      const radarResolveRes = radarResolveRaw.map((val) =>
        val
          ? ({ status: 'fulfilled', value: val } as PromiseFulfilledResult<SearchResultBundle>)
          : ({ status: 'rejected', reason: null } as PromiseRejectedResult)
      );

      const stampAlbumTracks = (resVal: any, fallbackMeta?: AlbumSummary) => {
        if (!Array.isArray(resVal?.tracks)) return;
        const rawTracks = resVal.tracks as Track[];
        if (
          fallbackMeta?.id &&
          resVal.album?.id &&
          String(resVal.album.id) !== String(fallbackMeta.id) &&
          rawTracks.every((t) => isBrokenOrSyntheticTrack(t))
        ) {
          return;
        }
        const fallbackYear = resVal.album?.year ?? fallbackMeta?.year;
        const fallbackDate = resVal.album?.releaseDate ?? fallbackMeta?.releaseDate;
        for (const t of rawTracks) {
          if (isBrokenOrSyntheticTrack(t)) continue;
          const isStaleCatalogTrack =
            Boolean(t.releaseYear && fallbackYear && fallbackYear - t.releaseYear >= 2);
          let resolvedDate = t.releaseDate;
          if (!isStaleCatalogTrack && fallbackDate) {
            resolvedDate =
              resolvedDate && resolvedDate >= fallbackDate ? resolvedDate : fallbackDate;
          }
          const resolvedYear = resolvedDate
            ? Number(resolvedDate.slice(0, 4))
            : t.releaseYear ?? (!isStaleCatalogTrack ? fallbackYear : undefined);
          const enrichedTrack: Track = {
            ...t,
            ...(resolvedYear ? { releaseYear: resolvedYear } : {}),
            ...(resolvedDate ? { releaseDate: resolvedDate } : {}),
          };
          if (!recentReleasesMap.has(enrichedTrack.id)) {
            recentReleasesMap.set(enrichedTrack.id, enrichedTrack);
          }
          pushTrack(enrichedTrack, true);
        }
      };

      for (let i = 0; i < albumDetailRes.length; i++) {
        const res = albumDetailRes[i]!;
        if (res.status !== 'fulfilled' || !res.value) continue;
        stampAlbumTracks(res.value, newestReleaseTargets[i]);
      }

      // Resolve taste-matched external radar releases into playable catalog tracks with strict date validation
      const seventyFiveDaysAgoIso = getDailyMixDateKey(
        new Date(now.getFullYear(), now.getMonth(), now.getDate() - 75, 0, 0, 0, 0)
      );
      for (let i = 0; i < radarResolveRes.length; i++) {
        const res = radarResolveRes[i];
        const target = dedupedRadarTargets[i];
        if (!target || !res || res.status !== 'fulfilled' || !res.value) continue;
        const { cand } = target;
        const candTitleTokens = new Set(tokenizeNormalized(cand.title));
        const candTitleNorm = normalizeSearchText(cand.title);
        const candStrippedNorm = normalizeSearchText(stripTitleEditionSuffix(cand.title)) || candTitleNorm;
        const candArtistNorms = cand.artists.map((a) => normalizeArtistKey(a)).filter(Boolean);
        const matchedSong = (res.value.songs ?? []).find((song) => {
          if (isBrokenOrSyntheticTrack(song)) return false;
          const sTitleNorm = normalizeSearchText(song.title);
          const sStrippedNorm = normalizeSearchText(stripTitleEditionSuffix(song.title)) || sTitleNorm;
          if (!sTitleNorm) return false;
          if (candStrippedNorm.length <= 2 || candTitleNorm.length <= 2) {
            if (sStrippedNorm !== candStrippedNorm && sTitleNorm !== candTitleNorm) return false;
          } else {
            const titleContains =
              sTitleNorm === candTitleNorm ||
              sStrippedNorm === candStrippedNorm ||
              sTitleNorm.includes(candTitleNorm) ||
              candTitleNorm.includes(sTitleNorm);
            if (!titleContains) {
              const sTokens = tokenizeNormalized(song.title);
              const overlapCount = sTokens.filter((tok) => candTitleTokens.has(tok)).length;
              const ratio = candTitleTokens.size > 0 ? overlapCount / candTitleTokens.size : 0;
              if (ratio < 0.6) return false;
            }
          }
          return song.artists.some((sa) => {
            const subNames = sa.name.split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bcon\b)\s*/i);
            const candidatesForArtist = subNames.length > 1 ? [sa.name, ...subNames] : [sa.name];
            return candidatesForArtist.some((cn) => {
              const sak = normalizeArtistKey(cn);
              return candArtistNorms.some((ck) => isSameArtistAlias(sak, ck));
            });
          });
        });
        if (!matchedSong) continue;

        const songHasWindowDate = isReleaseDateInWindow(
          matchedSong.releaseDate,
          rollingWin.startIso,
          rollingWin.endIso
        );
        const candHasWindowDate = isReleaseDateInWindow(
          cand.releaseDate,
          rollingWin.startIso,
          rollingWin.endIso
        );

        // Strict <= 15-day rule: catalog song MUST have a verified releaseDate inside the 15-day window
        // (except explicit single-track editorial feeds like apple_es_top / lahiguera_novedades where matchedSong omitted releaseDate)
        let resolvedDate: string | undefined;
        if (songHasWindowDate) {
          resolvedDate = matchedSong.releaseDate;
        } else if (matchedSong.releaseDate) {
          continue;
        } else if (
          candHasWindowDate &&
          (cand.source === 'apple_es_top' ||
            cand.source === 'lahiguera_novedades' ||
            cand.source === 'deezer_novedades_es') &&
          (!matchedSong.releaseYear || matchedSong.releaseYear >= currentYear)
        ) {
          resolvedDate = cand.releaseDate;
        } else {
          continue;
        }

        const resolvedTrack: Track = {
          ...matchedSong,
          ...(resolvedDate
            ? {
                releaseDate: resolvedDate,
                releaseYear: Number(resolvedDate.slice(0, 4)),
              }
            : {}),
        };
        const tier = classifyRadarTasteTier(
          resolvedTrack.artists.map((a) => a.name),
          cand.source
        );
        const prevMeta = recentTrackMeta.get(resolvedTrack.id);
        if (!prevMeta || tier >= prevMeta.tasteTier) {
          recentTrackMeta.set(resolvedTrack.id, { tasteTier: tier, source: cand.source });
        }
        if (tier >= 2 || !hasRealUserTaste) {
          for (const a of resolvedTrack.artists) addAllowedArtist(a.name);
        }
        if (tier >= 1) {
          if (!recentReleasesMap.has(resolvedTrack.id)) {
            recentReleasesMap.set(resolvedTrack.id, resolvedTrack);
          }
          pushTrack(resolvedTrack, true);
        } else {
          if (!offGenreFallbackTracks.has(resolvedTrack.id)) {
            offGenreFallbackTracks.set(resolvedTrack.id, resolvedTrack);
          }
        }
      }

      const secondWaveSeeds: Track[] = [];
      const emergingWeeklyAlbums: AlbumSummary[] = [];
      const secondDegreeEmerging = new Map<string, { id?: string; name: string }>();
      const seenEmergingKeys = new Set(extraTargets.map((e) => normalizeArtistKey(e.name)));

      for (const r of emergingRes) {
        if (r.status !== 'fulfilled' || !r.value) continue;
        const val = r.value as any;
        const songs: Track[] = Array.isArray(val.topSongs)
          ? val.topSongs
          : Array.isArray(val.songs)
            ? val.songs
            : [];
        for (const t of songs) {
          pushTrack(t, true);
          if (secondWaveSeeds.length < 10 && !userOwnedTracksMap.has(t.id)) {
            secondWaveSeeds.push(t);
          }
        }
        for (const ap of (val.appearances ?? []) as Track[]) {
          if (isBrokenOrSyntheticTrack(ap)) continue;
          for (const co of ap.artists ?? []) addAllowedArtist(co.name);
          if (!recentReleasesMap.has(ap.id)) recentReleasesMap.set(ap.id, ap);
          pushTrack(ap, true);
        }
        for (const al of (val.albums ?? []) as AlbumSummary[]) {
          pushAlbum(al, true);
        }
        for (const al of [...(val.singles ?? []), ...(val.albums ?? [])] as AlbumSummary[]) {
          if (
            !fetchedAlbumIds.has(al.id) &&
            isReleaseDateInWindow(al.releaseDate, rolling30Win.startIso, rolling30Win.endIso)
          ) {
            fetchedAlbumIds.add(al.id);
            emergingWeeklyAlbums.push(al);
          }
        }
        for (const rel of val.relatedArtists ?? []) {
          addAllowedArtist(rel.name);
          const rk = normalizeArtistKey(rel.name);
          if (
            rk &&
            !seenCoreKeys.has(rk) &&
            !seenEmergingKeys.has(rk) &&
            !secondDegreeEmerging.has(rk)
          ) {
            secondDegreeEmerging.set(rk, { id: rel.id, name: rel.name });
          }
        }
      }

      const countUnheardFresh = () => {
        let count = 0;
        for (const t of collectedTrackMap.values()) {
          if (!isInUserLibrary(t) && isUnheard(t)) count++;
        }
        return count;
      };

      // Wave 3: Fetch deeper discovery graph if catalog is under 120 OR heavy-library user has < 140 fresh unheard candidates
      const needDeepWave3 = collectedTrackMap.size < 120 || countUnheardFresh() < 140;
      const wave3AlbumBatch =
        needDeepWave3 && typeof this.musicProvider.getAlbum === 'function'
          ? emergingWeeklyAlbums.slice(0, 4)
          : [];
      const wave3RelatedSeeds = needDeepWave3 ? secondWaveSeeds.slice(0, 6) : [];
      const wave3SecondDegArtists = needDeepWave3
        ? seededShuffle(Array.from(secondDegreeEmerging.values()), `deg2:${dailyKey}`).slice(0, 8)
        : [];

      if (wave3AlbumBatch.length > 0 || wave3RelatedSeeds.length > 0 || wave3SecondDegArtists.length > 0) {
        const [emgAlbumRes, relSeedRes, deg2Res] = await Promise.all([
          wave3AlbumBatch.length > 0
            ? withTimeout(
                Promise.allSettled(wave3AlbumBatch.map((al) => this.musicProvider!.getAlbum!(al.id, signal))),
                1800
              ).then((r) => r ?? [])
            : Promise.resolve([] as PromiseSettledResult<any>[]),
          wave3RelatedSeeds.length > 0
            ? withTimeout(
                Promise.allSettled(wave3RelatedSeeds.map((t) => this.musicProvider!.getRelated(t.id, signal))),
                1800
              ).then((r) => r ?? [])
            : Promise.resolve([] as PromiseSettledResult<any>[]),
          wave3SecondDegArtists.length > 0
            ? withTimeout(
                Promise.allSettled(
                  wave3SecondDegArtists.map((a) =>
                    typeof this.musicProvider!.getArtist === 'function'
                      ? this.musicProvider!.getArtist!(a.id || a.name, signal, { name: a.name })
                      : this.musicProvider!.search(a.name, 'song', signal)
                  )
                ),
                1800
              ).then((r) => r ?? [])
            : Promise.resolve([] as PromiseSettledResult<any>[]),
        ]);

        for (let i = 0; i < emgAlbumRes.length; i++) {
          const r = emgAlbumRes[i]!;
          if (r.status === 'fulfilled' && r.value) {
            stampAlbumTracks(r.value, wave3AlbumBatch[i]);
          }
        }
        for (const r of relSeedRes) {
          if (r.status !== 'fulfilled' || !r.value) continue;
          for (const t of r.value.tracks ?? []) {
            for (const a of t.artists ?? []) addAllowedArtist(a.name);
            pushTrack(t, true);
          }
        }
        for (const r of deg2Res) {
          if (r.status !== 'fulfilled' || !r.value) continue;
          const val = r.value as any;
          const songs: Track[] = Array.isArray(val.topSongs)
            ? val.topSongs
            : Array.isArray(val.songs)
              ? val.songs
              : [];
          for (const t of songs) {
            for (const a of t.artists ?? []) addAllowedArtist(a.name);
            pushTrack(t, true);
          }
        }
      }

      // Wave 3b (Heavy-Library Expansion): when user owns 300-2000+ songs leaving too few unheard tracks,
      // expand from charts/HomeFeed & additional second-degree artists bypassing taste gate.
      if (countUnheardFresh() < 60 && !signal?.aborted) {
        const extraDeg2 = seededShuffle(Array.from(secondDegreeEmerging.values()), `deg2b:${dailyKey}`)
          .slice(8, 12);
        const [extraFeedRes, extraArtistSearchRes] = await Promise.all([
          typeof this.musicProvider.getHomeFeed === 'function'
            ? withTimeout(this.musicProvider.getHomeFeed(undefined, signal).catch(() => null), 1600)
            : Promise.resolve(null),
          extraDeg2.length > 0
            ? withTimeout(
                Promise.allSettled(
                  extraDeg2.map((a) =>
                    typeof this.musicProvider!.getArtist === 'function'
                      ? this.musicProvider!.getArtist!(a.id || a.name, signal, { name: a.name })
                      : this.musicProvider!.search(a.name, 'song', signal)
                  )
                ),
                1600
              ).then((r) => r ?? [])
            : Promise.resolve([] as PromiseSettledResult<any>[]),
        ]);
        for (const shelf of extraFeedRes?.shelves ?? []) {
          for (const item of shelf.items ?? []) {
            if (item && typeof item === 'object' && 'durationSec' in item && 'title' in item) {
              pushTrack(item as Track, true);
            }
          }
        }
        for (const r of extraArtistSearchRes) {
          if (r.status !== 'fulfilled' || !r.value) continue;
          const val = r.value as any;
          const songs: Track[] = Array.isArray(val.topSongs)
            ? val.topSongs
            : Array.isArray(val.songs)
              ? val.songs
              : [];
          for (const t of songs) {
            pushTrack(t, true);
          }
        }
      }

      // Offline / jsdom cold-start safety net: only when library has no taste or live artist lookup yielded 0 tracks
      const isTotallyOffline = collectedTrackMap.size === 0;
      if (isTotallyOffline || (!hasRealUserTaste && collectedTrackMap.size < 8)) {
        if (typeof this.musicProvider.getHomeFeed === 'function') {
          const fallbackFeed = await this.musicProvider.getHomeFeed(undefined, signal).catch(() => null);
          for (const shelf of fallbackFeed?.shelves ?? []) {
            for (const item of shelf.items ?? []) {
              if (item && typeof item === 'object' && 'durationSec' in item && 'title' in item) {
                pushTrack(item as Track, true, isTotallyOffline);
              }
            }
          }
        }
        if (collectedTrackMap.size < 8 && !hasRealUserTaste) {
          const seedSearch = await this.musicProvider.search(topArtist1, 'song', signal).catch(() => null);
          for (const t of seedSearch?.songs ?? []) {
            pushTrack(t, true, isTotallyOffline);
          }
        }
      }
    }

    const catalogSongs = this.rerankTracks(Array.from(collectedTrackMap.values()), {
      maxPerArtistInWindow: 3,
      limit: userOwnedTracksMap.size >= 300 ? 700 : 460,
    });
    const catalogAlbums = collectedAlbums
      .sort((a, b) => {
        const da = a.releaseDate ?? `${a.year ?? 0}-01-01`;
        const db = b.releaseDate ?? `${b.year ?? 0}-01-01`;
        return db.localeCompare(da);
      })
      .slice(0, 14);

    // Escuchar de nuevo
    const listenAgainTracks: Track[] = [];
    const seenListenIds = new Set<string>();
    const hasLiveCatalog = catalogSongs.some((t) => !isBrokenOrSyntheticTrack(t));

    for (const h of this.history) {
      if (
        h.signalType !== 'skip_early' &&
        !seenListenIds.has(h.track.id) &&
        (!hasLiveCatalog || !isBrokenOrSyntheticTrack(h.track))
      ) {
        seenListenIds.add(h.track.id);
        listenAgainTracks.push(h.track);
      }
    }
    for (const t of [...this.userLikedTracks, ...catalogSongs]) {
      if (!seenListenIds.has(t.id) && listenAgainTracks.length < 8) {
        seenListenIds.add(t.id);
        listenAgainTracks.push(t);
      }
    }

    const matchArtistInList = (track: Track, targets: readonly string[]): boolean => {
      const targetNorms = targets.map((t) => normalizeArtistKey(t)).filter(Boolean);
      return track.artists.some((a) => {
        const ak = normalizeArtistKey(a.name);
        return targetNorms.some((tk) => isSameArtistAlias(ak, tk));
      });
    };

    const pickDistinctMixTracks = (
      primaryPool: readonly Track[],
      fallbackPool: readonly Track[],
      seed: string,
      maxCount: number,
      sharedUsedIds?: Set<string>,
      sharedUsedKeys?: Set<string>,
      maxPerArtist = 4
    ): Track[] => {
      const shuffledPrimary = seededShuffle(primaryPool, seed);
      const shuffledFallback = seededShuffle(fallbackPool, `${seed}:fb`);
      const out: Track[] = [];
      const localIds = new Set<string>();
      const localKeys = new Set<string>();
      const artistCounts = new Map<string, number>();

      const addList = (list: readonly Track[], enforceArtistCap: boolean) => {
        for (const t of list) {
          if (!t?.id) continue;
          if (localIds.has(t.id) || sharedUsedIds?.has(t.id)) continue;
          const k = makeTrackKey(t);
          if (localKeys.has(k) || sharedUsedKeys?.has(k)) continue;
          const pArtist = normalizeArtistKey(t.artists[0]?.name ?? '');
          if (enforceArtistCap && pArtist && (artistCounts.get(pArtist) ?? 0) >= maxPerArtist) {
            continue;
          }
          localIds.add(t.id);
          localKeys.add(k);
          sharedUsedIds?.add(t.id);
          sharedUsedKeys?.add(k);
          if (pArtist) artistCounts.set(pArtist, (artistCounts.get(pArtist) ?? 0) + 1);
          out.push(t);
          if (out.length >= maxCount) return;
        }
      };

      addList(shuffledPrimary, true);
      if (out.length < maxCount) addList(shuffledFallback, true);
      if (out.length < maxCount) addList([...shuffledPrimary, ...shuffledFallback], false);
      return out;
    };

    // 1. Descubre lo Nuevo (Rolling 15-day window before today, including guest feat/collabs & radar drops)
    const favArtistKeysForScoring = new Set(
      Array.from(this.favoriteArtists.values()).map((fa) => normalizeArtistKey(fa.artistName))
    );
    const hasKeyInSet = (ak: string, set: Set<string>): boolean => {
      if (!ak) return false;
      if (set.has(ak)) return true;
      for (const k of set) {
        if (isSameArtistAlias(ak, k)) return true;
      }
      return false;
    };

    const recentPoolMap = new Map<string, Track>();
    for (const t of recentReleasesMap.values()) {
      if (!isBrokenOrSyntheticTrack(t)) recentPoolMap.set(t.id, t);
    }
    for (const t of catalogSongs) {
      if (!isBrokenOrSyntheticTrack(t) && (!hasRealUserTaste || isAllowedTrack(t)) && !recentPoolMap.has(t.id)) {
        recentPoolMap.set(t.id, t);
      }
    }
    const allDatedPool = Array.from(recentPoolMap.values());
    // Hard invariant: ONLY releases strictly within the rolling 15-day window may enter Descubre lo Nuevo
    const strictRecentTracksBase = allDatedPool.filter((t) =>
      isReleaseDateInWindow(t.releaseDate, rollingWin.startIso, rollingWin.endIso)
    );

    const datedOffGenrePool =
      strictRecentTracksBase.length < 20
        ? Array.from(offGenreFallbackTracks.values()).filter(
            (t) =>
              !isBrokenOrSyntheticTrack(t) &&
              !recentPoolMap.has(t.id) &&
              isReleaseDateInWindow(t.releaseDate, rollingWin.startIso, rollingWin.endIso)
          )
        : [];
    const strictRecentTracks =
      strictRecentTracksBase.length < 20 && datedOffGenrePool.length > 0
        ? [...strictRecentTracksBase, ...datedOffGenrePool.slice(0, 20 - strictRecentTracksBase.length)]
        : strictRecentTracksBase;

    const nowDayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const scoreRecentRelease = (t: Track): number => {
      let sc = 0;
      let hasCore = false;
      let hasFav = false;
      let hasTier2 = false;
      let hasScene = false;
      const isAllowedEditorial = isAllowedTrack(t);
      const trackMeta = recentTrackMeta.get(t.id);
      for (const a of t.artists) {
        const subNames = a.name.split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bcon\b)\s*/i);
        const candidatesForArtist = subNames.length > 1 ? [a.name, ...subNames] : [a.name];
        for (const candName of candidatesForArtist) {
          const ak = normalizeArtistKey(candName);
          if (!ak) continue;
          if (hasKeyInSet(ak, favArtistKeysForScoring)) {
            hasFav = true;
            hasCore = true;
          } else if (hasRealUserTaste && hasKeyInSet(ak, seenCoreKeys)) {
            hasCore = true;
          } else if (hasKeyInSet(ak, allowedTasteKeys)) {
            hasTier2 = true;
          }
          if (
            KNOWN_ES_SCENE_ARTISTS.has(ak) ||
            Array.from(KNOWN_ES_SCENE_ARTISTS).some((sk) => isSameArtistAlias(ak, sk))
          ) {
            hasScene = true;
          }
        }
      }
      if (hasFav) sc += 140;
      else if (hasCore) sc += 110;
      else if (hasTier2 || hasScene || (trackMeta?.tasteTier ?? 0) >= 2) sc += 70;
      else if (
        (trackMeta?.tasteTier ?? -1) >= 1 ||
        (!hasRealUserTaste && isAllowedEditorial)
      ) {
        sc += 20;
      } else if (trackMeta?.tasteTier === 0 && hasRealUserTaste) {
        sc -= 60;
      } else if (isAllowedEditorial) {
        sc += 10;
      }
      if (isUnheard(t)) sc += 14;
      const primaryKey = normalizeArtistKey(t.artists[0]?.name ?? '');
      if (t.artists.length > 1 || (hasCore && !hasKeyInSet(primaryKey, seenCoreKeys))) {
        sc += 10;
      }
      const iso = (t.releaseDate ?? '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
        const parts = iso.split('-').map((n) => Number.parseInt(n, 10));
        const relMs = new Date(parts[0]!, (parts[1]! || 1) - 1, parts[2]! || 1).getTime();
        const daysSince = Math.max(0, Math.floor((nowDayMs - relMs) / 86_400_000));
        sc += Math.max(0, 30 - daysSince * 2);
      }
      return sc;
    };

    const orderedRecent = [...strictRecentTracks].sort((a, b) => {
      const diff = scoreRecentRelease(b) - scoreRecentRelease(a);
      if (diff !== 0) return diff;
      return (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '');
    });
    const seenRecentIds = new Set<string>();
    const seenRecentKeys = new Set<string>();
    const recentArtistCounts = new Map<string, number>();
    const radarTracks: Track[] = [];
    for (const t of orderedRecent) {
      if (!t?.id || seenRecentIds.has(t.id)) continue;
      const tk = makeTrackKey(t);
      if (tk !== '::' && seenRecentKeys.has(tk)) continue;
      const pArtist = normalizeArtistKey(t.artists[0]?.name ?? '');
      if (pArtist && (recentArtistCounts.get(pArtist) ?? 0) >= 3) continue;
      seenRecentIds.add(t.id);
      if (tk !== '::') seenRecentKeys.add(tk);
      if (pArtist) recentArtistCounts.set(pArtist, (recentArtistCounts.get(pArtist) ?? 0) + 1);
      radarTracks.push(t);
      if (radarTracks.length >= 50) break;
    }

    // 2. Daily Mix (100 songs: ~40 from user's playlists/likes/history + ~60 personalized recommendations)
    const DAILY_TARGET = 100;
    const usedDailyMixIds = new Set<string>();
    const usedDailyMixKeys = new Set<string>();

    const freshDiscoveries = catalogSongs.filter((t) => !isInUserLibrary(t));
    const familiarPrimary = catalogSongs.filter((t) => isInUserLibrary(t));
    const familiarPool =
      familiarPrimary.length >= 20
        ? familiarPrimary
        : [...familiarPrimary, ...userOwnedTracks.filter((t) => !isBrokenOrSyntheticTrack(t))];

    const familiarQuota = Math.min(40, familiarPool.length);
    const familiarSlice = pickDistinctMixTracks(
      familiarPool,
      userOwnedTracks,
      `dailymix:fam:${dailyKey}`,
      familiarQuota,
      usedDailyMixIds,
      usedDailyMixKeys,
      5
    );
    const freshSlice = pickDistinctMixTracks(
      freshDiscoveries,
      catalogSongs,
      `dailymix:fresh:${dailyKey}`,
      DAILY_TARGET - familiarSlice.length,
      usedDailyMixIds,
      usedDailyMixKeys,
      4
    );

    const dailyMixTracks: Track[] = [];
    let fIdx = 0;
    let nIdx = 0;
    while (dailyMixTracks.length < DAILY_TARGET && (fIdx < familiarSlice.length || nIdx < freshSlice.length)) {
      for (let k = 0; k < 2 && fIdx < familiarSlice.length && dailyMixTracks.length < DAILY_TARGET; k++) {
        dailyMixTracks.push(familiarSlice[fIdx++]!);
      }
      for (let k = 0; k < 3 && nIdx < freshSlice.length && dailyMixTracks.length < DAILY_TARGET; k++) {
        dailyMixTracks.push(freshSlice[nIdx++]!);
      }
    }

    if (dailyMixTracks.length < 30) {
      const dmBackfillPool = [
        ...userOwnedTracks,
        ...Array.from(collectedTrackMap.values()),
        ...catalogSongs,
      ];
      for (const t of dmBackfillPool) {
        if (dailyMixTracks.length >= Math.min(50, DAILY_TARGET)) break;
        if (!t?.id || isBrokenOrSyntheticTrack(t)) continue;
        const tk = makeTrackKey(t);
        if (usedDailyMixIds.has(t.id) || (tk !== '::' && usedDailyMixKeys.has(tk))) continue;
        usedDailyMixIds.add(t.id);
        if (tk !== '::') usedDailyMixKeys.add(tk);
        dailyMixTracks.push(t);
      }
    }

    // 3. Daily Discover (100 songs: STRICTLY NOT in user's playlists/likes AND NOT previously listened,
    // prioritizing emerging & adventurous adjacent styles aligned with user taste!)
    const strictlyUnheardPool = catalogSongs.filter(
      (t) => !isInUserLibrary(t) && isUnheard(t) && !usedDailyMixIds.has(t.id) && !usedDailyMixKeys.has(makeTrackKey(t))
    );
    const adventurousEmerging = strictlyUnheardPool.filter(
      (t) => !seenCoreKeys.has(normalizeArtistKey(t.artists[0]?.name ?? ''))
    );
    const coreUnheardFallback = strictlyUnheardPool.filter((t) =>
      seenCoreKeys.has(normalizeArtistKey(t.artists[0]?.name ?? ''))
    );

    const dailyDiscoverTracks = pickDistinctMixTracks(
      adventurousEmerging,
      coreUnheardFallback,
      `discover100:${dailyKey}`,
      DAILY_TARGET,
      usedDailyMixIds,
      usedDailyMixKeys,
      3
    );

    if (dailyDiscoverTracks.length < 25) {
      const haveIds = new Set(dailyDiscoverTracks.map((t) => t.id));
      const haveKeys = new Set(dailyDiscoverTracks.map((t) => makeTrackKey(t)));
      const appendUniquePool = (pool: readonly Track[]) => {
        for (const t of pool) {
          if (!t?.id || isBrokenOrSyntheticTrack(t) || isInUserLibrary(t)) continue;
          const k = makeTrackKey(t);
          if (haveIds.has(t.id) || (k !== '::' && haveKeys.has(k))) continue;
          haveIds.add(t.id);
          if (k !== '::') haveKeys.add(k);
          dailyDiscoverTracks.push(t);
          if (dailyDiscoverTracks.length >= DAILY_TARGET) return;
        }
      };

      const unheardNonLibraryFallback = [
        ...catalogSongs,
        ...Array.from(collectedTrackMap.values()),
        ...Array.from(recentReleasesMap.values()),
        ...Array.from(offGenreFallbackTracks.values()),
      ].filter((t) => !isBrokenOrSyntheticTrack(t) && !isInUserLibrary(t) && isUnheard(t));
      appendUniquePool(unheardNonLibraryFallback);

      if (dailyDiscoverTracks.length < 25) {
        const nonLibraryAnyPool = [
          ...catalogSongs,
          ...Array.from(collectedTrackMap.values()),
          ...Array.from(offGenreFallbackTracks.values()),
        ].filter((t) => !isBrokenOrSyntheticTrack(t) && !isInUserLibrary(t));
        appendUniquePool(nonLibraryAnyPool);
      }
    }

    const mixes: HomeEditorialMix[] = [
      {
        id: 'mix_descubre_lo_nuevo',
        title: 'Descubre lo Nuevo',
        subtitle:
          radarTracks.length > 0
            ? `Estrenos y colaboraciones de los últimos 15 días (${rollingWin.rangeLabel}) · Actualizada cada día`
            : 'Sin estrenos recientes de los últimos 15 días · Actualizada cada día',
        badge: 'ÚLTIMOS 15 DÍAS',
        coverUrl:
          radarTracks[0]?.thumbnailHighUrl ??
          radarTracks[0]?.thumbnailUrl ??
          catalogSongs[0]?.thumbnailUrl ??
          '',
        accentColor: MIX_PALETTES[4]!,
        tracks: radarTracks,
      },
      {
        id: 'mix_daily_mix',
        title: 'Daily Mix',
        subtitle: `${topArtist1}, ${topArtist2}, ${topArtist3} y recomendaciones para ti · ${dailyMixTracks.length} temas`,
        badge: 'DAILY MIX',
        coverUrl:
          dailyMixTracks[0]?.thumbnailHighUrl ??
          dailyMixTracks[0]?.thumbnailUrl ??
          catalogSongs[0]?.thumbnailUrl ??
          '',
        accentColor: MIX_PALETTES[0]!,
        tracks: dailyMixTracks,
      },
      {
        id: 'mix_daily_discover',
        title: 'Daily Discover',
        subtitle: `${dailyDiscoverTracks.length} descubrimientos inéditos, emergentes y nuevos sonidos para ti`,
        badge: 'DAILY DISCOVER',
        coverUrl:
          dailyDiscoverTracks[0]?.thumbnailHighUrl ??
          dailyDiscoverTracks[0]?.thumbnailUrl ??
          catalogSongs[1]?.thumbnailUrl ??
          '',
        accentColor: MIX_PALETTES[1]!,
        tracks: dailyDiscoverTracks,
      },
    ];

    // 4. Bold general personalized discovery across ALL user music + emerging artists
    // (replaces single-artist "Porque escuchaste a SAIKO")
    const boldPool = catalogSongs.filter((t) => !isInUserLibrary(t) && isUnheard(t));
    const boldDiscoverTracks = pickDistinctMixTracks(
      boldPool.length >= 8 ? boldPool : freshDiscoveries,
      catalogSongs,
      `discover:${dailyKey}`,
      16,
      undefined,
      undefined,
      2
    );

    const shelves: HomeEditorialShelf[] = [
      {
        id: 'shelf_listen_again',
        kind: 'listen_again',
        title: 'Escuchar de nuevo',
        subtitle: 'Tus temas recientes y favoritos al instante',
        tracks: listenAgainTracks.slice(0, 8),
      },
      {
        id: 'shelf_mixes_for_you',
        kind: 'mixes_for_you',
        title: 'Mixes para ti',
        subtitle: 'Estrenos de los últimos 15 días, tu Daily Mix y Daily Discover de 100 temas',
        mixes,
      },
      {
        id: 'shelf_because_you_listened',
        kind: 'because_you_listened',
        title: 'Recomendado para ti',
        subtitle: 'Descubrimientos y artistas emergentes basados en toda tu música',
        tracks: boldDiscoverTracks.slice(0, 12),
      },
      {
        id: 'shelf_favorite_new_releases',
        kind: 'favorite_new_releases',
        title: 'Álbumes para ti',
        subtitle: `Discos esenciales de ${topArtist1}, ${topArtist2} y tu escena`,
        albums: catalogAlbums,
        tracks: (radarTracks.length > 0 ? radarTracks : freshDiscoveries).slice(0, 8),
      },
    ];

    return shelves;
  }

  public async updateSeedArtists(seeds: SeedArtistConfig[]): Promise<void> {
    this.seeds.clear();
    for (const s of seeds) {
      const key = normalizeArtistKey(s.displayName);
      if (!key) continue;
      this.seeds.set(key, {
        ...s,
        artistKey: key,
      });
    }
    if (this.storage?.saveSeeds) {
      await this.storage.saveSeeds(Array.from(this.seeds.values()));
    }
  }

  public getSeedArtists(): SeedArtistConfig[] {
    return Array.from(this.seeds.values());
  }

  public getAffinityProfile(): ArtistAffinityRecord[] {
    const nowMs = Date.now();
    const merged = new Map<string, ArtistAffinityRecord>();

    for (const seed of this.seeds.values()) {
      merged.set(seed.artistKey, {
        artistKey: seed.artistKey,
        artistName: seed.displayName,
        artistId: seed.artistId,
        score: this.getEffectiveAffinity(seed.displayName, nowMs),
        genres: [...seed.genres],
        playCount: 0,
        skipCount: 0,
        isSeed: true,
        updatedAt: new Date(nowMs).toISOString(),
      });
    }

    for (const [key, rec] of this.affinities.entries()) {
      merged.set(key, {
        ...rec,
        score: this.getEffectiveAffinity(rec.artistName, nowMs),
      });
    }

    return Array.from(merged.values()).sort((a, b) => b.score - a.score);
  }

  public async clearPlayHistory(): Promise<void> {
    this.history = [];
    if (this.storage) {
      await this.storage.saveHistory([]);
    }
  }

  public async resetTastes(): Promise<void> {
    this.affinities.clear();
    this.history = [];
    this.seeds.clear();
    for (const seed of DEFAULT_SPANISH_URBAN_SEEDS) {
      const key = normalizeArtistKey(seed.displayName);
      this.seeds.set(key, { ...seed, artistKey: key });
    }
    if (this.storage) {
      await Promise.all([
        this.storage.saveAffinities([]),
        this.storage.saveHistory([]),
        this.storage.saveSeeds ? this.storage.saveSeeds(Array.from(this.seeds.values())) : Promise.resolve(),
      ]);
    }
  }

  private getRankedArtists(): Array<{ key: string; name: string; affinity: number }> {
    const names = new Map<string, string>();
    for (const s of this.seeds.values()) {
      names.set(s.artistKey, s.displayName);
    }
    for (const a of this.affinities.values()) {
      names.set(a.artistKey, a.artistName);
    }
    const nowMs = Date.now();
    return Array.from(names.entries())
      .map(([key, name]) => ({
        key,
        name,
        affinity: this.getEffectiveAffinity(name, nowMs),
      }))
      .sort((a, b) => b.affinity - a.affinity);
  }
}
