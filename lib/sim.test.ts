import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PENDING_EVENTS } from "./data.ts";
import { emptySim, lastReceived, nextPending, simReducer, type SimAction, type SimState } from "./sim.ts";

const T0 = 1_797_500_000_000;
const ok = { ok: true } as const;
const run = (...actions: SimAction[]): SimState => actions.reduce(simReducer, emptySim);
const status = (s: SimState, id: string) => s.inbox.items.find((i) => i.eventId === id)?.status;
const [e1, e2] = PENDING_EVENTS;

describe("inbox simulation", () => {
  it("the next event to send is the first one not yet received", () => {
    assert.equal(nextPending(emptySim)?.id, e1.id);
    assert.equal(nextPending(run({ type: "deliver", event: e1, verification: ok, failures: 0, now: T0 }))?.id, e2.id);
  });

  it("a rejected delivery doesn't use up the event: it can be sent again properly", () => {
    const s = run({ type: "deliver", event: e1, verification: { ok: false, reason: "bad" }, failures: 0, now: T0 });
    assert.equal(nextPending(s)?.id, e1.id);
    assert.equal(lastReceived(s), undefined);
  });

  it("a tick processes due events; a healthy one is applied straight away", () => {
    const s = run({ type: "deliver", event: e1, verification: ok, failures: 0, now: T0 }, { type: "tick", now: T0 + 250 });
    assert.equal(status(s, e1.id), "done");
    assert.deepEqual(s.inbox.applied, [e1.id]);
  });

  it("'fails twice, then works' needs two retries, applied after about 3 seconds", () => {
    let s = run({ type: "deliver", event: e1, verification: ok, failures: 2, now: T0 }, { type: "tick", now: T0 });
    assert.equal(status(s, e1.id), "retrying");
    s = simReducer(s, { type: "tick", now: T0 + 999 });
    assert.equal(s.inbox.items[0].attempts.length, 1); // not due yet
    s = simReducer(s, { type: "tick", now: T0 + 1000 });
    s = simReducer(s, { type: "tick", now: T0 + 3000 });
    assert.equal(status(s, e1.id), "done");
    assert.equal(s.inbox.items[0].attempts.length, 3);
  });

  it("'keeps failing' ends in dead letters; replay after the outage is fixed applies it", () => {
    let s = run({ type: "deliver", event: e1, verification: ok, failures: Infinity, now: T0 });
    for (const t of [0, 1000, 3000, 7000, 15000]) s = simReducer(s, { type: "tick", now: T0 + t });
    assert.equal(status(s, e1.id), "dead");
    s = simReducer(s, { type: "replay", eventId: e1.id, now: T0 + 20000 });
    s = simReducer(s, { type: "tick", now: T0 + 20000 });
    assert.equal(status(s, e1.id), "done");
    assert.deepEqual(s.inbox.applied, [e1.id]);
  });

  it("re-sending the last event is logged as a duplicate and applied once", () => {
    let s = run({ type: "deliver", event: e1, verification: ok, failures: 0, now: T0 }, { type: "tick", now: T0 });
    s = simReducer(s, { type: "deliver", event: lastReceived(s)!, verification: ok, failures: 0, now: T0 + 5 });
    assert.equal(s.inbox.log.at(-1)!.kind, "duplicate");
    assert.deepEqual(s.inbox.applied, [e1.id]);
  });

  it("reset clears everything", () => {
    const s = run({ type: "deliver", event: e1, verification: ok, failures: 0, now: T0 }, { type: "reset" });
    assert.deepEqual(s, emptySim);
  });

  it("knows whether anything is still waiting, so the timer can stop", () => {
    const busy = run({ type: "deliver", event: e1, verification: ok, failures: 1, now: T0 }, { type: "tick", now: T0 });
    assert.equal(busy.busy, true);
    assert.equal(simReducer(busy, { type: "tick", now: T0 + 1000 }).busy, false);
  });
});
