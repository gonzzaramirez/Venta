import 'dotenv/config';
import { Client } from 'pg';

const appUser = process.env.APP_DB_USER ?? 'venta_app';
const appPassword = process.env.APP_DB_PASSWORD ?? 'venta_app';
const directUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL;

function assertValidIdentifier(value: string, label: string) {
  if (!/^[a-z_][a-z0-9_]*$/i.test(value)) {
    throw new Error(`${label} inválido: ${value}`);
  }
}

async function main() {
  if (!directUrl) throw new Error('DIRECT_URL o DATABASE_URL es obligatorio');
  assertValidIdentifier(appUser, 'APP_DB_USER');

  const client = new Client({ connectionString: directUrl });
  await client.connect();
  try {
    const escapedPassword = appPassword.replace(/'/g, "''");
    const { rows } = await client.query('select 1 from pg_roles where rolname = $1', [appUser]);
    if (rows.length === 0) {
      await client.query(
        `CREATE ROLE "${appUser}" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '${escapedPassword}'`,
      );
    } else {
      await client.query(
        `ALTER ROLE "${appUser}" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '${escapedPassword}'`,
      );
    }

    await client.query(`GRANT USAGE ON SCHEMA public TO "${appUser}"`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "${appUser}"`);
    await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "${appUser}"`);
    await client.query(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "${appUser}"`,
    );
    await client.query(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO "${appUser}"`,
    );
    console.log(`RLS app role "${appUser}" ensured (NOBYPASSRLS).`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('ENSURE_APP_ROLE_FAILED', error);
  process.exit(1);
});
