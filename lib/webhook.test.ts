import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  attemptResult,
  backoffMs,
  dueItems,
  emptyInbox,
  MAX_ATTEMPTS,
  receive,
  replay,
  sign,
  verifySignature,
  type InboxState,
} from "./webhook.ts";
import { PENDING_EVENTS } from "./data.ts";

const SECRET = "whsec_demo_only";
const T0 = 1_797_500_000_000;
const [first, second] = PENDING_EVENTS;
const ok = { ok: true } as const;

async function signed(body: string, timestamp = T0, secret = SECRET) {
  return { timestamp, body, signature: await sign(secret, timestamp, body) };
}

describe("signature check", () => {
  it("accepts a correctly signed delivery", async () => {
    assert.deepEqual(await verifySignature(SECRET, await signed('{"a":1}'), T0 + 1000), { ok: true });
  });

  it("rejects a body that was changed after signing", async () => {
    const d = await signed('{"a":1}');
    const r = await verifySignature(SECRET, { ...d, body: '{"a":2}' }, T0);
    assert.deepEqual(r, { ok: false, reason: "Signature does not match the body." });
  });

  it("rejects a signature made with a different secret", async () => {
    const r = await verifySignature(SECRET, await signed("{}", T0, "whsec_other"), T0);
    assert.equal(r.ok, false);
  });

  it("rejects old deliveries so a captured request can't be replayed later", async () => {
    const r = await verifySignature(SECRET, await signed("{}"), T0 + 5 * 60_000 + 1);
    assert.deepEqual(r, { ok: false, reason: "Timestamp is more than 5 minutes old." });
    assert.equal((await verifySignature(SECRET, await signed("{}"), T0 + 5 * 60_000)).ok, true);
  });

  it("rejects a malformed signature without throwing", async () => {
    const r = await verifySignature(SECRET, { timestamp: T0, body: "{}", signature: "not-hex" }, T0);
    assert.equal(r.ok, false);
  });
});

describe("retry timing", () => {
  it("waits 1, 2, 4 and 8 seconds after failures 1 to 4", () => {
    assert.deepEqual([1, 2, 3, 4].map(backoffMs), [1000, 2000, 4000, 8000]);
    assert.equal(MAX_ATTEMPTS, 5);
  });
});

describe("inbox", () => {
  const got = (s: InboxState, id: string) => s.items.find((i) => i.eventId === id)!;

  it("accepts a verified event and queues it for processing", () => {
    const s = receive(emptyInbox, first, ok, T0);
    assert.equal(got(s, first.id).status, "processing");
    assert.deepEqual(dueItems(s, T0).map((i) => i.eventId), [first.id]);
    assert.equal(s.log.at(-1)!.kind, "accepted");
  });

  it("rejects an unverified event and never queues it", () => {
    const s = receive(emptyInbox, first, { ok: false, reason: "Signature does not match the body." }, T0);
    assert.equal(s.items.length, 0);
    assert.deepEqual(s.log.at(-1), { at: T0, eventId: first.id, kind: "rejected", detail: "Signature does not match the body." });
  });

  it("skips a duplicate delivery of the same event id, so it is applied once", () => {
    let s = receive(emptyInbox, first, ok, T0);
    s = attemptResult(s, first.id, { ok: true }, T0 + 10);
    s = receive(s, first, ok, T0 + 20);
    assert.equal(s.items.length, 1);
    assert.deepEqual(s.applied, [first.id]);
    assert.equal(s.log.at(-1)!.kind, "duplicate");
  });

  it("a duplicate that arrives while the first copy is retrying is also skipped", () => {
    let s = receive(emptyInbox, first, ok, T0);
    s = attemptResult(s, first.id, { ok: false, error: "CRM timed out" }, T0);
    s = receive(s, first, ok, T0 + 100);
    assert.equal(s.items.length, 1);
    assert.equal(got(s, first.id).status, "retrying");
  });

  it("a failed attempt schedules a retry with backoff and is not due early", () => {
    let s = receive(emptyInbox, first, ok, T0);
    s = attemptResult(s, first.id, { ok: false, error: "CRM timed out" }, T0);
    const item = got(s, first.id);
    assert.equal(item.status, "retrying");
    assert.equal(item.nextAttemptAt, T0 + 1000);
    assert.deepEqual(dueItems(s, T0 + 999), []);
    assert.deepEqual(dueItems(s, T0 + 1000).map((i) => i.eventId), [first.id]);
    assert.match(s.log.at(-1)!.detail, /CRM timed out\. Retry 2 of 5 in 1 s\./);
  });

  it("fails twice, then succeeds: applied once with three attempts recorded", () => {
    let s = receive(emptyInbox, first, ok, T0);
    s = attemptResult(s, first.id, { ok: false, error: "x" }, T0);
    s = attemptResult(s, first.id, { ok: false, error: "x" }, T0 + 1000);
    s = attemptResult(s, first.id, { ok: true }, T0 + 3000);
    assert.equal(got(s, first.id).status, "done");
    assert.equal(got(s, first.id).attempts.length, 3);
    assert.equal(got(s, first.id).nextAttemptAt, null);
    assert.deepEqual(s.applied, [first.id]);
  });

  it("after 5 failed attempts the event goes to the dead letter list", () => {
    let s = receive(emptyInbox, first, ok, T0);
    for (let i = 0; i < 5; i++) s = attemptResult(s, first.id, { ok: false, error: "x" }, T0 + i);
    assert.equal(got(s, first.id).status, "dead");
    assert.deepEqual(dueItems(s, T0 + 1e9), []);
    assert.deepEqual(s.applied, []);
    assert.equal(s.log.at(-1)!.kind, "dead-lettered");
  });

  it("replay puts a dead event back in the queue with a fresh attempt count", () => {
    let s = receive(emptyInbox, first, ok, T0);
    for (let i = 0; i < 5; i++) s = attemptResult(s, first.id, { ok: false, error: "x" }, T0 + i);
    s = replay(s, first.id, T0 + 100);
    assert.equal(got(s, first.id).status, "processing");
    assert.equal(got(s, first.id).attempts.length, 0);
    s = attemptResult(s, first.id, { ok: true }, T0 + 200);
    assert.deepEqual(s.applied, [first.id]);
  });

  it("replay does nothing to an event that is not dead", () => {
    const s = receive(emptyInbox, first, ok, T0);
    assert.equal(replay(s, first.id, T0), s);
  });

  it("ignores a result for an event that is not waiting for one", () => {
    let s = receive(emptyInbox, first, ok, T0);
    s = attemptResult(s, first.id, { ok: true }, T0);
    assert.equal(attemptResult(s, first.id, { ok: true }, T0 + 1), s);
    assert.equal(attemptResult(s, "evt_unknown", { ok: true }, T0), s);
  });

  it("keeps events in the order they were received", () => {
    let s = receive(emptyInbox, second, ok, T0);
    s = receive(s, first, ok, T0 + 1);
    assert.deepEqual(s.items.map((i) => i.eventId), [second.id, first.id]);
  });
});
