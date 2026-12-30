// Windows gives the number of an ended process to the next one within minutes, and after a restart to anything. A record or a
// lock of ours that names a number is only worth something if a Shikigami has it.
import { basename } from "node:path";
import { selfCommand } from "./idle.ts";

/** The program file of a process; null when there is none, undefined when that cannot be told. */
function imageOf(pid: number): string | null | undefined {
  try {
    const { dlopen, ptr } = require("bun:ffi") as typeof import("bun:ffi");
    const k = (lib ??= dlopen("kernel32.dll", {
      OpenProcess: { args: ["u32", "i32", "u32"], returns: "u64" },
      QueryFullProcessImageNameW: { args: ["u64", "u32", "ptr", "ptr"], returns: "i32" },
      CloseHandle: { args: ["u64"], returns: "i32" },
    }).symbols);
    const handle = k.OpenProcess(0x1000, 0, pid); // PROCESS_QUERY_LIMITED_INFORMATION
    if (!handle) return null;
    try {
      const name = new Uint16Array(1024), size = new Uint32Array([name.length]);
      return k.QueryFullProcessImageNameW(handle, 0, ptr(name), ptr(size)) ? String.fromCharCode(...name.subarray(0, size[0])) : null;
    } finally { k.CloseHandle(handle); }
  } catch { return undefined; }
}
let lib: any;

/** Whether the process of this number is one of this program. After an update the old one runs on as shikigami.exe.old-…. */
export function isOurs(pid: number, platform: string = process.platform, image = imageOf): boolean {
  if (platform !== "win32") return true;
  const at = image(pid);
  return at === undefined || (at !== null && at.split(/[\\/]/).pop()!.toLowerCase().startsWith(basename(selfCommand()[0]!).toLowerCase()));
}
export function runs(pid: number): boolean {
  try { process.kill(pid, 0); } catch { return false; }
  return isOurs(pid);
}
