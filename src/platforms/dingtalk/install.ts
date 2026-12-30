// dws for people who do not have it: the package of its own GitHub release, of one version whose checksums are written down
// here. It is kept in our folder of tools, and the PATH stays as it is.
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { fetchTool } from "../fetch-tool.ts";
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
  const p = PACKAGES[deps.platform + "-" + deps.arch];
  if (!p) return { lacks: "system" };
  return fetchTool({ url: "https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli/releases/download/v" + VERSION + "/" + p.file, sha256: p.sha256, inside: "dws", mostBytes: MOST_BYTES, gone: [404, 410] }, dir, deps, (bin) => current(deps.version(bin)));
}
