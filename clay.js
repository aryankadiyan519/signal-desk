import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { icp, isFree } from "./icp.js";
import { newLeaderQuery, hiringCompaniesQuery, buyersQuery } from "./icp-query.js";

const BASE = process.env.CLAY_BASE ?? "https://api.clay.com/public/v0";
const CACHE = "clay-cache.json";
const perPull = isFree ? icp.free.perPull : icp.perPull;
const signals = isFree ? ["new_leader"] : icp.signals;       // the hiring search needs a paid plan

const leaders = newLeaderQuery(icp, isFree);
const hiring = hiringCompaniesQuery(icp);
const icpKey = JSON.stringify([signals, leaders, hiring]);   // changes whenever your ICP does

export async function clay(path, body) {
  const response = await fetch(`${BASE}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "clay-api-key": process.env.CLAY_API_KEY, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  if (response.ok) return JSON.parse(text);
  if (/30-day limit/i.test(text)) throw new Error("Your Clay workspace has used its search results for the last 30 days. Use the people already saved, or wait for some to free up.");
  const tip = /paid plan/i.test(text) ? "\nOn Clay's free plan? Add CLAY_PLAN=free to your .env file." : "";
  throw new Error(`Clay said ${response.status}: ${text.slice(0, 200)}${tip}`);
}

// Gets the next page. Reusing a search id means new results each time, not repeats
async function nextPage(ids, query) {
  ids[query] ??= (await clay("/search/query-mode", { query })).search_id;
  return (await clay(`/search/query-mode/${ids[query]}/run`, { limit: perPull })).data;
}

async function findLeaders(ids) {
  return (await nextPage(ids, leaders)).map((person) => ({ ...person, play: "new_leader" }));
}

async function findHiring(ids) {
  const companies = (await nextPage(ids, hiring)).filter((c) => c.domain);
  if (companies.length === 0) return [];

  const buyers = await nextPage({}, buyersQuery(icp, companies.map((c) => c.domain)));
  const today = new Date().toISOString().slice(0, 10);
  return buyers.flatMap((person) => {
    const job = person.matched_experiences?.find((j) => companies.some((c) => c.domain === j.company_domain));
    if (!job) return [];
    const company = companies.find((c) => c.domain === job.company_domain);
    return [{ ...person, matched_experiences: [job], play: "hiring", seenOn: today, companyLink: company.linkedin_url }];
  });
}

// Turns one Clay person into the same shape as a row in signals.csv
function toSignal(person) {
  const jobs = person.matched_experiences ?? [];
  const job = jobs.find((j) => j.is_current) ?? jobs[0] ?? {};
  const title = (job.title ?? "").split(/[|(\[{]| - /)[0].trim();
  const shared = { company: job.company, domain: job.company_domain, contact: person.name, contactLink: person.linkedin_url, buyer: `${title} (the person we are writing to)`, title };

  if (person.play === "hiring") {
    return { ...shared, signalType: "hiring", signal: icp.hiringText, signalDate: person.seenOn, signalLink: person.companyLink };
  }
  return { ...shared, signalType: "job_change", signal: title && `started as ${title}`, signalDate: job.start_date ?? "", signalLink: person.linkedin_url };
}

export async function claySignals(fresh) {
  const empty = { icpKey, ids: {}, people: [] };
  let cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE)) : empty;
  const icpChanged = cache.icpKey !== icpKey;

  if (fresh || cache.people.length === 0) {
    if (icpChanged) cache = empty;       // a new ICP needs a new search
    const found = [];
    if (signals.includes("new_leader")) found.push(...(await findLeaders(cache.ids)));
    if (signals.includes("hiring")) found.push(...(await findHiring(cache.ids)));

    // One person per company, even if both signals found it
    const domainOf = (p) => p.matched_experiences?.[0]?.company_domain;
    const known = new Set(cache.people.map(domainOf));
    for (const person of found) {
      if (known.has(domainOf(person))) continue;
      known.add(domainOf(person));
      cache.people.push(person);
    }
    writeFileSync(CACHE, JSON.stringify(cache, null, 2));
    console.log(`Clay (${isFree ? "free" : "paid"} mode): found ${found.length} people, ${cache.people.length} saved in total`);
  } else {
    console.log(`Clay: using ${cache.people.length} saved people`);
    if (icpChanged) console.log("Note: these were found with your old ICP. Add --fresh to search with the new one.");
  }
  return cache.people.map(toSignal);
}
