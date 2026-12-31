import { client } from "./ai.js";
import { getFacts } from "./facts.js";

const rules = `You write short B2B sales emails.
Use only the facts you are given. Never invent names, numbers, results or customers.
Say how ourOffer relates to the signal in one short sentence. Promise nothing beyond it.
If aboutCompany is given, the second sentence must connect ourOffer to what the company sells, in plain words.
For example, for a payroll software company: "We help new reps selling payroll software book their first meetings faster."
Mention only one product or service, never a list.
You may use one item from ourProof if it helps. Copy its numbers and names exactly.
Do not guess what the person does, leads or needs from their title.
Include the signal word for word, without quotation marks. Under 80 words. End with one simple question.
Sound like a person. No dashes, no "hope you're well". Leave out the greeting and sign-off.`;

// The shape the answer must have
export const format = {
  type: "json_schema",
  name: "email",
  strict: true,
  schema: {
    type: "object",
    properties: { subject: { type: "string" }, body: { type: "string" } },
    required: ["subject", "body"],
    additionalProperties: false,
  },
};

// Plain code decides if the answer is acceptable
function findProblem(email, card) {
  if (!email.body.toLowerCase().includes(card.signal.toLowerCase())) return `the body must include "${card.signal}"`;
  if (email.body.split(/\s+/).length > 80) return "the body is over 80 words";
  return null;
}

export async function writer(card) {
  const facts = getFacts(card);
  let problem = card.heldReason ?? null;    // why the checker sent it back, if it did

  for (let attempt = 1; attempt <= 2; attempt++) {
    const response = await client.responses.create({
      model: "gpt-6-luna",
      instructions: rules,
      input: JSON.stringify(facts) + (problem ? `\nYour last try failed: ${problem}. Fix it.` : ""),
      text: { format },
    });

    try {
      const email = JSON.parse(response.output_text);
      problem = findProblem(email, card);
      if (!problem) return { ...card, subject: email.subject, draft: email.body, stage: "DRAFTED" };
    } catch {
      problem = "the answer was not valid JSON";
    }
    console.log(`${card.id} | writer attempt ${attempt} failed: ${problem}`);
  }
  return { ...card, stage: "HELD", heldReason: problem };
}
