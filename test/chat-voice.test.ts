// How the user writes in one chat: the same for on-call's own drafts and for sessions, set by nobody but the user.
import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHAT_VOICE_MAX, chatVoices, fitsVoice, setChatVoice, voiceIn } from "../src/chat-voice.ts";
import { setMark } from "../src/mark.ts";
import { draftVoice, habits, usual } from "../src/reply-style.ts";
import { voiceOf } from "../src/voice.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const home = () => {
  const at = tempDir("chat-voice-"), env = { HOME: at, OCS_HOME: join(at, "ocs"), SHIKIGAMI_HOME: join(at, "s") };
  mkdirSync(join(at, ".config", "stop-slop-zh"), { recursive: true });
  writeFileSync(join(at, ".config", "stop-slop-zh", "chat-style.md"), "先说结论。\n不用句号。");
  return env;
};
const RIDE = "oc_ride", OTHER = "oc_other", HERE = "很短。说不完就分两条。\n几点集合 → 七点半 / 桥头见";

test("a chat with a way of its own gets that and nothing else, in drafts and in sessions", () => {
  const env = home();
  setChatVoice(RIDE, "  " + HERE + "\n", env, 1);
  for (const zh of [true, false]) {
    expect(habits(env, { chat: RIDE }, zh)).toContain(JSON.stringify(HERE));
    expect(habits(env, { chat: RIDE }, zh)).not.toContain("先说结论");
    expect(habits(env, { chat: OTHER }, zh)).toContain("先说结论");
  }
  const draft = (chat: string) => draftVoice("明天几点", voiceOf(env), env, voiceIn({ chat }, env));
  expect(draft(RIDE)).toContain(JSON.stringify(HERE));
  expect(draft(RIDE)).not.toContain("先说结论");
  expect(draft(OTHER)).toContain("先说结论");
  // A topic goes by its group.
  expect(voiceIn({ chat: "topic" }, env, RIDE)).toBe(HERE);
  expect(usual(env)).toBe("先说结论。\n不用句号。");
});

test("it counts before a Skill that was chosen for all", () => {
  const env = home(), skill = join(env.HOME, "SKILL.md");
  writeFileSync(skill, "Long and polite.");
  const voice = { ...voiceOf(env), state: "ok" as const, body: "Long and polite." };
  expect(draftVoice("hi", voice, env, "Short.")).not.toContain("Long and polite");
  expect(draftVoice("hi", voice, env)).toContain("Long and polite");
});

test("where messages carry the AI mark nobody writes as the user", () => {
  const env = home();
  setChatVoice(RIDE, HERE, env);
  setMark("chats", [RIDE], true, env);
  expect(voiceIn({ chat: RIDE }, env)).toBe("");
  expect(habits(env, { chat: RIDE }, true)).toBe("");
  setMark("chats", [RIDE], null, env);
  expect(voiceIn({ chat: RIDE }, env)).toBe(HERE);
});

test("the last one is kept, also when it goes back to the usual way; what does not fit changes nothing", () => {
  const env = home();
  setChatVoice(RIDE, "one", env, 1); setChatVoice(OTHER, "x", env, 1); setChatVoice(RIDE, "two", env, 2); setChatVoice(RIDE, "two", env, 3);
  expect(chatVoices(env)[RIDE]).toEqual({ text: "two", at: 2, before: "one" });
  setChatVoice(RIDE, "", env, 4);
  expect(chatVoices(env)).toEqual({ [RIDE]: { text: "", at: 4, before: "two" }, [OTHER]: { text: "x", at: 1, before: "" } });
  expect([fitsVoice("字".repeat(CHAT_VOICE_MAX / 3)), fitsVoice("字".repeat(CHAT_VOICE_MAX / 3 + 1))]).toEqual([true, false]);
  expect(() => setChatVoice(RIDE, "字".repeat(CHAT_VOICE_MAX), env)).toThrow("At most");
  expect(chatVoices(env)[RIDE]!.text).toBe("");
  // The other chats are not lost with a file that cannot be read.
  const at = join(env.OCS_HOME, "chat-voice.json");
  writeFileSync(at, "{");
  expect(() => setChatVoice(RIDE, "three", env)).toThrow();
  expect([readFileSync(at, "utf8"), voiceIn({ chat: RIDE }, env)]).toEqual(["{", ""]);
});
