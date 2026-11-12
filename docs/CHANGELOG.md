# Changelog técnico — ECO

Registro de cambios recientes del monorepo ECO (y del backend compartido en el
repo `exxasoft` que el portal web consume). Pensado para que cualquiera que
retome el proyecto entienda qué cambió, dónde y por qué, sin tener que releer
todo el historial de git.

## Estructura del monorepo (referencia rápida)

```
eco/
├── apps/
│   ├── web/          # @eco/web — React + Vite + TypeScript, portal web/escritorio
│   │   └── src/
│   │       ├── auth/            # AuthScreen.tsx: login, registro, reset de clave
│   │       ├── features/        # negocios, usuarios (admin), productos
│   │       ├── features/shell/  # AppShell: navegación por estado (sin router)
│   │       ├── lib/supabase.ts  # cliente Supabase (schema 'eco')
│   │       └── ui/              # componentes compartidos (Button, Field, Alert...)
│   └── mobile/        # @eco/mobile — React Native + Expo + TypeScript
│       └── src/
│           ├── screens/         # FirstAccessScreen, SecondAccessScreen, HomeScreen...
│           ├── db/               # SQLite: migrations, ingreso, busquedas, calificaciones
│           ├── services/         # sync.ts, syncLogic.ts (pure), accountAuth.ts
│           └── components/       # Button, TextField, Chip, Card, Banner
├── packages/shared/    # @eco/shared — tipos de dominio y límites compartidos
├── supabase/migrations/  # SQL versionado, todo vive en schema `ECO` (no `public`)
└── odd/tasks/           # documentos de feature (Organic Driven Development)
```

Backend externo reusado por `apps/web` para el reseteo de contraseña:
`C:\data\data\exxasoft\server` (Node.js, desplegado en DigitalOcean App
Platform como el servicio `exxasoft-server` dentro de la app `exxasoft-web`,
dominio `www.exxasoft.com` / `exxasoft.com`).

## 2026-11-12 — Reseteo de contraseña con código (apps/web) + fix de ruteo del backend

**Problema:** `apps/web` usaba `supabase.auth.resetPasswordForEmail()`, el
flujo nativo de Supabase (correo con enlace mágico, remitente
`noreply@mail.app.supabase.io`). El requerimiento era igualar el
comportamiento ya construido en `exxasoft.com`: correo con un **código de 8
caracteres**, remitente `administracion@exxasoft.com` (vía Zoho Mail), que el
usuario ingresa junto con la nueva contraseña en una sola pantalla.

**Cambios:**
- `apps/web/src/auth/AuthScreen.tsx`: nueva vista `reset` (código + nueva
  contraseña + confirmación). `handleForgot` ahora llama a
  `POST {RESET_API_BASE}/solicitar`; nuevo `handleResetConfirm` llama a
  `POST {RESET_API_BASE}/confirmar`. `RESET_API_BASE` configurable por
  `VITE_RESET_API_BASE`, default `https://exxasoft.com/api/reset`. No se creó
  backend propio en Eco — se reusa el ya desplegado en `exxasoft/server`.
- `supabase/migrations/0013_password_resets.sql`: tabla `ECO.password_resets`
  (código hasheado, expiración de 15 min, `used_at`). RLS activo sin
  políticas: solo `service_role` (desde `exxasoft/server`) puede leer/escribir.
- `exxasoft/server/.env` (no versionado): se agregó `https://eco.exxasoft.com`
  y `http://localhost:5173` a `ALLOWED_ORIGINS` para que el portal pueda
  llamar al backend por CORS.
- Doc de feature: `odd/tasks/web-password-reset.md`.

**Bug de infraestructura encontrado y corregido en paralelo (bloqueaba la
verificación de lo anterior):** DigitalOcean App Platform, en el servicio
`exxasoft-server`, recorta el prefijo `/api/` (incluida la barra) del path
entrante y vuelve a anteponer `/api` sin restaurarla — p. ej.
`/api/contacto` le llegaba al proceso Node como `/apicontacto`, por lo que
**ninguna ruta `/api/*` matcheaba nunca** en producción (404 constante).
Diagnosticado agregando un endpoint temporal `__debug` que devolvía el path
crudo visto por el servidor; confirmado el patrón y corregido reinsertando la
barra faltante en `exxasoft/server/index.js`. Commits en `exxasoft`:
`d102cfa`, `7dd02e1` (debug, ya removido), `409e182` (fix final). 34/34 tests
del servidor en verde.

