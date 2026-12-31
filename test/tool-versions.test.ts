// The weekly look at the programs that are downloaded for people. No network here.
import { expect, test } from "bun:test";
import { check, TOOLS, type Tool } from "../scripts/tool-versions.ts";

const tool: Tool = { name: "Made up", repo: "made/up", version: "1.9.0", where: "src/made-up.ts", files: ["https://made.up/a.tar.gz", "https://made.up/b.tar.gz"] };
const net = (tag: unknown, status = 200) => (async (url: string) => (url.includes("api.github.com") ? new Response(JSON.stringify({ tag_name: tag })) : new Response(null, { status }))) as unknown as typeof fetch;

test("a newer version and one that is gone are said, and nothing else", async () => {
  expect(await check([tool], net("v1.9.0"))).toEqual([]);
  expect(await check([tool], net("v1.10.0"))).toEqual([expect.stringContaining("1.10.0 is out")]);
  expect(await check([tool], net("v1.8.9"))).toEqual([]);
  expect(await check([tool], net("v2.0.0\n@somebody"))).toEqual([]); // only a version goes into the issue
  expect(await check([tool], net("v1.9.0", 404))).toEqual([expect.stringMatching(/no longer be downloaded.*a\.tar\.gz, b\.tar\.gz/)]);
  expect(await check([tool], net("v1.9.0", 503))).toEqual([]);
  expect(await check([tool], (async () => { throw Error("offline"); }) as unknown as typeof fetch)).toEqual([]);
});
test("every file that is looked for is one of the version held to", () => {
  for (const t of TOOLS) {
    expect(t.files).toHaveLength(t.repo === "openclaw/wacli" ? 5 : 4);
    if (t.repo === "openclaw/wacli") expect(t.files).toContain(`https://github.com/openclaw/wacli/releases/download/v${t.version}/wacli_${t.version}_windows_amd64.zip`);
    for (const f of t.files) expect(f).toContain(t.version);
  }
});
