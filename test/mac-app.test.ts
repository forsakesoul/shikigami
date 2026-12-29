// The app is offered once to somebody who has only the command.
import { expect, test } from "bun:test";
import { cmdApp, offerApp } from "../src/mac-app.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const one = (more: object = {}) => {
  const said: string[] = [], env = { SHIKIGAMI_HOME: tempDir("mac-app-") };
  const deps = { mac: true, app: () => false, say: (s: string) => { said.push(s); }, ...more };
  return { said, env, offer: (args: string[], extra: object = {}) => offerApp(args, { ...env, ...extra }, deps) };
};

test("once on a computer, whichever command says it", () => {
  const { said, offer } = one();
  offer(["lark", "oncall", "status"]); offer(["lark", "oncall", "cover", "all"]); offer(["wechat", "oncall", "status"]);
  expect(said).toHaveLength(1);
  expect(said[0]).toContain("shikigami app install");
});
test("never after a no", () => {
  const { said, env, offer } = one();
  expect(cmdApp(["no"], env)).toBe(0);
  offer(["lark", "oncall", "status"]);
  expect(said).toEqual([]);
});
test("not with the app, on another system, from a server, or in the service's own commands", () => {
  for (const x of [one({ app: () => true }), one({ mac: false })]) { x.offer(["lark", "oncall", "status"]); expect(x.said).toEqual([]); }
  const { said, offer } = one();
  offer(["lark", "oncall", "status"], { SSH_CONNECTION: "x" }); offer(["lark", "oncall", "status"], { CI: "1" });
  for (const op of ["app", "serve", "bar", "prepare"]) offer(["lark", "oncall", op]);
  offer(["lark", "send", "x"]); offer([""]);
  expect(said).toEqual([]);
});
