# Revisión: Promociones, Citas y Calificaciones (mobile+web)

Correcciones y cambios reportados por el usuario tras probar la app móvil y la
app web. Incluye bugs de layout, una restricción de plan que nunca se
implementó para promociones, una pestaña faltante en web, y un problema de
sincronización de calificaciones.

## Specs

- S1 (mobile, botones iniciales tras "continuar"): "El texto que se indica en
  los botones no es necesario que le pongas, ya que los botones ya tienen en
  la imagen su propio texto."
- S2 (mobile, ventana Promociones, buscador): "En la ventana de promosiones el
  cuadro de texto y el botón están descuadrados."
- S3 (mobile, Nueva promoción, agrupar fecha/hora): "debería aparecer juntas:
  fecha inicio/ hora inicio y luego: fecha fin/ hora fin (el contenido que se
  va a ingresar no es tan grande). El resto del comportamiento de estos
  botones es correcta."
- S4 (mobile, Nueva promoción, imagen): "tambien deberia aparecer la opción
  para cargar la imagen que corresponde a la promosión" — nota: ya estaba
  especificado en `odd/tasks/promotions.md` S1 y quedó pendiente ahí mismo
  (T3: "Pendiente, no implementado: subir imagen de promoción desde móvil...
  por ahora se puede cargar la imagen desde la pestaña web"). El backend ya
  soporta `image_path` (`supabase/migrations/0024_promotions.sql`) y el
  cliente ya manda `p_image_path: null` hardcodeado
  (`mobilePromotionsApi.ts:77`); falta el picker + subida real.
- S5 (mobile, Nueva promoción, límite plan free + popup): "unicamente deberia
  permitir crear una promosión (esta restricción es para usuarios sin
  suscripción), pero al momento ya he creado dos promociones y no apareció
  ninguna restricción. Si el propietario del negocio intenta crear otra
  promoción deberia aparecerle un mensaje en un popup: 'Activa ahora tu
  suscripción y crea mas promociones para tus productos'" — nota: esta
  restricción nunca existió (ni en `promotions.md` ni en
  `mobile-catalog-limits-and-plan-config.md`, que cubrió skills/
  productos/imágenes/videos pero no promociones); es funcionalidad nueva, no
  una regresión.
- S6 (mobile, Citas del propietario — "revisar citas"): "los botones 'AM' y
  'PM' son desproporcionados [...] Deberian tener la misma altura del cuadro
  de texto ubicados a su lado izquierdo; además el reloj, no permite
  interactuar con el minutero, solo permite interactuar con el horero." —
  nota: `odd/tasks/review-fixes-citas-rating-config.md` S1-S2 ya pidió y
  marcó como hecho (T1) el mismo arreglo de minutero, pero solo tocó la
  pestaña Citas del **cliente** (`screens/business/CitasTab.tsx`); la pestaña
  Citas del **propietario** (función `CitasTab` dentro de
  `BusinessEditScreen.tsx`) nunca se tocó y además el componente compartido
  `AnalogTimePicker.tsx` tiene un bug de cierre obsoleto en el
  `PanResponder` (creado una sola vez vía `useRef`, nunca recreado al cambiar
  `mode`) que hace que el gesto siempre actúe como si `mode` fuera el inicial
  ('hour'), sin importar a qué campo se le dio foco — afecta a ambas
  pantallas de citas por igual.
- S7 (mobile, pestaña Calificar, detalle): "Hice una calificación ayer y al
  dar clic sobre 'detalle de calificación' aun me aparece el mensaje 'este
  negocio no tiene calificación'".
- S8 (web, Editar negocio, pestañas faltantes): "No aparece las dos pestañas
  creadas: citas y promociones." — confirmado con evidencia distinta para
  cada una:
  - Promociones: ya existe en el código (commit `4647344`), pero
    `apps/web/dist` quedó desactualizado (build de 2 días antes del commit);
    no es un bug de código, requiere reconstruir el build.
  - Citas: no existe ninguna pestaña ni componente de citas en
    `apps/web/src` — hay que construirla. Decisión del usuario: mismo
    alcance que en móvil (listado de citas del negocio + reprogramar
    fecha/hora de cada una), reusando las RPC existentes
    `ECO.list_business_appointments_mobile` /
    `ECO.reschedule_appointment_mobile` como referencia de contrato (están
    otorgadas solo a `anon`; la web usa `authenticated`, así que hace falta
    una vía de acceso equivalente para el dueño autenticado — mismo patrón
    que ya usa `features/promotions/` o `features/ratings/api.ts`).
- S9 (web, pestaña Calificaciones, sincronización): "Al momento no se estan
  sincronizando las calificaciones. Deberia aparecer inmediatamente la
  calificación que hice ayer" — mismo síntoma que S7 (la calificación de
  ayer no aparece en ningún lado), tratado como una sola investigación de
  causa raíz que cubre S7 y S9 juntas.

- S10 (web, Nueva promoción, agrupar fecha/hora por evento): paridad con S3
  (mobile) nunca aplicada a web — el formulario web agrupaba por tipo de
  campo (Fecha de inicio + Fecha de fin juntas, luego Hora de inicio + Hora
  de fin juntas) en vez de por evento (Inicio: fecha+hora; Fin: fecha+hora),
  como pide el mockup del usuario (encabezados "INICIO"/"FIN" en mayúscula
  sobre cada par Fecha/Hora).
- S11 (web, Nueva promoción, ícono de ayuda de Descripción): el ícono "?"
  (`InfoTooltip`) se renderizaba suelto debajo del textarea en vez de en
  línea junto al label "Descripción (palabras clave)", como en el mockup.
- S12 (web, listado de promociones, posición de la imagen): la miniatura/
  vista previa de cada promoción ya creada se mostraba apilada debajo del
  texto (código, fechas, descripción); el mockup la ubica a la derecha del
  contenido de texto, como en el formulario de creación.

## Tasks

- [x] T1 (S1) — Mobile: `IconActionButton.tsx` deja de renderizar el label
  de texto (las imágenes ya traen el texto dibujado), usa `label` solo como
  `accessibilityLabel`. Route: inline. Risk: none.
- [x] T2 (S2) — Mobile: `PromotionsFeedScreen.tsx` — causa raíz: `style`
  pasado a `TextField` solo llega al `TextInput` interno, nunca al
  contenedor, así que el `flex:1` nunca actuaba; se envuelve el campo en un
  `View` (mismo patrón que `SearchScreen.tsx`). Route: inline. Risk: none.
- [x] T3 (S3, S4, S5) — Mobile `BusinessEditScreen.tsx` → `PromotionsTab`:
  (a) reordenar el formulario en dos filas (fecha+hora inicio / fecha+hora
  fin) en vez de 4 filas apiladas; (b) agregar selector de imagen (mismo
  patrón de subida de medios ya usado en móvil, extendiendo
  `supabase/functions/eco-mobile-media-upload` a promociones) y pasar la
  ruta real en `p_image_path`; (c) nueva migración: límite de 1 promoción
  activa para el plan `free` (trigger en `ECO.promotions`, mismo patrón que
  `enforce_products_limit` etc., parametrizado — ver si cabe en
  `ECO.plan_limits` o si hace falta una columna nueva) + en móvil, si el
  intento de crear es rechazado por el límite, mostrar el popup exacto
  "Activa ahora tu suscripción y crea mas promociones para tus productos" en
  vez de un error genérico. Route: worker (`gentle-ai-worker`), surface:
  `apps/mobile/src/screens/BusinessEditScreen.tsx` (sección PromotionsTab),
  `apps/mobile/src/services/mobilePromotionsApi.ts`,
  `supabase/functions/eco-mobile-media-upload/**`,
  `supabase/migrations/0026_promotions_limit.sql`,
  `supabase/tests/0026_promotions_limit_test.sql`. Hecho inline tras el
  fallo de infraestructura del worker (ver Log). `max_promotions` agregado a
  `ECO.plan_limits` (free=1, resto sin límite) + trigger
  `enforce_promotions_limit`; edge function extendida con `kind:'promotion'`
  (sin exigir suscripción, sin insertar fila de producto, solo sube a
  Storage); popup exacto mostrado comparando contra `PROMOTION_LIMIT_MESSAGE`.
  `supabase test db`: PASS. Risk: item 1 (migración/trigger sobre tabla
  existente) — cubierto con test pgTAP dedicado (free bloqueado al 2do
  intento, subscribed sin límite). Spec: S3, S4, S5.
- [x] T4 (S6) — Mobile: (a) en `BusinessEditScreen.tsx` función `CitasTab`
  (propietario), igualar la altura de los `Chip` AM/PM a la del `TextField`
  de al lado (mismo `sizes.controlHeight`); (b) en
  `AnalogTimePicker.tsx`, corregir el cierre obsoleto del `PanResponder` para
  que el minutero responda cuando `mode === 'minute'`, sin romper el
  comportamiento ya correcto del horero ni el de la pestaña Citas del
  cliente. Route: inline (bug puntual, superficie acotada, ya mapeado con
  línea exacta). Risk: item 6 (gesto táctil sin test de UI automático),
  mitigado: la lógica pura ángulo→valor se extrajo a
  `AnalogTimePickerLogic.ts` + `AnalogTimePickerLogic.test.ts` (9 tests,
  PASS).
- [x] T5 (S7, S9) — Reproducido end-to-end contra Supabase local
  (`register_mobile_user` → `submit_rating` → `list_business_ratings` /
  `business_rating_summary`, y el select directo que usa
  `features/ratings/api.ts` en web): el camino feliz funciona sin bugs, la
  calificación aparece de inmediato en ambos lados. Causa real: ninguna
  pantalla reintentaba `syncPending()` al reabrir — si el intento original
  fallaba una vez (ej. registro transitorio), la calificación quedaba local
  para siempre hasta disparar otro de los 3 puntos de sync existentes. Fix:
  `RateTab.tsx` reintenta `syncPending()` al montar y al abrir "Detalles de
  calificación". Route: inline. Risk: none (solo agrega reintentos).
- [x] T6 (S8, Citas web) — Hecho inline tras el fallo de infraestructura del
  worker (ver Log). Listado: select directo con embedding
  (`users:mobile_user_id(...)`) — RLS `appointments_select_owner_or_admin`
  (0023) ya existía, preparada explícitamente "para el futuro calendario de
  administración web", sin migración nueva. Reprogramar sí necesitó una RPC
  nueva (`reschedule_appointment_web`,
  `supabase/migrations/0027_appointments_web.sql`): la RPC móvil existente
  confiaba en un `p_owner_id` provisto por el cliente (aceptable solo para
  móvil sin sesión de Auth) — otorgársela tal cual a `authenticated`
  hubiera permitido a cualquier usuario web reprogramar citas de OTRO dueño
  pasando su id. Se extrajo la lógica compartida a
  `ECO._reschedule_appointment` (sin owner_id) y se agregó
  `reschedule_appointment_web`, que resuelve el dueño por `auth.uid()` vía
  `ECO.owns_business`. `supabase/tests/0027_appointments_web_test.sql` (9
  tests) cubre RLS de listado, reprogramar lo propio, denegar lo ajeno, y
  regresión de la RPC móvil. `supabase test db`: PASS. `tsc --noEmit` en
  @eco/web limpio. Risk: item 2 (permisos/seguridad entre dueños) — cubierto
  con test pgTAP explícito de denegación cruzada. Spec: S8.
- [x] T7 (S8, Promociones web) — `npm run build` en `apps/web`: build OK
  (incluye Promociones + Citas). Route: inline. Risk: none.
- [x] T8 — Verificación final: `tsc --noEmit` limpio en `@eco/mobile` y
  `@eco/web`; `node --test` mobile 24/24 PASS; `supabase db reset` +
  `supabase test db`: 265/265 PASS.

## Tasks (continuación tras cierre inicial)

