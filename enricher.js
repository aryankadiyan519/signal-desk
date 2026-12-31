import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { clay } from "./clay.js";

const CACHE = "email-cache.json";
// Clay's own "Work Email" function. If your workspace uses a different id, set CLAY_EMAIL_FUNCTION
const WORK_EMAIL = process.env.CLAY_EMAIL_FUNCTION ?? "function:t_0tjqmaaroo9mQFCBA5C";

async function findEmail(card) {
  const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
  const key = `${card.contact}|${card.domain}`.toLowerCase();
  if (key in cache) return cache[key];

  const inputs = { "Full Name": card.contact, "Company Domain": card.domain, "Company Name": card.company };
  const { routine_run_id: id } = await clay(`/routines/${WORK_EMAIL}/run`, { items: [{ id: "1", inputs }] });
  if (!id) throw new Error("Clay didn't start the email search");

  const waitUntil = Date.now() + 120000;
  while (Date.now() < waitUntil) {
    await new Promise((done) => setTimeout(done, Number(process.env.CLAY_WAIT ?? 3000)));
    const page = await clay(`/routines/run/${id}/results?limit=1`);
    if (page.status === "in_progress") continue;
    const row = (page.data ?? page.results ?? page.items ?? [])[0];
    cache[key] = row?.result?.["Work Email"] || null;          // remember misses too, so they aren't paid for twice
    writeFileSync(CACHE, JSON.stringify(cache, null, 2));
    return cache[key];
  }
  throw new Error("Clay took too long to find the email");
}

// The agent: finds the contact's work email. Only accounts above the line get this far
export async function enricher(card) {
  const next = { ...card, stage: "ENRICHED" };
  if (card.emailOnFile) return { ...next, email: card.emailOnFile };       // sample companies
  if (!process.env.FIND_EMAILS || !process.env.CLAY_API_KEY || !card.contact || card.domain.endsWith(".example")) return next;
  try {
    return { ...next, email: await findEmail(card) };
  } catch (error) {
    console.log(`${card.id} | no work email: ${error.message}`);           // the draft is still useful without it
    return next;
  }
}
