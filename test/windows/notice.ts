// Has the app on Windows show a notification, and waits for what it says became of it. The app and this script use the same
// home, one made for tests: bun test/windows/notice.ts
import { Desk } from "../../src/platforms/lark/oncall.ts";
import { noticeOf, raise } from "../../src/platforms/lark/notify.ts";
import { atMac, locked } from "../../src/presence.ts";

const none = async () => null, desk = new Desk(), id = "trial-on-windows";
console.log("locked", await locked(none), "used just now", await atMac(none));
raise(desk, { id, tier: "fault", title: "The Lark sign-in expired", text: "Sign in again, then on-call goes on", at: Date.now(), open: { page: "home" } });
for (let i = 0; i < 60; i++) {
  const n = noticeOf(desk, id);
  if (n?.shown || n?.failed) { console.log(n.shown ? "shown" : "failed: " + n.failed); process.exit(n.shown ? 0 : 1); }
  await Bun.sleep(500);
}
console.log("Not in time", noticeOf(desk, id));
process.exit(1);
