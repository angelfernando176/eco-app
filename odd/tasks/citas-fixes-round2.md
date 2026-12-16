# Citas — ronda 2 de correcciones

Segunda ronda sobre la pestaña "Citas" (móvil). La ronda anterior (commit c7bdc3a)
no dejó estos puntos correctos según el usuario.

Retomada: el usuario reportó el modal "DIAG temporal" quedando visible al tocar
"Buscar disponibilidad" (captura de pantalla, `fecha=2026-12-15`, `slots=26`,
`business_hours` con weekday 08:00-21:00, `operators_count=1`,
`duration.appointment_duration_minutes=30`, los tres `*Err=undefined`). Esa
captura es la evidencia que cierra T3b: los datos se leen correctamente y
`slots` ya no da 0, así que T3b queda resuelto (ver T6 por el scaffolding que
quedaba sin sacar). T1b sigue abierta (necesita APK + dispositivo real).

## Specs

- S1: "El cuadro de texto para la fecha es muy pequeño: debe duplicarse (para que acepte hasta 10 caracteres)"
- S2: "El cuadro de texto para la hora aun es muy grande. Debe reducirse a la mitad del tamaño actual"
- S3: "El cuadro de texto para la minutos (min) aun es muy grande. Debe reducirse a la mitad del tamaño actual"
- S4: "Interacción del reloj aun no funciona completamente. La interacción de horero es correcta, pero la interacción del minutero NO FUNCIONA/ NO EXISTE (toma en cuenta lo que se expuso previamente: al seleccionar el cuadro de texto de minutos, debe permitir que el minutero del reloj pueda ser cambiado, al momento sigue interactuando con el horero)"
- S5: "El boton 'buscar disponibilidad' aun no funciona. Al dar clic sobre el boton deberia dibujarse alrededor de del reloj un icosikaitetrágono (con color rojo no disponible y verde disponible)"
- S6 (ejemplo de datos — Grafico1): "Esta disponible unicamente: 10:30 a 11:00, 2:00 a 2:30, 3:00 a 3:30 (si escogio PM las horas serian: 22:30 a 23:00, 14:00 a 14:30, 15:00 a 15:30)"
- S7 (ejemplo de datos — Grafico2): "Esta libre casi todo el dia, escepto de 10:00 a 11:00 o 1:00 a 2:00 (si escogio PM las horas serian: 22:00 a 23:00, 14:00 a 15:00)"
- S8: "Al dar clic sobre uno de los lados del icosikaitetrágono (que esta en verde), se pone automaticamente la hora/ minuto de la cita"
- S9: "NO tiene sentido que tenga un boton gigante llamado 'solicitar'. Debe ser esteticamente correcto (mas pequeño). Además el boton no esta funcional porque aparece un mensaje 'unknown or inactive user'"

## Estado al pausar (retomar desde acá)

