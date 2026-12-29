// What OCS calls a session: a Claude Code one by the start of its ID, a Codex one by a hash of it, since the IDs of
// Codex begin with the time and two of the same minute begin alike.
import { createHash } from "node:crypto";

export const codexAddress = (id: string): string => "codex-" + createHash("sha256").update(id.toLowerCase()).digest("hex").slice(0, 8);
export const sessionAddress = (agent: "claude" | "codex", id: string): string => (agent === "codex" ? codexAddress(id) : "claude-" + id.slice(0, 8));
