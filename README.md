# Venta

Punto de venta multi-tenant para kioscos y comercios chicos, construido con Next.js, Drizzle ORM, PostgreSQL y PgBouncer.

## Levantar con Docker Compose

### Requisitos

- Docker y Docker Compose v2

### 1. Variables de entorno (opcional para probar local)

El `docker-compose.yml` trae valores por defecto listos para levantar de inmediato. Si querés personalizar credenciales o configurar Google OAuth:

```bash
cp .env.example .env
```

### 2. Modo producción (build standalone optimizado)

Levanta PostgreSQL 17, PgBouncer (transaction mode), ejecuta las migraciones de Drizzle automáticamente y arranca Next.js en modo producción:

```bash
docker compose up --build
```

La app queda disponible en [http://localhost:3000](http://localhost:3000) (y el healthcheck en `/api/health`).

### 3. Modo desarrollo optimizado (sin hot reload + login mock)

Levanta la misma infraestructura de base de datos, aplica las migraciones y corre el build compilado standalone (`node server.js`, rendimiento equivalente a producción, sin watcher ni hot reload) con `MOCK_AUTH=true`:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

Cuando hagas cambios en el código, reconstruí el servicio `app` con el mismo comando (Docker cachea `node_modules`). Si en algún momento necesitás hot reload, usá `npm run dev` en local (sección "Desarrollo local sin Docker").

### 4. Cargar datos de demostración (opcional)

Con los contenedores levantados, podés cargar el comercio y catálogo demo (`demo@venta.local`):

```bash
docker compose run --rm migrate npx tsx scripts/seed-demo.ts
```

### Comandos útiles

```bash
# Detener servicios
docker compose down

# Detener servicios y borrar la base de datos (volúmenes)
docker compose down -v

# Correr migraciones manualmente
docker compose run --rm migrate

# Ver logs de la app
docker compose logs -f app
```

## Desarrollo local sin Docker

Si preferís correr Next.js en tu máquina usando solo la base de datos en Docker:

```bash
docker compose up -d postgres pgbouncer migrate
npm install
npm run dev
```