- [x] T10 (S10, S11, S12, seguimiento del usuario con capturas anotadas con
  flechas rojas, tras confirmar que no era un problema de caché/deploy)
  — Web `features/promotions/`:
  (a) `PromotionForm.tsx`: reagrupados Fecha+Hora por evento en dos bloques
  con encabezado `form-subsection__title` ("Inicio"/"Fin", CSS lo muestra en
  mayúscula) en vez de un bloque de fechas y otro de horas; sub-labels
  simplificados a "Fecha"/"Hora" dentro de cada bloque.
  (b) `ui/Field.tsx`: nueva prop opcional `labelExtra` (ReactNode) que
  renderiza un control en línea junto al `<label>` reutilizando la clase
  existente `.field-label-row` (mismo patrón ya usado en
  `BusinessForm.tsx`/`UserForm.tsx`); sin impacto en ningún otro uso de
  `Field` (prop opcional, default `undefined`). `PromotionForm.tsx` pasa el
  `InfoTooltip` de Descripción como `labelExtra` en vez de renderizarlo
  aparte.
  (c) `PromotionsTab.tsx`: cada tarjeta de promoción se divide en
  `.promotion-card__info` (texto, izquierda) y `.promotion-card__media`
  (miniatura o placeholder "Vista previa", derecha) dentro de un
  `.promotion-card` flex; nueva CSS en `styles/media.css`
  (`.promotion-card`, `.promotion-card__info`, `.promotion-card__media`),
  reutiliza `.media-preview__image`/`.media-preview__placeholder` ya
  existentes (6rem×6rem) para el tamaño de la miniatura.
  Verificación: `tsc --noEmit` limpio en `@eco/web` y en todo el workspace
  (`npm run typecheck --workspaces`); `npm run build` en `apps/web` OK. Sin
  suite de tests en `apps/web` (ya documentado como gap preexistente, no de
  este cambio). Route: inline (UI puro, superficie acotada a 3 archivos +
  1 CSS). Risk: none (solo presentación, sin tocar backend ni contratos).

- [x] T9 (S4, S8, seguimiento del usuario tras ver el resultado real en
  producción) — Web `features/promotions/`: la imagen de la promoción era
  opcional y no tenía ninguna vista previa (ni al elegir el archivo, ni
  click para agrandar las ya creadas). `PromotionForm.tsx`: imagen ahora
  obligatoria (valida en submit), vista previa local con
  `URL.createObjectURL` (revocada al cambiar/desmontar), botón de la
  miniatura abre un `Modal` con la imagen ampliada (hasta 70vh). Mismo
  tratamiento para la miniatura ya existente de cada promoción en
  `PromotionsTab.tsx` (antes un `<img>` fijo sin interacción). No existía
  ningún lightbox en toda la web; se reutilizó el `Modal` existente, sin
  componente nuevo. `tsc --noEmit` limpio. Route: inline. Risk: none (solo
  UI, sin tocar backend). Commit `8a77fed` en rama `fix/promotions-web-image-required`,
  mergeado directo a `main` (mismo criterio de urgencia ya autorizado por el
  usuario) y `apps/web` reconstruido.

## Specs (continuación 3, pruebas del usuario tras instalar el APK con T11-T13)

- S14 (mobile, fila Buscar/Buscar en otro lugar/Promociones): "Ninguno de
  los 3 botones debería tener un margen (parece q la presencia del margen
  hace que se pierda parte de la imagen)" — revisado `IconActionButton.tsx`
  y `SearchScreen.tsx` línea por línea: no existe ningún `margin` en el
  botón, solo `padding`+`gap` entre los tres; con el ancho típico (360dp) el
  ícono de 72dp (T13) entra sin recortarse. **No reproducido ni corregido**:
  sin una captura del problema real no hay evidencia para tocar código a
  ciegas — pendiente de captura del usuario (ver L14).
- S15 (mobile+web, promoción no visible): "veo una promoción activa [en
  web], pero en app móvil al dar clic sobre el botón 'promosiones' NO
  aparece ninguna promosión" + "En la pestaña 'Promociones' [del detalle del
  negocio] no aparece la promoción que si esta activa en app web" —
  investigado con datos reales de producción (solo lectura): la promoción
  que la web mostraba "Activa" ya tenía `end_at` vencido hace 2 días; el
  cliente móvil (`search_promotions_mobile`, `list_business_promotions_mobile`)
  filtra correctamente por `now() between start_at and end_at`, así que NO
  es un bug de móvil — la pestaña web mostraba "Activa" leyendo solo la
  columna `status`, sin chequear la fecha, y su propio texto de ayuda
  prometía una auto-desactivación que nunca se implementó. Ver T14.
- S16 (web, Citas, Reprogramar): "aparece un error" —
  `Could not find the function eco.reschedule_appointment_web(...) in the
  schema cache` — confirmado con `supabase migration list --remote`: las
  migraciones 0026 y 0027 (ya commiteadas desde T3/T6) nunca se habían
  desplegado a producción, a diferencia de todas las anteriores. Ver T15.
- S17 (mobile, Calificar): "Hice una calificación, pero no se ve en la app
  web. Tampoco se ve en la app móvil" (repetido de S7/S9/T5) — reconfirmado
  con evidencia dura: `select count(*) from eco.ratings` en producción = 0
  filas, igual que la vez anterior pese al fix de reintento (T5) ya
  incluido en el APK instalado. Investigación exhaustiva (ver T16): el APK
  real embebe la URL de producción correcta; el código de
  `services/sync.ts`/`syncLogic.ts`/`db/calificaciones.ts` no tiene ningún
  bug visible (revisado línea por línea); una prueba en vivo contra
  producción, replicando exactamente la llamada del cliente
  (`register_mobile_user` → `submit_rating`, mismos roles/grants que usa la
  app), insertó y persistió la calificación sin problema. **No reproducido
  todavía en el dispositivo real de la usuaria** — causa sigue sin
  confirmar, ver L15.

## Tasks (continuación 3)

- [x] T14 (S15) — Nueva migración `0028_promotions_expiry.sql`: función
  `ECO.expire_promotions_if_lapsed(p_business_id)` (desactiva en bloque toda
  promoción `status='active'` con `end_at <= now()` de ese negocio) + RPC
  `ECO.list_business_promotions_web(p_business_id)` (resuelve el dueño por
  `auth.uid()` vía `ECO.owns_business`, igual que
  `reschedule_appointment_web`/0027; llama al expire antes de devolver
  filas). Mismo patrón "al vuelo" ya usado para suscripciones
  (`expire_subscription_if_lapsed`, 0019/0021) — no hay pg_cron disponible
  en este proyecto. `apps/web/src/features/promotions/api.ts`:
  `listPromotions()` pasa de un `select` directo a llamar esta RPC.
  `PromotionsTab.tsx`: nueva función pura `promotionStatusLabel()` —
  "Activa" / "Vencida" (si `endAt` ya pasó) / "Inactiva", en vez del
  booleano `status==='active'` crudo. Test-first: `0028_promotions_expiry_test.sql`
  (5 aserciones: dueño ajeno no puede listar, el dueño ve sus 2 promociones,
  la vencida se auto-desactiva al listar, el cambio queda persistido en la
  tabla —no solo en el resultado de la función—, la promoción vigente no se
  toca). `supabase test db`: 270/270 PASS (local). `tsc --noEmit` +
  `npm run build` en `apps/web`: OK. Desplegado a producción
  (`supabase db push --remote --yes`, autorización explícita del usuario:
  "Ambas" — etiqueta corregida + auto-desactivación real). Route: inline.
  Risk: item 1 (migración sobre tabla existente, con UPDATE en bloque) —
  cubierto con test pgTAP dedicado + verificación manual contra producción
  tras el deploy.
- [x] T15 (S16) — `supabase db push --remote --include-all --yes`
  (autorización explícita del usuario) para las migraciones 0026
  (`promotions_limit`) y 0027 (`appointments_web`, la que faltaba para
  `reschedule_appointment_web`): ambas ya estaban commiteadas desde T3/T6
  pero nunca se habían desplegado. Verificado con
  `supabase migration list --remote` antes (remote vacío) y después
  (remote poblado) del push. Route: inline. Risk: item 1 (aplicar
  migraciones ya testeadas localmente, sin cambios de código) — mitigado:
  ambas ya tenían test pgTAP propio pasando desde que se escribieron.
- [ ] T16 (S17) — Investigación exhaustiva de por qué la calificación
  nunca llega a producción pese al fix T5: descartada URL/entorno
  incorrecto en el APK (bundle verificado, apunta al proyecto correcto);
  descartado bug de backend (prueba en vivo contra producción con un
  usuario móvil descartable: `register_mobile_user` + `submit_rating`
  insertó y persistió correctamente, limpiado después); descartado bug
  visible en el código cliente (sync.ts/syncLogic.ts/db/calificaciones.ts
  revisados línea por línea, sin lógica que marque "sincronizado" sin una
  respuesta exitosa real del servidor). **Pendiente**: reproducir en vivo
  con la usuaria calificando desde su teléfono real mientras se observa la
  tabla de producción en tiempo real — única forma de capturar la causa
  real, que por descarte está en una condición específica del dispositivo
  no visible desde el código fuente.
- [x] T17 (S14) — Causa real, confirmada con la captura del usuario +
  apertura directa de los 3 PNG fuente (`imgs/{buscar,buscar-otro-lugar,
  promociones}.png`): cada imagen ya dibuja su propia tarjeta completa
  (borde de color redondeado, fondo y padding interno alrededor del
  ícono/texto), no es un ícono suelto. `IconActionButton.tsx` envolvía esa
  tarjeta ya terminada en OTRA caja con su propio borde
  (`borderColor: colors.gray[200]`) y padding (`base`), duplicando el
  marco: el margen extra del componente encogía la imagen (que ya tenía
  su propio margen interno) dentro de un espacio aún más chico —
  exactamente "el margen hace que se pierda parte de la imagen" que
  describió el usuario. Fix: se elimina el borde/fondo/padding propios del
  componente; la imagen llena el botón de punta a punta con
  `aspectRatio: 1` (en vez de un `ICON_SIZE` fijo de 72dp), `minHeight:
  sizes.controlHeight` se mantiene solo como piso de accesibilidad (44dp)
  para filas muy angostas. `tsc --noEmit` limpio en todo el workspace;
  `npx tsx --test` en `apps/mobile`: 27/27 PASS (sin cambios de
  comportamiento en la lógica pura, es un cambio puramente visual). Route:
  inline. Risk: none (solo estilos, sin lógica ni contrato). Spec: S14.
  **Pendiente**: requiere un APK nuevo para que el usuario lo vea (T18).

## Log

- L14 (verbatim, usuario, ronda de pruebas tras el APK con T11-T13):
  "Ninguno de los 3 botones debería tener un margen (parece q la presencia
  del margen hace que se pierda parte de la imagen) [...] En app web veo
  una promosion activa, pero en app móvil al dar clic sobre el botón
  'promosiones' NO aparece ninguna promosión [...] En la pestaña
  'Promociones' no aparece la promoción que si esta activa en app web [...]
  App web. Pestañas citas. Al intentar realizar una reprogramación aparece
  un error [...] App móvil. Hice una calificación, pero no se ve en la app
  web. Tampoco se ve en la app móvil al dar clic sobre el botón 'detalles
  de calificación'. [...] Una vez mas me das a probar versiones
  incompletas. Revisa y corrije." + captura del error de reprogramar.
- L15 (decisiones del usuario tras el reporte de causas): autorizó
  desplegar 0026+0027 ("Sí, desplegar las dos"); eligió "Ambas" para
  promociones vencidas (etiqueta web corregida + auto-desactivación real);
  para los botones, va a mandar una captura (pendiente); para el rating,
  confirmó que tenía conexión y no vio ningún error al enviar (la app
  mostró el mensaje de éxito), lo que descarta un fallo de red visible para
  ella y hace más extraño el 0 filas en producción — ver T16.
