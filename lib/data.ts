// Sample data for an invented property-investment advice firm. Every person, call and figure is made up.

export type DealStage = "Researching" | "Shortlisted" | "Offer made" | "Under contract" | "Settled" | "Withdrawn";

export interface Line {
  /** Stable id used for citations, e.g. "c101.3" = call c101, line 3. */
  id: string;
  speaker: "Adviser" | "Client";
  text: string;
}

export interface Call {
  id: string;
  clientId: string;
  date: string; // YYYY-MM-DD
  title: string;
  minutes: number;
  lines: Line[];
}

export interface Deal {
  id: string;
  clientId: string;
  property: string;
  priceAud: number;
  stage: DealStage;
}

export interface Note {
  id: string;
  clientId: string;
  date: string;
  text: string;
}

export interface Client {
  id: string;
  name: string;
  city: string;
  goal: string;
  adviser: string;
}

export type DeskEvent =
  | { id: string; type: "call.ended"; clientId: string; occurredAt: string; call: Call }
  | { id: string; type: "deal.stage_changed"; clientId: string; occurredAt: string; dealId: string; from: DealStage; to: DealStage }
  | { id: string; type: "note.created"; clientId: string; occurredAt: string; note: Note };

const lines = (callId: string, items: [Line["speaker"], string][]): Line[] =>
  items.map(([speaker, text], i) => ({ id: `${callId}.${i + 1}`, speaker, text }));

export const CLIENTS: Client[] = [
  { id: "priya", name: "Priya Nair", city: "Parramatta, NSW", goal: "First investment property, long-term growth", adviser: "Jordan Wells" },
  { id: "tom", name: "Tom Whitlock", city: "Geelong, VIC", goal: "Second property for rental income", adviser: "Jordan Wells" },
  { id: "mei", name: "Mei Chen", city: "Chatswood, NSW", goal: "Buy an apartment to rent out, then move in later", adviser: "Ana Ruiz" },
  { id: "daniel", name: "Daniel Okafor", city: "Brisbane, QLD", goal: "Grow a portfolio to three properties in five years", adviser: "Ana Ruiz" },
  { id: "sarah", name: "Sarah Lindqvist", city: "Perth, WA", goal: "Retirement income from one well-chosen property", adviser: "Jordan Wells" },
  { id: "arjun", name: "Arjun Mehta", city: "Adelaide, SA", goal: "Use equity from his home to buy an investment house", adviser: "Ana Ruiz" },
];

export const BASE_CALLS: Call[] = [
  {
    id: "c101",
    clientId: "priya",
    date: "2026-11-24",
    title: "Discovery call",
    minutes: 32,
    lines: lines("c101", [
      ["Adviser", "What made you start looking at investing now?"],
      ["Client", "My lease is stable and I've saved for four years, so I want my money working for me."],
      ["Client", "My budget is about $650,000 and my broker says I can borrow up to $560,000."],
      ["Client", "I'd prefer a townhouse within an hour of Parramatta, close to a train line."],
      ["Adviser", "Any concerns we should plan around?"],
      ["Client", "Interest rates worry me. I want repayments under $3,200 a month."],
    ]),
  },
  {
    id: "c102",
    clientId: "tom",
    date: "2026-11-27",
    title: "Strategy call",
    minutes: 41,
    lines: lines("c102", [
      ["Client", "I already own a house in Geelong with about $310,000 of equity."],
      ["Client", "I want rental income first. A gross yield of at least 5 percent would suit me."],
      ["Adviser", "Regional towns can reach that. Are you open to buying outside Victoria?"],
      ["Client", "Yes, Queensland is fine, but I want a building inspection before any offer."],
      ["Client", "My budget is $480,000 to $520,000."],
    ]),
  },
  {
    id: "c103",
    clientId: "mei",
    date: "2026-12-01",
    title: "Discovery call",
    minutes: 27,
    lines: lines("c103", [
      ["Client", "I want a two-bedroom apartment I can rent out for three years and then live in."],
      ["Client", "I'm looking at Chatswood or Epping, with a budget up to $900,000."],
      ["Adviser", "Strata fees matter a lot for apartments. What's your limit?"],
      ["Client", "I'd rather keep strata under $1,500 a quarter."],
      ["Client", "I'm avoiding buildings with known cladding or defect issues."],
    ]),
  },
  {
    id: "c104",
    clientId: "daniel",
    date: "2026-11-19",
    title: "Portfolio planning",
    minutes: 45,
    lines: lines("c104", [
      ["Client", "I own one unit in Brisbane and want three properties within five years."],
      ["Client", "Next purchase budget is $550,000, and I'd like to buy by March."],
      ["Adviser", "Have you thought about spreading across different cities?"],
      ["Client", "Yes, I'd consider Adelaide or regional Queensland to spread the risk."],
      ["Client", "I don't want to pay more than $2,600 a month across both loans after rent."],
    ]),
  },
  {
    id: "c105",
    clientId: "sarah",
    date: "2026-11-30",
    title: "Discovery call",
    minutes: 30,
    lines: lines("c105", [
      ["Client", "I retire in about six years and want steady rent with little upkeep."],
      ["Client", "I can pay $420,000 in cash without a loan."],
      ["Client", "I'd like a newer house, ideally built after 2015, so maintenance stays low."],
      ["Adviser", "Would you use a property manager?"],
      ["Client", "Yes, definitely. I don't want tenant calls myself."],
    ]),
  },
  {
    id: "c106",
    clientId: "arjun",
    date: "2026-12-03",
    title: "Equity review",
    minutes: 36,
    lines: lines("c106", [
      ["Client", "My home in Adelaide is worth about $820,000 and I owe $390,000."],
      ["Adviser", "Banks usually let you use equity up to 80 percent of the value."],
      ["Client", "Then I'd use that equity as the deposit for a house under $600,000."],
      ["Client", "I want a house with land, not a unit, in a suburb with good schools."],
    ]),
  },
];

