# Licencias y cumplimiento de la GPL

## Por qué IraChess es GPL-3.0

Stockfish, `multistockfish`, `dartchess`, `chessground` y `chessops` son GPL-3.0 y forman parte de la app Android y de la web. Por tanto **todo IraChess se distribuye bajo GPL-3.0** ([LICENSE](../LICENSE)); la web lo declara en `webapp/package.json` (`GPL-3.0-or-later`).

## Cómo se cumple

| Obligación | Cómo |
|------------|------|
| Texto de la licencia | `LICENSE` en la raíz del repositorio. |
| Avisos dentro de la app | Android: Ajustes → Acerca de IraChess → Licencias de terceros (`lib/app/licenses.dart`) más las licencias de todos los paquetes Dart, con el aviso de «sin garantía». Web: Ajustes → Acerca de enlaza al código y a este documento; la licencia de Stockfish se sirve junto al motor (`/engine/COPYING.txt`). |
| Código fuente correspondiente | Repositorio público + **una etiqueta git por versión publicada** (p. ej. `v2.0.0` = exactamente lo compilado o desplegado). La web es código fuente servido tal cual compilado desde este repositorio. |
| Sin restricciones añadidas | Sin DRM ni SDKs propietarios enlazados (la sincronización usa Supabase por REST, sin SDK). |

Antes de publicar una versión: `git tag v1.x.y && git push --tags`, y confirmar que el repositorio es público.

## Recursos de terceros

| Recurso | Origen | Licencia |
|---------|--------|----------|
| Stockfish 19 (Android, red *light* de ~1 MB) | `multistockfish` (Lichess) | GPL-3.0 |
| Stockfish 19 WebAssembly, ligero y completo (web) | npm `stockfish` (Nathan Rugg: Stockfish compilado a WebAssembly) | GPL-3.0 (`/engine/COPYING.txt`) |
| `chessground`, `chessops` (web) | Lichess | GPL-3.0-or-later |
| Svelte, vite-plugin-pwa / Workbox (web) | npm | MIT |
| `idb`, iconos Lucide (web) | npm | ISC |
| `intl-messageformat` (web) | npm (FormatJS) | BSD-3-Clause |
| Fuentes Inter y Sora (web) | npm `@fontsource-variable` | SIL OFL-1.1 |
| Sonidos (web) | Sintetizados en el navegador con WebAudio (`webapp/src/lib/sound.ts`); no hay archivos de audio de terceros | GPL-3.0 (propios) |
| Libro de aperturas ECO | `lichess-org/chess-openings` → `assets/openings.tsv` | CC0 |
| Problemas | Base de puzzles de Lichess → `assets/puzzles/base.csv`, `puzzle_packs/` | CC0 |
| Piezas | Solo cburnett y merida (GPLv2+), chessnut (Apache-2.0), fantasy/spatial/celtic (MIT), rhosgfx (CC0) y, en la web, mpchess (GPL-3.0) | Compatibles con GPL-3.0 |
| Logotipo, colores de tablero y clasificaciones | Propios de IraChess | GPL-3.0 |

Los conjuntos de piezas CC BY-NC-SA que incluye `chessground` (staunty, california, maestro, etc.) **no se ofrecen** en la app (`allowedPieceSets` en `lib/core/settings/settings.dart`).

No se usa ninguna marca, texto, icono, sonido ni color de Chess.com: la paleta de clasificaciones, los temas (Aurora, Brasa, Claro vibrante) y los tableros son originales. Chess.com y Lichess solo aparecen como nombres de los servicios desde los que importas tus partidas públicas.

## Servicios externos (web)

La web consulta, solo con tu acción o ajuste: la API pública de Lichess (importar, evaluaciones en la nube con solo el FEN, explorador de aperturas) y la API pública de Chess.com (importar). Se usan sus datos de juego, no su marca ni su contenido. Las evaluaciones en la nube se pueden desactivar en Ajustes.

## Tiendas

- **Google Play y F-Droid**: compatibles si se cumple lo anterior. F-Droid exige compilar desde el código fuente; la descarga de la red NNUE durante la compilación de `multistockfish` puede requerir una receta específica.
- **App Store**: la FSF considera los términos de Apple incompatibles con la GPL (caso VLC, 2011). En la práctica hay apps GPL con Stockfish publicadas (como la app de Lichess), y solo los titulares del copyright podrían reclamar. **Consulta con un abogado antes de publicar en iOS.** Esto no es asesoramiento legal.
- Vender la app está permitido por la GPL, pero hay que seguir ofreciendo el código fuente.
