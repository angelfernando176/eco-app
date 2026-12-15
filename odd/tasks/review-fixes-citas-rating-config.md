# Revisión: UI Citas, Calificar/Ranking, Contacto, Configuración (mobile+web)

Correcciones reportadas en revisión funcional por el usuario (tipos de usuario
probados: propietario de negocio sin suscripción, usuario normal).

## Specs

- S1 (mobile, Citas, layout fecha/hora): "Fecha, hora, minutos y botones
  (am/pm) deberían estar en una misma línea (la cantidad de caracteres
  requeridos para hora minutos son 2 en cada cuadro de texto.)."
- S2 (mobile, Citas, minutero interactivo): "Al elegir el cuadro de texto de
  la hora el horero del reloj puede cambiarse (esto funciona bien), lo mismo
  debe suceder cuando intenta ingresar los minutos, es decir el minutero del
  reloj debe poderse cambiar (de preferencia de 15min en 15 min)."
- S3 (mobile, Citas, teclado vs reloj): "Al interactuar con el minutero o el
  horero del reloj el teclado debe desactivarse."
- S4 (mobile, Citas, reposicionar reloj + Guardar visible): "Como los primeros
  elementos se organizaron, entonces, el reloj debe subir, además el reloj
  debe ponerse mas a la izquierda de manera que a la derecha aparezca el botón
  'Guardar'. Este botón debe ser visible aun cuando son visibles los botones
  de ingreso de números (por eso está a la derecha del reloj)."
- S5 (mobile, Citas, disponibilidad): "El botón 'buscar disponibilidad' no
  esta funcionando. Habilítalo de acuerdo a las especificaciones
  proporcionadas (es decir, alrededor del reloj debe aparecer con una pequeña
  franja que indique que este habilitado: verde, que está ocupado: rojo)."
- S6 (mobile, Citas, descripción + scroll): "El cuadro de texto para el
  ingreso de la 'descripción' esta muy abajo. Para mejorar el ingreso de este
  dato debes habilitar el scroll (al momento se elige el cuadro de texto y el
  cuadro queda completamente oculto detrás del teclado que se habilita para
  el ingreso del texto)."
- S7 (mobile, pestaña calificar, estado actual): "Pestaña calificar. Aquí
  debería indicar la hora en que hizo la calificación e indicar cuanto tiempo
  falta para habilitar esta opción (parece ser que esta opción no está
  habilitada)."
- S8 (mobile, pestaña contacto): "El botón 'abrir en Google maps' es
  redundante, ya que la primera pestaña 'mapa' ya tiene esa función. Borrar
  botón 'abrir en Google maps'."
- S9 (mobile, Ranking -> Calificar, reformulación completa): "Pestaña Ranking.
  Aquí aparece información muy confusa: a) Aparece un mensaje '0 de 5
  estrellas. 0 calificaciones' b) aparece un texto 'pendiente de envío';
  entonces vamos a reformular esta opción: El contenido de la pestaña Ranking
  va ir a la pestaña 'calificar'. Entonces, en la pestaña 'calificar' debe
  aparecer los siguientes elementos:
  a) Las estrellas. Las estrellas deben estar visibles para que el usuario
  puede indicar la calificación. Las estrellas deben estar habilitadas si en
  las ultimas 24 horas no ha indicado una calificación. Si emitió
  recientemente una calificación (las últimas 24 horas) debería aparecer un
  mensaje, en el que indica la hora en que hizo la calificación e indicar
  cuanto tiempo falta para habilitar esta opción
  b) Ranking. Debe indicar el promedio de las calificaciones que ha recibido
  el negocio
  c) Botón 'detalles de calificación'. Al dar clic es este botón se presenta
  un popup con la siguiente información: 1) usuario que califico el negocio,
  2) cantidad de estrellas con que califico el negocio, 3) texto o comentario
  que acompaña a la calificación. Esta información debe sincronizarse a la
  app web para que el dueño del negocio pueda mirarlo."
  (Ranking tab is removed; its content merges into Calificar.)
- S10 (web, Editar negocio > Calificaciones, ranking + listado): "d) Ranking.
  Debe indicar el promedio de las calificaciones que ha recibido el negocio
  e) Listado de calificaciones el listado de calificaciones tendrá la
  siguiente información: 1) usuario que califico el negocio, 2) cantidad de
  estrellas con que califico el negocio, 3) texto o comentario que acompaña a
  la calificación. Aquí el usuario sin suscripción debe tener la posibilidad
  de eliminar las calificaciones de acuerdo al tipo de usuario" — this restates
  the already-implemented delete-quota rule from
  odd/tasks/rating-rules-and-subscription-request.md S5 (no-subscription:
  2/day, subscription: 10/day, admin: unlimited; 1-3 star ratings only for
  non-admin); not a new rule. The average/ranking display (d) may be new if
  not already present on this tab.