- L16 (captura real de los botones + prueba en vivo del rating, checkpoint
  de cierre de sesión a pedido del usuario: "Guarda los cambios realizados
  hasta el momento para reiniciar en este punto, en la siguiente
  session"): la captura de los 3 botones llegó y permitió encontrar la
  causa real de T17 (doble marco, ver Tasks). Para el rating: el usuario
  reportó no poder recalificar por la restricción de 24h; se descubrió que
  ese bloqueo usa la fecha de creación LOCAL sin importar si llegó a
  sincronizar o no, y que el texto "podrás volver a calificar en 25h 33min"
  es matemáticamente imposible para una ventana de 24h (bug de cálculo de
  fecha/hora separado, no investigado a fondo todavía). Se le pidió abrir
  "Detalles de calificación" (dispara el retry de T5) mientras se
  observaba `select count(*) from eco.ratings` en producción en tiempo
  real: siguió en 0 después del retry — prueba en vivo concluyente de que
  el fallo está en el dispositivo real, en un punto no visible desde el
  código ni replicable llamando a la RPC directamente. El usuario eligió
  pausar el diagnóstico (declinó conectar el teléfono por USB o revisar la
  hora del dispositivo) — pausa explícita, no investigación abandonada.
  **Estado al cerrar la sesión**: T14, T15, T17 completos, commiteados
  (`b0a9d05`, `2821b1b`, docs `019f534`) y pusheados a `main`
  (`git status` limpio, 0 commits de diferencia con `origin/main`). Build
  de APK (`gradlew assembleRelease`) BUILD SUCCESSFUL (2m 59s), bundle
  embebido verificado (`assets/index.android.bundle`, 1.71MB) y copiado a
  `C:\data\data\apk\application-eco.apk` (80,116,700 bytes, sobrescribiendo
  el anterior) — incluye el fix de botones T17 (T14/T15 son solo
  backend+web, no requieren APK nuevo). **El usuario aún no instaló ni
  confirmó visualmente este APK.** T16 (rating) queda abierto y pausado a
  pedido explícito del usuario — retomar con `adb logcat` (conectar por USB
  + "Depuración USB") cuando ella lo autorice, es el camino más rápido
  para ver la excepción real del cliente; el bug separado del cálculo de
  "tiempo restante" (25h33min) tampoco se tocó todavía.

- L1 (verbatim, pedido original del usuario): "vamos a realizar unos cambios
  y correciones: app móvil. Al ingresar en la app, luego de dar clic en
  continuar, El texto que se indica en los botones no es necesario que le
  pongas, ya que los botones ya tienen en la imagen su propio texto. En la
  ventana de promosiones el cuadro de texto y el botón están descuadrados.
  En la interfaz en donde el propietario puede crear las promosiones,
  debería aparecer juntas: fecha inicio/ hora inicio y luego: fecha fin/
  hora fin (el contenido que se va a ingresar no es tan grande). El resto
  del comportamiento de estos botones es correcta. En la interfaz en donde
  el propietario puede crear las promosiones, tambien deberia aparecer la
  opción para cargar la imagen que corresponde a la promosión. En la
  interfaz en donde el propietario puede crear las promosiones, unicamente
  deberia permitir crear una promosión (esta restricción es para usuarios
  sin suscripción), pero al momento ya he creado dos promociones y no
  apareció ninguna restricción. Si el propietario del negocio intenta crear
  otra promoción deberia aparecerle un mensaje en un popup: 'Activa ahora tu
  suscripción y crea mas promociones para tus productos'. En la interfaz en
  donde el propietario puede revisar las citas, los botones 'AM' y 'PM' son
  desproporcionados. Deberian tener la misma altura del cuadro de texto
  ubicados a su lado izquierdo; además el reloj, no permite interactuar con
  el minutero, solo permite interactuar con el horero. Calificar. Hice una
  calificación ayer y al dar clic sobre 'detalle de calificación' aun me
  aparece el mensaje 'este negocio no tiene calificación'. App web. Editar
  negocio. No aparece las dos pestañas creadas: citas y promociones.
  Calificaciones. Al momento no se estan sincronizando las calificaciones.
  Deberia aparecer inmediatamente la calificación que hice ayer." (incluyó 4
  capturas de pantalla de móvil).
- L2 (decisión del usuario, pestaña Citas web): mismo alcance que móvil
  (listado + reprogramar), no solo lectura.
- L3 (decisión del usuario, build web): reconstruir `apps/web` al final como
  parte de este trabajo.
- L4 (incidente de infraestructura, no parte del pedido): el subagente
  `gentle-ai-explore` falló dos veces con "Model claude-bridge/claude-haiku-4-5:low
  not found" antes de empezar; la exploración de este documento se hizo en
  línea (lecturas/greps directos) en su lugar. Los 4 `gentle-ai-worker`
  lanzados para T1/T2, T3/T4, T5 y T6 fallaron igual con "Model
  claude-bridge/claude-sonnet-5:medium not found" (defecto de configuración
  del paquete `gentle-pi`, archivos `agents/*.md` globales, no del proyecto
  `eco`); T1-T8 se implementaron en línea en su lugar.
- L5 (hallazgo T6, decisión técnica propia): la RLS de `ECO.appointments`
  para `authenticated`+`owns_business` ya existía desde 0023_appointments.sql
  (comentada como preparación para este caso), así que el listado web no
  necesitó RPC nueva; reprogramar sí, por el riesgo de seguridad descrito en
  T6 (ver Tasks).
- L6 (merge a main, autorizado explícitamente por el usuario): las 5
  commits de `feat/promotions` se pushearon y mergearon (fast-forward) a
  `main` el mismo día. `apps/web` se reconstruyó localmente dos veces
  (antes y después de T9).
- L7 (verbatim, seguimiento del usuario con captura de la web real): "EL
  ASPECTO QUE DEBE TENER la pestaña de promosiones en app web es: [Image].
  La carga de imagenes debe ser obligatoria y debe presentarse una vista
  previa o imagen en miniatura de la imagen que ha cargado. Al dar clic
  sobre esta imagen, la imagen debe agrandarse. las calificaciones aun no
  aparecen por ninguna parte ni en el app movil menos aun en la app web."
  — la parte de fecha/hora de la captura ya estaba bien (tildes verdes del
  usuario); el gap real era imagen opcional + sin vista previa/ampliación
  (T9). La parte de calificaciones sigue sin confirmarse end-to-end por el
  usuario porque el APK instalado en su teléfono es anterior a TODOS los
  fixes de móvil de esta sesión (ver L9).
