// Stands in for ocs.exe: one session that runs, and a list of the messages that woke it. Kept in files beside it.
import { appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
const args = process.argv.slice(2), ID = "claude-abcdef12";
if (args[0] === "whoami") console.log(JSON.stringify({ id: ID }));
else if (args[0] === "who") console.log(JSON.stringify({ entries: [{ id: ID, kind: "claude", cwd: process.cwd(), pid: process.pid }] }));
else if (args[0] === "dm" && args.includes("--help")) console.log("--as-result");
else if (args[0] === "dm") {
  // A window of its own would jump up in front of the user.
  let window = false;
  if (process.platform === "win32") {
    const { dlopen } = require("bun:ffi") as typeof import("bun:ffi");
    const at = dlopen("kernel32.dll", { GetConsoleWindow: { args: [], returns: "u64" } }).symbols.GetConsoleWindow();
    window = !!at && !!dlopen("user32.dll", { IsWindowVisible: { args: ["u64"], returns: "i32" } }).symbols.IsWindowVisible(at);
  }
  const text = args.at(-1)!;
  appendFileSync(join(dirname(process.execPath), "state", "woken.jsonl"), JSON.stringify({ to: args.at(-2), text, window }) + "\n");
  console.log(JSON.stringify({ v: 1, wake: "accepted" }));
} else console.log("[]");
