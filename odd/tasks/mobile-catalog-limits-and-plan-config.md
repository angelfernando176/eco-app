# Fase 2: límites de catálogo parametrizados (plan_limits) + bloqueo en móvil

Fase 2 del conjunto mayor de cambios (ver odd/tasks/subscription-review-and-pricing.md
para la Fase 1 y su Log para el resto de fases planificadas).

## Specs

- S1 (bloqueo móvil skills): en "Ver negocio" → negocio → "Editar negocio" →
  pestaña skills, si la cantidad de skills alcanzó el límite del plan, el
  botón "Agregar" debe quedar deshabilitado (no debe aparecer ningún error).
- S2 (bloqueo móvil productos): igual que S1, para la pestaña de productos.
- S3 (centralización, decisión del usuario): los límites por plan (negocios,
  productos, imágenes por producto, videos por negocio, skills, y los flags
  canUploadLogo/canManageImages/canManageVideos/canMarkPrimarySecondary) se
  centralizan en una tabla `ECO.plan_limits` (una fila por plan: `free`,
  `subscribed`, `admin` hoy). Debe ser la única fuente de verdad: los
  triggers de Postgres que hoy hardcodean estos números
  (`enforce_businesses_limit`, `enforce_products_limit`,
  `enforce_skills_limit`, `enforce_product_images_limit`,
  `enforce_videos_limit`) pasan a leer de esta tabla, igual que la UI web y
  la UI móvil. Usuarios sin suscripción (`free`) también consultan esta
  tabla (no quedan como caso especial aparte). La tabla no restringe los
  valores posibles de `plan` a un enum fijo (solo no vacío) para poder
  agregar un nuevo nivel de suscripción en el futuro insertando una fila
  nueva, sin migración de esquema (la lógica de "qué plan le corresponde a
  este usuario" — hoy solo admin/subscribed/free — sigue siendo código, y
  habría que extenderla aparte el día que exista un nivel intermedio).
- S4 (espejo en SQLite): la app móvil mantiene una tabla local `plan_limits`
  (mismas columnas) sincronizada desde la tabla de Supabase, para poder leer
  los límites sin depender de la red en cada render.
- S5 (admin CRUD web): nueva pantalla admin (mismo patrón que "Precios") para
  editar los límites por plan sin tocar la base a mano.
- S6 (web sigue funcionando igual): `getPlanLimits` deja de ser una función
  sincrónica con constantes locales y pasa a leer la tabla (fetch + cache),
  sin cambiar el comportamiento visible hoy (mismos valores).

## Tasks

- [x] T1 — Migración: tabla `ECO.plan_limits` (RLS: lectura para
  anon+authenticated, escritura solo admin) + seed con los valores actuales
  (free 1/1/0/0/1 sin logo/imágenes/videos/primary-secondary; subscribed
  7/7/7/2/10 con logo/imágenes/videos, sin primary-secondary; admin sin
  límite salvo imágenes/videos en 10, con todo habilitado). Reescribir los 5
  triggers de límites para leer de esta tabla. Tests pgTAP: ajustar/agregar
  donde corresponda para que seguir cubriendo los límites (incluir caso de
  cambiar un límite en la tabla y verificar que el trigger lo respeta).
  Route: inline (cambia enforcement existente — riesgo item 1/6, marcar para
  revisión). Spec: S3.
- [x] T2 — Web: reemplazar `plan/limits.ts` + `plan/rules.ts` (hoy
  sincrónico/hardcodeado) por una versión que lee `plan_limits` desde
  Supabase (fetch + cache, mismo patrón que `hasActiveSubscription` en
  `useProfile`/`AppShell`); todos los consumidores actuales
  (BusinessDetailPage, BusinessListPage, rules.ts) seguyen viendo los mismos
  valores que hoy. Spec: S6.
- [x] T3 — Web: pantalla admin "Límites de plan" (CRUD de `plan_limits`,
  mismo patrón que `SubscriptionPricesPage`). Spec: S5.
- [x] T4 — Móvil: migración SQLite `plan_limits` (espejo) + función de sync
  (fetch desde Supabase, upsert local) + función de lectura por plan; wiring
  en `SkillsTab`/`ProductsTab` de `BusinessEditScreen.tsx`: calcular
  "al límite" (plan del dueño: admin/subscribed/free, igual lógica que web)
  y deshabilitar "Agregar" + mostrar contador, sin mostrar ningún error.
  Spec: S1, S2, S4.
- [x] T5 — Verificación: typecheck de todo el repo limpio. `supabase db reset`
  + `supabase test db`: suite completa en verde (Result: PASS), incluyendo el
  nuevo `0020_plan_limits_test.sql` (seed, RLS de lectura/escritura, y que
  cambiar un límite en la tabla cambia el enforcement real del trigger). Dos
  bugs propios corregidos en el camino: UUIDs de prueba inválidos (letra 'p'
  fuera de rango hex) y un `set local "request.jwt.claims"` de admin que no
  se deshacía con `reset role`, haciendo que el trigger siguiera bypasseando
  el límite después de la actualización del admin.

## Log

- L1 (verbatim, resumen de la fase 2 del pedido del usuario): "App móvil.
  Propietario de negocio. Luego de elegir 'ver negocio' y elegir el
  negocio, en la opción 'editar negocio': Revisar que si la cantidad de
  skills alcanzo el limite permitido, se bloquee el botón Agregar, para que
  no aparezca ningún error. [...] Revisar que si la cantidad de productos
  alcanzo el limite permitido, se bloquee el botón Agregar, para que no
  aparezca ningún error."
- L2: Directriz permanente del usuario (aplica a todas las fases, no solo
  esta): la app debe ser parametrizable, los datos necesarios se guardan en
  la base de datos, y cualquier tabla/campo nuevo debe consultarse antes de
  crearlo. Guardada también en memoria de Engram
  (topic_key: eco-parametrizable-schema-consult).
- L3: Decisión del usuario — los límites de catálogo (hoy hardcodeados en
  triggers de Postgres + en `apps/web/src/features/plan/limits.ts`) se
  centralizan en `ECO.plan_limits`, con espejo en SQLite para la app móvil.
  Los usuarios sin suscripción ("free") también consultan esta tabla (no
  quedan hardcodeados aparte); la tabla debe permitir agregar niveles de
  suscripción futuros sin restringir `plan` a un enum fijo.
- L4: Confirmado — también agregar un CRUD admin web para esta tabla (mismo
  patrón que la pantalla de Precios de la Fase 1).
