import { client } from "./ai.js";
import { format } from "./writer.js";
import { checker } from "./checker.js";
import { getFacts } from "./facts.js";
import { writeUntilPasses } from "./loop.js";

// What each follow-up is for. "history" is a fact the writer may use.
const touches = {
  "email 2": { maxWords: 60, history: "We emailed them once and got no reply.", job: "A second email with a different angle from the first. Do not say you are following up or checking in." },
  "linkedin message": { maxWords: 50, history: "They accepted our LinkedIn connection.", job: "A short LinkedIn message. Leave the subject empty." },
  "call": { maxWords: 45, history: "We have written to them and got no reply.", job: "A phone call opener to say out loud. Leave the subject empty." },
  "last email": { maxWords: 50, history: "They have not replied. This is our last email.", job: "A polite last email that makes it easy to say no." },
  "callback": { maxWords: 60, history: "They asked us to get back in touch around now.", job: "An email that picks the conversation back up." },
};

export const canDraft = (touch) => Object.hasOwn(touches, touch);

export async function draftFollowUp(card) {
  const { maxWords, history, job } = touches[card.nextTouch];
  const withHistory = { ...card, history, maxWords, isFollowUp: true };

  const write = async (feedback) => {
    const response = await client.responses.create({
      model: "gpt-6-luna",
      instructions: `You write short B2B sales messages. ${job}
Use only the FACTS. You may use one item from ourProof. Never invent names, numbers, results or customers.
Under ${maxWords} words. End with one simple question. Sound like a person.
No dashes. Leave out the greeting and sign-off.`,
      input: `FACTS: ${JSON.stringify(getFacts(withHistory))}
FIRST EMAIL: ${JSON.stringify(card.draft)}${feedback ? `\nYour last try was rejected: ${feedback}. Fix it.` : ""}`,
      text: { format },
    });
    try {
      return JSON.parse(response.output_text);
    } catch {
      return { subject: "", body: "" };        // the checker rejects empty text
    }
  };

  const check = async (text) => (await checker({ ...withHistory, subject: text.subject, draft: text.body })).heldReason;

  return writeUntilPasses(write, check);
}
