// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MobileNavIcon, type MobileNavTabId } from '../components/MobileNavIcons.tsx';

const readRepoFile = (rel: string) =>
  readFileSync(resolve(__dirname, '../../../..', rel), 'utf8');

const TABS: MobileNavTabId[] = ['Inicio', 'Buscar', 'Biblioteca', 'Social'];

function MobileNavPreview() {
  const [activeTab, setActiveTab] = React.useState<MobileNavTabId>('Inicio');
  return (
    <nav role="tablist" aria-label="Navegación móvil" data-testid="mobile-tab-bar-preview">
      {TABS.map((tab) => {
        const active = activeTab === tab;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={tab}
            title={tab}
            onClick={() => setActiveTab(tab)}
          >
            <MobileNavIcon tab={tab} active={active} />
            <span className="sr-only">{tab}</span>
          </button>
        );
      })}
    </nav>
  );
}

describe('v0.36.44 playlist recommendations stability, social no-hover cards, and Instagram-style mobile navbar', () => {
  afterEach(() => {
    cleanup();
  });

  it('mobile navbar toggles outline (inactive) and filled (active) icons while keeping labels screen-reader only', () => {
    render(<MobileNavPreview />);

    const getTabs = () => screen.getAllByRole('tab');
    expect(getTabs().map((el) => el.textContent?.trim())).toEqual(TABS);

    // Every label inside mobile tabs must use sr-only so icons stand alone visually
    for (const tabBtn of getTabs()) {
      const labelSpan = tabBtn.querySelector('span.sr-only');
      expect(labelSpan).not.toBeNull();
    }

    const getTab = (tab: MobileNavTabId) => screen.getByRole('tab', { name: tab });

    // Initially Inicio is active/filled and the rest are outline
    expect(getTab('Inicio').querySelector('svg')?.getAttribute('data-icon-filled')).toBe('true');
    expect(getTab('Buscar').querySelector('svg')?.getAttribute('data-icon-filled')).toBe('false');
    expect(getTab('Biblioteca').querySelector('svg')?.getAttribute('data-icon-filled')).toBe('false');
    expect(getTab('Social').querySelector('svg')?.getAttribute('data-icon-filled')).toBe('false');

    // Clicking Buscar switches filled state to Buscar only
    fireEvent.click(getTab('Buscar'));
    expect(getTab('Inicio').querySelector('svg')?.getAttribute('data-icon-filled')).toBe('false');
    expect(getTab('Buscar').querySelector('svg')?.getAttribute('data-icon-filled')).toBe('true');

    // Clicking Biblioteca switches filled state to Biblioteca only
    fireEvent.click(getTab('Biblioteca'));
    expect(getTab('Buscar').querySelector('svg')?.getAttribute('data-icon-filled')).toBe('false');
    expect(getTab('Biblioteca').querySelector('svg')?.getAttribute('data-icon-filled')).toBe('true');

    // Clicking Social switches filled state to Social only
    fireEvent.click(getTab('Social'));
    expect(getTab('Biblioteca').querySelector('svg')?.getAttribute('data-icon-filled')).toBe('false');
    expect(getTab('Social').querySelector('svg')?.getAttribute('data-icon-filled')).toBe('true');
  });

  it('App.tsx wires MobileNavIcon and sr-only labels inside mobile-tab-bar', () => {
    const appSrc = readRepoFile('apps/web/src/App.tsx');
    const tabBarStart = appSrc.indexOf('data-testid="mobile-tab-bar"');
    expect(tabBarStart).toBeGreaterThan(-1);
    const tabBarEnd = appSrc.indexOf('</nav>', tabBarStart);
    expect(tabBarEnd).toBeGreaterThan(tabBarStart);
    const tabBarBlock = appSrc.slice(tabBarStart, tabBarEnd);

    expect(tabBarBlock).toContain('<MobileNavIcon');
    expect(tabBarBlock).toContain('<span className="sr-only">{item.label}</span>');
    expect(tabBarBlock).not.toContain('text-[11px]">{item.label}');
  });

  it('scopes pm-surface-card hover away from static Social, Chat, Profile, and Playlist wrappers', () => {
    const css = readRepoFile('apps/web/src/styles/index.css');
    expect(css).toContain('.pm-surface-card:not(.pm-no-hover):hover');
    expect(css).toContain('[data-theme="nordic-light"] .pm-surface-card:not(.pm-no-hover):hover');

    const chatSrc = readRepoFile('apps/web/src/components/FriendChatPanel.tsx');
    expect(chatSrc).not.toMatch(/pm-surface-card(?!\s+pm-no-hover)/);

    const profileSrc = readRepoFile('apps/web/src/components/FriendProfileView.tsx');
    expect(profileSrc).not.toMatch(/pm-surface-card(?!\s+pm-no-hover)/);

    const socialSrc = readRepoFile('apps/web/src/components/SocialScreen.tsx');
    // Static layout cards use pm-no-hover while interactive Blend cards keep pm-card-lift hover
    expect(socialSrc).toContain('pm-surface-card pm-no-hover');
    expect(socialSrc).toContain('pm-surface-card pm-card-lift');
  });

  it('keeps playlist recommendations stable when adding a recommended track instead of reloading the full list', () => {
    const screensSrc = readRepoFile('apps/web/src/components/Screens.tsx');
    const anchorIdx = screensSrc.indexOf('!isSamePlaylist || crossedThreshold');
    expect(anchorIdx).toBeGreaterThan(-1);

    const effectStart = screensSrc.lastIndexOf('useEffect(() => {', anchorIdx);
    const effectBlock = screensSrc.slice(effectStart, anchorIdx + 2200);

    expect(effectBlock).toContain('prev.filter((item) => !currentIds.has(item.id))');
    expect(screensSrc).toContain(
      'Sugerencias afines a tu playlist · pulsa Recargar para ver nuevas',
    );
  });
});
