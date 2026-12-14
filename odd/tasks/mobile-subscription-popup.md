# Fase 3: popup de suscripción en móvil (mismo comportamiento que web)

Fase 3 del conjunto mayor de cambios (ver odd/tasks/subscription-review-and-pricing.md
para la Fase 1 y odd/tasks/mobile-catalog-limits-and-plan-config.md para la Fase 2).

## Specs

- S1: en "Editar negocio" (móvil), luego del mensaje "Con la suscripción del
  negocio...", el botón "Activar la suscripción" debe abrir un popup con el
  mismo contenido/flujo que el popup web (SubscriptionPopup): beneficios,
  precios desde `subscription_prices`, selector de duración, carga del
  comprobante de pago, botón "Enviar solicitud" (queda pendiente de revisión
  del Administrador, igual que en web).
- S2: si el dueño ya tiene suscripción activa, debe aparecer "Revisar
  suscripción" en su lugar, con el mismo comportamiento que el popup web de
  revisión (SubscriptionReviewPopup): fecha de activación, vigencia, pedido
  de renovación.
- S3 (decisión técnica, confirmada por el usuario — mismo flujo que web,
  implementación adaptada a que móvil no tiene sesión de Supabase Auth):
  el RPC `request_subscription` depende de `auth.uid()` y no sirve para
  cuentas móviles (se autentican por `ownerId` validado del lado del
  servidor, como el resto de RPCs móviles). Se sigue el patrón ya usado por
  `eco-mobile-media-upload`: una Edge Function con el cliente de rol de
  servicio valida `ownerId` y sube el comprobante; un nuevo RPC
  `ECO.request_subscription_mobile(p_owner_id, p_months, p_file_path)`
  reutiliza la misma lógica de negocio que `request_subscription`.
- S4: `subscription_prices` debe ser legible por `anon` (hoy solo
  `authenticated`), para que móvil (sin sesión) pueda mostrar los precios.
- S5: nuevo RPC `ECO.get_mobile_subscription_summary(p_owner_id)` (status,
  activated_at, expires_at, renewal_pending) para que el popup de revisión
  tenga datos — hoy no existe nada equivalente para una cuenta sin sesión.

## Tasks

- [x] T1 — Migración: refactor `has_active_subscription()` para reutilizar un
  helper `ECO.expire_subscription_if_lapsed(p_user_id)` (evita duplicar la
  lógica de vencimiento automático); nuevo
  `ECO.get_mobile_subscription_summary(p_owner_id)` (anon+authenticated);
  nuevo `ECO.request_subscription_mobile(p_owner_id, p_months, p_file_path)`
  (solo `service_role`, llamado desde la Edge Function); ampliar
  `subscription_prices` SELECT a `anon`. Tests pgTAP
  (`0021_mobile_subscription_request_test.sql`). Route: inline (nuevas
  superficies de autorización — riesgo item 2, marcar para revisión).
  Spec: S3, S4, S5. Bugs propios corregidos en el camino:
  `has_active_subscription()` devolvía NULL (no false) para dueños sin fila
  en `subscriptions`; `get_mobile_subscription_summary` tenía una columna
  `status` ambigua (colisiona con el nombre de columna de su RETURNS TABLE);
  `request_subscription_mobile` quedó ejecutable por `anon`/`authenticated`
  pese al revoke, porque `0001_init.sql` ya les había dado EXECUTE por
  `alter default privileges` (revocar solo de `public` no alcanza).
- [x] T2 — Edge Function `eco-mobile-request-subscription` (POST {ownerId,
  months, fileBase64, mimeType}): valida el dueño, sube el comprobante a
  `eco-subscription-evidence`, llama `request_subscription_mobile`; limpia
  el archivo huérfano si el RPC falla (mismo patrón que
  `eco-mobile-media-upload`). Spec: S3.
- [x] T3 — Móvil: `services/mobileSubscriptionApi.ts` (listar precios, pedir
  resumen de suscripción, enviar solicitud con `expo-image-picker` para el
  comprobante — sin soporte de PDF por ahora, solo foto/imagen); componentes
  `SubscriptionPopup`/`SubscriptionReviewPopup` (React Native `Modal`)
  calcados del contenido de los popups web; wiring en `BusinessEditScreen`:
  "Activar la suscripción" (sin suscripción) abre el primero, "Revisar
  suscripción" (con suscripción activa) abre el segundo. Spec: S1, S2.
- [x] T4 — Verificación: typecheck de todo el repo limpio; `supabase db reset`
  + `supabase test db`: suite completa en verde (Result: PASS).

- [x] T5 — Seguimiento pedido por el usuario: quitar la limitación "sin PDF"
  de T3. Agregadas las dependencias `expo-document-picker` y
  `expo-file-system` (resueltas con `expo install` a las versiones
  compatibles con el SDK de Expo del proyecto); el botón "Subir comprobante
  de pago" ahora ofrece elegir Foto o PDF (`Alert.alert` con dos opciones),
  leyendo el PDF como base64 con `expo-file-system`. El backend ya aceptaba
  `application/pdf` desde T1/T2, no requirió cambios. Typecheck de todo el
  repo limpio. Nota: esto agrega un módulo nativo nuevo, así que el APK ya
  generado (de la Fase 1) no lo incluye — hace falta un rebuild para
  probarlo en dispositivo.

## Log

- L1 (verbatim, pedido del usuario): "App móvil. Propietario de negocio.
  Luego de elegir 'ver negocio' y elegir el negocio, en la opción 'editar
  negocio', luego del mensaje 'con la suscripción del negocio….' En el botón
  'activar la suscripción' debe tener mismo comportamiento expuesto
  previamente (app web), es decir un popup en donde se le presenta la
  información sobre la suscripción y proporcionar los datos para activarla.
  De igual manera, si el usuario propietario ya tiene activada la
  suscripción debe aparecer 'revisar suscripción' y tener le mismo
  comportamiento expuesto para app web."
- L2: El usuario confirmó explícitamente que el flujo debe ser igual al que
  se implementó "ayer" (Fase 1) para la web: popup con beneficios, elegir
  duración, cargar comprobante, queda pendiente de aprobación del admin
  desde la app web. La diferencia es solo de implementación (sin sesión de
  Auth en móvil), no de UX/flujo.
