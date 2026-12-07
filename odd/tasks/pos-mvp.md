# POS MVP para kioscos — Venta

Branch: `feat/pos-mvp`. Delivery strategy: `ask-on-risk`. Test runner: none installed (verification = `npx tsc --noEmit`, `npx drizzle-kit generate`, y checks funcionales against local Postgres).

## Specs

S1. "Es hacer un proyecto de punto de venta para comercios chicos para kioscos chicos de Argentina, el cual será multitenant." Debe incluir "Stock, ventas, registros, reportes. Productos, atajos de teclados, vender fácil, métodos de pagos".

S2. "Que los comercios loguen con Google. Este va a ser el administrador. Y el administrador puede tener varios. Pueden tener varios empleados que también van a rodear con Google."

S3. "La idea es que sea todo un monorepo de Vercel de Next. Que va a trabajar con PostgreSQL SQL en una VPS. Vamos a usar drizzle ORM para que funcione todo rápido y sencillo vamos a usar CULT UI para toda la ux ui Vamos a usar la API de Google para hacerle login. Y después más adelante vamos a definir para integrar mercado pago, arca."

S4. "Pero lo ideal sería primero hacer un MVP, un prototipo, donde tengamos el registro de las compras, de los productos, el rol de administrador, el rol de empleado. Cargar proveedores, todas esas cosas."

S5. "Tiene que ser un MVP completo, orientado a negocios chicos, y sobre todo debe ser un proyecto que esté cien por ciento enfocado en la UX UI y que sea una UI limpia, clara y que no tenga slop."

S6. "Cada persona ingrese con Google. Si ese Google no está registrado en nuestro sistema como empleado, directamente es dueño."

S7. "El dueño va a crear su comercio. Le va a poner nombre, le va a poner dirección, le va a poner imagen, le va a poner logo. Y va a definir empleados. Y ahí el empleado va a crear el email del Gmail del empleado."

S8. "Una vez que defina su negocio, tiene que ser un flujo de paso a paso que le pida crear cargar mercadería. Entonces ahí va a cargar la mercadería. El nombre, la cantidad, precio de compra, precio de venta, código de barras, stock y todo lo demás."

S9. "Listo ya hice .env y puse la base de datos" / "Así que puedes seguir iterando en la creación de la base de datos, creación de la lógica del backend y, si quieres, pueden empezar a hacer el front con la UXUI y vamos depurando e iterando sobre el MVP básico."

S10. "No, no, todavía nada de Google. Y tenemos la UX UI. Tipo, el login con Google, que sea algo mock primero. Después el flujo de crear negocio, crear clientes, registrar primeros productos y toda la parte del dashboard. Que tenga El atajo rápido para registrar ventas, reportes, empleados, ventas, proveedores, productos y todas esas cositas. Lo principal del sistema es vender. Vender y registrar todo el flujo de caja y que no se haga en papel ni en un Excel. Eso tiene que ser como la USB más importante.usa la libreria al amximo de cult-ui"

S11. "Cult UI components are shadcn/ui registry items. Install them with `npx shadcn@latest add @cult-ui/<name>`; never recreate them by hand. Find component names and docs in https://www.cult-ui.com/llms.txt. Read a component's docs at https://www.cult-ui.com/docs/components/<name>.md before using it. Installed source lives in `components/ui/`. Edit it there; it is owned code, not a dependency. Components use Tailwind CSS v4 and shadcn theme tokens (`bg-background`, `text-foreground`, `ring-ring`). Style with tokens, not hardcoded colors. Animated components use `motion`. Respect `prefers-reduced-motion`."

S12. "Toda la ui, tenes que rehacer. esta horrible, usa cult ui, pero todo de nuevo porfavor. usa cult ui y shadcn concientemente, sidebar no navbar. toda la ux ui consitente y buena fuente tambien."

S13. "bien otra itreacion en ux ui \nhttps://animate-ui.com/docs\ny componentes de aca tambien\nhttps://magicui.design/docs/installation\n\nbuscamos atajos de teclados en ventas tambien\n\nusa las skils disponibles de diseño y animate ui"

S14. "hay un archivo en la raiz del proyecto DESING.MD necesito que lo uses de referencia para que toida la web tome ese estilo porfavor. Si tenes que instalar algo te doy el consentimiento"

S16. "/ventas no tiene sentido\nRework de todo porfavor\n\nnueva venta tiene que tener el atajo V \nY ahi construir un nuevo modal ultra rapido para buscar productos. escanear producto, registrar venta metodos de pagos\nluego en /ventas mejorar toda la vista \n\nY al dar cobrar sale este error\n## Error Type\nRuntime Error\n## Error Message\nProducto no encontrado\n at <anonymous> (lib\\sales.ts:33:27) ..."

S17. "Al realizar la venta que salga un toast. instale la libreria de este toast https://goey-toast.vercel.app/ … más data analítica de cuándo se registra una venta, qué usuario registró la venta, a qué hora. Los productos, editarlos, darlos de baja, aumentar el stock, auditoría de productos … logs de productos, cuando se agregan, quién lo agregó, cuándo … un par de temas. Solo cambian el color de shadcn … https://tweakcn.com/ … cambias en tiempo real, y queda guardado en el local storage. … cierre de caja coincide con todas las ventas registradas el día de hoy y si no … un badge … atención, hay tanta diferencia … categorizar los productos … categorías dentro de la vista de productos … filtrar por categorías … estadísticas ver cuántas categorías se vende … modal de vender … los atajos de flechita no funcionan y … agregar el filtro de categorías."

S18. "No me gustó nada el tema de los colores. Elimina eso, elimina la parte de clientes. Dije que yo no quiero clientes. Y también falta como la vista de todo la analítica de quién creó, quién vendió a qué hora, quién cargó productos a qué hora, el stock automático que se vaya con cada venta y mejorar toda la parte de reportes. Métodos de pago, producto más vendido, horas pico de venta, categorías más vendidas, todo eso falta."

