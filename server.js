import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { saveCampaign } from "./campaign.js";
import { clay } from "./clay.js";
import { readSources } from "./documents.js";
import { isFree } from "./icp.js";
import { hiringCompaniesQuery, newLeaderQuery } from "./icp-query.js";
import { cleanScoring, understandScoring } from "./scoring.js";
import { understandIcp, understandOffer } from "./understand.js";

const PORT = Number(process.env.PORT ?? 3001);      // not 3000, because the n8n PDF maker (Gotenberg) uses that
const MAX_BYTES = 20 * 1024 * 1024;
const demo = process.env.DEMO === "1";
const RUN_ID = /^\d{4}(-\d{2}){5}$/;
let running = false;
let adding = false;

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error("Those files are too big. Keep them under about 14 MB in total");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function status() {
  const saved = existsSync("clay-cache.json") ? JSON.parse(readFileSync("clay-cache.json", "utf8")).people.length : 0;
  const runs = existsSync("runs") ? readdirSync("runs").filter((id) => RUN_ID.test(id)).sort().reverse().slice(0, 8) : [];
  return { runs, demo, free: isFree, clay: !demo && Boolean(process.env.CLAY_API_KEY), hubspot: !demo && Boolean(process.env.HUBSPOT_KEY), saved };
}

async function understand({ icpText, icpFiles, offerText, offerFiles, scoringText, scoringFiles }) {
  const [icpSources, offerSources, scoringSources] = await Promise.all([readSources(icpText, icpFiles), readSources(offerText, offerFiles), readSources(scoringText, scoringFiles)]);
  if (!icpSources.length) throw new Error("Describe who you want to reach, or add a file");
  if (!offerSources.length) throw new Error("Describe what you offer, or add a file");
  const [who, what, scoring] = await Promise.all([
    understandIcp(icpSources),
    understandOffer(offerSources),
    understandScoring(scoringSources, { icp: icpSources, offer: offerSources }),
  ]);
  return { ...who, ...what, scoring };
}

// How many match. Counting doesn't use up Clay search results
async function count({ icp }) {
  const total = async (query) => (await clay("/search/query-mode/count", { query })).total_count;
  const leaders = await total(newLeaderQuery(icp, isFree));
  const hiring = !isFree && icp.signals.includes("hiring") ? await total(hiringCompaniesQuery(icp)) : null;
  return { leaders, hiring };
}

// Saves the campaign, then runs the agents and passes their progress to the page line by line
function runCampaign({ icp, offer, proof, scoring, source, findEmails }, response) {
  if (running) throw new Error("A run is already in progress");
  if (adding) throw new Error("Accounts are being added to HubSpot. Try again in a moment");
  if (!offer?.trim()) throw new Error("The offer is empty");
  if (!icp?.titles?.length) throw new Error("Add at least one job title");

  const model = cleanScoring(scoring ?? {});
  if (!demo) saveCampaign({ icp, offer: offer.trim(), proof, scoring: model });
  const flags = { new: ["--clay", "--fresh"], saved: ["--clay"], sample: [] }[source] ?? [];
  running = true;
  response.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" });
  const send = (message) => response.write(`${JSON.stringify(message)}\n`);

  const child = spawn(process.execPath, ["--no-warnings", "run.js", ...flags], { env: { ...process.env, FROM_PAGE: "1", ...(findEmails ? { FIND_EMAILS: "1" } : {}), ...(demo ? { DEMO_CAMPAIGN: JSON.stringify({ scoring: model }) } : {}) } });
  let rest = "";
  let errors = "";
  let finished = false;
  child.stdout.setEncoding("utf8").on("data", (text) => {
    const lines = (rest + text).split("\n");
    rest = lines.pop();
    for (const line of lines) {
      if (line.startsWith("@@DONE")) {
        finished = true;
        send({ done: JSON.parse(line.slice(6)) });
      } else if (/ -> |skipped \||sent back|stopped:|Scout:|Clay|no company info|no work email|Note:/.test(line)) send({ log: line });
    }
  });
  child.stderr.setEncoding("utf8").on("data", (text) => (errors += text));
  child.on("close", () => {
    running = false;
    if (!finished) send({ error: errors.match(/^\s*(?:\w*Error): ([\s\S]*?)(?:\n\s+at |$)/m)?.[1]?.trim() ?? "The run stopped early. Check the terminal" });
    response.end();
  });
}

