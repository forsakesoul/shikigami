// Is the user at this Mac right now? Then a notification here is enough at first (docs/oncall.md, "Decisions that sessions need from you").
// Only the time since the last key or mouse event and the state of the screen lock are read. Anything unclear counts as away.
/** A Mac nobody touched for this long counts as left. */
export const AWAY_MS = 3 * 60_000;

/** Windows: milliseconds since the last key or mouse event in this session, and whether its desktop is the one that shows.
 * While the screen is locked another desktop does, which a program of the user cannot open. Null when it cannot be told. */
export type Seat = { idle: number; open: boolean };
let windows: (() => Seat) | null | undefined;
async function seat(): Promise<Seat | null> {
  if (windows === undefined) {
    try {
      const { dlopen, ptr } = await import("bun:ffi");
      const user = dlopen("user32.dll", {
        GetLastInputInfo: { args: ["ptr"], returns: "i32" },
        OpenInputDesktop: { args: ["u32", "i32", "u32"], returns: "u64" },
        CloseDesktop: { args: ["u64"], returns: "i32" },
      }).symbols;
      const kernel = dlopen("kernel32.dll", { GetTickCount: { args: [], returns: "u32" } }).symbols;
      windows = () => {
        const info = new Uint32Array([8, 0]); // its size, and the tick of the last event
        if (user.GetLastInputInfo(ptr(info)) === 0) throw Error("GetLastInputInfo");
        const desktop = user.OpenInputDesktop(0, 0, 0x0100), open = BigInt(desktop) !== 0n;
        if (open) user.CloseDesktop(desktop);
        return { idle: (kernel.GetTickCount() - info[1]!) >>> 0, open }; // the count starts again after 49 days
      };
    } catch { windows = null; }
  }
  try { return windows?.() ?? null; } catch { return null; }
}
export const seated = (s: Seat | null): boolean => s !== null && s.open && s.idle < AWAY_MS;

/** The screen is locked, or that cannot be told. */
export async function locked(exec: (...command: string[]) => Promise<string | null>): Promise<boolean> {
  if (process.platform === "win32") return (await seat())?.open !== true;
  const root = await exec("/usr/sbin/ioreg", "-n", "Root", "-d", "1", "-a");
  return root === null || /<key>CGSSessionScreenIsLocked<\/key>\s*<true\/>/.test(root);
}

/** `idle`: ioreg's HIDIdleTime in nanoseconds; `root`: ioreg's root as XML, with the sessions at the screen. */
export function present(idle: string | null, root: string | null, uid: number | undefined): boolean {
  const ns = /"HIDIdleTime" = (\d+)/.exec(idle ?? "")?.[1];
  if (ns === undefined || Number(ns) / 1e6 >= AWAY_MS || root === null || uid === undefined) return false;
  const users = /<key>IOConsoleUsers<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(root)?.[1];
  // Somebody else may be at the screen, with the user's session behind it.
  const mine = users?.split("</dict>").find((d) => new RegExp("<key>kCGSSessionUserIDKey</key>\\s*<integer>" + uid + "</integer>").test(d));
  const is = (key: string) => new RegExp("<key>" + key + "</key>\\s*<true/>").test(mine ?? "");
  return is("kCGSSessionOnConsoleKey") && !is("CGSSessionScreenIsLocked");
}

export async function atMac(exec: (...command: string[]) => Promise<string | null>): Promise<boolean> {
  if (process.platform === "win32") return seated(await seat());
  if (process.platform !== "darwin") return false;
  const [idle, root] = await Promise.all([exec("/usr/sbin/ioreg", "-c", "IOHIDSystem", "-r", "-d", "1"), exec("/usr/sbin/ioreg", "-n", "Root", "-d", "1", "-a")]);
  return present(idle, root, process.getuid?.());
}
