import { checker } from "./checker.js";

const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString();

const good = {
  company: "Acme Demo", buyer: "Head of Sales", signal: "hiring 3 SDRs", signalDate: daysAgo(5),
  subject: "Your new SDRs", draft: "I saw Acme Demo is hiring 3 SDRs. How are you planning to get them ramped up?",
};

const cases = [
  ["clean email", "READY", good],
  ["old signal", "HELD", { ...good, signalDate: daysAgo(200) }],
  ["placeholder", "HELD", { ...good, draft: "Hi {first name}, I saw you're hiring 3 SDRs. Open to a chat?" }],
  ["fake result", "HELD", { ...good, draft: "I saw you're hiring 3 SDRs. We helped Globex book 40% more meetings. Open to a chat?" }],
  ["honest offer", "READY", { ...good, draft: "I saw you're hiring 3 SDRs. We help new reps book their first meetings faster. Is ramp time on your mind?" }],
  ["big promise", "HELD", { ...good, draft: "I saw you're hiring 3 SDRs. We guarantee every new rep books 10 meetings in week one. Worth a chat?" }],
];

for (const [name, expected, card] of cases) {
  const result = await checker(card);
  console.log(result.stage === expected ? "PASS" : "FAIL", "|", name, "|", result.stage, "|", result.heldReason ?? "no issues");
}
