import test from "node:test";
import assert from "node:assert/strict";
import { recordOutcome, reopen } from "./followup.js";

const card = { id: "acme", stage: "READY" };
const MONDAY = "2027-01-04";

test("recording the same outcome twice counts once", () => {
  const once = recordOutcome(card, "sent", MONDAY);
  const twice = recordOutcome(once, "sent", MONDAY);
  assert.equal(twice.touchesDone, 1);
  assert.deepEqual(twice, once);
});

test("follow-ups land on working days 1, 3, 6 and 9, then the card closes", () => {
  let c = recordOutcome(card, "sent", MONDAY);
  assert.equal(c.nextTouchDate, "2027-01-06");
  c = recordOutcome(c, "sent", c.nextTouchDate);
  assert.equal(c.nextTouchDate, "2027-01-11");   // skips the weekend
  c = recordOutcome(c, "no_answer", c.nextTouchDate);
  assert.equal(c.nextTouchDate, "2027-01-14");
  c = recordOutcome(c, "sent", c.nextTouchDate);
  assert.equal(c.stage, "CLOSED");
});

test("the second touch depends on LinkedIn", () => {
  assert.equal(recordOutcome(card, "sent", MONDAY).nextTouch, "email 2");
  assert.equal(recordOutcome({ ...card, linkedinAccepted: true }, "sent", MONDAY).nextTouch, "linkedin message");
});

test("'call me later' comes back on the right day", () => {
  const paused = recordOutcome(card, "call_later", MONDAY, "2027-02-01");
  assert.equal(reopen(paused, "2027-01-31").stage, "PAUSED");
  const back = reopen(paused, "2027-02-01");
  assert.equal(back.stage, "READY");
  assert.equal(back.nextTouch, "callback");
});

test("a yes is not a booked meeting", () => {
  const yes = recordOutcome(card, "yes", MONDAY);
  assert.equal(yes.stage, "BOOKING");
  assert.equal(recordOutcome(yes, "sent", MONDAY).stage, "BOOKING");
  assert.throws(() => recordOutcome(yes, "confirmed", MONDAY));
  assert.equal(recordOutcome(yes, "confirmed", MONDAY, "2027-01-08").stage, "BOOKED");
});

test("'not interested' is final", () => {
  const closed = recordOutcome(card, "not_interested", MONDAY);
  assert.equal(closed.doNotContact, true);
  assert.throws(() => recordOutcome(closed, "sent", "2027-01-05"));
});
