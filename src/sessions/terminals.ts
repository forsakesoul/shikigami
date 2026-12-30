// The terminals of the Mac that can be asked which of their tabs has a tty: Terminal, iTerm and Ghostty from 1.4 on.
// macOS asks the user once whether that is allowed. After a no it answers at once, and the program just comes to the front.
import type { Exec } from "../platforms/lark/oncall-jump.ts";

const FIND: Record<string, string> = {
  Terminal: `repeat with w in windows
      repeat with t in tabs of w
        -- A tab whose program ended keeps its tty, which a new one may have by now.
        if tty of t is wanted and busy of t then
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
          if tty of s is wanted then
            select w
            select t
            select s
            return "shown"
          end if
        end repeat
      end repeat
    end repeat`,
  Ghostty: `repeat with t in terminals
      if tty of t is wanted then
        focus t
        return "shown"
      end if
    end repeat`,
};
/** Those a closed session can be opened in. */
export const TERMINALS = Object.keys(FIND);

/** Given a script file they ask each time whether to run it; told to open a window for it they do not. */
const RUN: Record<string, string> = {
  iTerm: "create window with default profile command item 1 of argv",
  Ghostty: `set c to new surface configuration
    set command of c to item 1 of argv
    new window with configuration c`,
};
/** Runs a script file in a new window of this program. */
export async function runIn(app: string, file: string, run: Exec): Promise<boolean> {
  if (Object.hasOwn(RUN, app)) {
    const script = `on run argv
  tell application "${app}"
    activate
    ${RUN[app]}
  end tell
end run`;
    if ((await run("/usr/bin/osascript", "-e", script, "'" + file.replaceAll("'", "'\\''") + "'")) !== null) return true;
  }
  return (await run("/usr/bin/open", "-a", app, file)) !== null;
}

/** True once the tab with this tty is the one in front there. */
export async function showByTty(app: string, tty: string, run: Exec): Promise<boolean> {
  if (!Object.hasOwn(FIND, app) || !/^ttys\d+$/.test(tty)) return false;
  // Asking a program that does not run would start it.
  const script = `on run argv
  set wanted to item 1 of argv
  if application "${app}" is not running then return ""
  tell application "${app}"
    ${FIND[app]}
  end tell
  return ""
end run`;
  return (await run("/usr/bin/osascript", "-e", script, "/dev/" + tty))?.trim() === "shown";
}
