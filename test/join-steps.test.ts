// Connecting a chat app step by step from the window of the app: what the window sends, and what it gets.
import { afterEach, expect, test } from "bun:test";
import { AppSession, PROTOCOL, type Step } from "../src/platforms/lark/oncall-app.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

let main: Desk;
afterEach(() => main.db.close());

test("each step goes to the app as it was sent, also while something else is under way, and only for the Mac app", async () => {
  main = new Desk(new OncallApi(), tempDir("steps-"));
  const got: [string | undefined, string][] = [];
  let looked = 0, end = () => {};
  const next: Record<string, Step> = {
    start: { done: false, text: "Mind this", next: "agree" }, agree: { done: false, text: "Scan it", next: "scan", qr: "tg://made-up" }, scan: { done: false, text: "Your password", next: "password", ask: [{ label: "Password", secret: true }] },
    password: { done: true, text: "Connected" },
  };
  const s = new AppSession(main, { now: Date.now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => false, sessions: () => { throw Error("none"); },
    apps: async () => { looked++; return []; },
    join: {
      dingtalk: { steps: true, where: () => ({ link: "", page: "", live: false }), connect: async (key, field) => { got.push([field, key]); if (field === "bad") throw Error("secret " + key); return next[field ?? ""]!; }, disconnect: async () => ({ done: true, text: "" }) },
      slack: { where: () => ({ link: "", page: "", live: false }), connect: () => new Promise((done) => { end = () => done({ done: false, text: "" }); }), disconnect: async () => ({ done: true, text: "" }) },
    } });
  const send = (m: object) => s.handle(JSON.stringify({ id: 1, do: "join", step: "connect", app: "dingtalk", ...m })) as Promise<{ ok?: Step; error?: string }>;
  await s.handle(JSON.stringify({ id: 1, do: "hello", protocol: PROTOCOL, locale: "en" }));
  expect(await send({ field: "start" })).toMatchObject({ error: "unknown" });
  await s.handle(JSON.stringify({ id: 1, do: "hello", protocol: PROTOCOL, locale: "en", people: true }));
  const before = looked, other = send({ app: "slack", field: "user", key: "k" });
  for (const field of ["start", "agree", "scan"]) expect((await send({ field })).ok).toEqual(next[field]);
  expect(looked).toBe(before); // nothing has changed yet
  end();
  await other;
  const after = looked;
  expect((await send({ field: "password", key: " a b\nc" })).ok).toEqual(next.password);
  expect(looked).toBe(after + 1);
  expect(got).toEqual([["start", ""], ["agree", ""], ["scan", ""], ["password", " a b\nc"]]);
  expect(JSON.stringify(await send({ field: "bad", key: "hidden" }))).not.toContain("hidden");
});
