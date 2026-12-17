import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PENDING_EVENTS } from "./data.ts";
import { applyEvent, buildState, clientTimeline, initialState, isKnownEventIds } from "./desk.ts";

const [callEvt, dealEvt, , noteEvt] = PENDING_EVENTS;

describe("desk state", () => {
  it("starts with 6 clients, their first calls, deals and notes", () => {
    assert.equal(initialState.clients.length, 6);
    assert.equal(initialState.calls.length, 6);
    assert.equal(initialState.deals.length, 6);
    assert.equal(initialState.notes.length, 2);
  });

  it("a call.ended event adds the call to that client", () => {
    const s = applyEvent(initialState, callEvt);
    assert.equal(s.calls.filter((c) => c.clientId === "priya").length, 2);
  });

  it("a deal.stage_changed event moves the deal and records the change", () => {
    const s = applyEvent(initialState, dealEvt);
    assert.equal(s.deals.find((d) => d.id === "d202")!.stage, "Under contract");
    assert.deepEqual(s.stageChanges, [{ eventId: dealEvt.id, dealId: "d202", from: "Offer made", to: "Under contract", at: dealEvt.occurredAt }]);
  });

  it("a note.created event adds the note", () => {
    assert.equal(applyEvent(initialState, noteEvt).notes.length, 3);
  });

  it("applying the same event twice changes nothing the second time", () => {
    const once = applyEvent(initialState, callEvt);
    assert.equal(applyEvent(once, callEvt), once);
  });

  it("rebuilding from event ids gives the same state as applying the events", () => {
    const direct = PENDING_EVENTS.reduce(applyEvent, initialState);
    assert.deepEqual(buildState(PENDING_EVENTS.map((e) => e.id)), direct);
  });

  it("only known sample event ids are accepted from the browser", () => {
    assert.equal(isKnownEventIds(["evt_7001", "evt_7003"]), true);
    assert.equal(isKnownEventIds(["evt_9999"]), false);
    assert.equal(isKnownEventIds("evt_7001"), false);
    assert.equal(isKnownEventIds([1]), false);
  });

  it("a client's timeline is newest first and mixes calls, notes and deal changes", () => {
    const s = buildState(["evt_7001", "evt_7005"]);
    const t = clientTimeline(s, "priya");
    assert.deepEqual(
      t.map((x) => `${x.kind} ${x.date}`),
      ["deal 2026-12-16", "call 2026-12-15", "note 2026-11-25", "call 2026-11-24"],
    );
  });
});
