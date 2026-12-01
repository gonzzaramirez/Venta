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

## Tasks

- T1 — [S1,S4,S9] Schema + migración aplicada en Postgres local y verificación estructural. Route: inline. Risk: none. Status: done (commit `3cbdbf7`).
- T2 — [S2,S6] Login con Google: upsert de usuario por `google_sub`, resolución de rol (sin membership = dueño) y aceptación de invitaciones por email. Route: inline. Risk: item 2 (auth/permisos). Status: done (commits `cfc9d74`, `346c25d`; verifier independently passed after fix; native review declined by user for this candidate).
- T3 — [S7] Onboarding paso a paso: crear comercio (nombre, dirección, logo, imagen) e invitar empleados por Gmail. Route: inline. Risk: none. Status: done (commit `6af6aa1`).
- T4 — [S8,S5] Carga de mercadería: categorías y productos con los campos pedidos, UI simple. Route: inline. Risk: none. Status: done (commit `6af6aa1`).
- T5 — [S1,S5] Pantalla de venta rápida: atajos de teclado, pagos, descuento de stock. Route: inline. Risk: none. Status: done (commit `6af6aa1`).
- T6 — [S1,S4] Listados y reportes básicos + proveedores. Route: inline. Risk: none. Status: done (commit `6af6aa1`).
- T7 — [S3,S5] Pulida visual con Cult UI / design system limpio, sin slop. Route: inline. Risk: none. Status: done (commit `6af6aa1`).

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
