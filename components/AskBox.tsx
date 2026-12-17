"use client";

import { useId, useState } from "react";
import type { AskResult } from "@/lib/ask.ts";
import type { Source } from "@/lib/search.ts";

type State = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | { kind: "done"; question: string; result: AskResult };

function SourceList({ sources, title }: { sources: Source[]; title: string }) {
  return (
    <div className="mt-3">
      <p className="text-xs font-bold tracking-wide text-ink-soft uppercase">{title}</p>
      <ul className="mt-2 space-y-2">
        {sources.map((s) => (
          <li key={s.id} className="rounded-lg border border-line bg-paper p-3 text-sm">
            <p>&ldquo;{s.text}&rdquo;</p>
            <p className="mt-1 text-xs text-ink-soft">
              {s.id.includes(":") ? (
                s.label
              ) : (
                <a href={`#line-${s.id}`} className="underline underline-offset-2 hover:text-pine">
                  {s.label}
                </a>
              )}{" "}
              · <span className="font-mono">{s.id}</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AskBox({
  clientId,
  firstName,
  suggestions,
  appliedEventIds,
}: {
  clientId: string;
  firstName: string;
  suggestions: string[];
  appliedEventIds: string[];
}) {
  const [question, setQuestion] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const inputId = useId();

  async function ask(q: string) {
    const text = q.trim();
    if (!text || state.kind === "loading") return;
    setQuestion(text);
    setState({ kind: "loading" });
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId, question: text, appliedEventIds }),
      });
      const json = await res.json();
      if (!res.ok) setState({ kind: "error", message: json.error ?? "Something went wrong. Try again." });
      else setState({ kind: "done", question: text, result: json as AskResult });
    } catch {
      setState({ kind: "error", message: "Couldn't reach the server. Check your connection and try again." });
    }
  }

  return (
    <section aria-labelledby={`${inputId}-title`} className="rounded-xl border border-line bg-card p-4 sm:p-5">
      <h3 id={`${inputId}-title`} className="text-lg font-extrabold">
        Ask about {firstName}
      </h3>
      <p className="mt-1 text-sm text-ink-soft">Answers come only from {firstName}&apos;s calls, notes and deals, and cite the exact lines used.</p>

      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          Question about {firstName}
        </label>
        <input
          id={inputId}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder={`e.g. What budget did ${firstName} mention?`}
          className="min-h-11 flex-1 rounded-lg border border-line bg-paper px-3 text-base placeholder:text-ink-soft/70 sm:text-sm"
        />
        <button
          type="submit"
          aria-disabled={state.kind === "loading" || !question.trim()}
          className="min-h-11 cursor-pointer rounded-lg bg-pine px-5 text-sm font-bold text-white hover:bg-pine-dark aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        >
          {state.kind === "loading" ? "Checking…" : "Ask"}
        </button>
      </form>

      <div className="mt-3 flex flex-wrap gap-2">
        {suggestions.map((s) => (
          <button
            key={s}
            type="button"
            aria-disabled={state.kind === "loading"}
            onClick={() => ask(s)}
            className="min-h-9 cursor-pointer rounded-full border border-line px-3 text-xs font-semibold hover:border-pine hover:bg-pine-soft aria-disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      <div aria-live="polite" className="mt-1">
        {state.kind === "loading" && <p className="mt-4 text-sm text-ink-soft">Finding the matching lines and checking the answer…</p>}
        {state.kind === "error" && <p className="mt-4 rounded-lg bg-bad-soft p-3 text-sm font-semibold text-bad">{state.message}</p>}
        {state.kind === "done" && (
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-sm text-ink-soft">
              <span className="font-semibold text-ink">Q:</span> {state.question}
            </p>
            {state.result.mode === "ai" ? (
              <>
                <p className="mt-2 inline-block rounded-full bg-pine-soft px-2.5 py-0.5 text-xs font-bold text-pine">
                  {state.result.found ? "Answered by Gemini · every citation checked" : "Answered by Gemini"}
                </p>
                <p className="mt-2 text-base font-semibold">{state.result.answer}</p>
                {state.result.found && <SourceList sources={state.result.citations} title="Sources" />}
              </>
            ) : (
              <>
                <p className="mt-2 inline-block rounded-full bg-brass-soft px-2.5 py-0.5 text-xs font-bold text-brass">No AI used</p>
                <p className="mt-2 text-sm">{state.result.reason}</p>
                {state.result.sources.length > 0 ? (
                  <SourceList sources={state.result.sources} title="Best-matching lines" />
                ) : (
                  <p className="mt-2 text-sm text-ink-soft">No call lines or notes matched that question. {firstName}&apos;s profile and deals are listed above.</p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
