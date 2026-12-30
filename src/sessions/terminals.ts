// The terminals of the Mac that can be asked which of their tabs has a tty: Terminal, iTerm and Ghostty from 1.4 on.
// macOS asks the user once whether that is allowed. After a no it answers at once, and the program just comes to the front.
import type { Exec } from "../platforms/lark/oncall-jump.ts";

const FIND: Record<string, string> = {
  Terminal: `repeat with w in windows
      repeat with t in tabs of w
        if tty of t is at then
          set miniaturized of w to false
          set selected of t to true
          set index of w to 1
          return "shown"
        end if
      end repeat
    end repeat`,
  iTerm: `repeat with w in windows
      repeat with t in tabs of w
        repeat with s in sessions of t
          if tty of s is at then
            select w
            select t
            select s
            return "shown"
          end if
        end repeat
      end repeat
    end repeat`,
  Ghostty: `repeat with t in terminals
      if tty of t is at then
        focus t
        return "shown"
      end if
    end repeat`,
};
/** Those a closed session can be opened in. */
export const TERMINALS = Object.keys(FIND);

/** True once the tab with this tty is the one in front there. */
export async function showByTty(app: string, tty: string, run: Exec): Promise<boolean> {
  if (!Object.hasOwn(FIND, app) || !/^ttys\d+$/.test(tty)) return false;
  // Asking a program that does not run would start it.
  const script = `on run argv
  set at to item 1 of argv
  if application "${app}" is not running then return ""
  tell application "${app}"
    ${FIND[app]}
  end tell
  return ""
end run`;
  return (await run("/usr/bin/osascript", "-e", script, "/dev/" + tty))?.trim() === "shown";
}
