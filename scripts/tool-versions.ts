// Once a week: the programs that Shikigami downloads for people, each held to one version and its checksums. Says whether
// there is a newer one and whether the one held to is still offered. Prints the text of an issue, or nothing.
import { PACKAGES as DWS, VERSION as DWS_VERSION } from "../src/platforms/dingtalk/install.ts";
import { PACKAGES as SLACK, VERSION as SLACK_VERSION } from "../src/platforms/slack/official.ts";
import { PACKAGES as WACLI, VERSION as WACLI_VERSION } from "../src/platforms/whatsapp/install.ts";

export interface Tool { name: string; repo: string; version: string; where: string; files: string[] }
const github = (repo: string, version: string, all: Record<string, { file: string }>) => Object.values(all).map((p) => "https://github.com/" + repo + "/releases/download/v" + version + "/" + p.file);
export const TOOLS: Tool[] = [
  { name: "Slack CLI", repo: "slackapi/slack-cli", version: SLACK_VERSION, where: "src/platforms/slack/official.ts", files: Object.values(SLACK).map((p) => "https://downloads.slack-edge.com/slack-cli/" + p.file) },
  { name: "dws (DingTalk)", repo: "DingTalk-Real-AI/dingtalk-workspace-cli", version: DWS_VERSION, where: "src/platforms/dingtalk/install.ts", files: github("DingTalk-Real-AI/dingtalk-workspace-cli", DWS_VERSION, DWS) },
  { name: "wacli (WhatsApp)", repo: "openclaw/wacli", version: WACLI_VERSION, where: "src/platforms/whatsapp/install.ts", files: github("openclaw/wacli", WACLI_VERSION, WACLI) },
];
const newer = (a: string, b: string): boolean => Bun.semver.order(a, b) > 0;
/** Lines for the issue. What could not be asked is left for the next week: only a clear no counts as gone. */
export async function check(tools: readonly Tool[] = TOOLS, ask: typeof fetch = fetch, token = process.env.GITHUB_TOKEN): Promise<string[]> {
  const lines: string[] = [];
  for (const t of tools) {
    const gone: string[] = [];
    for (const f of t.files) try { if ([403, 404, 410].includes((await ask(f, { method: "HEAD", signal: AbortSignal.timeout(30_000) })).status)) gone.push(f.split("/").at(-1)!); } catch { /* the network */ }
    if (gone.length > 0) lines.push("- **" + t.name + " " + t.version + " can no longer be downloaded**, so connecting fails for whoever does not have it: " + gone.join(", ") + ". Held to in `" + t.where + "`.");
    try {
      const r = await ask("https://api.github.com/repos/" + t.repo + "/releases/latest", { headers: { accept: "application/vnd.github+json", ...(token ? { authorization: "Bearer " + token } : {}) }, signal: AbortSignal.timeout(30_000) });
      const latest = r.ok ? /^v?(\d+\.\d+\.\d+)$/.exec(String((await r.json() as { tag_name?: unknown }).tag_name))?.[1] : undefined;
      if (latest && newer(latest, t.version)) lines.push("- " + t.name + " " + latest + " is out; Shikigami holds to " + t.version + " in `" + t.where + "`. [Releases](https://github.com/" + t.repo + "/releases)");
    } catch { /* the network */ }
  }
  return lines;
}
if (import.meta.main) {
  const lines = await check();
  if (lines.length > 0) console.log([...lines, "", "To move one on: read its release notes, change the version and the checksums, and try the connection. This list is renewed every week."].join("\n"));
}
