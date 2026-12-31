// The public link to the iPhone app stands in one file. The site and both READMEs say the same as it.
import { expect, test } from "bun:test";
import { LINK, withLink } from "../site/testflight.ts";
import { en, zh } from "../site/words.ts";
import { es } from "../site/words-es.ts";
import { ja } from "../site/words-ja.ts";
import { ko } from "../site/words-ko.ts";

const root = import.meta.dir + "/../", read = (name: string) => Bun.file(root + name).text();

test("with a link every language leads to it in all three places, without one nothing changes", () => {
  const link = "https://testflight.apple.com/join/Abc123";
  for (const w of [zh, en, ja, es, ko]) {
    const { askSmall, device, faq } = w;
    expect(withLink(w, "")).toEqual({ askSmall, device, faq });
    const x = withLink(w, link), of = (part: unknown) => JSON.stringify(part).split(link).length - 1;
    expect([w.lang, of(x.askSmall), of(x.device), of(x.faq)]).toEqual([w.lang, 1, 1, 1]);
  }
  expect(() => withLink(en, "https://example.com/")).toThrow();
});

test("the READMEs have the link as soon as there is one", async () => {
  const link = (await read("app/words/testflight.txt")).trim();
  if (link) expect(link).toMatch(LINK);
  for (const name of ["README.md", "README.zh-CN.md"]) {
    const text = await read(name);
    expect([name, text.includes("TestFlight"), text.includes("https://testflight.apple.com/join/")]).toEqual([name, true, link !== ""]);
    expect(text).toContain(link);
  }
});
