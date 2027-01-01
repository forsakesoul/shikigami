// Where a session was opened, by what its host wrote down, and which project that is. A command of the session can say
// another folder, or run in one: a session could then use what the user allowed for another project.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inProject, projectOf, roots } from "./history.ts";

/** The folder of a Claude session that runs now. undefined: not known, as with the other agents. */
export function openedIn(owner: string, claude = roots().claude): string | undefined {
  const id = /^claude-([0-9a-f]{8}[0-9a-f-]*)$/.exec(owner)?.[1], dir = join(claude, "sessions");
  if (id === undefined) return undefined;
  let names: string[] = [];
  try { names = readdirSync(dir); } catch { return undefined; }
  for (const f of names) if (/^\d+\.json$/.test(f)) try {
    const s = JSON.parse(readFileSync(join(dir, f), "utf8"));
    if (typeof s.sessionId === "string" && s.sessionId.startsWith(id) && typeof s.cwd === "string" && s.cwd !== "") return s.cwd;
  } catch { /* ended just now */ }
  return undefined;
}
/** The name of the project a session works in, or "" when its folder is none. */
export const projectHere = (owner: string, cwd = process.cwd(), claude?: string): string => { const dir = openedIn(owner, claude) ?? cwd; return inProject(dir) ? projectOf(dir).name : ""; };