- S11 (web, suscripción, quitar "precios" redundante + label): "En la opción
  'Editar negocio' en la opción suscripción (y en todas las partes de la app
  en que se haga referencia a la suscripción) debe eliminarse la sección
  'precios' ya que es redundante con el contenido del Select. Además, el
  label que acompaña al Select, en lugar de decir 'duración' debe decir
  'periodo - costo'."
- S12 (web, Editar negocio > configuración, un solo botón Guardar): "Aquí
  aparece 3 botones guardar, cuando en realidad debería ser un solo botón."
- S13 (mobile, Configuración tab, un solo botón Guardar): "La pestaña
  'configuración' que aparece luego de elegir 'ver negocio', y, elegir el
  negocio. Aquí aparece 3 veces el botón 'Guardar', cuando en realidad debería
  aparecer únicamente una vez."
- S14 (closing instruction): "Al finalizar la corrección procura revisar
  (debes hacer pruebas) para que la funcionalidad este completa y sea
  funcional, y si requieres que pegue nuevamente el requerimiento, indicame
  explícitamente."

## Tasks

- [x] T1 — Mobile Citas tab layout + clock interaction: single line for
  Fecha/Hora/Minutos/AM-PM (hour/minute boxes already maxLength 2); minute
  hand of AnalogTimePicker becomes interactive (step 15, mode 'minute' on
  minute-field focus, mirroring existing hour behavior); dismiss keyboard on
  clock touch (Keyboard.dismiss()); move clock up-left so "Guardar"/"Solicitar"
  button is visible at its right even with numeric keypad open. Route: worker
  (disjoint surface: CitasTab.tsx + AnalogTimePicker.tsx). Spec: S1, S2, S3, S4.
- [x] T2 — Mobile Citas tab: wire "buscar disponibilidad" button to the
  existing RPC `ECO.get_appointment_availability_mobile(business_id, date)`
  (supabase/migrations/0023_appointments.sql:111, already deployed — no
  schema change); render colored band around the clock face per slot
  (green=free, red=taken) using AnalogTimePicker's existing
  `HourAvailability` prop/type; fix description TextInput being hidden behind
  keyboard (ScrollView + keyboardShouldPersistTaps / scroll-into-view on
  focus). Route: same worker as T1 (same files, sequential within the unit).
  Spec: S5, S6.
- [x] T3 — Mobile: remove "Ranking" tab; move its content (average +
  "pendiente de envío" replaced) into "Calificar" (RateTab.tsx): show stars
  input only when not rated in last 24h, else a message with the exact hour
  rated + countdown to re-enable (confirm/fix existing
  RATING_DAILY_LIMIT_MESSAGE wiring per S7); add average rating display (b);
  add "detalles de calificación" button opening a popup listing each rating's
  user, stars, comment (fetch via existing `list_business_ratings`/
  `business_rating_summary` RPCs, already used by RankingTab.tsx); remove
  RankingTab.tsx and its tab entry from navigation. Also remove "Abrir en
  Google Maps" button from ContactTab.tsx (MapTab.tsx already covers it).
  Route: worker (disjoint surface: RateTab.tsx, RankingTab.tsx deletion,
  ContactTab.tsx, App.tsx tab-list wiring). Spec: S7, S8, S9.
- [x] T4 — Web "Calificaciones" tab (RatingsTab.tsx): add average-rating
  display (ranking, spec d) above the existing ratings list; confirm the
  existing delete button honors the already-implemented quota rule (2/day no
  subscription, 10/day subscription, unlimited admin, 1-3 stars only for
  non-admin, per rating-rules-and-subscription-request.md S5) — no new rule,
  verify only. Route: worker. Spec: S10.
- [x] T5 — Web + mobile subscription popups: remove the redundant "Precios"
  list/section in SubscriptionPopup.tsx (lines ~61-67) and
  SubscriptionReviewPopup.tsx (lines ~97-105), keeping pricing only inside the
  Select options; rename the Select's label from "Duración" to
  "periodo - costo" in both (and the mobile SubscriptionReviewPopup.tsx /
  SubscriptionPopup chip-based picker if it has a separate redundant pricing
  block — verify, it may already combine price+period in one chip label).
  Route: worker. Spec: S11.
- [x] T6 — Web ConfigTab.tsx (apps/web/src/features/businesses/ConfigTab.tsx):
  collapse the 3 independent forms (Duración de la cita, Operarios, Horario de
  atención) under a single "Guardar" button that saves all three sections
  together (sequential calls to handleSaveDuration/handleSaveOperators/
  handleSaveHours, aggregate success/error feedback). Route: worker. Spec: S12.
- [x] T7 — Mobile BusinessEditScreen.tsx ConfigTab component (lines ~816-942):
  same consolidation as T6, single "Guardar" button for the three sections.
  Route: worker. Spec: S13.
- [x] T8 — Manual verification pass (dev server / app) of every spec S1-S13,
  logged with pass/fail per spec; fix anything that fails before closing.
  Route: inline (parent), after T1-T7 land. Spec: S14.

## Log

- L1 (verbatim, user request, 2026-12-15): see Specs S1-S14 above for the
  full text, split by section.
