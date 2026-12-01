<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/pmusic-hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/pmusic-hero-light.svg" />
  <img src="docs/assets/pmusic-hero-light.svg" alt="pMusic — Reproductor de música multiplataforma estilo burbujas Liquid Glass para Windows, Android y Web" width="100%" />
</picture>

<br />
<br />

<a href="https://github.com/pabloburgos/pMusic/releases/latest">
  <img src="docs/assets/pmusic-cta-windows.svg" width="232" alt="Descargar pMusic para Windows (Setup .exe)" />
</a>
&nbsp;&nbsp;
<a href="https://github.com/pabloburgos/pMusic/releases/latest">
  <img src="docs/assets/pmusic-cta-android.svg" width="232" alt="Descargar pMusic para Android (APK v0.25.4)" />
</a>
&nbsp;&nbsp;
<a href="https://pmusic-olive.vercel.app">
  <img src="docs/assets/pmusic-cta-web.svg" width="232" alt="Abrir pMusic Web Player" />
</a>

<br />
<br />

[![Release](https://img.shields.io/github/v/release/pabloburgos/pMusic?label=Release&color=6366F1&style=for-the-badge)](https://github.com/pabloburgos/pMusic/releases/latest)
[![Plataformas](https://img.shields.io/badge/Plataformas-Windows_%C2%B7_Android_%C2%B7_Web-10B981?style=for-the-badge)](#descargas-v0254)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-38BDF8?style=for-the-badge&logo=typescript&logoColor=white)](tsconfig.base.json)
[![License: MIT](https://img.shields.io/badge/Licencia-MIT-EC4899?style=for-the-badge)](LICENSE)

**Reproductor de música multiplataforma con audio FLAC Lossless, estética adaptativa *Liquid Glass* en estilo burbujas, sincronización en vivo con amigos y soporte nativo para Waze y Android Auto.**

[Descargas](#descargas-v0254) · [Funciones](#funciones-principales) · [Capturas](#capturas) · [Detalles técnicos](#detalles-técnicos) · [Guías](#guías-y-documentación)

</div>

---

## Descargas (`v0.25.4`)

Los binarios listos para instalar están disponibles en [**GitHub Releases (`v0.25.4`)**](https://github.com/pabloburgos/pMusic/releases/latest):

| Plataforma | Archivo | Qué incluye |
| :--- | :--- | :--- |
| **Windows (64 bits)** | **`pMusic-Setup-0.25.4.exe`** | Instalador autónomo con Electron 45, servidor HTTP Range local para FLAC, Discord Rich Presence y actualizaciones OTA en la pantalla de inicio. |
| **Android (API 24+)** | **`pMusic-Android.apk`** | APK nativa firmada con servicio foreground, `MediaBrowserService` para **Waze y Android Auto**, caché offline de audio/portadas y notificaciones de nueva versión. |
| **Base de datos** | **`supabase-schema.sql`** | Esquema PostgreSQL idempotente con políticas RLS y Realtime para sincronizar biblioteca, historial, amigos y Jams en el plan gratuito de Supabase. |

> [!TIP]
> **Actualizaciones OTA sin reinstalar:** a partir de `v0.23.2+`, las mejoras de interfaz y motor se descargan automáticamente al abrir la app mediante [`ota/latest.json`](ota/latest.json). Cuando hay un binario nativo nuevo en Android, la app te avisa con una notificación.

---

## Funciones principales

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/pmusic-features-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/pmusic-features-light.svg" />
    <img src="docs/assets/pmusic-features-light.svg" alt="Cuadrícula de 6 burbujas con las funciones principales de pMusic: audio FLAC, estética adaptativa, radar de 15 días, Connect y Jams, Waze y Android Auto, y caché offline con OTA" width="100%" />
  </picture>
</p>

- **Streaming optimizado en FLAC y cambio instantáneo de calidad:** conmuta en tiempo real entre **Máxima (FLAC / Hi-Res)**, **Alta** y **Ahorro** sin reiniciar el tema, con precarga de rangos HTTP, crossfade configurable y normalización real por RMS.
- **Estética adaptativa (*Liquid Glass*, *Frosted Glass* y *Normal*):** menús y popovers translúcidos coherentes con tu modo visual, selección múltiple por recuadro desde márgenes + clic derecho por lote en escritorio, y hojas deslizantes desde abajo en móvil.
- **Radar de estrenos y mixes diarios:** *Descubre lo Nuevo* (últimos 15 días), *Daily Mix* y *Daily Discover* de 100 pistas con caché instantánea y esqueletos desde el primer fotograma.
- **pMusic Connect y Jams en vivo:** transfiere la reproducción entre Windows, Android y Web con latencia mínima o escucha junto a amigos en salas sincronizadas con letras mediante LRCLIB.
- **Waze y Android Auto nativos:** `es.pmusic.app.PMusicMediaBrowserService` expone la cola actual, recientes, playlists y *Me gusta* con carátulas y arranque en frío directo desde el coche.

---

## Capturas

### Windows Desktop — Inicio personalizado y Reproducción con letras sincronizadas
| Inicio y mixes editoriales | Reproduciendo ahora |
| :---: | :---: |
| <img src="docs/assets/desktop-home.png" alt="Pantalla de inicio de pMusic en Windows Desktop" width="100%" /> | <img src="docs/assets/desktop-now-playing.png" alt="Vista Reproduciendo ahora en pMusic Desktop con fondo ambiental y controles" width="100%" /> |

### Android — Navegación flotante y reproductor compacto
| Inicio móvil y mini-reproductor | Vista Reproduciendo en Android |
| :---: | :---: |
| <img src="docs/assets/mobile-home.png" alt="Pantalla de inicio de pMusic en Android" width="310" /> | <img src="docs/assets/mobile-now-playing.png" alt="Reproductor a pantalla completa de pMusic en Android" width="310" /> |

---

## Detalles técnicos

<details>
<summary><b>Arquitectura del monorepo y paquetes</b></summary>

```text
pMusic/
├── packages/
│   ├── core/             # Modelos de dominio, contratos de plataforma y tokens de diseño
│   ├── providers/        # Adaptadores de catálogo, radar de estrenos 15d, proxy Range y letras LRCLIB
│   ├── audio-engine/     # Motor dual-deck Web Audio, crossfade, EQ de 5 bandas y normalización RMS
│   ├── recommendations/  # Algoritmo de afinidad, Daily Mix / Daily Discover y reordenación de búsqueda
│   └── sync/             # Autenticación Supabase, pMusic Connect, Jams y caché offline IndexedDB
├── apps/
│   ├── web/              # Interfaz compartida (React 19 + TypeScript + Tailwind CSS v4 + Zustand)
│   ├── desktop/          # Host Electron 45 (proxy loopback 127.0.0.1, Discord RPC, OTA e instalador Windows)
│   └── mobile/           # Contenedor Android nativo (WebView, MediaBrowserService para Waze/Auto y pipeline aapt2/d8)
├── scripts/              # Generación de bundles OTA, assets SVG y utilidades de release
├── supabase/             # Esquema PostgreSQL, RLS y publicaciones Realtime
└── ota/                  # Manifiesto latest.json y paquete web comprimido OTA
```

</details>

<details>
<summary><b>Stack tecnológico</b></summary>

- **Interfaz compartida:** React 19, TypeScript 5.9, Vite 7, Tailwind CSS v4, Zustand y Lucide Icons.
- **Escritorio (Windows):** Electron 45, servidor HTTP local en `127.0.0.1` con soporte `206 Partial Content` y Discord Rich Presence.
- **Móvil (Android):** Java nativo sobre SDK de Android (`aapt2` + `javac` + `d8` + `apksigner`), `WebViewAssetLoader`, `PMusicPlaybackService` y `PMusicMediaBrowserService` para Waze y Android Auto.
- **Sincronización y nube:** Supabase (Auth, PostgreSQL con RLS, Realtime Presence/Broadcast) y funciones serverless en Vercel.

</details>

<details>
<summary><b>Compilación y desarrollo local (Node &gt;= 22.12)</b></summary>

```bash
# 1. Instalar dependencias del monorepo
npm install

# 2. Verificar tipos en todos los workspaces
npm run typecheck

# 3. Compilar la interfaz web y el paquete OTA
npm run build:web
npm run build:ota

# 4. Generar aplicación de escritorio e instalador .exe (Windows)
npm run dist:win

# 5. Compilar y firmar la APK de Android (requiere Android SDK Build-Tools + JDK 11+)
npm run build:apk
```

</details>

---

## Guías y documentación

- [**Guía de compilación en Windows**](docs/GUIA_WINDOWS.md) — Requisitos e instrucciones para Electron y el instalador.
- [**Guía de compilación en Android**](docs/GUIA_ANDROID.md) — Pipeline nativo `aapt2`/`d8`/`apksigner` sin Gradle.
- [**Guía de Supabase Sync y Jams**](docs/GUIA_SUPABASE.md) — Configuración de sincronización gratuita entre dispositivos.
- [**Guía de contribución**](CONTRIBUTING.md) · [**Política de seguridad**](SECURITY.md) · [**Licencia MIT**](LICENSE)

<br />

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/pmusic-footer-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/pmusic-footer-light.svg" />
    <img src="docs/assets/pmusic-footer-light.svg" alt="pMusic v0.25.4 — Reproductor multiplataforma para Windows, Android y Web bajo licencia MIT" width="100%" />
  </picture>
</p>
