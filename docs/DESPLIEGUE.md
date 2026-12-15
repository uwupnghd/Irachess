# Publicar IraChess web gratis

Dos servicios con plan gratuito, sin tarjeta para lo que usa IraChess:

- **Cloudflare Workers** (recursos estáticos) sirve la web (obligatorio para tenerla en internet).
- **Supabase** guarda las cuentas y la sincronización (opcional: sin él todo funciona y los datos se quedan en cada navegador).

Los nombres de los menús pueden variar un poco; si algo no coincide, busca la opción con el mismo nombre.

## 1. Cloudflare Workers

El repositorio ya trae `wrangler.jsonc`: compila la web (`webapp/`), publica `webapp/dist` y deja que la app resuelva rutas como `/analysis/123`. Por eso en Cloudflare no hace falta comando de compilación.

1. Crea una cuenta en https://dash.cloudflare.com/sign-up (plan Free).
2. En el panel: **Workers y Pages** → **Crear** → **Importar un repositorio** (Git) → autoriza GitHub y elige `irachess`.
3. Configuración de compilación (en un proyecto ya creado: **Configuración → Compilación**):

   | Campo | Valor |
   |-------|-------|
   | Rama de producción | `main` |
   | Comando de compilación | vacío (*None*) |
   | Comando de despliegue | `npx wrangler deploy` |
   | Directorio raíz | `/` |

4. **Variables de compilación**: `NODE_VERSION` = `22`. Si ya tienes Supabase (paso 2), también `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. Se leen al compilar: si las cambias, vuelve a compilar (**Reintentar compilación**).
5. Guarda y despliega. La primera compilación tarda unos minutos. La dirección será como `https://irachess.TU-CUENTA.workers.dev`.

Cada vez que algo llegue a `main` se publica solo.

**Comprobar en el registro**: debe aparecer `[custom build] ✓ built in …` y «Read 2xx files from the assets directory …/webapp/dist». Si dice «Output Directory: web» o «Read 12 files», la rama compilada no tiene `wrangler.jsonc` ni `webapp/`.

### Comprobar que todo va bien

- Abre la web → **Ajustes → Motor**: debe decir «Multihilo activo · N núcleos». Eso confirma que el archivo `webapp/public/_headers` (aislamiento COOP/COEP) se está aplicando; sin él el motor funciona igual, pero con un solo hilo y sin el motor completo.
- En Chrome o Edge aparece un icono de **Instalar** en la barra de direcciones: instala IraChess como app de escritorio. Funciona sin conexión.

### Límites del plan gratuito que importan

- 25 MiB por archivo: el motor completo (99 MB) ya se trocea en partes de 20 MB al compilar.
- 20.000 archivos por sitio (IraChess usa unos 230) y un número limitado de minutos de compilación al mes, de sobra para este uso.
- El tráfico de archivos estáticos no tiene límite.

## 2. Supabase (opcional: cuentas y sincronización)

1. Crea una cuenta en https://supabase.com y un proyecto nuevo con el plan **Free**. La contraseña de la base de datos no la usa la app; guárdala igualmente.
2. **SQL Editor** → pega el contenido de [`supabase/schema.sql`](../supabase/schema.sql) → **Run**. Crea las tablas y las reglas para que cada persona vea solo sus datos.
3. **Authentication → Sign In / Providers → Email**: debe estar activado.
4. **Authentication → Email Templates**: en las plantillas **Confirm signup** y **Magic Link** añade el código, por ejemplo:

   ```
   Tu código de IraChess es: {{ .Token }}
   ```

   IraChess entra con ese código de 6 cifras; no hay contraseñas.
5. **Authentication → URL Configuration → Site URL**: la dirección de tu web en Cloudflare (`https://irachess.TU-CUENTA.workers.dev`).
6. **Project Settings → API Keys**: copia la **URL del proyecto** (`https://xxxx.supabase.co`) y la clave pública: la **publishable** (`sb_publishable_…`) o, en «Legacy API keys», la **anon**. **Nunca** uses la clave `service_role` / secret.
7. En Cloudflare → tu proyecto → **Configuración → Variables de compilación**: `VITE_SUPABASE_URL` = la URL y `VITE_SUPABASE_ANON_KEY` = la clave pública. Después, **Reintentar compilación** para compilar con ellas.

La URL y la clave pública van dentro de la web y cualquiera puede verlas: es lo previsto. La protección la dan las reglas de acceso del paso 2.

Para la app Android con el mismo proyecto, ver el README («Sincronización en Android»).

### Qué se sincroniza

Partidas (sin duplicados, gana el último cambio, los borrados se propagan), intentos de problemas (el rating se recalcula con todo el historial) y sesiones de Visión. Los análisis no viajan: cada dispositivo los recalcula. El repertorio, las tarjetas de repaso, los finales y los ajustes se quedan en cada dispositivo.

### Límites del plan gratuito que importan

- El proyecto **se pausa tras 7 días sin uso**; se reactiva desde el panel de Supabase con un clic.
- El servidor de correo incluido envía pocos emails por hora; basta para uso personal.
