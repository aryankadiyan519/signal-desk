import test from "node:test";
import assert from "node:assert/strict";
import { writeUntilPasses } from "./loop.js";

test("a rejected draft is rewritten with the reason", async () => {
  const seen = [];
  const write = async (feedback) => { seen.push(feedback); return { body: feedback ? "fixed" : "bad" }; };
  const check = async (text) => (text.body === "bad" ? "too vague" : null);
  const result = await writeUntilPasses(write, check);
  assert.equal(result.status, "OK");
  assert.deepEqual(seen, [null, "too vague"]);
});

test("a draft that keeps failing is held, never approved", async () => {
  const result = await writeUntilPasses(async () => ({ body: "bad" }), async () => "made-up claim");
  assert.equal(result.status, "HELD");
  assert.equal(result.reason, "made-up claim");
});
