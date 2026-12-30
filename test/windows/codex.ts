// Drafts by the real Codex on Windows, as npm installs it: found, held to answering, and its login shared or one of its own.
// The model is made up, a server in this script, so nothing leaves the computer. bun test/windows/codex.ts <folder npm installed to>
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { canLink, findAis, linking, programOf } from "../../src/ai.ts";
import { offerCodex } from "../../src/codex-signin.ts";
import { confined, ownHome } from "../../src/confined.ts";
import { RUN_COMMAND, runConfined } from "../../src/run-windows.ts";

// A draft starts this program again, which here is this script.
if (process.argv[2] === RUN_COMMAND) { runConfined(process.argv.slice(3)); await new Promise(() => {}); }

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "式神 codex "))), theirs = join(root, ".codex"), own = join(root, "shiki", "oncall", "codex"), asked: any[] = [];
const REPLY = '{"reply":"It is on the test server"}';
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(r) {
  if (r.method !== "POST" || !new URL(r.url).pathname.endsWith("/responses")) return new Response("", { status: 404 });
  asked.push({ ...(await r.json() as object), auth: r.headers.get("authorization") });
  const item = { type: "message", role: "assistant", id: "msg_1", content: [{ type: "output_text", text: REPLY }] };
  const events = [{ type: "response.created", response: { id: "resp_1" } }, { type: "response.output_item.done", item }, { type: "response.completed", response: { id: "resp_1", usage: { input_tokens: 1, input_tokens_details: null, output_tokens: 1, output_tokens_details: null, total_tokens: 2 } } }];
  return new Response(events.map((e) => "event: " + e.type + "\ndata: " + JSON.stringify(e) + "\n\n").join(""), { headers: { "content-type": "text/event-stream" } });
} });
mkdirSync(theirs, { recursive: true });
writeFileSync(join(theirs, "config.toml"), 'model = "made-up"\nmodel_provider = "here"\n[model_providers.here]\nname = "here"\nbase_url = "http://127.0.0.1:' + server.port + '/v1"\nwire_api = "responses"\nrequires_openai_auth = true\n[mcp_servers.x]\ncommand = "none"\n');
writeFileSync(join(theirs, "AGENTS.md"), "MY OWN RULES");
const login = (key: string) => JSON.stringify({ auth_mode: "apikey", OPENAI_API_KEY: key });
writeFileSync(join(theirs, "auth.json"), login("sk-theirs"));
Object.assign(process.env, { CODEX_HOME: theirs, SHIKIGAMI_HOME: join(root, "shiki"), PATH: (process.argv[2] ? process.argv[2] + delimiter : "") + process.env.PATH });
for (const k of ["CODEX_API_KEY", "OPENAI_API_KEY", "CODEX_ACCESS_TOKEN"]) delete process.env[k];
const check = (what: string, ok: boolean, more?: unknown) => { if (!ok) { console.log(more); throw Error("Wrong: " + what); } console.log("ok", what); };
const is = () => findAis(process.env).find((x) => x.id === "codex");
let n = 0;
const draft = async () => {
  const id = "windows-codex-" + ++n;
  confined("spawn", "/", "--host", "codex", "--run-id", id, "--", "A question of somebody else");
  for (let i = 0; i < 240; i++) { const r = confined("result", id); if (r.state !== "running") return { ...r, err: readFileSync(join(root, "shiki", "oncall", "runs", id, "err"), "utf8").slice(-2000) }; await Bun.sleep(250); }
  throw Error("Not in time: the draft");
};
mkdirSync(join(root, "shiki", "oncall"), { recursive: true });
writeFileSync(join(root, "shiki", "oncall", "ai.json"), JSON.stringify({ id: "codex", by: "user" }));

console.log(programOf("codex", process.env), "links:", canLink(process.env));
linking.able = false;
check("without links its login is out of reach", is()?.why === "keychain", is());
ownHome(process.env);
check("and is not copied", !existsSync(join(own, "auth.json")));
const said: string[] = [];
writeFileSync(join(root, "shiki", "oncall", "ai.json"), "{}");
offerCodex("en", false, process.env, { here: () => false, open: () => null, say: (l) => { said.push(l); } });
if (!findAis(process.env).some((x) => x.ready)) check("the user gets one line to sign in with", said.length === 1 && said[0]!.includes("$env:CODEX_HOME='" + own.replaceAll("'", "''") + "'"), said);
writeFileSync(join(root, "shiki", "oncall", "ai.json"), JSON.stringify({ id: "codex", by: "user" }));
writeFileSync(join(own, "auth.json"), login("sk-own"));
check("signed in for Shikigami alone it is ready", is()?.ready === true, is());
const a = await draft();
check("it writes a draft with that login", a.state === "ended" && a.reply === REPLY && asked.at(-1)?.auth === "Bearer sk-own", { a, asked });
check("the login stays", readFileSync(join(own, "auth.json"), "utf8") === login("sk-own"));
const tools = (asked.at(-1)?.tools ?? []).map((t: any) => t.name ?? t.type);
check("without a tool to act with, and without the user's rules", !tools.some((t: string) => /shell|exec|patch|mcp|web/i.test(t)) && !JSON.stringify(asked.at(-1)).includes("MY OWN RULES"), tools);
linking.able = undefined;
if (process.platform !== "win32" || canLink(process.env)) {
  const b = await draft();
  check("with links it uses the user's own", b.state === "ended" && b.reply === REPLY && asked.at(-1)?.auth === "Bearer sk-theirs" && lstatSync(join(own, "auth.json")).isSymbolicLink(), { b, asked: asked.length });
} else console.log("this computer does not allow links");
server.stop(true);
console.log("Codex works on Windows");
process.exit();
