# Análisis de referencia y diagnóstico para el rediseño de pMusic Recap

> **Alcance y principio de honestidad:** Este documento recoge exclusivamente lo observado de forma directa mediante herramientas en los archivos de referencia multimedia adjuntos y en el código fuente actual de pMusic Recap. No se infieren ni inventan audios, pantallas, métricas ni comportamientos no observados. Asimismo, el análisis de los clips de Spotify Wrapped sirve para extraer **ritmo narrativo, jerarquía de información, tiempos de transición e interactividad**; el rediseño de pMusic Recap debe construir una **identidad 2D propia de pMusic** (cero copia de logotipos, tipografías, shaders térmicos o renders 3D de Spotify).

---

## 1. Inventario exacto y metodología de análisis multimedia

### 1.1. Archivos inspeccionados y método empleado

1. **Imagen estática WEBP (`read_file` directo):**
   - `media_1796305481455_bfc37852.webp` (39.260 bytes).
2. **Siete vídeos MP4 de referencia (`ffprobe` + `ffmpeg` + `read_file`):**
   - Todos ubicados en `.user_uploaded/` de la sesión coordinadora.
   - **Inspección técnica (`ffprobe`):** Se consultaron `duration`, `size`, `bit_rate`, `nb_streams`, `codec_type`, `codec_name`, `width`, `height`, `r_frame_rate`, `avg_frame_rate` y `nb_frames`.
   - **Extracción de fotogramas (`ffmpeg`):** Se extrajeron fotogramas a **3 fps** (un frame cada ~`0,333 s`) con marca de tiempo exacta quemada (`%{pts:hms}` sobre caja negra en esquina superior izquierda) en `recap-frames/<id>/frame_XXX.jpg`, junto con hojas de contacto (`<id>-sheet.jpg`) para localizar todos los momentos de cambio y posteriormente inspeccionar a **resolución nativa completa** (`1614×908` / `1612×906`) los fotogramas clave con `read_file`.

### 1.2. Metadatos técnicos reales (`ffprobe`)

| Etiqueta | Archivo | Resolución | FPS (`avg` / `r`) | Frames | Duración | Tamaño | Bitrate | Streams / Audio |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **g-1** | `media_1796305481268_e348ab87.mp4` | `1614×908` | `25 / 25` | 149 | **5,96 s** | 1,52 MB | 2.040 kbps | `1` (`h264`) — **Sin pista de audio** |
| **g-2** | `media_1796305481269_79e4718a.mp4` | `1614×908` | `25 / 25` | 200 | **8,00 s** | 2,83 MB | 2.834 kbps | `1` (`h264`) — **Sin pista de audio** |
| **g-3** | `media_1796305481268_81e93dea.mp4` | `1614×908` | `25 / 25` | 200 | **8,00 s** | 2,42 MB | 2.417 kbps | `1` (`h264`) — **Sin pista de audio** |
| **g-4** | `media_1796305481271_c726f858.mp4` | `1614×908` | `25 / 25` | 199 | **7,96 s** | 2,77 MB | 2.785 kbps | `1` (`h264`) — **Sin pista de audio** |
| **g-6** | `media_1796305481269_77071b0e.mp4` | `1614×908` | `25 / 25` | 103 | **4,12 s** | 1,38 MB | 2.686 kbps | `1` (`h264`) — **Sin pista de audio** |
| **g-8** | `media_1796305481272_9ba07c1a.mp4` | `1612×906` | `21,91` (`17900/817`) / `100` | 179 | **8,17 s** | 1,02 MB | 1.004 kbps | `1` (`h264`) — **Sin pista de audio** |
| **g-9** | `media_1796305481269_c2002de6.mp4` | `1614×908` | `25 / 25` | 151 | **6,04 s** | 1,33 MB | 1.762 kbps | `1` (`h264`) — **Sin pista de audio** |

