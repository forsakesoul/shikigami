// `oncall leave`: the user's own leave, for sessions. A session can only suggest one; the user's yes makes it hold.
import { dayOf } from "./away.ts";
import type { Desk } from "./oncall.ts";
import { proposeLeave } from "./oncall-ask.ts";
import { resolve } from "./oncall-delegate.ts";
import { endOwn, ownLeave, type Rule } from "./own-leave.ts";

const usage = "leave | leave suggest <first day> <last day> [--no-mark] [(--chat <oc_…> | --project <name> | --all) (<ou_person>[,<ou_person> …] | wait)] … | leave off";
export async function leave(desk: Desk, args: string[], running: () => boolean, session: () => string, now = Date.now()): Promise<void> {
  if (desk.app !== "lark" || !desk.isSetUp()) throw Error("On-call is not set up");
  if (args.length === 0) {
    const l = ownLeave(desk, now);
    return console.log(JSON.stringify(l ? { from: l.from, to: l.to, mark: l.mark, rules: l.rules.map((r) => ({ scope: r.scope, people: r.people.length > 0 ? r.people : "waits for the user", highRisk: r.grave === true })) } : null));
  }
  if (args[0] === "off" && args.length === 1) {
    if (!endOwn(desk, now)) throw Error("The user is not on leave");
    return console.log("Ended. Who decides and the mark are as the user set them otherwise. On-call goes on as it was.");
  }
  const [op, one = "", two = "", ...more] = args, from = dayOf(one, now), to = dayOf(two, now);
  if (op !== "suggest" || !from || !to) throw Error("Days not understood. Do not guess: ask the user. Write them as 2026-12-29. " + usage);
  if (!running()) throw Error("On-call is not running: nobody would ask the user");
  if (!desk.plan() && more.some((x) => x !== "--no-mark")) throw Error("Without Lark a leave cannot name who decides. Suggest the days alone. People whom the user set in another app go on deciding; everything else waits for the user");
  const by = session(), rules: Rule[] = [];
  let mark = true;
  for (let i = 0; i < more.length;) {
    const f = more[i]!;
    if (f === "--no-mark") { mark = false; i++; continue; }
    const all = f === "--all", value = all ? undefined : more[i + 1], who = more[i + (all ? 1 : 2)];
    if (!["--chat", "--project", "--all"].includes(f) || (!all && !value) || !who) throw Error(usage);
    rules.push(await resolve(desk, all ? { all: true } : f === "--chat" ? { chat: value! } : { project: value! }, who === "wait" ? [] : who.split(",")));
    i += all ? 2 : 3;
  }
  const a = await proposeLeave(desk, { from, to, rules, mark }, by, now);
  console.log("Asked the user (" + a.id + "). Nothing holds before their yes, which wakes " + a.owner + ". Do not ask again.");
}
