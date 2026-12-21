import { optimizeArtworkUrl } from './image-opt.ts';
import { MIX_LOGO_SPECS } from './mix-logos.ts';

const DB_NAME = 'pmusic_daily_banner_cache_v2';
const STORE_NAME = 'banners';
const MAX_MEM_ENTRIES = 6;

interface StoredBannerRecord {
  cacheKey: string;
  playlistId?: string;
  dayKey: string;
  blob: Blob;
  savedAtMs: number;
}

const memUrlCache = new Map<string, string>();
const memPlaylistDayCache = new Map<string, string>();
const inflightBake = new Map<string, Promise<string | null>>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let lastPrunedDayKey = '';

export function canonicalizeDailyBannerUrl(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  try {
    const withoutQuery = clean.split('?')[0] ?? clean;
    return withoutQuery
      .replace(/\/(250x250|500x500|1000x1000|120x120|64x64|300x300)-[^/]+\.(jpg|jpeg|png|webp)$/i, '/cover')
      .replace(/=w\d+-h\d+[^/]*$/i, '')
      .replace(/=s\d+[^/]*$/i, '')
      .toLowerCase();
  } catch {
    return clean.toLowerCase();
  }
}

export function canonicalizeBannerCoverUrls(
  urls: readonly (string | null | undefined)[],
  fallbackCover?: string | null
): string[] {
  const seenKeys = new Set<string>();
  const out: string[] = [];
  const push = (raw?: string | null) => {
    const clean = (raw ?? '').trim();
    if (!clean) return;
    const canon = canonicalizeDailyBannerUrl(clean);
    if (!canon || seenKeys.has(canon)) return;
    seenKeys.add(canon);
    out.push(clean);
  };
  for (const u of urls) push(u);
  if (fallbackCover) push(fallbackCover);
  return out;
}

export function getLocalDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeBannerCoverFingerprint(urls: readonly string[]): string {
  let h = 2166136261;
  const cap = Math.min(urls.length, 32);
  for (let i = 0; i < cap; i++) {
    const s = urls[i] ?? '';
    for (let j = 0; j < s.length; j += 2) {
      h ^= s.charCodeAt(j);
      h = Math.imul(h, 16777619);
    }
  }
  return `${cap}_${(h >>> 0).toString(36)}`;
}

export function buildDailyBannerCacheKey(
  playlistId: string,
  dayKey: string,
  coverUrls: readonly string[]
): string {
  return `${playlistId}::${dayKey}::${computeBannerCoverFingerprint(coverUrls)}`;
}

function openBannerDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'cacheKey' });
            store.createIndex('dayKey', 'dayKey', { unique: false });
          }
        } catch {
          // ignore
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function parsePlaylistAndDayFromKey(cacheKey: string): { playlistId: string; dayKey: string } | null {
  const parts = cacheKey.split('::');
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return { playlistId: parts[0], dayKey: parts[1] };
  }
  return null;
}

function putMemBannerUrl(cacheKey: string, url: string): void {
  if (memUrlCache.has(cacheKey)) {
    const prev = memUrlCache.get(cacheKey);
    if (prev && prev !== url && prev.startsWith('blob:') && typeof URL !== 'undefined') {
      try {
        URL.revokeObjectURL(prev);
      } catch {
        // ignore
      }
    }
    memUrlCache.delete(cacheKey);
  }
  if (memUrlCache.size >= MAX_MEM_ENTRIES) {
    const oldest = memUrlCache.keys().next().value;
    if (oldest !== undefined) {
      const oldUrl = memUrlCache.get(oldest);
      if (oldUrl && oldUrl.startsWith('blob:') && typeof URL !== 'undefined') {
        try {
          URL.revokeObjectURL(oldUrl);
        } catch {
          // ignore
        }
      }
      memUrlCache.delete(oldest);
      const oldMeta = parsePlaylistAndDayFromKey(oldest);
      if (oldMeta) {
        const dayPlKey = `${oldMeta.playlistId}::${oldMeta.dayKey}`;
        if (memPlaylistDayCache.get(dayPlKey) === oldUrl) {
          memPlaylistDayCache.delete(dayPlKey);
        }
      }
    }
  }
  memUrlCache.set(cacheKey, url);
  const meta = parsePlaylistAndDayFromKey(cacheKey);
  if (meta) {
    memPlaylistDayCache.set(`${meta.playlistId}::${meta.dayKey}`, url);
  }
}

/**
 * Synchronous O(1) lookup for zero-delay mount when already hydrated or baked in memory.
 */
