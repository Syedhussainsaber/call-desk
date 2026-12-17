import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildState } from "./desk.ts";
import { parseAskBody, parseModelAnswer, runAsk, ModelError, type CallModel, type ModelTurn } from "./ask.ts";
import { executeTool } from "./tools.ts";

const state = buildState(["evt_7001", "evt_7005"]);

/** A stand-in model that replies with a fixed script, and records what it was sent. */
function scripted(...turns: (ModelTurn | Error)[]) {
  const seen: Parameters<CallModel>[] = [];
  const call: CallModel = async (...args) => {
    seen.push(args);
    const next = turns.shift();
    if (!next) throw new Error("script ran out");
    if (next instanceof Error) throw next;
    return next;
  };
  return { call, seen };
}
const answer = (json: object): ModelTurn => ({ kind: "answer", text: JSON.stringify(json), parts: [{ text: JSON.stringify(json) }] });

describe("reading the request", () => {
  it("accepts a known client, a question and known event ids", () => {
    assert.deepEqual(parseAskBody({ clientId: "priya", question: "  What is her budget?  ", appliedEventIds: ["evt_7001"] }), {
      ok: true,
      value: { clientId: "priya", question: "What is her budget?", appliedEventIds: ["evt_7001"] },
    });
  });

  it("refuses an unknown client, an empty or long question, and made-up event ids", () => {
    assert.equal(parseAskBody({ clientId: "nobody", question: "budget?", appliedEventIds: [] }).ok, false);
    assert.equal(parseAskBody({ clientId: "priya", question: "  ", appliedEventIds: [] }).ok, false);
    assert.equal(parseAskBody({ clientId: "priya", question: "x".repeat(301), appliedEventIds: [] }).ok, false);
    assert.equal(parseAskBody({ clientId: "priya", question: "budget?", appliedEventIds: ["evt_fake"] }).ok, false);
    assert.equal(parseAskBody(null).ok, false);
  });
});

describe("reading the model's reply", () => {
  it("reads plain JSON and JSON inside a code fence", () => {
    const want = { answer: "About $650,000.", citations: ["c101.3"], found: true };
    assert.deepEqual(parseModelAnswer(JSON.stringify(want)), want);
    assert.deepEqual(parseModelAnswer("```json\n" + JSON.stringify(want) + "\n```"), want);
  });

  it("returns null for anything else", () => {
    assert.equal(parseModelAnswer("Her budget is $650k."), null);
    assert.equal(parseModelAnswer('{"answer": 5, "citations": [], "found": true}'), null);
    assert.equal(parseModelAnswer('{"answer": "x", "citations": "c101.3", "found": true}'), null);
  });
});

describe("client lookups the model can call", () => {
  it("returns the profile and deals of the selected client, as citable sources", () => {
    const p = executeTool(state, "priya", "get_client_profile", { clientId: "priya" });
    assert.equal(p.sources[0].id, "profile:priya");
    const d = executeTool(state, "priya", "list_deals", { clientId: "priya" });
    assert.deepEqual(d.sources.map((s) => s.id), ["deal:d201"]);
    assert.match(d.sources[0].text, /\$640,000, stage: Offer made/);
  });

  it("refuses to look up any other client", () => {
    const r = executeTool(state, "priya", "list_deals", { clientId: "tom" });
    assert.deepEqual(r, { response: { error: "Only the selected client's records are available." }, sources: [] });
  });

  it("refuses an unknown tool", () => {
    assert.deepEqual(executeTool(state, "priya", "delete_client", {}).sources, []);
  });
});

describe("answering", () => {
  const ask = (call: CallModel, question = "What budget did she mention?") => runAsk({ state, clientId: "priya", question }, call);

  it("sends the matching call lines and returns an answer with its cited lines", async () => {
    const m = scripted(answer({ answer: "About $650,000, borrowing up to $560,000.", citations: ["c101.3"], found: true }));
    const r = await ask(m.call);
    assert.equal(r.mode, "ai");
    assert.ok(r.mode === "ai" && r.found);
    assert.deepEqual(r.citations.map((c) => c.id), ["c101.3"]);
    const [system, history] = m.seen[0];
    assert.match(system, /only the sources/i);
    assert.match((history[0] as { text: string }).text, /\[c101\.3\] Client: My budget is about \$650,000/);
  });

  it("runs a lookup the model asks for, then lets it cite the result", async () => {
    const m = scripted(
      { kind: "tools", calls: [{ name: "list_deals", args: { clientId: "priya" } }], parts: [{ functionCall: { name: "list_deals", args: { clientId: "priya" } }, thoughtSignature: "sig-1" }] },
      answer({ answer: "The Westmead townhouse is at Offer made.", citations: ["deal:d201"], found: true }),
    );
    const r = await ask(m.call, "What stage is her deal at?");
    assert.ok(r.mode === "ai" && r.found);
    assert.deepEqual(r.citations.map((c) => c.id), ["deal:d201"]);
    const secondHistory = m.seen[1][1];
    assert.deepEqual(secondHistory[1], { role: "model", parts: [{ functionCall: { name: "list_deals", args: { clientId: "priya" } }, thoughtSignature: "sig-1" }] });
    assert.equal(secondHistory[2].role, "tool");
  });

  it("refuses an answer that cites a source it was never given", async () => {
    const r = await ask(scripted(answer({ answer: "Her budget is $2 million.", citations: ["c999.1"], found: true })).call);
    assert.equal(r.mode, "search-only");
    assert.match(r.mode === "search-only" ? r.reason : "", /cited a source it wasn't given/);
  });

  it("refuses a 'found' answer with no citations", async () => {
    const r = await ask(scripted(answer({ answer: "Probably $700k.", citations: [], found: true })).call);
    assert.equal(r.mode, "search-only");
  });

  it("says plainly when the answer is not in the records", async () => {
    const r = await ask(scripted(answer({ answer: "", citations: [], found: false })).call, "What is her favourite colour?");
    assert.deepEqual(r, { mode: "ai", found: false, answer: "That isn't in this client's calls or records." });
  });

  it("falls back to the matching lines when the reply isn't valid JSON", async () => {
    const r = await ask(scripted({ kind: "answer", text: "Her budget is $650k", parts: [] }).call);
    assert.equal(r.mode, "search-only");
    assert.ok(r.mode === "search-only" && r.sources[0].id === "c101.3");
  });

  it("falls back with a clear reason when the AI service is busy or down", async () => {
    const busy = await ask(scripted(new ModelError("rate-limited", "429")).call);
    assert.match(busy.mode === "search-only" ? busy.reason : "", /busy/);
    const down = await ask(scripted(new ModelError("unavailable", "503")).call);
    assert.match(down.mode === "search-only" ? down.reason : "", /didn't respond/);
  });

  it("stops after 3 rounds of lookups", async () => {
    const lookup: ModelTurn = { kind: "tools", calls: [{ name: "get_client_profile", args: { clientId: "priya" } }], parts: [] };
    const m = scripted(lookup, lookup, lookup, lookup);
    const r = await ask(m.call);
    assert.equal(r.mode, "search-only");
    assert.equal(m.seen.length, 3);
  });
});
