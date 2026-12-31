import { expect, test } from "bun:test";
import { chmodSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LOCALES } from "../src/i18n.ts";
import { cmdLark } from "../src/platforms/lark/cli.ts";
import { partyMessages } from "../src/platforms/lark/party/i18n.ts";
import { CALLS, larkLogin, scopesOf } from "../src/platforms/lark/scopes.ts";
import { User } from "../src/platforms/lark/tasks.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const src = join(import.meta.dir, "../src");
const texts = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts")).map((f) => [f.replaceAll("\\", "/"), readFileSync(join(src, f), "utf8")] as const);

test("every command of lark-cli in the source has its permissions in the table, and nothing else is asked for (#724)", () => {
  const known = new Set(Object.values(CALLS).flatMap((c) => Object.keys(c))), used = new Set<string>();
  for (const [f, text] of texts) {
    if (!f.startsWith("platforms/") || /dingtalk|mail\//.test(f)) continue;
    for (const [, app, a, b] of text.matchAll(/"(im|contact|task|calendar)",\s*"(\+[\w-]+|[a-z][\w.]*)"(?:,\s*"([a-z_]+)")?/g)) used.add(app + " " + a + (a!.startsWith("+") ? "" : " " + b));
    if (f.endsWith("lark/calendar.ts")) for (const [, a, b] of text.matchAll(/call\("(\w+)", "(\w+)"/g)) used.add("calendar " + a + " " + b);
  }
  expect([...used].filter((c) => !known.has(c))).toEqual([]);
  expect([...known].filter((c) => !used.has(c))).toEqual([]);
});
test("signing in asks for chats only; calendar and tasks are asked for apart", () => {
  const login = scopesOf("login").split(" ");
  expect(login).toContain("im:message.send_as_user");
  expect(login.filter((s) => !/^(?:im|search:message|contact:user)/.test(s))).toEqual([]);
  expect(new Set(login).size).toBe(login.length);
  expect(scopesOf("calendar").split(" ").every((s) => /:(?:read|readonly)$/.test(s))).toBeTrue();
  expect(scopesOf("calendar", "tasks")).not.toContain("im:");
  for (const [f, text] of texts) expect([f, /--recommend --scope|"--recommend", "--scope"/.test(text)]).toEqual([f, false]);
  for (const l of LOCALES) expect([partyMessages(l).partyNoSelf, partyMessages(l).partyGuide("x", "oc_x")].every((t) => t.includes("shikigami lark login"))).toBeTrue();
});
test("shikigami lark login hands over what is asked for, and how it ended", async () => {
  const dir = tempDir("shiki-login-"), bin = join(dir, "lark-cli");
  writeFileSync(bin, "#!/bin/sh\nprintf '%s\\n' \"$@\" > '" + dir + "/args'\nexit 3\n");
  chmodSync(bin, 0o700);
  const env = { ...process.env, OCS_LARK_CLI: bin, OCS_HOME: join(dir, "ocs") }, before = process.exitCode;
  const run = async (...flags: string[]) => { await cmdLark({ positional: ["login"], flags: new Map(flags.map((f) => [f, true as const])) }, "en", env); return readFileSync(join(dir, "args"), "utf8").trim().split("\n"); };
  try {
    expect(await run()).toEqual(larkLogin("login"));
    expect(process.exitCode).toBe(3);
    expect(await run("tasks")).toEqual(larkLogin("tasks"));
    expect(await run("calendar")).toEqual(larkLogin("calendar", "calendar-write"));
  } finally { process.exitCode = before ?? 0; }
});
test("tasks that were not allowed say how to allow them; the sign-in itself still counts", () => {
  const dir = tempDir("shiki-tasks-"), bin = join(dir, "lark-cli");
  writeFileSync(bin, `#!/bin/sh
case "$1" in
 auth) echo '{"identities":{"user":{"openId":"ou_me","status":"ready","available":true}}}';;
 *) echo '{"ok":false,"error":{"type":"authorization","subtype":"missing_scope"}}' >&2; exit 3;;
esac
`);
  chmodSync(bin, 0o700);
  const user = new User({ lark: bin, owner: "ou_me" } as ConstructorParameters<typeof User>[0]);
  expect(user.check().openId).toBe("ou_me");
  expect(() => [...user.listTasks()]).toThrow("shikigami lark login --tasks");
  expect(() => [...user.listComments("t")]).toThrow("shikigami lark login --tasks");
  expect(() => [...user.listChat("oc_x", "2026-01-01")]).toThrow("Command failed");
});
