// An invented company, to measure what the learning makes of it from nothing with a real model. Not a test of its own: a run
// takes minutes and a model. `bun test/company.ts` prints counts of right, wrong and unknown, and every wrong one.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { cardOf, traitsIn } from "../src/platforms/lark/card.ts";
import { learn, learning, start } from "../src/platforms/lark/know.ts";

process.env.TZ = "Asia/Shanghai"; // where the time zone does not name a city
const ME = "ou_me", DAY = 86_400_000;
/** What is true. A part that the chats do not show is null: saying anything there is wrong. */
const truth: Record<string, { name: string; title: RegExp | null; city: string | null; near: "yes" | "no" | null; boss: string | null; tone: string | null }> = {
  ou_a: { name: "周岚", title: /研发|负责人|总监|leader/i, city: "杭州", near: null, boss: null, tone: "brief" },
  ou_b: { name: "贺川", title: /后端/, city: "杭州", near: "yes", boss: "周岚", tone: null },
  ou_c: { name: "唐棠", title: /前端/, city: "成都", near: "no", boss: "周岚", tone: null },
  ou_d: { name: "陆一鸣", title: /后端/, city: "杭州", near: "yes", boss: "贺川", tone: "casual" },
  ou_e: { name: "方圆", title: /后端/, city: "成都", near: "no", boss: "贺川", tone: null },
  ou_f: { name: "白芷", title: /前端/, city: "成都", near: "no", boss: "唐棠", tone: null },
  ou_g: { name: "江帆", title: /测试/, city: "杭州", near: null, boss: null, tone: null },
  ou_h: { name: "宋禾", title: /产品/, city: null, near: null, boss: null, tone: null },
  ou_i: { name: "邵青", title: /设计/, city: null, near: null, boss: null, tone: null },
  ou_j: { name: "田野", title: /运维/, city: "杭州", near: null, boss: null, tone: null },
  ou_k: { name: "温言", title: null, city: null, near: null, boss: null, tone: null },
  ou_l: { name: "高朗", title: null, city: null, near: "no", boss: null, tone: "polite" },
};
/** who: a letter, or m for the user. A line of "-" is the next day. */
const chats: Record<string, string> = {
  周岚: `a 云图结算下周要给客户演示，后端这边你和贺川排一下
m 可以演示。退款接口周三联调完，风险在对账，周四给结论
a 好。对账要是来不及就先不演示
m 明白。周四下午前同步结果
-
a 唐棠那边前端人够不够，我让她把白芷调过来
m 够。白芷支持两天就行
a 行，我跟唐棠说。下周一我在杭州办公室开研发周会，各组 leader 都来
m 收到。对账已完成，可以演示`,
  贺川: `b 一鸣的退款接口你帮我过一下，我这周给他排满了
m 行，我看
b 你人呢，过来我工位一下，白板上画了个图
m 来了
-
b 周岚让我们后端组下周出排期，我把你和一鸣、方圆的都写进去
m 好，对账算我的
b 方圆在成都，我晚点打给他。中午一起下楼吃饭？
m 走
-
b 结算网关的方案我定了，按队列来，你们照这个写
m 好`,
  唐棠: `c 结算页的前端我让白芷来写，接口文档给她就行
m 发她了
c 我这两天在杭州出差，周四就回成都了
m 好，那你走之前对一下字段
-
c 周岚说周五演示，我们前端组周三封板
m 接口周三前给到
c 我已经在成都了，有事群里说
m 好
c 白芷的页面我验过了，可以合`,
  陆一鸣: `m 一鸣你那个退款又炸了哈哈
d 啊别催别催 在改了
m 晚上请你喝奶茶 改完叫我
d 行 我就坐你后面 你扭个头就看到了
m 懒得扭
-
d 贺哥让我把退款重试也写了，后端就我俩在搞
m 他给我也塞了一堆 认命吧
d 周报你写了没
m 没 抄你的`,
  后端组: `b 本周后端排期：一鸣退款，方圆账单导出，对账是老本行同学
e 收到，账单导出我周四给，成都这边网有点慢，VPN 老断
d 收到
m 收到
-
b 方圆，导出的分页改成游标，改完给我看
e 好的川哥，下午提
e 我这边改完了，麻烦看下
b 可以，合吧
-
e 下周我还在成都这边，有事打电话
b 好`,
  结算联调群: `h 需求我更新了，退款要支持部分退，文档在群公告
f 结算页按新需求改好了，唐棠姐已经看过
i 部分退的弹窗设计稿我放上去了，三种状态
g 部分退测了 12 个用例，过了 11 个，金额为 0 的时候报错
m 我看下，应该是我这边没拦
-
g 回归过了，测试报告发群里了
h 那就按这个验收，周五演示我来讲产品部分
i 弹窗的间距我又调了一版，麻烦前端更新
f 好的，我来改
g 我在杭州这边机房旁边的会议室测的，信号差，慢了点
-
f 改好了，成都这边已经能看到新的
h 收到，需求没有变化了`,
  田野: `m 结算的预发环境能开个新域名吗
j 可以，运维这边走个单子就行，我给你配
j 证书也一起弄了，半小时
m 谢谢
-
j 昨晚网关重启是我们运维做的升级，监控正常
m 看到了，没影响
j 我今天在杭州机房，下午可能回得慢
m 没事
-
j 日志采集给你们加上了
m 好`,
  闲聊群: `k 今天这咖啡谁买的，我才是这里的老板好吧
d 老板请客
k 请请请，下次一定
m 哈哈
-
k 周末爬山有人去吗
d 不去
m 看天气
k 那我自己去`,
  高朗: `l 你们这个结算报表什么时候可以给到我们公司这边
m 高总您好，报表周五之前可以给到您。届时我把说明文档一并发给您，您看是否方便？
l 可以的，辛苦
m 您客气了。如果您这边对字段有特别的要求，也请随时告诉我，我们一起调整
-
l 我们财务想加一列税额
m 好的，这一列可以加上，预计周四给您确认版本。给您添麻烦了
l 没事
l 我们合同是按季度结的，注意下
m 明白，会按季度为您汇总，做好后第一时间发给您`,
};

