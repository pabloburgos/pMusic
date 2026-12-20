import rootPkg from '../../../../package.json';
import {
  defaultPlatformBridge,
  downloadTauriUpdateNative,
  isTauriDesktopRuntime,
  launchTauriInstallerAndExit,
} from '../platform/web-bridge.ts';

export const APP_VERSION: string = String(rootPkg.version ?? '0.36.27').trim();

const OTA_MANIFEST_URL =
  'https://raw.githubusercontent.com/pabloburgos/pMusic/main/ota/latest.json';
const GITHUB_LATEST_RELEASE_URL =
  'https://api.github.com/repos/pabloburgos/pMusic/releases/latest';
const RAW_DESKTOP_PKG_URL =
  'https://raw.githubusercontent.com/pabloburgos/pMusic/main/apps/desktop-tauri/package.json';
const WEB_RELOAD_GUARD_KEY = 'pmusic_web_updated_version_v1';

export interface SplashUpdateState {
  updating: boolean;
  message?: string;
  percent?: number;
}

export type UpdateChannel = 'electron' | 'tauri' | 'android-ota' | 'android-apk' | 'web';

export interface AvailableUpdateInfo {
  version: string;
  minNativeVersion?: string;
  bundleUrl?: string;
  apkUrl?: string;
  exeUrl?: string;
  channel: UpdateChannel;
}

interface NativeUpdaterWindow {
  pmusicDesktop?: {
    checkAndApplyUpdate?: (
      currentWebVersion?: string
    ) => Promise<{ updated: boolean; version?: string }>;
    onUpdateProgress?: (
      cb: (p: { phase?: string; version?: string; percent?: number; message?: string }) => void
    ) => () => void;
  };
  PMusicNative?: {
    getNativeVersion?: () => string;
    downloadAndInstallOtaBundle?: (zipUrl: string, version: string) => boolean;
    downloadAndInstallUpdate?: (apkUrl: string, version: string) => boolean;
    showAppUpdateNotification?: (version: string) => void;
  };
  __pmusicUpdateProgress?: (percent: number, message: string) => void;
  __pmusicUpdateError?: (errorMessage?: string) => void;
}

export function compareSemver(remoteRaw: string, localRaw: string): number {
  const clean = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      ?.split('.')
      .map((n) => Number.parseInt(n, 10) || 0) ?? [0, 0, 0];
  const r = clean(remoteRaw);
  const l = clean(localRaw);
  const len = Math.max(r.length, l.length, 3);
  for (let i = 0; i < len; i++) {
    const rv = r[i] ?? 0;
    const lv = l[i] ?? 0;
    if (rv > lv) return 1;
    if (rv < lv) return -1;
  }
  return 0;
}

async function fetchLatestGithubReleaseAssets(timeoutMs = 3200): Promise<{
  version: string;
  apkUrl?: string;
  exeUrl?: string;
} | null> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(GITHUB_LATEST_RELEASE_URL, {
      signal: ac.signal,
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        tag_name?: string;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      };
      const tag = (data?.tag_name ?? '').trim();
      if (tag) {
        const assets = Array.isArray(data.assets) ? data.assets : [];
        const apk = assets.find((a) => /android.*\.apk$|^pMusic-Android\.apk$/i.test(a.name ?? ''));
        const exe = assets.find((a) => /pMusic.*(?:Setup|-setup).*\.exe$|\.exe$/i.test(a.name ?? ''));
        return {
          version: tag.replace(/^v/i, ''),
          apkUrl: apk?.browser_download_url,
          exeUrl: exe?.browser_download_url,
        };
      }
    }
  } catch {
    // Fallback to raw package.json check
  } finally {
    clearTimeout(timer);
  }
  return null;
}

