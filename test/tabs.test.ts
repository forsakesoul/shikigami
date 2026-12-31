import { version } from "../package.json";
import { expect, test } from "bun:test";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { screen } from "../src/platforms/lark/oncall-screen.ts";
import { markTabs, rexBlockOf, type TabDeps, type Tabs } from "../src/platforms/lark/tabs.ts";
import { clicks, hit, jump, openChat, type Exec } from "../src/platforms/lark/oncall-jump.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const B = (n: number) => "block:00000000-0000-0000-0000-00000000000" + n;
function rex(labels: Record<string, string>, live: Record<string, number> | null) {
  const at = { labels, live, renames: 0 };
  const deps: TabDeps = {
    roster: async () => (at.live === null ? null : new Map(Object.entries(at.live))),
    blockOf: (pid) => (pid < 10 ? B(pid) : null),
    title: async () => "Looked-up group",
    rex: (...args) => {
      if (args[1] === "list") return JSON.stringify({ windows: Object.entries(at.labels).map(([id, label]) => ({ window_id: id, label, layers: [{ blocks: [{ block_id: id }] }] })) });
      at.labels[args[2]!] = args.at(-1)!; at.renames++; return "";
    },
  };
  return { at, deps };
}
const group = (owner: string, title?: string) => [{ chat: "oc_1", owner, title }];

test("green while it follows, the user's own tab name is kept, no rename without a change", async () => {
  const { at, deps } = rex({ [B(1)]: "我的客服", [B(2)]: "Window 4e3f6fab" }, { "claude-a": 1, "claude-b": 2 });
  const both = [...group("claude-a"), { chat: "oc_2", owner: "claude-b", title: "登录联调" }];
  let tabs = await markTabs({}, both, [], deps);
  expect(at.labels).toEqual({ [B(1)]: "🟢 我的客服", [B(2)]: "🟢 登录联调" });
  at.labels[B(1)] = "🟢 改过的名字";
  tabs = await markTabs(tabs, both, [], deps);
  expect(at.labels[B(1)]).toBe("🟢 改过的名字");
  expect(at.renames).toBe(2);
});

test("a hand-over turns the old tab grey once and the new one green", async () => {
  const { at, deps } = rex({ [B(1)]: "旧", [B(2)]: "新" }, { "claude-a": 1, "claude-b": 2 });
  let tabs = await markTabs({}, group("claude-a"), [], deps);
  tabs = await markTabs(tabs, group("claude-b"), [], deps);
  expect(at.labels).toEqual({ [B(1)]: "⚪ 旧", [B(2)]: "🟢 新" });
  at.labels[B(1)] = "别的用途";
  tabs = await markTabs(tabs, group("claude-b"), [], deps);
  expect(at.labels[B(1)]).toBe("别的用途");
  await markTabs(tabs, group("claude-a"), [], deps); // and back
  expect(at.labels).toEqual({ [B(1)]: "🟢 别的用途", [B(2)]: "⚪ 新" });
});

test("red after three misses in a row, for a gone session or an unreadable group; green again after", async () => {
  const { at, deps } = rex({ [B(1)]: "群" }, { "claude-a": 1 });
  let tabs: Tabs = await markTabs({}, group("claude-a"), [], deps);
  at.live = {};
  tabs = await markTabs(tabs, group("claude-a"), [], deps);
  at.live = null; // an unreadable roster says nothing
  for (let i = 0; i < 5; i++) tabs = await markTabs(tabs, group("claude-a"), [], deps);
  at.live = {};
  tabs = await markTabs(tabs, group("claude-a"), [], deps);
  expect(at.labels[B(1)]).toBe("🟢 群");
  tabs = await markTabs(tabs, group("claude-a"), [], deps);
  expect(at.labels[B(1)]).toBe("🔴 群");
  at.live = { "claude-a": 1 };
  tabs = await markTabs(tabs, group("claude-a"), [], deps);
  expect(at.labels[B(1)]).toBe("🟢 群");
  for (let i = 0; i < 3; i++) tabs = await markTabs(tabs, group("claude-a"), ["oc_1"], deps);
  expect(at.labels[B(1)]).toBe("🔴 群");
});

test("a new session id in the same tab stays green; sessions elsewhere are left alone", async () => {
  const { at, deps } = rex({ [B(1)]: "群" }, { "claude-a": 1, "claude-c": 1, "codex-x": 99 });
  const tabs = await markTabs({}, group("claude-a"), [], deps);
  await markTabs(tabs, group("claude-c"), [], deps);
  expect(at.labels[B(1)]).toBe("🟢 群");
  await markTabs({}, [...group("claude-z@studio"), ...group("codex-x")], [], deps);
  expect(at.renames).toBe(1);
  expect(rexBlockOf(2 ** 30)).toBeNull();
});

