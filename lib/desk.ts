// The desk's data: clients, calls, deals and notes, built by applying events to the starting data.
// The browser and the server run the same code, so the server can rebuild exactly what the browser shows
// from a list of event ids, without trusting any data sent from the browser.

import { BASE_CALLS, BASE_DEALS, BASE_NOTES, CLIENTS, PENDING_EVENTS, type Call, type Client, type Deal, type DealStage, type DeskEvent, type Note } from "./data.ts";

export interface StageChange {
  eventId: string;
  dealId: string;
  from: DealStage;
  to: DealStage;
  at: string;
}

export interface DeskState {
  clients: Client[];
  calls: Call[];
  deals: Deal[];
  notes: Note[];
  stageChanges: StageChange[];
  appliedEventIds: string[];
}

export const initialState: DeskState = {
  clients: CLIENTS,
  calls: BASE_CALLS,
  deals: BASE_DEALS,
  notes: BASE_NOTES,
  stageChanges: [],
  appliedEventIds: [],
};

export function applyEvent(s: DeskState, e: DeskEvent): DeskState {
  if (s.appliedEventIds.includes(e.id)) return s;
  const appliedEventIds = [...s.appliedEventIds, e.id];
  switch (e.type) {
    case "call.ended":
      return { ...s, calls: [...s.calls, e.call], appliedEventIds };
    case "note.created":
      return { ...s, notes: [...s.notes, e.note], appliedEventIds };
    case "deal.stage_changed":
      return {
        ...s,
        deals: s.deals.map((d) => (d.id === e.dealId ? { ...d, stage: e.to } : d)),
        stageChanges: [...s.stageChanges, { eventId: e.id, dealId: e.dealId, from: e.from, to: e.to, at: e.occurredAt }],
        appliedEventIds,
      };
  }
}

const EVENTS_BY_ID = new Map(PENDING_EVENTS.map((e) => [e.id, e]));

export const isKnownEventIds = (ids: unknown): ids is string[] =>
  Array.isArray(ids) && ids.length <= PENDING_EVENTS.length && ids.every((id) => typeof id === "string" && EVENTS_BY_ID.has(id));

export const buildState = (eventIds: string[]): DeskState => eventIds.reduce((s, id) => applyEvent(s, EVENTS_BY_ID.get(id)!), initialState);

export const eventById = (id: string) => EVENTS_BY_ID.get(id);

export type TimelineEntry =
  | { kind: "call"; date: string; call: Call }
  | { kind: "note"; date: string; note: Note }
  | { kind: "deal"; date: string; change: StageChange; deal: Deal };

export function clientTimeline(s: DeskState, clientId: string): TimelineEntry[] {
  const entries: TimelineEntry[] = [
    ...s.calls.filter((c) => c.clientId === clientId).map((call) => ({ kind: "call" as const, date: call.date, call })),
    ...s.notes.filter((n) => n.clientId === clientId).map((note) => ({ kind: "note" as const, date: note.date, note })),
    ...s.stageChanges
      .map((change) => ({ change, deal: s.deals.find((d) => d.id === change.dealId)! }))
      .filter(({ deal }) => deal.clientId === clientId)
      .map(({ change, deal }) => ({ kind: "deal" as const, date: change.at.slice(0, 10), change, deal })),
  ];
  // Newest first; on the same day, deal changes before calls before notes.
  const order = { deal: 0, call: 1, note: 2 };
  return entries.sort((a, b) => b.date.localeCompare(a.date) || order[a.kind] - order[b.kind]);
}