> **Observación importante sobre audio y formato de los clips:**
> - Ninguno de los 7 archivos MP4 contiene stream de audio (`nb_streams=1`). La relación con la música observada en ellos es estrictamente visual (indicador superior de canción en reproducción + botón mute).
> - Ningún vídeo muestra un Recap completo lineal de principio a fin: cada MP4 es un **escaparate comparativo en 16:9** que alinea entre **3 y 7 pantallas móviles `9:16` simultáneas** para ilustrar micro-capítulos concretos.
> - **Huecos respecto al flujo clásico completo:** En estos 7 clips **no aparecen** pantallas de minutos totales escuchados, desglose de géneros, primera canción cronológica del año, evolución mensual ni el póster resumen final; tampoco existe ningún ejemplo de diseño horizontal `16:9` nativo (solo mockups verticales `9:16` alineados en fila).

---

## 2. Desglose detallado de la imagen y los 7 vídeos

### 2.1. Imagen WEBP (`media_1796305481455_bfc37852.webp`) — Hub de entrada y modo social ("Wrapped Party")
Muestra **4 pantallas móviles** sobre fondo oscuro verdoso granuloso:
1. **Hub Home (`Wrapped` tab activo):** Píldoras superiores de filtro (`All`, `Wrapped`, `Music`, `Podcasts`, `Audiobooks`), rejilla 2×4 de tarjetas compactas de acceso rápido (`Your Wrapped`, `Wrapped Party`, `Your Top Songs 2026`, `Your Artist Messages`, `Your Podcaster Messages`, `Your Author Messages`, `2026 in Music`, `2026 in Podcasts`), una tarjeta destacada con textura iridiscente (`Your 2026 Wrapped` / *"Dive into your year in listening"* / botón blanco pill `Let's go`) y debajo el carrusel `Made for you`.
2. **Splash de apertura:** Pantalla minimalista negra con logotipo circular central iridiscente (turquesa-rosa-naranja) sobre fondo `#121212`. Header minimalista con `×`, icono superior centrado y menú `...`.
3. **Portada de `2026 WRAPPED PARTY`:** Mitad superior con banda iridiscente diagonal y tipografía display inclinada/condensed de alto impacto (`2026 WRAPPED PARTY`); mitad inferior limpia sobre fondo negro con 1 línea de copy (*"Challenge your friends and see how your 2026 listening compares."*) y 2 botones apilados pill: primario con degradado cálido-violáceo (`Host a party`) y secundario outline (`Your parties`).
4. **Lista de salas (`Your parties`):** Fondo iridiscente a sangre detrás de tarjetas oscuras `#121212` con borde luminoso sutil, badge `Host` / `In progress`, avatares solapados de participantes, tiempo restante y botón verde lima `#D2F763` (`Play`). En la parte superior: píldoras de filtro (`Play ×`, `Resume`, `Recap`).

---

### 2.2. Vídeo `g-1` (`5,96 s`) — *Listening Age* (Trivia interactiva + revelación con contador)
- **Disposición:** 4 mockups móviles `9:16` lado a lado (`00:00.000` a `00:05.667`).
- **Secuencia de pantallas:**
  1. **Intro del capítulo:** Pregunta breve centrada (*"New year, new listening age?"* + subtítulo *"Let's find out."*). Botón flotante inferior izquierdo `Next ↓`.
  2. **Pregunta interactiva (apuesta del usuario):** *"Last year you were"* + cifra gigante **`16`** en lavanda (`#A9A4F8` aprox.) + prompt *"This year, your listening age is..."* + **3 botones pill full-width con borde fino** (`Younger`, `The same`, `Older`).
  3. **Pausa dramática / respuesta:** Texto único centrado *"Not quite"* que actúa como golpe de humor/suspense antes del dato final.
  4. **Revelación numérica:** Header muestra píldora musical `ılı After Party · Don Toliver`. Texto *"You haven't aged a day"* + contador animado **`0 → 20`**. Abajo: `Next ↓` a la izquierda y botón blanco pill `Share this story` centrado.
- **Animación y tiempos observados:**
  - `00:00.000` (`0`) → `00:00.333` (`3`) → `00:00.667` (`8`) → `00:01.000` (`15`) → `00:01.333` (`18`) → `00:01.667` (`20`). El contador completa la subida en **~1,67 s** con curva claramente **ease-out** (acelera rápido entre `0,33s` y `1,00s` y frena suavemente en los últimos 2 dígitos `18 → 20`), manteniéndose en reposo el resto del clip (`1,67 s` a `5,96 s`).
  - El fondo muestra ondas concéntricas tipo radar/sonar en degradado verde oliva-lima y azul-lavanda con desenfoque orgánico sobre base `#161618`.

