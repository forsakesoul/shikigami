// mail-use and chrome-use for replies.ts. The first look sees no replies.
const args = process.argv.slice(2);
const mail = { uid: 2, gid: "box:INBOX:2", from: "peer@example.invalid", subject: "Build", body: "mail answer",
  message_id: "<second@example.invalid>", in_reply_to: "<first@example.invalid>", date: new Date().toISOString() };
if (args[0] === "account") console.log(JSON.stringify({ success: true, accounts: [{ id: "box", email: "me@example.invalid" }] }));
else if (args[1] === "list") console.log(JSON.stringify({ success: true, emails: args.includes("--since") ? [mail] : [] }));
else if (args[1] === "show") console.log(JSON.stringify({ success: true, ...(args[2] === mail.gid ? mail : { message_id: mail.in_reply_to }) }));
else {
  const posts = args.includes("shikigami-x-on") ? [] : [{ id: "456", reply_to: "123", at: Date.now(), text: "post answer", author: "22", handle: "peer" }];
  console.log(JSON.stringify({ success: true, data: { extension: { relayUp: true }, result: { account: "11", posts } } }));
}
export {};
