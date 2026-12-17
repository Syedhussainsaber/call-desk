// Limits AI questions per visitor per hour and for the whole site per UTC day.
// Kept in server memory: each server instance counts on its own and the counts reset on restart,
// so the spend cap set in Google AI Studio remains the hard limit.

const HOUR = 3_600_000;

export type LimitResult = { ok: true } | { ok: false; reason: string; retryAfterS: number };

export function createLimiter(opts: { perVisitorPerHour: number; perDay: number }) {
  const recent = new Map<string, number[]>();
  let day = "";
  let dayCount = 0;

  return {
    check(visitor: string, now: number): LimitResult {
      const today = new Date(now).toISOString().slice(0, 10);
      if (today !== day) {
        day = today;
        dayCount = 0;
      }
      if (dayCount >= opts.perDay) {
        const midnight = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 1);
        return { ok: false, reason: "The demo's daily limit for AI answers has been reached. It resets at midnight UTC.", retryAfterS: Math.ceil((midnight - now) / 1000) };
      }

      const times = (recent.get(visitor) ?? []).filter((t) => t > now - HOUR);
      if (times.length >= opts.perVisitorPerHour) {
        recent.set(visitor, times);
        const retryAfterS = Math.ceil((times[0] + HOUR - now) / 1000);
        return {
          ok: false,
          reason: `You have asked ${opts.perVisitorPerHour} questions in the last hour. Try again in ${Math.ceil(retryAfterS / 60)} minutes.`,
          retryAfterS,
        };
      }

      times.push(now);
      recent.set(visitor, times);
      dayCount++;
      if (recent.size > 5000) for (const [k, v] of recent) if (v.every((t) => t <= now - HOUR)) recent.delete(k);
      return { ok: true };
    },
  };
}
