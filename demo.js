// Runs the whole system on made-up companies. No API keys, nothing saved, nothing sent.
process.env.DEMO = "1";
delete process.env.HUBSPOT_KEY;
delete process.env.CLAY_API_KEY;

const { scout, csvSignals } = await import("./scout.js");
const { run } = await import("./orchestrator.js");
const { allCards } = await import("./db.js");
const { recordOutcome, reopen, addDays } = await import("./followup.js");

const today = new Date().toLocaleDateString("en-CA");
const step = (text) => console.log(`\n=== ${text} ===`);

console.log("DEMO: made-up companies and prewritten AI answers. The filtering, routing and checks are real.");

step("1. The scout drops weak signals before any AI runs");
scout(csvSignals("signals.csv"));

step("2. The agents pass each card along. Watch Nova get sent back for a rewrite");
for (const card of allCards()) await run(card);

step("3. What you get");
console.table(allCards().map(({ company, industry, stage, heldReason }) => ({ company, industry, stage, heldReason })));
const ready = allCards().filter((c) => c.stage === "READY");
for (const c of ready) console.log(`\n${c.company}\nSubject: ${c.subject}\n${c.draft}`);

step("4. Follow-ups never count twice, and callbacks never get lost");
const once = recordOutcome(ready[0], "sent", today);
const twice = recordOutcome(once, "sent", today);
console.log(`Recorded "sent" twice. Touches counted: ${twice.touchesDone}. Next: ${twice.nextTouch} on ${twice.nextTouchDate}`);
const later = addDays(today, 30);
const paused = recordOutcome(twice, "call_later", today, later);
console.log(`"Call me later" -> ${paused.stage}. On ${later} it comes back as: ${reopen(paused, later).nextTouch}`);