Prueba real en dispositivo (celular Android físico por `adb`, serial `zhuw7xbqtwtg6d45`,
`adb exec-out screencap` funciona; `adb shell input tap/keyevent` NO funciona — el
fabricante bloquea inyección de eventos (SecurityException INJECT_EVENTS). Flujo de
prueba: el usuario toca a mano, el agente saca capturas para verificar.

**Verificado visualmente OK:** reloj + anillo de 24 segmentos se dibujan bien,
manecillas funcionan, fix del minutero (stale closure) funciona.

**Pendiente de ajuste:** Fecha a 170px sigue siendo "muy grande" para el usuario ya
viéndolo en el dispositivo real — reducir (probar ~130px) y regenerar APK.

**Bug real en investigación (T3b):** "Buscar disponibilidad" no tira error pero
devuelve `slots=0` (confirmado con Alert de diagnóstico), pese a que el usuario
configuró y guardó en la web: Lunes-a-viernes 08:00-20:00, 1 operario, 30 min, para
el único negocio existente ("Panadería Loja", id `9db0469c-2def-4cac-8a3f-ac5397d33fdc`).
El APK instalado ahora mismo en el celular tiene un segundo Alert de diagnóstico que
lee directamente `business_hours`, `business_operators` (count) y
`businesses.appointment_duration_minutes` para ese business_id vía el cliente anon
móvil — falta que el usuario toque "Buscar disponibilidad" de nuevo y reporte el
contenido exacto de ese Alert. Hipótesis a confirmar/descartar: (a) el guardado web
no persistió realmente (ConfigTab.tsx hace 3 sub-guardados secuenciales: duration,
operators, hours — revisar si alguno falla silenciosamente), (b) el `day_type`
guardado no es exactamente `'weekday'`, (c) algo en RLS/select anon bloquea la
lectura pese a la policy `business_hours_select_all using(true)` ya otorgada a anon.

**Código con scaffolding temporal sin commitear:** `apps/mobile/src/screens/business/CitasTab.tsx`
tiene un import de `supabase` y un `Alert.alert(...)` de diagnóstico dentro de
`handleBuscarDisponibilidad` — sacar una vez resuelto T3b (ver T6).

**Ya desplegado a producción** (autorización explícita del usuario):
`supabase/functions/eco-mobile-verify-account/index.ts` — fix real de "unknown or
inactive user". Pendiente: el usuario no reintentó "Solicitar" después del deploy.

**Nada está commiteado a git todavía** — ni el código de UI/reloj ni el fix del edge
function (que ya está en producción pero no en el historial de git local; ojo con
esa divergencia al commitear después).

**Aprendizaje de proceso:** la verificación de código de un subagente (S1-S9 "MET")
no detectó los problemas reales que sí aparecieron recién con la prueba visual en
el dispositivo. Confirmar lectura de código nunca reemplaza correr la app de verdad
cuando hay forma de hacerlo.

## Tasks

- [x] T1a (S1-S3 primera pasada, S9-resize) — CitasTab.tsx: ensanchar cuadro Fecha a 170px, Hora/Min a 50px cada uno, achicar botón "Solicitar" compartiendo fila con "Buscar disponibilidad". Sin commitear.
- [ ] T1b (S1 ajuste) — REABIERTA: Fecha=170px sigue siendo "muy grande" en el dispositivo real. Reducir (probar ~130px) y regenerar APK para confirmación visual.
- [x] T2 (S4) — AnalogTimePicker.tsx: fix stale-closure bug del PanResponder (capturaba `mode` del primer render para siempre). VERIFICADO visualmente en dispositivo real. Sin commitear.
- [x] T3 (S5-S8 dibujo del anillo) — Anillo de 24 segmentos (icosikaitetrágono). VERIFICADO visualmente: se dibuja correctamente. Sin commitear.
- [x] T3b (S5 bug real) — RESUELTO. Captura del usuario con el Alert de diagnóstico muestra `slots=26`, `business_hours`/`operators_count`/`duration` con datos correctos y los tres `*Err=undefined`: la lectura y el cálculo de disponibilidad funcionan. No se identificó ni fue necesario ningún cambio de backend/RLS adicional para esto.
- [x] T4 (S9-bug backend) — eco-mobile-verify-account: fix de "unknown or inactive user" aplicado Y DESPLEGADO a producción. Pendiente: reintentar "Solicitar" tras el deploy.
- [x] T5 — Verificación de código por subagente independiente (S1-S9 MET por lectura de código); no sustituyó la prueba visual real, que encontró T1b y T3b.
- [x] T6 — Sacado el Alert `DIAG temporal` (éxito y error) y las 3 queries ad-hoc (`business_hours`, `business_operators`, `businesses`) junto con el import de `supabase`, ya no usados en CitasTab.tsx. Agregado banner informativo (`variant="info"`) "El negocio no tiene horarios disponibles para esa fecha." cuando `slots.length === 0` tras una búsqueda exitosa, en vez de dejar el anillo en gris silencioso. `tsc --noEmit` en `@eco/mobile` limpio.
- [x] T1b — Campo Fecha reducido de 170px a 115px (calculado: 170px ≈ 16-18 caracteres → ~8.9px/carácter; 10 caracteres de `DD/MM/YYYY` → ~89px de texto + padding/borde → ~107px, redondeado a 115px). APK regenerado e instalado en el dispositivo físico (`zhuw7xbqtwtg6d45`); confirmado visualmente por el usuario.
- [x] T7 (nueva, S9 raíz real) — "Solicitar" seguía devolviendo `unknown or inactive user` tras el deploy de T4 porque el `remote_user_id` ya estaba cacheado localmente en SQLite (`ingreso.remote_user_id`) desde ANTES del fix de `eco-mobile-verify-account`, y nada en la app lo volvía a pedir (se setea una única vez en `App.tsx::handlePrimerAccesoCompletado`; `syncPending`/`runSync` sólo re-registra si está vacío). Fix: `CitasTab.tsx` ahora mantiene un `userId` local (inicializado del prop `mobileUserId`); en `handleSolicitar`, si `request_appointment_mobile` falla con `'unknown or inactive user'`, se llama a `tryRepairMobileUserId()` (re-autentica con `verifyAccount(ingreso.email, ingreso.password)` ya guardados localmente, actualiza `ingreso.remote_user_id` vía `marcarIngresoSincronizado` y actualiza el estado local) y se reintenta una vez; si la reparación falla (sin credenciales guardadas o cuenta realmente inválida), se muestra un mensaje pidiendo cerrar sesión y volver a ingresar. `delete`/`acceptChange` también usan el `userId` reparado. `mapRequestAppointmentError` deja sin mapear `'unknown or inactive user'` a propósito (comentário agregado) para que `CitasTab` pueda detectarlo antes de traducirlo. `tsc --noEmit` en `@eco/mobile` limpio.

## Infraestructura de prueba descubierta esta sesión

Celular Android físico conectado por USB (`adb`, serial `zhuw7xbqtwtg6d45`, modelo
`25080RABDG`), depuración USB autorizada. `adb exec-out screencap -p` funciona (capturas
reales). `adb shell input tap/keyevent` NO funciona (bloqueado por seguridad del
fabricante). Build siempre `gradlew assembleRelease` + `adb install -r` sobre este
dispositivo (no requiere Metro ni debug build). Proyecto Supabase linkeado:
`jtrrqbnxhxxqjcpizjuy` — deploy de edge functions con
`supabase functions deploy <nombre> --project-ref jtrrqbnxhxxqjcpizjuy --yes`
requiere autorización explícita del usuario (consentimiento de agente, "Confirmation
required... re-running with --yes").

## Log

- L1 (usuario, verbatim): ver Specs S1-S9 arriba.
- L2 (usuario): "el tamaño de los cuadros de texto no han cambiado y ahoora da el error" (tras probar en dispositivo real) — Fecha seguía en 170px (nunca se redujo tras la primera queja), y el error de "Solicitar" era de antes del deploy del edge function.
- L3 (usuario): "ingrese a la configuración hice cambios y guarde. Podrias revisar nuevamente?" — confirma que sí guardó cambios en Config web; descarta que T3b sea por no haber guardado nunca.
- L4 (usuario): "solo existe un negocio" — descarta la hipótesis de negocio duplicado para T3b.
- L5 (usuario): "guardar los cambios realizados hasta el momento para reiniciar luego el trabajo" — sesión pausada acá.
- L6 (usuario, verbatim): "Revisa el app-movil ya que esta dando un problema en la pestaña \"citas\" [captura con el modal DIAG temporal] y resuelvelo. Indicame si requieres que indique el resultado esperado" — retoma la feature pausada; la captura adjunta es la evidencia que resuelve T3b y dispara T6 (ver arriba).
- L7 (agente): work-unit commits en `fix/citas-availability-diag-cleanup` (rama creada porque el trabajo estaba sin commitear en `main`): `51dc792` (T4, edge function, 15 líneas, riesgo item 2 auth) y `dc99ce0` (T2/T3/T3b/T6, UI móvil, 342 líneas). Slice total 442 líneas, levemente por encima de la guía de ~400 — aceptado porque T2/T3 (anillo) y T6 (limpieza de ese mismo flujo) están fuertemente acoplados en los mismos archivos. PR pusheado (push manual, `gh` no disponible en el entorno). T1b: resuelta (Fecha 170→115px, calculado y confirmado por el usuario en dispositivo real).
- L8 (usuario): "el boton 'solicitar' sigue sin estar operativo. Aun presenta el mensaje 'unknown or inactive user' al presionarlo" — dispara T7 (ver abajo): el deploy de T4 corrige qué id devuelve el login de acá en adelante, pero no repara un `remote_user_id` ya cacheado localmente en SQLite desde antes del deploy (se setea una sola vez en `App.tsx::handlePrimerAccesoCompletado` y nunca se refresca). El usuario eligió "destrabar + arreglo real" (no solo `adb shell pm clear`).
- L9 (agente): T7 commiteado como `1d5528c` en `fix/citas-availability-diag-cleanup` (53 líneas). Slice acumulado de la rama: 500 líneas en 3 commits desde `origin/main`, por encima de la guía de ~400 — cada commit sigue siendo una unidad revisable propia (T4 solo, T2/T3/T3b/T6 juntos por acoplamiento de archivo, T7 solo); se evaluará al momento de publicar si el PR necesita dividirse. APK con el fix instalado y probado por el usuario (confirmación implícita: pasó al siguiente pedido sin reportar error).