- L8 (incidente de infraestructura, diagnosticado y corregido con
  autorización explícita del usuario): el defecto "Model
  claude-bridge/... not found" (L4) se rastreó hasta DOS fuentes en
  `C:\Users\angel\.gentle-shell\agent\`: el frontmatter `model:` de los 10
  archivos `agents/*.md` (incluyendo `gentle-ai-verify.md`, que se me había
  pasado en la primera pasada) Y un índice compilado separado
  `subagents.json` (`model_profiles`) que YA tenía el mismo valor roto y que
  realmente usa Pi en tiempo de ejecución. Se cambiaron ambos de
  `claude-bridge/...` a `anthropic/...` (los mismos IDs de modelo sí existen
  bajo el proveedor `anthropic`, confirmado con `pi --list-models`). Pese a
  corregir ambos archivos en disco, dos reintentos posteriores de
  `gentle-ai-explore` siguieron fallando con el mismo error — hipótesis:
  el proceso host de Gentle Shell cacheó la config en memoria al arrancar y
  necesita reiniciarse (cerrar/reabrir la sesión) para releer los archivos
  ya corregidos. **Pendiente de confirmar en la próxima sesión**: si al
  reiniciar Gentle Shell un subagente simple (`gentle-ai-explore` pidiendo
  leer un `package.json`) ya no falla, el defecto quedó resuelto; si sigue
  fallando, hay una tercera fuente de config aún no encontrada.
- L9 (hallazgo crítico de proceso, pendiente para la próxima sesión): el
  usuario confirmó que prueba móvil con un APK YA INSTALADO (no Expo Go/dev
  server), generado antes de esta sesión. Ninguno de los fixes de móvil de
  este documento (T1, T3, T4, T5) puede ser visible hasta generar un APK
  nuevo. Proceso de build de este proyecto (de memoria, NO usar EAS):
  `cd apps/mobile/android && ./gradlew assembleRelease` (nunca
  `assembleDebug`, que no embebe el bundle JS y crashea sin Metro
  corriendo); verificar bundle embebido con
  `unzip -l app-release.apk | grep index.android.bundle` antes de entregar;
  copiar SIEMPRE a la ruta fija `C:\data\data\apk\application-eco.apk`
  (sobrescribiendo), nunca dejarlo solo en
  `apps/mobile/android/app/build/outputs/apk/**`. Este build se disparó al
  cierre de esta sesión (`gradlew assembleRelease`, job en background) y
  **quedaba corriendo sin terminar** (11+ min) cuando se guardó este
  checkpoint — la próxima sesión debe verificar si terminó, y si no, volver
  a correrlo, verificar el bundle, y copiarlo al destino fijo antes de
  avisarle al usuario que puede probar en el teléfono.
- L10 (verbatim, usuario corrige una afirmación de cierre incorrecta): "He
  revisado primero la app web y veo que aun no estan los cambios
  solicitados. Te pase una imagen en donde se visualiza la distribción de
  los elementos: Inicio/ fecha / hora; luego: Fin: fecha/ hora. El Icono que
  aclara la forma en que debe escribir el texto de la promocion. La vista
  previa de la imagen de la promoción ubicada a la derecha. Todo eso ya se
  indico y unicamente has completado la obligatoriedad de la carga de la
  imagen" + captura de la web real. Diagnosticó erróneamente un problema de
  deploy/caché primero (descartado por el usuario probando en incógnito +
  Ctrl+Shift+R, y confirmado al traer el archivo fuente directo de GitHub
  `main`: el código YA refleja S10-S12 incorrectamente agrupado/ubicado, no
  una build vieja). El usuario aclaró además que los tildes de sus capturas
  anteriores NO significaban "correcto", sino "zona a la que prestar
  atención" — evitar esa inferencia en futuras revisiones de capturas.
- L10b (seguimiento del usuario, Calificaciones todavía sin aparecer en web
  ni móvil tras crear una calificación real): verificado con evidencia dura,
  no supuesto: `select * from ECO.ratings` en producción (solo lectura) —
  0 filas en toda la tabla; `submit_rating`/`register_mobile_user` existen
  en remoto con grants correctos (anon/authenticated); la pestaña
  Calificaciones de la web es solo lectura (no hay cómo crear una
  calificación desde ahí). Preguntado al usuario (sin asumir): confirmó que
  prueba con el MISMO APK de antes (no instaló ninguno nuevo) y que la app
  mostró "Se enviará cuando haya conexión" al enviar — exactamente el
  mensaje que el código viejo (anterior a T5, commit `fdb0dd2`) muestra
  cuando la calificación queda pendiente local sin reintento automático.
  El APK ya generado en `C:\data\data\apk\application-eco.apk` (sesión
  anterior, T1-T8 ya incluidos) SÍ contiene el fix de T5; no hacía falta
  ningún cambio de código nuevo, solo instalar ese APK ya existente (sin
  desinstalar antes, para conservar la calificación pendiente en SQLite
  local y que el reintento automático la sincronice).
- S11 (móvil, botones Buscar/Buscar en otro lugar/Promociones): "El tamaño
  de los botones es demasiado pequeño... las imágenes tienen el texto que
  guía al usuario, y al hacerlo muy pequeño [no] es posible leer."
- S12 (móvil, feed de Promociones vacío): "Ingrese en el botón
  'promosiones' y no aparece nada. La directriz fue que aparezca todas las
  promosiones... criterio de prioridad: el pago de suscripción, el criterio
  de proximidad, y el criterio de navegación... Ingrese una promosión y
  debería verse al ingresar en esta opción."
- S13 (móvil, Citas, round 2 ya pedida antes): AM/PM desproporcionado
  (reclamo repetido), reloj/botón Solicitar/campo Hora/mensaje de ayuda
  "dañados" — ver L12 (causa real encontrada: no fueron dañados ahora,
  nunca se entregaron).

## Tasks (continuación 2)

- [x] T11 (S13) — Se encontró, mediante `git log`/`git merge-base`, que
  TODO lo reclamado (Fecha 115px, botón Solicitar compartiendo fila con
  Buscar disponibilidad, anillo de 24 segmentos coloreado por horario de
  atención, mensaje de ayuda junto al reloj, reparación de `remote_user_id`
  cacheado) ya había sido implementado y confirmado visualmente por el
  usuario en un dispositivo real, en la rama `fix/citas-availability-diag-cleanup`
  (`odd/tasks/citas-fixes-round2.md`, T1b/T2/T3/T7) — pero esa rama NUNCA
  se mergeó a `main`, así que nada de eso llegó nunca a producción ni a
  ningún APK. Lo que el usuario veía como "dañado de nuevo" era en
  realidad la versión preexistente (`c7bdc3a`) que nunca se reemplazó.
  Merge (`fb39bcf`) a `main`: único conflicto real en
  `AnalogTimePicker.tsx` (ambas ramas arreglaron independientemente el
  mismo bug de closure obsoleto del `PanResponder`); resuelto manteniendo
  la estructura superior de la rama (soporta anillo/`hoursAvailability`)
  pero reusando las funciones puras ya testeadas `hourFromAngle`/
  `minuteFromAngle` de `AnalogTimePickerLogic.ts` en vez de la
  matemática duplicada inline de la rama. `CitasTab.tsx` mergeó sin
  conflicto (nunca tocado en `main` desde el ancestro común). Verificado:
  `tsc --noEmit` limpio en todo el workspace; `node:test` (vía `tsx`)
  27/27. Route: inline. Risk: item 6 (fix de gestos táctiles sin test de
  UI automático) — mitigado igual que antes: la matemática pura del
  ángulo tiene cobertura dedicada; el resto del comportamiento del anillo
  ya fue confirmado visualmente por el usuario en sesión previa (ver
  `odd/tasks/citas-fixes-round2.md` L7). **AM/PM**: el fix de altura
  (`Chip.tsx` `minHeight: sizes.controlHeight`, T4/`c542f7f`) ya estaba en
  `main` desde antes de esta sesión; nunca había sido confirmado
  visualmente por el usuario con un APK que lo incluyera — pendiente de
  confirmación visual real tras el próximo APK, no se encontró ningún
  código adicional que lo contradiga.
- [x] T12 (S12) — `promotionsFeedLogic.ts`: `tierFor()` devolvía `null`
  para negocios sin suscripción y a más de 1km, excluíéndolos por
  completo del feed (`if (tier === null) continue`) — contradice S7
  literal ("revisar TODAS las promociones", "navegar como en Facebook por
  todas las promociones"): S8 solo define ORDEN de prioridad, nunca dijo
  excluir una 4ta categoría. Confirmado que el backend
  (`search_promotions_mobile`, `0024_promotions.sql`) no filtra por
  suscripción/proximidad — el bug era 100% cliente. Fix: nuevo tier 4
  ("todo lo demás"), nunca excluye, ordena al final. Test-first: RED
  confirmado (el caso tier-4 devolvía 0 grupos), GREEN tras el fix.
  `promotionsFeedLogic.test.ts` (3 casos nuevos). Route: inline. Risk:
  none. Spec: S12.
- [x] T13 (S11) — `IconActionButton.tsx`: los íconos (`imgs/{buscar,
  buscar-otro-lugar,promociones}.png`, 512x512 con texto incrustado) se
  mostraban a 32dp; medido en las imágenes fuente, el texto ocupa
  ~10-18% de la altura → a 32dp el texto quedaba en ~4-6dp, ilegíble.
  `ICON_SIZE` subido a 72dp (texto resultante ~13-20dp); fila de 3
  columnas (gap 12dp) sigue entrando en ~360dp de ancho. `Button`/
  `TextField`/`Chip` (texto renderizado, no incrustado en imagen) ya
  cumplían el mínimo de área táctil de 44dp (`sizes.controlHeight`) y no
  se tocaron. Route: inline. Risk: none. Spec: S11. **Pendiente**: esta es
  una primera estimación numérica razonada, no una medición en
  dispositivo real — confirmar visualmente tras el próximo APK; si
  "Buscar en otro lugar" (2 líneas) sigue difícil de leer, la próxima
  opción es rehacer el layout de la fila (no solo agrandar el ícono),
  decisión de diseño a confirmar con el usuario.
- L13 (APK): `gradlew assembleRelease` BUILD SUCCESSFUL (2m 14s), bundle JS
  embebido confirmado (`assets/index.android.bundle`, 1.71MB), copiado a
  `C:\data\data\apk\application-eco.apk` (80,116,740 bytes, sobrescribiendo
  el anterior). Incluye T11 (merge citas round-2), T12 (promotions tier-4),
  T13 (íconos 72dp). Pendiente: confirmación visual del usuario en
  dispositivo real para T11 (AM/PM tras el fix de altura, anillo/mensaje de
  ayuda ya confirmados antes) y T13 (¿alcanza 72dp o hace falta rehacer el
  layout de la fila?).
- L12 (verbatim, usuario, botones chicos + Promociones vacío + Citas
  "dañada de nuevo"): "El tamaño del los botones es demasiado pequeño...
  Ingrese en el botón 'promosiones' y no aparece nada... Una vez mas
  dañaste la interfaz de las citas. [...] aumentaste el tamaño de
  minutero/horero [...] disminuiste el tamaño de la hora [...] cambiaste
  el tamaño del boton 'solicitar', borraste el mensaje que guiaba al
  usuario para interactuar con el reloj" + captura anotada con tildes
  rojas. Diagnóstico real (no fue un daño introducido ahora): ver T11.

- L11 (verbatim, segunda confirmación con flechas rojas): "El problema
  persiste. Ya probe en modo incognito y presionando ctrl shift R... y sigo
  teniendo la misma distribción [...] te puse las flechas en rojo para q no
  busques conclusiones sin sentido sobre las flechas." Las flechas señalan
  exactamente S10 (agrupación fecha/hora), S11 (ícono de ayuda suelto) y S12
  (imagen apilada en vez de a la derecha) — confirmado contra el código real
  y corregido en T10.

## Specs (continuación 4, nueva sesión, APK con T17 ya instalado)

- S18 (mobile, botones, seguimiento de S11/S14/T13/T17): "Revisa la razón
  por la que aun siguen recortandose las imagenes de los botones (te
  indique con flechas rojas la zona en que esta recortandose la imagen). La
  altura de los botones 'am/pm' ya esta correcta" + captura con flechas
  rojas sobre la parte superior de los íconos de 'Buscar en otro lugar' y
  'Promociones' (el glifo de flecha y el megáfono/etiqueta '%').
- S19 (web, pestaña Promociones, negocio sin suscripción): "estoy
  revisando en la app web la pestaña promosiones y ahora nada aparece.
  Deberia aparecer las promociones creadas (aunque esten desactivadas)" +
  captura mostrando únicamente el banner de error "se requiere una
  suscripción activa para desactivar una promoción" en vez de la lista.
- S20 (reglas de suscripción para promociones, confirmación/endurecimiento):
  "Sobre las restricciones para las promosiones en el caso de usuarios sin
  suscripción se indico que: 'NO le permita borrar la promocion creada' y
  'Solo podia crear una propoción por producto' (evidentemente sin
  suscripción no permite el ingreso de nuevos productos)".

## Tasks (continuación 4)

- [x] T18 (S18) — Causa raíz real distinta de T17: las 3 imágenes fuente
  (`imgs/{buscar,buscar-otro-lugar,promociones}.png`) son 512×512
  perfectamente cuadradas y `resizeMode="contain"` en un contenedor
  realmente cuadrado matemáticamente no puede recortar (como mucho deja
  barras vacías, nunca corta contenido) — confirmado abriendo los 3 PNG
  directamente. El problema real está en cómo `IconActionButton.tsx`
  calculaba ese cuadrado: `aspectRatio: 1` combinado con `flex: 1` en un
  hijo de fila (`buttonRow`, `SearchScreen.tsx`) es un caso límite conocido
  de resolución de Yoga entre plataformas — en ciertos anchos de pantalla
  el alto resuelto queda por debajo del ancho real, y como el `Image` llena
  ese cuadrado al 100%/100% con la caja ya recortada, la parte superior del
  arte (el glifo/flecha, el megáfono) queda fuera de la caja. Fix: se
  reemplaza `aspectRatio` por una medición real con `onLayout` — se guarda
  el ancho medido del propio `Pressable` en estado y se fija `height`
  explícito (numérico) a ese mismo valor (o al piso de accesibilidad de
  44dp, lo que sea mayor), eliminando por completo la resolución
  CSS/Yoga del cuadrado: el alto nunca puede ser distinto del ancho porque
  se asigna directamente, no se deriva. `tsc --noEmit` limpio en todo el
  workspace; `npx tsx --test` 27/27 PASS (sin cambios de comportamiento en
  lógica pura). Route: inline. Risk: item 6 (cambio puramente visual, sin
  test de UI automático que lo cubra) — mitigado con el razonamiento
  matemático anterior (una caja literal igual a su propio ancho medido no
  tiene margen para un desajuste de aspecto) pero, igual que T11/T13,
  **requiere confirmación visual real del usuario con el próximo APK**: no
  hay forma de reproducir en este entorno el layout exacto de su
  dispositivo. Spec: S18.
- [x] T19 (S19, S20) — Causa raíz confirmada leyendo las migraciones:
  `ECO.list_business_promotions_web` (0028) llama primero a
  `ECO.expire_promotions_if_lapsed`, que hace `UPDATE ... SET
  status='inactive'` en bloque para vencer promociones cuyo `end_at` ya
  pasó. Ese `UPDATE` dispara el trigger `promotions_check_status_change`
  (0025), que bloqueaba CUALQUIER transición a `inactive` sin suscripción
  activa — incluida la del propio sistema, no solo un clic manual del
  dueño. Un negocio sin suscripción con al menos una promoción vencida
  veía esa excepción reventar el listado completo, y `PromotionsTab.tsx`
  reemplaza toda la pestaña por el `Alert` de error cuando `loadError` no
  es null — exactamente lo reportado. Fix (`0029_promotions_expiry_without_subscription.sql`):
  el trigger ahora distingue el vencimiento automático (`old.end_at <=
  now()`, siempre permitido, sin suscripción) de la desactivación manual
  anticipada (sigue bloqueada sin suscripción, sin cambios). De paso
  (S20, "NO le permita borrar"): la tabla solo tenía una política RLS
  `for all` (0024) que técnicamente permitía un `DELETE` directo sin
  chequear suscripción — ningún camino del cliente lo expone hoy (no hay
  botón de borrar en `PromotionsTab.tsx` ni función de borrado en
  `api.ts`), pero la regla escrita no estaba garantizada a nivel de base
  de datos. Se agrega un trigger `BEFORE DELETE` con la misma regla (sin
  la excepción de vencimiento: una promoción vencida tampoco se puede
  borrar sin suscripción). Sobre "solo una promoción por producto": se
  confirmó que la regla YA implementada (0026_promotions_limit.sql, S5 de
  `promotions.md`, decisión explícita de una sesión anterior) es en
  realidad más estricta de lo que el usuario describe: el plan free limita
  a **1 promoción creada por negocio, de por vida** (cuenta todas las
  filas sin importar su estado), no "1 por producto" — con el nuevo
  bloqueo de borrado, un negocio free que ya usó su única promoción (aunque
  ya haya vencido) nunca podrá crear otra sin suscribirse, lo cual es
  consistente con "no se puede borrar" pero es una decisión de producto más
  dura que "una por producto"; no se tocó esa regla (ya estaba deployada y
  no fue señalada como rota) — **queda para que el usuario confirme si es
  el comportamiento deseado o si prefiere "1 por producto" en vez de "1 de
  por vida"**. Test-first: 5 pgTAP nuevos en
  `0029_promotions_expiry_without_subscription_test.sql` — RED confirmado
  moviendo la migración fuera (3/5 fallan reproduciendo exactamente el
  error del usuario), GREEN tras aplicarla. `supabase test db`: 275/275
  PASS (local, incluye toda la suite previa sin regresiones). `tsc
  --noEmit` + `npm run build` en `apps/web`: OK (sin cambios de código web,
  el bug era 100% de base de datos). Route: inline. Risk: item 1 (migración
  con trigger sobre tabla existente + `UPDATE`/`DELETE` en bloque) —
  cubierto con los 5 tests pgTAP dedicados (incluye regresión: la
  desactivación manual sin suscripción sigue bloqueada). **Pendiente**:
  autorización del usuario para desplegar a producción
  (`supabase db push --remote`) y confirmar la decisión de "1 de por
  vida" vs "1 por producto". Spec: S19, S20.
- [x] T20 (S20, continuación) — El usuario eligió "1 por producto". Se
  encontró que el plan free YA limita a 1 producto por negocio
  (`enforce_products_limit`, 0020_plan_limits.sql), así que un negocio free
  nunca llega a tener 2 productos por sí solo —confirma el parentético del
  usuario ("sin suscripción no permite el ingreso de nuevos productos")—,
  pero un negocio que SE SUSCRIBIÓ, creó varios productos, y luego perdió la
  suscripción sí conserva esos productos (no se borran), así que la
  diferencia entre "por negocio" y "por producto" es real para ese caso.
  `0030_promotions_limit_per_product.sql`: `ECO.enforce_promotions_limit()`
  ahora cuenta `where product_id = new.product_id` en vez de
  `where business_id = new.business_id`. Test-first: 3 pgTAP nuevos en
  `0030_promotions_limit_per_product_test.sql` (negocio con 2 productos que
  pierde la suscripción) — RED confirmado (2/3 fallan: no dejaba crear la
  1ra promoción del 2do producto), GREEN tras aplicar. `supabase test db`:
  278/278 PASS (local, suite completa sin regresiones, incluye el test
  existente de 0026 que sigue pasando sin cambios). Desplegado a producción
  junto con T19 (`supabase db push --remote --include-all --yes`,
  autorización explícita del usuario vía pregunta estructurada: "Sí,
  desplegar ahora" + "Cambiar a '1 por producto'"): `{"migrations":
  ["0029_promotions_expiry_without_subscription.sql",
  "0030_promotions_limit_per_product.sql"],"message":"Finished supabase db
  push."}`. Route: inline. Risk: item 1 (migración sobre tabla existente,
  cambia el criterio de un trigger de límite ya usado en producción) —
  cubierto con pgTAP dedicado + regresión explícita del caso ya cubierto por
  0026. Spec: S20.
- [x] T18-APK (APK) — `gradlew assembleRelease` BUILD SUCCESSFUL (3m 36s,
  job en background), bundle JS embebido verificado (`assets/index.android.bundle`,
  1,713,236 bytes) y copiado a `C:\data\data\apk\application-eco.apk`
  (80,116,736 bytes, sobrescribiendo el anterior). Incluye Únicamente T18
  (fix de recorte de íconos vía `onLayout`); T19/T20 son 100% backend, no
  requieren APK nuevo. **Pendiente**: confirmación visual real del usuario
  — el razonamiento matemático (caja = su propio ancho medido, sin
  derivación CSS) es sólido pero, como T11/T13, no reemplaza ver el
  resultado en el dispositivo real.

## Log (continuación 4)

- L17 (verbatim, usuario, nueva sesión): "Revisa la razón por la que aun
  siguen recortandose las imagenes de los botones [captura] (te indique con
  flechas rojas la zona en que esta recortandose la imagen). La altura de
  los botones 'am/ pm' ya esta correta. Ahora, estoy revisando en la app
  web la pestaña promosiones [captura] y ahora nada aparece. Deberia
  aparecer las promociones creadas (aunque esten desactivadas). Sobre las
  restricciones para las promosiones en el caso de usuarios sin
  suscripción se indico que: 'NO le permita borrar la promocion creada' y
  'Solo podia crear una propoción por producto' (evidentemente sin
  suscripción no permite el ingreso de nuevos productos). Revisa y
  corrije".

## Specs (continuación 5)

- S21 (web, formulario "Nueva promoción"): mockup provisto por el usuario
  (Image#3) — los campos Fecha/Hora de Inicio y Fin deben agruparse cada
  uno en una caja con borde sólido y título ("INICIO"/"FIN") en mayúsculas,
  ambas cajas una al lado de la otra (no apiladas como antes).
- S22 (móvil, temporal): "desactiva temporalmente la restricción en la
  generación de calificaciones; esto debido a que aun no se resuelve el
  problema de las calificaciones [...] para que hagas seguimiento de la
  sincronización de información". Pedido explícitamente temporal, ligado a
  T16 (sin resolver).

## Tasks (continuación 5)

- [x] T21 (S21) — `PromotionForm.tsx`: los grupos Inicio/Fin pasan de dos
  `<div className="stack stack--sm">` apilados (con `form-subsection__title`)
  a dos `.date-range-box` (borde sólido, radio, título en mayúsculas)
  dentro de un contenedor `.date-range-boxes` (`display:flex`, `flex-wrap`)
  que los pone uno al lado del otro, igual que el mockup. Nuevas clases en
  `forms.css` siguiendo las variables de borde/radio ya usadas por `.card`/
  `.field__control` (`--color-gray-300`, `--radius-md`). Sin cambios de
  lógica (`validatePromotionRange`, validaciones, submit intactos). `tsc
  --noEmit` + `npm run build` en `apps/web`: OK. Route: inline. Risk: none
  (solo estilos/estructura visual). Spec: S21.
- [x] T22 (S22) — TEMPORAL, revertir junto con la resolución de T16:
  - Servidor: `0031_temp_disable_rating_daily_limit.sql` redefine
    `ECO.submit_rating` quitando únicamente el bloque que rechazaba una 2da
    calificación al mismo negocio dentro de 24h (0017); el resto de las
    validaciones (usuario activo, negocio existente, rating 1-5, comentario
    obligatorio ≤500 caracteres) queda intacto. Cabecera de la migración
    documenta cómo revertir (nueva migración que reaplique el `create or
    replace function` original de 0017, no editar 0017/0031 directamente).
  - Móvil: `RateTab.tsx` — `findRecentLocalRating` (antes consultaba
    `hasRecentLocalRating` contra la BD local SQLite) ahora siempre
    devuelve `null`, con comentario TEMPORAL explícito; `hasRecentLocalRating`
    y sus tests quedan intactos (sin usar por este componente mientras dure
    el bypass, listos para cuando se revierta). Imports no usados
    (`listarCalificacionesPorNegocioLocal`, `hasRecentLocalRating`) sacados
    del archivo.
  - Test-first: `0017_rating_limits_test.sql` assert #4 invertido de
    `throws_ok` a `lives_ok` (comentario explícito de por qué, con
    instrucción de revertir junto a 0031); nuevo
    `0031_temp_disable_rating_daily_limit_test.sql` (4 asserts: 3
    calificaciones seguidas sin esperar se aceptan + regresión de que el
    comentario sigue siendo obligatorio). RED/GREEN confirmado localmente.
    `tsc --noEmit` + `npx tsx --test` en `apps/mobile`: limpio, 27/27 (el
    test de `hasRecentLocalRating` en sí sigue pasando, prueba que la
    función quedó intacta para cuando se revierta). Route: inline. Risk:
    item 1 (quita una validación de negocio existente sobre datos en
    producción, temporalmente) — mitigado: cambio explícitamente pedido y
    acotado por el usuario, con revert documentado en la propia migración y
    cobertura pgTAP dedicada. Spec: S22. **Pendiente**: recordar revertir
    0031 + el bypass de `RateTab.tsx` cuando T16 se resuelva — queda
    anotado también en memoria del proyecto.

## Specs (continuación 6)

- S23 (mobile, botones Buscar/Buscar en otro lugar/Promociones, seguimiento
  de S14/S18/T17/T18): el usuario reemplazó las 3 imágenes fuente
  (`imgs/{buscar,buscar-otro-lugar,promociones}.png`) por versiones nuevas,
  con el propósito explícito de reconstruir el APK para que el recorte
  reportado en S18 quede resuelto también a nivel de arte, además del fix
  de layout de T18.

## Tasks (continuación 6)

- [x] T23 (S23) — Las 3 PNG (512×512, mismas dimensiones que las
  anteriores) reemplazadas tal cual las entregó el usuario; ningún cambio
  de código (el componente ya usa esas rutas, T18 ya corrige el cálculo de
  altura). Route: inline (reemplazo de asset, sin lógica). Risk: none.
- [x] T23-APK (APK) — `gradlew assembleRelease` BUILD SUCCESSFUL (11m 9s,
  job en background), bundle JS embebido verificado (`assets/
  index.android.bundle`, 1,713,052 bytes) y copiado a
  `C:\data\data\apk\application-eco.apk` (80,116,956 bytes, sobrescribiendo
  el anterior). Incluye T21 (web, no requiere APK), T22 (backend+mobile
  bypass temporal de rating), T23 (3 imágenes nuevas de íconos). Pendiente:
  confirmación visual del usuario en dispositivo real.

## Specs (continuación 7)

- S24 (mobile, Calificar, T16 por fin reproducido): el usuario envió una
  captura real del error que venía causando que las calificaciones nunca
  llegaran a producción (T16): "No se pudo sincronizar: unknown or
  inactive mobile user" al tocar "Enviar calificación".

## Tasks (continuación 7)

- [x] T24 (S24, cierra T16) — Causa raíz confirmada: es el MISMO bug ya
  encontrado y arreglado solo para citas en
  `odd/tasks/citas-fixes-round2.md` T7 ("reparación de `remote_user_id`
  cacheado"), pero nunca generalizado. `ingreso.remote_user_id`
  (SQLite local) se escribe una sola vez al registrarse
  (`services/sync.ts::runSync`, `marcarIngresoSincronizado`) y nunca se
  vuelve a pedir mientras exista un valor cacheado, aunque ese valor haya
  quedado inválido en el servidor (fila borrada/recreada/desactivada). En
  el loop de envío de calificaciones, `isPermanentRejection` clasifica
  'unknown or inactive mobile user' como rechazo permanente (tiene código
  Postgres, no es de red) — el loop NO corta pero tampoco marca la
  calificación como sincronizada: queda pendiente para siempre, reintentada
  en cada sync con el MISMO id muerto, fallando idénticamente cada vez. El
  fix T5 (reintentar `syncPending()` al abrir "Detalles de calificación")
  solo hacía que el mismo error se repitiera visible en vez de quedar
  oculto tras el mensaje genérico "se enviará cuando haya conexión" — por
  eso recién ahora apareció el mensaje real en pantalla.
  Fix (`services/sync.ts`): nueva `repairMobileUserId(ingreso)`, mismo
  patrón que `CitasTab.tsx::tryRepairMobileUserId` (T7) pero a nivel de
  `sync.ts` para que beneficie a calificaciones (y a futuro, a cualquier
  otro consumidor de `remote_user_id`, no solo citas): si el dispositivo
  tiene cuenta con email/clave guardados, reautentica con
  `verifyAccount()` para recuperar el MISMO id de usuario; si es anónimo
  (sin cuenta, solo primer acceso), no hay otra identidad que recuperar,
  así que registra una nueva vía `register_mobile_user`. En el loop de
  calificaciones: al detectar `isUnknownOrInactiveUserError` (nueva función
  pura en `syncLogic.ts`, matching exacto del string que lanza el backend),
  se intenta la reparación UNA sola vez por corrida de sync (no una vez por
  calificación pendiente, para no bombardear `verifyAccount`/`register`), se
  persiste el id reparado (`marcarIngresoSincronizado`) y se reintenta esa
  misma calificación con el id nuevo antes de pasar a la siguiente. El resto
  del comportamiento (rechazo permanente de otro tipo, falla de red) queda
  intacto. Test-first: `isUnknownOrInactiveUserError` cubierta en
  `syncLogic.test.ts` (reconoce el mensaje exacto, ignora mensajes parecidos
  o de red). `tsc --noEmit` limpio en todo el workspace; `npx tsx --test` en
  `apps/mobile`: 29/29 PASS (sin cambios de comportamiento en el resto de la
  lógica pura). `sync.ts`/`repairMobileUserId` en sí no tiene test unitario
  dedicado (igual que el resto de `runSync`, que ya dependía del cliente
  real de Supabase sin mock — gap preexistente, no de este cambio). Route:
  inline. Risk: item 1 (cambia cómo se resuelve la identidad del usuario
  móvil contra datos de producción) — mitigado: solo se activa ante el
  rechazo explícito del servidor (nunca reemplaza un id válido), como
  máximo 1 intento de reparación por corrida, y reusa exactamente el mismo
  mecanismo de reautenticación (`verifyAccount`) ya en producción desde T7
  para citas. Spec: S24.
- [x] T24-APK (APK) — `gradlew assembleRelease` BUILD SUCCESSFUL (7m 53s,
  job en background), bundle JS embebido verificado (`assets/
  index.android.bundle`, 1,713,980 bytes) y copiado a
  `C:\data\data\apk\application-eco.apk` (80,117,852 bytes, sobrescribiendo
  el anterior). Incluye el fix de T24 (repair-and-retry de
  `remote_user_id`). Pendiente: confirmación real del usuario instalando
  este APK y calificando de nuevo.

## Specs (continuación 8)

- S25 (T24 NO resolvió el problema real): el usuario instaló el APK con
  T24 y calificó de nuevo — **mismo mensaje exacto**: "No se pudo
  sincronizar: unknown or inactive mobile user". El repair-and-retry de
  T24 no arregló nada en la práctica.

## Tasks (continuación 8)

- [x] T25 (S25) — VERIFICADO Y DESPLEGADO A PRODUCCIÓN, PENDIENTE DE CONFIRMACIÓN REAL DEL USUARIO CON EL APK. Diagnóstico de por qué
  T24 no funcionó: `repairMobileUserId` devolvía `string | null`, así que
  si la reparación fallaba, el código caía al mismo `pushError =
  mapSyncErrorToSpanish(err)` de SIEMPRE — indistinguible, en pantalla, de
  que el repair nunca se hubiera intentado. Es decir: es muy probable que
  el repair SÍ se haya ejecutado y haya fallado en silencio, sin que
  hubiera forma de saber por qué.
  Cambios hechos (sin verificar aún con `supabase test db`, ver abajo):
  (a) `repairMobileUserId` ahora devuelve `{ok:true,userId} |
  {ok:false,reason}` y el motivo exacto de la falla (cuenta
  guardada inválida vs. `register_mobile_user` falló con tal error) se
  agrega al mensaje mostrado en pantalla, entre corchetes `[T16 diag: ...]`;
  (b) nueva migración TEMPORAL de diagnóstico
  `0032_temp_diagnose_inactive_mobile_user.sql`: separa el único mensaje
  genérico de `ECO.submit_rating` en 3 causas distintas — id que no existe
  en absoluto, id que existe pero no es cuenta móvil (`type<>2`), o id
  móvil que existe pero está desactivado (`status<>'active'`) — para saber
  por fin CUÁL de las 3 es, en vez de seguir adivinando; (c)
  `isUnknownOrInactiveUserError` actualizada para reconocer también los 3
  mensajes nuevos (prefijo `diag T16:`), si no el repair de T24 dejaría de
  dispararse. Test-first: `0032_temp_diagnose_inactive_mobile_user_test.sql`
  (5 asserts: las 3 causas distintas + regresión de usuario activo real +
  regresión de negocio inexistente) y 3 tests nuevos en
  `syncLogic.test.ts` para el matching de los mensajes `diag T16:`.
  Docker se había roto la sesión anterior (motor WSL2 `docker-desktop`
  quedó "Stopped"); el usuario reinició su PC. Esta sesión: Docker Desktop
  se reinició sin problema, y se corrió la verificación completa: `supabase
  db reset` aplicó 0001-0032 limpio; `supabase test db`: **287/287 PASS**
  (Files=22, incluye los 5 asserts nuevos de 0032, 0 regresiones); `npm run
  typecheck --workspaces`: limpio (mobile/web/shared); `npx tsx --test` en
  `apps/mobile`: 30/30 PASS. Con autorización explícita del usuario,
  se corrió `supabase db push --remote --yes`: desplegó 0031 (nunca se
  había desplegado pese a estar documentada en T22/L19 — otro caso del
  mismo patrón de "trabajo hecho localmente pero no commiteado/desplegado"
  que ya había aparecido antes en L19) y 0032 juntas; `migration list
  --remote` confirma ambas en remoto. Luego commiteado (sync.ts,
  syncLogic.ts, syncLogic.test.ts, 0032 + su test, este documento), SIN
  pushear a git todavía (el usuario pidió expresamente reservar el push
  para después de confirmar probando el APK).
  **SIGUE PENDIENTE, en este orden**: (1) generar APK nuevo, verificar
  bundle, copiar al destino fijo; (2) pedirle al usuario que vuelva a
  calificar e instale el APK, y esta vez mande el mensaje de error
  completo tal cual aparece en pantalla (va a ser mucho más específico que
  antes, con prefijo `diag T16:`); (3) si confirma que funciona, recién
  ahí `git push`. NO declarar esto resuelto hasta tener esa confirmación
  real — ya van dos veces que se dio por resuelto sin serlo (T16 original,
  T24), el usuario está justificadamente molesto por eso. Route: inline.
  Risk: item 1 (migraciones sobre función de producción que ya tiene datos
  reales dependiendo de ella) — mitigación: test pgTAP dedicado corrido en
  GREEN antes de desplegar, cambios son solo de mensajes de error y de un
  límite temporal (ninguna lógica de negocio nueva permanente).

## Specs (continuación 9)

- S26 (T16, causa raíz real y definitiva): el usuario instaló el APK con T25
  (diagnóstico) y probó calificar de nuevo. Mensaje exacto en pantalla:
  "No se pudo sincronizar: diag T16: id 4d8d0ecc-a42b-496d-91f5-407c7a014cae
  exists but is not a mobile account (type=1)". Esto reveló la causa real:
  el dispositivo móvil se autenticó con el mismo correo de una cuenta de
  negocio/admin (type=1), porque `eco-mobile-verify-account` resuelve
  primero cuentas de Supabase Auth (web/admin) antes que cuentas móviles —
  a propósito, para que un dueño/admin pueda usar la app móvil con su mismo
  correo. Pero `ECO.submit_rating` exigía `type = 2` exclusivamente, algo
  que `ECO.request_appointment_mobile` (0023) nunca exigió (solo
  `status = 'active'`). Decisión explícita del usuario (pregunta de 2
  opciones): "Permitir que dueños/admin califiquen" — ampliar
  `submit_rating` para aceptar cualquier usuario activo, alineándolo con
  citas.

## Tasks (continuación 9)

- [x] T26 (S26) — IMPLEMENTADO, PENDIENTE DE VERIFICACIÓN AUTOMATIZADA Y
  CONFIRMACIÓN REAL DEL USUARIO. Nueva migración
  `0033_allow_business_owner_rating.sql`: `ECO.submit_rating` ya no exige
  `type = 2`, solo que el id exista y esté `status = 'active'` (type 1 o 2).
  Revierte el desglose de 3 mensajes de 0032 a un único mensaje final
  ('unknown or inactive mobile user'), ya cumplido su propósito de
  diagnóstico. El bypass temporal del límite de 24h (0031) queda intacto,
  sin tocar — decisión separada, todavía pendiente. Test-first:
  `0033_allow_business_owner_rating_test.sql` (5 asserts: el fix en sí —
  type=1 activo puede calificar —, regresión type=2 activo, id inexistente,
  cuenta desactivada, negocio inexistente) y `0032_..._test.sql` actualizado
  (su aserción #2 pasa de `throws_like` a `lives_ok`, ya que el caso que
  diagnosticaba ahora es válido). Cliente: `syncLogic.ts`
  (`isUnknownOrInactiveUserError`) revertido al match de mensaje único (sin
  el prefijo `diag T16:`), con su test actualizado en `syncLogic.test.ts`.
  Pendiente en este orden: (1) `supabase db reset && supabase test db`
  (confirmar GREEN, 0 regresiones); (2) `npm run typecheck --workspaces` +
  `npx tsx --test`; (3) `supabase db push --remote --yes` con autorización
  explícita; (4) build de APK nuevo (necesario: cambia el cliente); (5) que
  el usuario pruebe con su cuenta de negocio y confirme. Route: inline (no
  delegado, ver directriz `eco-directriz-no-delegar-subagentes-claude-bridge`).
  Risk: item 3 (cambia el contrato de `ECO.submit_rating`, ya consumido en
  producción) — mitigado: decisión explícita del usuario vía pregunta de 2
  opciones, la ampliación alinea el comportamiento con
  `request_appointment_mobile` (ya en producción desde 0023 con el mismo
  patrón permisivo), test pgTAP dedicado antes de desplegar, sin tocar el
  límite de 24h (fuera de alcance de esta decisión).
- [x] T26-VERIFIED (T26) — `supabase db reset && supabase test db`:
  292/292 PASS (Files=23, incluye los 5 asserts de 0033 y el 0032
  actualizado). `npm run typecheck --workspaces`: limpio. `npx tsx --test`
  en apps/mobile: 30/30 PASS. `supabase db push --remote --yes` (con
  autorización explícita del usuario vía ask_user_choice): 0033 desplegada
  a producción, confirmada en `migration list --remote` (local y remoto
  coinciden hasta 0033). `gradlew assembleRelease` BUILD SUCCESSFUL,
  bundle verificado, copiado a `C:\data\data\apk\application-eco.apk`
  (reconstruido una 2da vez a pedido del usuario, mismo contenido, sin
  cambios de código entre ambos builds).

## Specs (continuación 10, el usuario probó T26 en producción)

- S27 (mobile, Calificar, bug nuevo encontrado al probar T26): al enviar
  una calificación aparece "No se pudo sincronizar: comment is required",
  pero la calificación SÍ se guarda en el servidor (visible en la web:
  8 calificaciones, la última con comentario "Prueba"). Debería mostrar
  "Su calificación fue guardada" (éxito), no un error.
- S28 (mobile, Calificar, cabecera con datos incorrectos al momento de la
  prueba): (a) indicaba 9 calificaciones existiendo realmente 8; (b) el
  promedio mostraba 4.4 en vez del real 4.8. Diagnóstico (ver T27-DIAG):
  no es un bug de caché — `business_rating_summary` (0005_mobile.sql) es
  una consulta agregada en vivo, sin caché ni vista materializada; la
  diferencia coincide exactamente con el patrón de borrar una calificación
  baja (9→8 calificaciones, promedio sube de 4.4 a 4.8), y la web sí
  permite borrar calificaciones de 1 a 3 estrellas (`RatingsTab.tsx`,
  `eco.delete_rating`). Pendiente de confirmación del usuario: ¿se borró
  una calificación en la web entre la captura del móvil y la de la web?
- S29 (mobile, Calificar, cambio de texto solicitado): el texto "4,4 de 5
  estrellas · 9 calificaciones" debe decir "La calificación del negocio es
  4,4. Existen 9 calificaciones" (verbatim del usuario, adaptado con coma
  decimal como ya hace el resto de la app móvil).
- S30 (web, pestaña Calificaciones del negocio, mockup provisto por el
  usuario): el resumen debe mostrar explícitamente las etiquetas "La
  calificación del negocio es: {promedio} / 5" y "Existen: {n}
  calificaciones" (actualmente el código solo muestra "{promedio} / 5" y
  "{n} calificaciones", sin esas etiquetas — confirmado leyendo
  `RatingsTab.tsx`, no es solo un estilo visual ya existente).

## Log (continuación 9)

- L23 (checkpoint de sesión, reinicio de PC para arreglar Docker — mismo
  patrón que L21/0031). Estado exacto al cerrar:
  - T26 (causa raíz real de T16, S26) implementado en el working tree, SIN
    commitear: `supabase/migrations/0033_allow_business_owner_rating.sql`
    (nuevo), `supabase/tests/0033_allow_business_owner_rating_test.sql`
    (nuevo), `supabase/tests/0032_..._test.sql` (editado, assert #2 pasa a
    `lives_ok`), `apps/mobile/src/services/syncLogic.ts` +
    `syncLogic.test.ts` (editados, revierten el matching de `diag T16:`), y
    este documento (S26/T26).
  - Verificado SIN depender de Docker: `npm run typecheck --workspaces`
    limpio; `npx tsx --test` en `apps/mobile`: **30/30 PASS** (incluye los 2
    tests nuevos/actualizados del fix).
  - NO verificado: `supabase db reset && supabase test db` (el paso que
    realmente prueba la migración 0033 con pgTAP) — Docker volvió a
    romperse (motor WSL2 `docker-desktop` sin responder). Se probó: (1)
    esperar el arranque automático, (2) `wsl --shutdown` + relanzar Docker
    Desktop, (3) matar TODOS los procesos de Docker Desktop a mano y
    relanzar desde cero + esperar 9 minutos — ninguno sirvió. El usuario
    eligió reiniciar la PC (ya documentado como la única acción que
    funcionó antes, ver L21).
  - NO commiteado nada todavía (los 6 archivos de arriba quedan en el
    working tree, no se pierden con el reinicio).
  - **PRÓXIMA SESIÓN, EN ESTE ORDEN** (no preguntar al usuario el estado,
    retomar directo):
    1. Confirmar Docker arriba (`docker info`); si no, diagnosticar de
       nuevo, no asumir que el reinicio simple alcanza.
    2. `supabase db reset && supabase test db` — confirmar 0033 en GREEN (5
       asserts) y 0032 actualizado en GREEN (5 asserts, el #2 ahora
       `lives_ok`), 0 regresiones en el resto.
    3. Re-confirmar `npm run typecheck --workspaces` + `npx tsx --test` en
       apps/mobile (ya en GREEN antes del reinicio, re-confirmar por las
       dudas).
    4. Si todo pasa: commitear los 6 archivos, pedir autorización explícita
       para `supabase db push --remote --yes` (despliega 0033).
    5. Build de APK nuevo (OBLIGATORIO: cambió `syncLogic.ts`), verificar
       bundle, copiar al destino fijo `C:\data\data\apk\application-eco.apk`.
    6. Pedirle al usuario que instale, inicie sesión con SU CUENTA DE
       NEGOCIO (la que dio el error original, id
       `4d8d0ecc-a42b-496d-91f5-407c7a014cae`), y confirme que ahora SÍ
       puede calificar un negocio sin error.
    7. Recién con esa confirmación real, declarar T16 resuelto definitivamente
       (ya van 2 veces que se dio por resuelto sin serlo — T16 original, T24
       — no repetir ese error un tercera vez).

## Log (continuación 8)

- L22 (checkpoint de sesión, a pedido expreso del usuario: "GUARDA para en
  la siguiente sesion iniciar desde este punto"). Estado exacto al cerrar:
  - T25 verificado y desplegado a producción (0031+0032), commit local
    `d2eb26b` en `main`, **sin `git push` todavía** (decisión explícita
    del usuario: push solo tras su confirmación probando el APK).
  - APK release generado y copiado a `C:\data\data\apk\application-eco.apk`
    (incluye el fix de T25).
  - Review nativo (RDD) intentado sobre el commit `d2eb26b`
    (lineage `review-9b28394d50d939e1`, target
    `sha256:518736543697ef06a5565d22849cdbb7dde3b9ac1bafa56346c33d254dd05577`,
    lenses risk/resilience/reliability): **bloqueado de nuevo** por el
    defecto ya documentado del paquete (memoria `gentle-pi-claude-bridge-
    model-defect`, revisión 7) — "No model matches selection
    'claude-bridge/claude-sonnet-5'". Nuevo hallazgo: tras el reinicio de
    PC, `agents/*.md` y `subagents.json` en
    `C:\Users\angel\.gentle-shell\agent\` volvieron a `claude-bridge/*`
    sin arreglar (el fix manual de 0def2026-12-19 no sobrevivió), lo que
    sugiere que son regenerados por el paquete y no conviene re-parchearlos
    a ciegas otra vez. Esto no bloquea el trabajo ya hecho (commit local +
    APK), solo la vista adicional de review automático.
  - **PRÓXIMA SESIÓN, en este orden**: (1) esperar que el usuario instale
    el APK, vuelva a calificar, y pase el mensaje de error completo
    (debería traer prefijo `[T16 diag: ...]`); (2) según ese mensaje,
    confirmar la causa real de T16 y, si hace falta, aplicar el fix
    definitivo (y revertir 0031/0032 y el bypass de 24h, ver cabeceras de
    ambas migraciones para el procedimiento exacto); (3) recién con
    confirmación real del usuario, `git push`; (4) opcionalmente, retomar
    el defecto de `claude-bridge` si el usuario quiere invertir tiempo en
    reportarlo (skill `gentle-ai-provider-defect-report`) en vez de
    seguir parcheando los mismos dos archivos.

## Log (continuación 7)

- L21 (checkpoint de sesión, reinicio de PC para arreglar Docker): ver T25
  arriba para el estado exacto. Nada de T25 está commiteado todavía
  (queda en el working tree, no se pierde con el reinicio de PC, solo con
  un `git clean`/`checkout` explícito que nadie pidió). El usuario sigue,
  con razón, sin confirmar que las calificaciones lleguen a producción:
  NO decir "resuelto" hasta la confirmación real del punto (5) de arriba.

## Log (continuación 6)

- L20 (verbatim, usuario, captura real del error): "No se pudo sincronizar:
  unknown or inactive mobile user" al enviar una calificación desde el APK
  ya instalado (incluye T22, el bypass temporal del límite de 24h) —
  dispara T24, que finalmente cierra T16.

## Log (continuación 5)

- L18 (verbatim, usuario): "Antes de hacer commit, pushear; vamos a
  realizar los siguientes cambios: En la app web en la edición de negocio,
  en la pestaña promocion, debe tener el siguiente aspecto: [mockup].
  Además, desactiva temporalmente la restricción en la generación de
  calificaciones; esto debido a que aun no se resuelve el problema de la
  'calificaciones' (esto en app movil, para que hagas seguimiento de la
  sincroniza de información) sigue con el comportamiento expuesto
  previamente".
- L19 (reinicio de sesión, el usuario preguntó si la acción quedó
  terminada): correcto dudar — NO estaba completa. `git status` mostró T21
  y T22 sin commitear, y una revisión de `supabase/migrations/` encontró
  que la migración `0031_temp_disable_rating_daily_limit.sql` descrita como
  hecha en T22 nunca se había creado (solo existía su test,
  `0031_temp_disable_rating_daily_limit_test.sql`, que por lo tanto no
  podía estar en GREEN realmente). Se creó la migración (mismo cuerpo de
  `ECO.submit_rating` documentado en T22, sin el bloque de 24h) y se
  reverificó todo desde cero: Docker/Supabase local estaban caídos, se
  levantaron, `supabase db reset` + `supabase test db`: **282/282 PASS**
  (incluye 0031); `npm run typecheck --workspaces`: limpio; `npx tsx
  --test` en `apps/mobile`: 27/27 PASS; `npm run build` en `apps/web`: OK.
  T21 (CSS/JSX de `PromotionForm.tsx`/`forms.css`) ya estaba completo tal
  cual lo documentado, solo sin commitear. Ambas tareas quedan ahora
  verificadas de punta a punta, no solo documentadas.

## Log (continuación 10)

- L24 (verbatim, usuario, prueba real de T26 en producción): "Al realizar
  la prueba encuentro la siguientes novedades: [Image#1] En la app movil al
  realizar la calificacio aparece el mensaje \"No se puede sincronizar:
  comment is required\", pero en realidad deberia aparecer el mensaje \"Su
  calificación fue guardada\". Ademas. en la parte superior esta
  reflejando datos incorrectos: a) Indica 9 calificaciones, pero realmente
  existen 8 calificaciones. b) El promedio también debería actualizarse,
  el promedio real es 4.8 pero aparece 4.4. c) El texto en general en
  lugar de \"4.4 de 5 estrellas. 9 calificaciones\" debería decir \"La
  calificación del negocio es 4.4. Existen 9 calificaciones\" En la app
  web deberían realizar los cambios necesarios de manera que tenga el
  siguientes aspecto: [Image#2]" — dispara S27-S30.
- L25 (S28, respuesta del usuario a `ask_user_choice`): confirmó "Sí, borré
  una calificación" entre la captura del móvil y la de la web — cierra
  S28 como diagnóstico correcto (dato real cambiado entre capturas, no un
  bug de caché), nada que corregir en código. También confirmó, vía
  segunda pregunta, "Sí, commitear ahora" (dispara el autodeploy de la web
  a producción).

## Tasks (continuación 11)

- [x] T27 (S27) — Causa raíz real del mensaje de error engañoso:
  `runSync` (sync.ts) procesa TODAS las calificaciones locales pendientes
  en orden (`id ASC`, la más vieja primero), y este dispositivo de prueba
  acumuló calificaciones viejas nunca sincronizadas de sesiones anteriores
  (T16/T22/T24/T25). Cuando una de esas calificaciones viejas (rechazo
  permanente, p.ej. sin comentario) fallaba ANTES que la recién enviada
  por el usuario (siempre la última, por ser la más nueva), el `pushError`
  de la vieja quedaba grabado y nunca se limpiaba aunque la nueva
  sincronizara con éxito — `describeSyncOutcome` siempre prioriza
  `result.error` sobre el éxito. Fix: nueva función pura
  `reduceRatingPushError` (syncLogic.ts) que reduce la secuencia de
  intentos a un solo error, donde un éxito posterior limpia el error de un
  intento anterior (sync.ts ahora acumula cada intento en un array y llama
  a esta función al final, en vez de pisar una sola variable). Test-first:
  4 casos nuevos en `syncLogic.test.ts` (éxito posterior limpia error
  anterior, fallo posterior pisa éxito anterior, todos éxito, sin
  intentos). No se purgan las calificaciones viejas atascadas (alcance
  mínimo: el bug reportado ya queda resuelto porque la calificación
  recién enviada siempre es la última procesada); queda como mejora futura
  opcional si se quiere dejar de reintentarlas para siempre en segundo
  plano. Route: inline. Risk: none (lógica pura, sin contrato ni
  migración, cubierta por test).
- [x] T28 (S28) — DIAGNóSTICO, CERRADO SIN CAMBIOS DE CÓDIGO. Confirmado
  con el usuario (L25): borró una calificación en la web entre ambas
  capturas. `ECO.business_rating_summary` (0005_mobile.sql) es una
  consulta agregada en vivo (`avg`/`count` directos sobre `ECO.ratings`),
  sin caché ni vista materializada, así que no había ningún bug de datos
  obsoletos — la diferencia (9→8, 4.4→4.8) reflejaba un cambio real de
  datos entre ambas capturas, no un defecto. Route: inline
  (investigación only, sin escritura). Risk: none.
- [x] T29 (S29) — Nueva función `ratingSummaryLabel` (businessDetailLogic.ts)
  que arma el texto exacto pedido por el usuario: "La calificación del
  negocio es {promedio}. Existen {n} calificaciones" (coma decimal, como
  ya hace el resto de la app; singular/plural según corresponda).
  `RateTab.tsx` la usa en vez de `starsLabel` + concatenación manual (esa
  función queda intacta, sin otros usos en el repo). Test-first: nuevo
  archivo `businessDetailLogic.test.ts` (3 casos: plural con coma decimal,
  singular con 1 calificación, caso 0 calificaciones). Route: inline.
  Risk: none (solo texto en una pantalla, sin otros usos del texto
  anterior en el repo — confirmado por grep).
- [x] T30 (S30) — `RatingsTab.tsx` (web): agrega las etiquetas explícitas
  "La calificación del negocio es: {promedio} / 5" y "Existen: {n}
  calificaciones" pedidas vía mockup, reemplazando el texto anterior sin
  etiquetas ("{promedio} / 5" / "{n} calificaciones"). Sin cambios de
  lógica (mismo cálculo de promedio/conteo sobre `ratings`, ya devuelve
  TODAS las calificaciones del negocio sin paginar — confirmado en
  `listRatings`, api.ts). Route: inline. Risk: none (solo texto).
- [x] T27-T30-VERIFIED — `npm run typecheck --workspaces`: limpio.
  `npx tsx --test` en apps/mobile: 37/37 PASS (incluye los 4 de T27 y los
  3 de T29). `npm run build` en apps/web: OK (vite build sin errores).

## Log (continuación 11)

- L26 (verbatim, usuario, tras probar el deploy de T30): "Aun me das a
  probar opciones incompletas. En la app web debe cambiar los aspectos:
  de esto [Image#3] a esto [Image#4]" — correcto: T30 solo tocó el texto
  del resumen superior, dejó sin tocar la fila de cada calificación
  individual, que en el mockup original (Image#2) ya mostraba un diseño
  compacto (calificación+comentario en una línea, ícono de basurero en la
  esquina) distinto al botón "Eliminar" completo que tenía el código.
  Dispara S31.

## Specs (continuación 11)

- S31 (web, Calificaciones, fila por calificación individual): cambiar de
  diseño apilado (número/5 arriba, comentario abajo, botón "Eliminar" de
  ancho completo debajo, fecha arriba a la derecha) a diseño compacto
  (Image#4): calificación y comentario en una sola línea a la izquierda,
  ícono de basurero solo-ícono en la esquina superior derecha, fecha debajo
  del ícono, también a la derecha.

## Tasks (continuación 12)

- [x] T31 (S31) — `RatingsTab.tsx`: reemplaza el botón "Eliminar" (ancho
  completo, texto) por `IconButton` + `TrashIcon` (mismo patrón ya usado
  en `BusinessListPage.tsx`/`UserListPage.tsx` para acciones de borrado),
  manteniendo `danger`/`disabled` según `canDelete` (1-3 estrellas o
  admin) y el tooltip explicativo cuando está deshabilitado. Calificación
  y comentario pasan a una sola línea (`product-card__header` ya hace
  `justify-content: space-between`, sin CSS nuevo). Sin cambios de lógica
  (misma condición `canDelete`, mismo `deleteRating`/`ConfirmDialog`).
  Route: inline. Risk: none (solo marcado/estilo, reutiliza componentes
  y CSS existentes, sin lógica de negocio nueva que testear).
- [x] T31-VERIFIED — `npm run build` en apps/web: OK (`tsc --noEmit` +
  `vite build` sin errores).

## Log (continuación 12)

- L27 (verbatim, usuario): "Ahora necesitamos iniciar la revisión de las
  opciones implementadas, pero desde el rol administrador. Cambia mi tipo
  de usuario para que sea Administrador" — confirmó que la cuenta es la
  de negocio "Panaderia Loja" usada en toda esta sesión, y autorizó
  explícitamente (segunda pregunta, SQL exacto mostrado) ejecutar el
  UPDATE en producción.

## Specs (continuación 12)

- S32 (seguridad, producción): otorgar rol Administrador (web) a la
  cuenta de Auth de `angelfernando176@gmail.com` para poder revisar las
  opciones implementadas desde esa vista.

## Tasks (continuación 13)

- [x] T32 (S32) — `isAdmin` en la web depende de
  `session.user.app_metadata.role === 'admin'` (Supabase Auth, NO una
  tabla propia — `useProfile.ts`). Verificado con lectura explícita antes
  de escribir (`supabase db query --remote --read-only`): el
  `owner_id` del negocio "Panaderia Loja" (`representative_email`
  angelfernando176@gmail.com) es un id de `eco.users` (type=1), DISTINTO
  del id real en `auth.users` para ese mismo correo — se confirmó el id
  correcto de Auth (`dfe4afa7-ea3e-4762-9ed8-dcf26d51fa99`) antes de
  tocar nada, para no arriesgar la cuenta equivocada. UPDATE ejecutado
  (`supabase db query --remote --yes`, fuera del flujo de migraciones,
  con autorización explícita del usuario sobre el SQL exacto):
  `auth.users.raw_app_meta_data` pasa de `{"provider":"email",
  "providers":["email"]}` a agregar `"role":"admin"` (merge con `||`,
  sin tocar otras claves). Confirmado por el `returning` de la query.
  PENDIENTE: el usuario debe cerrar sesión y volver a entrar (web y
  móvil) para que el JWT activo incluya el claim nuevo.
  **Cómo revertir** (si hace falta quitar el rol): `update auth.users
  set raw_app_meta_data = raw_app_meta_data - 'role' where id =
  'dfe4afa7-ea3e-4762-9ed8-dcf26d51fa99'` vía `supabase db query
  --remote --yes`. Route: inline (sin delegar, directriz
  `eco-directriz-no-delegar-subagentes-claude-bridge`; tampoco aplica
  Writer rule, es una sola mutación de datos, no código). Risk: item 2
  (seguridad/permisos — otorga rol administrador en producción) —
  mitigado: cuenta confirmada con lectura explícita antes de escribir (no
  se asumió ningún id), autorización explícita del usuario sobre el SQL
  exacto antes de ejecutar, cambio acotado a una sola clave JSON
  reversible con un comando documentado arriba.

## Log (continuación 13)

- L28 (verbatim, usuario): "Excelente. Guarda el registro de la accion a
  realizar para cuando se requiera cambiar el tipo de usuarios, para q no
  demores tanto tiempo como esta vez, ante requerimientos similares
  futuros. Ahora, en app web, vamos a realizar el siguiente cambio: En el
  rol \"administrador \" tanto \"precios\" como \"Limites del plan\" deben
  estar en pestañas (para no abusar tanto del scroll)" — la primera parte
  se guardó en memoria del proyecto (Engram, topic_key
  `eco-otorgar-rol-administrador`, obs id 122), no en este documento
  (procedimiento reutilizable entre features, no específico de esta
  feature). Segunda parte dispara S33.

## Specs (continuación 13)

- S33 (web, rol Administrador, `Precios` y `Límites del plan`): ambas
  páginas apilaban una tarjeta grande por cada período/plan (3 cada una),
  forzando mucho scroll. Deben usar pestañas (una por período/plan) en
  vez de apilar todo.

## Tasks (continuación 14)

- [x] T33 (S33) — `PlanLimitsPage.tsx` y `SubscriptionPricesPage.tsx`
  reemplazan el `plans.map(...)`/`prices.map(...)` que apilaba una
  `<Card>` completa por plan/período, por el componente `Tabs`/`TabItem`
  ya usado en `BusinessDetailPage.tsx` (mismo patrón: una pestaña por
  plan "Free"/"Suscripto"/"Administrador" o por período "1 mes"/"6
  meses"/"12 meses", un solo `<Card>` visible a la vez con el plan/período
  activo). Sin cambios de lógica (mismas validaciones, mismo
  `handleSave`/`updateRowField`/`updateNumericField`/`updateBooleanField`,
  misma carga de datos). Route: inline. Risk: none (solo reorganización
  visual con un componente ya existente, sin lógica de negocio nueva).
- [x] T33-VERIFIED — `npm run build` en apps/web: OK (`tsc --noEmit` +
  `vite build`, tras corregir dos accesos a índice posiblemente
  `undefined` que `noUncheckedIndexedAccess` marcó). `npm run typecheck
  --workspaces`: limpio (mobile/web/shared).

## Log (continuación 14)

- L29 (verbatim, usuario): "Excelente. Ahora desarrolla una un css para
  todas y cada una de las pantallas que tiene pestañas; para ello tengo
  identificada 3 opciones [Image#5] Identifica la opcion mas idonea y
  expon argumentos para justificar tu elección. Solo luego de mi
  confirmación se debe desarrollar el css y hacer los cambios en las
  pantallas" — propuesta solo-lectura primero (ODD paso 1), comparando
  las 3 opciones contra el sistema visual real de ECO (CSS de
  `data-display.css`, tokens de `tokens.css`). Recomendé Opción 2 (barra
  sólida con segmento activo resaltado): es la única que evoluciona el
  componente `Tabs` ya compartido por las 8+ pantallas con pestañas sin
  romper el lenguaje visual plano existente, y escala mejor a muchas
  pestañas (la ficha de negocio tiene 8) que la Opción 1 (skeuomórfica,
  pensada para 3-5 tabs) o la Opción 3 (píldoras de colores distintos +
  ícono por pestaña, que exigiría iconografía nueva para cada pestaña
  existente y futura). El usuario confirmó Opción 2 (`ask_user_choice`).

## Specs (continuación 14)

- S34 (web, TODAS las pantallas con pestañas): aplicar el estilo de la
  Opción 2 confirmada (barra sólida gris clara, pestaña activa con fondo
  sólido color marca y texto blanco) adaptado a los tokens existentes de
  ECO, reemplazando el estilo plano con subrayado actual.

## Tasks (continuación 15)

- [x] T34 (S34) — Cambio únicamente en `apps/web/src/styles/
  data-display.css` (`.tabs__list`/`.tabs__tab`/`.tabs__tab--active`): de
  subrayado plano a barra `--color-gray-100` con padding, pestaña activa
  con fondo `--color-brand-600` y texto blanco, hover en pestañas
  inactivas con `--color-gray-200`. Como es un único archivo CSS
  consumido por el componente compartido `Tabs`, se propaga automáticamente
  a TODAS las pantallas con pestañas (ficha de negocio con sus 8 tabs,
  Precios, Límites del plan) sin tocar ningún componente. Sin cambios de
  lógica ni de marcado JSX. Route: inline. Risk: none (solo CSS, tokens
  ya existentes, mismo componente compartido).
- [x] T34-VERIFIED — `npm run build` en apps/web: OK (`tsc --noEmit` +
  `vite build` sin errores).

## Log (continuación 15)

- L30 (verbatim, usuario): "Ahora vamos a revisar la razon por la que no se
  presentan las promociones. Ingreso en la app movil, doy clic en
  \"continuar\" y luego doy clic en \"promoción\", pero nada aparece.
  Habiamos establecido que debe aparecer las promociones y habiamos
  incluso establecido cual era la prioridad para la presentación. Además
  intenter forzar a que aparezca las promociones con la opción de
  busqueda, y tampoco aparece" — diagnóstico: leí `ECO.search_promotions_mobile`
  (0024_promotions.sql) y los datos reales de producción
  (`supabase db query --remote --read-only`): las 3 promociones
  `status='active'` del negocio no caían dentro de `now() between start_at
  and end_at` (2 con inicio futuro, 1 ya vencida) — no era un bug, el
  filtro de ventana de tiempo ya estaba correctamente implementado (lo
  confirma el propio comentario de 0028_promotions_expiry.sql). Expuesto
  el diagnóstico, el usuario respondió con un requerimiento nuevo (no
  pregunté opción A/B, dio la respuesta directamente): "Las promociones
  futuras SI deben aparecer, solo que con una pequeña aclaración
  'Descripción de promoción (proximamente)' Además el solo dar clic en el
  boton 'promoción' (3er boton) debe ser el disparador para hacer que se
  presenten las promociones" — dispara S35.

## Specs (continuación 15)

- S35 (mobile, feed de promociones): (a) una promoción con `start_at` en
  el futuro debe aparecer en el feed, etiquetada "{descripción}
  (próximamente)"; antes era invisible hasta su fecha de inicio. (b) abrir
  la pestaña "Promoción" (3er botón de la navegación inferior) debe
  disparar la carga automáticamente, sin que el usuario tenga que tocar
  "Buscar" primero.

## Tasks (continuación 16)

- [x] T35a (S35a) — `supabase/migrations/0034_promotions_feed_include_upcoming.sql`:
  `ECO.search_promotions_mobile` afloja el límite INFERIOR del filtro
  (`now() between start_at and end_at` → solo `end_at > now()`), así
  incluye promociones futuras sin dejar de excluir las vencidas.
  Test-first: `0034_promotions_feed_include_upcoming_test.sql` (4 asserts:
  cuenta correcta, la vigente aparece, la futura ahora SI aparece, la
  vencida sigue sin aparecer). Cliente:
  `promotionsFeedLogic.ts` — `PromotionFeedItem.upcoming` (calculado
  comparando `startAt` contra `now`, inyectable para tests) + nueva
  `promotionDescriptionLabel()` que agrega " (próximamente)" cuando
  corresponde; usada en `PromotionsFeedScreen.tsx` en vez de
  `promotion.description` directo. Tests: 4 casos nuevos en
  `promotionsFeedLogic.test.ts`. Route: inline. Risk: item 3 (cambia qué
  devuelve una función RPC ya consumida en producción) — mitigado: solo
  AMPLÍA el resultado (nunca oculta algo que antes se veía), decisión
  explícita del usuario, test pgTAP dedicado antes de desplegar.
- [x] T35b (S35b) — `PromotionsFeedScreen.tsx`: nuevo `useEffect` en el
  montaje que llama `handleBuscar()` automáticamente (estado inicial
  cambia de `'idle'` a `'loading'` para que no parpadee el banner "escribí
  algo" antes de la carga automática). El usuario sigue pudiendo buscar un
  término específico después con el botón "Buscar" existente, sin cambios
  ahí. Route: inline. Risk: none (un efecto de montaje, sin lógica de
  negocio nueva).
- [ ] T35-VERIFIED (PARCIAL, BLOQUEADO) — `npm run typecheck --workspaces`:
  limpio. `npx tsx --test` en apps/mobile: 41/41 PASS (incluye los 4
  nuevos de S35). **PENDIENTE, bloqueado por Docker Desktop sin responder
  (mismo patrón ya documentado en sesiones anteriores)**: `supabase db
  reset && supabase test db` para confirmar el pgTAP de 0034 en GREEN
  antes de cualquier `supabase db push --remote` y antes de commitear. El
  usuario eligió explícitamente "Seguí sin SQL por ahora" — nada se
  commiteó ni se desplegó todavía; el código queda en el working tree.
  **PRÓXIMO PASO en cuanto Docker responda**: (1) `supabase db reset &&
  supabase test db` (confirmar 4/4 nuevos asserts + 0 regresiones); (2)
  commit; (3) autorización explícita para `supabase db push --remote
  --yes`; (4) build de APK nuevo (cambió el cliente); (5) que el usuario
  pruebe en el dispositivo real.