test("the on-call tab says that it runs, what it covers, who follows each group and what it did", () => {
  const desk = new Desk({} as never, tempDir("oncall-screen-"));
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.event("", "online"); desk.event("oc_9", "delivered");
  const s = desk.status();
  s.coverage.separate = [
    { chat: "oc_1", name: "登录联调", scope: "group", party: true, owner: "claude-a", watch: false },
    { chat: "oc_2", name: "支付\u001b[31m群", scope: "group", party: true, owner: "claude-b", watch: false },
  ];
  const links = { icon: (owner: string) => (owner === "claude-a" ? "🟢" : "🔴"), pane: (owner: string) => (owner === "claude-a" ? B(1) : undefined), names: new Map([["oc_9", "小林"]]) };
  const { text, buttons } = screen(s, "zh", links);
  expect(text).toContain("🟢 登录联调  [会话]  [飞书]  [关掉]  [不再跟进]");
  expect(text).toMatch(/🔴 支付.*群  \[飞书\]  \[关掉\]  \[不再跟进\]/);
  const go = buttons.filter((b) => b.target.kind !== "act");
  expect(go.map((b) => b.target)).toEqual([{ kind: "pane", block: B(1) }, { kind: "chat", chat: "oc_1" }, { kind: "chat", chat: "oc_2" }]);
  // Two spaces, 🟢 and Chinese are two cells each: "[会话]" is cells 16 to 21.
  expect(go[0]).toMatchObject({ from: 16, to: 21 });
  const row = go[0]!.line + 1;
  expect(hit(text, buttons, { column: 16, row }, 80, 50)).toEqual({ kind: "pane", block: B(1) });
  expect(hit(text, buttons, { column: 15, row }, 80, 50)).toBeUndefined();
  expect(hit(text, buttons, { column: 24, row }, 80, 50)).toEqual({ kind: "chat", chat: "oc_1" });
  expect(text.split("\n")[0]).toBe("式神值班  v" + version);
  for (const part of ["🟢 运行正常", "待命 · 未开启自动代答", "🟢 登录联调", "🔴 支付", "已回复  小林"]) expect(text).toContain(part);
  expect(text).not.toContain("\u001b");
  expect(text).not.toContain("online");
  const closed = screen(s, "zh", { ...links, again: (owner) => owner === "claude-b" });
  expect(closed.text).toMatch(/🔴 支付.*群  \[重开\]  \[飞书\]/);
  expect(closed.buttons.find((b) => b.target.kind === "reopen")?.target).toMatchObject({ owner: "claude-b" });
  desk.set("error", "Lark login changed");
  expect(screen(desk.status(), "en", links).text).toContain("🔴 Check service: Lark login changed");
  desk.db.close();
});

test("only a left press counts, and wrapped or scrolled lines keep their buttons", () => {
  expect(clicks("\x1b[<0;5;7M\x1b[<0;5;7m\x1b[<64;5;7M")).toEqual([{ column: 5, row: 7 }]);
  const target = { kind: "chat", chat: "oc_1" } as const, buttons = [{ line: 1, from: 3, to: 5, target }];
  expect(hit("a".repeat(25) + "\n  [x]", buttons, { column: 4, row: 4 }, 10, 40)).toEqual(target);
  expect(hit("1\n  [x]\n3\n4", buttons, { column: 4, row: 1 }, 10, 4)).toEqual(target);
});

test("a button goes to the session's tab or the Lark chat", async () => {
  let calls: string[] = [], fail = "";
  const none = async () => null;
  const fake: Exec = async (...c) => {
    const line = c.join(" ");
    calls.push(line);
    if (fail !== "" && line.includes(fail)) return null;
    return line.startsWith("rex block inspect") ? JSON.stringify({ session_id: "session:1", block: { window_id: "window:1" } }) : "";
  };
  expect(await jump({ kind: "pane", block: B(1) }, none, fake)).toBe("ok");
  expect(calls[1]).toBe("rex window focus window:1 -s session:1");
  expect(calls.at(-1)).toBe("rex do session.select session_id=session:1 window_id=window:1");
  fail = "session.select";
  expect(await jump({ kind: "pane", block: B(1) }, none, fake)).toBe("blocked");
  fail = "inspect";
  expect(await jump({ kind: "pane", block: B(1) }, none, fake)).toBe("gone");
  fail = "";
  expect(await jump({ kind: "session", chat: "oc_1", name: "小林" }, async () => B(2), fake)).toBe("ok");
  expect(calls).toContain("rex block inspect " + B(2) + " -s " + B(2) + " --json");
  expect(await jump({ kind: "session", chat: "oc_1", name: "小林" }, none, fake)).toBe("gone");
  expect(await jump({ kind: "reopen", owner: "claude-a", name: "群" }, none, fake, async () => B(3))).toBe("ok");
  expect(await jump({ kind: "reopen", owner: "claude-a", name: "群" }, none, fake)).toBe("gone");
  calls = [];
  expect(await jump({ kind: "chat", chat: "oc_1" }, none, fake)).toBe("ok");
  expect(calls[0]).toMatch(/^open lark:\/\/applink\.(larksuite\.com|feishu\.cn)\/client\/chat\/open\?openChatId=oc_1$/);
  fail = "lark:"; calls = [];
  expect(await jump({ kind: "chat", chat: "oc_1" }, none, fake)).toBe("ok");
  expect(calls[1]).toStartWith("open https://applink.");
  expect(await jump({ kind: "chat", chat: "-a Calculator" }, none, fake)).toBe("gone");
});

