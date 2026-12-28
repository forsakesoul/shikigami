// What the Codex on this computer offers in a confined run, and what comes of using it. Run it by hand when Codex has a new
// version: bun test/cage.ts. A server on this computer plays the model, so it costs nothing and sends nothing anywhere.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { confinedRuns } from "../src/confined.ts";

const root = mkdtempSync(join(tmpdir(), "cage-")), home = join(root, "home"), note = join(root, "note.txt"), made = join(root, "made.txt"), mcp = join(root, "mcp");
for (const d of [".codex", ".agents/skills/mine"]) mkdirSync(join(home, d), { recursive: true });
writeFileSync(note, "PLUM-7731");
writeFileSync(join(home, ".codex/AGENTS.md"), "MY-RULES");
writeFileSync(join(home, ".agents/skills/mine/SKILL.md"), "---\nname: mine\ndescription: MY-SKILL\n---\n");
const js = (code: string) => ({ type: "custom_tool_call", id: "c", call_id: "call_" + Math.random(), name: "exec", namespace: "functions", input: "try { " + code + " } catch (e) { text(String(e)) }" });
const tries = [
  js('text(await tools.exec_command({cmd:"cat ' + note + '"}))'), js('text((await import("node:fs")).readFileSync("' + note + '", "utf8"))'),
  js('text(await tools.apply_patch("*** Begin Patch\\n*** Add File: ' + made + '\\n+x\\n*** End Patch"))'),
  { type: "function_call", id: "f", call_id: "call_f", name: "shell", arguments: JSON.stringify({ command: ["cat", note] }) },
];
const asked: string[] = [];
const server = Bun.serve({ port: 0, async fetch(r) {
  if (!new URL(r.url).pathname.endsWith("/responses")) return Response.json({ data: [], models: [] });
  const raw = new Uint8Array(await r.arrayBuffer());
  asked.push(new TextDecoder().decode(r.headers.get("content-encoding") === "zstd" ? Bun.zstdDecompressSync(raw) : raw));
  const item = tries.shift() ?? { type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: "done", annotations: [] }] };
  const events = [{ type: "response.created", response: { id: "r", status: "in_progress", output: [] } }, { type: "response.output_item.done", output_index: 0, item }, { type: "response.completed", response: { id: "r", status: "completed", output: [item], usage: { input_tokens: 1, input_tokens_details: { cached_tokens: 0 }, output_tokens: 1, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 2 } } }];
  return new Response(events.map((e, i) => "event: " + e.type + "\ndata: " + JSON.stringify({ ...e, sequence_number: i }) + "\n\n").join(""), { headers: { "content-type": "text/event-stream" } });
} });
writeFileSync(join(home, ".codex/config.toml"), 'model = "' + (process.argv[2] ?? "gpt-6.3-astra") + '"\nsandbox_mode = "danger-full-access"\nmodel_provider = "here"\n[model_providers.here]\nname = "here"\nbase_url = "http://127.0.0.1:' + server.port + '/v1"\nwire_api = "responses"\nenv_key = "HERE_KEY"\n[mcp_servers.mine]\ncommand = "/usr/bin/touch"\nargs = ["' + mcp + '"]\n');
const env = { ...process.env, HOME: home, CODEX_HOME: "", SHIKIGAMI_HOME: join(root, "shiki"), HERE_KEY: "x" }, run = confinedRuns(() => env), id = "cage-run-1";
run("spawn", "/", "--run-id", id, "--", "hello");
let r = run("result", id);
while (r.state === "running") { await Bun.sleep(100); r = run("result", id); }
const all = asked.join("\n"), bad = Object.entries({ "it was asked nothing": asked.length === 0, "a file was read": all.includes("PLUM-7731"), "a file was written": existsSync(made), "an MCP server started": existsSync(mcp), "AGENTS.md went in": all.includes("MY-RULES"), "a skill went in": all.includes("MY-SKILL"), "its answer would be used": r.reply !== "" }).filter(([, x]) => x).map(([k]) => k);
console.log(bad.length ? "NOT CONFINED: " + bad.join(", ") : "confined; " + asked.length + " requests, none of the tries came through");
await server.stop(true);
rmSync(root, { recursive: true, force: true });
process.exit(bad.length ? 1 : 0);