---

### 2.3. Vídeo `g-2` (`8,00 s`) — *Sound Status* (Metáfora visual central + transición de apertura)
- **Disposición:** 3 mockups móviles `9:16` lado a lado.
- **Secuencia de pantallas:**
  1. **Intro del capítulo (estática en izquierda):** Objetos metálicos/cromados iridiscentes flotando en marco superior e inferior dejando un centro oscuro limpio para el texto: *"You and your music had chemistry"* + *"So, what's your sound status?"*.
  2. **Pantalla puente de transición (centro):** Fondo azul-violáceo vertical con grano fino; un estuche en forma de corazón aparece haciendo scale-in rápido (`00:00.000` difuminado → `00:00.333` pequeño en perspectiva → `00:00.667` tamaño completo). Permanece flotando suavemente hasta `00:03.67s`, **se abre la tapa hacia arriba** (`00:04.000` – `00:04.333`) revelando unas cerezas metálicas cromadas dentro, y a los `00:04.667` el estuche desaparece dejando solo las cerezas flotando.
  3. **Tarjeta resultado (derecha):** Eyebrow *"Your sound status"*, titular grande **`Married`** (en lavanda claro sobre negro-azul muy oscuro), ilustración central protagonista, y abajo un único párrafo breve: *"You're happily committed. 30% of your listening days went to the same artist, and you rarely pressed skip before a track played out."* + `Next ↓` y `Share this story`.
- **Tiempos clave:** Entrada del objeto `~0,67 s`; anticipación/espera `~3,0 s`; apertura + transición al resultado `~1,0 s` (`3,67 s → 4,67 s`). Curva elástica controlada sin rebotes bruscos.

---

### 2.4. Vídeo `g-3` (`8,00 s`) — *Top Playlists* (Carrusel táctil de carátulas + exploración por ítem)
- **Disposición:** 3 mockups móviles `9:16` lado a lado.
- **Secuencia de pantallas:**
  1. **Pantalla puente de conteo (izquierda):** Fondo oscuro con bandas onduladas horizontales rosa/cian/verde oliva en desenfoque suave. Copy único centrado: *"Speaking of playlists, you listened to 35 of them"*.
  2. **Vista interactiva *"Your top playlists"* (centro):**
     - Header con píldora musical `ılı Nicole Kidman · ADÉLA` + icono mute.
     - Título *"Your top playlists"* + subtítulo *"Tap to explore"*.
     - `00:00.000 → 00:01.000`: Las 5 carátulas entran desde el centro en abanico/órbita con efecto de profundidad 2.5D y se acomodan en collage escalonado mientras aparece la lista numerada `1 daylist` … `5 Discover Weekly`.
     - `00:03.000 → 00:03.667`: Al seleccionar la #2 (`Dance Party Mix`), **la carátula elegida hace zoom al frente centrado**, las demás retroceden/giran lateralmente, el subtítulo *"Tap to explore"* y la lista desaparecen mediante crossfade rápido (`~0,4 s`), y debajo emerge el detalle individual: **`2 Dance Party Mix`**, `45 total plays.`, *"May was your biggest listening month, totaling 45 plays."*
     - `00:05.333 → 00:06.000`: Transición inversa de regreso al estado collage + lista.
  3. **Vista detalle directa (derecha):** Píldora musical `ılı Ain't in LA · ADÉLA`, carátula #1 (`daylist`) protagonizando un carrusel horizontal con las vecinas asomando en bordes izquierdo y derecho, y abajo botones `Next ↓`, `Share this story` y badge circular `TOP 20`.

---

