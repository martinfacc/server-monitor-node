import { readFileSync } from "node:fs";
export function loadDotEnv(path = ".env") {
  try {
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
      const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
      if (!match || process.env[match[1]!] != null) continue;
      let value = match[2]!;
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      )
        value = value.slice(1, -1);
      process.env[match[1]!] = value;
    }
  } catch {
    /* .env es opcional */
  }
}
