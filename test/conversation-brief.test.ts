import {test,expect} from "bun:test";
import {briefInput,conversationBrief} from "../src/conversation-brief.ts";
import {writeFileSync} from "node:fs";
import {join} from "node:path";
import {tempDir,autoCleanupTempDirs} from "./tmp";
autoCleanupTempDirs();

test("brief filters thread, room, deleted text, link and sensitive values", () => {
  const current = {chat_id:"room",thread_id:"one",message_id:"current",content:"帮我看下 https://example.com/ token=abcd"};
  const other = {...current,message_id:"other",content:"别的内容"};
  const data = briefInput({chat:"room",group:true,me:["owner"],current,history:[
    {...other,thread_id:"two"},{...other,chat_id:"different"},{...other,deleted:true},
    {...other,sender:{id:"owner"},content:"我查下"},current,other]});
  expect(data?.messages).toEqual([{role:"owner",text:"我查下"},{role:"peer",text:"帮我看下 … …"}]);
  expect(data?.group).toBe(true);
  expect(briefInput({chat:"room",group:false,me:"a",current:{...current,deleted:true},history:[other]})).toBeUndefined();
});
test("no detector, old detector or invalid output leaves the wake alone",async()=>{
  const input={chat:"room",group:false,me:"me",history:[{content:"看一下"}]};
  const bin=join(tempDir("brief-"),"detector");
  for(const name of ["off",bin]) expect(await conversationBrief(input,{OCS_STOP_SLOP:name})).toBe("");
  for(const body of ["exit 1","echo first; echo second"]) {
    writeFileSync(bin,"#!/bin/sh\n"+body+"\n",{mode:0o700});
    expect(await conversationBrief(input,{OCS_STOP_SLOP:bin})).toBe("");
  }
});

test("a work acknowledgment prepares the later draft without sending it", async () => {
  const {afterAcknowledgment} = await import("../src/conversation-brief.ts");
  const dir = tempDir("brief-next-"), bin=join(dir,"brief");
  writeFileSync(bin, "#!/bin/sh\n[ $# -gt 0 ] || exit 1\ncat > \"$0.input\"\n", {mode:0o700});
  Bun.spawnSync([bin]); // the first run of a new program is slow on macOS, and the brief waits only 800 ms
  for(const s of ["可以","这两个我只能查一个","我先查下么？"]) await afterAcknowledgment(s,{OCS_STOP_SLOP:bin});
  expect(await Bun.file(bin+".input").exists()).toBe(false);
  await afterAcknowledgment("行 我先看下有哪些目录",{OCS_STOP_SLOP:bin});
  const data=await Bun.file(bin+".input").json();
  expect(data.proactive).toBe(true);
  expect(data.messages[0].role).toBe("owner");
  expect(JSON.stringify(data)).not.toContain("目录");
});
