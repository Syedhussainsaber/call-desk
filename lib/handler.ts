// What the /api/ask route does, without the HTTP parts, so every branch can be tested.

import { parseAskBody, runAsk, type AskResult, type CallModel } from "./ask.ts";
import { buildState } from "./desk.ts";
import { clientSources, searchSources } from "./search.ts";
import type { createLimiter } from "./ratelimit.ts";

export interface AskDeps {
  apiKey: string | undefined;
  visitor: string;
  now: number;
  limiter: ReturnType<typeof createLimiter>;
  makeModel: (apiKey: string) => CallModel;
}

export interface HandlerResult {
  status: number;
  json: AskResult | { error: string };
  headers?: Record<string, string>;
}

export async function handleAsk(body: unknown, deps: AskDeps): Promise<HandlerResult> {
  const parsed = parseAskBody(body);
  if (!parsed.ok) return { status: 400, json: { error: parsed.error } };
  const { clientId, question, appliedEventIds } = parsed.value;
  const state = buildState(appliedEventIds);
  const searchOnly = (reason: string): AskResult => ({ mode: "search-only", reason, sources: searchSources(clientSources(state, clientId), question) });

  if (!deps.apiKey) return { status: 200, json: searchOnly("AI answers are off on this copy of the demo. Showing the best-matching lines instead.") };

  const limit = deps.limiter.check(deps.visitor, deps.now);
  if (!limit.ok) return { status: 200, json: searchOnly(`${limit.reason} Showing the best-matching lines instead.`), headers: { "retry-after": String(limit.retryAfterS) } };

  return { status: 200, json: await runAsk({ state, clientId, question }, deps.makeModel(deps.apiKey)) };
}
