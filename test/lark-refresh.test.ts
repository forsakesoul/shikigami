import { expect, test } from "bun:test";
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { User } from "../src/platforms/lark/tasks.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";

autoCleanupTempDirs();
function fixture(initial: string, after: string, status = "ready") {
  const dir = tempDir("shiki-refresh-"),
    bin = join(dir, "lark-cli");
  writeFileSync(
    bin,
    `#!/bin/sh
cd "$(dirname "$0")"
echo "$*" >> calls
case "$1 $2" in
 'auth status')
 if [ -f refreshed ]; then
   echo '{"identities":{"user":{"openId":"${after}","status":"${status}"}}}'
 else
   echo '{"identities":{"user":{"openId":"${initial}","status":"needs_refresh"}}}'
 fi;;
 'api GET') touch refreshed; echo '{"ok":true,"identity":"user","data":{}}';;
 'task +comment') echo '{"ok":true,"identity":"user","data":{"id":"sent"}}';;
 *) exit 1;;
esac
`,
    { mode: 0o700 },
  );
  return {
    api: new User({ owner: "owner", lark: bin, rules: [] }),
    calls: () => readFileSync(join(dir, "calls"), "utf8").trim().split("\n"),
  };
}
test("renew a matching user with one read, verify again, then write once", () => {
  const f = fixture("owner", "owner");
  expect(f.api.comment("T", "ok").id).toBe("sent");
  expect(f.calls()).toEqual([
    "auth status --json",
    "api GET /open-apis/authen/v1/user_info --as user",
    "auth status --json",
    "task +comment --task-id T --content ok --as user",
  ]);
});
test("no probing for a different owner, no writes after switching users or a failed refresh", () => {
  const wrong = fixture("other", "owner");
  expect(() => wrong.api.comment("T", "ok")).toThrow();
  expect(wrong.calls()).toEqual(["auth status --json"]);
  for (const f of [
    fixture("owner", "other"),
    fixture("owner", "owner", "needs_refresh"),
  ]) {
    expect(() => f.api.comment("T", "ok")).toThrow();
    expect(f.calls().filter((c) => c.includes("user_info"))).toHaveLength(1);
    expect(f.calls().some((c) => c.includes("+comment"))).toBeFalse();
  }
});

import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { saysUnreached, unreached, Unreached } from "../src/platforms/lark/login.ts";
import { setup } from "../src/platforms/lark/oncall-setup.ts";
import { why } from "../src/platforms/lark/calendar.ts";
import { standings } from "../src/platforms/oncall-apps.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { detectLang, LOCALES } from "../src/i18n.ts";

/** A lark-cli whose access ran out. renew: what the request does that would renew it. */
function idle(renew: string, status = "needs_refresh") {
  const dir = tempDir("shiki-idle-"), bin = join(dir, "lark-cli");
  writeFileSync(join(dir, "status"), status);
  writeFileSync(bin, `#!/bin/sh
cd "$(dirname "$0")"
echo "$1 $2" >> calls
case "$1" in
 auth) read -r s < status; echo "{\\"identities\\":{\\"user\\":{\\"openId\\":\\"ou_example\\",\\"status\\":\\"$s\\",\\"available\\":true}}}";;
 api) ${renew};;
esac
`, { mode: 0o700 });
  const api = new OncallApi();
  api.bin = bin;
  return { api, bin, set: (s: string) => writeFileSync(join(dir, "status"), s), asked: () => readFileSync(join(dir, "calls"), "utf8").split("\n").filter((c) => c === "api GET").length };
}
const OK = "echo ready > status; echo '{\"ok\":true}'", OFFLINE = "echo '{\"ok\":false,\"error\":{\"type\":\"network\",\"retryable\":true}}' >&2; exit 4";
const REFUSED = "echo missing > status; echo '{\"ok\":false,\"error\":{\"type\":\"authentication\"}}' >&2; exit 3";
const login = () => setup[detectLang()].login, failure = (work: () => unknown) => (async () => work())().then(() => undefined, (e: Error) => e);

