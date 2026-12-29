// Which AI writes the drafts and reads what is learned from: whatever the user has. Found on this computer, never assumed.
// Only those that can be held to answering are offered (confined.ts). Once one was used it stays, also when another is
// installed or signed in later: what others wrote goes to the maker of that AI, and only the user sends it elsewhere.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

/** In the order they are taken when the user has not chosen: programs with an account, then what runs on this Mac, then magpie, where any model may cost. */
export const AIS = ["codex", "claude", "opencode", "pi", "ollama", "lmstudio", "magpie"] as const;
export type AiId = (typeof AIS)[number];
export const AI_NAME: Record<AiId, string> = { codex: "Codex", claude: "Claude Code", opencode: "OpenCode", pi: "Pi", ollama: "Ollama", lmstudio: "LM Studio", magpie: "magpie" };
/** Those asked over HTTP on this Mac. A request without tools can only be answered. */
export const SERVED: Partial<Record<AiId, { at: string; list: string; ask: string }>> = {
  ollama: { at: "http://127.0.0.1:11434", list: "/api/tags", ask: "/api/chat" },
  lmstudio: { at: "http://127.0.0.1:1234", list: "/v1/models", ask: "/v1/chat/completions" },
  magpie: { at: "http://127.0.0.1:3425", list: "/v1/models", ask: "/v1/chat/completions" },
};
export interface Ai { id: AiId; /** Only for those that are served. */ model?: string }
export interface Choice extends Ai { /** first: taken because it was there. */ by: "user" | "first" }
export interface FoundAi { id: AiId; name: string; /** Signed in, or there is a model. */ ready: boolean; models?: string[] }
type Env = NodeJS.ProcessEnv;

const homeOf = (env: Env) => env.HOME || homedir();
export const placeOf = (env: Env) => join(env.SHIKIGAMI_HOME || join(homeOf(env), ".shikigami"), "oncall");
/** The service is not started from a shell, so also where installers put programs. */
export function programOf(id: AiId, env: Env): string | null {
  if (SERVED[id]) return null;
  const home = homeOf(env);
  if (process.platform === "win32") {
    // Only a program: what npm puts on the PATH is a script for cmd.exe, which cuts arguments at line breaks. Claude Code's package has the program inside.
    for (const dir of [...(env.PATH ?? "").split(delimiter), join(home, ".local", "bin"), join(home, ".opencode", "bin"), join(home, ".bun", "bin")])
      for (const at of [id + ".exe", ...(id === "claude" ? [join("node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe")] : [])])
        if (dir !== "" && existsSync(join(dir, at))) return join(dir, at);
    return null;
  }
  for (const dir of [...(env.PATH ?? "").split(delimiter), join(home, ".local", "bin"), join(home, ".opencode", "bin"), join(home, ".bun", "bin"), "/opt/homebrew/bin", "/usr/local/bin"])
    if (dir !== "" && existsSync(join(dir, id))) return join(dir, id);
  return null;
}
const read = (file: string): string => { try { return readFileSync(file, "utf8"); } catch { return ""; } };
const filled = (file: string): boolean => { try { const x = JSON.parse(read(file)); return x !== null && typeof x === "object" && Object.keys(x).length > 0; } catch { return false; } };
/** Where OpenCode keeps the user's settings. */
export const opencodeSettings = (env: Env): string[] => ["config.json", "opencode.json", "opencode.jsonc"].map((f) => join(env.XDG_CONFIG_HOME || join(homeOf(env), ".config"), "opencode", f));

/** Is it signed in? Without one of its own keys being read further than to see that it is there. */
function signedIn(id: AiId, bin: string, env: Env): boolean {
  const home = homeOf(env);
  if (id === "codex") return !!env.CODEX_API_KEY || !!env.CODEX_ACCESS_TOKEN || filled(join(env.CODEX_HOME || join(home, ".codex"), "auth.json")) || /^\s*model_provider\s*=/m.test(read(join(env.CODEX_HOME || join(home, ".codex"), "config.toml")));
  if (id === "claude") {
    const r = spawnSync(bin, ["auth", "status"], { env, encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "ignore"] });
    try { return JSON.parse(r.stdout).loggedIn === true; } catch { return false; }
  }
  // OpenCode answers without an account too, from free models that may keep what they are sent. Those are not taken by themselves.
  if (id === "opencode") return filled(join(env.XDG_DATA_HOME || join(home, ".local", "share"), "opencode", "auth.json")) || opencodeSettings(env).some((f) => /"providers?"\s*:/.test(read(f)));
  const pi = env.PI_CODING_AGENT_DIR || join(home, ".pi", "agent");
  return filled(join(pi, "auth.json")) || filled(join(pi, "models.json"));
}
/** The models of a server on this Mac, or undefined when it does not run. */
function served(id: AiId): string[] | undefined {
  const s = SERVED[id]!, r = spawnSync("curl", ["-s", "--noproxy", "*", "-m", "2", s.at + s.list], { encoding: "utf8", timeout: 4_000, maxBuffer: 16 << 20 });
  try {
    const got = JSON.parse(r.stdout) as { models?: { name?: unknown }[]; data?: { id?: unknown; magpie_label?: unknown }[] };
    // Something else may have the port.
    if (id === "magpie" && !got.data?.some((m) => m.magpie_label !== undefined)) return undefined;
    return (got.models?.map((m) => m.name) ?? got.data?.map((m) => m.id) ?? []).filter((m): m is string => typeof m === "string" && m !== "" && m.length <= 200 && !/embed|whisper|tts|rerank/i.test(m)).slice(0, 200);
  } catch { return undefined; }
}
export type Look = (env: Env) => FoundAi[];
/** What is on this computer, in the order of AIS. Takes a moment. */
export const findAis: Look = (env) => AIS.flatMap((id): FoundAi[] => {
  // It shares its login by a symbolic link (confined.ts), which Windows allows only in developer mode. Not tried there yet.
  if (id === "codex" && process.platform === "win32") return [];
  if (SERVED[id]) { const models = served(id); return models ? [{ id, name: AI_NAME[id], ready: models.length > 0, models }] : []; }
  const bin = programOf(id, env);
  return bin === null ? [] : [{ id, name: AI_NAME[id], ready: signedIn(id, bin, env) }];
});

const file = (env: Env) => join(placeOf(env), "ai.json");
export function choiceOf(env: Env): Choice | undefined {
  try {
    const c = JSON.parse(read(file(env))) as Choice;
    return AIS.includes(c.id) && (c.by === "user" || c.by === "first") ? { id: c.id, by: c.by, ...(typeof c.model === "string" ? { model: c.model } : {}) } : undefined;
  } catch { return undefined; }
}
export function choose(env: Env, to: Ai, by: Choice["by"] = "user"): void {
  mkdirSync(placeOf(env), { recursive: true, mode: 0o700 });
  const part = file(env) + "." + process.pid + ".part";
  writeFileSync(part, JSON.stringify({ id: to.id, by, ...(to.model && SERVED[to.id] ? { model: to.model } : {}) } satisfies Choice), { mode: 0o600 });
  renameSync(part, file(env));
}
/** The first that is ready. A server needs a model named. */
export function firstOf(found: readonly FoundAi[]): Ai | undefined {
  const f = found.find((x) => x.ready);
  return f && { id: f.id, ...(f.models?.[0] ? { model: f.models[0] } : {}) };
}
/** Who gets the next text. The first use settles it. */
export function aiFor(env: Env, look: Look = findAis): Ai | undefined {
  const had = choiceOf(env);
  if (had) return had;
  const first = firstOf(look(env));
  if (first) choose(env, first, "first");
  return first;
}
