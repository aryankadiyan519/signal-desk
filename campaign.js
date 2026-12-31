import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const FILE = "campaign.json";

// The ICP and offer the user approved on the web page. Empty until they do
export const campaign = existsSync(FILE) && process.env.DEMO !== "1" ? JSON.parse(readFileSync(FILE, "utf8")) : JSON.parse(process.env.DEMO_CAMPAIGN ?? "{}");

export function saveCampaign({ icp, offer, proof, scoring }) {
  const id = createHash("sha256").update(JSON.stringify([icp, offer, proof, scoring])).digest("hex").slice(0, 8);
  writeFileSync(FILE, JSON.stringify({ id, icp, offer, proof, scoring }, null, 2));
  return id;
}
