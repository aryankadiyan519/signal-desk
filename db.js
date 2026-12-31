import { DatabaseSync } from "node:sqlite";
import { campaign } from "./campaign.js";

const id = process.env.CAMPAIGN_ID ?? campaign.id;       // the dashboard can ask for an older campaign
const db = new DatabaseSync(process.env.DEMO ? ":memory:" : id ? `signal-desk-${id}.db` : "signal-desk.db");

db.exec(`
  CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, stage TEXT, data TEXT);
  CREATE TABLE IF NOT EXISTS runs (cardId TEXT, agent TEXT, fromStage TEXT, toStage TEXT, at TEXT);
`);

// Adds a card only if its id is new, so the same signal never creates two cards
export function addCard(card) {
  const result = db.prepare("INSERT OR IGNORE INTO cards VALUES (?, ?, ?)")
    .run(card.id, card.stage, JSON.stringify(card));
  return result.changes === 1;   // true if it was new
}

// Saves the card and writes one line in the log
export function saveStep(card, agent, fromStage) {
  db.prepare("UPDATE cards SET stage = ?, data = ? WHERE id = ?")
    .run(card.stage, JSON.stringify(card), card.id);
  db.prepare("INSERT INTO runs VALUES (?, ?, ?, ?, ?)")
    .run(card.id, agent, fromStage, card.stage, new Date().toISOString());
}

export function allCards() {
  return db.prepare("SELECT data FROM cards").all().map((row) => JSON.parse(row.data));
}
