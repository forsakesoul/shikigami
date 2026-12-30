// #342: whoever switches a service on hears what macOS will call it.
import { expect, test } from "bun:test";
import { basename } from "node:path";
import { backgroundName } from "../src/background-name.ts";
import { LOCALES } from "../src/i18n.ts";
import { autostartPlan } from "../src/lan-autostart.ts";
import { plistArguments } from "../src/poller-service.ts";
import { loginItem } from "../src/platforms/lark/oncall-cli.ts";

test("the name we give is the program that the login items start", () => {
  const self = ["/Users/x/.local/bin/shikigami"], poller = autostartPlan("darwin", self, {}, "/Users/x") as { content: string };
  for (const content of [poller.content, loginItem([...self, "lark", "oncall", "serve"], { cwd: "/", path: "/bin", dir: "/x/oncall" })])
    for (const lang of LOCALES) expect(backgroundName(lang, "darwin")).toContain(basename(plistArguments(content)[0]!));
  expect([backgroundName("en", "linux"), backgroundName("en", "win32")]).toEqual(["", ""]);
});
