"use client";

import { BASE_CALLS, BASE_NOTES, SUGGESTED_QUESTIONS, type DealStage } from "@/lib/data.ts";
import { clientTimeline, type DeskState } from "@/lib/desk.ts";
import { shortDate } from "@/lib/search.ts";
import AskBox from "./AskBox";

const STAGE_TONE: Record<DealStage, string> = {
  Researching: "bg-paper text-ink-soft",
  Shortlisted: "bg-sky-soft text-sky",
  "Offer made": "bg-brass-soft text-brass",
  "Under contract": "bg-pine-soft text-pine",
  Settled: "bg-pine text-white",
  Withdrawn: "bg-bad-soft text-bad",
};

// Anything not in the starting data arrived through the webhook inbox.
const BASE_IDS = new Set([...BASE_CALLS.map((c) => c.id), ...BASE_NOTES.map((n) => n.id)]);
const viaWebhook = (id: string) => !BASE_IDS.has(id);

const aud = (n: number) => `$${n.toLocaleString("en-US")}`;

export default function ClientPanel({ state, clientId }: { state: DeskState; clientId: string }) {
  const client = state.clients.find((c) => c.id === clientId)!;
  const deals = state.deals.filter((d) => d.clientId === clientId);
  const timeline = clientTimeline(state, clientId);

  return (
    <div className="space-y-4">
      <section aria-labelledby="client-title" className="rounded-xl border border-line bg-card p-4 sm:p-5">
        <p className="text-xs font-bold tracking-wide text-ink-soft uppercase">Client</p>
        <h2 id="client-title" className="mt-1 text-2xl font-extrabold tracking-tight">
          {client.name}
        </h2>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="font-semibold text-ink-soft">Lives in</dt>
          <dd>{client.city}</dd>
          <dt className="font-semibold text-ink-soft">Goal</dt>
          <dd>{client.goal}</dd>
          <dt className="font-semibold text-ink-soft">Adviser</dt>
          <dd>{client.adviser}</dd>
        </dl>
        <h3 className="mt-5 text-sm font-extrabold">Deals</h3>
        <ul className="mt-2 space-y-2">
          {deals.map((d) => (
            <li key={`${d.id}-${d.stage}`} className="arrive flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3">
              <span className="min-w-0 text-sm">
                <span className="font-semibold">{d.property}</span>
                <span className="block font-mono text-xs text-ink-soft">
                  {aud(d.priceAud)} · {d.id}
                </span>
              </span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STAGE_TONE[d.stage]}`}>{d.stage}</span>
            </li>
          ))}
        </ul>
      </section>

      <AskBox
        key={clientId}
        clientId={clientId}
        firstName={client.name.split(" ")[0]}
        suggestions={SUGGESTED_QUESTIONS[clientId]}
        appliedEventIds={state.appliedEventIds}
      />

      <section aria-labelledby="timeline-title" className="rounded-xl border border-line bg-card p-4 sm:p-5">
        <h3 id="timeline-title" className="text-lg font-extrabold">
          Timeline
        </h3>
        <ol className="mt-3 space-y-4">
          {timeline.map((t) => {
            if (t.kind === "call") {
              const isNew = viaWebhook(t.call.id);
              return (
                <li key={t.call.id} className={`rounded-lg border border-line p-3 ${isNew ? "arrive" : ""}`}>
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-bold">{t.call.title}</span>
                    <span className="text-ink-soft">
                      {shortDate(t.call.date)} · {t.call.minutes} min
                    </span>
                    {isNew && <span className="rounded-full bg-sky-soft px-2 py-0.5 text-xs font-bold text-sky">Via webhook</span>}
                  </p>
                  <ol className="mt-2 space-y-1.5">
                    {t.call.lines.map((l) => (
                      <li key={l.id} id={`line-${l.id}`} className="scroll-mt-24 grid grid-cols-[4.25rem_1fr] gap-2 rounded text-sm target:bg-brass-soft">
                        <span className={`text-xs font-bold ${l.speaker === "Client" ? "text-pine" : "text-ink-soft"}`}>
                          {l.speaker}
                          <span className="block font-mono font-normal text-ink-soft">{l.id}</span>
                        </span>
                        <span>{l.text}</span>
                      </li>
                    ))}
                  </ol>
                </li>
              );
            }
            if (t.kind === "note") {
              return (
                <li key={t.note.id} id={`line-${t.note.id}`} className={`scroll-mt-24 rounded-lg bg-paper p-3 text-sm target:bg-brass-soft ${viaWebhook(t.note.id) ? "arrive" : ""}`}>
                  <span className="font-bold">Note</span> <span className="text-ink-soft">· {shortDate(t.note.date)}</span>
                  <span className="font-mono text-xs text-ink-soft"> · {t.note.id}</span>
                  <p className="mt-1">{t.note.text}</p>
                </li>
              );
            }
            return (
              <li key={t.change.eventId} className="arrive rounded-lg bg-paper p-3 text-sm">
                <span className="font-bold">Deal moved</span> <span className="text-ink-soft">· {shortDate(t.date)}</span>
                <p className="mt-1">
                  {t.deal.property}: {t.change.from} → <span className="font-semibold">{t.change.to}</span>
                </p>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
