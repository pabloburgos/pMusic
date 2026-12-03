# Guía Visual, Narrativa y de Animación 2D — pMusic Recap (Rediseño desde cero)

> **Propósito de este documento:** Definir el sistema visual, narrativo, tipográfico, cromático, de animación y de arquitectura dual (`9:16` vertical y `16:9` horizontal panorámico) para el rediseño completo desde cero de **pMusic Recap** sobre React `19.3.1`, Tailwind CSS `4.3.5` y `framer-motion` `14.14.0` (+ `gsap` opcional acotado).
> Toda decisión aquí especificada se apoya en la identidad real de pMusic, en el análisis multimedia de referencia ([recap-analisis.md](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/docs/recap-analisis.md)) y en la auditoría real de datos, audio y modo sin conexión (`#20`).

---

## 1. Principios de Dirección de Arte e Identidad 2D de pMusic

### 1.1. Reglas de Identidad y Prohibiciones Estrictas
1. **100% 2D plano, gráfico y tipográfico (CERO 3D):**
   - Se eliminan por completo la metáfora *Space-to-Earth* (`RecapSpaceDescentWorld.tsx`), las partículas espaciales (`RecapMagicCanvas.tsx`), la cinta sinusoidal gigante (`RecapOrganicRibbon`), `Cover3D` (`perspective: 1100px` + inclinación al ratón) y `text3DStyle` (6 capas de `textShadow` oscuro).
   - La profundidad se construye exclusivamente mediante **escala tipográfica**, **contraste cromático**, **superposición limpia de capas 2D** (manchas térmicas pictóricas, tarjetas, cápsulas, anillos concéntricos vectoriales) y **movimiento elástico/resortes en X/Y/Scale/Opacity**.
2. **Cero copia de Spotify / Wrapped (prohibida la metáfora del sobre o invitaciones ajenas):**
   - Prohibido replicar logotipos, isotipos, tipografía *Spotify Mix*, paleta verde ácido (`#1DB954` / `#D2F763`), shaders térmicos de calor propios de Spotify o metáforas/textos de los clips de referencia (prohibido cualquier **sobre coleccionable/desgarro**, estuche de cerezas, piscina de California, *Listening Age*, *Audio Twin* o *Wrapped Party*).
   - De las referencias ([recap-analisis.md](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/docs/recap-analisis.md)) se adopta **únicamente** la gramática audiovisual que funciona: ritmo en micro-capítulos (**teaser → puente → revelación → acción**), jerarquía máxima de 3 niveles, aire visual amplio (`35–45%` de lienzo respirado), una idea visual única por pantalla, interactividad directa y banda sonora viva por capítulo.
   - **Nota técnica obligatoria sobre Motion:** `@pmusic/web` usa `framer-motion@^14.14.0`. Todos los componentes del Recap deben importar **siempre desde `'framer-motion'`** (NUNCA `'motion/react'`).
3. **Prohibido el aspecto de dashboard o plantilla repetida:**
   - Prohibido repetir el mismo layout de `eyebrow + título + divide-y` en múltiples pantallas. Cada pantalla tiene una metáfora gráfica 2D propia y un formato distinto de lectura/interacción.
   - Prohibido inventar métricas sociales o comparativas con terceros (*"Top 0.1% mundial"*, *"Más que el 94% de oyentes"*). Todo número mostrado proviene de datos reales auditables del usuario.

### 1.2. ADN Gráfico Nativo de pMusic
El lenguaje visual nace directamente de los activos reales de la marca:
- **Squircle maestro e isotipo `'p'`-auricular** ([pMusic-icon.svg](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/assets/pMusic-icon.svg), [PMusicLogo.tsx](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/PMusicLogo.tsx), [pmusic-logo-paths.ts](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/pmusic-logo-paths.ts)):
  - Contenedor squircle `#060608` (`rx=64` sobre `256×256`) con trazo blanco translúcido (`rgba(255, 255, 255, 0.14)`).
  - Isotipo `PMUSIC_P_MARK_PATH` (`160.5×200`, `fillRule="evenodd"`): silueta orgánica redondeada en forma de `'p'` y auricular con contrapunto ojival interior.
  - Wordmark globo `PMUSIC_WORDMARK_PATH` (`677.6×200`): letras gorditas tipo globo, cálidas y musicales.
- **Primitivas 2D derivadas del isotipo:**
  - **Cápsulas globo (`rounded-full`) y squircles (`rounded-[28px]` / `rounded-[36px]`)** heredando la curvatura blanda del icono.
  - **Anillos de onda acústica planos** (trazos finos de `1.5px`–`2px` o rellenos translúcidos `8%–14%`, sin blurs pesados ni brillo 3D).
  - **Sellos y pestañas de coleccionista** (franjas de color plano en bordes de tarjetas, boletos con muesca semicircular lateral y divisores sutiles).

