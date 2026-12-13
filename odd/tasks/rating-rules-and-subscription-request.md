# Rating rules (mobile/web) + subscription request popup

Feature spanning mobile rating limits, web rating moderation, and a user-initiated
subscription request flow with an enriched subscription history table.

## Specs

- S1 (mobile, daily limit): "El usuario debe tener posibilidad de ingresar una
  calificación diaria (al momento permite ingresar calificaciones indefinidamente)."
  Clarified: limit is per (mobile user, business) pair, rolling 24h window (not
  calendar midnight).
- S2 (mobile, comment required): "el llenado del campo 'comentario' debe ser
  obligatorio."
- S3 (mobile, info icon): "junto al label 'comentario' deba aparecer un pequeño
  icono, y al presionarlo debe alertar que el comentario ingresado es obligatorio
  para registrar una calificación, además debe alertar que el uso de lenguaje
  ofensivo pone en riesgo de desactivación de la cuenta."
- S4 (web, new tab): "En la opcion 'Editar negocio' debe aparecer una pestaña
  adicional denominada 'calificaciones'."
- S5 (web, delete quotas): "el usuario sin suscripción debe tener la posibilidad
  de eliminar un máximo de 2 calificaciones diarias. Un usuario con suscripción
  debe tener la posibilidad de eliminar un máximo de 10 calificaciones diarias.
  Un usuario Administrador debe tener la posibilidad de eliminar todas las
  calificaciones." Clarified: only ratings of 1-3 stars ("negativas") are
  deletable by business-owner users (not admin, who can delete any rating,
  unlimited); quota counted per user (summed across all businesses they own),
  rolling 24h window. Reminder: a user without an active subscription cannot
  own more than 1 business (existing rule).
- S6-S7-S13-S14-S15 (web, "Activar suscripción" link on 4 plan-limit messages):
  append a small link "Activar suscripción" at the end of each message, opening
  the subscription popup (S8):
  - Logo: "Tu plan no permite cargar un logo. Activá una suscripción para habilitarlo."
  - Product images: "Tu plan no permite cargar imágenes. Activá una suscripción para habilitarlas."
  - Videos: "Tu plan no permite cargar videos. Activá una suscripción para habilitarlos."
  - Skills: after "Alcanzaste el límite de 1 skill(s) de tu plan. Elimina una skill
    para agregar otra." insert new sentence "Para agregar más skills y facilitar
    la búsqueda de su negocio, puede activar una suscripción" then the link.