### 2.5. Vídeo `g-4` (`7,96 s`) — *Listening Place* (Tarjeta invitación + corte por swipe vertical a escena editorial)
- **Disposición:** **7 mockups móviles** alineados en abanico horizontal; los 3 izquierdos y 3 derechos muestran variantes estáticas de distintas escenas (*diner*, metro, fiesta de cumpleaños, biblioteca en Londres, limusina, ático) y el **mockup central** anima la transición.
- **Secuencia animada en el mockup central:**
  1. `00:00.000 → 00:02.667`: Tarjeta tipo "boarding pass / óvalo neón" con anillo iridiscente y copy *"We booked you a one way ticket to your listening place"* + botón `Next ↓`.
  2. `00:03.000 → 00:03.667`: **Swipe vertical ascendente continuo (en ~0,67 s – 1,00 s)**: la tarjeta negra se desliza hacia arriba fuera del viewport mientras entra desde abajo una fotografía editorial a sangre (*"An empty pool in 1990s California"*). Obsérvese que durante el arrastre (`00:03.000`) el título superior cambia con fade a azul petróleo oscuro y el degradado superior funde el cielo de la foto con el header (`<`, logo, sonido).
  3. `00:04.000 → 00:07.667`: La escena se asienta con una animación sutil dentro de la foto (movimiento ambiental), eyebrow *"Your listening place"*, titular en verde lima pastel *"An empty pool in 1990s California"*, micro-copy justificativo abajo (*"Because you listened to gritty riffs and unbridled energy. Sounds legendary."*) y CTA `Share this story`.

---

### 2.6. Vídeo `g-6` (`4,12 s`) — *Top 5 Artists* (Sobre coleccionable + tarjetas individuales con flip/swipe)
- **Disposición:** 5 mockups móviles `9:16` lado a lado.
- **Secuencia narrativa y mecánica:**
  1. **Teaser (pantalla 1):** *"You listened to 642 artists"* / *"Your top 5 are sealed inside."* En el borde inferior asoma el borde superior del sobre holográfico con una flecha `↑` invitando a deslizar hacia arriba.
  2. **Apertura del sobre (pantalla 2):** En `00:00.000 → 00:00.667` el sobre sube y ocupa el centro (`Your Top 5 Artists` / `TRADING CARD PACK` / `#1–5`, sello lateral vertical `2026 WRAPPED`), con texto abajo *"Swipe to open \*crinkle crinkle\*"*. Entre `00:02.667` y `00:03.333`, la franja superior del sobre se **desgarra/desliza hacia arriba** dejando ver un destello horizontal luminoso que anticipa la extracción de las cartas.
  3. **Tarjetas #5 y #2 (pantallas 3 y 4):** Píldora musical propia por artista (`ılı Julieta · LATIN MAFIA`, `ılı MATADORA · KAROL G`). Encima el rango (`#5`, `#2`), en el centro una **tarjeta vertical de proporciones coleccionables** con esquinas muy redondeadas, foto circular del artista sobre fondo negro, nombre en condensed bold blanco (`LATIN MAFIA`, `KAROL G`), dos métricas inferiores (`TOP FAN %` y `GLOBAL FAN #`), y una pestaña lateral vertical de color distinto por rango (lila para #5, dorado-amarillo para #2). Al pie: *"Tap to flip / Swipe right for next"*.
  4. **Tarjeta #1 (pantalla 5):** Píldora musical `ılı Nicole Kidman · ADÉLA`. Header *"Your top artist"* + *"You spent 1,548 minutes with them, which makes you a top 0.001% global fan."* Entre `00:00.000` y `00:02.000` la tarjeta #1 **gira sobre su eje Y (`rotateY` de canto a frontal en ~1,33 s)** desplegando destellos en forma de cruz de 4 puntas alrededor, fondo pastel holográfico y CTA `Share this story` + flecha `↑` (para volver o expandir).

---

