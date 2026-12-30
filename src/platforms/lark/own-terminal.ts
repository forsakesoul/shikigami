import { SESSION_KEYS } from "../../wake-cli.ts";

/** Is this the user's own terminal? An agent runs commands without one, or says in its environment that it is there. */
export function ownTerminal(session?: (explicit?: string) => string): boolean {
  if (!process.stdin.isTTY || !process.stdout.isTTY || SESSION_KEYS.some((k) => process.env[k] !== undefined)) return false;
  try { session?.(); return session === undefined; } catch { return true; }
}
