// Shows how many people or companies match each part of your ICP. Counts only
import { clay } from "./clay.js";
import { icp } from "./icp.js";
import { newLeaderQuery, hiringCompaniesQuery } from "./icp-query.js";

const open = { ...icp, notTitles: [], countries: [], startedWithinMonths: 0, clayIndustries: [], employees: null, usesTools: [] };
const recent = { ...open, startedWithinMonths: icp.startedWithinMonths, notTitles: icp.notTitles };
const local = { ...recent, countries: icp.countries };

const steps = [
  ["PEOPLE: right job title", newLeaderQuery(open)],
  ["  + started recently, no unwanted titles", newLeaderQuery(recent)],
  ["  + right country", newLeaderQuery(local)],
  ["  + words in their profile (free mode)", newLeaderQuery(icp, true)],
  ["  + right industry (paid)", newLeaderQuery({ ...local, clayIndustries: icp.clayIndustries })],
  ["  + right size and tools (paid)", newLeaderQuery(icp)],
  ["COMPANIES: right kind, hiring now (paid)", hiringCompaniesQuery(icp)],
];

const rows = [];
for (const [filter, query] of steps) {
  try {
    rows.push({ filter, matches: (await clay("/search/query-mode/count", { query })).total_count });
  } catch (error) {
    rows.push({ filter, matches: /paid plan/i.test(error.message) ? "needs a paid plan" : error.message.slice(0, 120) });
  }
}
console.table(rows);