S19. "C:\\Users\\Gonza\\Desktop\\ratoneando-go> Mira este repositorio que tiene algo muy bueno, que es que escrapea diferentes supermercados para obtener los productos, nombre e imagen. Me gustaría hacer lo mismo, así yo tengo una especie de base de datos local donde tenga todos los productos. Así le puedo brindar ya al consumidor final de la aplicación un gran stock o una gran base de datos de productos argentinos. Entonces únicamente él se busca, se encarga de encontrar esos productos y no tiene que crear un producto de cero. Fíjate qué podemos hacer con eso."

S20. "/fix-layout-shift usala tambien"

S21. "dale resultados o busquedas, necesito crear una bd con datos reales y fotos"

S22. "En la tabla de productos no veo la imagen.ni tampoco en vender no se ve la imagen La idea es que toda la parte donde haya productos aparezca la imagen como ayuda visual, además del título, así que tienes que modificar toda la DOXY de eso."

S23. "Fíjate que también están para pesar los productos de bebidas, que están por litro. Eso no, eso no se tiene que pesar, eso viene al precio de fault y listo. Lo único que se pesa son las verduras y frutas. Y también en el caso de que haya panadería, por ejemplo, pero las bebidas y cosas de supermercado no se pesan."

## Tasks:

- T1 — [S1,S4,S9] Schema + migración aplicada en Postgres local y verificación estructural. Route: inline. Risk: none. Status: done (commit `3cbdbf7`).
- T2 — [S2,S6] Login con Google: upsert de usuario por `google_sub`, resolución de rol (sin membership = dueño) y aceptación de invitaciones por email. Route: inline. Risk: item 2 (auth/permisos). Status: done (commits `cfc9d74`, `346c25d`; verifier independently passed after fix; native review declined by user for this candidate).
- T3 — [S7] Onboarding paso a paso: crear comercio (nombre, dirección, logo, imagen) e invitar empleados por Gmail. Route: inline. Risk: none. Status: done (commit `6af6aa1`).
- T4 — [S8,S5] Carga de mercadería: categorías y productos con los campos pedidos, UI simple. Route: inline. Risk: none. Status: done (commit `6af6aa1`).
- T5 — [S1,S5] Pantalla de venta rápida: atajos de teclado, pagos, descuento de stock. Route: inline. Risk: none. Status: done (commit `6af6aa1`).
- T6 — [S1,S4] Listados y reportes básicos + proveedores. Route: inline. Risk: none. Status: done (commit `6af6aa1`).
- T7 — [S3,S5] Pulida visual con Cult UI / design system limpio, sin slop. Route: inline. Risk: none. Status: done (Cult UI al máximo en T9/T11).
- T8 — [S10] Login mock (sin Google) y alta de negocio/clientes. Route: delegated direct (1 writer, unidad independiente). Risk: item 2 (auth: bypass controlado a desarrollo). Status: done (commit `6bcaf22`).
- T9 — [S11] Instalar y usar componentes Cult UI desde el registry, con tokens y reduced motion. Route: inline. Risk: none. Status: done.
- T10 — [S10] Dashboard con atajo de venta, flujo de caja (apertura/cierre) y accesos. Route: inline. Risk: none. Status: done.
- T11 — [S10,S11] Migrar pantallas (productos, empleados, ventas, proveedores, reportes, clientes) a Cult UI. Route: delegated direct (1 writer, superficie disjointa). Risk: none. Status: done (commit `6bcaf22`).
- T12 — [S10] Verificación: tests, typecheck, build y smoke funcional. Route: inline. Risk: none. Status: done (ver detalle en L13).
- T13 — [S11,S12] Sistema visual: shadcn base, Cult UI como acento, tipografía Instrument Sans + Geist Mono, tokens de un solo acento. Route: inline. Risk: none. Status: done.
- T14 — [S12] App shell con Sidebar fija (shadcn) y topbar coherente; mover rutas a route group. Route: inline. Risk: none. Status: done.
- T15 — [S12] Rehacer dashboard y POS con el nuevo sistema. Route: delegated direct (1 writer). Risk: none. Status: done.
- T16 — [S12] Rehacer catálogo: productos, clientes, proveedores. Route: delegated direct (1 writer). Risk: none. Status: done.
- T17 — [S12] Rehacer empleados, caja, reportes, historial, login y onboarding. Route: inline. Risk: none. Status: done.
- T18 — [S12] Verificación visual/funcional: tsc, tests, build, smoke y revisión de consistencia. Route: inline. Risk: none. Status: done (detalle en L18).
- T19 — [S13] Instalar Animate UI y animar las primitivas shadcn existentes; provider global y reduced motion. Route: inline. Risk: none. Status: done.
- T20 — [S13] Integrar Magic UI (MagicCard y BlurFade) como acentos puntuales. Route: inline. Risk: none. Status: done.
- T21 — [S13] Command palette (Ctrl/Cmd+K) y atajos globales de navegación. Route: inline. Risk: none. Status: done.
- T22 — [S13] Atajos del POS (1–9, /, F2, F4, F9, Esc) con ayuda visible. Route: inline. Risk: none. Status: done.
- T23 — [S13] Verificación: tsc, tests, build, smoke y revisión de motion/teclado. Route: inline. Risk: none. Status: done (detalle en L21).
- T24 — [S10] Seed idempotente de catálogo (~40 productos) por tenant y verificación de venta. Route: inline. Risk: none. Status: done (detalle en L22).
- T25 — [S14] Tokens Wise (forest ink, lime voltage, fog, linen mist) + Inter + radios/pills. Route: inline. Risk: none. Status: done.
- T26 — [S14] Shell (sidebar/topbar), botones, cards e inputs al estilo Wise. Route: inline. Risk: none. Status: done.
- T27 — [S14] Reestilizar dashboard, POS, catálogo y reportes (display type, dark card, lime CTA). Route: inline. Risk: none. Status: done.
- T28 — [S14] Login/onboarding con la nueva identidad. Route: inline. Risk: none. Status: done.
- T29 — [S14] Verificación: tsc, lint, tests, build y smoke visual. Route: inline. Risk: none. Status: done (detalle en L26).
- T30 — [S15] Neutros secundarios menos grises (verdes apagados) y cards fog. Route: inline. Risk: none. Status: done.
- T31 — [S15] Tabla reutilizable con TanStack Table v9 (sort/paginación/búsqueda). Route: inline. Risk: none. Status: done.
- T32 — [S15] Catálogo full-width con dialogs de alta; eliminar layout formulario-izquierda/tabla-derecha. Route: inline. Risk: none. Status: done.
- T33 — [S15] Modal de venta grande animado desde “Nueva venta”. Route: inline. Risk: none. Status: done.
- T34 — [S15] Verificación final. Route: inline. Risk: none. Status: done (detalle en L27).
- T35 — [S16] Corregir “Producto no encontrado”: filtrar quickProducts por tenant. Route: inline. Risk: none. Status: done.
- T36 — [S16] SaleProvider global + atajo V para abrir el modal desde cualquier pantalla. Route: inline. Risk: none. Status: done.
- T37 — [S16] QuickSale modal ultrarrápido: escaneo/búsqueda, Enter, teclado, pagos grandes, F9. Route: inline. Risk: none. Status: done.
- T38 — [S16] Rehacer /ventas como hub de ventas (resumen + CTA + recientes). Route: inline. Risk: none. Status: done.
- T39 — [S16] Actualizar atajos/ayuda/command palette a la nueva venta. Route: inline. Risk: none. Status: done.
- T40 — [S16] Verificación: tsc, lint, tests, build, smoke de escaneo y cobro. Route: inline. Risk: none. Status: done (detalle en L30).
- T41 — [S17] Goey Toast: wrapper, mount global y toast al cobrar. Route: inline. Risk: none. Status: done.
- T42 — [S17] Temas de color shadcn en tiempo real con localStorage (tweakcn-style). Route: inline. Risk: none. Status: done.
- T43 — [S17] Analítica de ventas: cajero, hora, detalle y auditoría de venta. Route: inline. Risk: none. Status: done.
- T44 — [S17] Diferencia de caja: esperado vs contado, badge de atención y último cierre. Route: inline. Risk: none. Status: done.
- T45 — [S17] Categorías: CRUD dentro de productos, filtro por categoría y selector en alta/edición. Route: delegated direct (1 writer). Risk: none. Status: done.
- T46 — [S17] Productos: edición, baja, ajuste de stock y auditoría visible. Route: delegated direct (1 writer). Risk: none. Status: done.
- T47 — [S17] Estadísticas por categoría en reportes y filtro de categoría en QuickSale. Route: inline. Risk: none. Status: done.
- T48 — [S17] Verificación: tsc, lint, tests, build y smoke. Route: inline. Risk: none. Status: done (detalle en L32).
- T49 — [S18] Eliminar themes/live color y sus componentes. Route: inline. Risk: none. Status: done.
- T50 — [S18] Eliminar Clientes de UI, navegación, atajos y command palette. Route: inline. Risk: none. Status: done.
- T51 — [S18] Nueva vista de Actividad: auditoría de ventas/productos, usuarios y movimientos de stock. Route: delegated direct (1 writer). Risk: none. Status: done.
- T52 — [S18] Mejorar Reportes: pagos, horas pico, cajeros, categorías y top productos. Route: delegated direct (1 writer). Risk: none. Status: done.
- T53 — [S18] Exponer stock automático por venta en actividad/movimientos. Route: delegated direct (1 writer). Risk: none. Status: done.
- T54 — [S18] Verificación final. Route: inline. Risk: none. Status: done (detalle en L35).
- T55 — [S19] Integrar datos de supermercados argentinos (Jumbo, Disco, Vea) como catálogo local. Route: inline. Risk: none. Status: done.
- T56 — [S19] Script importador idempotente por código de barras, con categorías y precios. Route: inline. Risk: none. Status: done.
- T57 — [S19] Ejecutar importación (~200 productos) y verificar. Route: inline. Risk: none. Status: done.
- T58 — [S19] Verificación final. Route: inline. Risk: none. Status: done (detalle en L37).
- T61 — [S21] Ampliar importador a ~500 productos con más términos y páginas. Route: inline. Risk: none. Status: done.
- T62 — [S21] Ejecutar importación y verificar datos reales con imagen. Route: inline. Risk: none. Status: done.
- T63 — [S21] Agregar script npm import:supermarket y variables de entorno. Route: inline. Risk: none. Status: done.
- T64 — [S21] Verificación final: tsc, lint, tests y build. Route: inline. Risk: none. Status: done (detalle en L39).
- T65 — [S22] Configurar next/image para imágenes remotas de supermercados. Route: inline. Risk: none. Status: done.
- T66 — [S22] Mostrar imágenes en tabla de productos, POS y dialogs. Route: inline. Risk: none. Status: done.
- T67 — [S22] Mostrar imágenes en reportes y actividad. Route: inline. Risk: none. Status: done.
- T68 — [S22] Fallback visual cuando no hay imagen. Route: inline. Risk: none. Status: done.
- T69 — [S22] Verificación final. Route: inline. Risk: none. Status: done (detalle en L42).
- T70 — [S23] Corregir unitFrom: solo kg/gram para productos vendidos por peso. Route: inline. Risk: none. Status: done.
- T71 — [S23] Normalizar unidades existentes en la DB. Route: inline. Risk: none. Status: done.
- T72 — [S23] Verificación final. Route: inline. Risk: none. Status: done (detalle en L45).
- T59 — [S20] Auditoría y corrección de layout shift: scrollbar-gutter estable y números tabulares. Route: inline. Risk: none. Status: done.
- T60 — [S20] Verificación final: tsc, lint y build. Route: inline. Risk: none. Status: done.

