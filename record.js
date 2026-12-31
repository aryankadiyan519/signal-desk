import { allCards, saveStep } from "./db.js";
import { recordOutcome } from "./followup.js";
import { syncNotes } from "./hubspot.js";

const [domain, outcome, extra] = process.argv.slice(2);
const today = new Date().toLocaleDateString("en-CA");   // your local date, like 2026-12-23

const card = allCards().find((c) => c.domain === domain && !["CLOSED", "SKIPPED"].includes(c.stage));
if (!card) {
  console.log(`No open card for ${domain}`);
  process.exit(1);
}

let updated;
try {
  updated = recordOutcome(card, outcome, today, extra);
} catch (error) {
  console.log(error.message);
  process.exit(1);
}

if (updated === card) {
  console.log("Already recorded today. Nothing counted twice.");
  updated = { ...card };
} else {
  const next = updated.nextTouch ? `Next: ${updated.nextTouch} on ${updated.nextTouchDate}` : "Nothing more to do";
  const note = `Signal Desk | ${today} | ${card.nextTouch ?? "email 1"} | ${outcome}${extra ? ` (${extra})` : ""}. ${next}. Why: ${card.whyNow}`;
  updated.pendingNotes = [...(card.pendingNotes ?? []), note];
  saveStep(updated, `you: ${outcome}`, card.stage);        // save here first, whatever HubSpot does
  console.log(`${card.company}: ${card.stage} -> ${updated.stage} | ${next}`);
}

try {
  console.log(await syncNotes(updated));
} catch (error) {
  console.log(`${error.message}\nSaved on your Mac. Run the same command again to retry HubSpot.`);
}
saveStep(updated, "hubspot sync", updated.stage);