### 1.3. Sistema Tipográfico Oficial
Todas las familias ya están disponibles en el proyecto ([deferred-fonts.ts](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/utils/deferred-fonts.ts) y [index.css](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/styles/index.css#L28-L32)):

| Rol en Recap | Variable CSS | Familia | Pesos / Escala | Regla de uso |
| :--- | :--- | :--- | :--- | :--- |
| **Hero Globo / Cifras Impacto** | `--pm-font-recap-hero` | `Baloo 2 Variable`, `Baloo 2`, fallback `Fredoka` | `700`–`800`, `line-height: 0.88–0.96`, `tracking: -0.03em` | Números gigantes (`1.420`, `#1`), palabra clave de impacto, logotipo de portada Recap. |
| **Display de Capítulo / Tarjetas** | `--pm-font-recap-display` | `Fredoka Variable`, `Fredoka` | `600`–`700`, `line-height: 1.02–1.12`, `tracking: -0.02em` | Títulos de capítulo, nombres de arquetipo, rangos en cromos y etiquetas cápsula. |
| **Editorial / Contraste Nítido** | `--pm-font-display` | `Bricolage Grotesque` | `600`–`800`, `line-height: 1.05–1.15` | Contraste editorial en pantallas analíticas/póster (`top-artist`, `final-card`, subtítulos protagonistas). |
| **Cuerpo Conversacional** | `--pm-font-body` | `Plus Jakarta Sans` | `400`–`600`, `>= 14px` (`15–18px` ideal), `line-height: 1.45` | Máximo 1–2 líneas de relato humano por pantalla (`<= 68` caracteres por línea). Prohibido texto `< 12px`. |
| **Métricas Tabulares** | `--pm-font-mono` | `JetBrains Mono` (`tabular-nums`) | `500`–`600` | Solo contadores en movimiento, marcas de fecha/hora (`23:15`) y duraciones para evitar saltos horizontales. |

**Jerarquía estricta de 3 niveles por pantalla** (sin etiquetas ALL-CAPS genéricas ni cadenas separadas por `·` innecesarias):
1. **Contexto / Eyebrow** (`13–14px` en móvil, `14–16px` en desktop, peso `600`, sentence case, color acento o blanco al `72%`).
2. **Protagonista** (cifra gigante, carátula o titular globo breve).
3. **Remate humano** (máximo 1–2 líneas conversacionales en `Plus Jakarta Sans`).

---

## 2. Paleta Cromática y Tokens Tailwind CSS v4

### 2.1. Paleta Base y Acentos por Capítulo (Anclada a `themes.ts`)
El Recap utiliza un **lienzo oscuro OLED unificado** (`#060608` / `#070709`, en coherencia con el squircle del icono y `Obsidian` en [themes.ts](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/utils/themes.ts#L137-L198)) para que las carátulas, el wordmark blanco y los acentos cromáticos respiren con contraste AAA. Cada capítulo adopta **un único acento protagonista** extraído de la familia cromática oficial de pMusic:

| Familia pMusic (`themes.ts`) | Hex Acento Principal | Hex Superficie Tinte 2D (Fondo sutil) | Hex Tinta sobre Acento | Uso asignado en Recap |
| :--- | :---: | :---: | :---: | :--- |
| **Obsidian Marfil** (`obsidian` / `white`) | `#FFFFFF` | `#0F1016` | `#060608` | Botones CTA universales, `intro` base, `final-card` marco limpio. |
| **Ámbar Vinilo** (`vinyl-amber`) | `#F59E0B` (`#FDE68A` luz) | `#161009` | `#120C08` | `first-track` (ticket cálido), `top-albums` (colección vinilo/CD). |
| **Cian Nocturno** (`cyber-indigo`) | `#38BDF8` (`#7DD3FC` luz) | `#081024` | `#050814` | `minutes` (reloj y racha), `timeline-habits` (pulso temporal). |
| **Violeta DJ** (`--pm-accent-dj`) | `#C084FC` (`#E9D5FF` luz) | `#120B1F` | `#0E0717` | `quiz` (tensión/apuesta), `top-tracks` (escaparate interactivo). |
| **Esmeralda Hi-Res** (`emerald-forest`) | `#34D399` (`#A7F3D0` luz) | `#06150F` | `#04120B` | `genres` (espectro sonoro), `playlist-cta` (acción guardar). |
| **Rosa Terciopelo** (`crimson-rose`) | `#FB7185` (`#FECDD3` luz) | `#19090F` | `#18050A` | `top-track` (#1 clímax pasional), `top-artist` y `top-artists`. |

> **Regla de contraste:** Todo texto secundario sobre fondo oscuro tintado debe mantener contraste `>= 4.5:1` (`rgba(245, 245, 247, 0.78)` o superior). En tarjetas de color sólido claro (como `final-card` o pastillas CTA `#FFFFFF`), la tinta siempre será `#060608`.

### 2.2. Sistema Térmico / Pictórico 2D ("Pintura al escuchar") — `RecapThermalBackdrop`
En lugar de fondos planos muertos o escenas 3D, cada pantalla del Recap vive sobre un **lienzo pictórico térmico 2D vivo** que reacciona al pulso de la música (`beatProgress: 0..1`):
- **Arquitectura GPU ligera (cero `backdrop-blur-3xl` costoso):**
  1. **Base OLED `#060608`** que garantiza contraste AAA para tipografía globo blanca y carátulas.
  2. **Tres manchas térmicas radiales / cónicas 2D** compuestas mediante `radial-gradient` y `conic-gradient` suaves, animadas únicamente con `transform: translate3d(...) scale(...)` y `opacity`. En `vertical` (`9:16`) se equilibran arriba/abajo para dejar aire central; en `wide` (`16:9`) se distribuyen en diagonal panorámica acompañando las 12 columnas.
  3. **Halo central reactivo al audio (`beatProgress` `0..1`):** modula exclusivamente `transform: scale(...)` y `opacity` de un anillo/mancha focal sin disparar reflows ni bucles JS pesados.
  4. **Textura pictórica estática ligera:** grano SVG (`feTurbulence` estático al `4%` de opacidad) sobre capa fija `pointer-events-none` que aporta calidez de serigrafía/pintura musical sin coste por frame.
- **Pausa y Reducir Movimiento:** cuando `paused || reducedMotion` es verdadero, las derivas CSS se congelan al instante (`animation-play-state: paused` o sin animación) y `beatProgress` no aplica desplazamiento/escala, evitando cualquier fuga de CPU/GPU.

### 2.3. Tokens y Reglas en Tailwind CSS v4 (`@import "tailwindcss";`)
En [index.css](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/styles/index.css#L1) el proyecto ya usa **Tailwind CSS v4 (`@tailwindcss/vite` 4.3.5)**. Los tokens del Recap deben declararse dentro de `@theme` y variables de ámbito `.pm-recap-root` (sin archivos `tailwind.config.js` heredados):

```css
/* En apps/web/src/styles/index.css (sintaxis nativa Tailwind CSS v4) */
@custom-variant pm-reduced (&:where(html.pm-reduced-motion *, .pm-reduced-motion *));

@theme {
  --font-recap-hero: "Baloo 2 Variable", "Baloo 2", "Fredoka Variable", sans-serif;
  --font-recap-display: "Fredoka Variable", "Fredoka", "Baloo 2 Variable", sans-serif;
  --font-recap-editorial: "Bricolage Grotesque", sans-serif;
  --font-recap-body: "Plus Jakarta Sans", system-ui, sans-serif;
  --font-recap-mono: "JetBrains Mono", ui-monospace, monospace;

  --ease-recap-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-recap-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  --ease-recap-drawer: cubic-bezier(0.32, 0.72, 0, 1);

  --color-recap-canvas: #060608;
  --color-recap-ink: #F5F5F7;
  --color-recap-ink-muted: #B8B8C4;
  --color-recap-amber: #F59E0B;
  --color-recap-cyan: #38BDF8;
  --color-recap-violet: #C084FC;
  --color-recap-emerald: #34D399;
  --color-recap-rose: #FB7185;
}
```

**Utilidades recomendadas en Tailwind v4 (`@utility`):**
- `recap-safe-stage`: aplica `padding-top: max(16px, env(safe-area-inset-top))` y `padding-bottom: max(16px, env(safe-area-inset-bottom))`.
- `recap-pressable`: `transition: transform 150ms var(--ease-recap-out);` con `:active { transform: scale(0.97); }` (regla táctil `emil-design-eng`).

---

## 3. Arquitectura de Animación, Rendimiento y "Reducir Movimiento"

### 3.1. División de Motores: `framer-motion` (Principal) + `gsap` (Exclusivo Intro y Clímax #1)
- **Import obligatorio en el repo:** Usar `from 'framer-motion'` (la versión instalada en `apps/web/package.json` es `framer-motion@14.14.0`; `motion/react` no existe en `node_modules`). En `framer-motion` 14.14, las props abreviadas (`x`, `y`, `scale`, `rotate`) pueden correr en main thread si hay carga; para animaciones críticas de transición de slide o entrada pesada bajo carga de imágenes, preferir `transform: "translate3d(...)"` / `opacity` o springs cortos bien acotados.
- **Responsabilidades de `framer-motion`:**
  1. Transiciones de entrada y salida de capítulos mediante `<AnimatePresence mode="wait" custom={direction}>` (vertical/lateral según `9:16` vs `16:9`).
  2. Staggers declarativos breves entre niveles de lectura (`30ms–70ms` entre contexto, protagonista y remate humano — nunca bloqueantes de interacción).
  3. Gestos táctiles (`drag="x"` / `drag="y"`, umbral de velocidad `> 0.11` o distancia `> 48px`) y respuestas físicas del Quiz y el selector de carátulas.
- **Responsabilidades de `gsap` + `@gsap/react` (solo si se instala en Fase 2; de lo contrario, equivalente limpio):**
  1. **Únicamente en `intro`**: coreografía de inflado elástico de las letras globo `pMusic` + caída del punto/auricular + dispersión 2D controlada de cápsulas de color (duración total `<= 1.3s`).
  2. **Únicamente en `top-track` (clímax #1)**: secuencia de anticipación (`0.45s`) → expansión de carátula y estallido de anillos planos 2D (`0.85s`).
- **REGLA CERO COLISIÓN GSAP ↔ FRAMER MOTION:**
  - Un mismo elemento DOM **jamás** será animado simultáneamente por GSAP y por Framer Motion.
  - El contenedor de la diapositiva (`<motion.section>`) gestiona la transición de página (`x` / `opacity`); GSAP solo selecciona nodos hijos internos dedicados (`ref` con `useGSAP({ scope: containerRef })`) y se revierte limpiamente automáticamente al desmontar (`gsap.context().revert()`).
  - Ninguna animación arranca en `scale(0)`: todo elemento UI/editorial parte como mínimo de `scale(0.92)`–`scale(0.96)` + `opacity: 0`.
  - Nunca usar `ease-in` para entradas de UI ni `transition: all`.

### 3.2. Presupuesto GPU y Cero Fugas de Scroll / rAF
1. **Solo `transform`, `opacity` y `clip-path: inset(...)`:** Prohibido animar `width`, `height`, `top`, `left`, `margin`, `padding` o `filter: blur()` por encima de `12px`. Las barras de progreso de stories (`9:16` y `16:9`) y barras de datos se animan con **`scaleX` (`transform-origin: left`)**, nunca cambiando `width` cada frame.
2. **Cero bucles `requestAnimationFrame` ociosos:** Se prohíben bucles `rAF` permanentes en segundo plano.
   - El progreso del capítulo activo corre en un único temporizador liviano pausable (o animación CSS `scaleX` controlada por `animation-play-state: paused | running`).
   - El pulso rítmico musical se resuelve con CSS `@keyframes` de GPU (`scale` / `opacity` sutil, pausado al instante si el audio está en pausa/silencio o si hay movimiento reducido).
3. **Teclado sin lag:** Las pulsaciones rápidas de `ArrowRight` / `ArrowLeft` / `Escape` deben interrumpir limpiamente la transición en curso (`framer-motion` interrumpe con continuidad) en `<= 220ms` (`--ease-recap-out`).

### 3.3. Política Estricta de "Reducir Movimiento" (`html.pm-reduced-motion` + OS)
En el código anterior ([index.css](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/styles/index.css#L3676-L3688)) las animaciones solo obedecían `@media (prefers-reduced-motion: reduce)`, ignorando la preferencia interna de la app (`html.pm-reduced-motion`).
En el nuevo Recap:
- **Detección unificada en JS:** `const prefersReduced = useReducedMotion() || reducedMotionPrefFromStore;` (sincronizado con `html.pm-reduced-motion`).
- **Comportamiento visual:**
  - Se desactiva por completo GSAP (`gsap.matchMedia()` o bypass directo a estado final visible).
  - Cero traslaciones (`x`/`y`), cero rotaciones, cero count-ups acelerados (el número final aparece directo o con crossfade de opacidad de `160ms`), cero confetti volador y cero pulso rítmico continuo.
  - Todas las capas permanecen visibles (`opacity: 1; transform: none`) desde el primer instante; la transición entre capítulos pasa a un **crossfade puro de `160ms ease-out`**.
- **Regla CSS conjunta obligatoria:**
  ```css
  @media (prefers-reduced-motion: reduce) { /* ... */ }
  html.pm-reduced-motion .pm-recap-anim { animation: none !important; transition-duration: 160ms !important; transform: none !important; }
  ```

---

## 4. Mapa Honesto de Pantallas y Concepto Visual Único por Pantalla

> **Regla de honestidad de datos (verificada en `#20`):**
> - Cada pantalla solo se incluye en `eligibleSlides` si sus datos reales existen tras el cálculo limpio de `computeRecapSummary`.
> - Si `totalPlays === 0`: el Recap muestra **únicamente `intro`** en estado honesto vacío (*"Todavía no hay escuchas en este periodo"* + botón *"Explorar música"*), sin inventar gráficos ni minutos.
> - Si `startedFromLabel !== null` (ej. `"desde noviembre"` en modo año): se muestra una cápsula informativa clara en `intro` y `first-track` indicando desde qué mes existen registros reales.

### Resumen del Flujo Narrativo y Reglas de Omisión

| # | `RecapSlideId` | Título / Rol | Condición exacta para mostrarse (Omitir si falta) | Acento | Audio Asignado |
| :-: | :--- | :--- | :--- | :---: | :--- |
| 1 | `intro` | **Portada Viva** | Siempre (`hasAnyData` determina estado normal vs vacío) | Marfil / Multi-cápsula | Tema #2 o tema representativo (nunca #1) |
| 2 | `first-track` | **Primera Chispa** | `firstTrack !== null` (`totalPlays >= 1`, tras corregir umbral `>=2`) | Ámbar `#F59E0B` | **La propia `firstTrack`** |
| 3 | `minutes` | **Tiempo y Racha** | `totalPlays > 0` (`totalMinutes >= 1` o mostrar segs reales si `< 1 min`) | Cian `#38BDF8` | Tema #3 o #4 del Top |
| 4 | `genres` | **Espectro Sonoro** | Existen géneros reales clasificados (omitir si 100% es `'Sin género'`) | Esmeralda `#34D399` | Tema representativo del género #1 |
| 5 | `quiz` | **Adivina tu #1** | `quizGuessTopTrack !== null` (`uniqueTracks >= 3` y sin triple empate exacto a `1`) | Violeta `#C084FC` | Tema #3 (prohibido reproducir #1) |
| 6 | `top-track` | **Clímax: Canción #1** | `Boolean(topTracks[0])` | Rosa `#FB7185` | **Tema #1 (arranque protagonista)** |
| 7 | `top-tracks` | **Escaparate Top Canciones** | `uniqueTracks >= 2` (`topTracks.length >= 2`) | Violeta `#C084FC` | Canción seleccionada en el escaparate |
| 8 | `top-artist` | **Artista #1 (Monolito)** | `Boolean(topArtists[0])` | Rosa `#FB7185` | Tema principal del artista #1 |
| 9 | `top-artists` | **Cromos Top Artistas** | `uniqueArtists >= 2` (`topArtists.length >= 2`) | Rosa / Acento por rango | Tema del artista enfocado |
| 10 | `top-albums` | **Estantería de Álbumes** | `topAlbums.length >= 1` (copy singular si `=== 1`) | Ámbar `#F59E0B` | Tema del álbum #1 |
| 11 | `timeline-habits` | **Pulso y Horarios** | `timeline.length >= 2` o (`totalPlays >= 3` para bloque horarios) | Cian `#38BDF8` | Tema estrella del mes pico |
| 12 | `personality` | **Arquetipo Musical** | `personality !== null` (`totalPlays >= 5`) | Acento propio del arquetipo | Tema #2 o afín al arquetipo |
| 13 | `playlist-cta` | **Tu Playlist Recap** | `topTracks.length >= 1` | Esmeralda `#34D399` | Tema #1 o #2 |
| 14 | `final-card` | **Póster y Compartir** | `hasAnyData === true` | Marfil `#FFFFFF` | Tema #1 |

---

### Especificación Visual Única de Cada Pantalla (Cero Plantillas Repetidas)

#### 1. `intro` — Pulso Térmico del Auricular `'p'` (GSAP Signature)
- **Concepto visual (100% pMusic, cero sobres ni copias):** El squircle `#060608` con el isotipo **`p`-auricular** actúa como un **sello térmico sonoro**: al activarse irradia ondas concéntricas 2D de calor cromático que tiñen el lienzo oscuro (`RecapThermalBackdrop`), mientras el wordmark globo (`pMusic`) y la palabra **`Recap`** + periodo (`2026` o nombre del mes) en `Baloo 2` se inflan en 2D con cápsulas de acento pMusic orbitando en plano.
- **Estado vacío (`totalPlays === 0`):** El sello aparece sereno con un único halo tenue sin ondas ni cápsulas; titular honesto *"Tu año sonoro está por empezar"* + explicación breve + botón pill blanco `"Volver a pMusic"`.
- **Si `startedFromLabel` existe:** Cápsula sutil bajo el periodo: `"Registro real desde <mes>"`.

#### 2. `first-track` — La Primera Chispa (Boleto Cronológico 2D)
- **Concepto visual:** Un **ticket / boleto de concierto 2D plano** en Ámbar `#F59E0B` y negro `#0D0A06`, con muescas semicirculares en los laterales y código temporal tipográfico (`DD MMM · HH:MM` en `JetBrains Mono`).
- **Contenido real:** Fecha y hora exacta de `firstTrack.playedAt`, carátula cuadrada limpia, título y artista. Si `startedFromLabel !== null`, aclaración: *"La primera que escuchaste desde <mes>"*.

#### 3. `minutes` — Tiempo Contado y Racha (Tipografía a Sangre)
- **Concepto visual:** Cero tarjetas alrededor. El número protagonista (`totalMinutes` o `totalHours` con **1 decimal real preservado**, ej. `12,4 h`) se imprime gigante a sangre en `Baloo 2` con count-up `ease-out` de `~1.4s` (similar al ritmo medido en `g-1`), acompañado de un **anillo plano SVG de progreso** alrededor o detrás que marca el peso de los `activeDays` en el periodo.
- **Datos secundarios (máx. 2):** La frase comparativa real (`minutesComparison`) y una tira minimalista de cápsulas que representa `longestStreakDays` (usando el valor directo, sin forzar `Math.max(1)`). Si `totalMinutes === 0` pero `totalPlays > 0`, mostrar segundos reales (`"42 segundos escuchados"`).

#### 4. `genres` — Espectro Sonoro (Pila de Cápsulas Proporcionales 2D)
- **Concepto visual:** Prohibidas las barras horizontales genéricas. En su lugar, **cápsulas globo redondeadas (`rounded-full`) de alturas/anchos escalados** dispuestas como un acordeón orgánico en Esmeralda `#34D399`. La cápsula #1 es protagonista dominante en Esmeralda sólido con tinta `#04120B`; las #2–#5 alternan tonos jade y borde sutil.
- **Honestidad de datos:** Unificar métrica (`plays` o `minutes`) para que porcentaje y tamaño visual coincidan y sumen `100%`; incluir micro-nota discreta: *"Basado en tus géneros catalogados e inferidos"*.

#### 5. `quiz` — Adivina tu Canción #1 (Trivia Interactiva en 2 Tiempos)
- **Concepto visual:** Teaser directo *"Antes de revelarla… ¿cuál fue tu #1?"* + **3 cartas táctiles interactivas** (basadas en `quizGuessTopTrack.options`, asegurando cero empates engañosos).
- **Interacción y tiempos (adaptado de `g-1` / `g-8`):**
  - El temporizador de historia se **pausa automáticamente** hasta que el usuario responde.
  - Al tocar una opción: las dos descartadas bajan a `opacity: 0.32` y `scale(0.96)`; la elegida pulsa con un aro plano Violeta `#C084FC`; arriba aparece una cápsula de confirmación (`"¡Acertaste!"` o `"¡Casi! Era esta"`), manteniendo el suspense o invitando a avanzar inmediatamente a `top-track`.

#### 6. `top-track` — Clímax: Disco Térmico y Espectro 2D (GSAP Signature)
- **Concepto visual (exótico y 100% pMusic):** Escenario de revelación en Rosa Carmesí `#FB7185` + Ámbar cálido `#F59E0B`:
  - **Cortina líquida térmica (`clip-path: inset(...)` en `0.45s`):** abre el escenario revelando un **disco/lámina térmica 2D** con espectro radial plano detrás de la carátula cuadrada en alta resolución (resuelta offline-first).
  - **Cifra gigante a sangre (`N.º 1`)** en `Baloo 2` junto a anillos de espectro 2D que reaccionan al pulso de la música (`beatProgress`, pausados en `reducedMotion`).
- **Datos reales:** Título en grande, artista y conteo real (`X escuchas · Y min`), sin inventar percentiles.

#### 7. `top-tracks` — Escaparate Interactivo de Canciones (Abanico / Selector 2D)
- **Concepto visual:** Inspirado en la mecánica de exploración de `g-3`, sin listas `divide-y` estáticas. Las **2 a 5 carátulas** forman un **escaparate interactivo**: al tocar cualquiera (#1–#5), esa carátula crece al foco (sin perspectiva 3D), cambia el tema sonoro de fondo al instante y muestra sus métricas exactas (`plays` y `minutes`).

#### 8. `top-artist` — Artista #1 (Póster Editorial Monolito)
- **Concepto visual:** Retrato/carátula circular en anillo plano 2D con el nombre del artista en tipografía muy ancha y contundente (`Fredoka` / `Bricolage Grotesque`), acompañado por el **sello histórico real** que ya calcula el motor pero no se mostraba: `"Contigo desde <mes y año de firstListenAt>"` + minutos y escuchas reales (sin atribuir minutos duplicados por co-autoría ni partir nombres como `"Lil Nas X"`).

#### 9. `top-artists` — Tus Artistas Protagonistas (Baraja de Cromos 2D pMusic)
- **Concepto visual:** Colección propia de **cromos musicales 2D planos pMusic** (sin sobre previo ni estética de Spotify). Cada artista (#1–#5 o #2–#5) es una **tarjeta cromo pMusic** (`rounded-[28px]`, pestaña lateral vertical coloreada según rango, foto circular sobre fondo `#0B0B10`, nombre en `Fredoka` y dos datos reales: `minutos` y `reproducciones`).
- **Interacción:** En móvil `9:16`, mazo deslizable horizontal con **reverso 2D** al tocar (crossfade con `clip-path` o escala horizontal limpia para ver su `topTrackTitle` y fecha de primer encuentro); en `16:9`, los cromos se despliegan en fila panorámica.

#### 10. `top-albums` — Estantería de Álbumes en Bucle
- **Concepto visual:** **Fundas de vinilo/álbum 2D** escalonadas (cuadrado limpio de portada + una pestaña circular lateral asomando `24px` que sugiere el disco plano en `#18181F` con etiqueta del color acento Ámbar). Si solo existe `1` álbum real, el titular cambia a singular (*"Tu álbum en bucle"*).

#### 11. `timeline-habits` — Tu Año en Pulso y Horarios
- **Concepto visual:** Partitura visual 2D en Cian `#38BDF8`:
  - **Gráfica de cápsulas verticales** (todos los meses del periodo en orden, incluyendo meses en `0` como puntos base sutiles para no falsear la línea temporal), destacando el **mes pico** con un pin globo y su `topTrackTitle`.
  - **Reloj / Brújula de Hábito:** bloque paralelo que muestra `peakSlot` (`Madrugada`, `Mañana`, `Tarde`, `Noche`), `peakHour:00` y `peakDayName` junto a una mini-tira de 7 cápsulas `L M X J V S D`.

#### 12. `personality` — Tu Personalidad Musical (Emblema Geométrico 2D)
- **Concepto visual:** Cada uno de los 6 arquetipos reales (`RecapPersonalityId`) recibe un **emblema SVG 2D exclusivo** construido con trazos y arcos del lenguaje del icono pMusic:
  - `guardian-loop`: dos cápsulas entrelazadas en bucle cerrado.
  - `radar-sin-fronteras`: círculos concéntricos abiertos en abanico.
  - `frecuencia-nocturna`: media luna ojival + dos ondas acústicas.
  - `oido-de-vinilo`: disco plano con surcos concéntricos y centro `'p'`.
  - `pulso-inacabable`: secuencia ascendente de 5 barras-cápsula continuas.
  - `alquimista-de-momentos`: prisma/diamante redondeado 2D con 3 facetas planas.
- **Datos reales:** Título en `Baloo 2`, `reasonText` y **5 mini-barras cápsula** mostrando los 5 índices reales calculados (`Fidelidad`, `Descubrimiento`, `Nocturnidad`, `Completismo`, `Constancia`).

#### 13. `playlist-cta` — Tu Banda Sonora Recap
- **Concepto visual:** Mosaico plano `2×2` con las portadas de las primeras 4 canciones del Top 10, listado compacto de los títulos incluidos (scroll no necesario, máx. 5–6 visibles + `"+ X más"`), y botón pill blanco de guardado único por periodo (`"Guardar playlist Recap"` → cambia a `"Guardada en tu biblioteca"` persistido en store para evitar playlists duplicadas).

#### 14. `final-card` — Lámina Coleccionable de Alto Contraste y Exportación Dual
- **Concepto visual:** Escenario de cierre sobre lienzo térmico sereno `#060608`: previsualización nítida de una **lámina coleccionable de alto contraste pMusic** (tipografía globo `Baloo 2`, isotipo `'p'`-auricular y datos reales depurados) con selector en vivo entre formato **Vertical (`9:16`)** y **Panorámico (`16:9`)** (en desktop por defecto previsualiza `16:9` con toggle rápido a `9:16`; en móvil por defecto `9:16` con toggle a `16:9`). Dos botones claros de alto contraste: `"Descargar PNG"` y `"Compartir"` (Web Share API cuando aplique, con fallback a descarga PNG).

---

## 5. Arquitectura Dual Real: Vertical `9:16` vs Horizontal `16:9`

> **Regla fundamental:** Desktop (`16:9`) **NO** es un lienzo móvil centrado con franjas vacías a izquierda y derecha. El componente orquestador detecta el viewport (`isWideLandscape = width >= 900 && width > height * 1.1`) y renderiza composiciones y transiciones diseñadas específicamente para cada relación de aspecto.

```text
+-------------------------------+      +-------------------------------------------------------------+
|  9:16 VERTICAL (MÓVIL)        |      |  16:9 HORIZONTAL PANORÁMICO (ESCRITORIO / TV)               |
|  [═══][═══][══░][   ][   ]    |      |  [═══][═══][══░][   ][   ]  (barra superior interactiva)   |
|  [×]   [ılı Tema · Art]  [🔊] |      |  pMusic Recap 2026      [ılı Tema · Artista]   [⏸][🔊][×]  |
|                               |      |                                                             |
|        Eyebrow contexto       |      |  +-------------------------+   +-------------------------+  |
|                               |      |  |                         |   |  Eyebrow contexto       |  |
|     +-------------------+     |      |  |    CARÁTULA / VISUAL    |   |                         |  |
|     |  CARÁTULA / CIFRA |     |      |  |    PROTAGONISTA         |   |   CIFRA O TITULAR       |  |
|     |    PROTAGONISTA   |     |      |  |    (Cols 1–6)           |   |   GIGANTE A SANGRE      |  |
|     +-------------------+     |      |  |                         |   |   + Micro-relato        |  |
|                               |      |  |                         |   |   (Cols 7–12)           |  |
|      Titular + Remate         |      |  +-------------------------+   +-------------------------+  |
|      humano (1–2 líneas)      |      |                                                             |
|                               |      |  [< Anterior]                             [Siguiente >]     |
|  [Tap Izq]           [Tap Der]|      +-------------------------------------------------------------+
+-------------------------------+
```

### 5.1. Especificación Vertical `9:16` (Móvil / Portrait)
- **Lienzo:** `100dvh × 100vw`, `overflow: hidden`, safe areas respetadas.
- **HUD Superior (`~64px` + `safe-area-top`):**
  1. Fila de segmentos de progreso de historias (`height: 3px`, `gap: 4px`), uno por capítulo de `eligibleSlides`. El segmento activo rellena su ancho vía `transform: scaleX(progress)` (`origin-left`).
  2. Barra mínima: Botón `×` (cerrar), **píldora musical** `ılı Título · Artista` centrada (máx. `60%` de ancho, `truncate`), botón `Silenciar/Activar` (`>= 44×44px` hit target).
- **Cuerpo central:** Una única pieza focal centrada con `35–45%` de aire negativo. Listas de tops convertidas en carruseles o mazos deslizables (nunca tablas largas con scroll interno).
- **Transición entre capítulos:** Desplazamiento vertical u horizontal limpio (`translate3d` en eje X para avance de historias tipo *stories*, `240ms` `--ease-recap-out`) sin rebotes bruscos.
- **Gestos táctiles (`9:16`):**
  - **Tap zona izquierda (30%)** → capítulo anterior (`-1`).
  - **Tap zona derecha (70%)** → siguiente capítulo (`+1`). (Desactivado cuando el tap ocurre dentro de un control interactivo como botones de `quiz`, carrusel de `top-tracks` o `flip` de `top-artists`).
  - **Mantener pulsado (`pointerdown` > `160ms`)** → pausa el avance automático del capítulo y atenúa suavemente el HUD superior (`opacity: 0.35`) para apreciar la lámina limpia; al soltar (`pointerup`) reanuda.
  - **Swipe horizontal** (`|dx| > 48px` o `velocity > 0.11`) → cambia de capítulo con respuesta física de resorte.
  - **Swipe vertical hacia abajo** (`dy > 90px` o flick rápido hacia abajo desde reposo) → cierra el modal Recap con amortiguación (`--ease-recap-drawer`).

### 5.2. Especificación Horizontal `16:9` (Escritorio / TV)
- **Lienzo:** `100vw × 100vh`, grid de **12 columnas** centrado hasta `max-w-[1520px]` con padding lateral `clamp(36px, 5vw, 88px)`.
- **HUD Superior (`~76px`):**
  1. Barra segmentada de capítulos arriba (`height: 4px`, `gap: 6px`), clicable directamente para saltar a cualquier capítulo (`aria-label` con título del capítulo y tooltip al hover bajo `@media (hover: hover) and (pointer: fine)`).
  2. Fila principal: Logo squircle + `pMusic Recap · <Periodo>` a la izquierda; píldora musical activa centrada (con micro-ecualizador 2D de 3 barras); controles a la derecha: **Pausar/Reanudar progreso**, **Silenciar/Audio** y **Cerrar (`Esc`)** (`>= 44×44px`).
- **Distribución Panorámica por Tipo de Pantalla:**
  - **Paralelo Carátula + Cifra (`first-track`, `top-track`, `top-artist`):** Cols `1–6` dedicadas al visual protagonista (`min(44vh, 420px)`–`500px`); Cols `7–12` alineadas a la izquierda con Eyebrow, titular enorme y métricas.
  - **Tipografía a Sangre (`intro`, `minutes`):** Números y titulares expandidos horizontalmente (`clamp(4.5rem, 11vw, 10.5rem)`) cruzando hasta 10–12 columnas, con datos de apoyo (`activeDays`, `longestStreakDays`) anclados en columna lateral equilibrada.
  - **Columnas y Filas Horizontales (`quiz`, `top-tracks`, `top-artists`, `top-albums`, `genres`, `timeline-habits`, `personality`, `final-card`):**
    - `quiz`: 3 tarjetas en fila de 3 columnas paralelas (`grid-cols-3`).
    - `top-tracks`: Cols `1–5` portada focal gigante + datos del tema seleccionado; Cols `6–12` filas interactivas `#1–#5` anchas y espaciadas.
    - `top-artists`: 5 cromos desplegados lado a lado en fila (`grid-cols-5`, hover sutil `translateY(-4px)` solo en puntero fino).
    - `top-albums`: estantería horizontal escalonada de portadas con foco interactivo al clic/hover.
    - `timeline-habits`: Cols `1–8` gráfica mensual completa; Cols `9–12` tarjeta lateral de hora pico y día favorito.
    - `final-card`: Cols `1–7` previsualización viva del póster (`16:9` o `9:16`); Cols `8–12` selector de formato y CTAs de descarga/compartir/guardar playlist.
- **Transiciones en `16:9`:** Transición **lateral horizontal** (`±56px` en `translate3d` + `opacity`, `280ms` `--ease-recap-out` en entrada, `200ms` en salida).
- **Controles de Teclado y Ratón (`16:9`):**
  - `ArrowRight` / `ArrowDown` / `PageDown`: siguiente capítulo.
  - `ArrowLeft` / `ArrowUp` / `PageUp`: capítulo anterior.
  - `Space`: pausar / reanudar temporizador del capítulo (si el foco está en un botón interactivo, ejecuta la acción del botón de forma nativa).
  - `M`: silenciar / activar audio del Recap.
  - `Escape`: cerrar modal Recap y restaurar reproducción previa.
  - Botones laterales discretos `<` y `>` en los bordes izquierdo/derecho del escenario (`48×48px`) visibles en desktop para navegación directa con ratón o mando/TV.

---

## 6. Sincronización Viva con la Música, Offline y Restauración al Salir

### 6.1. Reglas de Audio Contextual (Sin Spoilers y Sin Contaminación)
1. **Cambio de pista por capítulo:** Cada capítulo llama a `getTrackForRecapSlide(slideId, summary, soundtrack, activeSubItemIndex)` con transición suave al entrar en el capítulo (evitando recargar si el `trackId` asignado coincide con el que ya suena).
   - `intro` y `quiz` **nunca** reproducen la canción `#1` (reservando el impacto sonoro del `#1` para el clímax `top-track`).
   - En `top-tracks` y `top-artists`, cambiar la selección dentro de la misma pantalla cambia la pista activa al tema o artista enfocado.
2. **Aislamiento estadístico (`isRecapPlayback`):**
   - Toda reproducción iniciada dentro del Recap debe marcarse con `isRecapPlayback = true` en el store para que **jamás** registre escuchas en `WrappedListenEvent`, `playHistory` ni `recommendationEngine` (corrigiendo el bug detectado en `#20` donde el propio Recap alteraba los datos reales del usuario).
   - Al llegar al final de un fragmento/canción dentro del Recap, si la historia avanza o está en bucle de capítulo, no dispara `replenishRecommendedQueue` ni modifica la cola personal del usuario.
3. **Control de volumen independiente del mute global o restaurado:**
   - El botón de silencio del Recap silencia limpiamente la salida del Recap (sin corromper de forma permanente el volumen preferido del usuario tras cerrar).
   - **Píldora sonora (`ılı Título · Artista`):** Siempre visible en el header de ambos formatos; incluye un indicador de 3 barras 2D (`pm-eq-bar`, estático en pausa, mute o `reducedMotion`).

### 6.2. Modo Sin Conexión y Resolución de Carátulas
1. **Detección completa:** Comprobar `const offlineNow = !navigator.onLine || store.isOfflineNetwork;`.
2. **Soundtrack offline-safe:** Cuando `offlineNow === true`, filtrar las pistas candidatas exclusivamente a aquellas con `offlineDownloads[t.id] === 'downloaded'` (usando también `offlineTrackMeta` en el pool de catálogo).
   - Si no hay ninguna pista descargada disponible para un capítulo en modo offline, el capítulo **entra en silencio limpio** (prohibido llamar a `playTrack` y disparar el toast *"Sin conexión: esta canción no está descargada"*). La píldora musical muestra discretamente `"Audio en pausa · Sin conexión"`.
3. **Carátulas offline-first:** Tanto en la UI del Recap como en la exportación PNG (`recap-card-export.ts`), resolver siempre en orden:
   1. `getCachedOfflineCoverUrl` / `resolveOfflineCoverUrl` (`offline-covers.ts`).
   2. URL original (o vía `/api/cover-proxy` con `crossOrigin="anonymous"` para Canvas 2D).
   3. Monograma 2D tipográfico de respaldo sobre el acento del capítulo si no hay imagen disponible offline.

### 6.3. Restauración Exacta al Salir (`closeRecapModal`)
Al abrir el Recap se captura un snapshot completo del reproductor:
`{ track, positionSec, queue, unshuffledQueue, queueIndex, userQueueCount, isPlaying, shuffleEnabled, repeatMode, volume }`.
Al cerrar el Recap (`×`, `Escape` o swipe abajo):
1. Restaurar exactamente `queue`, `unshuffledQueue`, `queueIndex`, `userQueueCount`, `shuffleEnabled`, `repeatMode` y `volume`.
2. Si había `snap.track`:
   - Si `!snap.isPlaying`: cargar el track en estado **pausado** en `snap.positionSec` sin iniciar reproducción ni emitir un instante de sonido accidental.
   - Si `snap.isPlaying`: reanudar `snap.track` restaurando explícitamente `snap.positionSec` (incluso cuando `snap.track.id` coincide con el tema que sonaba en el Recap).

---

## 7. Especificación de Tarjetas Compartibles (`1080×1920` y `1920×1080`)

Ambas variantes se generan en Canvas 2D de alta nitidez (`recap-card-export.ts`), esperando `await document.fonts.ready`, **sin controles de interfaz**, **sin datos personales privados**, **sin estadísticas inventadas** y usando únicamente el lenguaje visual 2D de pMusic.

### 7.1. Variante Vertical `1080×1920` (`9:16` — Stories / Móvil)
- **Lienzo:** `1080×1920 px`, fondo `#060608` con dos halos radiales 2D suaves en los tonos acento del artista/tema #1 (`<= 18%` opacidad) y borde interior sutil `1px rgba(255,255,255,0.08)`.
- **Zonas y coordenadas exactas:**
  1. **Cabecera de marca (`y: 88–230`, `x: 84–996`):**
     - Squircle pMusic (`68×68`, `rx=18`) + wordmark globo `pMusic` (`PMUSIC_WORDMARK_PATH`) a la izquierda.
     - Cápsula de periodo a la derecha (`Recap 2026` o mes) + micro-etiqueta `startedFromLabel` si existe.
  2. **Bloque Hero #1 (`y: 270–910`):**
     - Carátula protagonista #1 centrada (`520×520`, esquinas `36px`) sobre un marco geométrico plano en Rosa `#FB7185` / acento.
     - Debajo (`y: 825–900`): Eyebrow `"Tu canción #1"` + título en `Baloo 2` (`48px`, truncado limpio con `fitText`) + artista (`28px`, `Plus Jakarta Sans`).
  3. **Doble Ranking Paralelo (`y: 950–1470`, `x: 84–996`):**
     - Dos columnas de `436px` con separación de `40px`:
       - Columna izquierda: **`Top Canciones`** (`#1` a `#5`, número en `Baloo 2` acento + título/artista).
       - Columna derecha: **`Top Artistas`** (`#1` a `#5`, número en `Baloo 2` acento + nombre artista).
     - Si el usuario tiene menos de 5 ítems reales, se muestran únicamente los existentes sin rellenar huecos ni mostrar filas vacías.
  4. **Cápsulas de Métricas Reales (`y: 1520–1730`, `x: 84–996`):**
     - Rejilla dinámica de hasta 3 cápsulas 2D planas (solo las que tengan dato real):
       - **Tiempo escuchado:** `totalMinutes` min (y `totalHours` con 1 decimal si `>= 1 h`).
       - **Racha / Días activos** o **Género #1** (omitido si no hay género real).
       - **Personalidad:** `personality.title` (omitido si `personality === null`).
  5. **Pie de firma (`y: 1790–1848`):** Línea sutil con isotipo `'p'`-auricular y texto `"Hecho con pMusic"`.

### 7.2. Variante Horizontal Panorámica `1920×1080` (`16:9` — Escritorio / TV / X / Discord)
> Diseñada como **composición editorial panorámica nativa** (no una tarjeta vertical centrada con fondo borroso).

```text
+-----------------------------------------------------------------------------------+
|  [pMusic]  Recap 2026                    ·                    [1.420 min] [23,7 h]|
|                                                                                   |
|  +-----------------------+    +------------------------+  +---------------------+ |
|  |                       |    |  TOP CANCIONES         |  |  TOP ARTISTAS       | |
|  |   CARÁTULA #1         |    |  1. [img] Título       |  |  1. Nombre          | |
|  |   480×480             |    |  2. [img] Título       |  |  2. Nombre          | |
|  |                       |    |  3. [img] Título       |  |  3. Nombre          | |
|  +-----------------------+    |  4. [img] Título       |  |  4. Nombre          | |
|                               |  5. [img] Título       |  |  5. Nombre          | |
|  Tu canción #1                +------------------------+  +---------------------+ |
|  TÍTULO EN BALOO 2                                                                |
|  Artista                      +-------------------------------------------------+ |
|  [Arquetipo / Género #1]      |  Racha: 14 días  ·  84 días activos  ·  Noche   | |
|                               +-------------------------------------------------+ |
+-----------------------------------------------------------------------------------+
```

- **Lienzo:** `1920×1080 px`, fondo `#060608` con dos áreas cromáticas 2D suaves en oposición diagonal (`#FB7185` y `#38BDF8` al `14%` de opacidad).
- **Zonas y coordenadas exactas:**
  1. **Franja superior (`y: 68–164`, `x: 96–1824`):**
     - Izquierda: Squircle pMusic (`64×64`) + wordmark `pMusic` + cápsula `Recap <periodo>` (+ `startedFromLabel` si existe).
     - Derecha: Cifra hero de tiempo total (`totalMinutes` min / `totalHours` h en `Baloo 2` `56px` + `Plus Jakarta Sans` `24px`).
  2. **Columna Protagonista Izquierda (`x: 96–680`, `y: 204–980`):**
     - Carátula #1 de `480×480` (`rx=32`) con doble filete 2D plano en acento.
     - Debajo (`y: 716–960`): Eyebrow `"Tu canción #1"`, título en `Baloo 2` (`44px`), artista (`26px`) y cápsula destacada de `personality.title` (o `topGenres[0]` si `personality === null`).
  3. **Zona Editorial Derecha (`x: 744–1824`, `y: 204–980`):**
     - **Dos columnas paralelas (`y: 204–748`):**
       - **`Top Canciones` (`x: 744–1264`):** #1 a #5 con mini-carátula cuadrada (`52×52`, `rx=12`), título y artista.
       - **`Top Artistas` (`x: 1304–1824`):** #1 a #5 con badge numérico en cápsula de color, nombre y minutos reales.
     - **Barra de hábitos y contexto real (`y: 792–952`):** 3 bloques horizontales limpios con `longestStreakDays`, `activeDays` y `habits.peakSlot` / `topGenres[0]` (mostrando solo los campos disponibles realmente).
  4. **Pie (`y: 988–1028`, `x: 96–1824`):** Firma discreta `"pMusic Recap · Tu año en música"` a la derecha.

---

## 8. Checklist de Verificación para Fase 2 (Implementación)
Antes de dar por cerrado el nuevo Recap en Fase 2, el código deberá cumplir todos estos puntos derivados de esta guía y `#20`:
1. Cero referencias a `RecapSpaceDescentWorld`, `RecapOrganicRibbon`, `RecapMagicCanvas`, `Cover3D` o `text3DStyle`.
2. Tokens en `@theme` con Tailwind CSS v4 en [index.css](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/styles/index.css) y respeto dual a `html.pm-reduced-motion` y `prefers-reduced-motion`.
3. Corrección de bugs de cálculo y audio en `recap-stats.ts`, `wrapped-stats.ts` y `usePMusicStore.ts` según `#20` (1 decimal en horas, `firstTrack` con `>= 1` escucha, `genres` plural + no inflar `'Pop / Urbano'`, `splitArtistCredits` seguro, `timeline` sin omitir meses en 0, `quiz` sin empates ni spoiler de audio, `isRecapPlayback`, modo offline sin toast de error y restauración exacta de `positionSec`/`isPlaying`/`volume`).
4. Layout `9:16` y `16:9` auténticamente independientes, probados con gestos táctiles, teclado (`←`/`→`/`Space`/`M`/`Esc`) y exportación real en `1080×1920` y `1920×1080`.
