import type { Desk } from "./oncall.ts";
import { copy, render, type Locale } from "./oncall-view.ts";
import type { Target } from "./oncall-policy.ts";
import { absentTap, type AbsentAction } from "./oncall-absent.ts";
import { canWait } from "../../wake.ts";
import { goneWord, leftIn } from "./left.ts";
import { toSelf } from "./notify.ts";

const labels = {
  zh: {
    tap: "点下方对应表情选择，选中后表情会消失",
    all: "整个 IM",
    back: "全部交还",
    home: "菜单",
    next: "下一页",
    yes: "确认",
    no: "取消",
    start: "接管",
    stop: "交还",
    empty: "没有可选会话",
    expired: "选项已失效，请重新选择",
    confirm: "确认后将用你的账号自动回复",
    cancel: "已取消，范围未变",
  },
  en: {
    tap: "Tap a reaction below to choose. It will disappear.",
    all: "All IM",
    back: "Take back all",
    home: "Menu",
    next: "Next",
    yes: "Confirm",
    no: "Cancel",
    start: "Cover",
    stop: "Take back",
    empty: "No eligible chats",
    expired: "Selection expired. Choose again.",
    confirm: "Confirm to send automatic replies as you",
    cancel: "Cancelled. No changes.",
  },
  ja: {
    tap: "下のリアクションをタップして選択。選ぶと消えます。",
    all: "全チャット",
    back: "すべて解除",
    home: "メニュー",
    next: "次へ",
    yes: "確認",
    no: "キャンセル",
    start: "対応",
    stop: "解除",
    empty: "対象なし",
    expired: "選択し直してください",
    confirm: "確認すると本人のアカウントで自動返信します",
    cancel: "変更なし",
  },
  es: {
    tap: "Toca una reacción para elegir. Desaparecerá.",
    all: "Todo el chat",
    back: "Retomar todo",
    home: "Menú",
    next: "Siguiente",
    yes: "Confirmar",
    no: "Cancelar",
    start: "Cubrir",
    stop: "Retomar",
    empty: "Sin conversaciones disponibles",
    expired: "Selección caducada. Elige de nuevo.",
    confirm: "Confirma para responder desde tu cuenta",
    cancel: "Cancelado. Sin cambios.",
  },
};
const icons = {
  Loudspeaker: "📢",
  Coffee: "☕",
  PARTY: "🎉",
  Fire: "🔥",
  WAVE: "👋",
  Pin: "📌",
  ROSE: "🌹",
  CAKE: "🎂",
  GIFT: "🎁",
  Trophy: "🏆",
  Soccer: "⚽",
  CheckMark: "✅",
  CrossMark: "❌",
};
type Icon = keyof typeof icons;
export const picks: Icon[] = ["ROSE", "CAKE", "GIFT", "Trophy", "Soccer"];
type PickAction = { action: "start" | "stop"; target?: Target };
type Page = { scope: "person" | "group"; token?: string; remaining?: Target[] };
type Action =
  | { kind: "languages" }
  | { kind: "language"; lang: Locale }
  | { kind: "home" }
  | { kind: "page"; page: Page }
  | { kind: "select" | "confirm"; pick: PickAction }
  | { kind: "cancel" }
  | AbsentAction;
export type Option = [Icon, string, Action];
type Menu = {
  id: string;
  epoch: string;
  owner: string;
  lang: Locale;
  at: number;
  options: Option[];
  /** Sent on its own, not asked for. */
  reminder?: boolean;
};
type Reaction = {
  operator?: { operator_id?: string; operator_type?: string };
  reaction_type?: { emoji_type?: string };
};

