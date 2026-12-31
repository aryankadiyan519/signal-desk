import OpenAI from "openai";

// Demo mode: prewritten answers, so anyone can try the project without an API key
function demoAnswer({ input, text }) {
  if (text.format.name === "fact_check") {
    return { unsupported: input.includes("40%") ? ["We helped another team book 40% more meetings."] : [] };
  }
  if (text.format.name === "icp") {
    return {
      titles: ["VP Sales", "Head of Sales"], notTitles: ["Intern"], countries: ["United States"], clayIndustries: ["Software Development"],
      minEmployees: 20, maxEmployees: 200, usesTools: [], startedWithinMonths: 3, hiringFor: ["Sales Development Representative"], hiringText: "hiring SDRs",
      industries: ["software"], profileWords: ["SaaS", "software"], assumed: ["Demo mode always returns this same example, whatever you type."],
    };
  }
  if (text.format.name === "offer") {
    const [{ source, text: words }] = JSON.parse(input);
    return {
      offer: "We help new sales reps book their first meetings faster.",
      facts: [{ fact: words.slice(0, 80), quote: words.slice(0, 80), source }, { fact: "Trusted by 500 sales teams.", quote: "trusted by 500 sales teams", source }],
      weakSpots: ["Demo mode: with a real key, GPT points out what a buyer would doubt here."],
    };
  }
  if (text.format.name === "scoring") {
    return { minScore: 60, criteria: [
      { name: "Buying signal", levels: [{ label: "Hiring reps", points: 60 }, { label: "New sales leader", points: 45 }] },
      { name: "Software company", levels: [{ label: "Yes", points: 40 }, { label: "No", points: 0 }] },
    ] };
  }
  if (text.format.name === "score") {
    return { c0: { level: input.includes("hiring") ? "Hiring reps" : "New sales leader", evidence: input.match(/Signal: (.*)/)[1] }, c1: { level: "Yes", evidence: "software" } };
  }
  if (input.startsWith("FACTS")) {
    return { subject: "A different angle", body: "New reps often lose their first weeks finding who to call. Is that true for your team?" };
  }
  const facts = JSON.parse(input.split("\n")[0]);
  const opener = facts.signal.startsWith("hiring") ? `I saw you're ${facts.signal}.` : `I saw you ${facts.signal}.`;
  const firstTry = !input.includes("Your last try failed");
  // On purpose: one company gets a made-up claim first, so you can watch it get caught
  const madeUp = facts.company === "Nova Demo" && firstTry ? " We helped another team book 40% more meetings." : "";
  return { subject: "First meetings for new reps", body: `${opener} We help new sales reps book their first meetings faster.${madeUp} Worth a quick chat?` };
}

const demoClient = {
  responses: { create: async (request) => ({ output_text: JSON.stringify(demoAnswer(request)) }) },
};

export const client = process.env.DEMO ? demoClient : new OpenAI();
