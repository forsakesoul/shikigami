import { expect, test } from "bun:test";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chatName } from "../src/platforms/lark/chat.ts";
import { nameRexSession } from "../src/rex.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp.ts";
autoCleanupTempDirs();

test("the session is renamed only inside Rex, and a missing rex is no error", () => {
  const dir = tempDir("shikigami-rex-"), out = join(dir, "args");
  writeFileSync(join(dir, "rex"), '#!/bin/sh\ncase "$2" in inspect) cat "' + join(dir, "session") + '"; exit;; esac\nprintf "%s\\n" "$@" >> "' + out + '"\n');
  chmodSync(join(dir, "rex"), 0o755);
  writeFileSync(join(dir, "session"), '{"windows":[{}]}');
  const env = { PATH: dir + ":/usr/bin:/bin", REX_BLOCK: "block:1" };
  expect(nameRexSession("联调群", { PATH: env.PATH })).toBe(false);
  expect(existsSync(out)).toBe(false);
  expect(nameRexSession("联调群", { PATH: "/nonexistent", REX_BLOCK: "block:1" })).toBe(false);
  expect(nameRexSession("--help\n\u001b[31m 联调群", env)).toBe(true);
  const args = ["rename", "--autostart=false", "--timeout", "3s", "--", "--help [31m 联调群"];
  expect(readFileSync(out, "utf8").trim().split("\n")).toEqual(["window", ...args, "session", ...args]);
  // More tabs: the session is the project's, only the tab is renamed.
  writeFileSync(join(dir, "session"), '{"windows":[{},{}]}');
  writeFileSync(out, "");
  expect(nameRexSession("另一个群", env)).toBe(true);
  expect(readFileSync(out, "utf8").trim().split("\n")).toEqual(["window", ...args.slice(0, -1), "另一个群"]);
});

test("a group gives its name, a direct chat the other person's", async () => {
  const answer = (chat: object, messages: object[] = []) => async (args: readonly string[]) =>
    ({ code: 0, stderr: "", stdout: JSON.stringify({ ok: true, data: args[1] === "chats" ? chat : { messages } }) });
  const me = async () => "ou_me";
  const mine = { sender: { id: "ou_me", name: "Me" } }, theirs = { sender: { id: "ou_karl", name: "Karl" } };
  expect(await chatName(answer({ chat_mode: "group", name: " 联调群 " }), "user", "oc_x", me)).toBe("联调群");
  expect(await chatName(answer({ chat_mode: "p2p", name: "" }, [mine, theirs]), "user", "oc_x", me)).toBe("Karl");
  expect(await chatName(answer({ chat_mode: "p2p", name: "" }, [mine]), "user", "oc_x", me)).toBeNull();
  expect(await chatName(answer({ chat_mode: "p2p", name: "" }, [theirs]), "user", "oc_x", async () => undefined)).toBeNull();
});

test.if(process.platform === "darwin")("either Rex command that can start the server answers for itself on macOS", () => {
  const dir = tempDir("shikigami-supervise-"), rex = join(dir, "rex.ts");
  writeFileSync(rex, `#!/usr/bin/env bun
import { dlopen } from "bun:ffi";
import { appendFileSync } from "node:fs";
const who = dlopen("/usr/lib/libSystem.B.dylib", {
  responsibility_get_pid_responsible_for_pid: { args: ["i32"], returns: "i32" },
}).symbols.responsibility_get_pid_responsible_for_pid;
const args = process.argv.slice(2);
appendFileSync(process.env.HOME + "/calls", args.slice(0, 2).join(" ") + " " + (who(process.pid) === process.pid) + "\\n");
if (args[1] === "ls") console.log('{"sessions":[]}');
else process.exit(1); // Stop the supervisor after its first attempt.
`, { mode: 0o755 });
  const result = Bun.spawnSync([process.execPath, "src/cli.ts", "lark", "oncall", "supervise", rex], {
    env: { HOME: dir, PATH: process.env.PATH, SHIKIGAMI_HOME: dir, SHIKIGAMI_LANG: "en", SHIKIGAMI_NO_UPDATE_CHECK: "1" },
    timeout: 10_000,
  });
  expect(result.stderr.toString()).toContain("Could not open Rex session");
  expect(readFileSync(join(dir, "calls"), "utf8")).toBe("session ls true\nsession new true\n");
}, 15_000);
