const list = (words) => `(${words.map((w) => `"${w.replaceAll('"', "")}"`).join(", ")})`;

function companyRules(icp, prefix = "") {
  const rules = [];
  if (icp.clayIndustries?.length) rules.push(`${prefix}industry in ${list(icp.clayIndustries)}`);
  if (icp.employees) {
    rules.push(`${prefix}estimated_employee_count >= ${Number(icp.employees.min)}`);
    rules.push(`${prefix}estimated_employee_count <= ${Number(icp.employees.max)}`);
  }
  if (icp.usesTools?.length) rules.push(`${prefix}technographics.any(vendor in ${list(icp.usesTools)})`);
  return rules;
}

function rightPerson(icp) {
  const job = ["is_current = true", `job_title is_similar_to ${list(icp.titles)}`];
  if (icp.notTitles?.length) job.push(`not job_title contains ${list(icp.notTitles)}`);
  return job;
}

// Signal 1: someone in the right role who started recently, at the right kind of company
export function newLeaderQuery(icp, free = false) {
  const person = [];
  const job = rightPerson(icp);
  if (icp.startedWithinMonths) job.push(`start_date >= today() - interval ${Number(icp.startedWithinMonths)} months`);
  if (!free) job.push(...companyRules(icp, "company."));

  if (icp.countries?.length) person.push(`location_country in ${list(icp.countries)}`);
  const words = free ? icp.free?.profileWords : null;
  if (words?.length) person.push(`(headline contains ${list(words)} or about contains ${list(words)})`);
  person.push(`experiences.any(${job.join(" and ")})`);
  return `select from people where ${person.join(" and ")}`;
}

// Signal 2, part 1: the right kind of company with the right job open
export function hiringCompaniesQuery(icp) {
  const rules = [...companyRules(icp), `jobs.exists(job_still_open = true and job_title is_similar_to ${list(icp.hiringFor)})`];
  return `select from companies where ${rules.join(" and ")}`;
}

// Signal 2, part 2: one buyer at each of those companies
export function buyersQuery(icp, domains) {
  const safe = domains.filter((d) => /^[a-z0-9.-]+$/i.test(d));
  const country = icp.countries?.length ? ` and location_country in ${list(icp.countries)}` : "";
  return `select from people where clay.filter_to_companies(${list(safe)})${country} and experiences.any(${rightPerson(icp).join(" and ")}) limit 1 by clay_company_id`;
}
