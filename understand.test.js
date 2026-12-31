import test from "node:test";
import assert from "node:assert/strict";
process.env.DEMO = "1";
const { checkFacts } = await import("./understand.js");

const sources = [{ source: "deck.pdf", text: "In a 2025 pilot,\nnew reps booked   30% more\u2019 meetings in month one." }];

test("a fact with a real quote is kept", () => {
  const { kept } = checkFacts([{ fact: "New reps booked 30% more meetings", quote: "new reps booked 30% more' meetings", source: "deck.pdf" }], sources);
  assert.equal(kept.length, 1);
});

test("a made-up quote, a changed number and a wrong source are all dropped", () => {
  const { kept, dropped } = checkFacts([
    { fact: "Trusted by 500 teams", quote: "trusted by 500 teams", source: "deck.pdf" },
    { fact: "New reps booked 50% more meetings", quote: "new reps booked 30% more", source: "deck.pdf" },
    { fact: "New reps booked 30% more meetings", quote: "new reps booked 30% more", source: "other.pdf" },
  ], sources);
  assert.equal(kept.length, 0);
  assert.equal(dropped.length, 3);
});
