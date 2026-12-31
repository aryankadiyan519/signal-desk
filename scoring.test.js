import test from "node:test";
import assert from "node:assert/strict";
process.env.DEMO = "1";
const { cleanScoring, tally } = await import("./scoring.js");

const model = cleanScoring({ minScore: 60, criteria: [
  { name: "Signal", levels: [{ label: "Hiring", points: 60 }, { label: "Other", points: 10 }] },
  { name: "System", levels: [{ label: "NetSuite", points: 40 }, { label: "None", points: 0 }] },
  { name: "Government", levels: [{ label: "Mostly government", points: -50 }, { label: "No", points: 0 }] },
] });
const facts = "Signal: hiring a collections specialist\nDetails: Uses NetSuite. Mostly bills government agencies.";

test("points are added up by code, and penalties count", () => {
  const { score } = tally(model, { c0: { level: "Hiring", evidence: "hiring a collections specialist" }, c1: { level: "NetSuite", evidence: "Uses NetSuite" }, c2: { level: "Mostly government", evidence: "Mostly bills government agencies" } }, facts);
  assert.equal(model.max, 100);
  assert.equal(score, 50);
});

test("a level without real evidence scores nothing", () => {
  const { score, matrix } = tally(model, { c0: { level: "Hiring", evidence: "hiring ten collectors" }, c1: { level: "NetSuite", evidence: "" } }, facts);
  assert.equal(score, 0);
  assert.equal(matrix[0].level, "Not known");
});

test("an unusable model is refused", () => {
  assert.throws(() => cleanScoring({ criteria: [], minScore: 10 }));
  assert.throws(() => cleanScoring({ criteria: [{ name: "x", levels: [{ label: "a", points: -5 }] }], minScore: 10 }));
});
