// wacli for people without Homebrew: the package of its own GitHub release, of one version whose checksums are written down here.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { release } from "node:os";
import { fetchTool } from "../fetch-tool.ts";
import { newEnough, ownDir, programName, versionOf, wacliPath } from "./wacli.ts";

export const VERSION = "0.31.0";
/** From checksums.txt of the release, by system and processor. */
export const PACKAGES: Record<string, { file: string; sha256: string }> = {
  "darwin-arm64": { file: "wacli_0.31.0_darwin_arm64.tar.gz", sha256: "94210577de74639d34f463d84adc44b07d9b75c46043a981efbe70d2a39a275e" },
  "darwin-x64": { file: "wacli_0.31.0_darwin_amd64.tar.gz", sha256: "8f721f86a4b2425ac6636539a8c7b805c8436b59d73ef69dc2f29e344763610c" },
  "linux-arm64": { file: "wacli_0.31.0_linux_arm64.tar.gz", sha256: "0ab1108db10bb32c0e4e2d92766e4914b99958c634c2baa0276531f1aad4ec23" },
  "win32-x64": { file: "wacli_0.31.0_windows_amd64.zip", sha256: "b3c6dc67cd1734be131b58977fc4039b9036d66719e2bd53e308fa9f04f644e6" },
  "linux-x64": { file: "wacli_0.31.0_linux_amd64.tar.gz", sha256: "fc6cda6e09caa11512effd121388ea5395c5d54a748c0798a4dbe4704a83260d" },
};
const MOST_BYTES = 60_000_000;

/** wacli's packages need macOS 15, which is Darwin 24. */
export const tooOld = (platform: NodeJS.Platform = process.platform, darwin = release()): boolean => platform === "darwin" && Number(darwin.split(".")[0]) < 24;
export type Lacks = "macos" | "system" | "download" | "checksum" | "broken";
/** What keeps it from being installed here; undefined: nothing. */
export const cannot = (platform: NodeJS.Platform = process.platform, arch: string = process.arch, darwin?: string): Lacks | undefined => (tooOld(platform, darwin) ? "macos" : PACKAGES[platform + "-" + arch] ? undefined : "system");
/** A wacli that will do, wherever it came from. */
export function usable(env: NodeJS.ProcessEnv = process.env, version: (bin: string) => string = (b) => versionOf(b, env)): string | null {
  const bin = wacliPath(env);
  return bin !== null && newEnough(version(bin)) ? bin : null;
}

export interface InstallDeps { fetch: typeof fetch; platform: NodeJS.Platform; arch: string; darwin?: string; unpack(archive: string, dir: string): boolean; version(bin: string): string }
const system = (env: NodeJS.ProcessEnv): InstallDeps => ({
  fetch, platform: process.platform, arch: process.arch,
  // Only the program: nothing else of the archive is written.
  unpack: (archive, dir) => {
    if (process.platform !== "win32") return spawnSync("tar", ["-xzf", archive, "-C", dir, programName()], { timeout: 60_000 }).status === 0;
    // As in install.ps1. Keep paths with non-ASCII characters out of the command.
    const script = `$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($env:SHIKI_ZIP)
try { [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry("wacli.exe"), $env:SHIKI_OUT, $false) }
finally { $zip.Dispose() }`;
    return spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      env: { ...env, SHIKI_ZIP: archive, SHIKI_OUT: join(dir, programName()) }, windowsHide: true, timeout: 60_000,
    }).status === 0;
  },
  version: (bin) => versionOf(bin, env),
});
/** Downloads, checks and puts it in place. Nothing is run or kept before the checksum fits. */
export async function install(env: NodeJS.ProcessEnv = process.env, deps: InstallDeps = system(env)): Promise<{ bin: string } | { lacks: Lacks }> {
  const no = cannot(deps.platform, deps.arch, deps.darwin);
  if (no) return { lacks: no };
  const p = PACKAGES[deps.platform + "-" + deps.arch]!;
  return fetchTool({ url: "https://github.com/openclaw/wacli/releases/download/v" + VERSION + "/" + p.file, sha256: p.sha256, inside: programName(deps.platform), mostBytes: MOST_BYTES, gone: [] }, ownDir(env), deps, (bin) => newEnough(deps.version(bin))) as Promise<{ bin: string } | { lacks: Lacks }>;
}
