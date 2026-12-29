import { confinedRuns } from "../../src/confined.ts";
import { findAis, programOf } from "../../src/ai.ts";
import { resolve } from "node:path"; import { readFileSync, readdirSync } from "node:fs";
process.argv[1] = resolve("src/cli.ts");
console.log("program", programOf("claude", process.env), JSON.stringify(findAis(process.env)), "lang", Intl.DateTimeFormat().resolvedOptions().locale);
const run = confinedRuns(() => process.env, () => ({ id: "claude" })), id = "real-claude-1";
console.log(run("spawn", "--run-id", id, "--", "Say hi"));
let r: any; for (let i = 0; i < 240; i++) { r = run("result", id); if (r.state !== "running") break; await Bun.sleep(500); }
console.log("RESULT", JSON.stringify(r));
const d = process.env.SHIKIGAMI_HOME + "/oncall/runs/" + id; for (const f of readdirSync(d)) try { console.log("--", f, readFileSync(d + "/" + f, "utf8").slice(0, 1500)); } catch {}
run("drop", id); process.exit();
