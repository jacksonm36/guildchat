import { loadRootEnv } from "./load-root-env";
import { disconnectPrisma, prisma } from "./client";

loadRootEnv();

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error(
    "DATABASE_URL is not set. Copy .env.example to .env and configure a PostgreSQL connection string.",
  );
  process.exit(1);
}

try {
  await prisma.$queryRaw`SELECT 1`;
  console.log("Database connection OK:", maskDatabaseUrl(databaseUrl));
  process.exit(0);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error("Cannot reach the database.\n");
  console.error(message);
  console.error("\nLocal dev (no Docker): install PostgreSQL and create the database, e.g.");
  console.error("  winget install PostgreSQL.PostgreSQL.17");
  console.error('  psql -U postgres -c "CREATE DATABASE guildchat;"');
  console.error("\nOr use a free hosted Postgres (Neon, Supabase) and set DATABASE_URL in .env.");
  console.error("\nThen run: pnpm db:setup");
  process.exit(1);
} finally {
  await disconnectPrisma();
}

function maskDatabaseUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) parsed.password = "****";
    return parsed.toString();
  } catch {
    return url.replace(/:([^:@/]+)@/, ":****@");
  }
}
