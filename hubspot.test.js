import { createServer } from "node:http";
import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";

// A small stand-in for HubSpot, so the tests never touch a real account
let companies, contacts, notes, fields, links, failNote, refuseEmail, nextId;
const server = createServer((request, response) => {
  let raw = "";
  request.on("data", (d) => (raw += d)).on("end", () => {
    const body = raw ? JSON.parse(raw) : {};
    const [path] = request.url.split("?");
    const reply = (code, data) => { response.statusCode = code; response.end(JSON.stringify(data)); };
    if (path.startsWith("/account-info")) return reply(200, { uiDomain: "app.hubspot.com", portalId: 7 });
    if (path.startsWith("/crm/properties")) {
      if (request.method === "POST") { fields.push(body.name); return reply(201, body); }
      return fields.includes(path.split("/").at(-1)) ? reply(200, {}) : reply(404, { message: "missing" });
    }
    const [type, id, action, , , companyId] = path.split("2026-09/")[1].split("/");
    const list = { companies, contacts, notes }[type];
    if (id === "search") {
      const filters = body.filterGroups[0].filters;
      return reply(200, { results: list.filter((r) => filters.every((f) => (f.propertyName === "associations.company" ? links.some((l) => l[0] === r.id && l[1] === f.value) : r.properties[f.propertyName] === f.value))) });
    }
    if (action === "associations") { links.push([id, companyId]); return reply(200, {}); }
    if (request.method === "POST") {
      if (type === "notes" && failNote) { failNote = false; return reply(500, { message: "try later" }); }
      if (type === "contacts" && refuseEmail && body.properties.email) return reply(400, { message: "Property values were not valid: INVALID_EMAIL" });
      const record = { id: String(nextId++), properties: body.properties, associations: body.associations };
      if (type === "contacts") links.push([record.id, body.associations[0].to.id]);
      list.push(record);
      return reply(201, record);
    }
    const record = list.find((r) => r.id === id);
    if (!record) return reply(404, { message: "gone" });
    if (request.method === "PATCH") Object.assign(record.properties, body.properties);
    return reply(200, record);
  });
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
process.env.HUBSPOT_BASE = `http://127.0.0.1:${server.address().port}`;
process.env.HUBSPOT_KEY = "test";
const { addLead, isLead, leadNote, makeFields, syncNotes } = await import("./hubspot.js");
after(() => server.close());
beforeEach(() => { companies = []; contacts = []; notes = []; fields = []; links = []; failNote = false; refuseEmail = false; nextId = 1; });

const card = (extra) => ({ id: "a", company: "Acme", domain: "acme.test", contact: "Ann Lee", title: "VP Sales", email: "ann@acme.test", signal: "hiring", signalDate: "2026-12-01", score: 80, maxScore: 100, stage: "READY", subject: "Hi", draft: "Hello", ...extra });
const save = () => {};

test("a new account becomes a linked company, person and note", async () => {
  const added = await addLead(card(), save);
  assert.deepEqual(companies[0].properties, { name: "Acme", domain: "acme.test", lifecyclestage: "lead", signal_desk_signal: "hiring", signal_desk_score: 80 });
  assert.equal(contacts[0].properties.email, "ann@acme.test");
  assert.deepEqual(links, [[contacts[0].id, companies[0].id]]);
  assert.equal(notes[0].associations.length, 2);
  assert.equal(added.hubspotLink, `https://app.hubspot.com/contacts/7/record/0-2/${companies[0].id}`);
});

test("adding twice changes nothing the second time", async () => {
  const added = await addLead(card(), save);
  await addLead(added, save);
  assert.deepEqual([companies.length, contacts.length, notes.length], [1, 1, 1]);
});

test("an existing company and person are reused, and keep their details", async () => {
  companies.push({ id: "c1", properties: { name: "Acme Inc", domain: "acme.test", lifecyclestage: "salesqualifiedlead" } });
  contacts.push({ id: "p1", properties: { firstname: "Ann", lastname: "Lee", jobtitle: "Chief Revenue Officer" } });
  links.push(["p1", "c1"]);
  await addLead(card(), save);
  assert.deepEqual([companies.length, contacts.length], [1, 1]);
  assert.equal(companies[0].properties.name, "Acme Inc");
  assert.equal(companies[0].properties.lifecyclestage, "salesqualifiedlead");
  assert.equal(companies[0].properties.signal_desk_score, 80);
  assert.equal(contacts[0].properties.jobtitle, "Chief Revenue Officer");
  assert.equal(contacts[0].properties.email, "ann@acme.test");      // it was blank
});

test("customers are refused and left alone", async () => {
  companies.push({ id: "c1", properties: { name: "Acme", domain: "acme.test", lifecyclestage: "customer" } });
  await assert.rejects(addLead(card(), save), /customer/);
  assert.deepEqual([contacts.length, notes.length, companies[0].properties.signal_desk_score], [0, 0, undefined]);
});

test("a retry after a failure carries on without duplicates", async () => {
  failNote = true;
  const mine = card();
  await assert.rejects(addLead(mine, save), /500/);
  await addLead(mine, save);
  assert.deepEqual([companies.length, contacts.length, notes.length], [1, 1, 1]);
});

test("outcomes recorded later go on the same records", async () => {
  const added = await addLead(card(), save);
  added.pendingNotes = ["sent"];
  await syncNotes(added);
  assert.deepEqual([companies.length, contacts.length, notes.length], [1, 1, 2]);
});

test("only accounts that passed can be added", () => {
  assert.equal(isLead(card()), true);
  for (const extra of [{ stage: "BELOW" }, { stage: "SKIPPED" }, { draft: undefined }, { doNotContact: true }]) assert.equal(isLead(card(extra)), false);
});

test("the two fields are only created once", async () => {
  await makeFields();
  await makeFields();
  assert.deepEqual(fields, ["signal_desk_score", "signal_desk_signal"]);
});

test("the note says the draft wasn't sent, and can't smuggle in HTML", () => {
  const note = leadNote(card({ signal: "<img src=x>" }));
  assert.match(note, /not sent/);
  assert.doesNotMatch(note, /<img/);
});

test("sample companies are added, and clearly labeled", async () => {
  const mine = card({ domain: "acme.example", email: "ann@acme.example" });
  assert.equal(isLead(mine), true);
  await addLead(mine, save);
  assert.equal(companies[0].properties.name, "Acme (sample)");
  assert.equal(contacts[0].properties.email, "ann@acme.example");
  assert.match(notes[0].properties.hs_note_body, /made up/);
});

test("a sample person is saved without their email if HubSpot refuses it", async () => {
  refuseEmail = true;
  await addLead(card({ domain: "acme.example", email: "ann@acme.example" }), save);
  assert.deepEqual([companies.length, contacts.length, notes.length], [1, 1, 1]);
  assert.equal(contacts[0].properties.email, undefined);
});

test("a real person's refused email is still reported, not hidden", async () => {
  refuseEmail = true;
  await assert.rejects(addLead(card(), save), /INVALID_EMAIL/);
});
