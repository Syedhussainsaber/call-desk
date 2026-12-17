"use client";

import type { DeskEvent } from "@/lib/data.ts";
import { CLIENTS } from "@/lib/data.ts";
import { MAX_ATTEMPTS, type InboxItem, type LogEntry } from "@/lib/webhook.ts";
import type { SimState } from "@/lib/sim.ts";

export type Scenario = "healthy" | "flaky" | "down" | "duplicate" | "bad-signature";

const SCENARIOS: { id: Scenario; label: string; hint: string }[] = [
  { id: "healthy", label: "Send next event", hint: "Signed correctly, processed first time." },
  { id: "flaky", label: "Send one that fails twice", hint: "The CRM times out twice, then it works." },
  { id: "down", label: "Send one that keeps failing", hint: "Fails 5 times and moves to dead letters." },
  { id: "duplicate", label: "Re-send the last event", hint: "Same event id again. Skipped." },
  { id: "bad-signature", label: "Send with a bad signature", hint: "Body changed after signing. Rejected." },
];

const TYPE_LABEL: Record<DeskEvent["type"], string> = {
  "call.ended": "Call ended",
  "deal.stage_changed": "Deal stage changed",
  "note.created": "Note added",
};

const clientName = (id: string) => CLIENTS.find((c) => c.id === id)?.name ?? id;
const time = (ms: number) => new Date(ms).toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

const LOG_TONE: Record<LogEntry["kind"], string> = {
  accepted: "text-sky",
  processed: "text-pine",
  replayed: "text-sky",
  duplicate: "text-brass",
  "attempt-failed": "text-brass",
  rejected: "text-bad",
  "dead-lettered": "text-bad",
};
const LOG_LABEL: Record<LogEntry["kind"], string> = {
  accepted: "Accepted",
  processed: "Applied",
  replayed: "Replayed",
  duplicate: "Duplicate",
  "attempt-failed": "Failed",
  rejected: "Rejected",
  "dead-lettered": "Dead letter",
};

function StatusBadge({ item, now }: { item: InboxItem; now: number }) {
  const base = "rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap";
  if (item.status === "done") return <span className={`${base} bg-pine-soft text-pine`}>Applied</span>;
  if (item.status === "dead") return <span className={`${base} bg-bad-soft text-bad`}>Dead letter</span>;
  if (item.status === "retrying") {
    const s = Math.max(0, Math.ceil(((item.nextAttemptAt ?? now) - now) / 1000));
    return (
      <span className={`${base} bg-brass-soft text-brass`}>
        Retry {item.attempts.length + 1} of {MAX_ATTEMPTS} in {s} s
      </span>
    );
  }
  return <span className={`${base} bg-sky-soft text-sky`}>Processing</span>;
}

function Attempts({ item }: { item: InboxItem }) {
  return (
    <span className="flex items-center gap-1" aria-label={`${item.attempts.length} of ${MAX_ATTEMPTS} attempts used`}>
      {Array.from({ length: MAX_ATTEMPTS }, (_, i) => {
        const a = item.attempts[i];
        return <span key={i} aria-hidden="true" className={`size-2 rounded-full ${!a ? "bg-line" : a.ok ? "bg-pine" : "bg-bad"}`} />;
      })}
    </span>
  );
}

export default function Inbox({
  sim,
  now,
  sending,
  remaining,
  canResend,
  onSend,
  onReplay,
}: {
  sim: SimState;
  now: number;
  sending: boolean;
  remaining: number;
  canResend: boolean;
  onSend: (s: Scenario) => void;
  onReplay: (eventId: string) => void;
}) {
  const items = [...sim.inbox.items].reverse();
  const log = [...sim.inbox.log].reverse().slice(0, 14);
  const dead = sim.inbox.items.filter((i) => i.status === "dead").length;

  return (
    <section aria-labelledby="inbox-title" className="space-y-4">
      <div className="rounded-xl border border-line bg-card p-4 sm:p-5">
        <h2 id="inbox-title" className="text-lg font-extrabold">
          Webhook inbox
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          A pretend phone system and CRM send events here. Each one is signature-checked, skipped if it&apos;s a repeat, and retried if
          processing fails. {remaining} of 6 sample events left to send.
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
          {SCENARIOS.map((s) => {
            const disabled = sending || (s.id === "duplicate" ? !canResend : remaining === 0);
            return (
              <button
                key={s.id}
                type="button"
                disabled={disabled}
                onClick={() => onSend(s.id)}
                className="group min-h-11 cursor-pointer rounded-lg border border-line bg-paper px-3 py-2 text-left transition-colors hover:border-pine hover:bg-pine-soft disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line disabled:hover:bg-paper"
              >
                <span className="block text-sm font-bold">{s.label}</span>
                <span className="block text-xs text-ink-soft">{s.hint}</span>
              </button>
            );
          })}
        </div>
        {remaining === 0 && <p className="mt-3 text-xs text-ink-soft">All sample events sent. Use Reset demo to start again.</p>}
      </div>

      <div className="rounded-xl border border-line bg-card p-4 sm:p-5">
        <h3 className="font-extrabold">
          Received <span className="font-mono text-sm font-normal text-ink-soft">({sim.inbox.items.length})</span>
          {dead > 0 && <span className="ml-2 rounded-full bg-bad-soft px-2 py-0.5 text-xs font-bold text-bad">{dead} in dead letters</span>}
        </h3>
        {items.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">Nothing yet. Send an event above.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {items.map((item) => (
              <li key={item.eventId} className="arrive flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">
                    {TYPE_LABEL[item.type]} <span className="font-medium text-ink-soft">· {clientName(item.clientId)}</span>
                  </p>
                  <p className="font-mono text-xs text-ink-soft">{item.eventId}</p>
                </div>
                <Attempts item={item} />
                <StatusBadge item={item} now={now} />
                {item.status === "dead" && (
                  <button
                    type="button"
                    onClick={() => onReplay(item.eventId)}
                    aria-label={`Replay ${item.eventId}`}
                    className="min-h-9 cursor-pointer rounded-md border border-pine px-3 text-xs font-bold text-pine hover:bg-pine-soft"
                  >
                    Replay
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-xl border border-line bg-card p-4 sm:p-5">
        <h3 className="font-extrabold">Activity log</h3>
        {log.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">Every step will be listed here, newest first.</p>
        ) : (
          <ol className="mt-3 space-y-2 font-mono text-xs" aria-label="Activity log, newest first">
            {log.map((e, i) => (
              <li key={`${e.at}-${i}`} className="grid grid-cols-[4.5rem_1fr] gap-2">
                <span className="text-ink-soft">{time(e.at)}</span>
                <span>
                  <span className={`font-medium ${LOG_TONE[e.kind]}`}>{LOG_LABEL[e.kind]}</span> {e.eventId}
                  <span className="block font-sans text-ink-soft">{e.detail}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