export const BASE_DEALS: Deal[] = [
  { id: "d201", clientId: "priya", property: "3-bed townhouse, Westmead (invented listing)", priceAud: 640_000, stage: "Shortlisted" },
  { id: "d202", clientId: "tom", property: "3-bed house, Toowoomba (invented listing)", priceAud: 495_000, stage: "Offer made" },
  { id: "d203", clientId: "mei", property: "2-bed apartment, Epping (invented listing)", priceAud: 870_000, stage: "Researching" },
  { id: "d204", clientId: "daniel", property: "3-bed house, Elizabeth Park (invented listing)", priceAud: 535_000, stage: "Shortlisted" },
  { id: "d205", clientId: "sarah", property: "4-bed house, Baldivis (invented listing)", priceAud: 415_000, stage: "Under contract" },
  { id: "d206", clientId: "arjun", property: "3-bed house, Golden Grove (invented listing)", priceAud: 585_000, stage: "Researching" },
];

export const BASE_NOTES: Note[] = [
  { id: "n301", clientId: "priya", date: "2026-11-25", text: "Sent the borrowing checklist. Waiting on payslips." },
  { id: "n302", clientId: "sarah", date: "2026-12-02", text: "Building and pest inspection booked for 9 December." },
];

/** Events the sample phone system and CRM can still send. The webhook inbox delivers these one by one. */
export const PENDING_EVENTS: DeskEvent[] = [
  {
    id: "evt_7001",
    type: "call.ended",
    clientId: "priya",
    occurredAt: "2026-12-15T09:40:00+11:00",
    call: {
      id: "c107",
      clientId: "priya",
      date: "2026-12-15",
      title: "Follow-up on Westmead townhouse",
      minutes: 18,
      lines: lines("c107", [
        ["Client", "The broker came back. I'm approved to borrow $575,000 now."],
        ["Client", "I liked the Westmead townhouse, but the strata report mentions a roof repair."],
        ["Adviser", "We can ask the agent for the quote and the sinking fund balance."],
        ["Client", "Please do. If the repair is paid for, I'm happy to offer $625,000."],
      ]),
    },
  },
  { id: "evt_7002", type: "deal.stage_changed", clientId: "tom", occurredAt: "2026-12-15T11:05:00+11:00", dealId: "d202", from: "Offer made", to: "Under contract" },
  {
    id: "evt_7003",
    type: "call.ended",
    clientId: "mei",
    occurredAt: "2026-12-16T10:15:00+11:00",
    call: {
      id: "c108",
      clientId: "mei",
      date: "2026-12-16",
      title: "Strata report review",
      minutes: 22,
      lines: lines("c108", [
        ["Adviser", "The Epping building's strata fees are $1,380 a quarter."],
        ["Client", "That's within my limit. Did the report mention any defects?"],
        ["Adviser", "No cladding issues. There's a lift upgrade planned for 2028."],
        ["Client", "Okay. I'd like to inspect it this Saturday."],
      ]),
    },
  },
  { id: "evt_7004", type: "note.created", clientId: "daniel", occurredAt: "2026-12-16T14:30:00+11:00", note: { id: "n303", clientId: "daniel", date: "2026-12-16", text: "Pre-approval renewed until 30 April. Rental appraisal for Elizabeth Park: $560 a week." } },
  { id: "evt_7005", type: "deal.stage_changed", clientId: "priya", occurredAt: "2026-12-16T16:00:00+11:00", dealId: "d201", from: "Shortlisted", to: "Offer made" },
  {
    id: "evt_7006",
    type: "call.ended",
    clientId: "arjun",
    occurredAt: "2026-12-17T09:10:00+11:00",
    call: {
      id: "c109",
      clientId: "arjun",
      date: "2026-12-17",
      title: "Bank valuation result",
      minutes: 15,
      lines: lines("c109", [
        ["Client", "The bank valued my home at $795,000, a bit lower than I hoped."],
        ["Adviser", "That gives you about $246,000 of usable equity at 80 percent."],
        ["Client", "Then I'll keep the budget at $560,000 to be safe."],
      ]),
    },
  },
];

/** Suggested questions per client. Each one about calls is answered by that client's starting calls (tested). */
export const SUGGESTED_QUESTIONS: Record<string, string[]> = {
  priya: ["What budget did she mention?", "What monthly repayment does she want?", "What stage is her deal at?"],
  tom: ["How much equity does he have?", "What rental yield does he want?", "What stage is his deal at?"],
  mei: ["What strata fees will she accept?", "Which suburbs is she looking at?", "What stage is her deal at?"],
  daniel: ["When does he want to buy?", "Which cities would he consider?", "What stage is his deal at?"],
  sarah: ["How will she pay for the property?", "Will she use a property manager?", "What stage is her deal at?"],
  arjun: ["How much is his home worth?", "What kind of property does he want?", "What stage is his deal at?"],
};
