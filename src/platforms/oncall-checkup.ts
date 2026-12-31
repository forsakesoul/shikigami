// `shikigami _checkup`: what the Mac app shows while `oncall app` does not answer it. A process of its own, one JSON per line as soon as it is known,
// so that what hangs here hides nothing that was found before. It has no name, chat, account, path or text of another program.
import { writeSync } from "node:fs";
import { AI_NAME, choiceOf, firstOf, SERVED, type FoundAi } from "../ai.ts";
import type { Programs } from "../recommended.ts";
import { installing } from "../update-state.ts";
import type { Stands } from "./oncall-apps.ts";

type Found = { what: "update" | "data" | "app" | "ai"; name?: string; state: string };

/** An app worth a line: one that on-call works with, or any whose program hangs. */
export function appFound(s: Stands): Found | undefined {
  const line = (state: string): Found => ({ what: "app", name: s.app, state });
  if (s.silent) return line("mute");
  if (!s.connected) return undefined;
  return line(s.unclear ? "unclear" : s.state === "unfit" ? "missing" : s.state);
}
/** The AI that writes the replies. */
export function aiFound(ais: readonly FoundAi[], env: NodeJS.ProcessEnv = process.env): Found {
  const id = choiceOf(env)?.id ?? firstOf(ais)?.id ?? ais[0]?.id, ai = ais.find((x) => x.id === id);
  if (id === undefined) return { what: "ai", state: "none" };
  return { what: "ai", name: AI_NAME[id], state: ai?.ready ? "ready" : SERVED[id] ? "asleep" : !ai ? "gone" : ai.why === "key" ? "key" : ai.why === "failed" ? "unclear" : "signin" };
}
export async function checkup(say: (f: Found) => void, look: { apps: (told: (s: Stands) => void) => Promise<unknown>; ask: () => Promise<Programs>; updates: () => boolean }): Promise<void> {
  say({ what: "update", state: look.updates() ? "running" : "idle" });
  const ai = look.ask().then((p) => aiFound(p.ais), (): Found => ({ what: "ai", state: "mute" })).then(say);
  await Promise.all([ai, look.apps((s) => { const f = appFound(s); if (f) say(f); })]);
}
export async function cmdCheckup(): Promise<never> {
  const say = (f: Found) => { writeSync(1, JSON.stringify(f) + "\n"); };
  try {
    const { askApart } = await import("./lark/oncall-app.ts");
    await checkup(say, {
      updates: () => installing(), ask: () => askApart(12_000),
      apps: async (told) => {
        const [{ Desk }, { asks, standings, withApps }] = await Promise.all([import("./lark/oncall.ts"), import("./oncall-apps.ts")]);
        const main = withApps(new Desk(), undefined, true);
        say({ what: "data", state: "ok" });
        return standings(main, asks(), told);
      },
    });
  } catch { /* what is missing says so */ }
  process.exit(0); // not for a program that still hangs
}
