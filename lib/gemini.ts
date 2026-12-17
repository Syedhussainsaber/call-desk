// Gemini adapter: turns our conversation into a generateContent request and reads the reply.
// Plain fetch, no SDK. Runs only on the server, where the API key lives.

import { ModelError, type CallModel, type HistoryItem, type ModelTurn } from "./ask.ts";
import { TOOL_DECLARATIONS } from "./tools.ts";

const API = "https://generativelanguage.googleapis.com/v1beta/models";

export function toGeminiBody(system: string, history: HistoryItem[]) {
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: history.map((h) => {
      if (h.role === "user") return { role: "user", parts: [{ text: h.text }] };
      // Model parts go back exactly as received, including any thoughtSignature, as Gemini requires.
      if (h.role === "model") return { role: "model", parts: h.parts };
      return { role: "user", parts: h.results.map((r) => ({ functionResponse: { name: r.name, ...(r.id ? { id: r.id } : {}), response: r.response } })) };
    }),
    tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 2048, thinkingConfig: { thinkingLevel: "low" } },
  };
}

type Part = { text?: string; thought?: boolean; functionCall?: { name: string; args?: Record<string, unknown>; id?: string } };

export function fromGeminiResponse(json: unknown): ModelTurn {
  const parts = (json as { candidates?: { content?: { parts?: Part[] } }[] })?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) throw new ModelError("unavailable", "Gemini returned no answer.");
  const calls = parts.filter((p) => p.functionCall).map((p) => ({ name: p.functionCall!.name, args: p.functionCall!.args ?? {}, ...(p.functionCall!.id ? { id: p.functionCall!.id } : {}) }));
  if (calls.length) return { kind: "tools", calls, parts };
  const text = parts
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("");
  return { kind: "answer", text, parts };
}

export function geminiModel(opts: { apiKey: string; model: string; fetch?: typeof fetch; timeoutMs?: number }): CallModel {
  const doFetch = opts.fetch ?? fetch;
  return async (system, history) => {
    let res: Response;
    try {
      res = await doFetch(`${API}/${encodeURIComponent(opts.model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": opts.apiKey },
        body: JSON.stringify(toGeminiBody(system, history)),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
      });
    } catch (e) {
      const timedOut = e instanceof Error && e.name === "TimeoutError";
      throw new ModelError("unavailable", timedOut ? `Gemini took longer than ${(opts.timeoutMs ?? 25_000) / 1000} s.` : "Could not reach Gemini.");
    }
    if (res.status === 429) throw new ModelError("rate-limited", "Gemini rate limit (429).");
    if (!res.ok) {
      // Gemini's own error text (never the key), so the server log says what went wrong.
      const err = ((await res.json().catch(() => null)) as { error?: { status?: string; message?: string } } | null)?.error;
      const detail = [err?.status, err?.message?.slice(0, 300)].filter(Boolean).join(": ");
      throw new ModelError("unavailable", `Gemini returned ${res.status}${detail ? ` (${detail})` : ""}.`);
    }
    return fromGeminiResponse(await res.json());
  };
}
