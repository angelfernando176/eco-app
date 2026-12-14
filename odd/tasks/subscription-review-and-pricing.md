# Suscripción: "Revisar suscripción" + tabla de precios administrable + vigencia

Fase 1 de un conjunto mayor de cambios (suscripción, límites móvil, citas). Las
fases siguientes (límites móvil, popup de suscripción en móvil, sistema de
citas completo, configuración de operarios/horarios, calendario admin) tendrán
cada una su propio documento ODD cuando se empiecen.

## Specs

- S1 (web, link condicional): en las 4 ubicaciones donde hoy aparece el link
  "Activar suscripción" al alcanzar el límite del plan (LogoUploader,
  ProductImages, VideosTab, SkillsTab), si el usuario ya tiene suscripción
  activa debe aparecer "Revisar suscripción" en su lugar.
- S2 (web, popup de revisión, Image#1): al hacer clic en "Revisar suscripción"
  se abre un popup "Suscripción" con: Fecha de activación, Vigencia (expires_at),
  "¿Desea renovar su suscripción?", precios por período desde la tabla
  `subscription_prices` (precio_promocional si está vigente, si no
  precio_normal), selector de duración, carga de comprobante, botón
  "Enviar solicitud".
- S3 (tabla de precios): nueva tabla `ECO.subscription_prices` (periodo_meses
  1/6/12, precio_normal, precio_promocional nullable, fecha_expiracion_promo
  nullable, auditoría created_at/updated_at). Decisión del usuario:
  fecha_sistema = auditoría (no afecta qué precio se usa); se requiere CRUD
  web ahora para que el Administrador la gestione; precio_promocional se usa
  mientras `now() <= fecha_expiracion_promo`, si no se usa precio_normal.
- S4 (vigencia automática): `subscriptions.expires_at` se calcula al activar
  (admin) como fecha de activación + meses solicitados, o se extiende desde la
  vigencia anterior si la renovación se aprueba antes de vencer. Decisión del
  usuario: el vencimiento debe ser automático. Sin pg_cron disponible, se
  evalúa "al vuelo" en `ECO.has_active_subscription()`: la primera vez que
  algo la consulta tras vencer, la pasa a `inactive` y registra el historial.
- S5 (renovación sin cortar servicio): un usuario con suscripción activa puede
  pedir una renovación (mismo flujo que `request_subscription`); mientras el
  Administrador no la procese, `status` sigue `active` (no cae a `pending`);
  se usa un nuevo flag `renewal_pending` para bloquear una segunda solicitud
  simultánea y para que el admin la vea señalada.
- S6 (admin activa/renueva): `set_subscription_status` ahora recibe la
  duración (meses) también para activar o renovar; debe seguir funcionando
  igual que antes para desactivar.

## Tasks

- [x] T1 — Migración `0017_subscription_prices_and_expiry.sql`: tabla
  `subscription_prices` + RLS (lectura cualquier autenticado, escritura solo
  admin) + seed de los 3 períodos; `subscriptions.expires_at` +
  `subscriptions.renewal_pending`; función `ECO.has_active_subscription()`
  (vencimiento al vuelo); `request_subscription` admite renovación desde
  `active`; `set_subscription_status` calcula/extiende `expires_at`. Tests
  pgTAP: actualicé `0016_subscription_request_test.sql` (caso 6 ahora permite
  renovación) + nuevo `0017_subscription_prices_and_expiry_test.sql`. Route:
  inline (cambio de esquema/contrato de RPC existente — riesgo item 1/3,
  marcar para revisión). Spec: S3, S4, S5, S6.
- [x] T2 — Web: página admin CRUD de `subscription_prices` (listar los 3
  períodos, editar precio_normal/precio_promocional/fecha_expiracion_promo),
  nueva pestaña "Precios" en el shell (solo admin). Route: worker. Spec: S3.
- [x] T3 — Web: `SubscriptionReviewPopup` (S2) + `SubscriptionCallToAction`
  (decide "Activar suscripción"/"Revisar suscripción" según
  `hasActiveSubscription`) wireado en las 4 ubicaciones (LogoUploader,
  ProductImages, VideosTab, SkillsTab); `useProfile` ahora usa la RPC
  `has_active_subscription()` en vez de leer `status` crudo. Route: inline
  (popup + componente compartido) + worker (plumbing del prop por
  MenuTab/BusinessForm/BusinessDetailPage). Spec: S1, S2, S6 (lado UI).
- [x] T4 — Verificación: typecheck de todo el repo limpio; reseté la base
  local de Supabase y corrí pgTAP completo. Mis migraciones/tests (0015,
  0016, 0017, 0019) pasan. Noté y corrigí dos problemas descubiertos en el
  camino: la migración quedó mal numerada (colisionaba con el 0017 ya
  existente, renumerada a 0019) y un bug pre-existente en
  0016_subscription_request_test.sql (leía `subscription_history` sin ser
  admin, bloqueado por RLS). Fallas pre-existentes no relacionadas con esta
  fase, ya presentes antes de mi cambio: 0006_mobile_business_test.sql,
  0007_admin_mobile_password_test.sql, 0018_rating_deletion_test.sql,
  harness/stubs.sql.

- [x] T5 — Limpieza de deuda técnica pre-existente en pgTAP, detectada al
  correr la suite completa para T4 (no causada por esta fase, pero resuelta
  a pedido del usuario antes de seguir con la Fase 2):
  - `supabase/tests/harness/` (stub de `auth`/`storage` para un Postgres
    plano) se mudó a `supabase/ci-harness/` porque `supabase test db` toma
    cualquier `.sql` bajo `supabase/tests/` recursivamente, incluidas las
    subcarpetas, y chocaba con el esquema `auth` real del stack de Supabase.
    Rutas relativas corregidas en `run.sh`/`README.md`.
  - `0018_rating_deletion_test.sql`: a un bloque de siembra de datos le
    faltaba `reset role;` antes de insertar directamente en `ratings`
    (necesario porque `submit_rating` ahora limita a 1/día y no sirve para
    sembrar el fixture).
  - `0006_mobile_business_test.sql`: llamaba a `register_mobile_business`/
    `update_mobile_business` con la firma vieja (con password), eliminada
    por `0009_remove_business_password.sql`; actualizado a las firmas
    actuales (8/9 argumentos, sin password) y quitados los 2 casos de
    validación de password que ya no aplican.
  - `0007_admin_mobile_password_test.sql`: eliminado. Probaba
    `ECO.admin_set_business_password`, que `0009_remove_business_password.sql`
    eliminó por completo (sin reemplazo) porque nunca autenticaba nada.
  - Verificación: `supabase db reset` + `supabase test db` → suite completa
    en verde (Result: PASS).

## Log

- L1 (verbatim, resumen de la fase 1 del pedido del usuario): "App web.
  Editar negocio. Si el usuario ya tiene suscripción, en lugar de que
  aparezca el link 'Activar suscripción' debe aparecer 'revisar
  suscripción'. Al dar clic en el link 'revisar suscripción' debe aparecer un
  popup en el que: [Imagen#1: Suscripción. Fecha de activación: fecha/hora.
  Vigencia: fecha/hora. ¿Desea renovar su suscripción? Puede solicitar la
  renovación de la suscripción por 1 mes, 6 meses o un año, por tan solo: 1
  mes: $8, 6 meses: $45, 12 meses: $60. Cargue el comprobante de depósito o
  comprobante de transferencia y de clic en el botón 'Enviar solicitud'.]"
- L2: Usuario pidió el resto del pedido original (límites móvil, popup móvil,
  sistema de citas completo web+móvil, configuración de operarios/horarios,
  calendario admin, mejora estética de lista de productos) en fases
  separadas, confirmadas en orden 1→7; esas fases tendrán su propio
  documento ODD cuando se empiecen.
- L3: Confirmado por el usuario — vigencia (expires_at) calculada
  automáticamente y el sistema desactiva sola al vencer (sin pg_cron: se
  evalúa al vuelo, ver S4).
- L4: Confirmado por el usuario — los precios van en una tabla nueva
  (no hardcodeados), con campos fecha_sistema (= auditoría), periodo,
  precio_normal, precio_promocional, fecha_expiracion. CRUD web ahora.
  precio_promocional se usa mientras no haya vencido su fecha_expiracion.
