// Savings pace: a target line that starts at $0 on the start date and grows by
// the same amount every day until it reaches the goal amount on the finish date.

const dayNumber = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };

/** Returns null when the goal has no usable finish date. `today` is 'YYYY-MM-DD'. */
export function savingsPace(g, today) {
  if (g.type !== 'money' || !g.by || !g.paceStart || !(g.target > 0)) return null;
  const total = dayNumber(g.by) - dayNumber(g.paceStart);
  if (!(total > 0)) return null;
  const elapsed = Math.min(total, Math.max(0, dayNumber(today) - dayNumber(g.paceStart)));
  const daysLeft = Math.max(0, dayNumber(g.by) - dayNumber(today));
  const saved = g.current || 0;
  const expected = g.target * elapsed / total;
  const remaining = Math.max(0, g.target - saved);
  const needPerDay = remaining / Math.max(1, daysLeft);
  const upTo = days => Math.min(remaining, needPerDay * days);
  return {
    expected,
    expectedPct: elapsed / total * 100,
    growsPerDay: g.target / total,
    diff: saved - expected, // positive = ahead
    remaining, daysLeft,
    perDay: needPerDay, perWeek: upTo(7), perMonth: upTo(365.25 / 12),
  };
}
