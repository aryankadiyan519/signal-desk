# Signal Desk

A small multi-agent system for outbound sales. It finds people with a real reason to talk, checks they're worth contacting, drafts the email, and fact-checks it before a person sees it.

**It never sends anything.** You read each draft, send it yourself, and record what happened.

## Try it now, no API keys

You need Node.js 22.13 or newer.

```
git clone https://github.com/aryankadiyan519/signal-desk.git
cd signal-desk
npm install
npm run demo:page
```

Open http://localhost:3001. For a terminal version, use `npm run demo`.

The demo uses made-up companies and prewritten AI answers. The filtering, routing, rewrites and follow-up rules are the real code.

## What you do

1. **Describe who you want to reach, what you offer and how to score accounts.** Type it, or add PDF, Word, text or CSV files. With no scoring model, one is suggested.
2. **Check what GPT understood.** It turns your ICP into search filters, points out weak spots in your offer, and lists facts it found. Code confirms that each fact's quote and numbers really appear in your file, and drops the rest.
3. **Run it.** Clay finds people, and the agents drop poor fits and existing customers, then score the rest. Only accounts that reach your passing score get a work email lookup and a fact-checked draft.
4. **Open the dashboard.** Every run makes a new one, with accounts ranked by score. Click a company for its scoring, contact and email. The same results are in a Word document. If HubSpot is connected, you can also add a company to it from there.

## How it works

```mermaid
flowchart LR
  P[Your ICP and offer<br/>typed or files] --> A[Scout<br/>Clay or CSV] --> B[CRM check<br/>HubSpot]
  B --> C[Mapper]
  C --> D[Researcher<br/>company website]
  D --> S[Scorer<br/>AI picks levels, code adds points]
  S -- below the line --> X[Listed, not contacted]
  S -- passes --> N[Enricher<br/>Clay work email]
  N --> E[Writer<br/>AI]
  E --> F[Checker<br/>code, then AI]
  F -- made-up claim --> E
  F -- passes --> G[You send it]
  G --> H[Follow-ups and HubSpot notes]
```

| Agent | What it does | Uses AI? |
|---|---|---|
| Scout | Drops signals that are old, duplicated or have no link | No |
| CRM check | Skips existing customers and open opportunities | No |
| Researcher | Reads the company's homepage and skips poor fits | Yes |
| Scorer | Picks one level per criterion, with proof. Code adds up the points | Yes, but not for the maths |
| Enricher | Finds a work email, only for accounts that pass | No |
| Writer | Drafts a short email from approved facts only | Yes |
| Checker | Checks age, length and placeholders, then looks for made-up claims | Code first, then AI |
| Follow-ups | Plans the next touch, callbacks and meetings | Dates: no. Drafts: yes |

Agents never call each other. Each one updates a card, and the orchestrator reads the card's stage to decide who goes next. Progress is saved after every step, so a run can stop and resume.

## The idea behind it

If a rule can be written as an `if` statement, it's code. AI is only used for reading, writing and judging text.

An example from testing: given only the title "Senior Vice President of Sales", the writer claimed "you lead the sales team." Nobody had told it that. The checker stopped the email.

## Where it came from

This started from Arnaud Weiss's guide, [The Grok Bot Outbound Team](https://freebie-for-you.notion.site/The-Grok-Bot-Outbound-Team-7-bots-and-a-chief-of-staff-that-run-your-outbound-on-calls-LinkedIn-an-39a43f3d027245a6831aba36a6728b1d), which runs outbound with written instructions for AI bots. Reading it closely, I found places where the instructions could go wrong, and built my own version in code:

| Risk in the written instructions | What happens here |
|---|---|
| A touch could be counted more than once | The same outcome on the same day counts once |
| "Call me later" had no way back | The card returns on its callback date |
| A meeting counted as booked before a time was agreed | It needs a confirmed date |
| No second email script, and no way to record a LinkedIn accept | Both are covered |

Each of these has a test. Run them with `npm test`.

## Use it with real data

1. Copy `env.example` to a new file called `.env` and add your keys. Only OpenAI is required. On Clay's free plan, also set `CLAY_PLAN=free`.
2. Run `npm start` and open http://localhost:3001

After you send an email yourself, record what happened. These commands use the last campaign you ran:

```
node --env-file=.env record.js example.com sent   # saved to HubSpot too, if connected
node --env-file=.env today.js                     # who to follow up with today, with drafts
```

Outcomes: `sent`, `no_answer`, `call_later 2027-02-01`, `linkedin_accepted`, `yes`, `confirmed 2027-01-15`, `not_interested`.

The page only works on your own computer, because it uses your keys. Don't put it on a public server without adding a login.

## Limits

- Tested on sample data and a handful of real profiles. It has not been used to send real campaigns, so there are no reply or meeting numbers to share.
- Clay's paid filters (company size, industry, open jobs) follow Clay's documentation but haven't been run on a paid account yet.
- Your typed text and files are sent to OpenAI. Scanned PDFs can't be read.
- Each campaign keeps its own history, so two campaigns could pick the same person.
- The AI fact check is not perfectly consistent. Read every draft.
- Work email lookup uses Clay credits and follows Clay's documentation. Check your balance after the first few.
- A score is only as good as what can be found. Missing facts score nothing, so a good account can score low.
- You write the meeting time slots yourself, and that message is not checked.
- It skips weekends, not public holidays.
- You are responsible for following privacy and anti-spam laws where you and your contacts live.

Built by Aryan Kadiyan.
