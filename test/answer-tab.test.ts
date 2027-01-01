import { expect, test } from "bun:test";
import { picksIn } from "../src/sessions/picks.ts";

test("the choices of a question are found, in each way sessions write them", () => {
  expect(picksIn("两种都行：\n\n1. **按页**，和现在一样\n2. 按游标\n\n[ocs-status: needs-user] 选一种分页")).toEqual(["1. 按页，和现在一样", "2. 按游标"]);
  expect(picksIn("Which one?\n\nA) By page\n   as it is now\nB) By cursor\n\nI would take B.\n\n[ocs-status: needs-user] paging")).toEqual(["A. By page", "B. By cursor"]);
  expect(picksIn("- 1、先发\n- 2、等明天\n[ocs-status: needs-user] 哪个")).toEqual(["1. 先发", "2. 等明天"]);
});
test("a report, a list that is not whole and a list further up are no choices", () => {
  expect(picksIn("Done:\n1. Wrote it\n2. Tested it\n\n[ocs-status: needs-user] type your password")).toEqual([]);
  expect(picksIn("Which?\n2. b\n3. c\n[ocs-status: needs-user] choose")).toEqual([]);
  expect(picksIn("Which?\n1. only one\n[ocs-status: needs-user] choose")).toEqual([]);
  expect(picksIn("Which?\n1. a\n2. b\n\nFirst paragraph after it.\n\nSecond one.\n[ocs-status: needs-user] choose")).toEqual([]);
  expect(picksIn("Which?\n```\n1. a\n2. b\n```\n[ocs-status: needs-user] choose")).toEqual([]);
});
