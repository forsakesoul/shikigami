// English that reads as if an assistant wrote it is held back like Chinese is. What people type passes.
import { expect, test } from "bun:test";
import { passesChatCheck, slopHits } from "../src/chat-check.ts";
import { englishHits } from "../src/english.ts";

const ids = (text: string) => englishHits(text).map((x) => x.split(" ")[1]!);

test("what gives an assistant away", () => {
  for (const [id, text] of [
    ["EN1", "Great question! The export runs at 6."], ["EN1", "Hi Sam. That's an excellent question. It runs at 6."],
    ["EN2", "I'd be happy to help! Which file is it?"], ["EN2", "Fixed. Is there anything else I can help with?"], ["EN2", "Hello, how may I assist you?"],
    ["EN3", "I hope this message finds you well. The report is ready."],
    ["EN4", "Certainly! Here is the updated file."], ["EN4", "Absolutely! The build is on the test server."],
    ["EN5", "It's important to note that the build is not signed."], ["EN5", "It is also worth mentioning that staging is down."],
    ["EN6", "I completely understand your frustration."], ["EN6", "Thank you for bringing this to our attention."], ["EN6", "Rest assured, the data is safe."],
    ["EN7", "Two things:\n- **Build:** done\n- **Tests:** running"], ["EN7", "1. **Export** - fixed"],
  ] as const) expect([text, ids(text)]).toEqual([text, [id]]);
});

test("what people type", () => {
  for (const text of [
    "good question, no idea", "great, question is who does it", "Sure! I'll look at it after lunch", "happy to help", "absolutely!", "Absolutely! 100%", "of course! see you at 5",
    "feel free to merge it", "hope this helps", "let me know if you need anything", "thanks for your patience", "it's important that we ship today", "worth noting? maybe", "- build done\n- tests running",
    "the bot said \"I'd be happy to help\" again lol", "> Great question!\nstop quoting that", "`Certainly! Here is the file`", "is the AI model deployed?", "I am an AI engineer", "yes, I'm an AI assistant", "As an AI assistant, I can't see that file",
  ]) expect([text, ids(text)]).toEqual([text, []]);
});

test("the check of a reply knows English, and one switch turns it off", () => {
  const on = { ...process.env, OCS_STOP_SLOP: "no-such-program" }, off = { ...process.env, OCS_STOP_SLOP: "off" };
  expect([passesChatCheck("Great question! It runs at 6.", [], on), passesChatCheck("it runs at 6", [], on), passesChatCheck("Great question! It runs at 6.", [], off)]).toEqual([false, true, true]);
  expect([slopHits("it runs at 6", on)?.length, slopHits("Great question! It runs at 6.", on)?.length, slopHits("6 時に動きます", on), slopHits("Great question!", off)]).toEqual([0, 1, null, null]);
  const notes: string[] = [];
  expect(slopHits("Rest assured, it runs.", on, [], { notes, adviceOnly: true })).toEqual([]);
  expect(notes).toHaveLength(1);
});
