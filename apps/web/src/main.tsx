import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/bricolage-grotesque/600.css';
import '@fontsource/bricolage-grotesque/700.css';
import '@fontsource/bricolage-grotesque/800.css';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import './styles/index.css';
import { App } from './App.tsx';

if (typeof document !== 'undefined') {
  document.documentElement.classList.add('pm-surface-liquid', 'pm-liquid-glass-all');
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });
}

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

if (typeof window !== 'undefined') {
  const loadDeferredFonts = () => {
    void import('./utils/deferred-fonts.ts').catch(() => {});
  };
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    PMusicNative?: { onYtDecipherResult?: (reqId: string, json: string) => void };
  };
  if (typeof win.PMusicNative?.onYtDecipherResult === 'function') {
    setTimeout(() => {
      void import('./platform/android-yt-decipher.ts')
        .then((m) => m.initAndroidYtDecipherBridge())
        .catch(() => {});
    }, 350);
  }
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(loadDeferredFonts, { timeout: 600 });
  } else {
    setTimeout(loadDeferredFonts, 250);
  }
}
