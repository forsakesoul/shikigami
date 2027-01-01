// An AI that is too old to be confined: which one, its version, and the least that would do. Kept as a small file, because the
// service finds it out and the app says it.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AI_NAME, placeOf, type AiId } from "./ai.ts";
import type { Locale } from "./i18n.ts";
import { troubleText, type RunTrouble } from "./run-trouble.ts";
import { least } from "./tool-needs.ts";

type Env = NodeJS.ProcessEnv;
/** `least` is known for Codex only. `lacks`: the options it does not know, for whoever looks into it. */
export interface OldAi { id: AiId; version: string; least?: string; lacks?: string[] }
/** The first Codex with --no-subagents, the last of what is needed to come. */
const CODEX_LEAST = least("codex-confined");
const file = (env: Env) => join(placeOf(env), "ai-old.json");
const stamp = (bin: string) => { const s = statSync(bin); return s.size + " " + s.mtimeMs; };

/** Never in the way of what it is about. */
export function noteOld(env: Env, id: AiId, bin: string, lacks: string[] = []): void {
  try {
    const r = spawnSync(bin, ["--version"], { env, encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    const version = r.status === 0 ? /\d+\.\d+[\w.+-]*/.exec(r.stdout)?.[0] : undefined;
    if (version === undefined) return forgetOld(env);
    mkdirSync(placeOf(env), { recursive: true, mode: 0o700 });
    writeFileSync(file(env), JSON.stringify({ id, version, bin, stamp: stamp(bin), ...(lacks.length > 0 ? { lacks } : {}), ...(id === "codex" && lacks.length > 0 ? { least: CODEX_LEAST } : {}) }), { mode: 0o600 });
  } catch { /* then it is said without the version */ }
}
export const forgetOld = (env: Env): void => rmSync(file(env), { force: true });
/** Undefined when none is, or when the program was changed since. */
export function oldAi(env: Env = process.env): OldAi | undefined {
  try {
    const { bin, stamp: was, ...old } = JSON.parse(readFileSync(file(env), "utf8")) as OldAi & { bin: string; stamp: string };
    return old.id in AI_NAME && stamp(bin) === was ? old : undefined;
  } catch { return undefined; }
}

const oldText: Record<Locale, (name: string, now: string, least?: string) => string> = {
  zh: (n, now, least) => n + " 版本太旧（现在 " + now + (least ? "，最低 " + least : "") + "），没有写。请先升级 " + n,
  en: (n, now, least) => "Nothing was written: " + n + " is too old (it is " + now + (least ? ", the lowest that works is " + least : "") + "). Upgrade it first",
  ja: (n, now, least) => n + " が古いため、作成していません（今は " + now + (least ? "、" + least + " 以降が必要" : "") + "）。先に更新してください",
  es: (n, now, least) => "No se escribió nada: " + n + " es demasiado antiguo (es la " + now + (least ? "; hace falta la " + least + " o posterior" : "") + "). Actualízalo primero",
};
/** Why a run came to nothing, for the user: of one that is too old also the version. */
export function troubleSaid(l: Locale, why: Exclude<RunTrouble, "failed">, env: Env = process.env): string {
  const old = why === "old" ? oldAi(env) : undefined;
  return old ? oldText[l](AI_NAME[old.id], old.version, old.least) : troubleText[l][why];
}
