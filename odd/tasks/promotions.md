# Promociones

Nueva pestaña "Promociones" en web y móvil: el negocio crea/gestiona promociones
ligadas a un producto existente; usuarios móviles las descubren en un feed nuevo
y reaccionan (like/love/dislike). Gran parte del comportamiento depende de si el
negocio tiene suscripción activa (mismo patrón ya usado en Skills/Negocios).

## Specs

- S1 (campos al crear una promoción, negocio): "Código de promoción (código
  alfanumérico de 3 dígitos generado automáticamente)/ Rango de fecha que durara
  la promoción (inicio, fin)/ rango de hora que durará la promoción (inicio fin)/
  Debe ingresar una descripción de promoción con un máximo de 100
  caracteres(palabras claves con la que los usuarios pueden encontrarlos. Junto
  al label debe aparecer una pequeña imagen ¿? Que al desplazarse sobre la misma
  se puede ver un breve tip de como debe poner la descripción para que los
  clientes lo encuentren fácilmente)/ elije producto de promoción (debe haber
  creado previamente el producto)/ Adicionalmente, el usuario puede cargar una
  Imagen que refiere a la promoción/"
- S2 (botones): "Debajo de la información ingresada aparecen los botones:
  'activar promoción', 'desactivar promoción'."
- S3 (activar, sin suscripción): "Al activar la promoción, todos los usuarios
  tienen posibilidad de mirar la promoción (todos los usuarios que ingresen al
  sistema y pulsen el botón 'promosiones'). A los usuarios sin suscripción, al
  presionar este botón, se presenta un mensaje de alerta, en donde le indica que
  la promisión no se puede borrar o inactivar (se desactiva automáticamente
  cuando finalice el periodo indicado), alerta además de los beneficios de contar
  con una suscripción: poner promisión a todos los productos/ actualizar
  promociones/ desactivar promociones"
- S4 (desactivar): "Al desactivar la promisión, ningún usuario tienen
  posibilidad de mirar la promisión. Este botón solo esta activo para usuarios
  con suscripción"
- S5 (negocios con suscripción): "Pueden agregar promociones a todos sus
  productos, además, Pueden activar y desactivar las promociones cuando deseen"
- S6 (móvil, fila de botones en Buscar, tras "continuar"): "cambiar los botones:
  'Buscar' por: [icono lupa 'Buscar'] 'Buscar en otro lugar' por [icono lupa+mapa
  'Buscar en otro lugar'] Además vamos agregar otro botón: [icono megáfono+%
  'Promociones'] Los tres botones están en una misma fila. El comportamiento de
  los 2 primeros botones no se altera."
- S7 (botón Promociones, móvil): "Al elegir el tercer botón el usuario puede
  revisar todas las promociones, y aparecen los siguientes elementos: cuadro de
  texto para indicar lo que desea buscar y un botón 'buscar', a continuación,
  aparece todos los paneles con la información de las promociones. El usuario
  puede navegar como en Facebook por todas las promociones. Ahí el usuario puede
  ver el nombre del negocio, el nombre del producto, el LINK 'ir al negocio' y
  más abajo la foto de la promisión. Si hay varias promociones por negocio,
  puede desplazar a la derecha y revisar todas las promociones" (ver mockup
  Image#5: buscador arriba, luego por negocio: nombre + 'ir al negocio', fila de
  paneles de producto/promoción navegable horizontalmente, se repite por negocio
  navegable verticalmente).
- S8 (prioridad): "La prioridad para presentar las promociones son: negocios mas
  cercanos con suscripción(1km), luego negocios con suscripción, luego negocios
  mas cercanos (1km) sin suscripción."
- S9 (búsqueda): "La opción de búsqueda debe realizarse a partir de la
  información que el negocio ingreso en el sistema."
- S10 ("ir al negocio"): "Al dar clic en 'ir al negocio' dirige al usuario a la
  ventana en donde se presenta (luego de buscar el negocio/ producto, y elegir
  el negocio de listado de negocios encontrados) las pestañas: mapa, citas,
  videos, productos…. Entre las pestañas, también aparece la pestaña
  'Promociones' (esta no existe así que debe agregarse) para ver promociones."
