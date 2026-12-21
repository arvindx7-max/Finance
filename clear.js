// v23 (I94): data for the Clear layout. "Usual" is the same everywhere: the average of the up to 6 months before the month shown.
import { eur } from './util.js';
import { monthOf } from './model.js';

export const USUAL_MONTHS = 6;

// series: one number per month, oldest first; i: index of the month shown. Needs at least 2 earlier months.
export function usualOf(series, i) {
  if (!(i > 0)) return null; // month not in the list (-1) or the first month: no earlier months
  const prev = series.slice(Math.max(0, i - USUAL_MONTHS), i);
  return prev.length >= 2 ? prev.reduce((x, y) => x + y, 0) / prev.length : null;
}

// The same change, short, for a line inside a group: "+€12,50", "−€3,60", "about usual".
export function shortVs(vs) {
  if (vs.tone === 'up') return { tone: 'up', text: `+${eur(vs.diff)}` };
  if (vs.tone === 'down') return { tone: 'down', text: `\u2212${eur(-vs.diff)}` };
  return { tone: vs.tone, text: vs.tone === 'none' ? 'no usual yet' : 'about usual' };
}

// The change against usual, in words. "About usual" inside 5% of usual (or one euro).
export function vsUsual(v, u) {
  if (u == null) return { tone: 'none', text: 'no usual yet', diff: 0 };
  const d = Math.round((v - u) * 100) / 100;
  if (Math.abs(d) <= Math.max(1, Math.abs(u) * 0.05)) return { tone: 'same', text: 'about usual', diff: d };
  return d > 0 ? { tone: 'up', text: `${eur(d)} above usual`, diff: d } : { tone: 'down', text: `${eur(-d)} below usual`, diff: d };
}

const sum = (xs) => xs.reduce((x, y) => x + y, 0);
const r2 = (x) => Math.round(x * 100) / 100;

// Spending of the given lines in each month (positive numbers), one value per month in `months`.
export function lineSeries(a, ids, months) {
  return months.map((m) => r2(sum(ids.map((id) => -(a.cell[`${id}|${m}`]?.amt || 0)))));
}

// Rows of "Where the money went": Fixed, each Variable group, One-time, Sent abroad. Every row has one value per month.
export function whereRows(a, months, U) {
  const sumBy = (key) => months.map((m) => r2(Math.max(0, (a.summary.find((x) => x.month === m) || {})[key] || 0)));
  const rows = [{ key: 'fixed', label: 'Fixed / recurring', sec: 'fixed', series: sumBy('fixed') }];
  const groups = [];
  for (const l of a.order.filter((x) => x.sec === 'variable')) { const g = l.group || 'Other'; let e = groups.find((x) => x.name === g); if (!e) groups.push(e = { name: g, ids: [] }); e.ids.push(l.id); }
  for (const g of groups) rows.push({ key: `g:${g.name}`, label: g.name, sec: 'variable', group: g.name, series: lineSeries(a, g.ids, months) });
  if (U.onetime) rows.push({ key: 'onetime', label: 'One-time', sec: 'onetime', series: sumBy('onetime') });
  if (U.abroad) rows.push({ key: 'abroad', label: 'Sent abroad, own money', sec: 'income', series: sumBy('abroad') });
  return rows;
}

// The latest bookings of the months shown (newest first), with the ones that still need review marked.
export function latestBookings(a, months, n = 6) {
  const seen = new Map(); const review = new Set((a.review || []).map((t) => t.id));
  for (const c of Object.values(a.cell)) for (const t of c.txs) if (months.includes(monthOf(t.date))) seen.set(t.id, t);
  for (const t of a.review || []) if (months.includes(monthOf(t.date))) seen.set(t.id, t);
  return [...seen.values()].sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0)).slice(0, n).map((t) => ({ t, review: review.has(t.id) }));
}

// Clear > Months > Variable: groups with lines, each with this month, last six months, usual and change in words.
export function variableModel(a, month) {
  const all = [...a.months]; const at = new Map(all.map((m, i) => [m, i])); const idx = at.has(month) ? at.get(month) : -1;
  const shown = all.slice(Math.max(0, idx - 5), idx + 1); // the six months ending with the month shown
  const groups = []; const total = lineSeries(a, a.order.filter((l) => l.sec === 'variable').map((l) => l.id), all);
  for (const l of a.order.filter((x) => x.sec === 'variable')) {
    const g = l.group || 'Other'; let e = groups.find((x) => x.name === g); if (!e) groups.push(e = { name: g, lines: [] });
    const series = lineSeries(a, [l.id], all); const v = series[idx] || 0; const u = usualOf(series, idx);
    const cell = a.cell[`${l.id}|${month}`];
    const vendors = [...new Set((cell?.txs || []).map((t) => t.vendor).filter(Boolean))];
    e.lines.push({ id: l.id, label: l.label, value: v, usual: u, vs: vsUsual(v, u), trend: series.slice(Math.max(0, idx - 5), idx + 1), shownValues: shown.map((m) => series[at.get(m)] || 0), vendors, dates: cell?.dates || [] });
  }
  for (const g of groups) { const gs = lineSeries(a, g.lines.map((l) => l.id), all); g.value = gs[idx] || 0; g.usual = usualOf(gs, idx); g.vs = vsUsual(g.value, g.usual); g.trend = gs.slice(Math.max(0, idx - 5), idx + 1); g.shownValues = shown.map((m) => gs[at.get(m)] || 0); }
  return { month, shown, prev: idx > 0 ? all[idx - 1] : null, next: idx >= 0 && idx < all.length - 1 ? all[idx + 1] : null, groups, total: total[idx] || 0, totalUsual: usualOf(total, idx), totalVs: vsUsual(total[idx] || 0, usualOf(total, idx)), totalTrend: total.slice(Math.max(0, idx - 5), idx + 1), totalShown: shown.map((m) => total[at.get(m)] || 0), totalUsualShown: shown.map((m) => usualOf(total, at.get(m))) };
}
