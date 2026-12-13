// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { FriendProfileView } from '../components/FriendProfileView.tsx';
import { SocialScreen } from '../components/SocialScreen.tsx';
import { UpdateModal } from '../components/UpdateModal.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import * as appUpdater from '../utils/app-updater.ts';

describe('v0.36.34: Silent NSIS Windows install (/S + relaunch) & instant auto-update on cold startup vs prompt inside app', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('bumps version to 0.36.34 / versionCode 137 and configures silent NSIS install with auto-relaunch', () => {
    expect(appUpdater.APP_VERSION).toBe('0.36.39');
    const rootPkg = JSON.parse(
      readFileSync(resolve(__dirname, '../../../../package.json'), 'utf-8')
    );
    expect(rootPkg.version).toBe('0.36.39');

    const buildApkSrc = readFileSync(
      resolve(__dirname, '../../../mobile/scripts/build-apk.mjs'),
      'utf-8'
    );
    expect(buildApkSrc).toContain('android:versionCode=$1142"');
    expect(buildApkSrc).toContain('android:versionName="0.36.39"');

    const tauriConf = JSON.parse(
      readFileSync(resolve(__dirname, '../../../desktop-tauri/src-tauri/tauri.conf.json'), 'utf-8')
    );
    expect(tauriConf.version).toBe('0.36.39');
    expect(tauriConf.bundle?.windows?.nsis?.installMode).toBe('currentUser');

    const libRsSrc = readFileSync(
      resolve(__dirname, '../../../desktop-tauri/src-tauri/src/lib.rs'),
      'utf-8'
    );
    expect(libRsSrc).toContain("-ArgumentList '/S' -Wait -WindowStyle Hidden");
    expect(libRsSrc).toContain('Wait-Process -Id');
    expect(libRsSrc).toContain('CREATE_NO_WINDOW');
  });

  it('auto-starts UpdateModal immediately without confirmation prompt when autoStart=true (cold startup)', async () => {
    const applySpy = vi
      .spyOn(appUpdater, 'applyAvailableUpdate')
      .mockImplementation(async (_info, onProgress) => {
        onProgress?.({ percent: 55, message: 'Descargando pMusic v0.36.39…' });
        return new Promise(() => {});
      });

    render(
      <UpdateModal
        update={{
          version: '0.36.39',
          channel: 'tauri',
          exeUrl: 'https://example.com/setup.exe',
        }}
        autoStart
        onDismiss={() => {}}
      />
    );

    expect(screen.queryByTestId('update-prompt-modal')).toBeNull();
    expect(screen.getByTestId('update-progress-view')).toBeTruthy();
    expect(applySpy).toHaveBeenCalledTimes(1);
  });

  it('shows interactive prompt when autoStart=false (mid-session check) and only updates after confirmation', () => {
    const applySpy = vi
      .spyOn(appUpdater, 'applyAvailableUpdate')
      .mockImplementation(async () => new Promise(() => {}));

    render(
      <UpdateModal
        update={{
          version: '0.36.39',
          channel: 'tauri',
          exeUrl: 'https://example.com/setup.exe',
        }}
        autoStart={false}
        onDismiss={() => {}}
      />
    );

    expect(screen.getByTestId('update-prompt-modal')).toBeTruthy();
    expect(applySpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('update-confirm-btn'));
    expect(applySpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('update-progress-view')).toBeTruthy();
  });

  it('distinguishes startup auto-update (runCheck(true)) from mid-session prompts (runCheck(false)) in App.tsx', () => {
    const appSrc = readFileSync(resolve(__dirname, '../App.tsx'), 'utf-8');
    expect(appSrc).toContain('runCheck(true)');
    expect(appSrc).toContain('runCheck(false)');
    expect(appSrc).toContain('setUpdateAutoStart(true)');
    expect(appSrc).toContain('setUpdateAutoStart(false)');
  });

  it('uses icon-only frameless Edit & Recap buttons, stage-bg banner fade, solid Recap cards, and solid Escuchando ahora cards with bare Play icon', () => {
    usePMusicStore.setState({
      authState: { connected: true, userId: 'u-pablo', displayName: 'Pablete88' } as any,
      userProfile: { userId: 'u-pablo', username: 'pablete88', displayName: 'Pablete88' },
      socialSubTab: 'amigos',
      friends: [
        {
          id: 'fr-danny',
          requesterId: 'u-pablo',
          addresseeId: 'u-danny',
          status: 'accepted',
          otherProfile: { userId: 'u-danny', username: 'danny', displayName: 'danny' },
          isIncoming: false,
        },
      ],
      friendActivities: {
        'u-danny': {
          userId: 'u-danny',
          displayName: 'danny',
          username: 'danny',
          trackId: 'tr-cosmo',
          trackTitle: 'COSMO',
          trackArtist: 'Alejo',
          thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/abc/250x250-000000-80-0-0.jpg',
          isPlaying: true,
          updatedAt: new Date().toISOString(),
        },
      },
      personalTopStats: {
        '7d': null,
        '30d': {
          window: '30d',
          totalPlays: 38,
          totalMinutes: 96,
          uniqueArtists: 13,
          uniqueTracks: 24,
          activeDays: 2,
          longestStreakDays: 1,
          avgMinutesPerActiveDay: 48,
          dailyActivity: [{ label: 'M', minutes: 90, plays: 35 }],
          topGenres: [{ genre: 'Pop / Urbano', percent: 76, plays: 29 }],
          topTracks: [{ key: 't1', title: 'BANE', subtitle: 'Lucho RK, La Pantera', plays: 3, minutes: 9 }],
          topArtists: [{ key: 'a1', title: 'La Pantera', plays: 34, minutes: 83 }],
        } as any,
        year: null,
      },
      hydrateSocialAndSubscribe: vi.fn().mockResolvedValue(undefined) as any,
      loadPersonalTopStats: vi.fn().mockResolvedValue(undefined) as any,
      openFriendProfile: vi.fn().mockResolvedValue(undefined) as any,
    });

    render(<FriendProfileView userId="u-pablo" />);
    const editBtn = screen.getByTestId('own-profile-edit-btn');
    const recapBtn = screen.getByTestId('own-profile-recap-btn');
    expect(editBtn.className).toContain('bg-transparent');
    expect(editBtn.textContent?.trim()).toBe('');
    expect(recapBtn.className).toContain('bg-transparent');
    expect(recapBtn.textContent?.trim()).toBe('');

    const heroBanner = screen.getByTestId('friend-hero-banner');
    expect(heroBanner.getAttribute('style') ?? '').toContain('var(--pm-page-stage-bg)');
    const recapSec = screen.getByTestId('profile-recap-stats');
    expect(recapSec.innerHTML).not.toContain('bg-gradient');

    cleanup();
    render(<SocialScreen />);
    const liveSection = screen.getByTestId('social-live-listening-section');
    expect(liveSection.className).toContain('bg-emerald-500/');
    expect(liveSection.getAttribute('style') ?? '').toBe('');
    const liveCard = screen.getByTestId('friend-live-activity-card');
    expect(liveCard.getAttribute('style') ?? '').toContain('background-color');
    expect(liveCard.querySelectorAll('img')).toHaveLength(1);
    const playBtn = within(liveCard).getByRole('button', { name: 'Reproducir COSMO' });
    expect(playBtn.className).toContain('bg-transparent');

    for (const label of [
      'Ver perfil de danny',
      'Chatear con danny',
      'Invitar a danny a Jam',
      'Crear Blend 100 con danny',
    ]) {
      const btn = screen.getByRole('button', { name: label });
      expect(btn.className).toContain('bg-transparent');
      expect(btn.textContent?.trim()).toBe('');
    }

    cleanup();
    render(<FriendProfileView userId="u-danny" />);
    for (const testId of [
      'friend-profile-chat-btn',
      'friend-profile-blend-btn',
      'friend-profile-jam-btn',
    ]) {
      const btn = screen.getByTestId(testId);
      expect(btn.className).toContain('bg-transparent');
      expect(btn.textContent?.trim()).toBe('');
    }

    const chatPanelSrc = readFileSync(
      resolve(__dirname, '../components/FriendChatPanel.tsx'),
      'utf-8'
    );
    expect(chatPanelSrc).not.toContain('bg-gradient');
    expect(chatPanelSrc).toContain('overflow-hidden rounded-lg');
    expect(chatPanelSrc).toContain('aria-label="Ver perfil"');
    expect(chatPanelSrc).toContain('aria-label="Invitar a Jam"');
  });
});
