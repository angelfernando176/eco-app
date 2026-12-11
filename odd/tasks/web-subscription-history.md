# ECO — Web: desactivar suscripción + historial con justificación y adjunto

Continuación de web-users.md.

## Specs
- S1. En Edición de usuarios, si la suscripción está activa, el botón "Activar suscripción" debe
  mostrarse como "Desactivar suscripción" y al presionarlo debe desactivar la suscripción
  (status='inactive'). Solo habilitado para administrador (ya lo es: toda la pantalla es admin-only).
- S2. Flujo de un solo paso: junto al botón Activar/Desactivar debe haber, en una misma fila:
  (a) un área de texto obligatoria para la justificación de la activación/desactivación;
  (b) una carga de archivo (imagen o PDF), obligatoria SOLO al activar, opcional al desactivar.
  Al presionar el botón se envían justificación + archivo + cambio de estado en una sola operación.
- S3. Debe existir un botón "Ver historial de suscripción" que abre un popup con el listado de
  activaciones/desactivaciones: columnas Acción, Desde, Hasta, Justificación, Ver archivo (ícono
  que abre el archivo adjunto). "Desde" = fecha/hora de esa acción; "Hasta" = fecha/hora de la
  acción siguiente del mismo usuario, o vacío si es la más reciente (período derivado).
- S4. Los archivos se guardan en un bucket privado de Supabase Storage (no el bucket público
  eco-media), organizado en carpetas por usuario. Solo administradores pueden subir/leer (URL
  firmada temporal para "ver archivo").
- S5. "Ver historial de suscripción" solo visible/habilitado para administrador (toda la pantalla
  de edición de usuarios ya es admin-only, así que esto ya se cumple estructuralmente).

## Decisiones
- Nueva tabla `ECO.subscription_history` (id, user_id, action 'activation'|'deactivation',
  justification text not null, file_path text nullable, created_at). No hay UPDATE/DELETE desde
  cliente: solo INSERT vía función que también actualiza `subscriptions`.
- Nuevo bucket privado `eco-subscription-evidence`, ruta `<user_id>/<history_id>.<ext>`.
- La acción de activar/desactivar + insertar historial + (si aplica) subir archivo se hace vía
  una RPC o Edge Function nueva que valida admin, ya que requiere tocar `subscriptions` +
  `subscription_history` de forma atómica y el archivo debe subirse con permisos elevados.
- Reutiliza el patrón de Edge Function admin existente (`eco-admin-create-user`) para validar JWT+claim admin.

## Tareas
- [x] T1: Migración `0015_subscription_history.sql` — tabla `subscription_history`, bucket privado
  `eco-subscription-evidence` + políticas RLS de Storage (solo admin sube/lee), RPC
  `ECO.set_subscription_status(user_id, action, justification, file_path)` (security definer,
  valida admin + reglas de transición, inserta historial y actualiza `subscriptions` atómicamente).
  Sin Edge Function nueva.
- [x] T2: Web — API client (`features/users/api.ts`): `uploadSubscriptionEvidence`,
  `setSubscriptionStatus`, `listSubscriptionHistory`, `getSubscriptionEvidenceUrl`.
- [x] T3: Web — `UserForm.tsx`: botón Activar/Desactivar dinámico + fila de justificación/archivo
  (`rules.ts` valida: justificación siempre obligatoria, archivo obligatorio solo al activar).
- [x] T4: Web — `SubscriptionHistoryModal.tsx` (tabla Acción/Desde/Hasta/Justificación/Ver archivo,
  orden cronológico ascendente; "Hasta" = fecha del siguiente movimiento, vacío si es el más reciente).
