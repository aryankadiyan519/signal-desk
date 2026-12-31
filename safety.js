// Run after "git add ." and before you commit. Looks for keys and private data in files Git would publish.
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const files = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter((f) => f && existsSync(f));
const problems = [];

const secrets = existsSync(".env")
  ? readFileSync(".env", "utf8").split("\n").map((l) => l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")).filter((v) => v.length > 8)
  : [];
const people = existsSync("clay-cache.json")
  ? JSON.parse(readFileSync("clay-cache.json", "utf8")).people.flatMap((p) => [p.name, p.linkedin_url, p.matched_experiences?.[0]?.company_domain]).filter((v) => v?.length > 5)
  : [];

for (const file of files) {
  if (/(^|\/)\.env$|\.db$|-cache\.json$|private\.csv$|(^|\/)campaign\.json$|^runs\/|^node_modules\//.test(file)) problems.push(`${file} should not be published`);
  const text = readFileSync(file, "utf8");
  if (secrets.some((s) => text.includes(s))) problems.push(`${file} contains one of your keys`);
  if (/sk-[A-Za-z0-9_-]{20,}|pat-[a-z0-9]+-[a-f0-9-]{20,}/.test(text)) problems.push(`${file} contains something that looks like a key`);
  if (people.some((p) => text.includes(p))) problems.push(`${file} mentions a real person or company from Clay`);
}

if (files.length === 0) problems.push('Git has no files yet. Run "git add ." first');
if (problems.length) {
  console.log(`STOP. Do not publish yet:\n- ${[...new Set(problems)].join("\n- ")}`);
  process.exit(1);
}
console.log(`SAFE: checked ${files.length} files. No keys or private data found.`);
