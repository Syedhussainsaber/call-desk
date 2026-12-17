import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createLimiter } from "./ratelimit.ts";

const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 11, 17, 10);

describe("rate limit", () => {
  it("allows up to the per-visitor limit in an hour, then refuses with a wait time", () => {
    const l = createLimiter({ perVisitorPerHour: 3, perDay: 100 });
    for (let i = 0; i < 3; i++) assert.equal(l.check("1.1.1.1", T0 + i).ok, true);
    const r = l.check("1.1.1.1", T0 + 10);
    assert.equal(r.ok, false);
    assert.ok(!r.ok && r.reason.startsWith("You have asked 3 questions in the last hour."));
    assert.ok(!r.ok && r.retryAfterS === 3600);
  });

  it("frees a slot an hour after the oldest question", () => {
    const l = createLimiter({ perVisitorPerHour: 1, perDay: 100 });
    l.check("a", T0);
    assert.equal(l.check("a", T0 + HOUR - 1).ok, false);
    assert.equal(l.check("a", T0 + HOUR).ok, true);
  });

  it("counts each visitor separately", () => {
    const l = createLimiter({ perVisitorPerHour: 1, perDay: 100 });
    assert.equal(l.check("a", T0).ok, true);
    assert.equal(l.check("b", T0).ok, true);
  });

  it("stops everyone once the daily total is reached, and resets the next UTC day", () => {
    const l = createLimiter({ perVisitorPerHour: 10, perDay: 2 });
    l.check("a", T0);
    l.check("b", T0);
    const r = l.check("c", T0);
    assert.ok(!r.ok && /daily limit/.test(r.reason));
    assert.equal(l.check("c", Date.UTC(2026, 11, 18, 0, 0, 1)).ok, true);
  });

  it("a refused question doesn't use up a slot", () => {
    const l = createLimiter({ perVisitorPerHour: 1, perDay: 100 });
    l.check("a", T0);
    l.check("a", T0 + 1);
    l.check("a", T0 + 2);
    assert.equal(l.check("a", T0 + HOUR).ok, true);
  });
});
