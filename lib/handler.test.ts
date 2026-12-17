import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { handleAsk } from "./handler.ts";
import { createLimiter } from "./ratelimit.ts";
import type { CallModel } from "./ask.ts";

const body = { clientId: "priya", question: "What budget did she mention?", appliedEventIds: [] };
const goodModel: CallModel = async () => ({ kind: "answer", text: '{"answer":"About $650,000.","citations":["c101.3"],"found":true}', parts: [] });
const deps = (over: Partial<Parameters<typeof handleAsk>[1]> = {}): Parameters<typeof handleAsk>[1] => ({
  apiKey: "k",
  visitor: "1.2.3.4",
  now: 0,
  limiter: createLimiter({ perVisitorPerHour: 10, perDay: 100 }),
  makeModel: () => goodModel,
  ...over,
});

describe("ask handler", () => {
  it("answers with the model when a key is set", async () => {
    const r = await handleAsk(body, deps());
    assert.equal(r.status, 200);
    assert.equal(r.json.mode, "ai");
  });

  it("refuses bad input with 400 and a plain message", async () => {
    const r = await handleAsk({ ...body, question: "" }, deps());
    assert.deepEqual(r, { status: 400, json: { error: "Type a question first." } });
  });

  it("without a key, shows matching lines and says AI is off, without calling any model", async () => {
    let called = false;
    const r = await handleAsk(body, deps({ apiKey: undefined, makeModel: () => (called = true, goodModel) }));
    assert.equal(called, false);
    assert.equal(r.json.mode, "search-only");
    assert.match(String(r.json.reason), /AI answers are off on this copy of the demo/);
  });

  it("over the limit, shows matching lines with the reason and a Retry-After", async () => {
    const limiter = createLimiter({ perVisitorPerHour: 1, perDay: 100 });
    await handleAsk(body, deps({ limiter }));
    const r = await handleAsk(body, deps({ limiter }));
    assert.equal(r.status, 200);
    assert.equal(r.json.mode, "search-only");
    assert.match(String(r.json.reason), /questions in the last hour/);
    assert.equal(r.headers?.["retry-after"], "3600");
  });

  it("a bad request doesn't use up the visitor's limit", async () => {
    const limiter = createLimiter({ perVisitorPerHour: 1, perDay: 100 });
    await handleAsk({ ...body, clientId: "nobody" }, deps({ limiter }));
    assert.equal((await handleAsk(body, deps({ limiter }))).json.mode, "ai");
  });
});
