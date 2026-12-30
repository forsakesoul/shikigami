// dws for people who do not have it: the package of its own GitHub release, of one version whose checksums are written down
// here. It is kept in our folder of tools, and the PATH stays as it is.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { childEnv, dwsPath, ownDir } from "./dws.ts";

export const VERSION = "1.0.74";
/** As the release on GitHub gives them, by system and processor. */
export const PACKAGES: Record<string, { file: string; sha256: string }> = {
  "darwin-arm64": { file: "dws-darwin-arm64.tar.gz", sha256: "dbfbfd068267e950c9e5e0316b511781dad825dc0bb140b2f03f92ce90d91d1e" },
  "darwin-x64": { file: "dws-darwin-amd64.tar.gz", sha256: "78c61357e0b8a287a1dbc25d362480d994a622b563b875987daa410602880aa1" },
  "linux-arm64": { file: "dws-linux-arm64.tar.gz", sha256: "c0266a6384775d3512b114407a1238a7eb64f33bf52e9fc692dac0952df40579" },
  "linux-x64": { file: "dws-linux-amd64.tar.gz", sha256: "bb763cf81661c0d3e32120846bfdea4fc53de3ad2ce7ba455da28be01e9c0934" },
};
const MOST_BYTES = 80_000_000;
export type Lacks = "system" | "download" | "gone" | "checksum" | "broken";

export interface InstallDeps { fetch: typeof fetch; platform: string; arch: string; unpack(archive: string, dir: string): boolean; version(bin: string): string }
const system = (env: NodeJS.ProcessEnv): InstallDeps => ({
  fetch, platform: process.platform, arch: process.arch,
  unpack: (archive, dir) => spawnSync("tar", ["-xzf", archive, "-C", dir], { timeout: 60_000 }).status === 0,
  version: (bin) => spawnSync(bin, ["--version"], { env: childEnv(bin, env), encoding: "utf8", timeout: 20_000 }).stdout ?? "",
});
const current = (said: string) => new RegExp("\\bv?" + VERSION.replaceAll(".", "\\.") + "\\b").test(said);
/** The user's own dws whatever its version, else ours, brought to the version of today. Nothing is unpacked or run before the checksum fits. */
export async function program(env: NodeJS.ProcessEnv = process.env, deps: InstallDeps = system(env)): Promise<{ bin: string } | { lacks: Lacks }> {
  const has = dwsPath(env), dir = ownDir(env);
  if (has !== null && (dirname(has) !== dir || current(deps.version(has)))) return { bin: has };
  const got = await install(dir, deps);
  return "lacks" in got && has !== null ? { bin: has } : got;
}
async function install(dir: string, deps: InstallDeps): Promise<{ bin: string } | { lacks: Lacks }> {
  const p = PACKAGES[deps.platform + "-" + deps.arch], to = join(dir, "dws");
  if (!p) return { lacks: "system" };
  let body: Uint8Array;
  try {
    const r = await deps.fetch("https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli/releases/download/v" + VERSION + "/" + p.file, { signal: AbortSignal.timeout(400_000) });
    if (r.status === 404 || r.status === 410) return { lacks: "gone" };
    if (!r.ok || Number(r.headers.get("content-length") ?? 0) > MOST_BYTES) return { lacks: "download" };
    body = new Uint8Array(await r.arrayBuffer());
  } catch { return { lacks: "download" }; }
  if (createHash("sha256").update(body).digest("hex") !== p.sha256) return { lacks: "checksum" };
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = mkdtempSync(join(dir, "new-"));
  try {
    const archive = join(tmp, "package.tar.gz"), out = join(tmp, "out"), bin = join(out, "dws");
    mkdirSync(out);
    writeFileSync(archive, body, { mode: 0o600 });
    if (!deps.unpack(archive, out) || !existsSync(bin)) return { lacks: "broken" };
    chmodSync(bin, 0o755);
    if (!current(deps.version(bin))) return { lacks: "broken" };
    renameSync(bin, to);
    return { bin: to };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
