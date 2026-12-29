import { expect, test } from "bun:test";
import { atMac, locked, present, seated } from "../src/presence.ts";

const idle = (minutes: number) => '    "HIDIdleTime" = ' + minutes * 60_000_000_000;
const user = (uid: number, front: boolean, locked = false) => "<dict>" + (locked ? "<key>CGSSessionScreenIsLocked</key>\n<true/>" : "") + "<key>kCGSSessionOnConsoleKey</key>\n<" + front + "/>\n<key>kCGSSessionUserIDKey</key>\n<integer>" + uid + "</integer></dict>";
const root = (...users: string[]) => "<dict><key>IOConsoleUsers</key>\n<array>" + users.join("") + "</array></dict>";

test("at the Mac: used in the last three minutes, unlocked, and the user's own session in front", () => {
  expect(present(idle(1), root(user(501, true)), 501)).toBe(true);
  expect(present(idle(3), root(user(501, true)), 501)).toBe(false);
  expect(present(idle(0), root(user(501, true, true)), 501)).toBe(false);
  expect(present(idle(0), root(user(501, false), user(502, true)), 501)).toBe(false);
  expect(present(idle(0), root(user(502, true, true), user(501, true)), 501)).toBe(true);
});

test("Windows: used in the last three minutes, and no lock screen in front", () => {
  expect(seated({ idle: 60_000, open: true })).toBe(true);
  expect(seated({ idle: 180_000, open: true })).toBe(false);
  expect(seated({ idle: 0, open: false })).toBe(false);
  expect(seated(null)).toBe(false);
});

test.if(process.platform === "win32")("Windows answers: this screen is not locked", async () => {
  expect(await locked(async () => null)).toBe(false);
  expect(typeof await atMac(async () => null)).toBe("boolean");
});

test("what cannot be told counts as away", () => {
  for (const [a, b, uid] of [[null, root(user(501, true)), 501], [idle(0), null, 501], [idle(0), root(), 501], ["", root(user(501, true)), 501], [idle(0), root(user(501, true)), undefined]] as const) expect(present(a, b, uid)).toBe(false);
});