**Commits (`eco`):** `3cb3aba` (migración), `5fcf96b` (AuthScreen).
**Verificado en producción:** request real con navegador (ego-browser) contra
`eco.exxasoft.com` → llamó a `exxasoft.com/api/reset/solicitar` → correo con
código recibido y confirmado por el usuario.

## 2026-11-09 — Estandarización UI + mensajes de error en español

- `61f3b90`: componentes/estilos unificados entre mobile y web; errores de
  Postgres/Supabase mapeados a mensajes en español en vez del texto crudo del
  motor.
- `43e8300` (mobile): detalle/edición de negocio unificado en una sola
  pantalla con pestañas; "Menú" renombrado a "Producto" en toda la UI.

## 2026-11-01 a 2026-11-03 — Rol de administrador y tabla de negocios (web + mobile)

- `6aa9777` (web): reorganización de la edición de negocio/producto, límites
  de medios (imágenes/video) más estrictos.
- `b8b7c3c` (mobile): botón "Agregar" en el listado de Negocios.
- `8e48046` (web): columnas de acciones primero, botones de ícono,
  encabezados ordenables en las tablas.
- `efa1946` (web) — bugfix: el perfil se recargaba (y remontaba formularios
  abiertos, perdiendo texto escrito) en cada refresh de token de Supabase Auth.
- `b2652fa` (web) — bugfix real encontrado durante el diagnóstico del
  anterior: la Edge Function `eco-admin-create-user` SÍ creaba el usuario
  correctamente, pero un `finally { client.close() }` en `_shared/email.ts`
  lanzaba su propia excepción cuando el envío de invitación fallaba,
  enmascarando el 500 real como "sesión inválida" (401) en el cliente.
- `a7df5cc`, `3d1f1e0` (mobile): administradores pueden ver/editar cualquier
  negocio y registrar negocios adicionales directamente desde la app (antes
  redirigía al portal web).
- `1649592`, `66fa64d` (mobile) — bugfixes: no asumir éxito de registro antes
  de que la sincronización lo confirme; extracción correcta del mensaje de
  error de Supabase.
- `0df366b`, `d513af0` (mobile): registro prellena el correo desde la cuenta
  de Google del dispositivo (Android, nativo); campo "Género" obligatorio
  (Supabase `ECO.users.gender` + SQLite `ingreso.gender`, migración v8).
- `2738790` (mobile) — bugfix de build: `metro.config.js` fijaba
  `unstable_serverRoot` para evitar que la detección automática de monorepo
  de Expo rompiera la resolución del entry file al generar el APK release.

## 2026-10-23 a 2026-10-24 — Cuentas de usuario móvil y roles

- `747f82b` (mobile): cuentas con correo+contraseña para verificación de rol
  (dueño/admin) vía Edge Function `eco-mobile-verify-account` (intenta Auth
  primero, cae a `ECO.users.type=2` con password hash para cuentas anónimas
  de dueño). Sin sesión persistente de Supabase Auth en el dispositivo; SQLite
  cachea email/password/rol y re-verifica en silencio.
- `f28e3d3` (mobile): listado de negocios filtrado por rol, email de
  activación de suscripción, menú "Salir" con 3 opciones.
- `c5f5ffa` (mobile): se eliminó el concepto de contraseña por negocio
  (obsoleto tras el nuevo sistema de cuentas).
- `b72fab2` (mobile): búsqueda de ubicación alternativa exige sugerencias
  reales de ciudad/calle (ya no texto libre).
- `0311ee3` (mobile): botón "Buscar" deshabilitado hasta completar los campos
  requeridos.

## Convenciones a tener en cuenta

- Todo el esquema de base de datos vive en `ECO` (Postgres), nunca en
  `public` — `public` pertenece a otro proyecto que comparte el mismo
  Supabase.
- Las migraciones nuevas van en `supabase/migrations/NNNN_descripcion.sql`,
  numeración secuencial, y deben aplicarse con `supabase db push --remote`
  contra el proyecto `jtrrqbnxhxxqjcpizjuy` (el comando sin `--remote` apunta
  al stack Docker local).
- El reseteo de contraseña de `apps/web` depende de un servicio externo
  (`exxasoft/server`, repo distinto) — cualquier cambio en sus rutas `/api/*`
  o en `ALLOWED_ORIGINS` afecta directamente a `apps/web`.
- Builds de APK móvil: `gradlew assembleRelease` (no `assembleDebug`), salida
  final en `C:\data\data\apk\application-eco.apk`.
