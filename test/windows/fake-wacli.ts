// A linked device that only answers about the test store.
import { join } from "node:path";
const [flag, store, ...args] = process.argv.slice(2);
if (flag !== "--store" || store !== join(process.env.SHIKIGAMI_HOME!, "oncall", "whatsapp", "store") || process.env.WACLI_STORE_DIR) process.exit(2);
const ok = (data: unknown) => console.log(JSON.stringify({ success: true, data }));
if (args.join(" ") === "--json --read-only auth status") ok({ authenticated: true, linked_jid: "15550100009@s.whatsapp.net" });
else if (args.join(" ") === "--json --read-only chats list --limit 50") ok([{ jid: "15550100001@s.whatsapp.net", name: "Trial" }]);
else if (args.includes("--follow")) {
  console.error(JSON.stringify({ event: "connected" }));
  await fetch(args[args.indexOf("--webhook") + 1]!, { method: "POST", body: JSON.stringify({ Chat: "15550100001@s.whatsapp.net" }) });
  setInterval(() => {}, 1000);
} else if (args.slice(-2).join(" ") === "auth logout") ok({});
else process.exit(2);