// A tap toggles off one preselected reaction. Never treat an empty, partial,
// foreign or multi-choice result as consent.
export function selection(
  keys: string[],
  owner: string,
  data: { has_more?: boolean; items?: Reaction[] },
) {
  if (
    data.has_more !== false ||
    !Array.isArray(data.items) ||
    !data.items.length
  )
    return;
  const left = new Set(
    data.items
      .filter(
        (x) =>
          x.operator?.operator_id === owner &&
          x.operator.operator_type === "user",
      )
      .map((x) => x.reaction_type?.emoji_type),
  );
  const diff = keys.filter((k) => !left.has(k));
  return diff.length === 1 ? diff[0] : undefined;
}
export const safe = (s: string) =>
  s
    .replace(/[\x00-\x1f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, " ")
    .slice(0, 120);

export async function menu(
  desk: Desk,
  lang: Locale,
  content: string,
  options?: Option[],
  reminder = false,
) {
  const c = labels[lang],
    v = copy[lang],
    p = desk.plan();
  const buttons: Option[] = options ?? [
    ["Coffee", v.person, { kind: "page", page: { scope: "person" } }],
    ["PARTY", v.group, { kind: "page", page: { scope: "group" } }],
    ["Fire", c.all, { kind: "select", pick: { action: "start" } }],
    ["WAVE", c.back, { kind: "select", pick: { action: "stop" } }],
    ["Pin", c.home, { kind: "home" }],
    ["Loudspeaker", "Language / 语言", { kind: "languages" }],
  ];
  const text = [
    content,
    "",
    c.tap,
    ...buttons.map(([icon, name]) => icons[icon] + "  " + name),
  ].join("\n");
  if (desk.api.identity() !== p.owner) return;
  desk.set("menu", null);
  const id = await toSelf(desk, text);
  if (!id) return;
  for (const [emoji_type] of buttons) {
    const added = await desk.api.get(
      "im",
      "reactions",
      "create",
      "--params",
      JSON.stringify({ message_id: id }),
      "--data",
      JSON.stringify({ reaction_type: { emoji_type } }),
    );
    if (
      added.operator?.operator_id !== p.owner ||
      added.reaction_type?.emoji_type !== emoji_type
    )
      throw Error("Menu reaction unavailable");
  }
  desk.set("menu", {
    id,
    owner: p.owner,
    epoch: p.epoch,
    lang,
    at: Date.now(),
    options: buttons,
    reminder,
  } satisfies Menu);
}
/** Recent chats that on-call could cover, 50 looked at per call. */
export async function candidates(
  desk: Desk,
  scope: Page["scope"],
  token?: string,
  every = false,
): Promise<{ items: Hit[]; token?: string; beside?: Hit[] }> {
  const p = desk.plan();
  const skip = new Set(every ? [] : desk.status().coverage.separate.map((x) => x.chat));
  const drill = desk.get<{ group: string; direct: string }>("drill");
  const items: Hit[] = [], beside: Hit[] = []; // beside: those that sessions have
  {
    const data = await desk.api.get(
      "im",
      "+chat-list",
      "--types",
      scope === "group" ? "group" : "p2p",
      "--sort",
      "active_time",
      "--page-size",
      "50",
      ...(token ? ["--page-token", token] : []),
    );
    token = data.has_more ? data.page_token : undefined;
    for (const x of data.chats) {
      const chat = x.chat_id,
        peer = scope === "person" ? x.p2p_target_id : undefined;
      if (
        !/^oc_\w+$/.test(chat) ||
        !x.name ||
        x.chat_status !== "normal" ||
        chat === desk.get("self")
      )
        continue;
      if (
        scope === "person"
          ? x.chat_mode !== "p2p" ||
            x.p2p_target_type !== "user" ||
            !/^ou_\w+$/.test(peer) ||
            peer === p.owner
          : x.chat_mode !== "group"
      )
        continue;
      if (drill && chat !== (scope === "person" ? drill.direct : drill.group))
        continue;
      (skip.has(chat) ? beside : items).push({ name: x.name, chat, scope, peer, since: 0, ...(scope === "group" ? aboutGroup(x) : {}) });
    }
  }
  return { items, token, ...(beside.length > 0 ? { beside } : {}) };
}
/** A chat that was looked for: `match` is the other name it was found by, such as the English name of a colleague. */
export type Hit = Target & { match?: string } & About;
/** `about`: the department of a person, or what a group is for. `head`: who owns the group. */
export type About = { about?: string; head?: string };
/** What is kept of a chat once it is chosen. */
export const plain = ({ about: _a, head: _h, ...t }: Hit): Target => t;
const aboutGroup = (x: { description?: unknown; owner_id?: unknown }): About => {
  const about = typeof x.description === "string" ? safe(x.description).replace(/\s+/g, " ").trim().slice(0, 60) : "";
  return { ...(about ? { about } : {}), ...(typeof x.owner_id === "string" && /^ou_\w+$/.test(x.owner_id) ? { head: x.owner_id } : {}) };
};
/** Somebody an app finds by a name. `chat`: the direct chat there is with them, "" where there is none; left out where the app
 * does not say. `team`: their department, to tell two of one name apart. */
export type Folk = { peer: string; name: string; chat?: string; team?: string; match?: string };
/** Where an app looks for people: in the directory of the company, among the user's contacts, or only in their chats. */
export type Book = "directory" | "contacts" | "chats";
/** Everybody in Lark's directory by a name, also who the user never wrote with. */
export async function directory(desk: Desk, query: string): Promise<Folk[]> {
  const owner = desk.plan()?.owner, q = query.trim().toLowerCase();
  const r = await desk.api.get("contact", "+search-user", "--query", query, "--page-size", "20");
  if (!Array.isArray(r?.users)) throw Error("Invalid search page");
  return (r.users as { open_id?: string; localized_name?: string; p2p_chat_id?: string; department?: string; match_segments?: unknown[] }[]).flatMap((u) => {
    if (!u.localized_name || !/^ou_\w+$/.test(u.open_id ?? "") || u.open_id === owner) return [];
    const by = u.match_segments?.find((x): x is string => typeof x === "string" && x.trim() !== ""), team = typeof u.department === "string" ? u.department.trim().slice(0, 60) : "";
    return [{ peer: u.open_id!, name: u.localized_name, chat: /^oc_\w+$/.test(u.p2p_chat_id ?? "") ? u.p2p_chat_id! : "", ...(team ? { team } : {}), ...(u.localized_name.toLowerCase().includes(q) ? {} : { match: (by ?? query).slice(0, 40) }) }];
  });
}
/** Everybody and every group that Lark finds by a name, however long ago the last message was. */
export async function searched(desk: Desk, scope: Target["scope"], query: string): Promise<Hit[]> {
  const p = desk.plan(), drill = desk.get<{ group: string; direct: string }>("drill"), out: Hit[] = [], q = query.trim().toLowerCase();
  if (scope === "person") {
    // Without a chat there is nothing to cover yet.
    for (const f of await directory(desk, query)) if (f.chat) out.push({ name: f.name, chat: f.chat, scope, peer: f.peer, since: 0, ...(f.match ? { match: f.match } : {}), ...(f.team ? { about: f.team } : {}) });
  } else {
    const r = await desk.api.get("im", "+chat-search", "--query", query);
    if (!Array.isArray(r?.chats)) throw Error("Invalid search page");
    // Lark also returns groups with a member of that name: too many to be of use.
    for (const x of r.chats as { chat_id?: string; name?: string; chat_status?: string; description?: string; owner_id?: string }[])
      if (/^oc_\w+$/.test(x.chat_id ?? "") && x.name?.toLowerCase().includes(q) && (x.chat_status ?? "normal") === "normal") out.push({ name: x.name, chat: x.chat_id!, scope, peer: undefined, since: 0, ...aboutGroup(x) } as Hit);
  }
  return out.filter((t) => t.chat !== desk.get("self") && (!drill || t.chat === (scope === "person" ? drill.direct : drill.group)));
}
async function picker(desk: Desk, lang: Locale, page: Page) {
  const p = desk.plan(),
    c = labels[lang],
    v = copy[lang];
  const { scope } = page;
  const status = desk.status();
  let items = page.remaining || [],
    token = page.token;
  if (!items.length) { const got = await candidates(desk, scope, token); [items, token] = [got.items.map(plain), got.token]; }
  // Who left the company comes last, and says so.
  const gone = leftIn(desk.db), last = (t: Target) => Number(gone.has(t.peer ?? ""));
  items = [...items].sort((a, b) => last(a) - last(b));
  const held = new Set(
    [...status.coverage.manual, ...status.coverage.review].map((x) => x.chat),
  );
  const choices: Option[] = items.slice(0, picks.length).map((target, i) => {
    const on = (p.allSince || p.targets[target.chat]) && !held.has(target.chat);
    const name =
      safe(target.name) +
      (gone.has(target.peer ?? "") ? " · " + goneWord[lang] : "") +
      (items.some((t) => t.name === target.name && t.chat !== target.chat)
        ? " · " + target.chat.slice(-6)
        : "");
    return [
      picks[i]!,
      (on ? c.stop : c.start) + " · " + name,
      { kind: "select", pick: { action: on ? "stop" : "start", target } },
    ];
  });
  if (items.length > picks.length || token)
    choices.push([
      "Fire",
      c.next,
      {
        kind: "page",
        page: { scope, token, remaining: items.slice(picks.length) },
      },
    ]);
  choices.push(["Pin", c.home, { kind: "home" }]);
  if (choices.length === 1)
    choices.unshift(["CrossMark", c.no, { kind: "cancel" }]);
  return menu(desk, lang, items.length ? v[scope] : c.empty, choices);
}
export async function pollMenu(desk: Desk) {
  const m = desk.get<Menu>("menu");
  if (!m || m.owner !== desk.api.owner) return;
  // An old menu still works, a tap on it just takes some seconds longer.
  if (desk.looked.menu === m.id && canWait(Date.now(), m.at, desk.looked.menuAt)) return;
  Object.assign(desk.looked, { menu: m.id, menuAt: Date.now() });
  const { lang, options } = m,
    c = labels[lang],
    v = copy[lang];
  const read = async () =>
    selection(
      options.map((x) => x[0]),
      m.owner,
      await desk.api.get(
        "im",
        "reactions",
        "list",
        "--params",
        JSON.stringify({ message_id: m.id, page_size: 50 }),
      ),
    );
  const choice = await read();
  const action = options.find((x) => x[0] === choice)?.[2];
  if (!action) return;
  if (["confirm", "transfer"].includes(action.kind) && (await read()) !== choice) return;
  if (desk.get<Menu>("menu")?.id !== m.id || desk.api.identity() !== m.owner)
    return;
  desk.set("menu", null);
  const home = async (note = "") =>
    menu(
      desk,
      lang,
      [note, render(await desk.details(), lang)].filter(Boolean).join("\n"),
    );
  // Who follows a group does not depend on the coverage plan.
  if ("group" in action) {
    const note = await absentTap(desk, lang, action);
    return note === undefined ? undefined : home(note);
  }
  if (m.epoch !== desk.plan().epoch) return home(c.expired);
  if (action.kind === "home") return home();
  if (action.kind === "languages")
    return menu(desk, lang, "Language / 语言 / 言語 / Idioma", [
      ["Coffee", "English", { kind: "language", lang: "en" }],
      ["PARTY", "简体中文", { kind: "language", lang: "zh" }],
      ["ROSE", "日本語", { kind: "language", lang: "ja" }],
      ["Fire", "Español", { kind: "language", lang: "es" }],
      ["Pin", c.home, { kind: "home" }],
    ]);
  if (action.kind === "language") {
    desk.set("locale", action.lang);
    return menu(desk, action.lang, render(await desk.details(), action.lang));
  }
  if (action.kind === "cancel") return home(c.cancel);
  if (action.kind === "page") return picker(desk, lang, action.page);
  const { pick } = action,
    { target } = pick;
  if (action.kind === "select") {
    const title = target
      ? v[target.scope] +
        " · " +
        safe(target.name) +
        " · " +
        target.chat.slice(-6)
      : c.all;
    const text =
      (pick.action === "start" ? c.start : c.stop) +
      " · " +
      title +
      (pick.action === "start" ? "\n" + c.confirm : "");
    return menu(desk, lang, text, [
      ["CheckMark", c.yes, { kind: "confirm", pick }],
      ["CrossMark", c.no, { kind: "cancel" }],
    ]);
  }
  if (Date.now() - m.at > 120000) return home(c.expired);
  try {
    if (target && pick.action === "start") {
      const selected = await desk.api.resolve(target.scope, target.name);
      if (selected.chat !== target.chat || selected.peer !== target.peer)
        return home(c.expired);
    }
    if (m.epoch !== desk.plan().epoch) return home(c.expired);
    if (target && pick.action === "stop") desk.shut(target);
    else desk.applySelection(
      desk.plan(),
      pick.action,
      target ? { ...target, since: Date.now() } : undefined,
    );
  } catch {
    return home(v.invalid);
  }
  return home();
}