- S11 (pestaña Promociones del negocio, móvil cliente): "Primero aparece un
  botón para activar/desactivar promociones (para que no le lleguen los
  mensajes) de este local. Este botón esta por defecto activo. A continuación
  aparecen todas las promociones del negocio y puede revisarlo desplazando con
  el dedo hacia arriba."
- S12 (reacciones): "Al frente de cada producto el usuario puede indicar que le
  'gusta' o le 'encanta', o 'no me gusta' la promoción del producto" (ver
  Image#6: 👍 like / ❤️ love / 👎 dislike).
- S13 (tabla promociones): "Debe guardar la información en una tabla que guarde
  relación con la tabla 'producto' y la tabla 'negocios'. Los campos requeridos
  para esta tabla serian: codigo_interno (autonumérico), código_externo
  (alfabumerico), id_negocio, id_producto, fecha_hora_inicio, fecha_hora_fin,
  fecha_hora_registro (fecha de creación de promisión), descripción_promocion,
  ruta_imagen_promoción"
- S14 (tabla interacciones): "Además debería existir otra tabla para guardar las
  interacciones de los usuarios, que tendría los campos: Id_usuario,
  fecha_hora_registro, calificación." (nota del agente: falta una referencia a
  qué promoción corresponde la interacción — se agrega `id_promocion`, ver Log).

## Tasks

- [x] T1 (S1, S13-S14) — Migración: tabla `promotions` (liga `businesses`+`products`),
      `promotion_reactions` (liga `promotions`+usuario móvil, con `id_promocion`),
      generador de código, RPCs de crear/listar/activar/desactivar con el gating
      de suscripción de S3-S5.
- [x] T2 (S1-S5) — Web: pestaña "Promociones" nueva en `BusinessDetailPage`
      (`features/promotions/`), formulario de creación con selector de
      producto, tooltip (`ui/InfoTooltip.tsx`) y activar/desactivar con el
      diálogo de S3 para negocios sin suscripción. `tsc --noEmit` en @eco/web
      limpio. Pendiente, no implementado aún: editar una promoción ya creada
      (mencionado solo como beneficio de suscripción, sin flujo descrito).
- [x] T3 (S1-S5) — Móvil (dueño): misma gestión que T2 dentro de
      `BusinessEditScreen.tsx` (nueva pestaña `PromotionsTab`, Chips para elegir
      producto, `DateTimePicker` para fecha/hora, `Alert.alert` con el mensaje de
      S3 al activar sin suscripción). `tsc --noEmit` en @eco/mobile limpio.
      Pendiente, no implementado: subir imagen de promoción desde móvil (el
      upload de medios móvil pasa por el edge function
      `eco-mobile-media-upload`, que solo soporta `kind: 'photo'|'video'`;
      extenderlo a promociones queda para un paso aparte. Por ahora se puede
      cargar la imagen desde la pestaña web ya construida en T2).
- [x] T4 (S6) — Móvil: fila de 3 botones en `SearchScreen.tsx`. Simplificación:
      en vez de recrear las tarjetas coloridas del mockup, se reusa el
      componente `Button` existente con un emoji de prefijo (🔍/🗺️/📣), igual
      que el resto de la app (ej. "🔍 Buscar disponibilidad" en Citas).
- [x] T5 (S7-S9) — Móvil: `PromotionsFeedScreen.tsx` (buscador + lista vertical
      de negocios, cada uno con carrusel horizontal de sus promociones + "ir al
      negocio"). Prioridad (S8) en `promotionsFeedLogic.ts` (lógica pura,
      agrupa/ordena por tier+distancia con `haversineKm`, igual que
      `businessSearchLogic.ts`); un negocio sin suscripción a más de 1km queda
      fuera del feed por completo (no hay un 4º nivel "el resto"). "Ir al
      negocio" usa `fetchBusinessById` (nuevo, en `businessSearch.ts`) para
      construir el mismo `BusinessResult` que usa la búsqueda normal y
      reutiliza `BusinessDetailScreen`. `tsc --noEmit` en @eco/mobile limpio.
