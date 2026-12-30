// #213: a long message is cut in the wake, which says how to read all of it, and party read shows one message in full.
import { expect, spyOn, test } from "bun:test";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LARK_CHAT, type LarkMessage } from "../../src/platforms/lark/chat.ts";
import { partyBatchNote, partyNote, type PartyMember } from "../../src/platforms/lark/party/party.ts";
import { partyCommand, partyNoteText } from "../../src/platforms/lark/party/cli.ts";
import { larkMessages } from "../../src/platforms/lark/i18n.ts";
import { wakeNote, type Watch } from "../../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "../tmp";
autoCleanupTempDirs();

const CHAT = "oc_group00001", ME = "ou_leo000001";
const member = { chat: CHAT, owner: "claude-aaaa0001", joined: 0 } as unknown as PartyMember;
const msg = (id: string, content: string, over: object = {}) => ({ message_id: id, chat_id: CHAT, content, msg_type: "text", create_time: "2026-12-29 10:00", sender: { id: "ou_owen00001", name: "owen", sender_type: "user" }, ...over }) as unknown as LarkMessage;
const LONG = "前面是背景。".repeat(400) + "最后这句要照做", command = (id: string) => "shikigami lark party read " + CHAT + " " + id;
const bytes = (s: string) => Buffer.byteLength(s);

test("the wake names the command for a cut message, and only for that one", () => {
  for (const lang of ["zh", "en", "ja", "es"] as const) {
    const T = partyNoteText(lang), one = partyNote(msg("om_long0001", LONG), member, "mention", T);
    expect(one).toContain(command("om_long0001"));
    expect(one).not.toContain("最后这句要照做");
    expect(bytes(one)).toBeLessThan(4096);
    expect(partyNote(msg("om_short001", "好的"), member, "mention", T)).not.toContain(command("om_short001"));
    const both = partyBatchNote([{ message: msg("om_short001", "好的"), kind: "mention" }, { message: msg("om_long0001", LONG), kind: "mention" }], member, T);
    expect(both).toContain(command("om_long0001"));
    expect(both).not.toContain(command("om_short001"));
    expect(bytes(both)).toBeLessThan(4096);
  }
  // One that was kept for a while was cut then.
  expect(partyNote(msg("om_kept0001", "开头 …", { cut: true }), member, "message", partyNoteText("zh"))).toContain(command("om_kept0001"));
});

test("a watched chat says it too", () => {
  const watch = { id: "om_asked001", chat: CHAT, owner: "claude-aaaa0001", as: "user" } as unknown as Watch;
  expect(wakeNote(msg("om_long0001", LONG), watch, false, larkMessages("zh"), LARK_CHAT)).toContain("看全文：" + command("om_long0001"));
  expect(wakeNote(msg("om_short001", "好的"), watch, false, larkMessages("zh"), LARK_CHAT)).not.toContain("看全文");
});

async function read(id: string, found: LarkMessage[], why = "thread ID not found for this message"): Promise<string> {
  const out: string[] = [], spy = spyOn(console, "log").mockImplementation((...x: unknown[]) => { out.push(x.join(" ")); });
  const dir = tempDir("read-one-"), cli = join(dir, "lark-cli");
  writeFileSync(join(dir, "topic"), JSON.stringify({ ok: false, error: { type: "not_found", message: why } }));
  writeFileSync(join(dir, "message"), JSON.stringify({ ok: true, data: { messages: found } }));
  writeFileSync(cli, ["#!/bin/sh", 'case "$2" in', "  +threads-messages-list) cat '" + dir + "/topic'; exit 1 ;;", "  *) cat '" + dir + "/message' ;;", "esac"].join("\n") + "\n");
  chmodSync(cli, 0o755);
  try {
    await partyCommand(["read", CHAT, id], { positional: [], flags: new Map() }, "zh", { HOME: dir, OCS_HOME: join(dir, "home"), OCS_LARK_CLI: cli, PATH: "/usr/bin:/bin" }, { resolveOwner: () => "claude-aaaa0001", selfUser: async () => ME, reportPoller: async () => {}, autostartPlan: () => null });
    return out.join("\n");
  } catch (e) { return "Error: " + (e as Error).message; } finally { spy.mockRestore(); }
}

test("party read with an ordinary message shows all of it; what goes wrong names the message, not the group", async () => {
  const all = await read("om_long0001", [msg("om_long0001", LONG)]);
  expect(all).toContain("最后这句要照做");
  expect(all).toContain("它不在话题里");
  const elsewhere = await read("om_long0001", [msg("om_long0001", "别的群的话", { chat_id: "oc_other00001" })]);
  expect(elsewhere).toContain("Error: 查不到 om_long0001");
  expect(elsewhere).not.toContain("别的群的话");
  // In a topic, and that could not be read: not passed off as a single message.
  expect(await read("om_topic0001", [msg("om_topic0001", "话题里的", { thread_id: "omt_1" })], "timeout")).toBe("Error: 查不到 om_topic0001：timeout");
});
