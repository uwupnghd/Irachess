# Estado del proyecto

Fecha: 2026-12-15. Rama: `claude/focused-albattani-cmxhkn`.

## v2: la versión de computadora pasa al navegador

La app nativa de Windows se sentía lenta (análisis, tirones, arranque, tablero). La v2 la sustituye por una **web instalable (PWA)** hecha desde cero en `webapp/`, con diseño nuevo, y retira las compilaciones nativas de Windows, macOS, Linux y la web de Flutter. Android sigue en Flutter.

| Fase | Estado | Qué incluye |
|------|--------|-------------|
| W1 · Base | ✅ | Vite + Svelte 5 + TypeScript; 3 temas (Aurora, Brasa, Claro vibrante; por defecto según el sistema); tablero chessground; Stockfish WASM con varios motores en paralelo, multihilo con COOP/COEP, evaluaciones en la nube de Lichess y caché en IndexedDB; análisis completo (clases, explicaciones, flechas, gráfico, «Pruébalo tú», resumen, PGN anotado). |
| W2 · Entrenamiento | ✅ | Problemas (base + 35 paquetes, Glicko-2, pistas, rachas, tus errores), Visión, jugar contra el motor (8 niveles), Progreso con gráficos. |
| W3 · Funciones nuevas | ✅ | Repaso espaciado de tus errores, repertorio (explorador de Lichess + entrenamiento), 12 finales contra Stockfish, informe semanal y 24 logros, importación automática, Ctrl+K y atajos, sonidos propios, soltar/pegar PGN. |
| W4 · Cierre | ✅ | Sincronización con Supabase (código por email, compatible con Android), Ajustes completos, bienvenida en 5 pasos, motor completo descargable (99 MB en partes), accesibilidad, división del código por pantallas, documentación y guía de despliegue. |
| M · Android | ⏳ Pendiente | Llevar los 3 temas, colores y animaciones a la app Flutter. |

## Verificación realizada (web)

- `npm run check` (svelte-check): 0 errores, 0 avisos.
- `npm test` (Vitest): 31 pruebas.
- `npm run e2e` (Chromium + Playwright, build de producción): bienvenida → importar PGN → análisis con Stockfish real (detecta el ?? esperado) → resumen → problema con pista → paquetes → Visión → jugar (el motor responde) → repaso → final → repertorio → progreso. Falla ante cualquier error de consola o texto sin traducir.
- **Accesibilidad**: axe-core en las 15 pantallas con los 3 temas → 0 incumplimientos (contraste AA, encabezados, landmarks, nombres accesibles). Lighthouse: accesibilidad 100.
- **Rendimiento** (Lighthouse, build de producción): escritorio 100 (LCP 0,5 s, TBT 0 ms, CLS 0); móvil con 4G lenta 95. Las animaciones solo usan `transform` y `opacity` y respetan «reducir movimiento».
- **Motor completo**: descarga por partes (comprueba el tamaño y queda en caché del navegador) y análisis multihilo (partida de prueba en 7,6 s).
- **Sincronización**: dos navegadores contra un servidor que imita Supabase (PostgREST + GoTrue): la partida viaja, el borrado se propaga, repetir la sincronización no reenvía nada, un código erróneo muestra el error. La huella de las partidas es idéntica a la de Android (prueba unitaria). **No probada contra un Supabase real** (necesita tu proyecto).
- Las 270 claves de texto nuevas existen en español e inglés y todas compilan como ICU.

## Decisiones (v2)

1. **Web propia en TypeScript** (no Flutter web): Flutter web no compila `dartchess` a JavaScript y la web propia arranca y se mueve mucho más rápido.
2. **Motor ligero por defecto** (7 MB, se descarga con la página) y **completo opcional** (99 MB, se guarda en el navegador). El completo exige aislamiento COOP/COEP (lo da `_headers`).
3. **Cloudflare Workers con recursos estáticos** para publicar (`wrangler.jsonc`) (gratis, sin límite de tráfico estático; ver [DESPLIEGUE.md](DESPLIEGUE.md)).
4. **Supabase por REST sin SDK**, igual que Android, con las mismas tablas. En la web la sesión (token de refresco) se guarda en el navegador para no pedir el código en cada visita.
5. **Qué se sincroniza**: partidas, intentos de problemas y sesiones de Visión (lo que ya sincroniza Android). El repertorio, el repaso, los finales y los ajustes son por dispositivo.
6. **Pantallas cargadas bajo demanda**: la primera carga solo trae Inicio; el resto se precachea para usarse sin conexión.
7. **Colores de estado como texto** derivados con `color-mix` hacia el color de texto de cada tema, para llegar a contraste AA también con la paleta daltónica.
8. **Sin marca ni recursos de Chess.com**: temas, tableros, sonidos (sintetizados) y textos son propios.

## Pendiente / siguientes pasos

- **Tú**: ajustar la compilación en Cloudflare y, si quieres cuentas, Supabase ([DESPLIEGUE.md](DESPLIEGUE.md)); probar la sincronización real entre la web y Android.
- **Fase M**: temas, colores y animaciones nuevas en la app Android (y compilar un APK nuevo).
- La app Flutter no se pudo compilar ni probar en este entorno durante la v2 (no tiene Flutter instalado); solo se quitaron carpetas de plataformas y la configuración de iconos de escritorio, sin tocar código Dart.
- El explorador de aperturas de Lichess no se pudo probar desde aquí (red restringida); si falla, el repertorio usa el libro ECO local.
- Ideas: sincronizar repertorio y repaso (necesita tablas nuevas), mover piezas con teclado/lector de pantalla, rango de fechas al importar.

## Historial v1 (Flutter, noviembre de 2026)

Fases 1–4 completadas: análisis, problemas offline, Visión, progreso, importadores, jugar contra el motor, i18n, bienvenida, cuenta opcional. Publicadas las versiones v1.0.0 y v1.0.1 (APK Android y ZIP de Windows). Detalles de esa etapa en el historial de git y en [PROPUESTA.md](PROPUESTA.md).
