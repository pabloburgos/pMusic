import { contextBridge, ipcRenderer } from 'electron';
import type {
  DiscordPresenceState,
  DiscordRpcStatus,
  NativeMediaAction,
  NativeMediaSessionState,
} from '@pmusic/core';

contextBridge.exposeInMainWorld('pmusicDesktop', {
  runtime: 'electron' as const,
  getApiBaseUrl: (): Promise<string> => ipcRenderer.invoke('pmusic:get-api-base-url'),
  getAuthHeaders: (): Promise<Record<string, string>> =>
    ipcRenderer.invoke('pmusic:get-auth-headers'),
  updateMediaSession: (state: NativeMediaSessionState): Promise<void> =>
    ipcRenderer.invoke('pmusic:update-media-session', state),
  updateDiscordPresence: (state: DiscordPresenceState): Promise<void> =>
    ipcRenderer.invoke('pmusic:update-discord', state),
  configureDiscordRpc: (clientId: string): Promise<DiscordRpcStatus> =>
    ipcRenderer.invoke('pmusic:configure-discord', clientId),
  reconnectDiscordRpc: (): Promise<DiscordRpcStatus> =>
    ipcRenderer.invoke('pmusic:reconnect-discord'),
  getDiscordRpcStatus: (): Promise<DiscordRpcStatus> =>
    ipcRenderer.invoke('pmusic:get-discord-status'),
  setTitleBarOverlay: (opts: {
    color?: string;
    symbolColor?: string;
    height?: number;
  }): Promise<void> => ipcRenderer.invoke('pmusic:set-titlebar-overlay', opts),
  minimizeWindow: (): Promise<void> => ipcRenderer.invoke('pmusic:window-minimize'),
  toggleMaximizeWindow: (): Promise<boolean> => ipcRenderer.invoke('pmusic:window-toggle-maximize'),
  closeWindow: (): Promise<void> => ipcRenderer.invoke('pmusic:window-close'),
  isWindowMaximized: (): Promise<boolean> => ipcRenderer.invoke('pmusic:window-is-maximized'),
  onWindowMaximizedChanged: (cb: (maximized: boolean) => void): (() => void) => {
    const handler = (_event: unknown, maximized: boolean) => cb(Boolean(maximized));
    ipcRenderer.on('pmusic:window-maximized-changed', handler);
    return () => {
      ipcRenderer.removeListener('pmusic:window-maximized-changed', handler);
    };
  },
  getDesktopTrayPrefs: (): Promise<{
    minimizeToTrayOnClose: boolean;
    notifyOnTrackChange: boolean;
  }> => ipcRenderer.invoke('pmusic:get-desktop-tray-prefs'),
  setDesktopTrayPrefs: (patch: {
    minimizeToTrayOnClose?: boolean;
    notifyOnTrackChange?: boolean;
  }): Promise<{
    minimizeToTrayOnClose: boolean;
    notifyOnTrackChange: boolean;
  }> => ipcRenderer.invoke('pmusic:set-desktop-tray-prefs', patch),
  showDesktopNotification: (title: string, body: string): Promise<void> =>
    ipcRenderer.invoke('pmusic:show-notification', { title, body }),
  toggleFullscreen: (): Promise<boolean> => ipcRenderer.invoke('pmusic:toggle-fullscreen'),
  getFullscreen: (): Promise<boolean> => ipcRenderer.invoke('pmusic:get-fullscreen'),
  onFullscreenChange: (cb: (isFs: boolean) => void): (() => void) => {
    const handler = (_event: unknown, isFs: boolean) => cb(Boolean(isFs));
    ipcRenderer.on('pmusic:fullscreen-changed', handler);
    return () => {
      ipcRenderer.removeListener('pmusic:fullscreen-changed', handler);
    };
  },
  onWindowVisibilityChanged: (cb: (visible: boolean) => void): (() => void) => {
    const handler = (_event: unknown, visible: boolean) => cb(Boolean(visible));
    ipcRenderer.on('pmusic:window-visibility', handler);
    return () => {
      ipcRenderer.removeListener('pmusic:window-visibility', handler);
    };
  },
  openExternalUrl: (url: string): Promise<void> =>
    ipcRenderer.invoke('pmusic:open-external-url', url),
  openAuthWindow: (url: string): Promise<void> =>
    ipcRenderer.invoke('pmusic:open-auth-window', url),
  getOAuthRedirectUrl: (): Promise<string> =>
    ipcRenderer.invoke('pmusic:get-oauth-redirect-url'),
  consumePendingAuthCallback: (): Promise<string | null> =>
    ipcRenderer.invoke('pmusic:consume-pending-auth-callback'),
  onAuthCallback: (cb: (url: string) => void): (() => void) => {
    const handler = (_event: unknown, url: string) => cb(url);
    ipcRenderer.on('pmusic:auth-callback', handler);
    return () => {
      ipcRenderer.removeListener('pmusic:auth-callback', handler);
    };
  },
  onMediaShortcut: (cb: (action: NativeMediaAction) => void): (() => void) => {
    const handler = (_event: unknown, action: NativeMediaAction) => cb(action);
    ipcRenderer.on('pmusic:media-action', handler);
    return () => {
      ipcRenderer.removeListener('pmusic:media-action', handler);
    };
  },
  onNavCommand: (cb: (dir: 'back' | 'forward') => void): (() => void) => {
    const handler = (_event: unknown, dir: 'back' | 'forward') => cb(dir);
    ipcRenderer.on('pmusic:nav-command', handler);
    return () => {
      ipcRenderer.removeListener('pmusic:nav-command', handler);
    };
  },
  vaultGet: (key: string): Promise<string | null> => ipcRenderer.invoke('pmusic:vault-get', key),
  vaultSet: (key: string, value: string): Promise<void> =>
    ipcRenderer.invoke('pmusic:vault-set', key, value),
  vaultRemove: (key: string): Promise<void> => ipcRenderer.invoke('pmusic:vault-remove', key),
  readPrefsFile: (): Promise<string | null> => ipcRenderer.invoke('pmusic:read-prefs-file'),
  writePrefsFile: (jsonText: string): Promise<void> =>
    ipcRenderer.invoke('pmusic:write-prefs-file', jsonText),
  clearAuthState: (): Promise<void> => ipcRenderer.invoke('pmusic:clear-auth-state'),
  checkAndApplyUpdate: (
    currentWebVersion?: string
  ): Promise<{ updated: boolean; version?: string }> =>
    ipcRenderer.invoke('pmusic:check-and-apply-update', currentWebVersion),
  onUpdateProgress: (
    cb: (progress: { phase?: string; version?: string; percent?: number; message?: string }) => void
  ): (() => void) => {
    const handler = (
      _event: unknown,
      progress: { phase?: string; version?: string; percent?: number; message?: string }
    ) => cb(progress);
    ipcRenderer.on('pmusic:update-progress', handler);
    return () => {
      ipcRenderer.removeListener('pmusic:update-progress', handler);
    };
  },
  toggleMiniPlayer: (): Promise<{ open: boolean; mode: 'bubble' | 'subtitle'; clickThrough: boolean }> =>
    ipcRenderer.invoke('pmusic:mini-player-toggle'),
  getMiniPlayerState: (): Promise<{ open: boolean; mode: 'bubble' | 'subtitle'; clickThrough: boolean }> =>
    ipcRenderer.invoke('pmusic:mini-player-get-state'),
  updateMiniPlayer: (payload: unknown): Promise<void> =>
    ipcRenderer.invoke('pmusic:mini-player-update', payload),
  miniPlayerAction: (action: string): Promise<void> =>
    ipcRenderer.invoke('pmusic:mini-player-action', action),
  setMiniPlayerMode: (
    mode: 'bubble' | 'subtitle'
  ): Promise<{ open: boolean; mode: 'bubble' | 'subtitle'; clickThrough: boolean }> =>
    ipcRenderer.invoke('pmusic:mini-player-set-mode', mode),
  setMiniPlayerClickThrough: (enabled: boolean): Promise<boolean> =>
    ipcRenderer.invoke('pmusic:mini-player-set-clickthrough', enabled),
  onMiniPlayerPayload: (cb: (payload: any) => void): (() => void) => {
    const handler = (_event: unknown, payload: any) => cb(payload);
    ipcRenderer.on('pmusic:mini-player-payload', handler);
    return () => {
      ipcRenderer.removeListener('pmusic:mini-player-payload', handler);
    };
  },
  onMiniPlayerOpenChanged: (cb: (open: boolean) => void): (() => void) => {
    const handler = (_event: unknown, open: boolean) => cb(Boolean(open));
    ipcRenderer.on('pmusic:mini-player-open-changed', handler);
    return () => {
      ipcRenderer.removeListener('pmusic:mini-player-open-changed', handler);
    };
  },
});
