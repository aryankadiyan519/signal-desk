import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { addCard } from "./db.js";

// How many days each kind of signal stays useful
const maxAgeDays = { hiring: 30, job_change: 90, keyword_post: 14 };

function whySkip(s) {
  const limit = maxAgeDays[s.signalType];
  const age = (Date.now() - new Date(s.signalDate)) / 864e5;

  if (!s.company || !s.domain || !s.signal) return "missing company, domain or signal";
  if (!limit) return `unknown signal type "${s.signalType}"`;
  if (!s.signalLink) return "no link";
  if (Number.isNaN(age)) return "no valid date";
  if (age < -1) return "date is in the future";
  if (age > limit) return `too old (limit ${limit} days)`;
  return null;
}

export function csvSignals(file) {
  const rows = parse(readFileSync(file), { columns: true, trim: true, skip_empty_lines: true, bom: true });
  // Lets sample rows say "5 days ago", so they never go out of date
  return rows.map((row) => {
    const days = row.signalDate.match(/^(\d+) days ago$/)?.[1];
    return days ? { ...row, signalDate: new Date(Date.now() - days * 864e5).toISOString().slice(0, 10) } : row;
  });
}

export function scout(signals) {
  let added = 0;

  for (const s of signals) {
    const reason = whySkip(s);
    if (reason) {
      console.log(`skipped | ${s.company} | ${reason}`);
      continue;
    }
    // Same company + same kind of signal + same month = same card
    const id = `${s.domain}|${s.signalType}|${s.signalDate.slice(0, 7)}`.toLowerCase();
    if (addCard({ ...s, id, stage: "NEW" })) added++;
    else console.log(`skipped | ${s.company} | already have this signal`);
  }
  console.log(`Scout: ${signals.length} found, ${added} added\n`);
  return signals.length;                  // the dashboard shows how many came in
}
