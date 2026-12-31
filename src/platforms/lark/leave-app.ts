// The page of leaves in the app: the user sets their own there, and notes those of colleagues. It fills in the same card as a sentence
// or a session (own-leave.ts); here they read it in the window and press yes, so nothing is asked a second time.
import type { Locale } from "../../i18n.ts";
import { atClock, backOn, dayKey, dayOf, endLeave, leaves, setLeave } from "./away.ts";
import { ME } from "./card.ts";
import { projectKey } from "./duty.ts";
import { projectNames, projects } from "./know.ts";
import { agreedInApp, cardFor, inUse } from "./oncall-ask.ts";
import { keyOf, MOST, type Person, type Scope } from "./oncall-delegate.ts";
import type { Desk } from "./oncall.ts";
import { beginOwn, check, markOwn, ownLeave, type OwnLeave, type Plan, type Rule } from "./own-leave.ts";
import { appOf } from "./people.ts";

type Known = readonly { key: string; name: string }[];
type Came = "gone" | "failed" | undefined;
const idOf = (s: Scope): string => (s.kind === "group" ? s.chat : s.kind === "project" ? s.project : "");
const day = (x: unknown): string => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? dayOf(x) ?? "" : "");
const spots = (desk: Desk) => ({
  groups: desk.groups().filter((g) => /^oc_\w+$/.test(g.chat)).map((g) => ({ id: g.chat, name: g.name })),
  projects: projectNames(desk).filter((p) => projectKey(p) !== "").map((p) => ({ id: p, name: p })),
});

/** What can be changed of the one that is set. */
export const ruled = (l: OwnLeave) => ({ from: l.from, to: l.to, mark: l.mark, plan: l.rules.map((r) => ({ scope: r.scope.kind, id: idOf(r.scope), name: r.scope.kind === "group" ? r.scope.title : idOf(r.scope), people: r.people.map(({ id, name }) => ({ id, name })), ...(r.grave ? { grave: true } : {}) })) });
/** For the app on this Mac: who is on leave, and for what somebody can be named. Without Lark nobody can. */
export function leavePage(desk: Desk, at = Date.now()) {
  return {
    absent: leaves(desk.db, at).map((l) => ({ id: l.who, name: l.name, app: appOf(l.who), from: l.from, to: l.to, back: backOn(l), why: l.why ?? "", waits: l.items.length })),
    ...(desk.plan() ? { leaveWith: spots(desk) } : {}),
  };
}

/** Undefined: it names somebody or something that is not there any more. */
function planOf(desk: Desk, text: string, known: Known): Plan | undefined {
  let x: { from?: unknown; to?: unknown; mark?: unknown; wait?: unknown; rules?: unknown };
  try { x = JSON.parse(text) as typeof x; } catch { return undefined; }
  const from = day(x?.from), to = day(x?.to), asked = Array.isArray(x?.rules) ? (x.rules as { scope?: unknown; id?: unknown; people?: unknown; grave?: unknown }[]) : [];
  if (!from || !to || ((asked.length > 0 || x.wait === true) && !desk.plan())) return undefined;
  const rules = new Map<string, Rule>(), { groups } = spots(desk), names = projectNames(desk), was = ownLeave(desk);
  // Everything waits: also where somebody decides otherwise, in every app.
  if (x.wait === true) for (const scope of [{ kind: "all" } as Scope, ...inUse(desk).map((s) => s.scope)]) rules.set(keyOf(scope), { scope, people: [] });
  else for (const r of asked) {
    let scope: Scope | undefined = r.scope === "all" ? { kind: "all" } : was?.rules.find((o) => o.scope.kind === r.scope && idOf(o.scope) === r.id)?.scope;
    const g = groups.find((y) => r.scope === "group" && y.id === r.id), p = names.find((y) => r.scope === "project" && y === r.id);
    if (g) scope = { kind: "group", chat: g.id, title: g.name };
    if (p) scope = { kind: "project", project: p, names: projects(desk).also[p] ?? [] };
    if (!scope || !Array.isArray(r.people) || r.people.length > MOST) return undefined;
    const people: Person[] = [];
    for (const id of new Set(r.people)) {
      const name = known.find((k) => k.key === id)?.name ?? was?.rules.flatMap((o) => o.people).find((o) => o.id === id)?.name;
      if (typeof id !== "string" || !/^ou_\w+$/.test(id) || id === desk.plan().owner || name === undefined) return undefined;
      people.push({ id, name });
    }
    if (rules.has(keyOf(scope))) return undefined;
    rules.set(keyOf(scope), { scope, people, ...(r.grave === true && people.length > 0 ? { grave: true as const } : {}) });
  }
  return { from, to, rules: [...rules.values()], mark: x.mark !== false };
}

/** `known`: the first one with a key has its name, never the page. */
export function leaveAct(desk: Desk, verb: string, id: string, text: string, known: Known, l: Locale, clock: () => number = Date.now): Came | { name: string; detail: string; do: () => Promise<Came> } {
  const now = clock();
  if (verb === "leave-set") {
    const p = planOf(desk, text, known);
    if (!p) return "gone";
    try { check(p, now); } catch { return "failed"; }
    return { name: "", detail: cardFor(desk, p, now, l), do: async () => { if (p.to < dayKey(clock())) return "gone"; agreedInApp(desk, p, clock()); return undefined; } };
  }
  if (verb === "lv-mark") return (text === "on" || text === "off") && markOwn(desk, text === "on", now) ? undefined : "gone";
  if (verb === "lv-now") return beginOwn(desk, now) ? undefined : "gone";
  const was = leaves(desk.db, now).find((x) => x.who === id);
  if (verb === "lv-off") return was && endLeave(desk, id) ? undefined : "gone";
  if (verb !== "lv-note") return "gone";
  const [from = "", to = ""] = text.split(" ").map(day), name = known.find((k) => k.key === id)?.name ?? was?.name;
  if (!name || id === ME || id === (desk.plan() as { owner?: string } | undefined)?.owner) return "gone";
  if (!from || !to || to < from || atClock(to) < atClock(dayKey(now))) return "failed";
  try { setLeave(desk, id, name, { from, to }, was?.why, now); } catch { return "failed"; }
  return undefined;
}
