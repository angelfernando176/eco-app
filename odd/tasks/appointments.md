# Fase 5: Citas (sistema completo, móvil cliente + móvil dueño)

El calendario de administración web (vista tipo Google Calendar) queda para
una fase separada (Fase 6), porque es una pieza de UI grande e
independiente. Ver odd/tasks/business-config-operators-hours.md (Fase 4,
de la que depende esta: operarios y horarios de atención).

## Specs

- S1 (duración de cita, nueva, retroactiva a Configuración): se agrega
  "Tiempo que dura en atender la cita" (30/60/90/120 minutos) a la pestaña
  Configuración (web y móvil, ya existente de la Fase 4). La lista de
  valores permitidos vive en una tabla categórica
  `ECO.appointment_duration_options` (parametrizable, lectura pública,
  escritura solo admin); el valor elegido se guarda en la columna nueva
  `businesses.appointment_duration_minutes` (FK a esa tabla, default 30).
- S2 (esquema citas, confirmado): tabla `ECO.appointments` — business_id,
  operator_id (se asigna automáticamente al primer operario libre en ese
  horario; el cliente no elige operario), mobile_user_id,
  appointment_date, start_time, end_time (= start_time + duración del
  negocio), description (obligatoria, máx 100 caracteres), status
  ('confirmed' | 'changed_pending_acceptance' — verde normal, rojo
  esperando que el cliente acepte un cambio del dueño), created_at.
- S3 (móvil cliente, nueva pestaña): entre "Mapas" y "Videos" se agrega la
  pestaña "Citas".
- S4 (móvil cliente, pedir cita): el usuario elige fecha (calendario),
  hora con un reloj analógico real (arrastrar horero/minutero; botones
  AM/PM), lupa para buscar disponibilidad (colorea el reloj verde/rojo
  según cupo de operarios libres en ese horario), descripción obligatoria
  (máx 100), botón "Solicitar". Confirmación inmediata (sin aprobación del
  admin, a diferencia de las suscripciones) + recordatorio "llegar 5 min
  antes"; notificación local 30 minutos antes de la cita (estilo
  WhatsApp/clima — `expo-notifications`, nueva dependencia).
- S5 (móvil cliente, listado "Mis citas"): todas las citas del usuario en
  todos los negocios (fecha, hora, negocio, descripción); borrar con
  confirmación; las citas en rojo (`changed_pending_acceptance`) muestran
  un ícono de visto que abre un popup "aceptar" (vuelve a verde) /
  "eliminar cita" (se borra, no se vuelve a ver).
- S6 (móvil dueño, nueva pestaña "Citas", al final de las pestañas de
  Editar negocio): lista las citas del negocio; al elegir una, carga
  fecha/hora/descripción (descripción de solo lectura); el dueño puede
  cambiar fecha y hora; "Guardar" dispara `changed_pending_acceptance`
  (queda en rojo hasta que el cliente acepte).
- S7 (decisión técnica, confirmada): igual que el resto de funciones
  móviles, todo pasa por RPCs con `owner_id`/`mobile_user_id` explícito
  (móvil no tiene sesión de Supabase Auth); el cálculo de disponibilidad es
  server-side (una sola fuente de verdad para evitar condiciones de
  carrera entre dos clientes pidiendo el mismo horario).

## Tasks

- [x] T1 — Migración: `appointment_duration_options` (seed 30/60/90/120) +
  `businesses.appointment_duration_minutes`; tabla `appointments` + RLS
  (dueño/admin ven las citas de su negocio vía sesión web; el cliente
  dueño de la cita vía `mobile_user_id`, pero sin sesión para móvil, así
  que la lectura/escritura móvil pasa por RPCs); RPCs:
  `get_appointment_availability_mobile(business_id, date)` (slots
  ocupados por operario, para colorear el reloj),
  `request_appointment_mobile(business_id, mobile_user_id, date,
  start_time, description)` (asigna operario libre, calcula end_time,
  crea en 'confirmed'), `list_my_appointments_mobile(mobile_user_id)`,
  `delete_appointment_mobile(appointment_id, mobile_user_id)`,
  `accept_appointment_change_mobile(appointment_id, mobile_user_id)`,
  `list_business_appointments_mobile(business_id, owner_id)`,
  `reschedule_appointment_mobile(appointment_id, owner_id, new_date,
  new_start_time)`. Tests pgTAP (`0023_appointments_test.sql`).
  Verificado por lectura exhaustiva de `0023_appointments.sql`: las 7
  RPCs, la tabla y las políticas RLS existen tal como se pidió. Route:
  inline (tablas/RPCs nuevos, cálculo de disponibilidad concurrente —
  riesgo item 1/4, marcar para revisión). Spec: S1, S2, S7.
- [x] T2 — Web + móvil Configuración: agregar el campo "Tiempo que dura la
  cita" (select de `appointment_duration_options`) a `ConfigTab` (web) y a
  la pestaña Configuración (móvil), ya existentes. Verificado:
  `apps/web/src/features/businesses/{configApi.ts,ConfigTab.tsx}` y
  `apps/mobile/src/services/mobileConfigApi.ts`. Spec: S1.
- [x] T3 — Móvil: dependencias nuevas `expo-notifications` (recordatorio
  local) y `@react-native-community/datetimepicker` (calendario de
  fecha), resueltas con `expo install`. Verificado en
  `apps/mobile/package.json` (expo-notifications ~0.29.14,
  @react-native-community/datetimepicker 8.2.0).
