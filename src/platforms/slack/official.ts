// Slack's own command line (github.com/slackapi/slack-cli), which signs the user in and makes their app. It is kept in our
// folder of tools and off the PATH. One version, whose checksums are written down here.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cliRunner } from "../run.ts";
import type { CliResult } from "../types.ts";

export const VERSION = "4.17.0";
/** As the release on GitHub gives them, by system and processor. */
export const PACKAGES: Record<string, { file: string; sha256: string }> = {
  "darwin-arm64": { file: "slack_cli_4.17.0_macOS_arm64.tar.gz", sha256: "c97fe66080a2e93c9b62a6cee0bd59139e943573bd1e4ba5b2fad685c266b7df" },
  "darwin-x64": { file: "slack_cli_4.17.0_macOS_amd64.tar.gz", sha256: "cba082a23995ff3d87b8b11a6b7b0eccd14df0f4a3c224de5bba48738873c45a" },
  "linux-x64": { file: "slack_cli_4.17.0_linux_amd64.tar.gz", sha256: "989e059911e5862a1c6587066788bea6bf4f745e5899356f49f25158bb43f078" },
  "linux-arm64": { file: "slack_cli_4.17.0_linux_arm64.tar.gz", sha256: "65ebbae420d8fe1ab8dbfb77204a9742453c052f7b110353174b6d0927869505" },
};
const MOST_BYTES = 60_000_000;
export type Lacks = "system" | "download" | /** This version is not offered any more. */ "gone" | "checksum" | "broken";
export const toolDir = (env: NodeJS.ProcessEnv): string => join(env.SHIKIGAMI_HOME || join(env.HOME || homedir(), ".shikigami"), "tools", "slack-cli-" + VERSION);

export interface InstallDeps { fetch: typeof fetch; platform: string; arch: string; unpack(archive: string, dir: string): boolean }
const system: InstallDeps = { fetch: (...a: Parameters<typeof fetch>) => fetch(...a), platform: process.platform, arch: process.arch, unpack: (archive, dir) => spawnSync("tar", ["-xzf", archive, "-C", dir], { timeout: 60_000 }).status === 0 } as InstallDeps;
/** The program, downloaded the first time. Nothing is unpacked or run before the checksum fits. */
export async function official(env: NodeJS.ProcessEnv = process.env, deps: InstallDeps = system): Promise<{ bin: string } | { lacks: Lacks }> {
  const dir = toolDir(env), to = join(dir, "slack"), p = PACKAGES[deps.platform + "-" + deps.arch];
  if (existsSync(to)) return { bin: to };
  if (!p) return { lacks: "system" };
  let body: Uint8Array;
  try {
    const r = await deps.fetch("https://downloads.slack-edge.com/slack-cli/" + p.file, { signal: AbortSignal.timeout(400_000) });
    if (r.status === 403 || r.status === 404 || r.status === 410) return { lacks: "gone" };
    if (!r.ok || Number(r.headers.get("content-length") ?? 0) > MOST_BYTES) return { lacks: "download" };
    body = new Uint8Array(await r.arrayBuffer());
  } catch { return { lacks: "download" }; }
  if (createHash("sha256").update(body).digest("hex") !== p.sha256) return { lacks: "checksum" };
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = mkdtempSync(join(dir, "new-"));
  try {
    const archive = join(tmp, "package.tar.gz"), out = join(tmp, "out"), bin = join(out, "bin", "slack");
    mkdirSync(out);
    writeFileSync(archive, body, { mode: 0o600 });
    if (!deps.unpack(archive, out) || !existsSync(bin)) return { lacks: "broken" };
    chmodSync(bin, 0o755);
    renameSync(bin, to);
    return { bin: to };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

export type Run = (args: readonly string[], token?: string) => Promise<CliResult>;
const PASSED = ["PATH", "TMPDIR", "LANG", "HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "all_proxy", "no_proxy"];
/** Runs it in a folder of its own: it sees nothing of the user's own Slack command line, and reports no usage. A token goes in by the environment, never as an argument. */
export const officialRunner = (bin: string, dir: string, env: NodeJS.ProcessEnv): Run => (args, token) => {
  const own: NodeJS.ProcessEnv = { HOME: dir, SLACK_DISABLE_TELEMETRY: "true", ...(token ? { SLACK_USER_TOKEN: token } : {}) };
  for (const k of PASSED) if (env[k] !== undefined) own[k] = env[k];
  return cliRunner(bin, own, 60_000, undefined, dir)(["--config-dir", dir, "--skip-update", "--no-color", ...args]);
};

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
/** A sign-in of Slack's command line, for as long as it takes to make the app. */
export class Login {
  constructor(readonly dir: string, private run: Run) {}
  /** The command that the user sends in Slack. */
  async ticket(): Promise<string | null> {
    const r = await this.run(["login", "--no-prompt"]);
    return r.code === 0 ? /\/slackauthticket\s+([\w.=+/-]{8,2000})/.exec(r.stdout)?.[1] ?? null : null;
  }
  /** Both work once only. */
  async enter(ticket: string, code: string): Promise<boolean> { return (await this.run(["login", "--ticket", ticket, "--challenge", code])).code === 0 && this.who() !== null; }
  who(): { token: string; team: string; org: boolean } | null {
    try {
      const all: unknown = JSON.parse(readFileSync(join(this.dir, "credentials.json"), "utf8")), a = isObject(all) ? Object.values(all).find(isObject) : undefined;
      return a && typeof a.token === "string" && a.token !== "" && typeof a.team_id === "string" ? { token: a.token, team: a.team_id, org: a.is_enterprise_install === true } : null;
    } catch { return null; }
  }
  /** Listing the accounts gets a new token where the old one is about to end. */
  async renew(): Promise<void> { await this.run(["auth", "list"]); }
  /** What Slack answers, or null without an answer. */
  async api(method: string, body: object): Promise<Json | null> {
    const token = this.who()?.token;
    if (token === undefined) return null;
    const r = await this.run(["api", method, "--json", JSON.stringify(body)], token);
    try { const v: unknown = JSON.parse(r.stdout.trim()); return isObject(v) ? v : null; } catch { return null; }
  }
  /** Signs out at Slack and deletes everything of it here, also when Slack does not answer. */
  async end(): Promise<void> {
    try {
      for (let i = 0; i < 2 && this.who() !== null; i++) if ((await this.run(["auth", "logout", "--all"])).code === 0) break;
    } catch { /* deleted all the same */ } finally { rmSync(this.dir, { recursive: true, force: true }); }
  }
}
