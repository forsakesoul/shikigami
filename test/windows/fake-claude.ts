// Stands in for claude.exe: answers like it, and leaves processes behind, one of which has lost its parent.
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
const args = process.argv.slice(2), child = (mode: string) => spawn(process.execPath, [mode], { stdio: "ignore", windowsHide: true, detached: true });
if (args[0] === "_stay") setInterval(() => {}, 1000);
else if (args[0] === "_middle") { child("_stay").unref(); setTimeout(() => process.exit(0), 500); }
else if (args.includes("--help")) console.log(["--safe-mode", "--tools <tools...>", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence", "--no-chrome", "--output-format <f>"].map((f) => "  " + f).join("\n"));
else if (args[0] === "auth") console.log('{"loggedIn":true}');
else {
  // A conversation that goes on brings its earlier messages along.
  const all = readFileSync(0, "utf8"), said = all.slice(all.lastIndexOf("messages to answer follow")), slow = said.includes("take your time");
  appendFileSync(join(dirname(process.execPath), "state", "drafts"), (slow ? "slow" : "quick") + "\n");
  child("_stay").unref(); child("_middle").unref();
  await Bun.sleep(slow ? 10_000 : 1_500);
  const reply = said.includes("新版上测试服了吗") ? "上了，今天上午发的" : slow ? "The long version is on the test server too." : "The build is on the test server since this morning" + (/second question/.test(said) ? ", the new one as well." : ".");
  console.log(JSON.stringify({ type: "system", subtype: "init", tools: [], mcp_servers: [] }));
  console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: JSON.stringify({ reply, why: "asked for the build", waiting: false }) }));
  process.exit(0);
}
export {};
