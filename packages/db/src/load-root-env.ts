import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

function findRepoRoot(): string {
  if (typeof import.meta.dirname === "string") {
    return resolve(import.meta.dirname, "../../..");
  }

  if (typeof import.meta.url === "string") {
    return resolve(fileURLToPath(import.meta.url), "../../..");
  }

  const cwd = process.cwd();
  if (existsSync(resolve(cwd, "packages/db"))) return cwd;
  if (existsSync(resolve(cwd, "../../packages/db"))) return resolve(cwd, "../..");
  return cwd;
}

/** Load root `.env` / `.env.local` into `process.env` (does not override existing vars). */
export function loadRootEnv() {
  const repoRoot = findRepoRoot();

  for (const name of [".env", ".env.local"]) {
    const path = resolve(repoRoot, name);
    if (!existsSync(path)) continue;

    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;

      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;

      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }

      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}