- [x] T4 — Móvil cliente: pestaña "Citas" (entre Mapas y Videos) con el
  formulario de solicitud (calendario, reloj analógico real con
  arrastre + AM/PM, búsqueda de disponibilidad coloreada, descripción,
  "Solicitar"), confirmación + notificación local 30 min antes, y el
  listado "Mis citas" (color verde/rojo, borrar con confirmación, aceptar
  cambio con popup). Implementado en
  `apps/mobile/src/screens/business/CitasTab.tsx` +
  `apps/mobile/src/services/appointmentNotifications.ts`; posición de
  pestaña confirmada en `BusinessDetailScreen.tsx` (mapa, citas, videos,
  ...); popup de cambio con botones "Aceptar"/"Eliminar cita" confirmado.
  Spec: S3, S4, S5.
- [x] T5 — Móvil dueño: pestaña "Citas" en BusinessEditScreen (lista,
  selección para editar fecha/hora, guardar deja en rojo). Implementado en
  `CitasTab` (BusinessEditScreen.tsx): lista vía
  `list_business_appointments_mobile`, al elegir una carga fecha
  (DateTimePicker) y hora (AnalogTimePicker) editables + descripción
  solo-lectura, "Guardar" llama `reschedule_appointment_mobile` (deja
  `changed_pending_acceptance`). Commit 144cff8. Route: worker. Spec: S6.
- [x] T6 — Verificación: typecheck de todo el repo + `supabase db reset` +
  `supabase test db` en verde. `npm run typecheck` limpio (mobile, web,
  shared). `supabase db reset` aplicó 0001-0023 sin errores. `supabase
  test db`: 15 archivos, 251 tests, PASS (incluye
  `0023_appointments_test.sql`).

## Log

- L1 (verbatim, pedido del usuario — citas): "Luego vamos hacer un nuevo
  cambio sobre las citas: APP móvil. Luego de buscar el negocio, Luego de
  elegir el negocio, aparece las pestañas: Mapas/videos/ranking/producto/
  contacto/calificar. Entre las pestañas 'mapas' y 'videos' debe aparecer
  una nueva pestaña 'citas'. App móvil. Pedir citas. Usuario: el usuario
  elije la fecha desde un calendario. Luego puede ingresar la hora (al
  elegir el cuadro de texto de la hora aparece un reloj al lado derecho, y
  la hora la puede ingresar escribiendo los números o moviendo el horero
  del reloj.). De igual manera al dar clic en el cuadro de texto para
  ingresar los minutos, puede ingresar escribiendo los números o moviendo
  el minutero en reloj del lado derecho. Junto al minutero están los
  botones de AM/PM que el usuario puede elegir para indicar si la hora
  ingresada es en la mañana o en la tarde. También existe un icono de una
  lupa que permite buscar disponibilidad de citas, para ello se guiara en
  los botones AM/PM, si eligió AM el reloj se pondrá en verde en las horas
  que están libres (puede solicitar cita) y rojas en aquellas que ya hay
  cita preprogramada (Para revisar la disponibilidad de es necesario tomar
  en cuenta la cantidad de operacios o personas que atienden, es así que
  si el negocio tiene 1 operario solo podrá tener una cita a una
  determinada hora, pero si el negocio tiene 2 operarios podrá tener dos
  citas a una determinada hora). A continuación debe escribir (de manera
  obligatoria) un texto que refiera a la solicitud de la cita y finalmente
  dar clic en el botón 'solicitar'. Luego recibe la confirmación de la
  cita y le recuerda que debe llegar con 5min a la hora indicada. Además,
  la app le alerta con 30 minutos anticipación que tiene una cita (esta
  alerta debe ser similar a las alertas que se activan en aplicaciones
  como whatapp con nuevos mensajes, aplicaciones de predicción de
  tiempo). Abajo, en la sección citas, el usuario puede revisar todas las
  citas que ha creado en los diferentes negocios/locales comerciales (se
  le presenta la fecha, la hora, el negocio y la descripción de la
  solicitud). El usuario puede borrar las citas de forma fácil (solo
  recibirá un mensaje en que le pide confirmar la eliminación de la cita).
  Todas las citas aparecen en color verde claro, pero aquellas que
  tuvieron algún conflicto y fueron cambiadas por el administrador del
  negocio aparecen en color rojo. Solo en las citas que aparecen en color
  rojo se les aparece un icono de un visto al lado derecho de la cita, y
  si el usuario da clic indica que esta aceptando el cambio realizado, no
  sin antes presentar un popup en el que le alerta de la acción que está
  realizando. El popup tiene dos botones 'aceptar' y 'eliminar cita'. Si
  acepta la cita se pone en verde, y si da clic en 'eliminar cita' la cita
  es borrada y a no se visualiza para nadie."
- L2 (verbatim, pedido del usuario — citas, lado dueño): "App móvil.
  Pestaña de Citas. Propietario de negocio. El propietario, luego de
  ingresar en la opción 'ver negocio'/buscar el negocio/elegir el negocio
  y elegir la pestaña 'citas', se le presenta la siguiente pantalla: En el
  primer elemento se indica el listado de citas. Al elegir una cita, se
  actualiza los siguientes elementos (fecha de la cita, hora, descripción
  de la solicitud) con los datos de la cita elegida; entonces el usuario
  puede cambiar la fecha y la hora (no puede cambiar la descripción de la
  solicitud). Al guardar la cita con los nuevos cambios la cita queda en
  color rojo esperando la aceptación del usuario."
- L3: El usuario aclaró que la duración de la cita (30/60/90/120 min) es un
  campo nuevo de Configuración (no fijo en 30 min), con la lista de
  valores en una tabla categórica separada (parametrizable) y el valor
  elegido guardado en una columna nueva de `businesses`.
- L4: El usuario confirmó construir el reloj analógico real (arrastre de
  horero/minutero), no una lista simplificada.
- L5: El usuario confirmó el esquema de `appointments` tal como se
  propuso (S2).
