import { saveStep } from "./db.js";
import { writer } from "./writer.js";
import { checker } from "./checker.js";
import { researcher } from "./researcher.js";
import { scorer } from "./scoring.js";
import { enricher } from "./enricher.js";
import { crm } from "./hubspot.js";

// Gives the writer one more try when the fact check finds a made-up claim
async function checkOrRewrite(card) {
  const result = await checker(card);
  const madeUp = result.stage === "HELD" && result.heldReason.startsWith("unsupported claim");
  if (madeUp && !card.rewritten) {
    console.log(`${card.id} | sent back: ${result.heldReason}`);
    return { ...result, stage: "ENRICHED", rewritten: true };
  }
  return result;
}

const agents = {
  crm,
  mapper:  async (c) => ({ ...c, buyer: c.buyer ?? "Head of Sales", stage: "MAPPED" }),
  researcher,
  scorer,
  enricher,
  writer,
  checker: checkOrRewrite,
};

const nextAgent = { NEW: "crm", CLEARED: "mapper", MAPPED: "researcher", RESEARCHED: "scorer", SCORED: "enricher", ENRICHED: "writer", DRAFTED: "checker" };

export async function run(card, maxSteps = 12) {
  for (let step = 0; step < maxSteps; step++) {
    const name = nextAgent[card.stage];
    if (!name) return card;               // READY, HELD, BELOW or SKIPPED: a human takes over
    const before = card.stage;
    card = await agents[name](card);
    saveStep(card, name, before);         // save after every agent
    console.log(`${card.id} | ${name}: ${before} -> ${card.stage}`);
  }
  return card;                            // step limit reached, progress is saved
}