### 2.7. Vídeo `g-8` (`8,17 s`) — *Wrapped Party: Age Check* (Juego grupal con votación y ganador)
- **Disposición:** 4 mockups móviles `9:16` lado a lado (con barra de progreso tipo *stories* segmentada bajo el header de la app: `×`, logo, `...`).
- **Secuencia de pantallas:**
  1. **Intro del minijuego:** *"Time for an age check"* / *"This might sting."* sobre fondo verde oscuro con ondas térmicas en bordes superior e inferior. Iconos circulares abajo a la derecha (reacción/chat y emoji).
  2. **Ronda de votación interactiva:** Pregunta *"Who has the oldest listening age?"* + *"Choose one player."* + temporizador circular (`7`) arriba a la derecha. Tres avatares circulares en triángulo (`Gira`, `Eden`, `Jon`). Entre `00:04.667` y `00:06.000`, al elegir jugador, los otros dos avatares se atenúan, cambia el subtexto a *"Waiting for other players..."*, un pulso de luz rodea al elegido (`Jon`) y emerge arriba una píldora oscura con borde luminoso: **`Got it!`**.
  3. **Tarjeta individual destacada:** Avatar superior (`Gira`), título **`Youngest`**, 2 líneas explicativas (*"Since they were into music from the late 2010s. Baby of the group."*) y una pila isométrica de carátulas (*brat* encima).
  4. **Comparativa del grupo:** *"Your Listening Ages"* con ranking vertical en zigzag (`61 Jon`, `41 Tyana`, `22 Eden`, `18 Gira`), cada uno con color de anillo propio.

---

### 2.8. Vídeo `g-9` (`6,04 s`) — *Audio Twin* (Conexión geográfica + artistas puente + canción recomendada)
- **Disposición:** 5 mockups móviles `9:16` lado a lado.
- **Secuencia de pantallas:**
  1. **Teaser:** *"Don't freak out, but you have a twin"* / *"Sonically speaking."* + globo terráqueo con mapa de calor térmico rotando suavemente en el tercio inferior.
  2. **Zoom al globo:** Planeta centrado ocupando el medio de la pantalla, girando lentamente sobre fondo verde-negro con aura suave.
  3. **Ficha de coincidencia:** Insignia superior de dos caritas con auriculares unidas por un aura arcoíris; texto *"You audio twin is close to **Barcelona, Spain**"*; **rejilla limpia 2×2** (`Age: 33`, `Star sign: Virgo`, `Usually listens: Late night`, `Joined Spotify: June 2020`); abajo botón blanco `Add to Liked Songs` (o acciones sociales).
  4. **Cómo conectáis (`How you're connected`):** Píldora musical `ılı Dry Spell · Kacey Musgraves`. Entre `00:00.000` y `00:03.000`, dos halos de color se separan en una **matriz 2×2 de círculos con aura** (artista tuyo → artistas puente → insignia gemela) mientras abajo un párrafo de 3 líneas explica la ruta musical.
  5. **Recomendación directa (`From your twin's library`):** Píldora musical `ılı BbY WOW · KAROL G, Judeline, rusowsky`. Carátula cuadrada grande centrada, título + artistas, 1 línea (*"They've played it 27 times. We think you might like it too."*) y CTA blanco `Add to Liked Songs`.

---

## 3. Síntesis de patrones de diseño y lenguaje visual (extraído de las referencias)

### 3.1. Orden narrativo y ritmo de capítulos
Las referencias confirman la estructura clásica de **píldoras emocionales cortas (3 a 5 pantallas por tema)** siguiendo una regla de **tensión → revelación → evidencia/acción**:
1. **Teaser / Pregunta / Apuesta (`1–2 s` de lectura):** Prepara al usuario con 1 sola frase corta (ej. *"New year, new listening age?"*, *"You listened to 642 artists. Your top 5 are sealed inside."*), o le pide que elija/interactúe antes de ver el dato.
2. **Puente de transición (`0,7–1,3 s`):** Un corte visual claro (swipe vertical, apertura de sobre, zoom de objeto, rotación de carta) que marca el paso a la respuesta.
3. **Revelación protagonista (`1,5–2,0 s` de animación + lectura):** Un único dato o ranking protagonista (`20`, `Married`, `#1 ADÉLA`, `Dance Party Mix`) acompañado por **máximo 2–3 datos secundarios** y 1 línea narrativa humana.
4. **Cierre / Acción inmediata:** Botón pill de alto contraste (`Share this story`, guardar playlist/canción) + avance claro (`Next ↓`).

### 3.2. Jerarquía tipográfica y redacción de datos
- **Regla de 3 niveles estricta (nunca 5 bloques compitiendo):**
  1. **Eyebrow / Contexto** (`11–13 px` aprox. en mockup móvil, peso medio-bold, color acento o blanco al 65–75%): *"Your sound status"*, *"Your listening place"*, *"04 · Tu canción #1"*.
  2. **Protagonista** (titular breve o cifra gigante de impacto, muy comprimida en `line-height` ~`0.92–1.05`): `16`, `20`, `Married`, `LATIN MAFIA`.
  3. **Micro-explicación humana** (1 a 2 líneas de copy conversacional que traduce el número en relato personal, nunca tabla fría de Excel).
