import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fromGeminiResponse, geminiModel, toGeminiBody } from "./gemini.ts";
import { ModelError } from "./ask.ts";
import { TOOL_DECLARATIONS } from "./tools.ts";

describe("Gemini request", () => {
  it("maps the conversation to Gemini's contents, keeping model parts unchanged", () => {
    const modelParts = [{ functionCall: { name: "list_deals", args: { clientId: "priya" } }, thoughtSignature: "sig-1" }];
    const body = toGeminiBody("SYSTEM", [
      { role: "user", text: "Q" },
      { role: "model", parts: modelParts },
      { role: "tool", results: [{ name: "list_deals", response: { deals: [] } }] },
    ]);
    assert.deepEqual(body.systemInstruction, { parts: [{ text: "SYSTEM" }] });
    assert.deepEqual(body.contents, [
      { role: "user", parts: [{ text: "Q" }] },
      { role: "model", parts: modelParts },
      { role: "user", parts: [{ functionResponse: { name: "list_deals", response: { deals: [] } } }] },
    ]);
    assert.deepEqual(body.tools, [{ functionDeclarations: TOOL_DECLARATIONS }]);
  });

  it("asks for low thinking, because a short lookup doesn't need the slow default", () => {
    const body = toGeminiBody("S", [{ role: "user", text: "Q" }]);
    assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: "low" });
  });
});

describe("Gemini timeout", () => {
  it("waits up to 25 seconds by default", async () => {
    const slow = geminiModel({
      apiKey: "k",
      model: "m",
      fetch: async () => {
        throw new DOMException("timed out", "TimeoutError");
      },
    });
    await assert.rejects(slow("S", []), (e: unknown) => e instanceof ModelError && /longer than 25 s/.test(e.message));
  });
});

describe("Gemini reply", () => {
  it("reads a text answer and skips thinking parts", () => {
    const turn = fromGeminiResponse({ candidates: [{ content: { role: "model", parts: [{ text: "thinking…", thought: true }, { text: '{"a":1}' }] } }] });
    assert.equal(turn.kind, "answer");
    assert.equal(turn.kind === "answer" && turn.text, '{"a":1}');
  });

  it("reads function calls and keeps the raw parts to send back", () => {
    const parts = [{ functionCall: { name: "get_client_profile", args: { clientId: "mei" }, id: "fc1" }, thoughtSignature: "s" }];
    const turn = fromGeminiResponse({ candidates: [{ content: { role: "model", parts } }] });
    assert.deepEqual(turn, { kind: "tools", calls: [{ name: "get_client_profile", args: { clientId: "mei" }, id: "fc1" }], parts });
  });

  it("treats an empty or blocked reply as unavailable", () => {
    assert.throws(() => fromGeminiResponse({ candidates: [] }), (e: unknown) => e instanceof ModelError && e.kind === "unavailable");
    assert.throws(() => fromGeminiResponse({ promptFeedback: { blockReason: "SAFETY" } }), ModelError);
  });
});

describe("Gemini call", () => {
  const reply = (status: number, json: object) => async () => new Response(JSON.stringify(json), { status });

  it("posts to the model's generateContent URL with the key in a header, not the URL", async () => {
    let url = "";
    let headers: Headers | undefined;
    const call = geminiModel({
      apiKey: "test-key",
      model: "gemini-3.6-flash",
      fetch: async (u, init) => {
        url = String(u);
        headers = new Headers(init?.headers);
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "{}" }] } }] }));
      },
    });
    await call("S", [{ role: "user", text: "Q" }]);
    assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent");
    assert.equal(headers!.get("x-goog-api-key"), "test-key");
  });

  it("turns 429 into 'rate-limited' and other errors into 'unavailable'", async () => {
    const busy = geminiModel({ apiKey: "k", model: "m", fetch: reply(429, {}) });
    await assert.rejects(busy("S", []), (e: unknown) => e instanceof ModelError && e.kind === "rate-limited");
    const down = geminiModel({ apiKey: "k", model: "m", fetch: reply(500, {}) });
    await assert.rejects(down("S", []), (e: unknown) => e instanceof ModelError && e.kind === "unavailable");
  });

  it("keeps Gemini's own error message (but never the key) so the server log says what went wrong", async () => {
    const bad = geminiModel({
      apiKey: "secret-key-123",
      model: "m",
      fetch: reply(400, { error: { status: "INVALID_ARGUMENT", message: "Invalid JSON payload received." } }),
    });
    await assert.rejects(bad("S", []), (e: unknown) => {
      const msg = (e as Error).message;
      return msg.includes("400") && msg.includes("INVALID_ARGUMENT") && msg.includes("Invalid JSON payload received.") && !msg.includes("secret-key-123");
    });
  });

  it("says when Gemini took too long, separately from a network failure", async () => {
    const slow = geminiModel({
      apiKey: "k",
      model: "m",
      fetch: async () => {
        throw new DOMException("timed out", "TimeoutError");
      },
    });
    await assert.rejects(slow("S", []), (e: unknown) => e instanceof ModelError && /took longer than/.test(e.message));
  });
});
