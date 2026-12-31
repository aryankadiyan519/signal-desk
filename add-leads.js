// Adds accounts that passed to HubSpot. The dashboard buttons run this file, and you can too:
//   node --env-file=.env add-leads.js example.com
//   node --env-file=.env add-leads.js --all
import { allCards, saveStep } from "./db.js";
import { addLead, isLead, makeFields } from "./hubspot.js";

const wanted = process.argv.slice(2);
const cards = allCards().filter(isLead);
const tell = (result, words) => console.log(process.env.FROM_PAGE ? `@@${JSON.stringify(result)}` : words);
const done = (card) => ({ id: card.id, added: true, link: card.hubspotLink ?? null });

if (wanted[0] === "--list") {
  for (const card of cards.filter((c) => c.hubspotAddedAt)) tell(done(card), `${card.company} is in HubSpot`);
} else {
  if (!process.env.HUBSPOT_KEY) throw new Error("Add HUBSPOT_KEY to your .env file first");
  const chosen = wanted[0] === "--all" ? cards : cards.filter((c) => wanted.includes(c.id) || wanted.includes(c.domain));
  if (!chosen.length) throw new Error("No account that passed matches that");

  await makeFields();
  for (const card of chosen) {
    try {
      const added = await addLead(card, (c) => saveStep(c, "add to hubspot", c.stage));
      tell(done(added), `${card.company} | added ${added.hubspotLink ?? ""}`);
    } catch (error) {
      tell({ id: card.id, error: error.message }, `${card.company} | not added: ${error.message}`);    // carry on with the rest
    }
  }
}