- **Redacción orientada a descubrimiento:** Se intercalan **cifras concretas** (*"35 playlists"*, *"45 total plays"*, *"1,548 minutes"*, *"30% of your listening days"*) con **frases breves con personalidad** (*"Not quite"*, *"You haven't aged a day"*).

### 3.3. Paletas, fondos y contraste
- **Base oscura dominante** (`#0E0E11` – `#141418` con textura sutil de grano o degradados radiales profundos), garantizando **contraste AA/AAA** con texto blanco `#FFFFFF` y acentos claros de alta luminosidad (lavanda `#A9A4F8`, lima `#D2F763`, coral/rosa, azul petróleo `#164E63`, crema).
- **Un acento protagonista por capítulo**, evitando mezclar 5 colores neón en la misma tarjeta de texto.
- **CTA universal en blanco puro (`#FFFFFF`) con texto negro (`#09090B`)** en forma pill (`rounded-full`), lo que lo separa visualmente de toda la capa narrativa.

### 3.4. Composición 9:16 y carencia de 16:9 en las referencias
- **Estructura `9:16` observada:**
  - **Barra superior fija y mínima (`~56 px`):** Atrás `<` (o `×`), marca/píldora de canción `ılı Título · Artista` centrada, botón de sonido/silencio a la derecha, y en modos de historia secuencial (`g-8`) barra de progreso segmentada arriba del todo.
  - **Zona central respirada:** Al menos un 35–45% del lienzo queda libre alrededor de la pieza central (número, carta, carrusel o fotografía).
  - **Pie fijo ligero:** Botón circular `Next ↓` discreto a la izquierda y acción primaria pill blanca centrada.
- **Implicación para 16:9 en pMusic:** Como los 7 vídeos solo muestran pantallas `9:16`, **pMusic NO debe estirar una columna vertical centrada sobre un fondo vacío en desktop**, sino diseñar una **arquitectura panorámica dual real** (ej. carátula/visual protagonista a un lado + cifra gigante y micro-narrativa en paralelo al otro, listas o tarjetas desplegadas en horizontal, transiciones laterales coherentes con `16:9`).

### 3.5. Tiempos, curvas y mecánicas de animación observadas
| Mecánica observada | Clip | Duración medida | Curva / Sensación |
| :--- | :--- | :---: | :--- |
| **Count-up numérico (`0 → 20`)** | `g-1` | `~1,67 s` | **Ease-out fuerte** (arranque veloz, desaceleración suave en los últimos dígitos). |
| **Scale-in de elemento central** | `g-2` | `~0,67 s` | Rápido con entrada desde `scale` pequeño y blur ligero hacia nitidez total. |
| **Apertura / transformación hero** | `g-2` | `~1,00 s` (`3,67→4,67s`) | Apertura progresiva (`0,67s`) + disolución limpia del contenedor (`0,33s`). |
| **Reacomodo de collage a ítem focal** | `g-3` | `~1,33 s` | Zoom + desplazamiento orbital 2D/2.5D con crossfade rápido de texto (`~0,4s`). |
| **Swipe vertical entre escenas** | `g-4` | `~0,67 – 1,00 s` | Arrastre acoplado al borde (el módulo entrante empuja al saliente sin vacío negro). |
| **Desgarro de sobre + giro de carta** | `g-6` | `~0,67 s` (desgarro) / `~1,33 s` (giro Y) | Anticipación con destello horizontal + rotación suave continua. |
| **Estado de votación y confirmación** | `g-8` | `~1,33 s` | Atenuación de opciones descartadas + anillo de pulso + entrada de pill `Got it!`. |

