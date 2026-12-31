const BASE = process.env.HUBSPOT_BASE ?? "https://api.hubapi.com";
const RECORDS = "/crm/objects/2026-09";
const FIELDS = "/crm/properties/2026-09/companies";

// Don't cold email companies already at these stages
const blockedStages = ["opportunity", "customer", "evangelist"];

async function hubspot(path, body, method = body ? "POST" : "GET") {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.HUBSPOT_KEY}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  if (response.ok) return text ? JSON.parse(text) : {};
  let message = text;
  try { message = JSON.parse(text).message ?? text; } catch { /* not JSON, keep the text */ }
  throw Object.assign(new Error(`HubSpot said ${response.status}: ${message.slice(0, 300)}`), { status: response.status });
}

const search = async (type, filters, properties) =>
  (await hubspot(`${RECORDS}/${type}/search`, { filterGroups: [{ filters: Object.entries(filters).map(([propertyName, value]) => ({ propertyName, operator: "EQ", value })) }], properties, limit: 1 })).results[0] ?? null;

export const findCompany = (domain) => search("companies", { domain }, ["name", "domain", "lifecyclestage"]);

// The agent: decides if we're allowed to contact this company
export async function crm(card) {
  if (!process.env.HUBSPOT_KEY) return { ...card, crmStatus: "not checked", stage: "CLEARED" };

  const company = await findCompany(card.domain);
  if (!company) return { ...card, crmStatus: "new company", stage: "CLEARED" };

  const stage = company.properties.lifecyclestage ?? "no stage";
  if (blockedStages.includes(stage)) {
    return { ...card, crmStatus: stage, stage: "SKIPPED", heldReason: `already in HubSpot as ${stage}` };
  }
  return { ...card, crmStatus: stage, hubspotCompanyId: company.id, stage: "CLEARED" };
}

// Made-up companies use .example, a web ending nobody can own
export const isSample = (card) => card.domain.endsWith(".example");

const link = (id, type) => ({ to: { id }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: type }] });

// Uses the saved id first, because HubSpot's search can take a moment to show new records
async function currentCompany(card) {
  if (card.hubspotCompanyId) {
    try {
      return await hubspot(`${RECORDS}/companies/${card.hubspotCompanyId}?properties=name,domain,lifecyclestage`);
    } catch (error) {
      if (error.status !== 404) throw error;                 // 404 = someone deleted it in HubSpot
      delete card.hubspotCompanyId;
      delete card.hubspotContactId;
    }
  }
  return findCompany(card.domain);
}

const createCompany = (card, extra = {}) =>
  hubspot(`${RECORDS}/companies`, { properties: { name: isSample(card) ? `${card.company} (sample)` : card.company, domain: card.domain, lifecyclestage: "lead", ...extra } });

