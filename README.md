# IraChess

**Aprende de tus propias partidas de ajedrez**: analiza cada jugada con Stockfish, entiende en lenguaje sencillo qué era mejor y por qué, y convierte tus errores en entrenamiento.

Dos clientes, mismos datos:

| Cliente | Para qué | Carpeta |
|---------|----------|---------|
| **Web (PWA)** | Computadoras (Windows, macOS, Linux) desde el navegador. Se puede instalar como app y funciona sin conexión. | [`webapp/`](webapp) |
| **Android** (Flutter) | Móvil. | raíz del repositorio (`lib/`, `android/`) |

Las versiones nativas de Windows, macOS, Linux y la web de Flutter se retiraron en la v2: la web las sustituye.

Software libre bajo **GPL-3.0** ([LICENSE](LICENSE), [docs/LICENCIAS.md](docs/LICENCIAS.md)).

## Funciones (web)

| Área | Qué hace |
|------|----------|
| Partidas | Pegar o abrir PGN, **soltar un .pgn en cualquier parte** o pegarlo con Ctrl+V, importar de **Lichess** y **Chess.com** con tu usuario público (nunca contraseñas) e **importación automática** al abrir. |
| Análisis | Stockfish 19 en WebAssembly: varios motores en paralelo, multihilo cuando el navegador lo permite, evaluaciones en la nube de Lichess para aperturas y caché local. Clasificación (Brillante … Error grave), explicaciones con motivos tácticos, flechas, barra y gráfico de evaluación, «Pruébalo tú», resumen por fases, momentos críticos y PGN anotado. Motor ligero (7 MB) o completo (99 MB, descarga opcional). |
| Problemas | 1.425 problemas de Lichess (CC0) incluidos + 35 paquetes por tema; rating Glicko-2, pistas, rachas, **tus propios errores**. |
| Repaso | Repetición espaciada de tus errores (vuelven justo antes de olvidarlos). |
| Repertorio | Árbol de aperturas creado con tus partidas o el explorador de Lichess, y modo entrenamiento. |
| Finales | 12 finales teóricos contra Stockfish a máxima fuerza (mates básicos, peones, torres, defensa). |
| Visión | Coordenadas: 30 s, 60 s o 20 aciertos. |
| Jugar | Contra Stockfish en 8 niveles y análisis al terminar. |
| Progreso | Informe semanal, gráficos de precisión y rating, tipos de error, aperturas y 24 logros. |
| Experiencia | 3 temas (Aurora, Brasa, Claro vibrante) que siguen al sistema, 8 tableros, 8 juegos de piezas libres, sonidos propios, modo daltónico, animaciones que respetan «reducir movimiento», **Ctrl+K** y atajos (pulsa `?`), español e inglés. |
| Cuenta | Opcional: código por email (sin contraseña) y sincronización con la app Android vía Supabase. |

## Web: ejecutar en tu equipo

Requisitos: Node.js 22 o superior.

```bash
cd webapp
```

```bash
npm ci
```

```bash
npm run dev
```

Abre http://localhost:5173. Para la versión optimizada:

```bash
npm run build
```

```bash
npm run preview
```

### Publicarla gratis

Guía paso a paso con Cloudflare (Workers, recursos estáticos) y (opcional) Supabase: [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

### Pruebas (web)

```bash
npm run check
```

```bash
npm test
```

```bash
npm run build && npm run e2e
```

`check` es el análisis de tipos (svelte-check); `test`, las pruebas unitarias (Vitest: PGN, clasificación, precisión, tácticas, Glicko-2, Visión, finales, huella de partidas); `e2e`, una prueba de humo en Chromium con Playwright que recorre bienvenida → importar → análisis real con Stockfish → problemas → Visión → jugar → repaso → finales → repertorio → progreso y falla si aparece un error o un texto sin traducir.

## Android (Flutter)

Requisitos: Flutter **3.50** o superior (Dart 3.14) y el SDK de Android (la compilación descarga el NDK y la red NNUE de Stockfish).

```bash
flutter pub get
```

```bash
flutter run -d android
```

```bash
flutter build apk --release --split-per-abi
```

El APK se firma con la clave de depuración mientras no configures la tuya (`android/app/build.gradle.kts`).

Pruebas:

```bash
flutter analyze
```

```bash
flutter test
```

### Sincronización en Android

Usa el mismo proyecto de Supabase que la web ([docs/DESPLIEGUE.md](docs/DESPLIEGUE.md), paso 2) y compila con tus claves públicas:

```bash
flutter build apk --release --split-per-abi --dart-define=SUPABASE_URL=https://TU-PROYECTO.supabase.co --dart-define=SUPABASE_ANON_KEY=TU_CLAVE_ANON
```

## Paquetes de problemas y aperturas

La app Android descarga los paquetes de `puzzle_packs/` desde `https://raw.githubusercontent.com/uwupnghd/irachess/main/puzzle_packs/` (otra URL: `--dart-define=PUZZLE_PACKS_URL=…`); la web los sirve junto a la página. Para regenerarlos:

```bash
curl -O https://database.lichess.org/lichess_db_puzzle.csv.zst
```

```bash
zstd -dc lichess_db_puzzle.csv.zst | dart run tool/build_puzzles.dart
```

El libro de aperturas se regenera con `dart run tool/build_openings.dart`.

## Estructura

```
webapp/       app web (Vite + Svelte 5 + TypeScript, chessground, chessops, Stockfish WASM)
  src/lib/    dominio (PGN, informe, tácticas, finales…), motor, base de datos (IndexedDB), servicios, UI
  src/routes/ pantallas
lib/          app Android (Flutter): app, core, features
assets/       libro ECO, problemas base, logotipo (compartidos por ambas apps)
puzzle_packs/ paquetes de problemas por tema
tool/         generadores de aperturas y problemas
supabase/     esquema SQL de la sincronización
docs/         despliegue, estado, licencias, propuesta original
```

Estado, decisiones y pendientes: [docs/ESTADO.md](docs/ESTADO.md).
