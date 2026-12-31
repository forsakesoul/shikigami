// The tests expect English unless they ask for another language, whatever this computer runs in.
import { afterEach, mock } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import * as os from "node:os";
import { join } from "node:path";
import { calls, guarded } from "./no-real-ocs.ts";
delete process.env.OCS_LANG;
process.env.SHIKIGAMI_LANG = "en";
// A test that forgets to name a directory must not end up in the databases of the person running it.
const home = mkdtempSync(join(os.tmpdir(), "shikigami-test-home-"));
process.env.SHIKIGAMI_HOME = home;
process.env.OCS_HOME = join(home, "ocs");
// Settings that a test makes itself and that name none: what is left then is the home directory.
const own = join(home, "home"), instead = { ...os, homedir: () => own };
mkdirSync(own);
mock.module("node:os", () => ({ ...instead, default: instead }));
// Nor speak to the sessions of that person through their ocs.
const child = guarded();
mock.module("node:child_process", () => ({ ...child, default: child }));
afterEach(() => { const real = calls(); if (real.length) throw Error("The real ocs was called here or in the test before: " + real.join("; ")); });
// Nor ask the WeChat of that person.
process.env.OCS_WECHAT_CLI = join(home, "no-wechat-use");
// Nor start the shell of that person: only what comes from a terminal does without.
process.env.TERM ||= "dumb";
// Nor look at the sessions that run here.
process.env.CLAUDE_CONFIG_DIR = join(home, "claude");
process.env.CODEX_HOME = join(home, "codex");
process.on("exit", () => rmSync(home, { recursive: true, force: true }));
// Looked up only now: what it reads has to find the home above. Ends the run if anything still leads to the real one.
(await import("./apart.ts")).insist();
