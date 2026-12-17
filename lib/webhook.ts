// Webhook inbox: signature check, duplicate skipping, retries with backoff and a dead letter list.
// The inbox is a pure reducer with the clock passed in, so every rule is testable without timers.

import type { DeskEvent } from "./data.ts";

// ---------- Signatures (HMAC-SHA256 over "timestamp.body", Web Crypto: works in browsers and Node) ----------

export const SIGNATURE_MAX_AGE_MS = 5 * 60_000;

export interface Delivery {
  timestamp: number;
  body: string;
  signature: string;
}

export type Verification = { ok: true } | { ok: false; reason: string };

const encoder = new TextEncoder();

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
  return Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
}

export const sign = (secret: string, timestamp: number, body: string) => hmacHex(secret, `${timestamp}.${body}`);

/** Compares every character, so the time taken doesn't reveal how much of a guess was right. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifySignature(secret: string, d: Delivery, now: number): Promise<Verification> {
  if (!/^[0-9a-f]{64}$/.test(d.signature)) return { ok: false, reason: "Signature is missing or malformed." };
  if (now - d.timestamp > SIGNATURE_MAX_AGE_MS) return { ok: false, reason: "Timestamp is more than 5 minutes old." };
  const expected = await sign(secret, d.timestamp, d.body);
  return sameText(expected, d.signature) ? { ok: true } : { ok: false, reason: "Signature does not match the body." };
}

// ---------- Inbox ----------

export const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 1000;

/** Wait before the next try, after `failures` failed attempts: 1 s, 2 s, 4 s, 8 s. */
export const backoffMs = (failures: number) => BASE_DELAY_MS * 2 ** (failures - 1);

export type ItemStatus = "processing" | "retrying" | "done" | "dead";

export interface Attempt {
  at: number;
  ok: boolean;
  error?: string;
}

export interface InboxItem {
  eventId: string;
  type: DeskEvent["type"];
  clientId: string;
  receivedAt: number;
  status: ItemStatus;
  attempts: Attempt[];
  nextAttemptAt: number | null;
}

export type LogKind = "accepted" | "rejected" | "duplicate" | "attempt-failed" | "processed" | "dead-lettered" | "replayed";

export interface LogEntry {
  at: number;
  eventId: string;
  kind: LogKind;
  detail: string;
}

export interface InboxState {
  items: InboxItem[];
  log: LogEntry[];
  /** Ids of events whose changes have been applied, in order. */
  applied: string[];
}

export const emptyInbox: InboxState = { items: [], log: [], applied: [] };

const log = (s: InboxState, entry: LogEntry): LogEntry[] => [...s.log, entry];
const update = (s: InboxState, id: string, patch: Partial<InboxItem>) => s.items.map((i) => (i.eventId === id ? { ...i, ...patch } : i));

export function receive(s: InboxState, event: DeskEvent, verified: Verification, now: number): InboxState {
  if (!verified.ok) return { ...s, log: log(s, { at: now, eventId: event.id, kind: "rejected", detail: verified.reason }) };
  const existing = s.items.find((i) => i.eventId === event.id);
  if (existing) {
    return { ...s, log: log(s, { at: now, eventId: event.id, kind: "duplicate", detail: `Already received (${existing.status}). Skipped, so it is applied only once.` }) };
  }
  const item: InboxItem = { eventId: event.id, type: event.type, clientId: event.clientId, receivedAt: now, status: "processing", attempts: [], nextAttemptAt: now };
  return { ...s, items: [...s.items, item], log: log(s, { at: now, eventId: event.id, kind: "accepted", detail: "Signature verified. Queued." }) };
}

export function attemptResult(s: InboxState, eventId: string, result: { ok: true } | { ok: false; error: string }, now: number): InboxState {
  const item = s.items.find((i) => i.eventId === eventId);
  if (!item || (item.status !== "processing" && item.status !== "retrying")) return s;
  const attempts = [...item.attempts, result.ok ? { at: now, ok: true } : { at: now, ok: false, error: result.error }];

  if (result.ok) {
    return {
      items: update(s, eventId, { status: "done", attempts, nextAttemptAt: null }),
      applied: [...s.applied, eventId],
      log: log(s, { at: now, eventId, kind: "processed", detail: `Applied on attempt ${attempts.length}.` }),
    };
  }
  if (attempts.length >= MAX_ATTEMPTS) {
    return {
      ...s,
      items: update(s, eventId, { status: "dead", attempts, nextAttemptAt: null }),
      log: log(s, { at: now, eventId, kind: "dead-lettered", detail: `${result.error}. Failed ${MAX_ATTEMPTS} times, moved to dead letters.` }),
    };
  }
  const wait = backoffMs(attempts.length);
  return {
    ...s,
    items: update(s, eventId, { status: "retrying", attempts, nextAttemptAt: now + wait }),
    log: log(s, { at: now, eventId, kind: "attempt-failed", detail: `${result.error}. Retry ${attempts.length + 1} of ${MAX_ATTEMPTS} in ${wait / 1000} s.` }),
  };
}

export function replay(s: InboxState, eventId: string, now: number): InboxState {
  const item = s.items.find((i) => i.eventId === eventId);
  if (!item || item.status !== "dead") return s;
  return {
    ...s,
    items: update(s, eventId, { status: "processing", attempts: [], nextAttemptAt: now }),
    log: log(s, { at: now, eventId, kind: "replayed", detail: "Replayed by hand from dead letters." }),
  };
}

export const dueItems = (s: InboxState, now: number) =>
  s.items.filter((i) => (i.status === "processing" || i.status === "retrying") && i.nextAttemptAt !== null && i.nextAttemptAt <= now);
