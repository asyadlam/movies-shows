import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Static guard only: real privileges can be verified against a live Postgres/Supabase,
// not here. This catches the grant lines being dropped from the file.
const sql = readFileSync(join(process.cwd(), "supabase", "schema.sql"), "utf8")
  .split("\n")
  .filter((l) => !l.trim().startsWith("--"))
  .join("\n")
  .toLowerCase()
  .replace(/\s+/g, " ");

describe("supabase/schema.sql privileges", () => {
  it.each(["titles", "seasons"])("grants CRUD on %s to authenticated", (t) => {
    expect(sql).toContain(`grant select, insert, update, delete on public.${t} to authenticated;`);
  });

  it.each(["titles", "seasons"])("revokes extra privileges on %s", (t) => {
    expect(sql).toContain(`revoke truncate, references, trigger on public.${t} from authenticated;`);
    expect(sql).toContain(`revoke all on public.${t} from anon;`);
  });

  it("never grants anything to anon or public, and keeps RLS on", () => {
    expect(sql).not.toMatch(/grant [^;]* to [^;]*\b(anon|public)\b/);
    expect(sql).toContain("alter table public.titles enable row level security;");
    expect(sql).toContain("alter table public.seasons enable row level security;");
  });
});
