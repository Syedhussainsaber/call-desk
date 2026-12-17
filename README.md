# Call Desk (sample)

A sample adviser portal for an invented property-investment advice firm.
**The firm, clients, calls, deals and figures are all made up.**

- **Webhook inbox:** a pretend phone system and CRM send events. Each one is signature-checked, skipped if it repeats, retried with growing waits if processing fails, and moved to a dead letter list after 5 failures. From there it can be replayed by hand.
- **Clients:** 6 invented clients, each with a timeline of calls (with numbered transcript lines), notes and deal changes.
- **Ask about a client:** a question is answered only from that client's call lines, notes and deals, and the answer cites the exact lines it used.

Stack: Next.js (App Router), TypeScript, Tailwind CSS, Gemini (REST, no SDK).

## How the webhook inbox works

All rules are in [`lib/webhook.ts`](lib/webhook.ts).

| Rule | Detail |
|---|---|
| Signature | HMAC-SHA256 over `timestamp.body`, compared in constant time |
| Replay window | Deliveries older than 5 minutes are rejected |
| Duplicates | The same event id is never processed twice, even while the first copy is still retrying |
| Retries | After failures 1 to 4, wait 1, 2, 4, then 8 seconds |
| Dead letters | After 5 failed attempts, with a manual Replay |

The inbox is a pure function with the clock passed in, so every rule is tested without timers.

**Data the server can trust.** Every change (a call, a deal moving, a note) is an event with an id. The browser sends the server only the ids of events it has applied. The server rebuilds the same client data from its own copy of the sample events ([`lib/desk.ts`](lib/desk.ts)). So the only free text a visitor can send is their question.

## How "Ask about a client" works

Code: [`lib/ask.ts`](lib/ask.ts), [`lib/search.ts`](lib/search.ts), [`lib/tools.ts`](lib/tools.ts) and [`lib/gemini.ts`](lib/gemini.ts).

1. **Retrieval:** BM25 search picks up to 6 of the client's call lines and notes that best match the question.
2. **Generation:** Gemini gets only those lines, and is told to answer from them and reply as JSON: `answer`, `citations`, `found`.
3. **Tool calling:** Gemini may call `get_client_profile` or `list_deals`. Both only work for the selected client; asking for another client returns an error.
4. **Answer check:** the answer is shown only if every citation is a line or lookup result Gemini was actually given. If not, or if the reply isn't valid JSON, the page says why and shows the matching lines instead. If the answer isn't in the records, it says so rather than guessing.

## Limits and the API key

- **The key:** `GEMINI_API_KEY` is read only on the server (`app/api/ask/route.ts`). It is never in the code or sent to the browser.
- **Model:** set by `GEMINI_MODEL`, default `gemini-3.6-flash`.
- **Rate limits:** each visitor can ask 10 questions an hour, and the whole site 200 a day. These counts live in server memory, so each server instance counts separately and they reset on restart. The spend limit set in Google AI Studio is the real cap.
- **Without a key:** if the key is missing, or a limit or an error is hit, the page says "No AI used" and shows the best-matching lines.

## Tests

```bash
npm install
npm test
```

74 tests, run with Node's built-in test runner, cover:
- signature checks;
- duplicate skipping, retry timing, dead letters and replay;
- rebuilding client data from event ids;
- search ranking and word matching;
- every suggested question finding a line;
- the answer check, including made-up citations, missing citations, invalid JSON, the model being busy or down, and the lookup round limit;
- the client-only lookups;
- the Gemini request and reply format;
- rate limits;
- the API handler.

The AI is tested with a stand-in model, so tests never call Gemini.

## What this sample does not do

- **No real phone system or CRM.** Events come from a simulator in the browser, and the "CRM timed out" failures are simulated. The signature code is real and tested, but there is no public webhook URL.
- **No database.** Client data lives in the code and the browser tab, and reloading starts over. A real version would store events in Postgres and process them in a background worker.
- **The demo signing secret is in the browser code.** This is only so the simulator can sign events. In a real system the secret lives only in the sender's and the receiver's server settings.
- **The AI answers have been tested only against a stand-in model in this repo.** Real Gemini answers depend on the deployed key.

## Running locally

```bash
npm install
npm run dev
```

Without `GEMINI_API_KEY` set, Ask works in "No AI used" mode.

Sample by Syed Hussain Saber.
