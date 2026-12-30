// A confined run on Windows, in place of the shell script in confined.ts: `shikigami _run <seconds> <dir> <program> [args]`.
// Windows has no process groups. A job object does the same: whatever the program starts, also what lost its parent, is in the
// job of this process and ends with it, however it ends. The service and its updates are not in it.
import { spawn } from "node:child_process";
import { closeSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { programOf, type AiId } from "./ai.ts";

export const RUN_COMMAND = "_run";

function ownJob(): void {
  const { dlopen, ptr } = require("bun:ffi") as typeof import("bun:ffi");
  const k = dlopen("kernel32.dll", {
    CreateJobObjectW: { args: ["ptr", "ptr"], returns: "u64" },
    SetInformationJobObject: { args: ["u64", "i32", "ptr", "u32"], returns: "i32" },
    AssignProcessToJobObject: { args: ["u64", "u64"], returns: "i32" },
    GetCurrentProcess: { args: [], returns: "u64" },
  }).symbols;
  const limits = new Uint8Array(144); // JOBOBJECT_EXTENDED_LIMIT_INFORMATION, 64 bit
  new DataView(limits.buffer).setUint32(16, 0x2000, true); // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
  // Never closed: the end of this process closes the last handle, and that ends the job.
  const job = k.CreateJobObjectW(null, null);
  if (!job || !k.SetInformationJobObject(job, 9, ptr(limits), limits.length) || !k.AssignProcessToJobObject(job, k.GetCurrentProcess())) throw Error("No job object");
}

export function runConfined([seconds, dir, bin, ...args]: string[], confine = ownJob): void {
  const at = (f: string) => join(dir!, f);
  const end = (code?: number): never => {
    rmSync(at("prompt"), { force: true });
    if (code !== undefined) { writeFileSync(at("part"), String(code)); renameSync(at("part"), at("code")); }
    process.exit(0);
  };
  try { confine(); } catch { end(126); } // nothing is started that could not be ended
  const input = openSync(at("prompt"), "r");
  // Hidden: this process has no console, and Windows would open a window for the program.
  const p = spawn(bin!, args, { cwd: at("empty"), stdio: [input, openSync(at("out"), "w"), openSync(at("err"), "w")], windowsHide: true });
  const over = (code?: number) => { try { closeSync(input); } catch { /* closed */ } end(code); };
  p.on("error", () => over(127));
  p.on("exit", (code) => over(code ?? 1));
  setTimeout(() => over(), Number(seconds) * 1000);
}

/** `shikigami _open <file>`: starts the session that the file describes in this terminal, and removes the file first. Windows
 * PowerShell loses quotes and ends at line breaks, so a first message cannot go through it (sessions/windows.ts). */
export const OPEN_COMMAND = "_open";
export async function openHere(file: string): Promise<number> {
  let command: string[];
  try { command = JSON.parse(readFileSync(file, "utf8")) as string[]; } finally { rmSync(file, { force: true }); }
  const [name, ...args] = command, bin = programOf(name as AiId, process.env);
  if (bin === null) { console.error(name + ".exe: not found"); return 127; }
  process.on("SIGINT", () => {}); // meant for the session
  const p = spawn(bin, args, { stdio: "inherit" });
  return new Promise((resolve) => { p.on("error", (e) => { console.error(e.message); resolve(126); }); p.on("exit", (code) => resolve(code ?? 1)); });
}