test("on-call lets lark-cli renew an access that ran out, and is signed in (#724)", async () => {
  const a = idle(OK), b = idle(OK);
  expect([a.api.identity(), a.api.identity(), a.asked()]).toEqual(["ou_example", "ou_example", 1]);
  expect([await b.api.signedInAs(), b.asked()]).toEqual(["ou_example", 1]);
});
test("many who ask at once wait for one renewal", async () => {
  const f = idle("sleep 0.3; " + OK);
  expect(await Promise.all(Array.from({ length: 5 }, () => f.api.signedInAs()))).toEqual(Array(5).fill("ou_example"));
  expect(f.asked()).toBe(1);
});
test("only what Lark refuses is an expired sign-in", async () => {
  for (const f of [idle(REFUSED), idle("echo '{\"ok\":false,\"error\":{\"type\":\"authentication\"}}' >&2; exit 3")]) {
    expect((await failure(() => f.api.signedInAs()))?.message).toBe(login());
    expect((await failure(() => f.api.identity()))?.message).toBe(login());
  }
  const out = idle(OK, "missing");
  expect((await failure(() => out.api.identity()))?.message).toBe(login());
  expect(out.asked()).toBe(0);
});
test("without a network nobody is signed out; it is not tried over and over, and goes on once it is renewed", async () => {
  const f = idle(OFFLINE);
  expect(await failure(() => f.api.identity())).toBeInstanceOf(Unreached);
  expect(await failure(() => f.api.signedInAs())).toBeInstanceOf(Unreached);
  expect(f.asked()).toBe(1);
  const desk = new Desk(f.api, tempDir("shiki-idle-desk-"));
  // Whether lark-cli is there is asked of this computer, which may have none.
  const before = process.env.OCS_LARK_CLI;
  process.env.OCS_LARK_CLI = f.bin;
  const [lark] = await standings(desk, { lark: (await import("../src/platforms/oncall-apps.ts")).asks().lark! }).finally(() => { if (before === undefined) delete process.env.OCS_LARK_CLI; else process.env.OCS_LARK_CLI = before; });
  expect(lark).toMatchObject({ state: "unclear", how: unreached(detectLang()) });
  desk.db.close();
  f.set("ready"); // by another program
  expect(f.api.identity()).toBe("ou_example");
});
test("no wording of it reads like a lost sign-in, in no language", () => {
  for (const l of LOCALES) {
    expect(why(Error(unreached(l))).why).toBe("failed");
    expect(unreached(l).length).toBeLessThan(100); // what is noted is cut there
    expect(saysUnreached(unreached(l))).toBeTrue();
    expect(saysUnreached(setup[l].login)).toBeFalse();
  }
  expect([saysUnreached("+messages-search failed network"), saysUnreached("+messages-search failed 99991672"), saysUnreached(null)]).toEqual([true, false, false]);
});

import { matchesService, refresh, type Waiting } from "../src/platforms/lark/refresh.ts";
import { codeStamp, type PollerRecord } from "../src/wake-cli.ts";
test("only refresh matching service processes from the same user and binary",()=>{
  const bin="/tmp/with spaces/shikigami";
  const check=(line:string)=>matchesService(line,501,bin,"poller");
  expect(check("  501 "+bin+" lark serve")).toBeTrue();
  expect(check("501 "+bin+" lark serve --interval 30")).toBeTrue();
  expect(check("502 "+bin+" lark serve")).toBeFalse();
  expect(check("501 /other/shikigami lark serve")).toBeFalse();
  expect(check("501 "+bin+" lark serve --once")).toBeFalse();
  expect(matchesService("501 "+bin+" lark oncall serve",501,bin,"desk")).toBeTrue();
  expect(matchesService("501 "+bin+" lark oncall supervise",501,bin,"desk")).toBeFalse();
});

test("after an upgrade a slow start is waited for, and one service that fails does not stop the other", async () => {
  const old: PollerRecord = { pid: 11, interval: 30, started: 1, code: process.execPath + "@old" }, now: PollerRecord = { ...old, pid: 12, code: codeStamp() };
  const said: string[] = [], log = console.log;
  console.log = (x: string) => { said.push(x); };
  const go = async (o: { after?: number; starts?: boolean; ensure?: () => Promise<number | null>; receiver?: () => Promise<void>; from?: PollerRecord }) => {
    said.length = 0;
    let record: PollerRecord | null = o.from ?? old, received = 0;
    const w: Waiting = { owned: () => true, starting: () => o.starts === true, patience: 1000, pause: 5, notice: 300 }; // wide margins: a busy CI Mac takes its time
    // Like the real one on a busy Mac: it gives up before the new poller has written its record.
    const ensure = o.ensure ?? (async () => { record = null; if (o.after !== undefined) setTimeout(() => { record = now; }, o.after); return null; });
    const error = await refresh(() => record, ensure, async () => { received++; await o.receiver?.(); }, w, false).then(() => "", (e: Error) => e.message);
    return { error, received, said: [...said] };
  };
  try {
    expect(await go({ after: 10 })).toEqual({ error: "", received: 1, said: ["Lark poller updated"] });
    expect(await go({ after: 500 })).toEqual({ error: "", received: 1, said: ["Services are still starting, please wait…", "Lark poller updated"] });
    const slow = await go({ starts: true });
    expect([slow.error, slow.received, slow.said.at(-1)]).toEqual(["", 1, "The new Lark poller is still starting. Check later with shikigami lark status"]);
    const gone = await go({});
    expect([gone.error, gone.received]).toEqual(["The Lark poller did not start after the upgrade. Check shikigami lark status", 1]);
    expect(await go({ ensure: async () => { throw Error("lock"); }, receiver: async () => { throw Error("receiver"); } })).toEqual({ error: "lock\nreceiver", received: 1, said: [] });
    expect(await go({ from: { ...old, interval: 1 } })).toMatchObject({ error: "Check Lark polling interval", received: 1 });
    expect(await go({ from: now })).toEqual({ error: "", received: 1, said: [] });
  } finally { console.log = log; }
});
test("where the poller moves on by itself only the receiver is refreshed", async () => {
  let looked = 0, received = 0;
  await refresh(() => { looked++; return null; }, async () => null, async () => { received++; }, undefined, true);
  expect([looked, received]).toEqual([0, 1]);
});