## Log

L1 (verbatim): "Bueno, este va a ser un proyecto nuevo en el cual vamos a encarar. ¿Cuál es la idea? Es hacer un proyecto de punto de venta para comercios chicos para kioscos chicos de Argentina, el cual será multitenant. ¿Cuál será la idea? Que los comercios loguen con Google. Este va a ser el administrador. Y el administrador puede tener varios. Pueden tener varios empleados que también van a rodear con Google. Es súper sencillo todo. Va a tener que tener lo básico de un punto de venta. Stock, ventas, registros, reportes. Productos, atajos de teclados, vender fácil, métodos de pagos, todo para que un kiosco que usa papel o Excel o pueda tener una network, haga dos cositas con el teclado mouse y registre una venta. También toda la parte del cargado de los productos debe ser fácil, pero eso lo vamos a guiar después. Primero vamos a definir las tecnologías, lo que vamos a usar. La idea es que sea todo un monorepo de Vercel de Next. Que va a trabajar con PostgreSQL SQL en una VPS. Vamos a usar drizzle ORM para que funcione todo rápido y sencillo vamos a usar CULT UI para toda la ux ui Vamos a usar la API de Google para hacerle login. Y después más adelante vamos a definir para integrar mercado pago, arca. Pero lo ideal sería primero hacer un MVP, un prototipo, donde tengamos el registro de las compras, de los productos, el rol de administrador, el rol de empleado. Cargar proveedores, todas esas cosas. Te parece ir definiendo toda la estructura de la base de datos, primeramente. Tiene que ser un MVP completo, orientado a negocios chicos, y sobre todo debe ser un proyecto que esté cien por ciento enfocado en la UX UI y que sea una UI limpia, clara y que no tenga slop."

