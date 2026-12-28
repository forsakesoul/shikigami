import { expect, test } from "bun:test";
import { ownRunner, starter } from "../src/own-process.ts";

const other = async () => ({ code: 9, stdout: "", stderr: "the other runner" });

test.if(process.platform === "darwin")("a program runs with its arguments, output and exit code, and answers for itself", async () => {
  expect(await starter()).not.toBeNull();
  const sh = (script: string, ms = 10_000) => ownRunner("/bin/sh", { PATH: "/usr/bin:/bin", NAME: "ä b" }, ms, other)(["-c", script, "sh", "a b", "ü"]);
  expect(await sh('echo "$NAME|$1|$2"; echo no >&2; exit 3')).toEqual({ code: 3, stdout: "ä b|a b|ü\n", stderr: "no\n" });
  expect(await sh("sleep 20", 200)).toMatchObject({ code: null });
  expect(await sh("cat; kill -9 $$")).toMatchObject({ code: 1 });
  const { dlopen } = await import("bun:ffi");
  const who = dlopen("/usr/lib/libSystem.B.dylib", { responsibility_get_pid_responsible_for_pid: { args: ["i32"], returns: "i32" } }).symbols.responsibility_get_pid_responsible_for_pid;
  const p = (await starter())!("/bin/sleep", ["5"], {}, "/dev/null", "/dev/null");
  try { expect(who(p.pid)).toBe(p.pid); } finally { process.kill(p.pid, "SIGKILL"); while (p.ended() === undefined) await Bun.sleep(10); }
});

test("a program that cannot be started this way goes to the usual runner", async () => {
  expect((await ownRunner("/nowhere/at/all", {}, 1000, other)([])).code).toBe(9);
});
