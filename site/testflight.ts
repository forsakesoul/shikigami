// Where the site says how to get the iPhone app. Without a public link in app/words/testflight.txt the texts stay as they
// stand in words*.ts; with one, they say open testing and lead there.
import type { zh } from "./words.ts";

type Words = typeof zh;
const OPEN: Record<string, [RegExp, string, string]> = {
  zh: [/TestFlight 内测/, "", "TestFlight 公开测试"],
  en: [/\b([Ii]n) TestFlight/, "$1 ", "open testing on TestFlight"],
  ja: [/TestFlight で試験中/, "", "TestFlight で公開テスト中"],
  es: [/\b([Ee]n) TestFlight/, "$1 ", "pruebas abiertas en TestFlight"],
  ko: [/TestFlight에서 시험 중/, "", "TestFlight에서 공개 테스트 중"],
};
export const LINK = /^https:\/\/testflight\.apple\.com\/join\/\w+$/;

/** The texts of one language that speak of TestFlight. */
export function withLink(w: Words, link: string): Pick<Words, "askSmall" | "device" | "faq"> {
  const { askSmall, device, faq } = w;
  if (!link) return { askSmall, device, faq };
  if (!LINK.test(link)) throw new Error("not a public link of TestFlight: " + link);
  const [was, before, name] = OPEN[w.lang.slice(0, 2)]!;
  const say = (text: string) => text.replace(was, `${before}<a href="${link}">${name}</a>`);
  return { askSmall: say(askSmall), device: device.map((row) => row.map(say)), faq: faq.map((row) => row.map(say)) };
}
