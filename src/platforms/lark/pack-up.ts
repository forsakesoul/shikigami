// On-call after `brew uninstall`: a formula has nothing that runs then, so the service that is left tells the user and puts
// itself away. Chats, records and what is covered stay for the day it is installed again.
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { FORMULA, program } from "../../brew.ts";
import { detectLang, localeOf, type Locale } from "../../i18n.ts";
import { larkHookTargets, uninstallLarkHook } from "./hooks.ts";
import { removeLinks, serviceLabel, servicePlist, touchBar } from "./oncall-bar.ts";
import { choice, forgetNotice, noticeOf, tell, toSelf } from "./notify.ts";
import type { Desk } from "./oncall.ts";

const again = "brew install " + FORMULA;
export const stopped: Record<Locale, { title: string; body: string }> = {
  en: { title: "On-call has stopped", body: "Shikigami was removed from Homebrew. Chats, records and settings are still here. To go on: " + again + ", then shikigami lark oncall prepare" },
  zh: { title: "值班停了", body: "式神已从 Homebrew 卸载，聊天、记录和设置都还在。想接着用：" + again + "，再运行 shikigami lark oncall prepare" },
  ja: { title: "当番が止まりました", body: "式神が Homebrew から削除されました。チャット、記録、設定は残っています。続けるには " + again + " の後に shikigami lark oncall prepare を実行してください" },
  es: { title: "La guardia se detuvo", body: "Se desinstaló Shikigami de Homebrew. Los chats, registros y ajustes siguen aquí. Para continuar: " + again + " y después shikigami lark oncall prepare" },
};
export interface PackUp { home: string; program: string; notify: (title: string, body: string) => Promise<unknown>; lark: (text: string) => Promise<unknown>; bootout: () => void; unhook: () => void; unlink: () => void }
export const ID = "uninstalled";
/** The app has its half of this program still running, and shows it. It gets half a minute: afterwards nobody answers it. */
async function onMac(desk: Desk, title: string, body: string): Promise<void> {
  forgetNotice(desk, ID); // of an earlier time
  await tell(desk, title + "\n" + body, { tier: "fault", title, body, id: ID, here: true }, Date.now());
  for (let i = 0; i < 30 && noticeOf(desk, ID) && !noticeOf(desk, ID)!.shown; i++) await Bun.sleep(1000);
}
const real = (desk: Desk): PackUp => ({
  home: homedir(), program: program(), notify: (title, body) => onMac(desk, title, body), lark: (text) => (desk.plan() && choice(desk).lark && choice(desk).fault !== "off" ? toSelf(desk, text, "shikigami-gone-" + desk.get("generation")) : Promise.resolve()),
  bootout: () => { spawnSync("/bin/launchctl", ["bootout", "gui/" + process.getuid!() + "/" + serviceLabel], { stdio: "ignore", timeout: 60_000 }); },
  unhook: () => { for (const t of larkHookTargets()) uninstallLarkHook(t.path); },
  unlink: () => { removeLinks(); touchBar(); if (lstatSync(program(), { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(program()); }, // what an installer's place was turned into
});
/** False when the login item starts another program, which is none of our business. */
export async function packUp(desk: Desk, given?: Partial<PackUp>): Promise<boolean> {
  const d = { ...real(desk), ...given }, plist = servicePlist(d.home);
  if (existsSync(d.program) || !existsSync(plist) || !readFileSync(plist, "utf8").includes("<string>" + d.program.replaceAll("&", "&amp;") + "</string>")) return false;
  const w = stopped[localeOf(desk.get("locale")) ?? detectLang()];
  // Told first: afterwards nobody is left to do it.
  await d.notify(w.title, w.body).catch(() => {});
  await d.lark(w.title + "\n" + w.body).catch(() => {}); // not only after five minutes, as usual: nobody would be left to send it
  for (const step of [d.unhook, d.unlink, () => unlinkSync(plist)]) try { step(); } catch { /* the rest still goes */ }
  desk.set("generation", Date.now()); // ends the receiver, wherever it runs
  d.bootout(); // ends this process when launchd started it
  return true;
}
