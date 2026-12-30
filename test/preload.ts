// The tests expect English unless they ask for another language, whatever this computer runs in.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
delete process.env.OCS_LANG;
process.env.SHIKIGAMI_LANG = "en";
// A test that forgets to name a directory must not end up in the databases of the person running it.
const home = mkdtempSync(join(tmpdir(), "shikigami-test-home-"));
process.env.SHIKIGAMI_HOME = home;
// Nor ask the WeChat of that person.
process.env.OCS_WECHAT_CLI = join(home, "no-wechat-use");
// Nor start the shell of that person: only what comes from a terminal does without.
process.env.TERM ||= "dumb";
// Nor look at the sessions that run here.
process.env.CLAUDE_CONFIG_DIR = join(home, "claude");
process.env.CODEX_HOME = join(home, "codex");
process.on("exit", () => rmSync(home, { recursive: true, force: true }));