test("select the only connected local Rex app when several apps share the server", async () => {
  const local = { client_id: "client:local", info: { kind: "app" }, principal: { transport: "unix" }, connection_state: "connected" };
  const remote = { ...local, client_id: "client:remote", principal: { transport: "tailscale" } };
  const select = "do session.select session_id=s window_id=w";
  const check = async (listing: string | null, expected: string, ps = "") => {
    const calls: string[] = [];
    const run: Exec = async (...args) => {
      const cmd = args.join(" ");
      calls.push(cmd);
      if (cmd.startsWith("rex block inspect")) return JSON.stringify({ session_id: "s", block: { window_id: "w" } });
      if (cmd === "rex client ls --json") return listing;
      return cmd.startsWith("ps ") ? ps : "";
    };
    expect(await jump({ kind: "pane", block: B(1) }, async () => null, run)).toBe("ok");
    expect(calls.filter(c => c.includes("session.select"))).toEqual([expected]);
  };
  const previous = process.env.REX_CLIENT;
  try {
    delete process.env.REX_CLIENT;
    const mixed = JSON.stringify({ clients: [remote, local, { ...local, info: { kind: "cli" } }, { ...local, connection_state: "disconnected" }] });
    await check(mixed, "rex -C client:local " + select);
    for (const clients of [[local], [remote, { ...remote, client_id: "client:other" }], [local, { ...local, client_id: "client:other" }]]) {
      await check(JSON.stringify({ clients }), "rex " + select);
    }
    // Another Mac is connected over ssh, which looks local as well.
    const at = (id: string, pid: number) => ({ ...local, client_id: id, principal: { transport: "unix", pid } });
    const two = JSON.stringify({ clients: [at("client:ssh", 602), at("client:local", 501)] });
    await check(two, "rex -C client:local " + select, "  501 /Applications/Rex.app/Contents/MacOS/Rex\n  602 sshd-session: someone\n");
    await check(two, "rex " + select, "  501 /Applications/Rex.app/Contents/MacOS/Rex\n  602 /Volumes/Rex Nightly/Rex.app/Contents/MacOS/Rex\n");
    await check(null, "rex " + select);
    await check("invalid", "rex " + select);
    process.env.REX_CLIENT = "chosen";
    await check(mixed, "rex " + select);
  } finally {
    if (previous === undefined) delete process.env.REX_CLIENT;
    else process.env.REX_CLIENT = previous;
  }
});

test("openChat tries standard DingTalk first and falls back to AntDing on macOS", async () => {
  const noWechat = async () => false;

  // 1. Standard DingTalk succeeds: only called once, no fallback attempted.
  const calls1: string[][] = [];
  const onlyStandard: Exec = async (...args) => {
    calls1.push(args);
    return "";
  };
  expect(await openChat("dingtalk", "cid_demo", undefined, noWechat, onlyStandard)).toBe(true);
  expect(calls1).toEqual([["open", "-a", "DingTalk"]]);

  // 2. Standard DingTalk fails, AntDing bundle ID succeeds.
  const calls2: string[][] = [];
  const fallbackAntding: Exec = async (...args) => {
    calls2.push(args);
    return args[1] === "-b" && args[2] === "dd.work.exclusive4antding" ? "" : null;
  };
  expect(await openChat("dingtalk", "cid_demo", undefined, noWechat, fallbackAntding)).toBe(true);
  expect(calls2).toEqual([
    ["open", "-a", "DingTalk"],
    ["open", "-b", "dd.work.exclusive4antding"],
  ]);

  // 3. Both standard DingTalk and AntDing fail.
  const calls3: string[][] = [];
  const bothMissing: Exec = async (...args) => {
    calls3.push(args);
    return null;
  };
  expect(await openChat("dingtalk", "cid_demo", undefined, noWechat, bothMissing)).toBe(false);
  expect(calls3).toEqual([
    ["open", "-a", "DingTalk"],
    ["open", "-b", "dd.work.exclusive4antding"],
  ]);
});
