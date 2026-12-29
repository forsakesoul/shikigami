import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { slopHits } from "../src/chat-check.ts";
import { recentTexts } from "../src/platforms/lark/party/check.ts";

test("only the addressed message in this room supplies the question", async () => {
  const row = {chat_id: "oc_here", message_id: "om_parent", sender: {id: "peer"}, content: "原问题"};
  const messages = [{...row, chat_id: "oc_else"}, {...row, deleted: true}, {...row, sender: {id:"me"}}, {...row, message_id: "om_last"}];
  const run = async () => ({code:0,stderr:"",stdout:JSON.stringify({ok:true,data:{messages}})});
  expect((await recentTexts(run, "oc_here", "me", "om_parent")).question).toBeUndefined();
  messages.push(row);
  expect((await recentTexts(run, "oc_here", "me", "om_parent")).question).toBe("原问题");
  expect((await recentTexts(run, "oc_here", "me")).question).toBeUndefined();
});

test("reply advice does not block, expose excerpts, or weaken existing findings", () => {
  const dir = mkdtempSync(join(tmpdir(),"draft-review-"));
  try {
    const bin = join(dir, "detector");
    const report = {meta:{mode:"chat"}, items:[
      {id:"IM3",level:"B",flagged:true,name:"repeat",advice:"keep",hits:[]},
      {id:"IM26",level:"H",flagged:false,count:1,advice:"trim",hits:[{excerpt:"private"}]},
    ]};
    const env = {...process.env, OCS_STOP_SLOP:bin};
    const notes: string[] = [];
    writeFileSync(bin, "#!/bin/sh\n[ \"$4\" = --context ] && grep -q 'question' || exit 2\necho '" + JSON.stringify(report) + "'\n", {mode:0o700});
    expect(slopHits("答复",env,[],{question:"原问题",notes})).toEqual(["· IM3 repeat：keep"]);
    expect(notes).toEqual(["IM26 trim"]);
    writeFileSync(bin, "#!/bin/sh\n[ \"$4\" = --history ] || exit 2\necho '" + JSON.stringify(report) + "'\n");
    expect(slopHits("答复",env,[],{question:"原问题",notes:[]})).toEqual(["· IM3 repeat：keep"]);
    const cli = join(dir, "fake-lark");
    writeFileSync(cli, "#!/bin/sh\necho unexpected >&2; exit 99\n", {mode:0o700});
    for (const op of ["send","reply"]) {
      const r = Bun.spawnSync([process.execPath,"src/cli.ts","lark",op,"--check","--","--text","草稿"],{
        env:{...env, HOME:dir, OCS_HOME:dir, SHIKIGAMI_HOME:dir, OCS_LARK_CLI:cli},
      });
      expect(r.exitCode).toBe(0);
      expect(JSON.parse(r.stdout.toString())).toEqual({sent:false,checked:true,notes:["IM3 keep","IM26 trim"]});
    }
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