- S8 (popup content, Image#1): Modal titled "Suscripción" with: intro + benefits
  paragraph (manage up to 7 businesses, logo, products with images, up to 2
  videos, up to 10 skills, manage/delete negative ratings received, max 10
  deletions/day, re-upload/delete media anytime); small info icon at the end of
  that paragraph whose hover/click tooltip shows:
  "• Fotos por producto: Cada foto puede tener el siguiente tamaño: 0,30 MB y
  el formato puede ser: WebP, JPEG, PNG, AVIF
  • Videos por negocio: Cada video puede tener el siguiente tamaño: 20 MB y el
  formato debe ser: Mp4"
  Then pricing (1 month $10, 6 months $50, 12 months $70), a duration dropdown,
  a receipt file upload, and an "Enviar solicitud" button.
- S9 (on submit): sets the user's subscription status to a new "pending" state
  (subscriptions.status currently only active|inactive); admin's subscription
  display for that user must show "suscripción pendiente" with a small
  icon/image next to it whose tooltip (Image#2) reads: "Para revisar datos
  relacionados con la solicitud de la suscripción (tiempo de suscripción y
  comprobante de pago) debe ingresar a la opción: Historial de suscripción".
- S10 (history new row, Image#2): a new subscription_history row, action
  "Solicitud" (new action value distinct from existing activation/deactivation),
  highlighted, columns Desde/Hasta = request timestamp, Justificación =
  "PENDIENTE. Solicitud de <1 mes|6 meses|12 meses>.", "ver archivo" = document
  icon linking to the uploaded receipt.
- S11 (history after admin activates, Image#3): existing `set_subscription_status`
  activation flow must still work when prior status was "pending" (transition
  pending -> active), adding the existing "Activación" row after the "Solicitud"
  row, exactly like it already does from "inactive".
- S12 (history table requirements, applies to the existing subscription history
  table/modal):
  - Pagination: max 15 rows per page; pagination controls when more exist.
  - Sorting: clicking a column header sorts by it; default sort is "desde"
    (fecha) descending.
  - Wider table/modal so more columns are visible.
  - "Desde" and "Hasta" columns: date and time shown on two lines.
  - "Justificación" column: wrap every 100 characters onto a new line.

## Tasks

- [x] T1 — DB migration: add 'pending' to subscriptions.status check; add a
  request/solicitud action to subscription_history (+ requested_months column);
  RPC `ECO.request_subscription` (self-service, authenticated, not admin) that
  validates months in (1,6,12), requires a receipt file, blocks duplicate
  pending/active requests, inserts history row and sets subscription to
  pending; storage policy allowing authenticated users to upload their own
  receipt (admin-only read, matching existing bucket pattern). Route: inline
  (schema/contract change, high risk item 1/3 — flag for review).
  Spec: S8, S9, S10, S11. Commit: 183703c
- [x] T2 — DB migration: `submit_rating` RPC — enforce 1 rating per
  (mobile_user_id, business_id) per rolling 24h, and require non-empty comment.
  Route: inline (contract change to existing RPC used by shipped mobile app —
  risk item 3). Spec: S1, S2. Commit: ef0c05e
- [x] T3 — DB migration: rating deletion — new audit table (or reuse) to count
  deletions per user per rolling 24h; RPC `ECO.delete_rating` enforcing: admin
  deletes any rating unlimited; business-owner deletes only 1-3 star ratings on
  businesses they own, max 2/day (no subscription) or 10/day (active
  subscription), counted per user across all their businesses. Route:
  delegated worker (disjoint supabase/** surface). Spec: S5. Commit: 3c54333
- [x] T4 — Mobile: RateTab — daily-limit UX (disable/explain when already rated
  in last 24h), make comentario required (validation + submit blocked), add
  info icon next to the label with the two-part alert. Route: worker (mobile
  surface, independent of web). Spec: S1, S2, S3. Commit: 6c0f8f3
- [x] T5 — Web: SubscriptionPopup component (S8) + wire the "Activar
  suscripción" link into LogoUploader, ProductImages, VideosTab, SkillsTab
  messages (S6/S7/S13/S14/S15); call `request_subscription` RPC on submit.
  Route: worker. Spec: S6-S9. Commit: 70468cd (no test runner exists in
  apps/web; verified via typecheck only)
- [x] T6 — Web: new "Calificaciones" tab in BusinessDetailPage; list ratings for
  the business, allow delete per S5 rules via `delete_rating` RPC, show
  remaining daily quota. Route: worker. Spec: S4, S5. Commit: d2bc727
- [x] T7 — Web: SubscriptionHistoryModal — pagination (15/page), sortable
  columns (default "desde" desc), wider layout, two-line desde/hasta, wrapped
  justificación; UserListPage — show "Suscripción pendiente" tag + tooltip
  icon (S9's admin-facing part). Route: worker. Spec: S9 (admin side), S12.
  Commit: 76bd155 (also widened @eco/shared's SubscriptionHistoryAction to
  include 'solicitud' instead of a locally duplicated type).

## Log

- L1 (verbatim, user request): "Ahora vamos hacer los siguientes cambios: APP
  móvil. Luego de buscar el negocio, Luego de elegir el negocio, aparece las
  pestañas:videos/ ranking/ producto/contacto/ calificar. Vamos a revisar la
  opción "calificar". El usuario debe tener posibilidad de ingresar una
  calificación diaria (al momento permite ingresar calificaciones
  indefinidamente). Además, el llenado del campo "comentario" debe ser
  obligatorio. En esta misma opción junto al label "comentario" deba aparecer
  un pequeño icono, y al presionarlo debe alertar que el comentario ingresado
  es obligatorio para registrar una calificación, además debe alertar que el
  uso de lenguaje ofensivo pone en riesgo de desactivación de la cuenta.
  App web. En la opcion "Editar negocio" debe aparecer una pestaña adicional
  denominada "calficaciones". Aquí el usuario sin suscripción debe tener la
  posibilidad de eliminar un máximo de 2 calificaciones diarias. Un usuario con
  suscripción debe tener la posibilidad de eliminar un máximo de 10
  calificaciones diarias. Un usuario Administrador debe tener la posibilidad de
  eliminar todas las calificaciones.
  App web. Editar negocio. Pestaña Información. Subsección logo. Al final del
  mensaje "Tu plan no permite cargar un logo. Activá una suscripción para
  habilitarlo."debe aparecer un pequeño un link "Activar suscripción" que al dar
  clic permitirá activar un popup que en el que se indica el conjunto de
  beneficios de activar la suscripción. [... full popup spec with pricing,
  dropdown, upload, "Enviar solicitud" button, pending-state leyenda, history
  table row, pagination/sort/width/wrap requirements for the history table,
  tooltip texts ...] Pestaña producto. Subsección imagen. [same link pattern].
  Pestaña videos. [same link pattern]. Pestañas skills. [extra sentence + same
  link pattern]."
- L2: Clarified "(¿?)" markers in the user's message are literal small
  icons/images in the UI (hover or click shows info), not open questions.
- L3: Daily mobile rating limit is per (user, business), not per user overall.
- L4: Web deletion restriction applies only to ratings of 1-3 stars
  ("negativas"); 4-5 star ratings cannot be deleted by business-owner users.
- L5: Daily quotas (mobile rating limit, web deletion quotas) reset on a
  rolling 24h window, not calendar midnight.
- L6: Deletion quota (2 non-subscribed / 10 subscribed) is per user, summed
  across every business that user owns, not per business. Reminder from user:
  a non-subscribed user cannot own more than 1 business (existing rule).
- L7: The icon mentioned near "...eliminarlos cuando lo requiera" in the popup
  paragraph is the same single icon at the end of that paragraph (S8's tooltip),
  not a second separate icon.
