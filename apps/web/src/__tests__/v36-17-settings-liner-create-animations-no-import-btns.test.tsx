// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { App } from '../App.tsx';
import { CreatePlaylistModal } from '../components/CreatePlaylistModal.tsx';
import { PMusicSwitch } from '../components/PMusicSwitch.tsx';
import { LibraryScreen } from '../components/Screens.tsx';
import { SettingsModal } from '../components/SettingsModal.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';

describe('v0.36.17: Liner Matte Settings, Animated Create/Import Modal & Unified Create Triggers', () => {
  afterEach(() => {
    cleanup();
    usePMusicStore.setState({
      settingsOpen: false,
      createPlaylistModalOpen: false,
      importModalOpen: false,
      activeTab: 'Inicio',
      libraryCategory: 'Todo',
    });
  });

  it('removes all standalone Importar playlist buttons from desktop sidebar and Library, leaving only Create buttons', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 900, writable: true, configurable: true });

    render(<App />);
    expect(screen.queryByRole('button', { name: 'Importar playlist' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Crear nueva playlist' })).toBeDefined();
    cleanup();

    render(<LibraryScreen />);
    expect(screen.queryByRole('button', { name: 'Importar playlist' })).toBeNull();
    expect(screen.getByTestId('library-create-playlist-btn')).toBeDefined();
  });

  it('animates tab indicator, modal width, heading swap and directional pane slide between Desde cero and Importar', () => {
    act(() => {
      usePMusicStore.setState({ createPlaylistModalOpen: true });
    });

    render(<CreatePlaylistModal />);

    const dialog = screen.getByTestId('create-playlist-modal');
    const indicator = screen.getByTestId('create-playlist-tab-indicator');
    expect(dialog.className).toContain('transition-[max-width]');
    expect(indicator.style.transform).toContain('translate3d(0%, 0, 0)');
    expect(screen.getByTestId('create-playlist-pane-scratch')).toBeDefined();

    fireEvent.click(screen.getByTestId('create-playlist-tab-import'));
    expect(indicator.style.transform).toContain('translate3d(100%, 0, 0)');
    const importPane = screen.getByTestId('create-playlist-pane-import');
    expect(importPane.className).toContain('pm-panel-slide-from-right');

    fireEvent.click(screen.getByTestId('create-playlist-tab-scratch'));
    expect(indicator.style.transform).toContain('translate3d(0%, 0, 0)');
    const scratchPane = screen.getByTestId('create-playlist-pane-scratch');
    expect(scratchPane.className).toContain('pm-panel-slide-from-left');

    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('@keyframes pmPanelSlideFromRight');
    expect(cssSrc).toContain('@keyframes pmPanelSlideFromLeft');
    expect(cssSrc).toContain('@keyframes pmHeadingSwap');
    expect(cssSrc).toContain('@keyframes pmExpandReveal');
  });

  it('redesigns SettingsModal to borderless matte Liner palette with zero box borders or rings', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 900, writable: true, configurable: true });

    act(() => {
      usePMusicStore.setState({ settingsOpen: true, themeId: 'obsidian' });
    });

    render(<SettingsModal />);
    const modal = screen.getByTestId('settings-view');
    const rail = screen.getByTestId('settings-sidebar-rail');
    const contentPane = screen.getByTestId('settings-content-pane');

    expect(modal.style.backgroundColor).toBe('var(--pm-bg-canvas)');
    expect(rail.style.backgroundColor).toBe('var(--pm-bg-canvas)');
    expect(contentPane.style.backgroundColor).toBe('var(--pm-bg-stage)');
    expect(contentPane.className).not.toMatch(/\bborder\b/);

    fireEvent.click(screen.getByRole('tab', { name: /Apariencia/i }));

    const themeCard = screen.getByTestId('theme-card-obsidian');
    expect(themeCard.className).not.toMatch(/\bborder\b/);
    expect(themeCard.className).not.toContain('ring-1');
    expect(themeCard.className).toContain('pm-card-lift');

    const lightCard = screen.getByTestId('theme-card-nordic-light');
    expect(lightCard.className).not.toMatch(/\bborder\b/);
    expect(screen.queryByTestId('accent-preset-auto')).toBeNull();

    const dockBtn = screen.getByTestId('dock-style-classic-center');
    expect(dockBtn.className).not.toMatch(/\bborder\b/);

    const settingsSrc = readFileSync(resolve(__dirname, '../components/SettingsModal.tsx'), 'utf-8');
    expect(settingsSrc).not.toContain('Material de la interfaz');
    expect(settingsSrc).not.toContain('pm-border');

    cleanup();

    render(<PMusicSwitch checked={false} ariaLabel="Switch de prueba" onChange={() => {}} />);
    const sw = screen.getByRole('switch');
    expect(sw.className).not.toContain('ring-1');
    expect(sw.querySelector('span')?.className).toContain('cubic-bezier(0.34,1.56,0.64,1)');
  });
});
