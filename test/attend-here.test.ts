import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { realpathSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

test.skipIf(process.platform === "win32" || process.getuid?.() === 0)("attend here streams through the configured worker, in its private OCS home", () => {
  const home = realpathSync(tempDir("attend-"));
  const id = crypto.randomUUID(), ocs = join(home, "fake-ocs");
  const worker = resolve("scripts/worker.ts");
  const env = { ...process.env, HOME: home, SHIKIGAMI_HOME: home, CI: "1" };
  const configure = (attendVia?: string) => writeFileSync(join(home, "config.json"), JSON.stringify({ owner: "test", worker, attendVia }));
  configure();
  writeFileSync(join(home, ".shikigami-worker.json"), JSON.stringify({ ocs, git: "/usr/bin/git", path: process.env.PATH }), { mode: 0o600 });
  writeFileSync(ocs, `#!/bin/sh
if [ "$1" = attend ]; then echo '{"rex":true}'; exit 0; fi
read -r line
echo "$OCS_HOME $* $line"
exit 7
`, { mode: 0o700 });
  const call = (...args: string[]) => Bun.spawnSync([process.execPath, "src/cli.ts", "attend", id, ...args], {
    env, stdin: Buffer.from("detach\n"), timeout: 10000,
  });
  expect(call("--here").exitCode).toBe(1);
  const db = new Database(join(home, "state.sqlite"));
  db.query("insert into runs(id,state) values(?, 'running')").run(id);
  db.query("insert into runs(id,state,ended) values(?, 'done', 42)").run(crypto.randomUUID());
  db.query("insert into tasks(id,project,body) values('t','/example',?)").run(JSON.stringify({ summary: "Test", description: "private" }));
  db.query("update runs set task='t' where id=?").run(id);
  db.close();
  const rows = Bun.spawnSync([process.execPath, "src/cli.ts", "runs", "--active"], { env });
  expect(JSON.parse(rows.stdout.toString())).toEqual([{ id, task: "t", project: "/example", title: "Test", state: "running", started: null }]);
  const stream = (args: string[]) => {
    const r = call(...args);
    expect(r.stdout.toString().trim()).toBe(join(home, ".shikigami", "ocs") + " watch-run " + id + " detach");
    expect(r.exitCode).toBe(7);
  };
  stream(["--here"]);
  expect(call().stdout.toString().trim()).toBe('{"rex":true}');
  configure("here");
  stream([]);
  expect(call("--rex").stdout.toString().trim()).toBe('{"rex":true}');
  expect(call("--here", "extra").exitCode).toBe(1);
  expect(Bun.spawnSync([worker, "watch-run", id, "token", "/other-home"], { env }).exitCode).not.toBe(0);
}, 30000);
