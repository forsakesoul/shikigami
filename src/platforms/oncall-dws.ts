// How a session that answers in DingTalk runs dws: also one that Shikigami installed, which is not on the PATH.
import { delimiter, dirname } from "node:path";
import { dwsPath } from "./dingtalk/dws.ts";

/** What a session types to run it. */
export function dwsCommand(env: NodeJS.ProcessEnv = process.env): string {
  const bin = dwsPath(env);
  return bin === null || (env.PATH ?? "").split(delimiter).includes(dirname(bin)) ? "dws" : /^[\w./-]+$/.test(bin) ? bin : "'" + bin.replaceAll("'", "'\\''") + "'";
}