async function fetchLatestReleaseInfo(timeoutMs = 3200): Promise<{
  version: string;
  minNativeVersion?: string;
  bundleUrl?: string;
  apkUrl?: string;
  exeUrl?: string;
} | null> {
  if (typeof fetch !== 'function') return null;

  const acOta = new AbortController();
  const tOta = setTimeout(() => acOta.abort(), timeoutMs);
  try {
    const otaRes = await fetch(`${OTA_MANIFEST_URL}?t=${Date.now()}`, {
      signal: acOta.signal,
      cache: 'no-store',
    });
    if (otaRes.ok) {
      const ota = (await otaRes.json()) as {
        version?: string;
        minNativeVersion?: string;
        bundleUrl?: string;
        apkUrl?: string;
        exeUrl?: string;
      };
      if (ota?.version) {
        return {
          version: ota.version.trim().replace(/^v/i, ''),
          minNativeVersion: ota.minNativeVersion?.trim().replace(/^v/i, ''),
          bundleUrl: ota.bundleUrl,
          apkUrl: ota.apkUrl,
          exeUrl: ota.exeUrl,
        };
      }
    }
  } catch {
    // Fall back to GitHub Releases / raw package.json
  } finally {
    clearTimeout(tOta);
  }

  const ghRelease = await fetchLatestGithubReleaseAssets(timeoutMs);
  if (ghRelease) return ghRelease;

  const ac2 = new AbortController();
  const t2 = setTimeout(() => ac2.abort(), 1100);
  try {
    const pkgRes = await fetch(RAW_DESKTOP_PKG_URL, { signal: ac2.signal });
    if (pkgRes.ok) {
      const pkg = (await pkgRes.json()) as { version?: string };
      if (pkg?.version) {
        return { version: pkg.version.trim().replace(/^v/i, '') };
      }
    }
  } catch {
    // ignore offline/timeout
  } finally {
    clearTimeout(t2);
  }

  return null;
}

export function setSplashUpdateBanner(statusText: string | null, percent?: number): void {
  if (typeof document === 'undefined') return;
  const statusEl = document.getElementById('pm-splash-status');
  const barEl = document.getElementById('pm-splash-update-bar');
  const fillEl = document.getElementById('pm-splash-update-fill');
  if (statusEl) {
    statusEl.textContent = statusText ?? '';
    statusEl.style.display = statusText ? 'block' : 'none';
  }
  if (barEl && fillEl) {
    if (typeof percent === 'number' && statusText) {
      barEl.style.display = 'block';
      fillEl.style.width = `${Math.max(4, Math.min(100, Math.round(percent)))}%`;
    } else {
      barEl.style.display = 'none';
    }
  }
}

/**
 * Checks remotely whether a newer version of pMusic is published without
 * downloading or installing automatically so the UI can prompt the user first.
 */
export async function checkForAvailableUpdate(): Promise<AvailableUpdateInfo | null> {
  if (
    typeof window === 'undefined' ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return null;
  }

  const win = window as unknown as NativeUpdaterWindow;
  const remote = await fetchLatestReleaseInfo(3200);
  if (!remote || compareSemver(remote.version, APP_VERSION) <= 0) {
    return null;
  }

  if (win.pmusicDesktop?.checkAndApplyUpdate) {
    return { ...remote, channel: 'electron' };
  }

  if (isTauriDesktopRuntime()) {
    return { ...remote, channel: 'tauri' };
  }

  const nativeVer = win.PMusicNative?.getNativeVersion?.() ?? APP_VERSION;
  const nativeCompatible =
    !remote.minNativeVersion || compareSemver(remote.minNativeVersion, nativeVer) <= 0;

  if (win.PMusicNative?.downloadAndInstallOtaBundle && remote.bundleUrl && nativeCompatible) {
    return { ...remote, channel: 'android-ota' };
  }

  if (win.PMusicNative?.downloadAndInstallUpdate && remote.apkUrl) {
    return { ...remote, channel: 'android-apk' };
  }

  try {
    const alreadyReloadedFor = sessionStorage.getItem(WEB_RELOAD_GUARD_KEY);
    if (alreadyReloadedFor === remote.version || window.location.hostname.includes('127.0.0.1')) {
      return null;
    }
  } catch {
    // ignore storage errors
  }

  return { ...remote, channel: 'web' };
}