export function getCachedDailyMixBannerUrl(
  playlistId: string,
  dayKey: string,
  coverUrls: readonly string[]
): string | null {
  const key = buildDailyBannerCacheKey(playlistId, dayKey, coverUrls);
  return memUrlCache.get(key) ?? memPlaylistDayCache.get(`${playlistId}::${dayKey}`) ?? null;
}

/**
 * Hydrates all cached banners for `todayDayKey` from IndexedDB into in-memory lookup
 * maps at startup and deletes stale records from prior days, enabling 0ms synchronous access.
 */
export async function hydrateDailyMixBannerCacheFromDb(
  todayDayKey = getLocalDayKey()
): Promise<void> {
  const db = await openBannerDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve();
          return;
        }
        const rec = cursor.value as StoredBannerRecord | undefined;
        if (rec) {
          if (rec.dayKey !== todayDayKey) {
            try {
              cursor.delete();
            } catch {
              // ignore
            }
          } else if (
            rec.blob &&
            typeof URL !== 'undefined' &&
            typeof URL.createObjectURL === 'function'
          ) {
            try {
              const existing = memUrlCache.get(rec.cacheKey);
              if (!existing) {
                const objUrl = URL.createObjectURL(rec.blob);
                putMemBannerUrl(rec.cacheKey, objUrl);
              }
            } catch {
              // ignore
            }
          }
        }
        cursor.continue();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Test/diagnostic helper to seed an in-memory cached banner directly or via IDB.
 */
export function setCachedDailyMixBannerUrlForTest(
  playlistId: string,
  dayKey: string,
  coverUrls: readonly string[],
  url: string
): void {
  const key = buildDailyBannerCacheKey(playlistId, dayKey, coverUrls);
  putMemBannerUrl(key, url);
}

export async function loadCachedDailyMixBannerUrl(
  playlistId: string,
  dayKey: string,
  coverUrls: readonly string[]
): Promise<string | null> {
  const key = buildDailyBannerCacheKey(playlistId, dayKey, coverUrls);
  const hit = memUrlCache.get(key) ?? memPlaylistDayCache.get(`${playlistId}::${dayKey}`);
  if (hit) return hit;

  const db = await openBannerDb();
  if (!db) return null;

  return await new Promise<string | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const rec = req.result as StoredBannerRecord | undefined;
        if (rec?.blob && rec.dayKey === dayKey && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          try {
            const objUrl = URL.createObjectURL(rec.blob);
            putMemBannerUrl(key, objUrl);
            resolve(objUrl);
            return;
          } catch {
            // fall through
          }
        }
        // Fallback: hydrate any record for today matching playlistId prefix
        try {
          const idx = store.index('dayKey');
          const dayReq = idx.openCursor(IDBKeyRange.only(dayKey));
          dayReq.onsuccess = () => {
            const c = dayReq.result;
            if (!c) {
              resolve(null);
              return;
            }
            const candidate = c.value as StoredBannerRecord | undefined;
            const candidatePl = candidate?.playlistId ?? candidate?.cacheKey.split('::')[0];
            if (
              candidate?.blob &&
              candidatePl === playlistId &&
              typeof URL !== 'undefined' &&
              typeof URL.createObjectURL === 'function'
            ) {
              try {
                const objUrl = URL.createObjectURL(candidate.blob);
                putMemBannerUrl(candidate.cacheKey, objUrl);
                resolve(objUrl);
                return;
              } catch {
                // ignore
              }
            }
            c.continue();
          };
          dayReq.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Deletes any cached banner entries belonging to previous days (called daily & on startup).
 */
export async function pruneStaleDailyBannerCache(todayDayKey = getLocalDayKey()): Promise<void> {
  if (lastPrunedDayKey === todayDayKey) return;
  lastPrunedDayKey = todayDayKey;

  const dayToken = `::${todayDayKey}::`;
  for (const [k, v] of Array.from(memUrlCache.entries())) {
    if (!k.includes(dayToken)) {
      memUrlCache.delete(k);
      if (v.startsWith('blob:') && typeof URL !== 'undefined') {
        try {
          URL.revokeObjectURL(v);
        } catch {
          // ignore
        }
      }
    }
  }
  const daySuffix = `::${todayDayKey}`;
  for (const k of Array.from(memPlaylistDayCache.keys())) {
    if (!k.endsWith(daySuffix)) {
      memPlaylistDayCache.delete(k);
    }
  }

  const db = await openBannerDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve();
          return;
        }
        const rec = cursor.value as StoredBannerRecord | undefined;
        if (rec && rec.dayKey !== todayDayKey) {
          cursor.delete();
        }
        cursor.continue();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function loadCorsImage(url: string, timeoutMs = 4500): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined' || !url) return Promise.resolve(null);
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok && img.naturalWidth > 0 ? img : null);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = url;
  });
}