// Runs add-leads.js for the dashboard and passes each result on as it happens
function hubspotLeads({ campaignId, ids }, response, listOnly) {
  if (!/^([0-9a-f]{8})?$/.test(campaignId ?? "")) throw new Error("Unknown campaign");
  const connected = !demo && Boolean(process.env.HUBSPOT_KEY);
  const known = existsSync(campaignId ? `signal-desk-${campaignId}.db` : "signal-desk.db");
  if (!listOnly) {
    if (!connected) throw new Error("HubSpot isn't connected. Add HUBSPOT_KEY to your .env file and restart");
    if (!known) throw new Error("This campaign's saved accounts can't be found. Run it again");
    if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== "string" || id.startsWith("--"))) throw new Error("Choose at least one account");
    if (running) throw new Error("A run is in progress. Add accounts when it finishes");
    if (adding) throw new Error("Still adding the last ones");
    adding = true;
  }
  response.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" });
  const send = (message) => response.write(`${JSON.stringify(message)}\n`);
  if (listOnly) send({ connected, demo });
  if (!connected || !known) return response.end();

  const child = spawn(process.execPath, ["--no-warnings", "add-leads.js", ...(listOnly ? ["--list"] : ids)], { env: { ...process.env, FROM_PAGE: "1", CAMPAIGN_ID: campaignId } });
  let rest = "";
  let errors = "";
  child.stdout.setEncoding("utf8").on("data", (text) => {
    const lines = (rest + text).split("\n");
    rest = lines.pop();
    for (const line of lines) if (line.startsWith("@@")) send(JSON.parse(line.slice(2)));
  });
  child.stderr.setEncoding("utf8").on("data", (text) => (errors += text));
  child.on("close", (code) => {
    if (!listOnly) adding = false;
    if (code) send({ error: errors.match(/^\s*(?:\w*Error): ([\s\S]*?)(?:\n\s+at |$)/m)?.[1]?.trim() ?? "Something went wrong. Check the terminal" });
    response.end();
  });
}

const server = createServer(async (request, response) => {
  const reply = (code, body) => {
    response.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    response.end(JSON.stringify(body));
  };
  // Only this computer's own page may use the server, because it holds your keys
  const allowed = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
  const origin = request.headers.origin;
  if (!allowed.includes(request.headers.host) || (origin && !allowed.includes(origin.replace("http://", "")))) return reply(403, { error: "Not allowed" });

  try {
    if (request.method === "GET" && request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return response.end(readFileSync("index.html"));
    }
    const file = request.method === "GET" && request.url.match(/^\/runs\/([\d-]+)\/(dashboard\.html|results\.docx)$/);
    if (file && RUN_ID.test(file[1]) && existsSync(`runs/${file[1]}/${file[2]}`)) {
      const word = file[2].endsWith("docx");
      response.writeHead(200, { "Content-Type": word ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "text/html; charset=utf-8", "Cache-Control": "no-store", ...(word ? { "Content-Disposition": `attachment; filename="signal-desk-${file[1]}.docx"` } : {}) });
      return response.end(readFileSync(`runs/${file[1]}/${file[2]}`));
    }
    if (request.method === "GET" && request.url === "/api/status") return reply(200, await status());
    if (request.method !== "POST" || !request.headers["content-type"]?.startsWith("application/json")) return reply(404, { error: "Not found" });

    const body = await readJson(request);
    if (request.url === "/api/understand") return reply(200, await understand(body));
    if (request.url === "/api/count") return reply(200, await count(body));
    if (request.url === "/api/hubspot/list") return hubspotLeads(body, response, true);
    if (request.url === "/api/hubspot/add") return hubspotLeads(body, response);
    if (request.url === "/api/run") return runCampaign(body, response);
    return reply(404, { error: "Not found" });
  } catch (error) {
    console.error(error.message);
    return reply(400, { error: error.message });
  }
});

// Says what's wrong in plain words if the port is taken, instead of crashing with a long error
server.on("error", async (error) => {
  if (error.code !== "EADDRINUSE") throw error;
  const page = await fetch(`http://127.0.0.1:${PORT}/`, { signal: AbortSignal.timeout(2000) }).then((r) => r.text()).catch(() => "");
  console.log(page.includes("Signal Desk")
    ? `Signal Desk is already open at http://localhost:${PORT}. Use that one, or stop it with Ctrl + C in its own window first.`
    : `Another app is using port ${PORT}. Start Signal Desk on a different one with: PORT=${PORT + 1} npm start`);
  process.exit(1);
});

server.listen(PORT, "127.0.0.1", () => console.log(`Signal Desk is open at http://localhost:${PORT}${demo ? " (demo mode)" : ""}`));
