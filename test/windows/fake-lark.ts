// Stands in for lark-cli.exe: one direct chat with a made-up colleague, and the user's chat with themselves. Kept in files beside it.
import { appendFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
const args = process.argv.slice(2), at = (f: string) => join(dirname(process.execPath), "state", f);
const rows = (f: string): any[] => { try { return readFileSync(at(f), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const flag = (f: string) => { const i = args.indexOf(f); return i < 0 ? undefined : args[i + 1]; };
const out = (data: object) => console.log(JSON.stringify({ ok: true, identity: "user", data }));
const ME = "ou_owner0001", asc = flag("--order") === "asc";
const chat = () => { const all = rows("chat.jsonl").map((m, i) => ({ ...m, message_position: i + 1 })); return asc ? all : all.reverse(); };
if (args[0] === "auth") console.log(JSON.stringify({ identities: { user: { openId: ME, status: "ready" } } }));
else if (args[1] === "+chat-messages-list") out({ has_more: false, messages: flag("--chat-id") === "oc_peer0001" ? chat() : asc ? rows("self.jsonl") : rows("self.jsonl").reverse() });
else if (args[1] === "+messages-mget") { const ids = flag("--message-ids")!.split(","); out({ messages: [...chat(), ...rows("self.jsonl")].filter((m) => ids.includes(m.message_id)) }); }
else if (args[1] === "+messages-search") out({ has_more: false, messages: chat().filter((m) => m.sender.id !== ME).map((m) => ({ ...m, chat_type: "p2p", chat_name: "Nora Ellis" })) });
else if (args[1] === "+messages-send") {
  const to = flag("--chat-id")!, id = "om_sent" + Date.now();
  appendFileSync(at(to === "oc_peer0001" ? "chat.jsonl" : "self.jsonl"), JSON.stringify({ message_id: id, chat_id: to, msg_type: "text", content: flag("--text"), create_time: new Date().toLocaleString("sv-SE").slice(0, 16), sender: { id: ME, name: "Me", sender_type: "user" } }) + "\n");
  out({ message_id: id, chat_id: to });
} else if (args[1] === "chats" && args[2] === "get" && args.join(" ").includes("oc_peer0001")) out({ chat_mode: "p2p" });
else out({ has_more: false, messages: [], users: [], chats: [], items: [] });
