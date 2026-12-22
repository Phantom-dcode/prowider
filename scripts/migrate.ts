/**
 * Applies SQL migrations from prisma/migrations in order.
 *
 * Usage:
 *   npm run db:migrate            # apply pending migrations
 *   npm run db:reset:test         # drop + recreate schema (TEST databases only)
 *
 * Why not `prisma migrate deploy`? Prisma's migration engine binary must be
 * downloaded from binaries.prisma.sh, which is not reachable in every network.
 * The migration files are standard PostgreSQL SQL, so this runner applies them
 * directly. `npx prisma migrate deploy` accepts the same folder on a normal machine.
 */
import "dotenv/config";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";

const MIGRATIONS_DIR = path.join(process.cwd(), "prisma", "migrations");

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const reset = process.argv.includes("--reset");
  const dbName = new URL(url).pathname.replace("/", "");

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    if (reset) {
      // Safety guard: never drop a database unless its name marks it as a test database.
      if (!dbName.endsWith("_test")) {
        throw new Error(`Refusing to reset database "${dbName}": name must end with _test`);
      }
      await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
      console.log(`Reset schema of test database "${dbName}"`);
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS "_app_migrations" (
        "name" TEXT PRIMARY KEY,
        "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`);

    const applied = new Set(
      (await client.query<{ name: string }>(`SELECT name FROM "_app_migrations"`)).rows.map((r) => r.name),
    );

    const dirs = existsSync(MIGRATIONS_DIR)
      ? readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name)
          .sort()
      : [];

    let count = 0;
    for (const name of dirs) {
      if (applied.has(name)) continue;
      const sql = readFileSync(path.join(MIGRATIONS_DIR, name, "migration.sql"), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(`INSERT INTO "_app_migrations" ("name") VALUES ($1)`, [name]);
        await client.query("COMMIT");
        console.log(`Applied ${name}`);
        count++;
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${name} failed: ${(err as Error).message}`);
      }
    }
    console.log(count === 0 ? "Database is up to date." : `Applied ${count} migration(s).`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