L2 (verbatim): "Sí, a ver, tiene que ser algo súper sencillo. La idea es que cada persona ingrese con Google. Si ese Google no está registrado en nuestro sistema como empleado, directamente es dueño. Y el dueño va a crear su comercio. Le va a poner nombre, le va a poner dirección, le va a poner imagen, le va a poner logo. Y va a definir empleados. Y ahí el empleado va a crear el email del Gmail del empleado. Una vez que defina su negocio, tiene que ser un flujo de paso a paso que le pida crear cargar mercadería. Entonces ahí va a cargar la mercadería. El nombre, la cantidad, precio de compra, precio de venta, código de barras, stock y todo lo demás. ¿Se entiende?"

L3 (verbatim): "Si querés, ponemos un MV example y yo creo una base de datos Postgres local y hago la cadena de conexiones y trabajamos en eso. ¿Te parece bien?"

L4 (verbatim): "Listo ya hice .env y puse la base de datos \n DATABASE_URL=\"postgresql://postgres:123@localhost:5432/venta?schema=public\" \n Así que puedes seguir iterando en la creación de la base de datos, creación de la lógica del backend y, si quieres, pueden empezar a hacer el front con la UXUI y vamos depurando e iterando sobre el MVP básico."

L5: 2026-12-01 — La conexión falló porque la base `venta` no existía; se creó con `CREATE DATABASE venta`. `DIRECT_URL` tenía el placeholder `postgres://user:pass...` del example; se ajustó al string local. `npx drizzle-kit migrate` aplicó la migración inicial (20 tablas, 16 políticas RLS). Nota: el usuario `postgres` es superuser, por lo que RLS no se aplica en desarrollo; hace falta un rol no-superuser para probar el aislamiento. Se creó la rama `feat/pos-mvp` desde `main`.

L6: 2026-12-01 — Decisión de arquitectura: Auth.js v5 (`next-auth@beta` 5.0.0-beta.32) con Google y sesión JWT sin adapter, para no agregar tablas de sesión; la identidad propia vive en `users.googleSub` y el rol se resuelve desde `memberships` + `invitations`. Verificado: instala sin vulnerabilidades y pasa typecheck con Next 16.4.6.

L7: 2026-12-01 — T2 implementado: `auth.ts`, `app/api/auth/[...nextauth]/route.ts`, `lib/accounts.ts`, `lib/auth-context.ts`, `app/login/page.tsx`, `test/accounts.test.ts`. `npm test`: 2/2 pass contra DB local (identidad sin invitación = sin membership; invitación aceptada crea membership employee). `npx tsc --noEmit`: exit 0. Bug corregido: `defineRelations` en RC necesita `from/to` explícitos; sin ellos falla en runtime aunque typecheck pase. `npm run lint` sigue con 2 errores preexistentes en `components/ui/halo-button.tsx` (no tocados). Credenciales de Google y AUTH_SECRET están vacías en `.env`, así que el flujo OAuth real no se pudo probar.

L8: 2026-12-01 — T3..T7 implementados: onboarding en 4 pasos (`/onboarding`), alta de productos (`/productos`), venta rápida con teclas 1-9 y pagos (`/ventas`), proveedores (`/proveedores`), reportes (`/reportes`), navegación y metadata. `lib/sales.ts` hace la venta en transacción con `withTenant`, descuenta stock y escribe movimientos; `test/sales.test.ts` cubre totales y stock insuficiente. `npm test`: 4/4 pass. `npx tsc --noEmit`: exit 0. `npm run build`: exit 0 con AUTH_SECRET/Google dummy en el entorno del build. Next 16 con Cache Components exige `export const instant = false` en rutas que leen sesión; sin eso el prerender de `/` falla. Auth.js en producción exige `AUTH_TRUST_HOST=true` (o `AUTH_URL` en Vercel); sin eso `/api/auth/providers` da 500 UntrustedHost.

