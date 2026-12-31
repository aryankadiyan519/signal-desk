import test from "node:test";
import assert from "node:assert/strict";
import { newLeaderQuery, hiringCompaniesQuery, buyersQuery } from "./icp-query.js";

const icp = {
  titles: ["VP Sales"], countries: ["United States"], startedWithinMonths: 3,
  clayIndustries: ["Software Development"], employees: { min: 20, max: 200 }, usesTools: ["Salesforce"],
  hiringFor: ["SDR"], free: { profileWords: ["SaaS"] },
};

test("the paid search filters by company", () => {
  const query = newLeaderQuery(icp);
  assert.match(query, /company\.industry in \("Software Development"\)/);
  assert.match(query, /company\.estimated_employee_count <= 200/);
  assert.match(query, /company\.technographics\.any\(vendor in \("Salesforce"\)\)/);
});

test("the free search never uses company filters", () => {
  const query = newLeaderQuery(icp, true);
  assert.doesNotMatch(query, /company\./);
  assert.match(query, /headline contains \("SaaS"\)/);
});

test("the hiring search looks for open jobs", () => {
  assert.match(hiringCompaniesQuery(icp), /jobs\.exists\(job_still_open = true and job_title is_similar_to \("SDR"\)\)/);
});

test("strange domains never reach the search", () => {
  const query = buyersQuery(icp, ["good.com", 'bad") or true']);
  assert.match(query, /filter_to_companies\(\("good.com"\)\)|filter_to_companies\("good.com"\)/);
  assert.doesNotMatch(query, /bad/);
});
