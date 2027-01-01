import { test, expect } from "bun:test";
import { phoneMatters } from "../src/platforms/phone-memory.ts";
import type { Thing } from "../src/matters.ts";

const row: Thing = { id:"internal", title:"Refund", outcome:"Sent", state:"done", circle:"work", waits:"private", renamed:false, from:1,to:2 };
test("phone searches only visible fields, no raw ids, credentials or contact details", () => {
  const data=[row,{...row,title:"验证码 123456"},{...row,title:"office",outcome:"person@example.org"},{...row,title:"call 555-012-1234"}];
  expect(phoneMatters(data,"",-1)).toEqual({total:2,matters:[
    {title:"Refund",outcome:"Sent",state:"done",to:new Date(2).toISOString()},
    {title:"office",outcome:"",state:"done",to:new Date(2).toISOString()},
  ]});
  expect(phoneMatters(data,"person",0).total).toBe(0);
  expect(phoneMatters(data,"ＳＥＮＴ",0).total).toBe(1);
});
test("phone pages stay bounded", () => {
  const data=Array.from({length:32},(_,i)=>({...row,title:String(i)}));
  expect(phoneMatters(data,"",0).matters).toHaveLength(30);
  expect(phoneMatters(data,"",30).matters.map(t=>t.title)).toEqual(["30","31"]);
});

test("normalize before excluding secret labels, including full-width and invisible separators",()=>{
  const rows = ["ｐａｓｓｗｏｒｄ: sample","pass\u200bword: sample","隐藏１２３４５６７８"].map(title=>({...row,title}));
  expect(phoneMatters(rows,"",0)).toEqual({total:0,matters:[]});
  expect(phoneMatters([{...row,outcome:"ｐａｓｓｗｏｒｄ: sample"}],"sample",0).total).toBe(0);
});
