// Finds the call lines and notes that best match a question (BM25 ranking, the same idea search engines use).
// These are the only lines the AI is allowed to answer from.

import type { DeskState } from "./desk.ts";

export interface Source {
  /** Citation id: "c101.3" (call line), "n301" (note), "profile:priya", "deal:d201". */
  id: string;
  /** Who or what it is, shown in the prompt: Client, Adviser, Note, Profile, Deal. */
  kind: "Client" | "Adviser" | "Note" | "Profile" | "Deal";
  /** Human-readable place, shown under a cited line. */
  label: string;
  text: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const shortDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

/** Every call line and note for one client, oldest call first, notes last. */
export function clientSources(s: DeskState, clientId: string): Source[] {
  const calls = s.calls.filter((c) => c.clientId === clientId).sort((a, b) => a.date.localeCompare(b.date));
  const lines: Source[] = calls.flatMap((c) =>
    c.lines.map((l, i) => ({ id: l.id, kind: l.speaker, label: `${c.title}, ${shortDate(c.date)}, line ${i + 1} (${l.speaker})`, text: l.text })),
  );
  const notes: Source[] = s.notes
    .filter((n) => n.clientId === clientId)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((n) => ({ id: n.id, kind: "Note", label: `Note, ${shortDate(n.date)}`, text: n.text }));
  return [...lines, ...notes];
}

const STOP = new Set(
  "a an and are as at be but by can could did do does for from had has have he her him his how i i'd i'm i've if in is it its me much my no not of on or our she so than that the their them then there they this to was we were what when where which who why will with would you your about any did does many tell say said mention mentioned".split(
    " ",
  ),
);

/** Light word endings so related forms match: worried/worries/worry, townhouses/townhouse, looking/look. */
function stem(word: string): string {
  let w = word;
  if (w.length > 4 && /(ies|ied)$/.test(w)) w = w.slice(0, -3) + "y";
  else if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  return w.length > 4 && w.endsWith("e") ? w.slice(0, -1) : w;
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/(\d),(?=\d{3})/g, "$1")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}

const K1 = 1.2;
const B = 0.75;

/** Best-matching sources for a question, best first. Only sources that share at least one word are returned. */
export function searchSources(sources: Source[], question: string, limit = 6): Source[] {
  const terms = [...new Set(tokenize(question))];
  if (!terms.length || !sources.length) return [];
  const docs = sources.map((s) => tokenize(s.text));
  const avgLen = docs.reduce((n, d) => n + d.length, 0) / docs.length;
  const idf = new Map(
    terms.map((t) => {
      const df = docs.filter((d) => d.includes(t)).length;
      return [t, Math.log(1 + (docs.length - df + 0.5) / (df + 0.5))];
    }),
  );
  return sources
    .map((s, i) => {
      const d = docs[i];
      const score = terms.reduce((sum, t) => {
        const tf = d.filter((w) => w === t).length;
        return tf ? sum + (idf.get(t)! * tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * d.length) / avgLen)) : sum;
      }, 0);
      return { s, score, i };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.s);
}
