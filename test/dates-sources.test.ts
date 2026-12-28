// What is handed in for finding dates, from stand-ins for Lark and mail-use. Every name and message is made up.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempDir } from "./tmp.ts";
import { larkSource, mailSource } from "../src/platforms/oncall-dates.ts";
import { cliRunner } from "../src/platforms/run.ts";

const db = () => { const d = new Database(":memory:"); d.run("create table local(k text primary key, v text)"); return d; };
const signal = new AbortController().signal;

test("Lark: everybody's words, whose they are, and whom the user knows", async () => {
  const d0 = new Date(Date.now() - 60_000), two = (n: number) => String(n).padStart(2, "0");
  const time = d0.getFullYear() + "-" + two(d0.getMonth() + 1) + "-" + two(d0.getDate()) + " " + two(d0.getHours()) + ":" + two(d0.getMinutes()), row = (id: string, chat: string, type: string, who: string, content: string, more = {}) => ({ message_id: id, chat_id: chat, chat_type: type, chat_name: type === "group" ? "Project" : "", create_time: time, msg_type: "text", content, sender: { id: who, name: who.slice(3), sender_type: "user" }, ...more });
  const pages = [
    { messages: [row("om_1", "oc_dm", "p2p", "ou_mina", "Friday 3pm?"), row("om_2", "oc_dm", "p2p", "ou_me", "ok"), row("om_3", "oc_cold", "p2p", "ou_seller", "Friday sale")], has_more: true, page_token: "2" },
    { messages: [row("om_4", "oc_g", "group", "ou_mina", "due Friday"), row("om_5", "oc_self", "p2p", "ou_me", "a note"), row("om_6", "oc_g", "group", "ou_x", "", { msg_type: "image" }), row("om_7", "oc_g", "group", "ou_me", "by an agent")] },
  ];
  const calls: string[][] = [];
  const desk = { db: db(), plan: () => ({ owner: "ou_me" }), get: (k: string) => (k === "self" ? "oc_self" : null), api: { get: async (...a: string[]) => { calls.push(a); return pages[calls.length - 1]; } } };
  const source = larkSource(desk as never, { chats: async () => [{ chat: "oc_dm", name: "" }], read: async () => [], agent: (m) => m.message_id === "om_7" });
  const got = (await source.read(Date.now() - 3_600_000, signal, []))!;
  expect(got.map((m) => [m.id, m.mine, m.known, m.direct, m.aside ?? false])).toEqual([
    ["om_1", false, true, true, false], ["om_2", true, false, true, false], ["om_3", false, false, true, false], ["om_4", false, true, false, false], ["om_7", true, false, false, true]]);
  expect(calls[1]).toContain("--page-token");
  expect(calls.every((c) => c[1] === "+messages-search")).toBeTrue();
});

test("mail: only the mailboxes that were agreed to, nothing with a code, nothing marked read or changed", async () => {
  const dir = tempDir("dates-mail-"), d = new Date(Date.now() - 3_600_000), p = (n: number) => String(n).padStart(2, "0");
  const date = d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":00";
  const mail = (uid: number, address: string, subject: string, body: string, more = {}) => ({ account_id: "work", folder: "INBOX", uid, message_id: "<" + uid + "@example.com>", address, subject, body, date, ...more });
  writeFileSync(join(dir, "mailbox.json"), JSON.stringify({ accounts: [{ id: "work", email: "me@example.com" }, { id: "home", email: "me@example.org" }], folders: ["INBOX", "Sent Messages"], mails: [
    mail(1, "mina@example.com", "Review", "Friday at 3pm.\n> last week: Monday 9am"), mail(2, "bank@example.net", "Your code", "Your verification code is 482913"),
    mail(3, "news@example.net", "Sale ends Friday", "Buy", { list_unsubscribe: "<https://example.net/u>" }), mail(4, "x@example.org", "Private", "Monday", { account_id: "home" }), mail(5, "me@example.com", "To myself", "Friday"),
  ] }));
  const bin = join(dir, "mail-use");
  writeFileSync(bin, '#!/bin/sh\nexec "' + process.execPath + '" "' + join(import.meta.dir, "fixtures", "fake-mail-use.ts") + '" "$@"\n', { mode: 0o755 });
  const got = (await mailSource({ db: db() }, () => cliRunner(bin, { ...process.env, FAKE_MAIL: dir }, 20_000)).read(Date.now() - 2 * 3_600_000, signal, ["work"]))!;
  expect(got.map((m) => [m.chat, m.known])).toEqual([["mina@example.com", false]]);
  expect(got[0]!.text).toContain("Friday at 3pm");
  expect(got[0]!.text).not.toContain("Monday 9am");
  const calls = (await Bun.file(join(dir, "calls.jsonl")).text()).trim().split("\n").map((l) => JSON.parse(l) as string[]);
  expect(calls.every((c) => ["account list", "email list", "email show", "email folders", "email search"].includes(c.slice(0, 2).join(" ")))).toBeTrue();
  expect(calls.some((c) => c.includes("home"))).toBeFalse();
});
