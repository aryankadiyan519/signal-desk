import { campaign } from "./campaign.js";

export const offer = campaign.offer ?? "We help new sales reps book their first meetings faster.";
export const proof = campaign.proof ?? [];      // facts from the user's documents that they approved

// The only facts the writer may use, and the only ones the checker accepts
export function getFacts(card) {
  return {
    company: card.company,
    buyer: card.buyer,
    signal: card.signal,
    aboutCompany: card.aboutCompany,
    ourOffer: offer,
    ourProof: proof.length ? proof : undefined,
    history: card.history,
  };
}
