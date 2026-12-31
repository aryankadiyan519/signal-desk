import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { AlignmentType, BorderStyle, Document, HeadingLevel, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { campaign } from "./campaign.js";
import { offer } from "./facts.js";
import { isLead } from "./hubspot.js";
import { scoring } from "./scoring.js";

const labels = { READY: "Email ready", HELD: "Email needs your edit", BELOW: "Below the line", SKIPPED: "Not a match" };

export function rank(cards) {
  const keep = (card) => ({ id: card.id, canAdd: isLead(card), ...forReport(card) });
  const forReport = ({ company, domain, contact, title, buyer, contactLink, email, signal, signalDate, signalLink, industry, aboutCompany, score, maxScore, matrix, stage, heldReason, subject, draft }) =>
    ({ company, domain, contact, title: title ?? buyer?.replace(/ \(the person.*/, ""), contactLink, email, signal, signalDate, signalLink, industry, aboutCompany, score, maxScore, matrix, stage, status: labels[stage] ?? "Stopped early", heldReason, subject, draft });
  return cards.map(keep).sort((a, b) => (b.score ?? -999) - (a.score ?? -999) || a.company.localeCompare(b.company));
}

const NAVY = "13264A";
const cell = (text, { bold = false, fill, width, right = false } = {}) => new TableCell({
  width: { size: width, type: WidthType.DXA },
  margins: { top: 80, bottom: 80, left: 110, right: 110 },
  shading: fill ? { type: ShadingType.CLEAR, fill, color: "auto" } : undefined,
  children: [new Paragraph({ alignment: right ? AlignmentType.RIGHT : AlignmentType.LEFT, children: [new TextRun({ text: String(text ?? ""), bold, color: fill === NAVY ? "FFFFFF" : undefined })] })],
});
function table(widths, head, rows, rightColumns = []) {
  const line = { style: BorderStyle.SINGLE, size: 4, color: "C3D0E4" };
  const make = (values, options = {}) => new TableRow({ tableHeader: options.head, cantSplit: true, children: values.map((v, i) => cell(v, { width: widths[i], right: rightColumns.includes(i), bold: options.head, fill: options.head ? NAVY : undefined })) });
  return new Table({ width: { size: widths.reduce((a, b) => a + b), type: WidthType.DXA }, columnWidths: widths, borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line }, rows: [make(head, { head: true }), ...rows.map((r) => make(r))] });
}
const text = (value, options = {}) => new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: value, ...options })] });
const field = (name, value) => new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: `${name}: `, bold: true }), new TextRun(String(value))] });

export function buildDocument(accounts, date) {
  const scored = accounts.filter((a) => a.score != null);
  const children = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun("Account results")] }),
    text(`${date}. Offer: ${offer}`),
    ...(scoring ? [text(`${scored.filter((a) => a.score >= scoring.minScore).length} of ${scored.length} scored accounts reached the ${scoring.minScore} points needed, out of ${scoring.max}.`)] : []),
    table([700, 2900, 1000, 1900, 2860], ["Rank", "Company", "Score", "Status", "Contact"], accounts.map((a, i) => [a.score == null ? "" : i + 1, a.company, a.score ?? "", a.status, [a.contact, a.title].filter(Boolean).join(", ")]), [0, 2]),
  ];
  for (const a of accounts) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 420, after: 100 }, keepNext: true, children: [new TextRun(a.score == null ? a.company : `${a.company}, ${a.score} of ${a.maxScore}`)] }));
    children.push(field("Status", a.heldReason ? `${a.status} (${a.heldReason})` : a.status));
    if (a.aboutCompany) children.push(field("What it does", a.aboutCompany));
    children.push(field("Signal", `${a.signal}, ${a.signalDate}`));
    if (a.contact || a.title) children.push(field("Contact", [a.contact, a.title, a.email, a.contactLink].filter(Boolean).join(", ")));
    if (a.matrix) children.push(new Paragraph({ spacing: { before: 120 } }), table([2500, 2600, 1100, 3160], ["Scored on", "Result", "Points", "Based on"], a.matrix.map((m) => [m.name, m.level, m.max ? `${m.points} of ${m.max}` : m.points, m.evidence ?? "Nothing found"]), [2]));
    if (a.draft) children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 200, after: 80 }, keepNext: true, children: [new TextRun(a.stage === "READY" ? "Email" : "Email, not approved")] }), text(a.subject, { bold: true }), text(a.draft));
  }
  return Packer.toBuffer(new Document({
    creator: "Signal Desk", title: "Account results",
    styles: { default: { document: { run: { font: "Calibri", size: 22 } }, title: { run: { font: "Calibri", size: 48, bold: true, color: NAVY } }, heading1: { run: { font: "Calibri", size: 30, bold: true, color: NAVY } }, heading2: { run: { font: "Calibri", size: 24, bold: true, color: NAVY } } } },
    sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } }, children }],
  }));
}

// Makes a new dashboard and document for every run, in their own folder
export async function saveReport(cards, found) {
  const now = new Date();
  const id = now.toISOString().slice(0, 19).replace(/[T:]/g, "-");
  const date = now.toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" });
  const accounts = rank(cards);
  const data = JSON.stringify({ date, offer, scoring, accounts, found, campaignId: campaign.id ?? "" }).replace(/</g, "\\u003c");

  mkdirSync(`runs/${id}`, { recursive: true });
  writeFileSync(`runs/${id}/dashboard.html`, readFileSync("dashboard-template.html", "utf8").replace('"DATA_GOES_HERE"', () => data));
  writeFileSync(`runs/${id}/results.docx`, await buildDocument(accounts, date));
  return id;
}
