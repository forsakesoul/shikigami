import { expect, test } from "bun:test";
import { basename } from "node:path";
import { selfCommand } from "../src/idle.ts";
import { isOurs } from "../src/windows-pid.ts";

test("on Windows a number counts only while this program has it", () => {
  const me = basename(selfCommand()[0]!), is = (at: string | null | undefined) => isOurs(7, "win32", () => at);
  expect(is("C:\\a b\\" + me)).toBeTrue();
  expect(is("C:\\a b\\" + me.toUpperCase() + ".old-1")).toBeTrue(); // replaced by an update, and still at work
  for (const at of ["C:\\Windows\\notepad.exe", null]) expect(is(at)).toBeFalse();
  expect(is(undefined)).toBeTrue(); // it cannot be told
  expect(isOurs(7, "darwin", () => null)).toBeTrue();
});
