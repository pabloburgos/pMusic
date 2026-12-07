// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { App } from '../App.tsx';

describe('v0.36.7 Liner-style frameless embedded buttons across pMusic', () => {
  afterEach(() => {
    cleanup();
  });

  it('defines frameless .pm-icon-btn, .pm-tab-liner and .pm-sidebar-nav-item and strips liquid-glass frames across all surface modes in index.css', () => {
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');

    expect(cssSrc).toContain('.pm-icon-btn {');
    expect(cssSrc).toContain('.pm-icon-btn-hero {');
    expect(cssSrc).toContain('.pm-tab-liner {');
    expect(cssSrc).toContain('.pm-sidebar-nav-item {');

    const secondaryIdx = cssSrc.indexOf('.pm-btn-secondary {');
    expect(secondaryIdx).toBeGreaterThan(-1);
    const secondaryBlock = cssSrc.slice(secondaryIdx, secondaryIdx + 300);
    expect(secondaryBlock).toContain('background: transparent !important;');
    expect(secondaryBlock).toContain('backdrop-filter: none !important;');

    const liquidChipIdx = cssSrc.indexOf('.pm-glass-chip,\n:root:not(.pm-surface-frosted)');
    const chipStart =
      liquidChipIdx > -1
        ? liquidChipIdx
        : cssSrc.indexOf(':root:not(.pm-surface-frosted):not(.pm-surface-simple) .pm-glass-chip');
    expect(chipStart).toBeGreaterThan(-1);
    const liquidChipBlock = cssSrc.slice(chipStart, chipStart + 500);
    expect(liquidChipBlock).toContain('background: transparent !important;');
    expect(liquidChipBlock).toContain('backdrop-filter: none !important;');

    const frostedChipIdx = cssSrc.indexOf('html.pm-surface-frosted .pm-glass-chip');
    expect(frostedChipIdx).toBeGreaterThan(-1);
    const frostedChipBlock = cssSrc.slice(frostedChipIdx, frostedChipIdx + 400);
    expect(frostedChipBlock).toContain('background: transparent !important;');
    expect(frostedChipBlock).toContain('backdrop-filter: none !important;');

    const simpleChipIdx = cssSrc.indexOf('html.pm-surface-simple .pm-glass-chip');
    expect(simpleChipIdx).toBeGreaterThan(-1);
    const simpleChipBlock = cssSrc.slice(simpleChipIdx, simpleChipIdx + 450);
    expect(simpleChipBlock).toContain('background: transparent !important;');
    expect(simpleChipBlock).toContain('backdrop-filter: none !important;');

    const dockClusterIdx = cssSrc.indexOf(
      ':root:not(.pm-surface-frosted):not(.pm-surface-simple) .pm-dock-cluster'
    );
    expect(dockClusterIdx).toBeGreaterThan(-1);
    const dockClusterBlock = cssSrc.slice(dockClusterIdx, dockClusterIdx + 350);
    expect(dockClusterBlock).toContain('background: transparent !important;');
    expect(dockClusterBlock).toContain('border: none !important;');
  });

  it('renders desktop shell, dock, header Recap/reset buttons and Home filter tabs as frameless Liner elements', () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1280,
    });
    render(<App />);

    const backBtn = screen.getByTestId('back-detail-btn');
    const fwdBtn = screen.getByTestId('forward-nav-btn');
    const notifBtn = screen.getByTestId('desktop-notifications-btn');
    const eqBtn = screen.getByTestId('dock-eq-btn');
    const volBtn = screen.getByTestId('dock-volume-btn');
    const recapBtn = screen.getByTestId('home-header-recap-btn');
    const resetBtn = screen.getByTestId('reset-home-recommendations-btn');

    for (const btn of [backBtn, fwdBtn, notifBtn, eqBtn, volBtn, resetBtn]) {
      expect(btn.className).toContain('pm-icon-btn');
      expect(btn.className).not.toContain('bg-white/[0.08]');
      expect(btn.className).not.toContain('bg-white/[0.16]');
      expect(btn.className).not.toContain('border-white/');
    }

    expect(recapBtn.className).toContain('bg-transparent');
    expect(recapBtn.className).not.toContain('border-white/14');
    expect(recapBtn.className).not.toContain('bg-white/[0.06]');

    const homeTablist = screen.getByRole('tablist', { name: /Filtros de inicio/i });
    const homeTabs = Array.from(homeTablist.querySelectorAll('[role="tab"]'));
    expect(homeTabs.length).toBeGreaterThan(0);
    for (const tab of homeTabs) {
      expect(tab.className).toContain('pm-tab-liner');
      expect(tab.className).not.toContain('pm-btn-primary');
      expect(tab.className).not.toContain('pm-btn-secondary');
    }

    const sidebarTablist = screen.getByRole('tablist', { name: /Secciones principales/i });
    const sidebarTabs = Array.from(sidebarTablist.querySelectorAll('[role="tab"]'));
    expect(sidebarTabs.length).toBeGreaterThan(0);
    for (const tab of sidebarTabs) {
      expect(tab.className).toContain('pm-sidebar-nav-item');
      expect(tab.className).not.toContain('pm-btn-primary');
    }
  });
});