/**
 * Applies a previously discovered update after the user confirms, reporting
 * real download/installation progress to the modal progress bar.
 */
export async function applyAvailableUpdate(
  info: AvailableUpdateInfo,
  onProgress?: (p: { percent: number; message: string }) => void
): Promise<{ ok: boolean; error?: string }> {
  if (typeof window === 'undefined') {
    return { ok: false, error: 'Entorno no disponible para actualizar.' };
  }

  const win = window as unknown as NativeUpdaterWindow;
  const emit = (percent: number, message: string) => {
    onProgress?.({ percent, message });
    setSplashUpdateBanner(message, percent);
  };

  if (info.channel === 'electron' && win.pmusicDesktop?.checkAndApplyUpdate) {
    let unsub: (() => void) | undefined;
    emit(8, `Preparando pMusic v${info.version}…`);
    try {
      unsub = win.pmusicDesktop.onUpdateProgress?.((p) => {
        const msg = p.message || `Actualizando a pMusic v${p.version ?? info.version}…`;
        const pct = typeof p.percent === 'number' ? p.percent : 15;
        emit(pct, msg);
      });
      const res = await win.pmusicDesktop.checkAndApplyUpdate(APP_VERSION);
      return res?.updated
        ? { ok: true }
        : { ok: false, error: 'No se pudo completar la instalación automática.' };
    } catch {
      return { ok: false, error: 'Error descargando la actualización de escritorio.' };
    } finally {
      unsub?.();
    }
  }

  if (info.channel === 'tauri') {
    emit(6, `Descargando pMusic v${info.version}…`);
    const tryDownloadExe = async (exeUrl: string, targetVersion: string): Promise<string | null> => {
      try {
        const [baseUrl, authHeaders] = await Promise.all([
          defaultPlatformBridge.getApiBaseUrl(),
          defaultPlatformBridge.getAuthHeaders(),
        ]);
        const dlUrl = `${baseUrl}/api/tauri-update-download?url=${encodeURIComponent(exeUrl)}&version=${encodeURIComponent(targetVersion)}`;
        const dlRes = await fetch(dlUrl, { headers: authHeaders });
        if (dlRes.ok && dlRes.body) {
          const reader = dlRes.body.getReader();
          const decoder = new TextDecoder();
          let buf = '';
          let readyPath = '';
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            const lines = buf.split('\n');
            buf = lines.pop() ?? '';
            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line) continue;
              try {
                const evt = JSON.parse(line) as {
                  percent?: number;
                  message?: string;
                  ready?: boolean;
                  path?: string;
                  error?: string;
                };
                if (evt.error) {
                  readyPath = '';
                  break;
                }
                const pct = typeof evt.percent === 'number' ? evt.percent : 15;
                const msg = evt.message || `Descargando pMusic v${targetVersion}…`;
                emit(pct, msg);
                if (evt.ready && evt.path) {
                  readyPath = evt.path;
                }
              } catch {
                // ignore malformed progress chunk
              }
            }
          }
          if (buf.trim()) {
            try {
              const evt = JSON.parse(buf.trim()) as { ready?: boolean; path?: string };
              if (evt.ready && evt.path) readyPath = evt.path;
            } catch {
              // ignore
            }
          }
          if (readyPath) return readyPath;
        }
      } catch {
        // fall through to native Rust downloader
      }
      emit(24, 'Descargando instalador (modo directo)…');
      return downloadTauriUpdateNative(exeUrl, targetVersion);
    };

    try {
      let readyPath = info.exeUrl ? await tryDownloadExe(info.exeUrl, info.version) : null;
      if (!readyPath) {
        const ghLatest = await fetchLatestGithubReleaseAssets(3500);
        if (ghLatest?.exeUrl && compareSemver(ghLatest.version, APP_VERSION) > 0) {
          readyPath = await tryDownloadExe(ghLatest.exeUrl, ghLatest.version);
        }
      }
      if (readyPath) {
        emit(100, `Instalando pMusic v${info.version}…`);
        const launched = await launchTauriInstallerAndExit(readyPath);
        if (launched) return { ok: true };
        return { ok: false, error: 'No se pudo ejecutar el instalador de Windows.' };
      }
    } catch {
      return { ok: false, error: 'Error descargando el instalador para Windows.' };
    }
    return { ok: false, error: 'No se pudo descargar el instalador de Windows.' };
  }

  if (info.channel === 'android-ota' && win.PMusicNative?.downloadAndInstallOtaBundle && info.bundleUrl) {
    const startMsg = `Descargando actualización v${info.version}…`;
    emit(8, startMsg);
    const sep = info.bundleUrl.includes('?') ? '&' : '?';
    const freshBundleUrl = `${info.bundleUrl}${sep}v=${encodeURIComponent(info.version)}&t=${Date.now()}`;
    return new Promise<{ ok: boolean; error?: string }>((resolvePromise) => {
      let settled = false;
      const cleanupHandlers = () => {
        if (win.__pmusicUpdateError === handleOtaError) {
          delete win.__pmusicUpdateError;
        }
      };
      const handleOtaError = (msg?: string) => {
        if (settled) return;
        settled = true;
        cleanupHandlers();
        resolvePromise({
          ok: false,
          error: msg || 'No se pudo instalar la actualización OTA.',
        });
      };
      win.__pmusicUpdateProgress = (pct: number, customMsg?: string) => {
        emit(pct, customMsg || startMsg);
        if (pct >= 100 && !settled) {
          settled = true;
          cleanupHandlers();
          resolvePromise({ ok: true });
        }
      };
      win.__pmusicUpdateError = handleOtaError;
      try {
        const started = win.PMusicNative!.downloadAndInstallOtaBundle!(freshBundleUrl, info.version);
        if (!started) {
          handleOtaError('No se pudo iniciar la actualización OTA.');
          return;
        }
        setTimeout(() => {
          if (!settled) {
            settled = true;
            cleanupHandlers();
            resolvePromise({ ok: true });
          }
        }, 45_000);
      } catch {
        handleOtaError('Error descargando la actualización OTA.');
      }
    });
  }

  if (info.channel === 'android-apk' && win.PMusicNative?.downloadAndInstallUpdate && info.apkUrl) {
    const startMsg = `Descargando pMusic v${info.version}…`;
    emit(8, startMsg);
    win.__pmusicUpdateProgress = (pct: number, customMsg?: string) => {
      emit(pct, customMsg || startMsg);
    };
    try {
      const started = win.PMusicNative.downloadAndInstallUpdate(info.apkUrl, info.version);
      return started
        ? { ok: true }
        : { ok: false, error: 'No se pudo iniciar la descarga del APK.' };
    } catch {
      return { ok: false, error: 'Error descargando la actualización de Android.' };
    }
  }

  // Web channel: clear caches and reload into new bundle
  try {
    sessionStorage.setItem(WEB_RELOAD_GUARD_KEY, info.version);
    emit(45, `Limpiando caché para v${info.version}…`);
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n).catch(() => false)));
    }
    emit(100, `Recargando pMusic v${info.version}…`);
    setTimeout(() => window.location.reload(), 280);
    return { ok: true };
  } catch {
    return { ok: false, error: 'No se pudo recargar la versión web.' };
  }
}

export async function runSplashAutoUpdateCheck(
  onStateChange?: (state: SplashUpdateState) => void
): Promise<{ updating: boolean }> {
  const available = await checkForAvailableUpdate();
  if (!available) return { updating: false };
  onStateChange?.({ updating: true, message: `Actualizando a pMusic v${available.version}…`, percent: 8 });
  const res = await applyAvailableUpdate(available, ({ percent, message }) => {
    onStateChange?.({ updating: true, message, percent });
  });
  return { updating: res.ok };
}
