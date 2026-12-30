import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

try {
  const connectionString = process.env.RESEARCH_DATABASE_URL;
  const statement = readFileSync(0, "utf8");
  const sql = neon(connectionString);
  const rows = await sql.query(statement);
  const value = rows.length === 1 ? Object.values(rows[0])[0] : null;
  if (!/^-?\d+$/.test(String(value))) {
    throw new Error("Expected one integer from research query.");
  }
  process.stdout.write(String(value));
} catch (error) {
  // Avoid printing driver errors that might contain connection details.
  const code = typeof error.code === "string" && /^[0-9A-Z]{5}$/.test(error.code)
    ? ` (${error.code})`
    : "";
  process.stderr.write(`Zapytanie Neon nie powiodło się${code}. Sprawdź adres, sieć i uprawnienia roli.\n`);
  process.exitCode = 1;
}
