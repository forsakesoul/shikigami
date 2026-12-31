// What a session asked in a chat and nobody has answered (#613). It is on the board by itself (platforms/lark/board.ts), and the
// session is told once, with its own next command. Nobody is woken for it and nothing is written to anybody: whether to ask
// again is for the user, with `oncall followup`.
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { APPS, CHAT_APPS, detectLang, type ChatApp, type Locale } from "./i18n.ts";
import { chatPlatform } from "./platforms/index.ts";
import { ONCALL, type Thing } from "./things.ts";
import { shikigamiHome } from "./update-state.ts";
import { platformDir, readState, updateState, type WakeState } from "./wake.ts";

type Env = NodeJS.ProcessEnv;
/** As long as a follow-up waits before it says that no answer came. */
export const UNANSWERED_MS = 4 * 3_600_000;

/** The questions of sessions that are open as far as is known. Where nobody reads the chat any more, nothing is known. */
export function unanswered(state: WakeState, now: number): Thing[] {
  return Object.values(state.things ?? {}).filter((t) => {
    if (t.topic !== undefined || t.waits !== "them" || t.asked === undefined || t.owner === ONCALL) return false;
    const live = state.watches.filter((w) => w.chat === t.chat && w.expires > now), late = state.late?.[t.chat], last = state.last?.[t.chat];
    // The user wrote there after it, so they see to it themselves.
    if (last !== undefined && state.senders?.[last] === undefined && state.typed?.[last] === undefined) return false;
    return live.length > 0 ? !live.some((w) => (w.answered ?? 0) > t.at) : late !== undefined && late.settled === undefined && late.unseen === undefined;
  });
}

const words: Record<Locale, (chat: string, asked: string, hours: number, again: string) => string> = {
  en: (chat, asked, hours, again) => "nobody has answered in " + chat + " what you asked " + hours + " hours ago: \"" + asked + "\". Do not ask again on your own. If your work needs it, mention it to the user when you report anyway; if they want it asked again: " + again,
  zh: (chat, asked, hours, again) => "你 " + hours + " 小时前在 " + chat + " 问的还没人回：「" + asked + "」。别自己再去问。手上的事要用到它，就在本来要汇报的时候提一句；用户要再问一次，用：" + again,
  ja: (chat, asked, hours, again) => hours + " 時間前に " + chat + " で聞いたことに、まだ返事がありません:「" + asked + "」。自分から聞き直さないでください。作業に必要なら、次に報告するときにひとこと添えてください。ユーザーがもう一度聞きたいときは: " + again,
  es: (chat, asked, hours, again) => "nadie ha respondido en " + chat + " a lo que preguntaste hace " + hours + " horas: \"" + asked + "\". No vuelvas a preguntar por tu cuenta. Si tu trabajo lo necesita, menciónalo cuando informes de todos modos; si el usuario quiere que se pregunte otra vez: " + again,
};

/** Is there a follow-up in this chat, or an item with it on the board? Then somebody has thought of it. null: on-call is not set up. */
function noted(env: Env, app: ChatApp, chat: string): boolean | null {
  const at = (...dir: string[]) => join(shikigamiHome(env), "oncall", ...dir, "desk.sqlite"), look = (path: string, keys: string): string[] => {
    const db = new Database(path, { readonly: true });
    try { return (db.query("select v from local where k glob ? and v!='null'").all(keys) as { v: string }[]).map((r) => r.v); } finally { db.close(); }
  };
  const main = at(), own = app === "lark" ? main : at(app);
  if (!existsSync(own) || look(own, "plan").length === 0) return null;
  const here = (v: string) => { const x = JSON.parse(v) as { chat?: string; state?: string }; return x.chat === chat && x.state !== "done"; };
  return look(own, "follow:*").some(here) || (existsSync(main) && look(main, "board:*").some(here));
}

const SESSIONS = ["CLAUDE_CODE_SESSION_ID", "CODEX_THREAD_ID", "OCS_PI_SESSION_ID", "PI_SESSION_ID", "OPENCODE_SESSION_ID", "GROK_SESSION_ID", "HERMES_SESSION_ID"];
/** Is this address, such as claude-0123abcd, the session that runs the command? */
function mine(owner: string, env: Env): boolean {
  const id = /^[a-z]+-([0-9a-f]{8})$/i.exec(owner)?.[1]?.toLowerCase();
  return id !== undefined && SESSIONS.some((k) => env[k]?.toLowerCase().startsWith(id));
}

/** For the commands of a session: one line about the oldest question that is due, on stderr. Each question once. */
export function tellUnanswered(args: readonly string[], env: Env = process.env, now = Date.now(), say = (s: string) => { process.stderr.write(s + "\n"); }, lang: Locale = detectLang()): void {
  if (!SESSIONS.some((k) => env[k]) || args[1] === "hook" || args.some((a) => a.startsWith("_") || a === "--json" || a === "--jq" || a.startsWith("--format"))) return;
  try {
    for (const app of CHAT_APPS) {
      if (!existsSync(join(platformDir(env, app), "state.json"))) continue;
      const platform = chatPlatform(app);
      const t = unanswered(readState(env, platform), now).filter((x) => x.told === undefined && now - x.at >= UNANSWERED_MS && mine(x.owner, env)
        // It is at this chat just now.
        && !args.includes(x.chat)).sort((a, b) => a.at - b.at)[0];
      if (t === undefined) continue;
      const known = noted(env, app, t.chat);
      if (known === null) continue;
      // Whoever is first says it: a session may run several commands at once.
      const first = updateState(env, platform, (s) => { const x = s.things?.[t.id]; if (x === undefined || x.told !== undefined || x.at !== t.at) return false; x.told = now; return true; });
      if (!first || known) continue;
      say("shikigami: " + words[lang](APPS[app][lang] + " " + t.chat, t.asked!, Math.floor((now - t.at) / 3_600_000), "shikigami " + (app === "lark" ? "" : app + " ") + "oncall followup add " + t.chat + " '<time>' '<what to ask>'"));
      return;
    }
  } catch { /* no reason to fail a command */ }
}
