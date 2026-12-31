import { scout, csvSignals } from "./scout.js";
import { claySignals } from "./clay.js";
import { run } from "./orchestrator.js";
import { allCards } from "./db.js";
import { saveReport } from "./report.js";

const useClay = process.argv.includes("--clay");
const fresh = process.argv.includes("--fresh");

const found = scout(useClay ? await claySignals(fresh) : csvSignals(process.env.SIGNALS_CSV ?? "signals.csv"));

for (const card of allCards()) {
  try {
    await run(card);
  } catch (error) {
    console.log(`${card.company} | stopped: ${error.message}`);    // one bad card shouldn't stop the rest
  }
}

const cards = allCards();
console.table(cards.map(({ company, score, stage, heldReason }) => ({ company, score, stage, heldReason })));

const id = await saveReport(cards, found);
console.log(`Dashboard: runs/${id}/dashboard.html\nDocument:  runs/${id}/results.docx`);
if (process.env.FROM_PAGE) {
  const count = (stage) => cards.filter((c) => c.stage === stage).length;
  console.log(`@@DONE${JSON.stringify({ id, total: cards.length, ready: count("READY"), below: count("BELOW"), held: count("HELD") })}`);
}
