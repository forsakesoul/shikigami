// Stands in for claude.exe in a terminal: notes how it was started, is on Claude Code's list of what runs, and stays.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
const here = dirname(process.execPath), args = process.argv.slice(2), id = args[args.indexOf("--resume") + 1]!;
mkdirSync(join(here, ".claude", "sessions"), { recursive: true });
writeFileSync(join(here, ".claude", "sessions", process.pid + ".json"), JSON.stringify({ pid: process.pid, sessionId: id, cwd: process.cwd(), status: "idle", entrypoint: "cli" }));
writeFileSync(join(here, "started.json"), JSON.stringify({ args, cwd: process.cwd(), tty: process.stdin.isTTY === true }));
console.log("a session", id);
setTimeout(() => {}, 120_000);
export {};
