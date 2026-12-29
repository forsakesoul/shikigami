// #215: who is named to a session for a message. A wrong name is worse than none. All invented.
import { expect, test } from "bun:test";
import { surely, type Duty } from "../src/platforms/lark/duty.ts";

const login: Duty = { project: "Heron", area: "client", module: "登录", text: "" }, ledger: Duty = { project: "Heron", area: "backend", module: "对账", text: "" };
const also = { Heron: ["苍鹭"] }, others: Duty[] = [login, ledger, { project: "Magpie", area: "backend", module: "网关", text: "" }];
const named = (d: Duty, sure: boolean, text: string, group = "", all = others) => surely(d, sure, text, group, all, also) > 0;

test("a word that every product has names nobody alone", () => {
  expect(named(login, false, "服务端网关今天发布，登录会断一下")).toBe(false);
  expect(named(login, true, "服务端网关今天发布，登录会断一下")).toBe(false);
  expect(named(login, true, "登录又报错了")).toBe(false);
});

test("with its product, by any name, in the text or as the title of the group, it does", () => {
  for (const sure of [true, false]) {
    expect(named(login, sure, "苍鹭的登录又报错了")).toBe(true);
    expect(named(login, sure, "登录又报错了", "Heron 联调")).toBe(true);
    // The title is one product, the message another.
    expect(named(login, sure, "Magpie 的登录又报错了", "Heron 联调")).toBe(false);
  }
});

test("a confirmed duty with a word of its own is enough, unless the text is about another side or product", () => {
  expect(named(ledger, true, "对账挂了")).toBe(true);
  expect(named(ledger, false, "对账挂了")).toBe(false);
  expect(named(ledger, true, "对账的页面，前端改一下")).toBe(false);
  expect(named(ledger, true, "Magpie 的对账挂了")).toBe(false);
  expect(named(ledger, true, "对账挂了", "", [...others, { project: "Magpie", module: "对账", text: "" }])).toBe(false);
  expect(named(ledger, true, "后端的对账挂了", "", [...others, { project: "Magpie", module: "对账", text: "" }])).toBe(true);
});

test("a product alone is enough for what was confirmed, not for a guess about one part of it", () => {
  expect(named(login, true, "苍鹭又打不开了")).toBe(true);
  expect(named(login, false, "苍鹭又打不开了")).toBe(false);
  expect(named({ project: "Heron", text: "" }, false, "苍鹭又打不开了")).toBe(true);
});
