# pMusic Desktop — Tauri v2 Migration

Parallel Tauri v2 desktop workspace (`apps/desktop-tauri`) alongside Electron (`apps/desktop`) so all platforms stay 100% functional during the transition.

## Architecture
- **Phase 1 (Implemented here)**:
  - Native Windows WebView2 shell (`tauri.conf.json` with `frontendDist: "../../web/dist"`, frameless `decorations: false`, single-instance lock, and persistent window state).
  - Native Rust window control commands (`window_minimize`, `window_toggle_maximize`, `window_close`, `window_is_maximized`, `open_external_url`) wired in `apps/web/src/platform/web-bridge.ts`.
- **Phase 2 (Next)**:
  - Sidecar / Rust loopback server for `/api/stream/*` & Spotify import (`@pmusic/providers`).
  - Discord Rich Presence (`discord-rich-presence` crate), global media shortcuts, and native bubble mini-player window.

## Prerequisites to compile natively on Windows
1. Install Rust toolchain (if not installed):
   ```powershell
   winget install Rustlang.Rustup
   ```
2. Install Tauri CLI & build:
   ```powershell
   npm install -w @pmusic/desktop-tauri
   npm run build -w @pmusic/desktop-tauri
   ```