export interface BakeDailyMixBannerOptions {
  playlistId: string;
  dayKey?: string;
  coverUrls: readonly string[];
  accentHex?: string;
}

/**
 * Pre-renders the 50-tile angled mosaic wall into a lightweight cached JPEG/WebP Blob
 * so opening any Daily Mix displays the banner in 0 ms without rendering 50 separate DOM images.
 */
export async function bakeDailyMixBannerWall(
  opts: BakeDailyMixBannerOptions
): Promise<string | null> {
  if (typeof document === 'undefined' || opts.coverUrls.length === 0) return null;
  const canonicalUrls = canonicalizeBannerCoverUrls(opts.coverUrls);
  if (canonicalUrls.length === 0) return null;
  const dayKey = opts.dayKey ?? getLocalDayKey();
  const key = buildDailyBannerCacheKey(opts.playlistId, dayKey, canonicalUrls);

  const memHit = memUrlCache.get(key) ?? memPlaylistDayCache.get(`${opts.playlistId}::${dayKey}`);
  if (memHit) return memHit;

  const idbHit = await loadCachedDailyMixBannerUrl(opts.playlistId, dayKey, canonicalUrls);
  if (idbHit) return idbHit;

  const existingFlight = inflightBake.get(key);
  if (existingFlight) return existingFlight;

  const task = (async (): Promise<string | null> => {
    try {
      const uniqueUrls = canonicalUrls.slice(0, 24);
      const loadedMap = new Map<string, HTMLImageElement>();
      // Load in gentle chunks of 6 so startup bandwidth/CPU stay butter-smooth
      for (let i = 0; i < uniqueUrls.length; i += 6) {
        const batch = uniqueUrls.slice(i, i + 6);
        const imgs = await Promise.all(
          batch.map((u) => loadCorsImage(optimizeArtworkUrl(u, 'row')))
        );
        batch.forEach((u, bIdx) => {
          if (imgs[bIdx]) loadedMap.set(u, imgs[bIdx]!);
        });
      }
      if (loadedMap.size === 0) return null;

      const W = 1600;
      const H = 560;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';

      ctx.fillStyle = '#0A0A0D';
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate((-4.5 * Math.PI) / 180);
      ctx.scale(1.12, 1.12);

      const cols = 10;
      const rows = 5;
      const gap = 8;
      const tileSize = Math.ceil((W - gap * (cols + 1)) / cols);
      const totalGridW = cols * tileSize + (cols - 1) * gap;
      const totalGridH = rows * tileSize + (rows - 1) * gap;
      const startX = -totalGridW / 2;
      const startY = -totalGridH / 2;

      const pool = uniqueUrls;
      const picked = new Array<number>(50).fill(0);
      const len = pool.length;
      for (let idx = 0; idx < 50; idx++) {
        if (len <= 1) {
          picked[idx] = 0;
          continue;
        }
        const r = Math.floor(idx / 10);
        const c = idx % 10;
        const left = c > 0 ? picked[idx - 1]! : -1;
        const top = r > 0 ? picked[idx - 10]! : -1;
        let cand = (r * 3 + c) % len;
        for (let step = 0; step < len; step++) {
          const probe = (cand + step) % len;
          if (probe !== left && (len <= 2 || probe !== top)) {
            cand = probe;
            break;
          }
        }
        picked[idx] = cand;
      }

      for (let idx = 0; idx < 50; idx++) {
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        const x = startX + c * (tileSize + gap);
        const y = startY + r * (tileSize + gap);
        const bucket = idx % 5;
        const url = pool[picked[idx]!] ?? '';
        const img = loadedMap.get(url);

        ctx.save();
        // Rounded rect clip
        const rad = 10;
        ctx.beginPath();
        ctx.moveTo(x + rad, y);
        ctx.lineTo(x + tileSize - rad, y);
        ctx.quadraticCurveTo(x + tileSize, y, x + tileSize, y + rad);
        ctx.lineTo(x + tileSize, y + tileSize - rad);
        ctx.quadraticCurveTo(x + tileSize, y + tileSize, x + tileSize - rad, y + tileSize);
        ctx.lineTo(x + rad, y + tileSize);
        ctx.quadraticCurveTo(x, y + tileSize, x, y + tileSize - rad);
        ctx.lineTo(x, y + rad);
        ctx.quadraticCurveTo(x, y, x + rad, y);
        ctx.closePath();
        ctx.clip();

        if ('filter' in ctx) {
          if (bucket === 1) ctx.filter = 'blur(2px) saturate(1.45) brightness(0.9)';
          else if (bucket === 2) ctx.filter = 'contrast(1.22) saturate(1.45) brightness(1.04)';
          else if (bucket === 3) ctx.filter = 'brightness(0.76) contrast(1.1) saturate(1.25)';
          else if (bucket === 4) ctx.filter = 'saturate(1.45) brightness(0.95)';
          else ctx.filter = 'none';
        }

        if (img) {
          ctx.drawImage(img, x, y, tileSize, tileSize);
        } else {
          ctx.fillStyle = '#16161C';
          ctx.fillRect(x, y, tileSize, tileSize);
        }
        if ('filter' in ctx) ctx.filter = 'none';
        if (bucket === 4 && opts.accentHex) {
          ctx.globalAlpha = 0.28;
          ctx.fillStyle = opts.accentHex;
          ctx.fillRect(x, y, tileSize, tileSize);
          ctx.globalAlpha = 1;
        }
        ctx.restore();
      }
      ctx.restore();

      let blob = await new Promise<Blob | null>((resolve) => {
        try {
          canvas.toBlob((b) => resolve(b), 'image/webp', 0.88);
        } catch {
          resolve(null);
        }
      });
      if (!blob) {
        blob = await new Promise<Blob | null>((resolve) => {
          try {
            canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.90);
          } catch {
            resolve(null);
          }
        });
      }
      if (!blob) return null;

      const db = await openBannerDb();
      if (db) {
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          store.put({
            cacheKey: key,
            playlistId: opts.playlistId,
            dayKey,
            blob,
            savedAtMs: Date.now(),
          } satisfies StoredBannerRecord);
        } catch {
          // ignore storage quota errors
        }
      }

      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const objUrl = URL.createObjectURL(blob);
        putMemBannerUrl(key, objUrl);
        return objUrl;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflightBake.delete(key);
    }
  })();

  inflightBake.set(key, task);
  return task;
}

