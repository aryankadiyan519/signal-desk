const toDate = (day) => new Date(`${day}T00:00:00Z`);
const toDay = (date) => date.toISOString().slice(0, 10);

export function addDays(day, n) {
  const d = toDate(day);
  d.setUTCDate(d.getUTCDate() + n);
  return toDay(d);
}

export function addWorkingDays(day, n) {
  while (n > 0) {
    day = addDays(day, 1);
    const weekday = toDate(day).getUTCDay();
    if (weekday !== 0 && weekday !== 6) n--;   // skip Sunday (0) and Saturday (6)
  }
  return day;
}

// Day 1 is the first touch. "after" counts working days from it.
const plan = [
  { after: 0, touch: () => "email 1" },
  { after: 2, touch: (c) => (c.linkedinAccepted ? "linkedin message" : "email 2") },
  { after: 5, touch: () => "call" },
  { after: 8, touch: () => "last email" },
];

function planNextTouch(card, day) {
  const firstTouchDate = card.firstTouchDate ?? day;
  const touchesDone = (card.touchesDone ?? 0) + 1;
  const next = plan[touchesDone];
  const base = { ...card, firstTouchDate, touchesDone };

  if (!next) return { ...base, stage: "CLOSED", nextTouch: null, nextTouchDate: null };

  const planned = addWorkingDays(firstTouchDate, next.after);
  const earliest = addWorkingDays(day, 1);     // if you're running late, never pile up touches
  return { ...base, stage: "IN_SEQUENCE", nextTouch: next.touch(card), nextTouchDate: planned > earliest ? planned : earliest };
}

const outcomes = {
  sent: (c, day) => (c.stage === "BOOKING" ? c : planNextTouch(c, day)),
  no_answer: (c, day) => (c.stage === "BOOKING" ? c : planNextTouch(c, day)),
  call_later: (c, day, extra) => ({ ...c, stage: "PAUSED", nextTouch: "callback", nextTouchDate: extra ?? addDays(day, 60) }),
  yes: (c, day) => ({ ...c, stage: "BOOKING", nextTouch: "send two time slots", nextTouchDate: day }),
  confirmed: (c, day, extra) => {
    if (!extra) throw new Error("Add the meeting date. A yes is not a booked meeting.");
    return { ...c, stage: "BOOKED", meetingDate: extra, nextTouch: null, nextTouchDate: null };
  },
  linkedin_accepted: (c) => ({ ...c, linkedinAccepted: true, nextTouch: c.nextTouch === "email 2" ? "linkedin message" : c.nextTouch }),
  not_interested: (c) => ({ ...c, stage: "CLOSED", doNotContact: true, nextTouch: null, nextTouchDate: null }),
};

const canRecord = ["READY", "IN_SEQUENCE", "PAUSED", "BOOKING"];

export function recordOutcome(card, outcome, day, extra) {
  if (!Object.hasOwn(outcomes, outcome)) throw new Error(`Unknown outcome. Use: ${Object.keys(outcomes).join(", ")}`);
  if (extra && !/^\d{4}-\d{2}-\d{2}$/.test(extra)) throw new Error("Write dates like 2027-01-15");

  const log = card.log ?? [];
  const entry = `${day} ${outcome}`;
  if (log.includes(entry)) return card;        // already recorded, change nothing
  if (!canRecord.includes(card.stage)) throw new Error(`Can't record an outcome on a ${card.stage} card`);

  return { ...outcomes[outcome](card, day, extra), log: [...log, entry] };
}

// Brings a paused card back on its callback date, with a fresh sequence
export function reopen(card, day) {
  if (card.stage !== "PAUSED" || card.nextTouchDate > day) return card;
  return { ...card, stage: "READY", firstTouchDate: null, touchesDone: 0 };
}
