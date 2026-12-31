import { companyInfo } from "./website.js";
import { icp } from "./icp.js";

// Finds out what the company does, then drops it if it isn't one we'd sell to
export async function researcher(card) {
  const whyNow = `${card.company}: ${card.signal} (${card.signalDate})`;
  let info = null;

  try {
    info = card.about ? { industry: card.industry, about: card.about } : await companyInfo(card.domain);
  } catch (error) {
    console.log(`${card.id} | no company info: ${error.message}`);   // carry on without it
  }

  const industry = info?.industry ?? "unclear";
  const researched = { ...card, whyNow, industry, aboutCompany: info?.about || undefined, details: card.details || info?.details?.join(". ") || undefined };

  if (industry !== "unclear" && !icp.industries.includes(industry)) {
    return { ...researched, stage: "SKIPPED", heldReason: `not a fit: ${industry}` };
  }
  return { ...researched, stage: "RESEARCHED" };
}
