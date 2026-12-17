import Desk from "@/components/Desk";

const STEPS = [
  ["Send events", "A pretend phone system and CRM send call, deal and note events."],
  ["Watch the inbox", "Signatures are checked, repeats skipped, failures retried, then dead-lettered."],
  ["Ask about a client", "Answers come from their calls and cite the exact lines."],
];

export default function Home() {
  return (
    <main className="mx-auto max-w-[90rem] px-4 py-6 sm:px-6 sm:py-8">
      <header className="mb-6">
        <p className="text-sm font-bold tracking-wide text-pine uppercase">Call Desk</p>
        <h1 className="mt-1 max-w-3xl text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">
          Every client call, in one place, ready to answer questions.
        </h1>
        <p className="mt-2 max-w-3xl text-ink-soft">A sample adviser portal for an invented property-investment advice firm.</p>
        <ol className="mt-5 grid gap-3 sm:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="flex gap-3 rounded-xl border border-line bg-card p-3">
              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-pine-soft text-sm font-extrabold text-pine">
                {i + 1}
              </span>
              <span className="text-sm">
                <span className="block font-bold">{title}</span>
                <span className="text-ink-soft">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </header>
      <Desk />
    </main>
  );
}
