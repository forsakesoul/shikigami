// The website's page of changes comes from docs/releases: each language gets its own text or English, and what is only for GitHub stays there.
import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { changelogFeed, changelogPage, notes, type Release } from "../site/changelog.ts";
import { URGENT } from "../src/published.ts";
import { en, zh } from "../site/words.ts";

const text = `# v9.0.0

## A new thing

It does this. Tested with invented chats. It also does that (#12).

- One point.
- Not tried: a real chat.
- See [the guide](../oncall.md).

**What was not tried.** Everything.

**中文**：新东西。

**Español**: algo nuevo.

Shikigami installs this by itself. To have it now: \`shikigami upgrade\`.

All changes: https://github.com/leeguooooo/shikigami/compare/v8.0.0...v9.0.0
`;

test("each language gets its own text, and English where there is none", () => {
  expect(notes("9.0.0", text, "zh")).toEqual({ body: "新东西。", own: true });
  expect(notes("9.0.0", text, "es")).toEqual({ body: "algo nuevo.", own: true });
  expect(notes("9.0.0", text, "ko").own).toBe(false);
  expect(notes("9.0.0", text, "en")).toEqual({ own: true, body: "### A new thing\n\nIt does this. It also does that.\n\n- One point.\n- See [the guide](https://github.com/leeguooooo/shikigami/blob/main/docs/oncall.md)." });
});

test("the newest are open, every version can be linked to, and text is never markup", () => {
  const list: Release[] = Array.from({ length: 7 }, (_, i) => ({ version: `9.${6 - i}.0`, date: "2026-12-30", text: "# v\n\nUse <b>this</b> & that." }));
  const page = changelogPage(en, list, "https://site.test/", "", "");
  expect(page.match(/<details id="v9\.\d\.0" open>/g)?.length).toBe(5);
  expect(page.match(/<details id=/g)?.length).toBe(7);
  expect(page).toContain("&lt;b&gt;this");
  expect(changelogPage(zh, [{ version: "9.7.0", date: "2026-12-30", text: "**中文**：**新的「页」。**能用了。" }], "https://site.test/", "", "")).toContain("<strong>新的「页」</strong>。能用了");
  const feed = changelogFeed(zh, list, "https://site.test/");
  expect(feed).toContain("<link>https://site.test/changelog/#v9.6.0</link>");
  expect(feed).toContain("&amp;lt;b");
});

test("the mark of a version that nobody should wait for is not shown, and is written so that it is found", async () => {
  expect(notes("9.0.0", "Text.\n\n<!-- urgent -->\n\nMore.", "en").body).toBe("Text.\n\nMore.");
  const root = import.meta.dir + "/../", all = ["app/CHANGELOG.md", ...readdirSync(root + "docs/releases").filter((x) => x.endsWith(".md")).map((x) => "docs/releases/" + x)];
  for (const f of all) for (const [mark] of (await Bun.file(root + f).text()).matchAll(/<!--[^]*?(?:-->|$)/g)) expect(mark, f).toMatch(URGENT);
});

test("no released version is empty, and none names what is not to be named yet", async () => {
  const root = import.meta.dir + "/../docs/releases/";
  for (const f of readdirSync(root).filter((x) => /^v\d.*\.md$/.test(x))) for (const lang of ["zh", "en", "ja", "es", "ko"]) {
    const n = notes(f.slice(1, -3), await Bun.file(root + f).text(), lang);
    expect(n.body.length, f + " " + lang).toBeGreaterThan(20);
    expect(n.body, f).not.toMatch(/wecom|企业微信|企業微信|What was not tried|Shikigami installs this/i);
  }
});