### 3.6. Relación con la música e interacciones
- **Audio contextual por capítulo/tarjeta:** En `g-1`, `g-3`, `g-6` y `g-9` la píldora superior `ılı Canción · Artista` cambia según el contenido que estás viendo (ej. cada tarjeta de artista #5, #2, #1 en `g-6` reproduce una canción distinta de ese artista; en `g-9` la ficha de conexión y la de recomendación reproducen sus respectivos temas).
- **Interacciones activas (no solo pasivas):**
  - Avance por tap/click/swipe (`Next ↓`, swipe vertical/horizontal).
  - Predicción / trivia interactiva (`Younger / The same / Older` en `g-1`, elección en `g-8`).
  - Exploración táctil dentro de una pantalla (`Tap to explore` en el carrusel `g-3`, `Swipe to open` y `Tap to flip` en `g-6`).
  - Guardado inmediato en biblioteca (`Add to Liked Songs` en `g-9`) y compartir (`Share this story`).

---

## 4. Diagnóstico del pMusic Recap anterior

Tras revisar [PMusicRecapModal.tsx](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/recap/PMusicRecapModal.tsx), [RecapSpaceDescentWorld.tsx](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/recap/RecapSpaceDescentWorld.tsx), [RecapMagicCanvas.tsx](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/recap/RecapMagicCanvas.tsx), [recap-card-export.ts](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/recap/recap-card-export.ts) y [index.css](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/styles/index.css#L3545-L4046), se identifican los siguientes fallos estructurales que justifican el rediseño desde cero:

### 4.1. Metáfora "Space-to-Earth 3D Parallax" ajena a las historias 2D rítmicas
- [RecapSpaceDescentWorld.tsx](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/recap/RecapSpaceDescentWorld.tsx#L388-L865) dibuja 9 biomas ilustrados fijos (planeta con anillos, meteoritos, cohete, satélite, luna, aurora boreal, nubes, globos aerostáticos, montañas, luciérnagas) superpuestos por [RecapMagicCanvas.tsx](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/recap/RecapMagicCanvas.tsx) y una cinta SVG sinusoidal gigante (`RecapOrganicRibbon`).
- Además, [PMusicRecapModal.tsx](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/recap/PMusicRecapModal.tsx#L63-L167) fuerza estética **pseudo-3D** en tipografía (`text3DStyle` con 6 capas de `textShadow` oscuro) y carátulas (`Cover3D` con `perspective: 1100px` y `rotateX/rotateY` al mover el ratón).
- **Problema:** Todo ese ruido escenográfico compite con los datos, no guarda relación semántica real con los capítulos musicales (ej. *¿por qué un cohete para géneros o globos aerostáticos para Top 5 artistas?*) y choca con la frescura 2D plana, tipográfica y rítmica que funciona en este formato.

### 4.2. Arquitectura rota entre Desktop (scroll largo continuo) y Móvil (TikTok snap sin barra de stories)
- En desktop ([PMusicRecapModal.tsx](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/recap/PMusicRecapModal.tsx#L1137-L1256)) se apilan secciones de altura fija `SECTION_H = 680px` dentro de un único scroll continuo amortiguado (`smoothRatio += (targetRatio - smoothRatio) * 0.14`). Esto provoca que en pantallas altas (>900 px) aparezcan dos capítulos parcialmente visibles a la vez, sin encuadre de "escena única" ni ritmo de historia, y la barra superior es solo una línea continua de scroll, no capítulos discretos con duración/progreso.
- En móvil ([L1595-L1634](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/recap/PMusicRecapModal.tsx#L1595-L1634)) cambia a `snap-y snap-mandatory`, pero reutiliza exactamente el mismo contenido y no tiene interacción táctil de story (tap izquierda/derecha, pausa al mantener pulsado, ni barra segmentada de historias).

### 4.3. Monotonía compositiva y aspecto de dashboard/listado
- De las 9 pantallas actuales (`intro`, `minutes`, `genres`, `top-track`, `top-tracks`, `top-artist`, `top-artists`, `top-albums`, `final-card`), 7 comparten exactamente la misma plantilla (`sideContainerClass` alternando `ml-14` / `mr-14` alrededor de la cinta SVG):
  - `eyebrow` (`0X · Subtítulo`) → `h2` con `text3DStyle` → lista con `divide-y divide-white/10` (`top-tracks`, `top-artists`, `top-albums`) o barras de progreso (`genres`).
- No hay variedad visual real entre capítulos, ni momentos interactivos (como una trivia/adivinanza), ni pantallas de narrativa temporal/personalidad.
- En `final-card` ([L965-L976](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/recap/PMusicRecapModal.tsx#L965-L976)), el título y subtítulo llevan `hidden lg:block`, dejando al usuario móvil solo un póster pequeño sin contexto arriba.

### 4.4. Desconexión total con la música (pista única congelada)
- En [PMusicRecapModal.tsx](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/recap/PMusicRecapModal.tsx#L1163-L1181), un comentario explícito dicta: *"Play ONLY your #1 most listened song continuously for the entire Recap (zero track switching!)"*.
- Al sonar solo la canción #1 desde el segundo cero, se rompe el factor sorpresa antes de llegar al capítulo `top-track`, y los demás capítulos (primera canción del año, artista #1, top álbumes, evolución) quedan desconectados sonoramente de lo que muestran en pantalla.

### 4.5. Ineficiencia de renderizado y animación de entrada única
- `RecapSpaceDescentWorld`, `RecapMagicCanvas` y `RecapOrganicRibbon` mantienen **3 bucles `requestAnimationFrame` continuos independientes** en paralelo incluso cuando el usuario no hace scroll (`RecapOrganicRibbon` además recalcula `getPointAtLength(drawLength)` en cada frame).
- `MilestoneSection` usa `IntersectionObserver` con `obs.disconnect()` tras el primer disparo (`L1053`), por lo que si el usuario sube o salta entre capítulos ya no hay coreografía de entrada/salida, y [index.css](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/styles/index.css#L3988-L4046) depende únicamente de 3 clases CSS (`pm-recap-reveal`, `-left`, `-pop`) con `transitionDelay` lineal fijo, sin físicas de spring reales ni sincronía con los cambios de escena.
- Respecto a `reducedMotion`: aunque el modal consulta `reducedMotionPref` del store, los `@keyframes` de [index.css](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/styles/index.css#L3676-L3688) y [L4035-L4046](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/styles/index.css#L4035-L4046) solo escuchan `@media (prefers-reduced-motion: reduce)` del sistema y no la clase interna `html.pm-reduced-motion` cuando el usuario activa la preferencia solo dentro de la app.

### 4.6. Exportación limitada a formato vertical único
- [recap-card-export.ts](file:///C:/Users/pable/.gemini/antigravity/scratch/pMusic/apps/web/src/components/recap/recap-card-export.ts#L11-L12) solo genera tarjetas `1080×1920` (`9:16`). Falta soporte para tarjeta panorámica `1920×1080` (`16:9`) acorde con la experiencia de escritorio.

---

## 5. Conclusiones accionables para Fase 1 (Dirección de Arte y Datos)

1. **Sustituir el scroll espacial 3D por capítulos discretos 2D con ritmo de historia:** Cada pantalla debe ocupar el 100% del encuadre (`9:16` vertical en móvil / `16:9` panorámico real en desktop), con barra superior de capítulos segmentada, avance/retroceso ágil (tap/teclado/swipe/botones) y micro-pausas dramáticas (teaser → revelación).
2. **Una idea visual única por pantalla (cero plantillas repetidas):** Alternar tipografía a sangre con contador ease-out, interacción de trivia/adivinanza, tarjetas coleccionables o carrusel táctil, gráfica de evolución temporal, y póster resumen exportable en `1080×1920` y `1920×1080`.
3. **Banda sonora contextual:** Cambiar de tema con crossfade suave según el capítulo (ej. primera canción del año en el capítulo de inicio/origen, tema #1 en el clímax de canción #1, tema principal del artista #1 en su capítulo), con indicador visible `ılı Título · Artista` y control de mute/pausa accesible.
4. **Identidad 100% pMusic 2D:** Eliminar `Cover3D`, `text3DStyle`, `RecapSpaceDescentWorld`, `RecapOrganicRibbon` y `RecapMagicCanvas` espacial; apoyarse en el isotipo `p`-auricular, letras tipo globo (`Baloo 2` / `Fredoka`) + sans editorial (`Plus Jakarta Sans` / `Bricolage Grotesque`), formas geométricas 2D puras, alto contraste y físicas limpias con Motion (+ GSAP puntual donde aporte sin colisión de propiedades).