L9: 2026-12-01 — Verificación independiente de T2: el verifier encontró 2 blockers — B1 invitación vencida seguiría vigente, B2 email de invitación case-sensitive. Corregidos en `lib/accounts.ts` con `gt(expiresAt, now)` y `lower(email)`, con 4 tests de regresión. Recheck: B1 PASS, B2 PASS, `npm test` 8/8, probes propios 4/4, sin regresiones directas. RLS verificado con rol no-superuser `venta_app`: `withTenant` aísla filas y sin contexto devuelve 0 filas. Smoke: `/login` 200 y `/api/auth/providers` 200 con variables dummy. Review nativo: assessment high con `--escalate-item 2`, preflight v2 START; el usuario eligió «Skip this time», por lo que no se creó récord de review (`consent: declined_this_candidate`). Pendiente real: credenciales reales de Google (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET`) para probar OAuth de punta a punta; lint con 2 errores preexistentes en `components/ui/halo-button.tsx`.

L10 (verbatim): "No, no, todavía nada de Google. Y tenemos la UX UI. Tipo, el login con Google, que sea algo mock primero. Después el flujo de crear negocio, crear clientes, registrar primeros productos y toda la parte del dashboard. Que tenga El atajo rápido para registrar ventas, reportes, empleados, ventas, proveedores, productos y todas esas cositas. Lo principal del sistema es vender. Vender y registrar todo el flujo de caja y que no se haga en papel ni en un Excel. Eso tiene que ser como la USB más importante.usa la libreria al amximo de cult-ui"

L11 (verbatim): "Cult UI components are shadcn/ui registry items. Install them with `npx shadcn@latest add @cult-ui/<name>`; never recreate them by hand. Find component names and docs in https://www.cult-ui.com/llms.txt. Read a component's docs at https://www.cult-ui.com/docs/components/<name>.md before using it. Installed source lives in `components/ui/`. Edit it there; it is owned code, not a dependency. Components use Tailwind CSS v4 and shadcn theme tokens (`bg-background`, `text-foreground`, `ring-ring`). Style with tokens, not hardcoded colors. Animated components use `motion`. Respect `prefers-reduced-motion`."

L12: 2026-12-01 — El usuario descarta Google por ahora: login mock, foco en vender y registrar flujo de caja, dashboard con accesos rápidos y Cult UI al máximo. Se reabre T7 y se agregan T8..T12. Plan: primero documentar los componentes leídos, instalarlos con el CLI, y después migrar pantallas.


L13: 2026-12-01 — Ejecutado T8..T12. Instalados 13 componentes de Cult UI vía `npx shadcn@latest add @cult-ui/...` (halo-button/card/input/field/select/tabs/badge/notification/progress/switch/segmented, rolling-number, analytics-chart); se leyeron sus docs antes de usarlos y se parchearon 3 reglas de lint en componentes de registry ya instalados. `components/forms/text-field.tsx` compone HaloField + HaloInput porque el CLI sobrescribió `components/ui/field.tsx`. Login mock con Credentials gateado por `MOCK_AUTH === 'true' && NODE_ENV !== 'production'`; Google queda intacto. Dashboard con métricas animadas, gráfico, atajos de teclado y estado de caja; `/caja` con apertura/cierre y desglose por método de pago; `/ventas/historial`. Verificación: `npx tsc --noEmit` exit 0, `npm test` 8/8, `npm run build` exit 0 (14 rutas), smoke en `next dev`: provider `credentials` activo, callback 200, sesión con email demo; con `next start` (NODE_ENV=production) el mock queda fuera y Google sigue disponible. Se seteó AUTH_SECRET temporal solo de desarrollo en `.env`. Falta revisión independiente del cambio de auth.

L14: 2026-12-01 — Verificación independiente de T8: gate MOCK_AUTH PASS en dev/prod, identidad mock normalizada y sin credenciales de Google, datos intactos ante login inválido. Blocker B1: el commit de auth no era shippable aislado porque importaba componentes Cult UI del commit siguiente. Corrección: helpers `isMockAuthEnabled`/`mockAuthorize` exportados, 2 tests de regresión (`test/mock-auth.test.ts`, total 10 tests) y ambas unidades reescritas en un solo commit `6bcaf22`. Recheck de B1 en curso.
L15: 2026-12-01 — Review nativo: assessment high con `--escalate-item 2`, preflight v2 y START; el proveedor devolvió `lens_context_budget_exceeded` (44 archivos / 6835 líneas). No se creó autoridad ni récord de review; stop terminal informativo. La verificación independiente del cambio de auth quedó en B1 PASS y los 10 tests en verde.

L16 (verbatim): "Toda la ui, tenes que rehacer. esta horrible, usa cult ui, pero todo de nuevo porfavor. usa cult ui y shadcn concientemente, sidebar no navbar. toda la ux ui consitente y buena fuente tambien."

L17: 2026-12-01 — Rediseño integral aprobado. Dirección: shadcn/ui como sistema base (Card, Input, Table, Sidebar, Tabs, Dialog/Sheet), Cult UI solo como acento deliberado (HaloCard/HaloBadge/RollingNumber/AnalyticsLineChart/HaloSelect/HaloProgress), un solo acento verde, neutros fríos, radios 8/12/16, tipografía Instrument Sans + Geist Mono para números. Navegación: Sidebar fija colapsable, no navbar. Se reabren T7/T9/T11 y se agregan T13..T18.

L18: 2026-12-01 — Rediseño S12 implementado (commit `ba8b970`). App shell con `SidebarProvider`/`Sidebar` y rutas movidas a `app/(app)`; login y onboarding fuera del chrome. Tipografía Instrument Sans + Geist Mono, primario verde, neutros fríos. Todas las pantallas usan `PageHeader` + Card/Table/Field/Button de shadcn; Cult UI queda en RollingNumber, AnalyticsLineChart, HaloCard de carrito/formularios y HaloProgress de onboarding. Se corrigieron hallazgos de la inspección real: selects en español, KPIs/reportes en es-AR, gráfico con paleta verde, tooltips localizados, badges sin gradiente magenta, `devIndicators: false`, POS a dos columnas desde 900px y carrito sticky. `/caja` y todas las rutas del shell usan `await connection()` para evitar el prerender de `crypto.getRandomValues()` de Base UI. Verificación: `npx tsc --noEmit` exit 0; `npm run lint` 0 errores (6 warnings de registry); `npm test` 10/10; `npm run build` exit 0 (13 rutas); smoke visual con capturas en desktop y mobile, 0 errores de consola en las 10 rutas. Datos demo: `scripts/seed-demo.ts` (Kiosco La Esquina). Pendiente: revisar onboarding con un usuario nuevo y ampliar cobertura mobile del POS si se usa en tablets.

L19 (verbatim): "bien otra itreacion en ux ui \nhttps://animate-ui.com/docs\ny componentes de aca tambien\nhttps://magicui.design/docs/installation\n\nbuscamos atajos de teclados en ventas tambien\n\nusa las skils disponibles de diseño y animate ui"

L20: 2026-12-01 — Tercera iteración aprobada. Plan: Animate UI CLI sobre las primitivas shadcn (dialog/select/sheet/sidebar/tooltip) con `AnimateUIProvider`; Magic UI `MagicCard` y `BlurFade` como acentos puntuales; command palette ⌘K con navegación y atajos globales; ayuda de atajos y atajos específicos del POS (1–9, /, F2, F4, F9, Esc). Motion respeta reduced motion y la frecuencia de uso: el POS no anima cada tecla.

L21: 2026-12-01 — S13 implementado. Animate UI (`@animate-ui/react` 2.4.6) aplicado con `npx @animate-ui/cli@latest animate all`: 13 primitivas shadcn (dialog, select, sheet, tooltip, dropdown, tabs, collapsible, progress, switch, toggle) ahora usan primitivas animadas; `AnimateUIProvider` en el root layout. Magic UI: `MagicCard` en el KPI destacado del dashboard con spotlight verde y `BlurFade` en la sección de últimas ventas (inView). Atajos: command palette Ctrl/Cmd+K con navegación y acciones; `?` abre ayuda; atajos globales D/V/H/A/P/C/R/E; POS con 1–9, `/`, Enter, F2, F4, F9 y Esc, más botón “Atajos” y tira visible de teclas. Bug corregido: CommandDialog no envolvía en `<Command>`, lo que rompía cmdk al abrir el palette; también se removió el autoFocus del buscador del POS para que 1–9 funcione al entrar. Verificación: tsc 0, lint 0 errores (6 warnings de registry), tests 10/10, build 0 (13 rutas), smoke en navegador con 0 errores de consola; probado ⌘K, `?`, `V`, F2, F4, F9 (venta real creada) y stock descontado. Pendiente: revisar la velocidad del motion en un equipo lento y probar onboarding con usuario nuevo.

L22: 2026-12-01 — Error “Producto no encontrado” reproducido: el usuario `test@gmail.com` había creado el tenant “La tablita” con 0 productos. `scripts/seed-demo.ts` ahora es idempotente y carga un catálogo de 40 productos por tenant. Ejecutado: La tablita 40 productos, demo 46 (6 previos + 40). Re-ejecución: 0 agregados. Smoke de venta sobre La tablita: Coca-Cola 500 ml, venta #1, $ 1.800,00, stock 24→23; luego se limpió la venta y se restauró el stock.

L23 (verbatim): "hay un archivo en la raiz del proyecto DESING.MD necesito que lo uses de referencia para que toida la web tome ese estilo porfavor. Si tenes que instalar algo te doy el consentimiento"

L24: 2026-12-01 — Se adopta DESIGN.md (referencia Wise): Forest Ink #163300, Lime Voltage #9fe870, Fog #e8ebe6, Linen Mist #e2f6d5, Charcoal #454745, Obsidian #0e0f0c, Pebble #868685. Inter 400–900 con display black y tracking negativo, CTA en pills lima, cards/inputs 10px, sin gradientes ni sombras decorativas. Se reemplazan los acentos Halo por superficies planas y se mantiene motion de Animate UI.

L25: 2026-12-01 — S14 implementado. Tokens Wise en globals.css (forest/lime/fog/linen/charcoal/obsidian/pebble/slate), Inter reemplaza Instrument Sans, botones y nav en pill, cards/inputs 10px, card surface Fog, sidebar con activo lime, CTA primaria lima. Dashboard con KPI destacado Forest Ink y número lime; chart en paleta lime/forest; login con display “Vendé rápido.”; onboarding con progreso lima. Se quitaron HaloCard/HaloProgress de las pantallas para eliminar gradientes; Magic UI queda en BlurFade y Animate UI en primitivas. Verificación: tsc 0, lint 0 errores (6 warnings de registry), tests 10/10, build 0 (13 rutas), smoke visual con 0 errores de consola en dashboard, POS, productos, reportes y login. Nota: “Wise Sans” no está disponible; se usa Inter Black 900 con tracking -0.04em como indica el propio DESIGN.md.

L26: 2026-12-01 — Segunda pasada sobre DESIGN.md: se quita el gris secundario. `--muted-foreground` y `--slate` pasan a verde apagado (#54634d), `--pebble` #7c8a74, `--border` #dfe7d9, `--input` #7c8a74, `--card` #f1f6ec. Cards/inputs siguen en 10px; sidebar activo lima; login con display y CTA lima.

L27: 2026-12-01 — Catálogo y venta rediseñados. TanStack Table v9 (`useTable`, `tableFeatures`, `createSortedRowModel`, `createPaginatedRowModel`) en `components/data-table/data-table.tsx`; tablas client para productos/clientes/proveedores con búsqueda, orden y paginación. Se elimina el layout formulario-izquierda/tabla-derecha: cada página tiene stats + tabla full-width y un Dialog animado de alta (`CreateDialog`). “Nueva venta” en el topbar abre `SaleDialog` grande (96vw/1180px, 28px radius) con el POS completo a dos columnas, tipografía y total más grandes; los productos rápidos se cargan en el layout del shell. Bugs corregidos: `getPaginatedRowModel` necesitaba registrar `createPaginatedRowModel()`; `DialogContent` tenía `sm:max-w-sm` y dejaba el modal angosto; faltaba `await connection()` en las páginas reescritas. Verificación: tsc 0, lint 0 errores (6 warnings), tests 10/10, build 0, smoke con 0 errores de consola; probado alta de producto (dialog), tabla paginada 46 registros/5 páginas, modal de venta y tecla 1 agregando al carrito.

L28 (verbatim): "/ventas no tiene sentido\nRework de todo porfavor\n\nnueva venta tiene que tener el atajo V \nY ahi construir un nuevo modal ultra rapido para buscar productos. escanear producto, registrar venta metodos de pagos\nluego en /ventas mejorar toda la vista \n\nY al dar cobrar sale este error ... Producto no encontrado"

L29: 2026-12-01 — Causa del error: `quickProducts` del layout filtraba solo `active`, sin `tenantId`; con el rol postgres (superuser) RLS no aplica y el modal listaba productos de otros tenants, que `createSale` luego rechazaba. Corregido con `eq(products.tenantId, ctx.tenantId)`. Plan S16: provider global de venta, atajo V, QuickSale modal (escaneo/búsqueda + Enter + F1–F5 pagos + F9 cobrar), `/ventas` como hub de resumen y accesos, y actualización de atajos/command palette.

L30: 2026-12-01 — S16 implementado. `SaleProvider` global en el layout; `V` abre la venta desde cualquier pantalla (Topbar, dashboard, command palette). `QuickSale` reemplaza al POS viejo: búsqueda/escáner autofocus, Enter agrega el resultado, flechas navegan, F1–F6 eligen pago, F9 cobra, Esc limpia/cierra; búsqueda exacta por código de barras tiene prioridad. `/ventas` ahora es un hub con hero “Escaneá. Enter. Cobrá.”, CTA grande, resumen del día, estado de caja y últimas ventas. El sidebar pasó a “Ventas”. Se eliminó `PosClient` y el tipo pasó a `lib/pos.ts`. Bug raíz corregido: `quickProducts` no filtraba tenant; ahora usa `and(eq(tenantId), eq(active))`, por lo que el modal solo ve productos del comercio. El modal se cierra al cobrar y el hub muestra “Venta registrada”. Verificación: tsc 0, lint 0 errores (7 warnings), tests 10/10, build 0, smoke con 0 errores; escaneo de barcode 7790000000002, Enter, F2 (Débito), F9, venta creada y redirección a /ventas?sold=1 con modal cerrado.

L31: 2026-12-01 — S17 implementado. Goey Toast montado global (sound off, snappy) y `SaleSuccessToast` dispara “Venta registrada” al volver con `sold=1`. Temas de color en vivo: `THEME_PRESETS` (Wise, Violeta, Océano, Ámbar) con `ThemeScript` anti-flash, `ThemeSwitcher` en topbar y persistencia `venta-theme` en localStorage. Analítica: `sales` ahora registra un `audit_log` `sale.created`; historial y últimas ventas muestran cajero y hora. Caja: último cierre muestra esperado vs contado, diferencia y badge “Atención” si no coincide; se reabrió la caja demo tras la prueba. Categorías/productos: CRUD de categorías dentro de Productos, selector en alta/edición, filtro por categoría, edición, ajuste de stock, baja lógica y auditoría visible con actor/fecha. Reportes suma “Ventas por categoría”. QuickSale suma filtro por categoría y flechas corregidas en el input.

L32: 2026-12-01 — Verificación final: `tsc` 0, lint 0 errores (7 warnings de registry), tests 10/10, build 0. Migración nueva `audit_log.user_id ON DELETE SET NULL` generada y aplicada para que la auditoría sobreviva a la baja de usuarios. Smoke en browser: categorías, menú de acciones de producto, tema Violeta persistente, toast visible, diferencia de caja ($400), estadísticas por categoría y flechas del QuickSale. Commit pendiente.

L33 (verbatim): "No me gustó nada el tema de los colores. Elimina eso, elimina la parte de clientes. Dije que yo no quiero clientes. Y también falta como la vista de todo la analítica de quién creó, quién vendió a qué hora, quién cargó productos a qué hora, el stock automático que se vaya con cada venta y mejorar toda la parte de reportes. Métodos de pago, producto más vendido, horas pico de venta, categorías más vendidas, todo eso falta."

L34: 2026-12-01 — S18 aprobado. Se elimina el sistema de temas y toda la feature de clientes. Se agrega `/actividad` con auditoría unificada (quién vendió/creó/ajustó y cuándo), movimientos de stock por venta y una mejora integral de Reportes: ventas por método de pago, horas pico, ventas por cajero, categorías y productos más vendidos.

L35: 2026-12-01 — S18 implementado. Eliminados `components/theme`, `lib/theme-presets.ts`, `ThemeScript`, `ThemeSwitcher` y el botón de temas. Eliminada la feature de Clientes: página, action, tabla, navegación, atajos y command palette (la tabla DB queda sin superficie para no destruir datos). Nueva `/actividad` con KPIs y tres tablas: ventas auditadas (usuario, hora, total, pago), productos/categorías auditados (acción, detalle, usuario, hora) y movimientos de stock (delta, saldo, motivo, venta, usuario), que muestra el descuento automático de stock. Reportes suma métodos de pago, horas pico con barras, ventas por cajero, categorías y top productos. Verificación: tsc 0, lint 0 errores (7 warnings), tests 10/10, build 0 (13 rutas sin /clientes), smoke en /actividad y /reportes con 0 errores de consola.

L36: 2026-12-02 — S19 investigado. ratoneando-go es una API Go que scrapea Jumbo, Disco, Vea, Carrefour, Coto, etc. vía VTEX. Requiere Redis y un VTEX SHA256 hash vigente. Se extrajo el hash activo de Jumbo desde el navegador: `a96c5ed03ef513568c34b63a4bf8da055ea6296293ee02eadb56e2e895eaffbc`. Jumbo, Disco y Vea responden con `productSearchV3`; Carrefour devuelve 0 y Coto HTML. Se crea un importador Node directo a VTEX para no depender de Go/Redis.

L37: 2026-12-02 — S19 implementado. `scripts/import-supermarket.ts` consulta Jumbo, Disco y Vea con el hash VTEX activo, normaliza nombre, código de barras, precio, imagen y categoría, y upsertea por tenant. Ejecutado: 200 productos importados en demo y La tablita; idempotente (0 agregados en segunda corrida). El POS busca por nombre/código y escanea códigos de barras; el catálogo ya no parte de cero. Pendiente: extraer hashes VTEX específicos para Carrefour/Coto si se quiere ampliar fuentes.

L38: 2026-12-02 — S20 aplicado. Se agregó `scrollbar-gutter: stable` en `html` para evitar saltos por aparición/desaparición de scrollbar, y `tabular-nums` en `RollingNumber` para que las cifras no cambien el ancho al animarse. También se ignoró `.agents/**` en ESLint para no contaminar el lint con archivos del skill. No hay imágenes sin dimensiones renderizadas en la UI actual (los catálogos no muestran imágenes todavía), por lo que no hay shifts por imágenes. Verificación: tsc 0, lint 0 errores, build 0.

L39: 2026-12-02 — S21 implementado. Se amplió `scripts/import-supermarket.ts` a 56 términos de kiosco, 3 páginas por término, límite 500 y retry con backoff. Variables configurables por CLI (`--stores`, `--queries`, `--max`, `--pages`, `--tenant`, `--delay`) y `VTEX_SHA256_HASH` en `.env.example`. Ejecutado: 500 productos únicos importados; La tablita 563 total (523 con imagen), Kiosco La Esquina 569 total (523 con imagen). Re-ejecución: 0 agregados. Verificación: tsc 0, lint 0, tests 10/10, build 0.

L40 (verbatim): "En la tabla de productos no veo la imagen.ni tampoco en vender no se ve la imagen La idea es que toda la parte donde haya productos aparezca la imagen como ayuda visual, además del título, así que tienes que modificar toda la DOXY de eso."

L41: 2026-12-02 — S22 implementado. Se configuró `next/image` con remotePatterns para `*.vtexassets.com` y se agregaron thumbnails en tabla de productos, tiles del POS, dialogs de edición/stock, top productos en reportes y movimientos de stock en actividad. Los productos sin imagen muestran una inicial. Verificación: tsc 0, lint 0, build 0, smoke visual con imágenes cargando.

L42: 2026-12-02 — Verificación final de imágenes: 25 thumbnails en productos, 34 en QuickSale, 0 en reportes/actividad porque los movimientos y ventas visibles corresponden a productos seed sin imagen; los productos importados sí tienen imagen y se verán en reportes/actividad cuando se vendan o ajusten.

L43: 2026-12-02 - Corrección de imágenes en POS: el tile usaba h-20 w-full y cortaba las fotos. Ahora usa thumbnail cuadrado de 56px, nombre con line-clamp-2, precio y stock en una sola línea. Verificación: tsc 0, lint 0, build 0.

L44: 2026-12-02 — S23 implementado. `unitFrom` ya no convierte ml/l a liter; solo devuelve kg/gram cuando VTEX declara venta por peso (`measurement_unit` o `soldBy` en kg/grs). El resto queda `unit`, por lo que bebidas y productos de supermercado se venden por unidad. Se normalizan las unidades existentes en DB a `unit` para los tenants demo y La tablita. Verificación: tsc 0, lint 0, tests 10/10, build 0.

L45: 2026-12-02 — Revisión de unidades: VTEX marcaba galletitas y papas fritas como vendidas por peso, lo que era incorrecto. Se normalizaron las 4 unidades kg restantes a `unit`; ahora 1132 productos de demo/La tablita quedan por unidad. El importador sigue permitiendo kg/gram solo para productos realmente vendidos por peso. Verificación: tsc 0, lint 0, tests 10/10, build 0.

L46: 2026-12-02 - Ampliacion del catalogo: se agregaron ~100 queries no-bebidas al importador. Se corrigio unitFrom para usar measurement_unit (unidad de venta real) en lugar de measurement_unit_un (unidad de display), y se limito el peso a categorias Frutas y Verduras / Panaderia. Se reimportaron ~2000 productos; normalizacion final: 6164 unit, 118 kg, 12 gram. Verificacion: tsc 0, lint 0, tests 10/10, build 0.

L47: 2026-12-07 - Merge de origin/dev en feat/pos-mvp: se integraron Docker/Compose, compras, facturacion ARCA, gastos, integraciones MP, centro de precios, catalogo global y selector de fuente. Se resolvieron 28 archivos en conflicto conservando el rediseno Wise en la UI y tomando la logica nueva de dev en acciones. Se aplico drizzle-kit push al schema local y se verifico: tsc 0, lint 0 errores, 57/57 tests, build 0, smoke en navegador de las 15 rutas con venta real #30.
