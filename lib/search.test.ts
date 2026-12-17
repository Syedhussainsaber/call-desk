import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SUGGESTED_QUESTIONS } from "./data.ts";
import { buildState, initialState } from "./desk.ts";
import { clientSources, searchSources, tokenize } from "./search.ts";

describe("tokenize", () => {
  it("lowercases, drops filler words, joins thousands and trims plurals", () => {
    assert.deepEqual(tokenize("What's the BUDGET of $650,000 for townhouses?"), ["budget", "650000", tokenize("townhouse")[0]]);
  });
});

describe("word matching", () => {
  it("treats worried / worries / worry, and townhouse / townhouses, as the same word", () => {
    assert.deepEqual(tokenize("worried worries worry"), [tokenize("worry")[0], tokenize("worry")[0], tokenize("worry")[0]]);
    assert.deepEqual(tokenize("townhouses"), tokenize("townhouse"));
  });
});

describe("suggested questions", () => {
  it("every suggestion about calls finds at least one line for its client, even before any event arrives", () => {
    for (const [clientId, questions] of Object.entries(SUGGESTED_QUESTIONS)) {
      for (const q of questions.filter((x) => !/deal/.test(x))) {
        assert.ok(searchSources(clientSources(initialState, clientId), q).length > 0, `${clientId}: "${q}" found nothing`);
      }
    }
  });

  it("each client has three suggestions, one about their deal", () => {
    for (const qs of Object.values(SUGGESTED_QUESTIONS)) {
      assert.equal(qs.length, 3);
      assert.equal(qs.filter((q) => /deal/.test(q)).length, 1);
    }
  });
});

describe("client sources", () => {
  it("lists every call line and note for one client only, with a readable label", () => {
    const s = clientSources(initialState, "priya");
    assert.equal(s.length, 7); // 6 call lines + 1 note
    assert.ok(s.every((x) => x.id.startsWith("c101.") || x.id === "n301"));
    assert.equal(s[2].label, "Discovery call, 24 Nov 2026, line 3 (Client)");
    assert.equal(s.at(-1)!.label, "Note, 25 Nov 2026");
  });

  it("includes calls that arrived through the webhook inbox", () => {
    assert.equal(clientSources(buildState(["evt_7001"]), "priya").length, 11);
  });
});

describe("search", () => {
  const priya = clientSources(buildState(["evt_7001"]), "priya");

  it("puts the line that answers the question first", () => {
    const hits = searchSources(priya, "What budget did she mention?");
    assert.equal(hits[0].id, "c101.3");
  });

  it("matches related words: 'borrow' also finds 'borrowing'", () => {
    const ids = searchSources(priya, "how much can she borrow").map((h) => h.id);
    assert.deepEqual(ids.sort(), ["c101.3", "c107.1", "n301"]); // n301: "Sent the borrowing checklist"
  });

  it("returns nothing when no line shares a word with the question", () => {
    assert.deepEqual(searchSources(priya, "favourite football team"), []);
  });

  it("returns at most the requested number of lines", () => {
    assert.ok(searchSources(priya, "townhouse roof repair strata offer budget", 3).length <= 3);
  });
});
