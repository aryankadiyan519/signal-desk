import { allCards, saveStep } from "./db.js";
import { reopen } from "./followup.js";
import { canDraft, draftFollowUp } from "./draft.js";

const today = process.argv[2] ?? new Date().toLocaleDateString("en-CA");
const active = ["READY", "IN_SEQUENCE", "BOOKING"];

// 1. Bring back paused cards whose date has come
for (const card of allCards()) {
  const updated = reopen(card, today);
  if (updated !== card) saveStep(updated, "reopen", card.stage);
}

const isDue = (c) => active.includes(c.stage) && (c.nextTouchDate ?? today) <= today;
const draftKey = (c) => `${c.nextTouch} ${c.nextTouchDate}`;

// 2. Write any follow-up that is due and not written yet
for (const card of allCards().filter(isDue)) {
  if (!canDraft(card.nextTouch) || card.followUps?.[draftKey(card)]) continue;
  const text = await draftFollowUp(card);
  saveStep({ ...card, followUps: { ...card.followUps, [draftKey(card)]: text } }, `draft: ${card.nextTouch}`, card.stage);
}

// 3. Show the list, then the text to use
const due = allCards().filter(isDue);
console.log(due.length ? `To do on ${today}` : `Nothing to do on ${today}`);

for (const c of due) {
  const first = { subject: c.subject, body: c.draft, status: "OK" };
  const text = c.nextTouch ? c.followUps?.[draftKey(c)] : first;
  console.log(`\n${c.company} | ${c.nextTouch ?? "email 1"} | ${c.whyNow}`);
  if (!text) console.log("Write this one yourself.");
  else if (text.status === "HELD") console.log(`HELD: ${text.reason}\n${text.body}`);
  else console.log(`${text.subject ? `Subject: ${text.subject}\n` : ""}${text.body}`);
}
