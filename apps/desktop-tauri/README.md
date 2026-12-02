# pMusic Desktop — Tauri v2

Shell nativo ligero sobre **Rust + WebView2** (`apps/desktop-tauri`) con sidecar API completo (`@pmusic/providers`), controles de ventana sin marco, bandeja del sistema y persistencia local.

## Qué incluye esta build
- **Ejecutable compilado**: `src-tauri/target/release/pMusic.exe` (~9 MB)
- **Instalador NSIS Windows**: `src-tauri/target/release/bundle/nsis/pMusic_0.33.0_x64-setup.exe` (~4.67 MiB)
- **Sidecar local**: `src/api-sidecar.ts` -> empaquetado con `esbuild` en `src-tauri/resources/pmusic-api-server.cjs` (puerto `127.0.0.1:47820`, CORS habilitado, `/api/stream/*`, `/api/import/spotify`, Google Drive FLAC).
- **Puente nativo**: controles de ventana sin marco (`window_minimize`, `window_toggle_maximize`, `window_close`, `window_is_maximized`, `data-tauri-drag-region`), pantalla completa, bandeja del sistema con minimizar al cerrar, y almacén persistente (`pmusic-vault.json`, `desktop-tray.json`).

## Requisitos y compilación
- Toolchain Rust (`rustc` / `cargo` `x86_64-pc-windows-msvc`), Windows 11 SDK (`10.0.22621+`) y Node.js `>=22`.
```powershell
npm install --prefix apps/desktop-tauri
cd apps/desktop-tauri
npm run build
```
