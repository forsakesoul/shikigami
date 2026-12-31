// Use the pinned Windows download for version only. All account operations use a stand-in.
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { unlink } from "../../src/platforms/whatsapp/connect.ts";
import { install, usable } from "../../src/platforms/whatsapp/install.ts";
import { endListener, listenWhatsapp } from "../../src/platforms/whatsapp/listen.ts";
import { isLinked, ownDir, storeDir } from "../../src/platforms/whatsapp/wacli.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "式神 whatsapp ")));
const env = { ...process.env, HOME: root, USERPROFILE: root, SHIKIGAMI_HOME: join(root, "home"), OCS_HOME: join(root, "ocs"),
  SHIKIGAMI_NO_STATS: "1", SHIKIGAMI_NO_UPDATE_CHECK: "1", OCS_WACLI_CLI: "", WACLI_STORE_DIR: "never use this" };
assert.deepEqual(await install(env), { bin: join(ownDir(env), "wacli.exe") });
assert.equal(usable(env), join(ownDir(env), "wacli.exe"));

const bin = env.OCS_WACLI_CLI = resolve(process.argv[2]!, "doubles", "wacli.exe"), store = storeDir(env);
mkdirSync(store, { recursive: true });
writeFileSync(join(store, "session.db"), "");
assert.equal(await isLinked(bin, env), true);
const chats = spawnSync(resolve(process.argv[2]!, "shikigami.exe"), ["whatsapp", "chats"], { env, cwd: root, encoding: "utf8" });
assert.equal(chats.status, 0, chats.stderr);
assert.equal(JSON.parse(chats.stdout)[0].name, "Trial");
let rang = false;
const listener = listenWhatsapp({ bin, env, log: console.log, ring: () => { rang = true; } });
try {
  listener.follow([], true);
  for (let i = 0; i < 100 && !rang; i++) await Bun.sleep(100);
  assert.ok(rang);
  const note = join(store, "..", "listener.json");
  const { pid } = JSON.parse(readFileSync(note, "utf8"));
  const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const other = { ...env, SHIKIGAMI_HOME: join(root, "other") };
  mkdirSync(storeDir(other), { recursive: true });
  writeFileSync(join(storeDir(other), "..", "listener.json"), JSON.stringify({ pid }));
  endListener(other);
  assert.ok(alive(), "another store cannot stop it");
  assert.equal(await unlink(env), "gone");
  for (let i = 0; i < 50 && alive(); i++) await Bun.sleep(100);
  assert.ok(!alive() && !existsSync(store));
} finally { await listener.stop(); }
console.log("WhatsApp download, chats, listener and disconnect passed");
