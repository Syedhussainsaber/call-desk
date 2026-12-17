"use client";

import { Suspense, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { CLIENTS, PENDING_EVENTS } from "@/lib/data.ts";
import { buildState } from "@/lib/desk.ts";
import { emptySim, lastReceived, nextPending, simReducer } from "@/lib/sim.ts";
import { sign, verifySignature } from "@/lib/webhook.ts";
import ClientPanel from "./ClientPanel";
import Inbox, { type Scenario } from "./Inbox";

// Demo-only secret. In a real system the sender and the server share it, and it lives in server settings.
const DEMO_SECRET = "whsec_sample_demo_only";
const FAILURES: Record<Scenario, number> = { healthy: 0, flaky: 2, down: Infinity, duplicate: 0, "bad-signature": 0 };

export default function Desk() {
  const [sim, dispatch] = useReducer(simReducer, emptySim);
  const [now, setNow] = useState(0);
  const [sending, setSending] = useState(false);
  const [clientId, setClientId] = useState(CLIENTS[0].id);
  const [view, setView] = useState<"client" | "inbox">("client");
  const [announce, setAnnounce] = useState("");
  const seenApplied = useRef(0);

  // While anything is processing or waiting to retry, tick 4 times a second.
  useEffect(() => {
    if (!sim.busy) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      dispatch({ type: "tick", now: t });
    }, 250);
    return () => clearInterval(id);
  }, [sim.busy]);

  const state = useMemo(() => buildState(sim.inbox.applied), [sim.inbox.applied]);

  // Tell screen-reader users when an event changes a client.
  useEffect(() => {
    const applied = sim.inbox.applied;
    if (applied.length <= seenApplied.current) return;
    seenApplied.current = applied.length;
    const e = PENDING_EVENTS.find((x) => x.id === applied.at(-1));
    const name = CLIENTS.find((c) => c.id === e?.clientId)?.name;
    const id = setTimeout(() => setAnnounce(`${name}'s record was updated by event ${e?.id}.`), 0);
    return () => clearTimeout(id);
  }, [sim.inbox.applied]);

  async function send(scenario: Scenario) {
    const event = scenario === "duplicate" ? lastReceived(sim) : nextPending(sim);
    if (!event) return;
    setSending(true);
    try {
      const timestamp = Date.now();
      const body = JSON.stringify(event);
      const signature = await sign(DEMO_SECRET, timestamp, body);
      // "Bad signature": the body is changed after it was signed, as a tampered request would be.
      const delivered = scenario === "bad-signature" ? { timestamp, signature, body: body.replace(event.clientId, "someone-else") } : { timestamp, signature, body };
      const verification = await verifySignature(DEMO_SECRET, delivered, Date.now());
      const t = Date.now();
      setNow(t);
      dispatch({ type: "deliver", event, verification, failures: FAILURES[scenario], now: t });
    } finally {
      setSending(false);
    }
  }

  const remaining = PENDING_EVENTS.length - sim.inbox.items.length;
  const updatedCount = (id: string) => sim.inbox.items.filter((i) => i.clientId === id && i.status === "done").length;
  const busyCount = sim.inbox.items.filter((i) => i.status !== "done").length;
  const tab = "min-h-11 flex-1 cursor-pointer rounded-md px-3 text-sm font-bold";

  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>

      <div className="mb-4 flex rounded-lg border border-line bg-card p-1 xl:hidden" role="group" aria-label="Show">
        <button
          type="button"
          aria-pressed={view === "client"}
          onClick={() => setView("client")}
          className={`${tab} ${view === "client" ? "bg-pine text-white" : "hover:bg-paper"}`}
        >
          Clients
        </button>
        <button
          type="button"
          aria-pressed={view === "inbox"}
          onClick={() => setView("inbox")}
          className={`${tab} ${view === "inbox" ? "bg-pine text-white" : "hover:bg-paper"}`}
        >
          Webhook inbox{busyCount > 0 && <span className="ml-1.5 rounded-full bg-brass-soft px-1.5 text-xs text-brass">{busyCount}</span>}
        </button>
      </div>

      <div className="xl:grid xl:grid-cols-[14rem_minmax(0,1fr)_24rem] xl:items-start xl:gap-5">
        <nav aria-label="Clients" className={`${view === "client" ? "block" : "hidden"} mb-4 xl:sticky xl:top-4 xl:mb-0 xl:block`}>
          <p className="mb-2 hidden text-xs font-bold tracking-wide text-ink-soft uppercase xl:block">Clients</p>
          <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 xl:mx-0 xl:flex-col xl:overflow-visible xl:px-0">
            {CLIENTS.map((c) => {
              const n = updatedCount(c.id);
              const active = c.id === clientId;
              return (
                <li key={c.id} className="shrink-0">
                  <button
                    type="button"
                    aria-current={active ? "true" : undefined}
                    onClick={() => setClientId(c.id)}
                    className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm ${
                      active ? "border-pine bg-pine text-white" : "border-line bg-card hover:border-pine"
                    }`}
                  >
                    <span>
                      <span className="block font-bold whitespace-nowrap">{c.name}</span>
                      <span className={`block text-xs whitespace-nowrap ${active ? "text-white/80" : "text-ink-soft"}`}>{c.city}</span>
                    </span>
                    {n > 0 && (
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${active ? "bg-white/20" : "bg-sky-soft text-sky"}`} aria-label={`${n} updates from webhooks`}>
                        +{n}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className={`${view === "client" ? "block" : "hidden"} xl:block`}>
          {/* Suspense boundaries let React hydrate each panel in its own short task instead of one long one. */}
          <Suspense>
            <ClientPanel state={state} clientId={clientId} />
          </Suspense>
        </div>

        <div className={`${view === "inbox" ? "block" : "hidden"} xl:sticky xl:top-4 xl:block`}>
          <Suspense>
          <Inbox
            sim={sim}
            now={now}
            sending={sending}
            remaining={remaining}
            canResend={sim.inbox.items.length > 0}
            onSend={send}
            onReplay={(eventId) => {
              const t = Date.now();
              setNow(t);
              dispatch({ type: "replay", eventId, now: t });
            }}
          />
          </Suspense>
          <button
            type="button"
            onClick={() => {
              dispatch({ type: "reset" });
              seenApplied.current = 0;
            }}
            className="mt-4 min-h-11 w-full cursor-pointer rounded-lg border border-line bg-card text-sm font-bold hover:border-bad hover:text-bad"
          >
            Reset demo
          </button>
        </div>
      </div>
    </>
  );
}