export interface PrewarmMixEntry {
  playlistId: string;
  coverUrls: readonly string[];
  accentHex?: string;
}

let prewarmEpoch = 0;

/**
 * Slowly pre-bakes Daily Mix banners after app boot without blocking audio or scrolling.
 */
export function prewarmDailyMixBannersInBackground(
  mixes: readonly PrewarmMixEntry[],
  dayKey = getLocalDayKey()
): void {
  if (typeof window === 'undefined' || mixes.length === 0) return;
  const epoch = ++prewarmEpoch;
  // Preload centerpiece mix logo images so 0ms logo display requires zero decode delay
  if (typeof Image !== 'undefined') {
    for (const spec of Object.values(MIX_LOGO_SPECS)) {
      const logoImg = new Image();
      logoImg.decoding = 'async';
      logoImg.src = spec.src;
    }
  }
  // Eagerly warm first 16 unique covers per mix in browser image cache for 0ms visual paint
  for (const mix of mixes) {
    const seen = new Set<string>();
    let warmed = 0;
    for (const rawUrl of mix.coverUrls) {
      if (warmed >= 16) break;
      const optUrl = optimizeArtworkUrl(rawUrl, 'row');
      if (!optUrl || seen.has(optUrl)) continue;
      seen.add(optUrl);
      warmed++;
      if (typeof Image !== 'undefined') {
        const im = new Image();
        im.decoding = 'async';
        im.src = optUrl;
      }
    }
  }
  void pruneStaleDailyBannerCache(dayKey).then(() => {
    let idx = 0;
    const step = () => {
      if (epoch !== prewarmEpoch || idx >= mixes.length) return;
      const item = mixes[idx++]!;
      const scheduleWork = () => {
        if (epoch !== prewarmEpoch) return;
        void bakeDailyMixBannerWall({
          playlistId: item.playlistId,
          dayKey,
          coverUrls: item.coverUrls,
          accentHex: item.accentHex,
        }).finally(() => {
          if (epoch === prewarmEpoch && idx < mixes.length) {
            setTimeout(step, 150);
          }
        });
      };
      const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback;
      if (typeof ric === 'function') {
        ric(scheduleWork, { timeout: 600 });
      } else {
        setTimeout(scheduleWork, 40);
      }
    };
    setTimeout(step, 120);
  });
}