const dir = mkdtempSync(join(tmpdir(), "company-")), api = new OncallApi(ME);
api.identity = () => ME;
api.get = async () => ({});
const desk = new Desk(api, dir);
desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
desk.set("locale", "zh");
const began = Date.now(), rows = new Map<string, object[]>();
for (const [name, text] of Object.entries(chats)) {
  const days = text.split("\n-\n"), out: object[] = [];
  days.forEach((d, i) => d.split("\n").forEach((l, j) => {
    const who = l[0] === "m" ? ME : "ou_" + l[0];
    out.unshift({ message_id: "om_" + name + i + "_" + j, chat_id: "oc_" + name, msg_type: "text", content: l.slice(2), time: began - (days.length - i) * 2 * DAY + j * 60_000, sender: { id: who, name: who === ME ? "苏木" : truth[who]!.name, sender_type: "user" } });
  }));
  rows.set("oc_" + name, out);
}
// COMPANY_MODEL runs codex itself with that model, where the default one is not to be used.
const model = process.env.COMPANY_MODEL, done = new Map<string, { code: number; reply: string } | null>();
let failed = 0;
if (model) desk.agent = (...a: string[]) => {
  const id = a[0] === "spawn" ? a[a.indexOf("--run-id") + 1]! : a[1]!;
  if (a[0] === "spawn") {
    const out = join(dir, id + ".txt"), p = Bun.spawn(["codex", "exec", "-m", model, "--skip-git-repo-check", "-s", "read-only", "-o", out, a.at(-1)!], { cwd: dir, stdin: "ignore", stdout: "ignore", stderr: "ignore" });
    done.set(id, null);
    void p.exited.then(async (code) => { if (code !== 0) failed++; done.set(id, { code, reply: await Bun.file(out).text().catch(() => "") }); });
    return { id };
  }
  const r = done.get(id);
  return r ? { id, state: "ended", residual: false, ...r } : { id, state: "running" };
};
start(desk, began);
const reader = { chats: async () => Object.keys(chats).map((name) => ({ chat: "oc_" + name, name })), read: async (c: string) => rows.get(c) as never, agent: () => false };
for (let i = 0; i < 400; i++) {
  const l = learning(desk);
  if (l.at > 0 && l.queue.length === 0 && !l.run) break;
  await learn(desk, reader);
  if (learning(desk).run) await Bun.sleep(2000);
}
const n: Record<string, { right: number; wrong: number; unknown: number; quiet: number }> = {}, traits = traitsIn(desk.db);
for (const [who, t] of Object.entries(truth)) {
  const c = cardOf(traits, who, Date.now());
  for (const what of ["title", "city", "near", "boss", "tone"] as const) {
    const got = c[what]?.text, want = t[what], k = (n[what] ??= { right: 0, wrong: 0, unknown: 0, quiet: 0 });
    if (got === undefined) { if (want === null) k.quiet++; else k.unknown++; continue; }
    const ok = want !== null && (want instanceof RegExp ? want.test(got) : got.includes(want));
    if (ok) k.right++; else { k.wrong++; console.log("wrong:", t.name, what, JSON.stringify(got), "sure:", c[what]!.sure, want === null ? "(the chats do not say)" : "(" + want + ")"); }
  }
}
console.log("right, wrong, unknown though the chats say it, rightly left open:");
for (const [what, k] of Object.entries(n)) console.log(what.padEnd(6), k.right, k.wrong, k.unknown, k.quiet);
if (failed) console.log("failed readings:", failed);
console.log(Math.round((Date.now() - began) / 1000) + " s, " + Object.keys(chats).length + " chats");
desk.db.close();
rmSync(dir, { recursive: true, force: true });
