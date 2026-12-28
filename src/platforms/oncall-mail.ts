// The mail page's "let the AI go through it" beside on-call: the app notes that the user wants a round, and the service of
// on-call does it (mail/round.ts). It never starts one by itself.
import { asking } from "../confined.ts";
import type { Desk } from "./lark/oncall.ts";
import type { MailRound } from "./lark/oncall-app.ts";
import { accounts, mailCliPath, refuseMail } from "./mail/chat.ts";
import { begin, DAYS, dismiss, look, round, stop, trouble, type Deps, type Trouble } from "./mail/round.ts";
import { cliRunner } from "./run.ts";

const mailUse = (env: NodeJS.ProcessEnv) => { const bin = mailCliPath(env); return bin === null ? null : cliRunner(bin, env, 90_000, refuseMail); };

/** Runs beside the Lark receiver, which holds the service lock. */
export async function followMail(main: Desk, d: Deps = { env: process.env, now: Date.now, mail: () => mailUse(process.env), ask: asking() }): Promise<void> {
  while (!main.stopping) {
    try { await round(d); } catch { /* the next look */ }
    await Bun.sleep(2_000);
  }
}

const iso = (at?: number) => (at ? new Date(at).toISOString() : undefined);
/** The page's part of it. Whether the app may press the buttons was checked before. */
export function mailRound(running: () => boolean, env: NodeJS.ProcessEnv = process.env, mail: Deps["mail"] = () => mailUse(env), now: () => number = Date.now): MailRound {
  return {
    view() {
      try {
        const s = look(env, now());
        return {
          days: DAYS, trouble: s.trouble ?? "", ...(s.run ? { running: true, done: s.run.done, total: s.run.total } : {}),
          ...(s.last ? { last: iso(s.last.at), read: s.last.read, withheld: s.last.withheld, more: s.last.more === true, stopped: s.last.stopped === true, unread: s.last.unread ?? [] } : {}),
          items: s.items.map((x) => ({ id: x.id, who: x.who, address: x.address, subject: x.subject, account: x.account, at: iso(x.at), kind: x.kind, what: x.what, why: x.why, due: x.due ?? "", draft: x.draft ?? "", withheld: x.withheld === true })),
        };
      } catch (e) { console.error(e instanceof Error ? e.message : e); return undefined; }
    },
    async act(verb, id, locale) {
      const no = (why: Trouble) => { trouble(env, why, now()); return undefined; };
      if (verb === "ml-stop") { stop(env, now()); return undefined; }
      if (verb === "ml-dismiss") return dismiss(env, id, now()) ? undefined : "gone";
      if (verb !== "ml-round") return "gone";
      const s = look(env, now()), run = mail();
      if (s.run) return undefined;
      if (!running()) return no("service");
      if (run === null) return no("no_cli");
      const all = await accounts(run);
      if (!all.ok) return no(all.error.exit === 127 ? "no_cli" : "unread");
      if (all.value.length === 0) return no("no_account");
      const start = async () => { begin(env, all.value.map((a) => a.id), locale, now()); return undefined; };
      // Asked the first time, and again once there is a mailbox that the yes was not about.
      if (all.value.every((a) => s.agreed?.includes(a.id))) return start();
      return { name: "", detail: all.value.map((a) => a.email || a.id).join("\n"), do: start };
    },
  };
}
