// WhatsApp through the chat contract. The fake answers as wacli 0.31 does (read in its source); numbers and text are made up.
import { afterEach, expect, spyOn, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { runChatContract } from "./chat-contract";
import { ME, splitWhatsappId, toWhatsappMessage, WHATSAPP_CHAT } from "../../src/platforms/whatsapp/chat.ts";
import { send, sendFlags } from "../../src/platforms/whatsapp/cli.ts";
import { unlink } from "../../src/platforms/whatsapp/connect.ts";
import { cannot, install, PACKAGES, tooOld, type InstallDeps } from "../../src/platforms/whatsapp/install.ts";
import { endOrphan, leaving, listenWhatsapp, syncArgs } from "../../src/platforms/whatsapp/listen.ts";
import { held, isHold, PER_DAY, PER_HOUR, turn } from "../../src/platforms/whatsapp/pace.ts";
import { childEnv, newEnough, ownDir, parseWacli, storeDir, surelyUnsent, wacliRunner, isLinked } from "../../src/platforms/whatsapp/wacli.ts";
import type { CliResult, CliRun } from "../../src/platforms/types.ts";
import type { Watch } from "../../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "../tmp";

autoCleanupTempDirs();
afterEach(() => { process.exitCode = 0; });
const ANN = "15550100001@s.whatsapp.net", MINE = "15550100009@s.whatsapp.net", GROUP = "120363000000000001@g.us", NEW = "15550100077@s.whatsapp.net";
const T0 = Date.parse("2026-12-29T09:00:00Z");
const row = (chat: string, id: string, s: number, text: string, over: Record<string, unknown> = {}) =>
  ({ ChatJID: chat, ChatName: "", MsgID: id, SenderJID: ANN, SenderName: "Ann", Timestamp: new Date(T0 + s * 1000).toISOString().replace(".000", ""), FromMe: false, Text: text, DisplayText: text, MediaType: "", ReactionToID: "", ...over });
const rows = [
  row(GROUP, "AAA0", -30, "", { DisplayText: "(message)" }),
  row(GROUP, "AAA1", 0, "question?", { FromMe: true, SenderJID: MINE }),
  row(GROUP, "AAA2", 5, "unrelated"),
  row(GROUP, "AAA3", 9, "answer", { quoted_msg_id: "AAA1", quoted_sender_jid: MINE }),
  row(ANN, "BBB1", 0, "ping?", { FromMe: true, SenderJID: MINE }),
];
const ok = (data: unknown): CliResult => ({ code: 0, stdout: JSON.stringify({ success: true, data, error: null }) + "\n", stderr: "" });
const bad = (error: string, code: number | null = 1): CliResult => ({ code, stdout: "", stderr: JSON.stringify({ success: false, data: null, error }) + "\n" });

function fake(answer?: CliResult) {
  let out = false;
  const calls: string[][] = [];
  const run: CliRun = async (args) => {
    calls.push([...args]);
    const value = (name: string) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
    switch (args.slice(0, 2).join(" ")) {
      case "auth status": return ok(out ? { authenticated: false } : { authenticated: true, linked_jid: MINE, phone: "+15550100009" });
      case "auth logout": return answer ?? ok({ logged_out: true });
      case "messages list": {
        const after = Date.parse(value("--after") ?? "2000-01-01T00:00:00Z"), list = rows.filter((r) => r.ChatJID === value("--chat") && Date.parse(r.Timestamp) > after);
        return ok({ messages: args.includes("--asc") ? list : [...list].reverse(), fts: false, page: { has_more: false, next_cursor: null }, source: null });
      }
      case "messages show": { const m = rows.find((r) => r.ChatJID === value("--chat") && r.MsgID === value("--id")); return m ? ok(m) : bad("sql: no rows in result set"); }
      case "chats show": return ok({ jid: value("--jid"), kind: "dm", name: "", last_message_ts: "0001-01-01T00:00:00Z" });
      case "send text": return answer ?? ok({ sent: true, to: value("--to"), id: "CCC1" });
    }
    throw Error("unexpected " + args.join(" "));
  };
  return { run, calls, logout: () => { out = true; }, sends: () => calls.filter((c) => c[0] === "send") };
}
const home = () => { const at = tempDir("wa-"); return { OCS_HOME: join(at, "ocs"), SHIKIGAMI_HOME: join(at, "shikigami"), HOME: at, PATH: "/usr/bin:/bin" }; };
const said = () => { const e = spyOn(console, "error").mockImplementation(() => {}), l = spyOn(console, "log").mockImplementation(() => {}); return () => { const t = e.mock.calls.flat().join("\n"); e.mockRestore(); l.mockRestore(); return t; }; };
const now = async () => {};

runChatContract("whatsapp", () => {
  const f = fake();
  return { platform: WHATSAPP_CHAT, run: f.run, sent: { id: GROUP + "/AAA1", chat: GROUP, position: T0, at: T0 }, reply: GROUP + "/AAA3", self: ME, logout: f.logout };
});

test("whatsapp · rows of wacli become messages", () => {
  expect(toWhatsappMessage(rows[3]!)).toMatchObject({ message_id: GROUP + "/AAA3", reply_to: GROUP + "/AAA1", msg_type: "text", content: "answer", sender: { id: ANN, name: "Ann" } });
  expect(toWhatsappMessage(rows[0]!)!.msg_type).toBe("system");
  expect(toWhatsappMessage(rows[1]!)!.sender!.id).toBe(ME);
  expect(toWhatsappMessage(row(ANN, "BBB2", 1, "", { ReactionToID: "BBB1", ReactionEmoji: "+" }))!.msg_type).toBe("system");
  expect(toWhatsappMessage(row(ANN, "BBB3", 1, "", { MediaType: "image", DisplayText: "Sent image" }))).toMatchObject({ msg_type: "image" });
  expect(toWhatsappMessage(row(ANN, "BBB4", 1, "", { MediaType: "image", MediaCaption: "the plan" }))).toMatchObject({ msg_type: "text", content: "the plan" });
  expect(toWhatsappMessage(row(ANN, "BBB5", 1, "x", { Revoked: true }))!.deleted).toBeTrue();
  expect(toWhatsappMessage(row("status@broadcast", "BBB6", 1, "x"))).toBeNull();
  // Asked for under the number, kept under the hidden id.
  expect(toWhatsappMessage(row("99887766554433@lid", "BBB7", 1, "x"), ANN)!.chat_id).toBe(ANN);
  expect(splitWhatsappId(ANN + "/BBB1")).toEqual({ chat: ANN, id: "BBB1" });
});

test("whatsapp · one call per send, a reply quotes and names whose message it is in a group", async () => {
  const f = fake(), env = home(), done = said();
  expect(await send(f.run, "send", ["--chat", ANN, "--text", "-deploy done?"], "en", env, now)).toMatchObject({ id: ANN + "/CCC1", chat: ANN, position: null, direct: true });
  expect(await send(f.run, "reply", ["--reply-to", GROUP + "/AAA3", "--text", "thanks"], "en", env, now)).toMatchObject({ id: GROUP + "/CCC1" });
  done();
  const [a, b] = f.sends();
  expect(a!.slice(0, 4)).toEqual(["send", "text", "--to", ANN]);
  expect(a!.find((x) => x.startsWith("--message="))).toEndWith("-deploy done?");
  expect(a).toContain("--no-preview");
  expect(b!.slice(-4)).toEqual(["--reply-to", "AAA3", "--reply-to-sender", ANN]);
  expect(sendFlags(["--chat", ANN, "--pin"]).ok).toBeFalse();
});

test("whatsapp · nobody who never talked with the user is written to", async () => {
  const f = fake(), done = said();
  expect(await send(f.run, "send", ["--chat", NEW, "--text", "hello"], "en", home(), now)).toBeNull();
  expect(process.exitCode).toBe(4);
  expect(done()).toContain("no earlier conversation");
  expect(f.sends()).toEqual([]);
});

test("whatsapp · an unclear send is never repeated and counts; one that surely failed does not count", async () => {
  for (const [answer, code, count] of [[bad("timed out", null), 3, 1], [bad("send: websocket disconnected"), 3, 1], [bad("not authenticated; run `wacli auth`"), 1, 0], [bad("store is locked (another wacli is running?): x"), 1, 0]] as const) {
    const f = fake(answer), env = home(), done = said();
    expect(await send(f.run, "send", ["--chat", ANN, "--text", "hi"], "en", env, now)).toBeNull();
    done();
    expect([process.exitCode, f.sends().length]).toEqual([code, 1]);
    expect(JSON.parse(readFileSync(join(env.OCS_HOME, "whatsapp", "pace.json"), "utf8"))).toHaveLength(count);
  }
});

test("whatsapp · the pace: a pause between messages, so many an hour and a day, no circulars", async () => {
  const env = home(), first = turn(ANN, "one", env, T0, 5_000), next = turn(ANN, "two", env, T0 + 1_000, 5_000);
  expect([first, next].map((t) => isHold(t) ? t : t.wait)).toEqual([0, 4_000]);
  if (!isHold(next)) next.undo();
  const again = turn(ANN, "three", env, T0 + 1_000, 5_000);
  expect(isHold(again) ? again : again.wait).toBe(4_000);
  const many = (n: number, every: number) => Array.from({ length: n }, (_, i) => ({ at: T0 + i * every, chat: ANN, print: "" }));
  expect(held(many(PER_HOUR, 1_000), ANN, "x", T0 + 60_000)).toEqual({ why: "hour", until: T0 + 3_600_000 });
  expect(held(many(PER_HOUR, 1_000), ANN, "x", T0 + 3_600_001)).toBeUndefined();
  expect(held(many(PER_DAY, 600_000), ANN, "x", T0 + PER_DAY * 600_000)).toEqual({ why: "day", until: T0 + 86_400_000 });
  const text = "Everybody please fill in the form today", e2 = home();
  for (const n of [1, 2, 3]) expect(isHold(turn("1555010001" + n + "@s.whatsapp.net", text, e2, T0 + n))).toBeFalse();
  expect(turn(ANN, text.toUpperCase() + " ", e2, T0 + 9)).toEqual({ why: "same" });
  expect(isHold(turn("15550100011@s.whatsapp.net", text, e2, T0 + 9))).toBeFalse();
  expect(isHold(turn(ANN, "OK, thanks", e2, T0 + 9))).toBeFalse();
  // What was kept back is said, with the time, and nothing goes out.
  const f = fake(), e3 = home(), done = said();
  mkdirSync(join(e3.OCS_HOME, "whatsapp"), { recursive: true });
  writeFileSync(join(e3.OCS_HOME, "whatsapp", "pace.json"), JSON.stringify(Array.from({ length: PER_HOUR }, () => ({ at: Date.now() - 1_000, chat: ANN, print: "" }))));
  expect(await send(f.run, "send", ["--chat", ANN, "--text", "hi"], "en", e3, now)).toBeNull();
  expect([process.exitCode, f.sends().length]).toEqual([4, 0]);
  expect(done()).toMatch(/Keep the text, tell your user, and send it after \d\d-\d\d \d\d:\d\d$/);
});

test("whatsapp · wacli runs on a store of its own, without the user's settings, and only for what is needed", async () => {
  const env = home(), bin = join(env.HOME, "wacli");
  writeFileSync(bin, "#!/bin/sh\nprintf '{\"success\":true,\"data\":\"%s\",\"error\":null}' \"$* [$WACLI_STORE_DIR$WACLI_WEBHOOK]\"\n");
  chmodSync(bin, 0o755);
  const run = wacliRunner(bin, { ...env, WACLI_STORE_DIR: "/elsewhere", WACLI_WEBHOOK: "http://example.invalid" });
  expect(parseWacli(await run(["auth", "status"]))).toEqual({ ok: true, value: "--store " + storeDir(env) + " --json --read-only auth status []" });
  expect(parseWacli(await run(["send", "text"]))).toMatchObject({ ok: true, value: expect.not.stringContaining("--read-only") });
  for (const args of [["send", "file"], ["groups", "leave"], ["messages", "delete"], ["store", "cleanup"], ["profile", "set"]]) {
    const r = parseWacli(await run(args));
    expect(!r.ok && surelyUnsent(r.error)).toBeTrue();
  }
  expect(Object.keys(childEnv(bin, { WACLI_ACCOUNT: "x" })).filter((k) => k.startsWith("WACLI_")).sort()).toEqual(["WACLI_DEVICE_LABEL", "WACLI_DEVICE_PLATFORM"]);
  expect(["0.27.9", "0.28.0", "wacli 0.31.0", "1.0.0", "dev"].map(newEnough)).toEqual([false, true, true, true, false]);
});

test("whatsapp · a download is kept only when it is the file that is written down here", async () => {
  const env = home(), body = new TextEncoder().encode("made up");
  const deps: InstallDeps = { platform: "linux", arch: "x64", fetch: (async () => new Response(body)) as unknown as typeof fetch, unpack: (_a, dir) => { writeFileSync(join(dir, "wacli"), "x"); return true; }, version: () => "0.31.0" };
  expect(await install(env, deps)).toEqual({ lacks: "checksum" });
  expect(existsSync(ownDir(env))).toBeFalse();
  const p = PACKAGES["linux-x64"]!, real = p.sha256;
  try {
    p.sha256 = createHash("sha256").update(body).digest("hex");
    expect(await install(env, { ...deps, version: () => "" })).toEqual({ lacks: "broken" });
    expect(await install(env, deps)).toEqual({ bin: join(ownDir(env), "wacli") });
  } finally { p.sha256 = real; }
  expect(await install(env, { ...deps, fetch: (async () => new Response("", { status: 404 })) as unknown as typeof fetch })).toEqual({ lacks: "download" });
  expect([tooOld("darwin", "23.6.0"), tooOld("darwin", "24.0.0"), tooOld("linux", "6.1")]).toEqual([true, false, false]);
  expect([cannot("darwin", "arm64", "23.0.0"), cannot("darwin", "arm64", "25.0.0"), cannot("win32", "x64"), cannot("win32", "arm64"), cannot("linux", "arm64")]).toEqual(["macos", undefined, undefined, "system", undefined]);
});

test("whatsapp · the listener rings, says when a chat can rest, and starts again only later", async () => {
  const env = home(), store = storeDir(env), bin = join(env.HOME, "wacli"), log: string[] = [];
  let rang = 0, at = 1_000_000;
  writeFileSync(bin, "#!/bin/sh\necho x >> \"" + env.HOME + "/started\"\necho '{\"event\":\"connected\",\"data\":{},\"ts\":1}' >&2\nexec sleep 30\n");
  chmodSync(bin, 0o755);
  const ears = listenWhatsapp({ bin, env, log: (l) => log.push(l), ring: () => { rang++; }, now: () => at }), watch = [{ chat: ANN } as Watch];
  try {
    // Nobody has linked anything yet.
    ears.follow(watch);
    expect(existsSync(store)).toBeFalse();
    mkdirSync(store, { recursive: true });
    // A code was shown, nobody has scanned it.
    writeFileSync(join(store, "session.db"), "");
    ears.follow(watch);
    expect(existsSync(join(env.HOME, "started"))).toBeFalse();
    expect(await isLinked(bin, env, fake().run)).toBeTrue();
    ears.follow([]);
    ears.follow(watch);
    for (let i = 0; i < 200 && log.length === 0; i++) await Bun.sleep(25);
    expect(log).toEqual(["whatsapp: connected"]);
    at += 1_000;
    expect(ears.rest(ANN, at)).toBeTrue();
    expect((await fetch(ears.url.replace(/[^/]+$/, "other"), { method: "POST", body: "{}" })).status).toBe(404);
    await fetch(ears.url, { method: "POST", body: JSON.stringify({ Chat: ANN, Text: "not looked at" }) });
    await Bun.sleep(400);
    expect(rang).toBe(1);
    expect(ears.rest(ANN, at)).toBeFalse();
    expect(ears.rest(GROUP, at)).toBeTrue();
    expect(ears.rest(ANN, at + 1)).toBeTrue();
    at += 61_000;
    expect(ears.rest(GROUP, at - 60_500)).toBeUndefined();
    ears.follow(watch);
    expect(readFileSync(join(env.HOME, "started"), "utf8")).toBe("x\n");
  } finally { await ears.stop(); }
  expect(syncArgs("/s", "u")).toContain("quiet");
});

test("whatsapp · only a listener of ours that lost its Shikigami is ended", () => {
  const env = home(), file = join(storeDir(env), "..", "listener.json");
  mkdirSync(storeDir(env), { recursive: true });
  writeFileSync(file, JSON.stringify({ pid: 4242, parent: 4141 }));
  const ended: number[] = [], line = "wacli --store " + storeDir(env) + " --events sync --follow";
  const deps = (alive: number[], command: string) => ({ alive: (p: number) => alive.includes(p), command: () => command, end: (p: number) => { ended.push(p); } });
  expect(endOrphan(env, deps([4242, 4141], line))).toBeFalse();
  expect(endOrphan(env, deps([4242], "wacli --store /home/x/.wacli --events sync --follow"))).toBeFalse();
  expect(endOrphan(env, deps([4242], line))).toBeTrue();
  expect(ended).toEqual([4242]);
});

test("whatsapp · disconnecting deletes what was kept here, also when WhatsApp does not answer", async () => {
  for (const [answer, confirmed] of [[undefined, "gone"], [bad("timed out", null), "kept"]] as const) {
    const env = home();
    mkdirSync(storeDir(env), { recursive: true });
    writeFileSync(join(storeDir(env), "session.db"), "");
    expect(await unlink(env, "wacli", fake(answer).run)).toBe(confirmed);
    expect([existsSync(storeDir(env)), existsSync(leaving(env))]).toEqual([false, false]);
  }
});
