import { campaign } from "./campaign.js";

// Used until someone fills in the web page. The page's answers replace these
const defaults = {
  // Which signals to look for
  signals: ["new_leader", "hiring"],

  // The person you want to talk to
  titles: ["VP Sales", "Head of Sales"],
  notTitles: ["Assistant", "Intern", "Regional"],
  countries: ["United States"],

  // The company (needs a paid Clay plan)
  clayIndustries: ["Software Development"],
  employees: { min: 20, max: 200 },
  usesTools: [],                                   // for example ["Salesforce"]. Empty means any

  // Signal 1: a new sales leader
  startedWithinMonths: 3,

  // Signal 2: the company has these jobs open (needs a paid Clay plan)
  hiringFor: ["Sales Development Representative", "Business Development Representative"],
  hiringText: "hiring SDRs",                       // how the email should say it

  // Checked again by reading the company's website
  industries: ["software", "agency or consulting"],

  // How many to fetch each time, for each signal
  perPull: 25,

  // Used only when CLAY_PLAN=free, where company filters aren't allowed
  free: { perPull: 5, profileWords: ["SaaS", "software", "B2B"] },
};

export const icp = { ...defaults, ...campaign.icp };

export const isFree = process.env.CLAY_PLAN === "free";
