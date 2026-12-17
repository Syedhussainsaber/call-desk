// The demo's pretend phone system and CRM: sends the sample events into the inbox and decides
// whether each processing attempt fails (to show retries). Pure, so the tests drive the clock.

import { PENDING_EVENTS, type DeskEvent } from "./data.ts";
import { attemptResult, dueItems, emptyInbox, receive, replay, type InboxState, type Verification } from "./webhook.ts";

export interface SimState {
  inbox: InboxState;
  /** How many more attempts should fail, per event. Infinity = the downstream system stays down. */
  failures: Record<string, number>;
  /** True while an event is processing or waiting to retry. */
  busy: boolean;
}

export type SimAction =
  | { type: "deliver"; event: DeskEvent; verification: Verification; failures: number; now: number }
  | { type: "tick"; now: number }
  | { type: "replay"; eventId: string; now: number }
  | { type: "reset" };

export const emptySim: SimState = { inbox: emptyInbox, failures: {}, busy: false };

const isBusy = (inbox: InboxState) => inbox.items.some((i) => i.status === "processing" || i.status === "retrying");

export const nextPending = (s: SimState) => PENDING_EVENTS.find((e) => !s.inbox.items.some((i) => i.eventId === e.id));

export function lastReceived(s: SimState): DeskEvent | undefined {
  const last = s.inbox.items.at(-1);
  return last && PENDING_EVENTS.find((e) => e.id === last.eventId);
}

export function simReducer(s: SimState, a: SimAction): SimState {
  switch (a.type) {
    case "reset":
      return emptySim;
    case "deliver": {
      const isNew = a.verification.ok && !s.inbox.items.some((i) => i.eventId === a.event.id);
      const inbox = receive(s.inbox, a.event, a.verification, a.now);
      const failures = isNew ? { ...s.failures, [a.event.id]: a.failures } : s.failures;
      return { inbox, failures, busy: isBusy(inbox) };
    }
    case "replay": {
      // Replaying from dead letters is what an operator does after the outage is fixed.
      const inbox = replay(s.inbox, a.eventId, a.now);
      return { inbox, failures: { ...s.failures, [a.eventId]: 0 }, busy: isBusy(inbox) };
    }
    case "tick": {
      let { inbox } = s;
      const failures = { ...s.failures };
      for (const item of dueItems(inbox, a.now)) {
        const left = failures[item.eventId] ?? 0;
        if (left > 0) {
          failures[item.eventId] = left - 1;
          inbox = attemptResult(inbox, item.eventId, { ok: false, error: "CRM timed out (simulated)" }, a.now);
        } else {
          inbox = attemptResult(inbox, item.eventId, { ok: true }, a.now);
        }
      }
      return inbox === s.inbox ? s : { inbox, failures, busy: isBusy(inbox) };
    }
  }
}