- [x] T5: Verificación — typecheck + build OK. Docker Desktop se levantó, se aplicó la migración
  0015 al stack local (`supabase db push`) y se corrió `supabase test db`: las 16 aserciones de
  `0015_subscription_history_test.sql` pasan (RPC + RLS de tabla y Storage, incluyendo el caso
  positivo de admin subiendo/leyendo en el bucket). Fallas preexistentes y no relacionadas
  observadas en 0006/0007 (fixtures desactualizados contra migraciones 0009/0011/0012) y en
  `tests/harness/stubs.sql` (el runner de `supabase test db` lo toma como archivo de test por
  error) — fuera de alcance de este cambio. No se hizo click-through interactivo en navegador real
  (sin herramienta de automatización de navegador disponible en este entorno).
- [x] T6 (ajuste pedido): tamaño máximo de archivo bajado de 10 MB a 150 KB (bucket Storage +
  validación cliente), con un ícono de información (`InfoTooltip`) junto al label del archivo que
  muestra el límite y los tipos aceptados (JPEG, PNG, WEBP, PDF).
- Desplegado: commit `4c26d6c` mergeado a `main` y pusheado a `origin/main`. Migración 0015
  aplicada también al proyecto Supabase de producción (`jtrrqbnxhxxqjcpizjuy`) vía
  `supabase db push --remote --yes`, con autorización explícita del usuario.

## Notas de seguridad (revisión manual, item de riesgo: seguridad)
- `subscription_history`: solo política SELECT (`ECO.is_admin()`); sin INSERT/UPDATE/DELETE de
  cliente — solo la RPC (security definer) escribe.
- Bucket `eco-subscription-evidence`: `public=false`; políticas SELECT/INSERT en `storage.objects`
  exigen `ECO.is_admin()`. A diferencia del bucket `eco-media`, no valida la estructura de la ruta
  (ningún equivalente a `can_write_media`): un admin podría subir un objeto fuera de la carpeta
  `<user_id>/`. Se acepta como consistente con el modelo de confianza ya existente (el admin ya
  tiene bypass total en negocios/productos/etc.); si se quiere paridad estricta con `eco-media`,
  es un cambio aparte a pedir explícitamente.
- RPC `set_subscription_status`: `security definer`, `search_path` fijado a `ECO, extensions`
  (evita inyección de search_path); revalida `ECO.is_admin()` internamente aunque el `EXECUTE` ya
  está limitado a `authenticated` (defensa en profundidad). No verifica que `p_file_path` exista
  realmente en Storage antes de guardarlo en el historial — confía en que solo un admin puede
  invocar la RPC y que el cliente siempre sube el archivo antes de llamarla.

## Log
- L1 (2026-12-10, verbatim): "Ahora vamos hacer el siguiente cambio: App web. Edición de usuarios.
  Al momento aparece el botón "activar suscripción"; pero si previamente ya se presionó el botón
  en su lugar debería aparece el botón "desactivar suscripción", y debe realizar justamente eso,
  es decir desactivar la suscripción. Esta opción solo debe estar habilitada para el administrador.
  App web. Edición de usuarios. Historial de suscripción. En la sección "Suscripción" debe aparecer
  dos elementos en una misma fila: (elementos1) Área de texto. Debe existir un área de texto cuyo
  llenado es obligatorio. Aquí debe indicarse una breve redacción que justifique la activación/
  desactivación de la suscripción (elementos2) Archivo. Debe ser de carga obligatoria cuando se
  trata de la activación de la suscripción, pero para la desactivación NO debe ser obligatoria.
  Debe permitir la carga de un archivo (que puede ser una imagen o archivo pdf) que justifique la
  activación. App web. Edición de usuarios. Historial de suscripción. En la sección "Suscripción"
  debe aparecer un botón denominado "ver historial de suscripción". Al dar clic debe aparece un
  popup con listado de activaciones y desactivaciones realizadas [imagen de tabla: columnas Acción,
  Desde, Hasta, Justificación, ver archivo]. Esta opción solo debe estar habilitada para el administrador."
- L2: Clarificaciones del usuario: Desde/Hasta = período derivado (siguiente acción); archivo en
  bucket privado de Supabase Storage (carpeta por usuario), solo admin; flujo de un solo paso
  (justificación + archivo + cambio de estado juntos al presionar el botón).
