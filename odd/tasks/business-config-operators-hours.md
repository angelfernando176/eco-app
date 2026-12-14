# Fase 4: Configuración de negocio (operarios + horarios de atención)

Reordenada respecto al plan original: va antes de "Citas" porque el buscador
de disponibilidad de citas necesita leer la cantidad de operarios y el
horario de atención, que esta fase crea (decisión confirmada por el
usuario). Ver odd/tasks/subscription-review-and-pricing.md (Fase 1),
odd/tasks/mobile-catalog-limits-and-plan-config.md (Fase 2) y
odd/tasks/mobile-subscription-popup.md (Fase 3).

## Specs

- S1 (web, nueva pestaña): en "Editar negocio", al final de las pestañas
  (información/producto/videos/skill/calificaciones), se agrega
  "Configuración": cantidad de operarios + horario de atención (hora
  inicio/fin) para 4 tipos de día: lunes a viernes, sábados, domingos,
  feriados.
- S2 (móvil, nueva pestaña, dueño): en "Editar negocio" (skills/
  producto/videos), al final se agrega "Configuración" con los mismos dos
  campos (cantidad de operarios, horario de atención).
- S3 (móvil, pestaña Contacto, usuario normal): luego de buscar y elegir un
  negocio, la pestaña "Contacto" muestra una sección con los horarios de
  atención del negocio (solo lectura).
- S4 (esquema, decisión del usuario): dos tablas nuevas,
  `ECO.business_operators` (id, business_id, label — "Operario 1".."Operario
  N", mantenidas automáticamente según la cantidad configurada, para que
  citas pueda referenciar un operario real por id en la fase siguiente) y
  `ECO.business_hours` (id, business_id, day_type en
  weekday/saturday/sunday/holiday, start_time, end_time — ambos null =
  cerrado ese tipo de día). Lectura pública (anon+authenticated, para que
  cualquier cliente vea el horario); escritura solo del dueño o admin.
- S5 (web = RLS directo, móvil = RPC explícito): web gestiona estas tablas
  con llamadas directas a la tabla (RLS ya exige dueño o admin, mismo patrón
  que skills/productos); móvil (sin sesión de Auth) necesita RPCs con
  `owner_id` explícito, como el resto de RPCs móviles.

## Tasks

- [x] T1 — Migración: tablas `business_operators`/`business_hours` + RLS;
  `ECO.set_business_operator_count(p_business_id, p_count)` (web, por
  sesión) y `ECO.set_business_operator_count_mobile(p_business_id,
  p_owner_id, p_count)` (móvil), ambas sobre un helper interno compartido
  que sincroniza las filas "Operario 1".."Operario N"; `ECO.set_business_hours_mobile(p_business_id,
  p_owner_id, p_hours jsonb)` (móvil; web hace upsert directo de las 4 filas
  vía RLS, sin RPC). Tests pgTAP. Route: inline (tablas/RPCs nuevos —
  riesgo item 1/2, marcar para revisión). Spec: S4, S5.
- [x] T2 — Web: pestaña "Configuración" en BusinessDetailPage (cantidad de
  operarios + 4 filas de horario). Spec: S1.
- [x] T3 — Móvil (dueño): pestaña "Configuración" en BusinessEditScreen
  (mismos dos campos). Spec: S2.
- [x] T4 — Móvil (usuario normal): sección de horarios en la pestaña
  Contacto del negocio buscado. Spec: S3.
- [x] T5 — Verificación: typecheck de todo el repo limpio; `supabase db
  reset` + `supabase test db`: suite completa en verde (Result: PASS). Bugs
  propios corregidos en el camino (mismo patrón ya visto en fases
  anteriores): tests de RPC móvil resolvían el owner id con un `select`
  bajo rol `anon` (sin permiso de lectura sobre `users`, devolvía NULL);
  corregido guardando el id en una GUC de sesión antes de cambiar de rol.
  Un `UPDATE` de un no-dueño sobre `business_hours` no lanza excepción (RLS
  filtra filas, no bloquea) — test ajustado a `lives_ok` + verificar que no
  cambió nada.

## Log

- L1 (verbatim, pedido del usuario, fragmento de configuración): "APP
  móvil. Propietario de negocio. Luego de elegir la opción 'ver negocio',
  Luego de elegir el negocio, aparece las pestañas: skills/ producto/videos/.
  Al final de las pestañas (luego de la pestaña videos) se agrega una
  pestaña 'configuración'. Aquí el usuario puede ingresar: a) la cantidad de
  operarios (personas que atienden en el negocio.) b) horarios de atención
  (se debe indicar hora de inicio y hora de fin de 4 tipos de días: lunes a
  viernes, sábados, domingos, feriados)
  APP movil. Usuario normal. Luego de buscar el negocio y elegir el negocio
  requerido, en la pestaña 'contacto' debe agregar una sección en donde se
  visualice los horarios de atención.
  APP web. Propietario del negocio. En la opción 'Editar negocio', luego de
  las pestañas: /información/ producto/ videos/ skill/ calificaciones. Al
  final de las pestañas (luego de la pestaña calificaciones) se agrega una
  pestaña 'configuración'. Aquí el usuario puede ingresar: a) la cantidad de
  operarios (personas que atienden en el negocio.) b) horarios de atención
  (se debe indicar hora de inicio y hora de fin de 4 tipos de días: lunes a
  viernes, sábados, domingos, feriados)"
- L2: El usuario confirmó invertir el orden (Configuración antes que
  Citas) porque la disponibilidad de citas depende de estos datos.
- L3: El usuario confirmó el esquema de 2 tablas (business_operators,
  business_hours) con las columnas propuestas.