- [x] T6-T7 (S10-S12) — Móvil: pestaña "Promociones" nueva en
      `BusinessDetailScreen.tsx` (`screens/business/PromotionsTab.tsx`), mismo
      guard de `mobileUserId` que CitasTab. Botón de activar/desactivar
      notificaciones del negocio (por defecto activo), lista vertical de
      promociones activas, 3 botones de reacción (👍/❤️/👎) por promoción.
      Como las reacciones acumulan historial (decisión del usuario, sin
      upsert), no hay "reacción actual" que traer del servidor al cargar — el
      resaltado visual de qué botón se tocó es solo de esta sesión local, no
      persistente entre aperturas. `tsc --noEmit` limpio en los 3 workspaces
      (@eco/mobile, @eco/web, @eco/shared).
- [x] T8 (4 correcciones de UI reportadas sobre un build de prueba combinado
      Citas+Promociones) —
      1. Botones de la fila de búsqueda con diseño pobre (emoji sueltos): nuevo
         `components/IconActionButton.tsx` (ícono + etiqueta, compartido) +
         imágenes reales del usuario en `apps/mobile/src/imgs/` (`buscar.png`,
         `buscar-otro-lugar.png`, `promociones.png`).
      2 y 4. "La app no está configurada para conectarse a Supabase" / "Clave
         incorrecta": NO era un bug — el worktree separado `eco-promotions`
         nunca tuvo su propio `apps/mobile/.env` (manual, nunca commiteado;
         `git worktree add` no copia archivos no trackeados). Se abandonó el
         worktree (decisión del usuario); de acá en más los builds combinados
         de prueba se arman con un merge local en el único checkout principal.
      3. Campo de texto minúsculo junto a un botón enorme en el buscador de
         Promociones: nuevo `theme.sizes.controlHeight` (44) aplicado DENTRO de
         los componentes compartidos `Button.tsx`/`TextField.tsx` (no por
         pantalla), con `minHeight` en vez de `height` fijo para que una
         etiqueta de dos líneas siga creciendo en vez de recortarse.
      - A pedido explícito del usuario (directriz de reuso de estilos del
        proyecto), los botones de reacción también se extrajeron a
        `components/ReactionPicker.tsx` (antes eran estilos inline en
        `business/PromotionsTab.tsx`).
      `tsc --noEmit` limpio en los 3 workspaces.

## Log

- L1 (usuario, verbatim): ver Specs S1-S14 arriba (incluye las 6 imágenes
  adjuntas: iconos "Buscar", "Buscar en otro lugar", "Promociones", mockup del
  feed, iconos de reacciones).
- L2 (agente): preguntas abiertas antes de implementar T1 (código de promoción,
  límite sin suscripción, modelo de reacciones) — ver conversación; se
  completan acá una vez respondidas.
- L3 (usuario): código único por negocio; 1 promoción activa a la vez sin
  suscripción; las reacciones acumulan historial (sin reemplazar la anterior).
- L4 (agente): T1 commiteado como `deec812` en rama propia `feat/promotions`
  (desde `main`, no desde la rama de citas que tenía cambios sin commitear del
  reloj) — 545 líneas en 1 commit, por encima de la guía de ~400 pero es un
  único cambio de esquema coherente (tablas+RPCs+storage de la misma
  migración). Desplegado a producción con autorización explícita del usuario
  (`supabase db push --remote --yes`), confirmado `upToDate: true` después.
- L5 (agente): hueco encontrado al preparar T2 — el gating de activar/
  desactivar (S2-S5) solo estaba validado dentro de `set_promotion_status_mobile`;
  la web actualiza `ECO.promotions` directo por RLS (igual que products/videos)
  y podía saltarse la regla. Corregido en `0025_promotions_status_trigger.sql`:
  trigger `before update of status` en la tabla, única fuente de verdad para
  cualquier camino de escritura; `set_promotion_status_mobile` simplificado
  (solo valida pertenencia, el trigger decide el resto). Desplegado a
  producción con autorización explícita del usuario, confirmado `upToDate: true`.
- L6 (agente): T2 commiteado como `68d74df` en `feat/promotions` (493 líneas).
  Slice acumulado de la rama: 1130 líneas en 3 commits desde `origin/main`,
  por encima de la guía de ~400 — cada commit es una unidad revisable propia
  (T1 esquema, fix de seguridad, T2 web); se evaluará dividir en PRs encadenados
  al momento de publicar. `image_path` en la tabla guarda la URL pública (no
  una ruta relativa), igual que `products.url`/`businesses.logo_url` —
  inconsistencia de nombre de columna aceptada en vez de otra migración solo
  para renombrarla.
