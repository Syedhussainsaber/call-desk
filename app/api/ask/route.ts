import { geminiModel } from "@/lib/gemini.ts";
import { handleAsk } from "@/lib/handler.ts";
import { createLimiter } from "@/lib/ratelimit.ts";

// One limiter per server instance. Google AI Studio's spend cap is the hard limit behind it.
const limiter = createLimiter({ perVisitorPerHour: 10, perDay: 200 });
const MAX_BODY_BYTES = 4_000;

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return Response.json({ error: "Request is too large." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Send JSON." }, { status: 400 });
  }

  const visitor = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const result = await handleAsk(body, {
    apiKey: process.env.GEMINI_API_KEY || undefined,
    visitor,
    now: Date.now(),
    limiter,
    makeModel: (apiKey) => geminiModel({ apiKey, model: process.env.GEMINI_MODEL || "gemini-3.6-flash" }),
  });
  return Response.json(result.json, { status: result.status, headers: { "cache-control": "no-store", ...result.headers } });
}