// Finds this person by email, or by full name at the same company. Creates them if they're not there
async function saveContact(card) {
  if (card.hubspotContactId || !card.contact) return;
  const [firstname, ...rest] = card.contact.split(",")[0].trim().split(/\s+/);
  const lastname = rest.join(" ");
  const title = card.title ?? card.buyer?.match(/^(.*) \(the person/)?.[1];      // never save a guessed title
  const details = { ...(card.email ? { email: card.email } : {}), ...(title ? { jobtitle: title } : {}) };
  const seen = ["email", "jobtitle"];

  let person = card.email ? await search("contacts", { email: card.email }, seen) : null;
  if (!person && lastname) person = await search("contacts", { "associations.company": card.hubspotCompanyId, firstname, lastname }, seen);

  if (!person) {
    const create = (properties) => hubspot(`${RECORDS}/contacts`, { properties, associations: [link(card.hubspotCompanyId, 279)] });   // 279 = person to company
    try {
      person = await create({ firstname, lastname, ...details }).catch((error) => {
        // HubSpot may refuse a made-up email address. Save the sample person without it
        if (!isSample(card) || !details.email || error.status !== 400 || !/email/i.test(error.message)) throw error;
        const { email, ...rest } = details;
        return create({ firstname, lastname, ...rest });
      });
      card.hubspotContactId = person.id;
      return;
    } catch (error) {
      const id = error.status === 409 && error.message.match(/Existing ID: (\d+)/)?.[1];     // that email is already in HubSpot
      if (!id) throw error;
      person = await hubspot(`${RECORDS}/contacts/${id}?properties=${seen}`);
    }
  }

  // Already there: fill in blanks only, and make sure they're linked to the company
  const blanks = Object.fromEntries(Object.entries(details).filter(([name]) => !person.properties[name]));
  if (Object.keys(blanks).length) await hubspot(`${RECORDS}/contacts/${person.id}`, { properties: blanks }, "PATCH");
  await hubspot(`${RECORDS}/contacts/${person.id}/associations/default/companies/${card.hubspotCompanyId}`, undefined, "PUT");
  card.hubspotContactId = person.id;
}

async function saveNote(card, text) {
  const associations = [link(card.hubspotCompanyId, 190)];                             // 190 = note to company
  if (card.hubspotContactId) associations.push(link(card.hubspotContactId, 202));      // 202 = note to person
  await hubspot(`${RECORDS}/notes`, { properties: { hs_timestamp: new Date().toISOString(), hs_note_body: text }, associations });
}

// Saves waiting outcome notes to HubSpot. Creates the company and person the first time only
export async function syncNotes(card) {
  if (!process.env.HUBSPOT_KEY || isSample(card)) return "HubSpot: not used";
  card.hubspotCompanyId = ((await currentCompany(card)) ?? (await createCompany(card))).id;
  await saveContact(card);

  let saved = 0;
  while (card.pendingNotes?.length) {
    await saveNote(card, card.pendingNotes[0]);
    card.pendingNotes = card.pendingNotes.slice(1);         // only removed once HubSpot has it
    saved++;
  }
  return `HubSpot: ${saved} note(s) saved`;
}

// ---- Adding accounts from the dashboard ----

// Only accounts that passed get a draft. Sample companies can be added too, and are labeled as samples
export const isLead = (card) => Boolean(card.draft) && !card.doNotContact && !["BELOW", "SKIPPED", "CLOSED"].includes(card.stage);

const fields = [
  { name: "signal_desk_score", label: "Signal Desk score", type: "number", fieldType: "number" },
  { name: "signal_desk_signal", label: "Signal Desk signal", type: "string", fieldType: "text" },
];

// Makes the two company fields the first time
export async function makeFields() {
  for (const field of fields) {
    try {
      await hubspot(`${FIELDS}/${field.name}`).catch((error) => {
        if (error.status !== 404) throw error;
        return hubspot(FIELDS, { ...field, groupName: "companyinformation", description: "Added by Signal Desk" });
      });
    } catch (error) {
      if (error.status === 403) throw new Error("Your HubSpot key can't add fields yet. In HubSpot, add crm.schemas.companies.read and crm.schemas.companies.write to the key, then try again.");
      throw error;
    }
  }
}

const safe = (value) => String(value ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function leadNote(card) {
  const lines = [`<strong>Added by Signal Desk</strong>`];
  if (isSample(card)) lines.push("Sample data. This company and person are made up.");
  if (card.score != null) lines.push(`Score: ${card.score} of ${card.maxScore}`);
  lines.push(`Why now: ${safe(card.signal)}, ${safe(card.signalDate)}`);
  if (card.signalLink) lines.push(`Source: ${safe(card.signalLink)}`);
  if (card.contactLink) lines.push(`LinkedIn: ${safe(card.contactLink)}`);
  if (card.matrix?.length) {
    lines.push("", "<strong>How it scored</strong>");
    for (const m of card.matrix) lines.push(`${safe(m.name)}: ${m.max ? `${m.points} of ${m.max}` : m.points} (${safe(m.level)})`);
  }
  const label = card.stage === "READY" ? "Draft email, not sent" : card.stage === "HELD" ? "Draft email, not sent. Needs an edit first" : "Email draft";
  lines.push("", `<strong>${label}</strong>`, safe(card.subject), "", safe(card.draft).replace(/\n/g, "<br>"));
  return lines.join("<br>");
}

async function companyLink(company) {
  if (/^https:\/\/[\w.-]+\.hubspot\.com\//.test(company.url ?? "")) return company.url;
  try {
    const { uiDomain, portalId } = await hubspot("/account-info/2026-09/details");
    return uiDomain && portalId ? `https://${uiDomain}/contacts/${portalId}/record/0-2/${company.id}` : null;
  } catch {
    return null;                                             // the link is nice to have. The lead is saved either way
  }
}

// Adds one account: company, person, then a note. save() runs after each step, so a retry never repeats one
export async function addLead(card, save) {
  if (!isLead(card)) throw new Error("This account didn't pass, so it wasn't added");
  if (card.hubspotAddedAt) return card;

  const values = { signal_desk_signal: card.signal, ...(card.score != null ? { signal_desk_score: card.score } : {}) };
  let company = await currentCompany(card);
  const stage = company?.properties?.lifecyclestage;
  if (blockedStages.includes(stage)) throw new Error(`Already in HubSpot as ${stage}, so nothing was changed`);

  if (company) await hubspot(`${RECORDS}/companies/${company.id}`, { properties: values }, "PATCH");    // name and stage stay as they are
  else company = await createCompany(card, values);
  card.hubspotCompanyId = company.id;
  save(card);

  await saveContact(card);
  save(card);

  await saveNote(card, leadNote(card));
  card.hubspotAddedAt = new Date().toISOString();
  save(card);

  card.hubspotLink = await companyLink(company);
  save(card);
  return card;
}
