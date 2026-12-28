// Every screen: overview, months, insights, review, data, charts and sheets.
import { aggregate, reconcile, DEFAULT_SETTINGS, emptyProfile, lines, SECTIONS, USER_SECTIONS, lineLabel, lineMeta, monthLabel, deDate, monthOf } from './model.js';
import * as I from './insights.js';
import * as L from './lock.js';
import { $, daysSince, eur, h, n2, refreshSheet, sheet } from './util.js';
import { all, lock } from './storage.js';
import { change, state, txById } from './state.js';
import { cloud, cloudCard, cloudPill, cloudReady, live, same } from './sync.js';
import { DEVICE, isPhone, lockCard } from './security.js';
import { demoStartView, emptyView, lockedView } from './start.js';
import { MOTIONS, SPEEDS, afterRender, beforeRender, motion, reducedMotion, resetMotion } from './motion.js';
import { pdfStatements } from './io.js';
import { sameShop, suggestLines, tripOffer } from './suggest.js';
import { debugInfo } from './debug.js';
import { latestBookings, shortVs, usualOf, variableModel, vsUsual, whereRows } from './clear.js';
import { cashCard, entryTag, isManual, walletCard } from './entries.js';
// ---------------- insights tab ----------------
export const APP_VERSION = 'v23.3';
export const pct = (x) => `${Math.round(x * 100)}%`;
export function bar(ratio, tone) { const w = Math.min(100, Math.max(0, ratio * 100)); return `<span class="pbar ${tone}"><i style="width:${w.toFixed(1)}%"></i></span>`; }
export function insightsView() {
  if (!state.agg.months.length) return rangeView('Insights');
  ensurePeriod();
  const p = state.period; const ms = monthsIn(p.key, p.mode); const a = state.agg; const s = state.settings;
  const label = h(periodLabel(p.key, p.mode));
  const U = a.inUse || {}; const G = new Set(a.order.filter((l) => l.sec === 'variable').map((l) => l.group));
  // budgets
  const bs = I.budgets(a, ms, s.budgets);
  const anyBudget = bs.some((b) => b.limit);
  const budgetHtml = `<section class="card"><h2>Budgets <small>${label}</small></h2>
    ${anyBudget ? `<ul class="budgets">${bs.filter((b) => b.limit).map((b) => { const tone = b.ratio > 1 ? 'over' : b.ratio > 0.8 ? 'near' : 'ok'; return `<li><div><span>${h(b.group)}</span><b>${eur(b.spent)} <small>of ${eur(b.limit)}</small></b></div>${bar(b.ratio, tone)}<small class="${tone}">${b.ratio > 1 ? `${eur(b.spent - b.limit)} over` : `${eur(b.limit - b.spent)} left`}</small></li>`; }).join('')}</ul>` : '<p class="fine">Set a monthly budget per category; bars turn amber at 80% and red when you go over.</p>'}
    <button class="btn" data-act="editbudgets">${anyBudget ? 'Edit budgets' : 'Set budgets'}</button></section>`;
  // savings goal
  const g = I.goal(a, s.goal);
  const goalHtml = `<section class="card"><h2>Savings goal${g ? ` <small>${g.year}</small>` : ''}</h2>
    ${g ? `<div class="goal"><b class="num">${eur(g.saved)}</b><span>saved of ${eur(g.target)}</span></div>${bar(g.saved / g.target, g.onTrack ? 'ok' : 'near')}
      <p class="fine">At your average of ${eur(g.avg)} a month you'd reach about <b>${eur(g.projected)}</b> by December${g.onTrack ? ': on track.' : `. To hit the goal you'd need ${eur(g.needPerMonth)} a month for the remaining ${g.remaining} month${g.remaining === 1 ? '' : 's'}.`}</p>
      <button class="link" data-act="editgoal">Change goal</button>`
    : `<p class="fine">Set a target for the year to see your progress and where your current pace lands you in December.</p><button class="btn" data-act="editgoal">Set a goal</button>`}</section>`;
  // recurring
  const r = I.recurring(a);
  const recHtml = !r.items.length ? '' : `<section class="card wide"><h2>Recurring costs and subscriptions</h2>
    <p class="fine">About <b>${eur(r.yearly)}</b> a year, ${eur(r.yearly / 12)} a month on average.</p>
    <ul class="rec">${r.items.map((i) => `<li><div><b>${i.line ? `<button class="linkname" data-line="${h(i.line)}">${h(i.label)}</button>` : h(i.label)}</b><small>${i.multi ? 'several charges a month' : `last ${eur(i.last)} on ${deDate(i.lastDate)}`}</small>${i.change ? `<em class="flag ${i.change.to > i.change.from ? 'up' : 'down'}">Price ${i.change.to > i.change.from ? 'up' : 'down'}: ${eur(i.change.from)} → ${eur(i.change.to)}</em>` : ''}${i.isNew ? '<em class="flag new">New</em>' : ''}</div><span class="num">${eur(i.yearly)}<small>/year</small></span></li>`).join('')}</ul></section>`;
  // upcoming
  const u = I.upcoming(a);
  const upHtml = u.month ? `<section class="card"><h2>Coming up in ${h(monthLabel(u.month))}</h2>
    <p class="fine">Fixed payments expected: <b>${eur(u.total)}</b>. Keep at least this in the account on the 1st.</p>
    <ul class="upc">${u.items.map((i) => `<li><span class="day num">${i.day ? `${i.day}.` : '—'}</span><span>${i.line ? `<button class="linkname" data-line="${h(i.line)}">${h(i.label)}</button>` : h(i.label)}${i.every > 1 ? ` <small>every ${i.every} months</small>` : ''}${i.multi ? ' <small>several charges</small>' : ''}</span><b class="num">${eur(i.amount)}</b></li>`).join('')}</ul></section>` : '';
  // fees
  const f = I.fees(a, ms); const anyFee = I.fees(a, a.months).total > 0;
  const feeHtml = !anyFee ? '' : `<section class="card"><h2>Bank and card fees <small>${label}</small></h2>
    ${f.total ? `<p class="fine"><b>${eur(f.total)}</b> in fees: ${f.atm.n ? `${f.atm.n} ATM withdrawal${f.atm.n > 1 ? 's' : ''} ${eur(f.atm.sum)}` : ''}${f.atm.n && (f.card.n || f.bank.n) ? ', ' : ''}${f.card.n ? `foreign card fees ${eur(f.card.sum)}` : ''}${f.card.n && f.bank.n ? ', ' : ''}${f.bank.n ? `account fees ${eur(f.bank.sum)}` : ''}.</p>
      ${f.atm.n ? '<p class="tip">ATM fees usually come from withdrawing at other banks\' machines. Your own bank\'s machines are often free, and many supermarkets pay out cash at the till.</p>' : ''}
      ${f.card.n ? '<p class="tip">Card fees are charged on payments in other currencies (for example US dollars).</p>' : ''}
      <details><summary>${f.items.length} fee${f.items.length > 1 ? 's' : ''}</summary><ul class="feelist">${f.items.map((x) => `<li><span>${deDate(x.date)} ${h(x.what)}</span><b class="num">${eur(x.v)}</b></li>`).join('')}</ul></details>`
    : '<p class="fine">No fees in this period.</p>'}</section>`;
  // patterns
  const pt = I.patterns(a, ms);
  // I80: a tile shows only for categories this person has.
  const tiles = [];
  if (G.has('Supermarkets') || G.has('Bakery & butcher')) tiles.push(`<div><b class="num">${pct(pt.grocShare)}</b><span>groceries &amp; bakery<br>${eur(pt.groceries)}</span></div>`);
  if (G.has('Restaurants & dining')) tiles.push(`<div><b class="num">${pct(pt.eatShare)}</b><span>eating out<br>${eur(pt.eatingOut)}</span></div>`);
  if (G.has('Supermarkets')) tiles.push(`<div><b class="num">${eur(pt.avgGroceryBill)}</b><span>average supermarket bill<br>${pt.perMonthGroceryTrips} trips a month</span></div>`);
  const maxDay = Math.max(1, ...pt.days.map((d) => d.amount));
  const patHtml = `<section class="card"><h2>Spending patterns <small>${label}</small></h2>
    ${pt.total ? `${tiles.length ? `<div class="shares">${tiles.join('')}</div>` : ''}
      <h3>Card spending by weekday</h3><ul class="wd">${pt.days.map((d) => `<li class="${d.day === pt.busiest ? 'top' : ''}"><i style="height:${(d.amount / maxDay * 100).toFixed(0)}%"></i><span>${d.day.slice(0, 2)}</span></li>`).join('')}</ul>
      <p class="fine">Most card spending happens on ${pt.busiest}s.</p>` : '<p class="fine">No variable spending in this period.</p>'}</section>`;
  const sb = I.savingsBalance(a, s.savingsStart);
  let savHtml;
  if (!sb) savHtml = `<section class="card"><h2>Savings balance <small>estimate</small></h2><p class="fine">Enter what was in your savings account at the start of a month. The app then follows every transfer between this account and your savings account to estimate the balance.</p><button class="btn" data-act="editsavbal">Set starting balance</button></section>`;
  else {
    const inP = sb.points.filter((x) => ms.includes(x.month)); const endP = inP.length ? inP[inP.length - 1] : null;
    const chg = inP.reduce((x, y) => x + y.change, 0);
    const max = Math.max(1, ...sb.points.map((x) => Math.abs(x.balance)));
    savHtml = `<section class="card"><h2>Savings balance <small>estimate</small></h2>
      <div class="goal"><b class="num">${eur(endP ? endP.balance : sb.now)}</b><span>${endP ? `end of ${label}` : 'latest estimate'}</span></div>
      ${endP ? `<p class="fine">${chg >= 0 ? 'Up' : 'Down'} ${eur(Math.abs(chg))} in ${label}: moved in ${eur(inP.reduce((x, y) => x + y.toSav, 0))}, taken back ${eur(inP.reduce((x, y) => x + y.fromSav, 0))}${inP.some((y) => y.passThrough) ? `, passed on abroad ${eur(inP.reduce((x, y) => x + y.passThrough, 0))}` : ''}.</p>` : ''}
      <ul class="savbars">${sb.points.map((x) => `<li class="${ms.includes(x.month) ? 'on' : ''}"><i style="height:${Math.max(4, Math.abs(x.balance) / max * 100).toFixed(0)}%"></i><span>${h(monthLabel(x.month, true))}</span></li>`).join('')}</ul>
      <p class="fine">Started at ${eur(sb.start.amount)} on 1 ${h(monthLabel(sb.start.month))}. Only transfers this account can see are counted; interest, other deposits or spending from that account are not.</p>
      <button class="link" data-act="editsavbal">Change starting balance</button></section>`;
  }
  // I67: insights that are set up lead; the ones not set up yet wait in one small card at the bottom.
  const todo = [[!sb && U.savings, 'Savings balance', 'Follow what is in your savings account', 'editsavbal'], [!anyBudget, 'Budgets', 'A monthly limit per category', 'editbudgets'], [!g, 'Savings goal', 'A target for the year and your pace', 'editgoal']].filter((x) => x[0]);
  const moreHtml = todo.length ? `<section class="card addmore"><h2>Add more insights</h2><ul>${todo.map(([, t, d, act]) => `<li><span>${t}<small>${d}</small></span><button class="btn" data-act="${act}">Set up</button></li>`).join('')}</ul></section>` : '';
  return `${topbar('Insights', periodSub())}${periodPicker()}<div class="data-grid">${walletCard()}${sb ? savHtml : ''}${anyBudget ? budgetHtml : ''}${g ? goalHtml : ''}${recHtml}${upHtml}${feeHtml}${patHtml}${moreHtml}</div>`;
}
export function budgetSheet() {
  const groups = [...new Set(state.agg.order.filter((l) => l.sec === 'variable').map((l) => l.group || 'Other'))];
  const b = state.settings.budgets || {};
  const avg = (g) => { const ms = state.agg.months; if (!ms.length) return 0; const f = I.budgets(state.agg, ms, {}).find((x) => x.group === g); return (f ? f.spent : 0) / ms.length; };
  sheet(`<h2>Monthly budgets</h2><p class="fine">Leave a field empty for no budget. Your average so far is shown as a guide.</p>
  <form class="stack" data-act="budgets">${groups.map((g) => `<label>${h(g)} <small>average ${eur(avg(g))}</small><input type="number" inputmode="decimal" min="0" step="10" name="${h(g)}" value="${b[g] || ''}" placeholder="—"></label>`).join('')}
  <button class="btn primary">Save budgets</button></form>`);
}
export function savBalSheet() {
  const cur = state.settings.savingsStart || {}; const ms = state.agg.months;
  sheet(`<h2>Savings starting balance</h2><p class="fine">What was in your savings account at the start of the chosen month? Check it once in that account's banking app. This is an estimate tool; it never touches that account.</p>
  <form class="stack" data-act="savbal"><label>Balance at the start of<select name="month">${ms.map((m) => `<option value="${m}"${(cur.month || ms[0]) === m ? ' selected' : ''}>${h(monthLabel(m))}</option>`).join('')}</select></label>
  <label>Balance (€)<input type="number" inputmode="decimal" name="amount" step="0.01" value="${cur.amount ?? ''}" required></label>
  <button class="btn primary">Save</button>${state.settings.savingsStart ? '<button type="button" class="btn warn" data-act="clearsavbal">Remove</button>' : ''}</form>`);
}
export function goalSheet() {
  const g = state.settings.goal || {}; const y = g.year || new Date().getFullYear();
  sheet(`<h2>Savings goal</h2><form class="stack" data-act="goal"><label>Year<input type="number" name="year" value="${y}" min="2026" max="2100" required></label>
  <label>Target to save that year (€)<input type="number" inputmode="decimal" name="amount" value="${g.amount || ''}" min="0" step="100" required></label>
  <button class="btn primary">Save goal</button>${state.settings.goal ? '<button type="button" class="btn warn" data-act="cleargoal">Remove goal</button>' : ''}</form>`);
}
// Drill-down: bookings behind a chart bar or a vendor
// Read-only: the Overview shows bookings; changes are made in Months.
export function readList(txs) {
  const notes = state.settings.notes || {};
  return `<ul class="ro">${[...txs].sort((x, y) => y.date.localeCompare(x.date)).map((t) => `<li><span><b>${h(t.vendor)}</b><small>${deDate(t.date)}${notes[t.id] ? ` · ${h(notes[t.id])}` : ''}</small></span><b class="num">${eur(t.amount)}</b></li>`).join('')}</ul>`;
}
export function overviewSheet(title, ids, edit) {
  const html = () => { const txs = ids.map(txById).filter(Boolean); return `<h2>${h(title)}</h2><p class="fine">${txs.length} booking${txs.length === 1 ? '' : 's'} · ${eur(txs.reduce((s, t) => s + t.amount, 0))}</p>${readList(txs)}<button class="link editin" data-act="editmonths" data-sec="${edit.section}" data-month="${edit.month}">Edit in Months ›</button><button class="btn" data-act="close">Done</button>`; };
  sheet(html(), html);
}
export function drillSheet(title, ids) {
  const html = () => { const txs = ids.map(txById).filter(Boolean); return `<h2>${h(title)}</h2><p class="fine">${txs.length} booking${txs.length === 1 ? '' : 's'} · ${eur(txs.reduce((s, t) => s + t.amount, 0))}</p>${txList(txs)}<button class="btn" data-act="close">Done</button>`; };
  sheet(html(), html);
}

// ---------------- keyword rules (made in the app) ----------------
export const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const userRules = () => ((state.settings.profile || {}).rules || []).filter((r) => r.mine);
export function ruleMatches(kw, sign) {
  const re = new RegExp(escRe(kw), 'i');
  return state.agg.rows.filter((t) => re.test(t.text) && (!sign || (sign === '+' ? t.amount > 0 : t.amount < 0)));
}
export function addUserRule(s, kw, line, sign) {
  s.profile ||= emptyProfile();
  const rule = { line, any: [escRe(kw)], mine: true, label: kw, since: new Date().toISOString().slice(0, 10) };
  if (sign) rule.sign = sign;
  s.profile.rules = [rule, ...(s.profile.rules || []).filter((r) => !(r.mine && r.label === kw && (r.sign || '') === (sign || '')))];
}
export function ruleSheetHtml(kw = '', line = '', sign = '') {
  const hits = kw.trim().length >= 2 ? ruleMatches(kw.trim(), sign) : [];
  return `<h2>New keyword rule</h2><p class="fine">Every booking whose text contains these words goes to the chosen line, now and in future imports. Answers you gave for a specific vendor in Review still take priority.</p>
  <form class="stack" data-act="saverule" data-back="manage"><label>Booking text contains<input name="kw" value="${h(kw)}" required minlength="2" autocomplete="off" placeholder="e.g. Bakery or Shop A"></label>
  <label>Money<select name="sign"><option value="">In or out</option><option value="-"${sign === '-' ? ' selected' : ''}>Only money out</option><option value="+"${sign === '+' ? ' selected' : ''}>Only money in</option></select></label>
  <label>Line<select name="line" required><option value=""${line ? '' : ' selected'}>Choose a line…</option>${lineOptions(line).replace('<optgroup label="Something else"><option value="__new">＋ New line…</option></optgroup>', '')}</select></label>
  <p class="fine" id="rule-preview">${kw.trim().length >= 2 ? `Matches ${hits.length} booking${hits.length === 1 ? '' : 's'} so far${hits.length ? `: ${[...new Set(hits.map((t) => t.vendor))].slice(0, 4).map(h).join(', ')}` : ''}.` : 'Type at least 2 characters to see which bookings match.'}</p>
  <button class="btn primary">Save rule</button></form>`;
}

// ---------------- bulk assign from search ----------------
export function bulkBar(n) {
  if (!state.q.trim() || !n) return '';
  return `<form class="bulk" data-act="bulk"><span>Move all ${n} match${n === 1 ? '' : 'es'} to</span><select name="line" required><option value="">Choose a line…</option>${lineOptions('').replace('<optgroup label="Something else"><option value="__new">＋ New line…</option></optgroup>', '')}</select>
    <label class="check"><input type="checkbox" name="future"> Also for future bookings whose text contains "${h(state.q.trim())}"</label><button class="btn primary">Move</button></form>`;
}
export function searchHits() {
  const terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  const all = [...state.agg.rows].sort((x, y) => y.date.localeCompare(x.date));
  return terms.length ? all.filter((t) => { const hay = `${t.vendor} ${t.text} ${n2(Math.abs(t.amount))} ${Math.abs(t.amount)} ${deDate(t.date)} ${lineLabel(t.line)} ${(state.settings.notes || {})[t.id] || ''}`.toLowerCase(); return terms.every((w) => hay.includes(w)); }) : all;
}

// ---------------- render ----------------
export function render() {
  if (state.tab !== 'review') state.reviewSel = null; // I86
  if (state.tab !== 'review' && state.reviewDone.length) state.reviewDone = []; // I68: answered rows only last while Review is open
  document.querySelectorAll('.tabbar button').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === state.tab ? 'page' : 'false'));
  const n = state.agg.reviewShops + state.agg.flags.length + state.agg.passFlags.length; // B64: shops to answer, not bookings
  $('#review-badge').textContent = n; $('#review-badge').hidden = !n;
  const main = $('#main');
  // The start screens (locked, demo start, welcome) use the whole screen: no tab bar, no side bar.
  const locked = lock.on && !lock.key; const demoStart = !!lock.demo && !!state.demoStart;
  const empty = !locked && !demoStart && !state.tx.length && state.tab !== 'data' && state.tab !== 'settings';
  document.body.classList.toggle('locked', locked || demoStart || empty);
  { const fab = $('#fab'); if (fab) fab.hidden = locked || demoStart || empty || !!lock.demo; }
  if (locked) { main.innerHTML = lockedView(); lastView = null; resetMotion(); return; }
  if (demoStart) { main.innerHTML = demoStartView(); lastView = null; resetMotion(); return; }
  const first = lastView === null && !main.querySelector('.topbar'); beforeRender(main);
  const view = `${state.tab}|${state.section}`; const same = view === lastView;
  const SIDEWAYS = ['.periods', '.seg', '.tablewrap'];
  const lefts = same ? Object.fromEntries(SIDEWAYS.map((sel) => [sel, main.querySelector(sel)?.scrollLeft])) : {}; const y = window.scrollY;
  if (empty) { main.innerHTML = emptyView(); lastView = view; afterRender(main, state, { first }); return; }
  main.innerHTML = { overview: overviewView, months: monthsView, insights: insightsView, review: reviewView, data: dataView, settings: settingsView }[state.tab]();
  for (const sel of SIDEWAYS) { const el = main.querySelector(sel); if (el && lefts[sel] != null) el.scrollLeft = lefts[sel]; }
  if (state.focusMonth) { // opened from the Overview: bring that month's column into view
    const wrap = main.querySelector('.tablewrap'); const th = wrap && wrap.querySelector(`thead th[data-m="${state.focusMonth}"]`);
    if (wrap && th) { const r = wrap.getBoundingClientRect(), t = th.getBoundingClientRect(); if (t.right > r.right) wrap.scrollLeft += t.right - r.right + 8; } // only as far as needed
    state.focusMonth = null;
  }
  for (const sel of ['.periods', '.seg']) keepSelectedInView(main.querySelector(sel));
  if (same) window.scrollTo(0, y);
  lastView = view;
  afterRender(main, state, { first });
  if (state.tab === 'overview') animateCount();
  refreshSheet();
}
export let lastView = null;
export function forgetView() { lastView = null; }
// Scroll a sideways row just enough that its selected chip is fully visible (never the page itself).
export function keepSelectedInView(row) {
  if (!row) return; const sel = row.querySelector('[aria-selected="true"]'); if (!sel) return;
  const r = row.getBoundingClientRect(), b = sel.getBoundingClientRect();
  if (b.left < r.left) row.scrollLeft -= r.left - b.left + 12;
  else if (b.right > r.right) row.scrollLeft += b.right - r.right + 12;
}

export function backupBanner() {
  const d = daysSince(state.lastBackup);
  if (lock.demo) return '';
  if ((d !== null && d < 7) || (cloud.meta && cloud.meta.fileId && cloud.key)) return '';
  return `<button class="banner" data-act="backup">${d === null ? 'No backup yet.' : `Last backup ${d} days ago.`} <u>Export backup</u></button>`;
}

// ---------------- periods: month, quarter, year, total ----------------
export const PMODES = [['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year'], ['all', 'Total']];
export function periodKey(m, mode) {
  const [y, mo] = m.split('-').map(Number);
  return mode === 'month' ? m : mode === 'quarter' ? `${y}-Q${Math.ceil(mo / 3)}` : mode === 'year' ? String(y) : 'all';
}
export const periodList = (mode) => [...new Set(state.agg.months.map((m) => periodKey(m, mode)))];
export const monthsIn = (key, mode) => state.agg.months.filter((m) => periodKey(m, mode) === key);
// v23.3: a start month after every booking leaves no month to show; say so instead of failing.
export function rangeView(title) {
  return `${topbar(title)}<section class="empty small"><h1>No months to show</h1><p>Your tracking start month is later than all of your bookings. Move it earlier in Settings to see them again.</p><button class="btn primary" data-tab="settings">Open Settings</button></section>`;
}
export function periodLabel(key, mode, short = false) {
  if (mode === 'month') return monthLabel(key, short);
  if (mode === 'quarter') { const [y, q] = key.split('-'); return short ? q : `${q} ${y}`; }
  if (mode === 'year') return key;
  const ms = state.agg.months; return ms.length ? `${monthLabel(ms[0], true)} ${ms[0].slice(0, 4)} – ${monthLabel(ms[ms.length - 1], true)} ${ms[ms.length - 1].slice(0, 4)}` : 'All';
}
export const SUM_KEYS = ['earned', 'fixed', 'variable', 'onetime', 'spent', 'abroadGross', 'passThrough', 'passThroughSav', 'abroad', 'saved', 'toSav', 'fromSav', 'netToSav', 'kept', 'unassigned', 'keptIn', 'fromBalance', 'movedIn', 'takenBack'];
export function sumMonths(months) {
  const out = Object.fromEntries(SUM_KEYS.map((k) => [k, 0]));
  for (const s of state.agg.summary) if (months.includes(s.month)) for (const k of SUM_KEYS) out[k] = Math.round((out[k] + s[k]) * 100) / 100;
  // B44: net once over the whole period, so only one of each pair shows and nothing is negative
  const R2 = (v) => Math.round(v * 100) / 100;
  out.movedIn = R2(Math.max(0, out.netToSav)); out.takenBack = R2(Math.max(0, -out.netToSav)); out.keptIn = R2(Math.max(0, out.kept)); out.fromBalance = R2(Math.max(0, -out.kept));
  out.savingsRate = out.earned ? out.saved / out.earned : 0;
  return out;
}
export function ensurePeriod() {
  const p = state.period; const list = periodList(p.mode);
  if (!list.includes(p.key)) p.key = list[list.length - 1] || null;
}
export function periodPicker() {
  const p = state.period;
  return `<div class="modes" role="tablist" aria-label="Period type">${PMODES.map(([k, l]) => `<button role="tab" aria-selected="${p.mode === k}" data-pmode="${k}">${l}</button>`).join('')}</div>
  ${p.mode === 'all' ? '' : `<div class="periods" role="tablist" aria-label="Period">${[...periodList(p.mode)].reverse().map((k) => `<button role="tab" aria-selected="${k === p.key}" data-pkey="${k}">${h(periodLabel(k, p.mode, p.mode === 'month'))}${p.mode === 'month' ? ` ${k.slice(2, 4)}` : ''}</button>`).join('')}</div>`}`;
}

// ---------------- theme ----------------
export const THEMES = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']];
// B60: the look chosen during a demo (theme, colours) lives in memory only; your own look is stored and comes back after the demo.
const demoLook = {};
export function currentTheme() { if (lock.demo && demoLook.theme) return demoLook.theme; try { return localStorage.getItem('theme') || 'auto'; } catch { return 'auto'; } }
export function applyTheme(t) {
  if (lock.demo) demoLook.theme = t; else try { localStorage.setItem('theme', t); } catch { /* storage blocked */ }
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  syncThemeColor();
}
// v19 (I56): colour themes. Electric is the default; Classic is the look up to v18.
export const PALETTES = [['electric', 'Electric', 'Violet and mint', ['#5B4BFF', '#12B886', '#1FA8F5']], ['lagoon', 'Lagoon', 'Deep teal and amber', ['#00806E', '#FFA41B', '#3D5AFE']], ['classic', 'Classic', 'The colours up to v18', ['#3B5BDB', '#0E8C7F', '#6FA3F7']],
  ['ocean', 'Ocean', 'Blue to teal, clear and bright', ['#1E5BD9', '#14BFBE', '#1E7FDB']], ['fresh', 'Fresh & Calm', 'Soft sky and green, light and airy', ['#0E8E8A', '#22B07D', '#CFEFD9']], ['midnight', 'Midnight Premium', 'Deep navy with gold', ['#10172A', '#F2C35B', '#7EA2FF']]];
// v23 (I94): screen layouts. Classic is today's screens and stays the default. Each layout offers only the themes that fit it.
export const LAYOUTS = [['classic', 'Classic', 'Today\'s screens'], ['frosted', 'Frosted', 'Soft glass cards on a sky background, floating tab bar'], ['clear', 'Clear', 'Numbers first: each amount next to your usual month']];
export const LAYOUT_THEMES = { classic: ['electric', 'lagoon', 'classic', 'ocean', 'fresh', 'midnight'], frosted: ['ocean', 'fresh', 'midnight'], clear: ['ocean', 'fresh', 'midnight', 'classic'] };
export function themesFor(layout) { return LAYOUT_THEMES[layout] || LAYOUT_THEMES.classic; }
export function currentLayout() { try { const l = lock.demo && demoLook.layout ? demoLook.layout : localStorage.getItem('layout'); return LAYOUTS.some(([k]) => k === l) ? l : 'classic'; } catch { return 'classic'; } }
export function applyLayout(l) {
  if (!LAYOUTS.some(([k]) => k === l)) l = 'classic';
  if (lock.demo) demoLook.layout = l; else try { localStorage.setItem('layout', l); } catch { /* storage blocked */ }
  document.documentElement.dataset.layout = l;
  if (!themesFor(l).includes(currentPalette())) applyPalette(themesFor(l)[0]); // the theme must fit the layout
}
export function currentPalette() { try { const p = lock.demo && demoLook.palette ? demoLook.palette : localStorage.getItem('palette'); return PALETTES.some(([k]) => k === p) ? p : 'electric'; } catch { return 'electric'; } }
export function applyPalette(p) {
  if (lock.demo) demoLook.palette = p; else try { localStorage.setItem('palette', p); } catch { /* storage blocked */ }
  document.documentElement.dataset.palette = p; syncThemeColor();
}
function syncThemeColor() { const c = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim(); if (c) document.querySelector('meta[name=theme-color]').content = c; }
export function isDark() { return document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches); }
export function topbar(title, sub = '') {
  const status = lock.demo ? '<span class="demo-strip"><span class="badge">Demo</span><span>Made-up data, not yours</span><button class="link" data-act="exitdemo">Exit demo</button></span>' : cloudPill();
  const back = state.back && state.back.tab !== state.tab ? `<button class="backlink" data-act="back">‹ ${h(state.back.label)}</button>` : '';
  // I50: the gear opens Settings on the phone (the Mac sidebar has its own Settings item); I51: the subtitle says where you are
  return `${back}<header class="topbar${status ? ' has-status' : ''}"><h1>${h(title)}${sub ? `<span class="sub"> · ${h(sub)}</span>` : ''}</h1><div class="row"><button class="icon-btn" data-act="search" aria-label="Search bookings"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg></button>${lock.on || lock.demo ? '<button class="icon-btn" data-act="locknow" aria-label="Lock now" title="Lock now"><svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg></button>' : ''}${state.tab === 'settings' ? '' : `<button class="icon-btn gear" data-act="settings" aria-label="Settings"><svg viewBox="0 0 24 24"><path d="${GEAR}"/><circle cx="12" cy="12" r="3"/></svg></button>`}</div>${status ? `<div class="tb-status">${status}</div>` : ''}</header>`;
}
const GEAR = 'M10.54 4.95L10.72 2.49A9.6 9.6 0 0 1 13.28 2.49L13.46 4.95A7.2 7.2 0 0 1 15.95 5.98L17.82 4.37A9.6 9.6 0 0 1 19.63 6.18L18.02 8.05A7.2 7.2 0 0 1 19.05 10.54L21.51 10.72A9.6 9.6 0 0 1 21.51 13.28L19.05 13.46A7.2 7.2 0 0 1 18.02 15.95L19.63 17.82A9.6 9.6 0 0 1 17.82 19.63L15.95 18.02A7.2 7.2 0 0 1 13.46 19.05L13.28 21.51A9.6 9.6 0 0 1 10.72 21.51L10.54 19.05A7.2 7.2 0 0 1 8.05 18.02L6.18 19.63A9.6 9.6 0 0 1 4.37 17.82L5.98 15.95A7.2 7.2 0 0 1 4.95 13.46L2.49 13.28A9.6 9.6 0 0 1 2.49 10.72L4.95 10.54A7.2 7.2 0 0 1 5.98 8.05L4.37 6.18A9.6 9.6 0 0 1 6.18 4.37L8.05 5.98A7.2 7.2 0 0 1 10.54 4.95Z';
// I51: short name of the chosen period for the title ("Sep 2026", "Q3 2026", "2026", "All time")
export function periodSub() {
  const p = state.period; if (!p.key && p.mode !== 'all') return '';
  return p.mode === 'all' ? 'All time' : p.mode === 'month' ? `${monthLabel(p.key, true)} ${p.key.slice(0, 4)}` : periodLabel(p.key, p.mode);
}
// I52: the hero badge adds something the ring does not show: how this period compares with the one before.
function heroBadge(p, s) {
  if (s.saved < 0) return `<span class="badge neg">${s.spent > s.earned ? 'Spent more than earned' : 'Sent more abroad than you saved'}</span>`;
  if (p.mode === 'all') { const n = state.agg.months.length; return `<span class="badge">${n} month${n === 1 ? '' : 's'}</span>`; }
  const list = periodList(p.mode); const i = list.indexOf(p.key); if (i < 1) return '';
  const prevKey = list[i - 1]; const prev = sumMonths(monthsIn(prevKey, p.mode));
  const diff = s.saved - prev.saved; const unit = { month: 'month', quarter: 'quarter', year: 'year' }[p.mode];
  const best = list.slice(0, i).every((k) => sumMonths(monthsIn(k, p.mode)).saved <= s.saved);
  const vs = `${diff >= 0 ? '+' : '−'}€${Math.round(Math.abs(diff)).toLocaleString('de-DE')} vs ${p.mode === 'month' ? monthLabel(prevKey, true) : periodLabel(prevKey, p.mode, true)}`;
  return `<span class="badge${diff < 0 ? ' down' : ''}">${best ? `Best ${unit} so far · ${vs}` : vs}</span>`;
}

// ---------------- overview ----------------
function ring(rate, neg) {
  const r = 52, c = 2 * Math.PI * r, f = neg ? 1 : Math.max(0, Math.min(1, rate)); // overspent: the whole ring in light red
  const pct = Math.abs(Math.round(rate * 100));
  return `<svg class="ring${neg ? ' neg' : ''}" viewBox="0 0 132 132" width="132" height="132" role="img" aria-label="${neg ? `Overspent: ${pct}% more than earned` : `${pct}% of earnings saved`}">
    <circle cx="66" cy="66" r="${r}" class="track"/><circle cx="66" cy="66" r="${r}" class="val" stroke-dasharray="${(f * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 66 66)"/>
    <text x="66" y="60" text-anchor="middle" class="rl">${neg ? 'Overspent' : 'Saved'}</text><text x="66" y="86" text-anchor="middle" class="rv">${pct}%</text></svg>`;
}
// I91: fixed payments still due from today to the end of the month
function keepTile() {
  const d = I.dueThisMonth(state.agg, state.today || new Date());
  if (d.stale || (!d.items.length && !d.paidCount && !d.known)) return '';
  const mon = new Date(+d.month.slice(0, 4), +d.month.slice(5, 7) - 1, d.lastDay).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const rows = d.items.map((x) => `<li><span><b>${h(x.label)}</b><small>${x.day ? `due around ${x.day} ${new Date(+d.month.slice(0, 4), +d.month.slice(5, 7) - 1, 1).toLocaleDateString('en-GB', { month: 'short' })}` : 'several payments'}</small></span><b>${eur(x.amount)}</b></li>`).join('');
  return `<section class="card keep" aria-label="Keep in your account"><div class="keep-top"><div><p class="keep-lbl">Keep in your account</p><div class="keep-fig">${eur(d.total)}</div>
    <p class="keep-cap">${d.items.length ? `for ${d.items.length} fixed payment${d.items.length === 1 ? '' : 's'} until ${mon}` : `Nothing more is due until ${mon}`}</p></div>
    <span class="keep-ic" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 15h2"/></svg></span></div>
    ${rows ? `<ul class="keep-list">${rows}</ul>` : ''}${d.paidCount ? `<p class="keep-paid"><span>Already paid this month: ${d.paidCount} fixed payment${d.paidCount === 1 ? '' : 's'}</span><span>${eur(d.paidTotal)}</span></p>` : ''}
    <p class="fine">Based on each fixed line's usual day and amount. It only counts payments the app has seen before.</p></section>`;
}
export function overviewView() {
  if (!state.agg.months.length) return rangeView('Overview');
  ensurePeriod();
  const p = state.period; const ms = monthsIn(p.key, p.mode); const s = sumMonths(ms); const U = state.agg.inUse || {};
  const rec = reconcile(state.tx, pdfStatements()).filter((r) => ms.includes(monthOf(r.to)));
  const tie = rec.length ? rec.every((r) => Math.abs(r.diff) < 0.005 && r.chainOk) : null;
  const pendingTx = state.agg.review.filter((t) => ms.includes(monthOf(t.date))); const pending = pendingTx.length;
  const pendingAmt = Math.round(pendingTx.reduce((x, t) => x + t.amount, 0) * 100) / 100;
  // money-flow strip: earned income split into where it went
  const parts = [['fixed', s.fixed], ['variable', s.variable], ['onetime', s.onetime], ['abroad', Math.max(0, s.abroad)], ['saved', Math.max(0, s.saved)]];
  const whole = Math.max(s.earned, s.spent + Math.max(0, s.abroad), 1);
  const over = s.saved < 0 ? -s.saved : 0;
  const river = parts.filter(([, v]) => v > 0).map(([k, v]) => `<i class="c-${k}" style="width:${(v / whole * 100).toFixed(2)}%" title="${k}"></i>`).join('')
    + (over ? `<i class="over" style="width:${Math.min(30, over / whole * 100).toFixed(2)}%" title="spent more than earned"></i>` : '');
  const missing = I.missingStatements(state.statements, state.settings.startMonth);
  const hl = p.mode === 'month' ? I.highlights(state.agg, p.key) : [];
  const hlHtml = hl.length ? `<section class="card wide highlights"><h2>Highlights</h2><ul>${hl.map((x) => `<li class="${x.tone}">${h(x.text)}</li>`).join('')}</ul></section>` : '';
  const abroadHtml = s.abroadGross || s.passThrough ? `<div class="abroad-card"><span class="flag" aria-hidden="true">🌍</span><div><h3>Transfers abroad</h3>
      <p><span>Sent abroad</span><b>${eur(s.abroadGross)}</b></p>${s.passThroughSav ? `<p><span>${h(lineLabel('pt.sav'))}</span><b class="pos">+${eur(s.passThroughSav)}</b></p>` : ''}${s.passThrough - s.passThroughSav > 0.005 ? `<p><span>${h(lineLabel('pt.in'))}</span><b class="pos">+${eur(s.passThrough - s.passThroughSav)}</b></p>` : ''}
      <p class="own"><span>From your own money</span><b>${eur(s.abroad)}</b></p></div></div>` : '';
  const wentHtml = `<div class="went"><h3>Where the saved money is</h3>
      ${U.savings ? `<div><span>Moved to savings, net</span><b>${eur(s.movedIn)}</b></div>` : ''}
      ${s.takenBack ? `<div><span>Taken back from savings</span><b>${eur(s.takenBack)}</b></div>` : ''}
      <div><span>Kept in this account</span><b>${eur(s.keptIn)}</b></div>
      ${s.fromBalance ? `<div><span>From the account's earlier balance</span><b>${eur(s.fromBalance)}</b></div>` : ''}
    </div>`;
  const sealsHtml = `    ${tie === null ? (pdfStatements().length ? '<p class="seal">No statement for this period yet</p>' : '') : `<p class="seal ${tie ? 'ok' : 'bad'}">${tie ? `Ties to ${rec.length > 1 ? `${rec.length} statements` : 'the statement'}: ${eur(rec[0].open)} → ${eur(rec[rec.length - 1].close)}` : 'A statement in this period does not tie (see Data)'}</p>`}
    ${state.agg.passFlags.some((t) => ms.includes(monthOf(t.date))) ? '<button class="seal bad" data-tab="review">Was money from savings forwarded abroad? Answer in Review</button>' : ''}
    ${rulesFileNotice()}
    ${pending ? `<button class="seal bad" data-tab="review">${pending} booking${pending > 1 ? 's' : ''} (${eur(pendingAmt)}) still need review</button>` : ''}`;
  if (currentLayout() === 'clear') return clearOverviewHtml({ p, s, ms, U, hlHtml, abroadHtml, wentHtml, sealsHtml, missing });
  return `${topbar('Overview', periodSub())}${missing.length ? `<button class="banner" data-tab="data">${missing.length === 1 ? `The statement for ${monthLabel(missing[0])} hasn't been imported yet.` : `Statements missing for ${[...missing].reverse().map((m) => monthLabel(m, true) + ' ' + m.slice(0, 4)).join(', ')}.`} <u>Add statements</u></button>` : ''}${backupBanner()}${periodPicker()}
  <div class="overview">
  <section class="hero">
    <div class="hero-top"><div class="hero-head"><p>${h(periodLabel(p.key, p.mode))}</p>${heroBadge(p, s)}</div>
    <div class="hero-main">${ring(s.earned ? s.saved / s.earned : 0, s.saved < 0)}
      <div><div class="saved-fig${s.saved < 0 ? ' neg' : ''}" data-count="${s.saved}">${eur(s.saved)}</div>
      <p class="saved-cap">saved${p.mode === 'all' ? ' in total' : ` this ${p.mode}`}</p></div></div></div>
    <div class="river" role="img" aria-label="How earned income was used">${river}</div>
    <ul class="flow">
      <li class="lead go" data-gosec="income"><i class="dot c-earned"></i><span>Earned income</span><b>${eur(s.earned)}</b><em>›</em></li>
      <li class="go" data-gosec="fixed"><i class="dot c-fixed"></i><span>Fixed / recurring</span><b>−${eur(s.fixed)}</b><em>›</em></li>
      <li class="go" data-gosec="variable"><i class="dot c-variable"></i><span>Variable</span><b>−${eur(s.variable)}</b><em>›</em></li>
      ${U.onetime ? `<li class="go" data-gosec="onetime"><i class="dot c-onetime"></i><span>One-time</span><b>−${eur(s.onetime)}</b><em>›</em></li>` : ''}
      ${U.abroad ? `<li class="go" data-gosec="income"><i class="dot c-abroad"></i><span>Sent abroad, own money</span><b>−${eur(s.abroad)}</b><em>›</em></li>` : ''}
      <li class="total"><i class="dot c-saved"></i><span>Saved</span><b>${eur(s.saved)}</b></li>
    </ul>
    ${abroadHtml}
    ${wentHtml}
    ${sealsHtml}
  </section>
  ${keepTile()}
  <div class="chart-grid">
    ${hlHtml}
    <section class="card wide"><h2>Earned, spent and saved</h2>${chartFlows()}</section>
    <section class="card"><h2>Savings rate</h2>${chartRate()}</section>
    <section class="card"><h2>Top variable vendors</h2>${(() => { const top = topVendors(ms, 6); return top.length ? barsH(top) : '<p class="fine">No variable spend in this period.</p>'; })()}</section>
    <section class="card wide"><h2>Variable spend by category</h2>${chartStack()}</section>
  </div>
  </div>`;
}
// ---------------- v23: Clear layout (numbers first) ----------------
const delta = (vs) => `<span class="vs ${vs.tone}">${h(vs.text)}</span>`;
function clearOverviewHtml({ p, s, ms, U, hlHtml, abroadHtml, wentHtml, sealsHtml, missing }) {
  const a = state.agg; const all = a.months; const monthMode = p.mode === 'month';
  const idxs = ms.map((m) => all.indexOf(m)); const last = monthMode ? all.indexOf(p.key) : all.length - 1;
  const six = all.slice(Math.max(0, last - 5), last + 1);
  const sumFor = (key) => six.map((m) => (a.summary.find((x) => x.month === m) || {})[key] || 0);
  const rows = whereRows(a, all, U).map((r) => { const value = idxs.reduce((x, i) => x + (r.series[i] || 0), 0); const u = monthMode ? usualOf(r.series, last) : null; return { ...r, value, u, vs: monthMode ? vsUsual(value, u) : null }; }).filter((r) => r.value > 0 || (r.u || 0) > 0);
  const maxv = Math.max(1, ...rows.map((r) => Math.max(r.value, r.u || 0)));
  const went = rows.length ? `<ul class="wm-list">${rows.map((r) => `<li class="wm go" data-gosec="${r.sec}"><div class="wm-top"><span>${h(r.label)}</span><b class="num">−${eur(r.value)}</b></div><div class="wm-bar"><i style="width:${(r.value / maxv * 100).toFixed(1)}%"></i>${r.u != null ? `<u style="left:${(r.u / maxv * 100).toFixed(1)}%" title="Usual ${eur(r.u)}"></u>` : ''}</div>${r.vs ? `<div class="wm-vs">${delta(r.vs)}${r.u != null ? `<small>usual ${eur(r.u)}</small>` : ''}</div>` : ''}</li>`).join('')}</ul>${monthMode ? '<p class="fine">The tick on each bar is your usual month: the average of the 6 months before.</p>' : ''}` : '<p class="fine">Nothing was spent in this period.</p>';
  const d = I.dueThisMonth(a, state.today || new Date()); const dueOk = !(d.stale || (!d.items.length && !d.paidCount && !d.known));
  const latest = latestBookings(a, ms, 6);
  const lat = latest.length ? `<ul class="latest">${latest.map(({ t, review }) => `<li><span><b>${h(t.vendor || t.text || 'Booking')}</b><small>${deDate(t.date)} · ${t.line ? h(lineLabel(t.line)) : 'Needs review'}</small></span>${review ? '<em class="rv">Review</em>' : ''}<b class="num">${eur(t.amount)}</b></li>`).join('')}</ul>` : '<p class="fine">No bookings in this period.</p>';
  const head = `${missing.length ? `<button class="banner" data-tab="data">${missing.length === 1 ? `The statement for ${monthLabel(missing[0])} hasn't been imported yet.` : `Statements missing for ${[...missing].reverse().map((m) => monthLabel(m, true) + ' ' + m.slice(0, 4)).join(', ')}.`} <u>Add statements</u></button>` : ''}${backupBanner()}${periodPicker()}`;
  return `${topbar('Overview', periodSub())}${head}
  <div class="overview clear-ov">
  <section class="hero clear-hero"><div class="hero-top"><div class="hero-head"><p>${h(periodLabel(p.key, p.mode))}</p>${heroBadge(p, s)}</div>
    <div class="hero-main">${ring(s.earned ? s.saved / s.earned : 0, s.saved < 0)}
      <div><div class="saved-fig${s.saved < 0 ? ' neg' : ''}" data-count="${s.saved}">${eur(s.saved)}</div>
      <p class="saved-cap">saved${p.mode === 'all' ? ' in total' : ` this ${p.mode}`}</p></div></div></div></section>
  <div class="kpis">
    <section class="kpi go" data-gosec="income"><p>Earned</p><b class="num">${eur(s.earned)}</b>${spark(sumFor('earned'), 80, 22)}</section>
    <section class="kpi"><p>Spent</p><b class="num">${eur(s.spent)}</b>${spark(sumFor('spent'), 80, 22)}</section>
    <section class="kpi"><p>Still due</p><b class="num">${dueOk ? eur(d.total) : '–'}</b><small>${dueOk ? 'fixed payments until month end' : 'nothing known yet'}</small></section>
  </div>
  <section class="card clear-went"><h2>Where the money went</h2>${went}</section>
  <div class="clear-side">${keepTile()}
  <section class="card"><h2>Latest bookings</h2>${lat}</section></div>
  <section class="hero clear-detail"><h2 class="clear-h">More detail</h2>${abroadHtml}${wentHtml}${sealsHtml}</section>
  <div class="chart-grid">
    ${hlHtml}
    <section class="card wide"><h2>Earned, spent and saved</h2>${chartFlows()}</section>
    <section class="card"><h2>Savings rate</h2>${chartRate()}</section>
    <section class="card"><h2>Top variable vendors</h2>${(() => { const top = topVendors(ms, 6); return top.length ? barsH(top) : '<p class="fine">No variable spend in this period.</p>'; })()}</section>
    <section class="card wide"><h2>Variable spend by category</h2>${chartStack()}</section>
  </div>
  </div>`;
}
function usualChart(m) { // six bars (this and the 5 months before) with a line for each month's usual
  const W = 300, H = 76, bw = 28, vals = m.totalShown, us = m.totalUsualShown; const max = Math.max(1, ...vals, ...us.map((x) => x || 0));
  const pad = 4; const x = (i) => (vals.length === 1 ? (W - bw) / 2 : pad + i * ((W - 2 * pad - bw) / (vals.length - 1))); const y = (v) => H - 16 - (v / max) * (H - 28);
  const bars = vals.map((v, i) => `<rect x="${x(i).toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw}" height="${(H - 16 - y(v)).toFixed(1)}" rx="5" class="${i === vals.length - 1 ? 'on' : ''}"/>`).join('');
  const pts = us.map((u, i) => (u == null ? null : `${(x(i) + bw / 2).toFixed(1)},${y(u).toFixed(1)}`)).filter(Boolean).join(' ');
  const lbl = m.shown.map((mo, i) => `<text x="${(x(i) + bw / 2).toFixed(1)}" y="${H - 2}" text-anchor="middle">${h(monthLabel(mo, true))}</text>`).join('');
  return `<svg class="uchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Variable spending of the last months with your usual level">${bars}${pts.includes(' ') ? `<polyline points="${pts}"/>` : ''}${lbl}</svg>`;
}
function clearVariableView(seg) {
  const a = state.agg; const sel = sumMonth(); const m = variableModel(a, sel);
  const mode = state.mvMode || (WIDE.matches ? 'table' : 'groups');
  const nav = `<div class="mnav"><button class="icon-btn" data-summonth="${m.prev || ''}" aria-label="Previous month"${m.prev ? '' : ' disabled'}>‹</button><b>${h(periodLabel(sel, 'month'))}</b><button class="icon-btn" data-summonth="${m.next || ''}" aria-label="Next month"${m.next ? '' : ' disabled'}>›</button>
    <span class="seg mvt" role="tablist" aria-label="View"><button role="tab" aria-selected="${mode === 'groups'}" data-mvmode="groups">Groups</button><button role="tab" aria-selected="${mode === 'table'}" data-mvmode="table">Table</button></span></div>`;
  const top = `<section class="card cv-top"><p class="cv-lbl">Variable spending</p><div class="cv-fig"><b class="num">${eur(m.total)}</b>${delta(m.totalVs)}</div>${m.totalUsual != null ? `<p class="fine">Your usual month: ${eur(m.totalUsual)} (average of the 6 months before).</p>` : '<p class="fine">Your usual month shows once there are 2 earlier months.</p>'}${usualChart(m)}</section>`;
  const lineRow = (l) => { const sv = shortVs(l.vs); return `<li><div class="cl-row"><button class="linkname" data-line="${h(l.id)}">${h(l.label)}</button>${spark(l.trend, 44, 16)}<button class="cl-amt num" data-cell="${h(l.id)}|${sel}">${eur(l.value)}</button><span class="vs ${sv.tone} cl-st">${h(sv.text)}</span></div></li>`; };
  // A group with one line does not repeat the group's figures: just the line's name, tap to open it.
  const oneRow = (l) => `<li class="cl-one"><button class="linkname" data-line="${h(l.id)}">${h(l.label)} <small>· 1 line</small><span aria-hidden="true">›</span></button></li>`;
  const pill = (vs) => `<span class="vs-pill ${vs.tone}">${h(vs.text)}</span>`;
  let body;
  if (mode === 'groups') {
    body = m.groups.map((g) => `<section class="card cg"><div class="cg-top"><div class="cg-h"><button class="linkname grp-h" data-grp="${h(g.name)}" aria-label="Edit group ${h(g.name)}">${h(g.name)}${PENCIL}</button><b class="num">${eur(g.value)}</b></div><p class="cg-vs">${pill(g.vs)}${g.usual != null ? `<small>usual ${eur(g.usual)}</small>` : ''}</p></div><ul class="cl-list">${g.lines.length === 1 ? oneRow(g.lines[0]) : g.lines.map(lineRow).join('')}</ul></section>`).join('') + '<div class="pad"><button class="btn" data-act="newgroup">+ New group</button></div>';
  } else {
    const head = `<tr><th>Line</th>${m.shown.map((mo) => `<th class="${mo === sel ? 'selm' : ''}" data-summonth="${mo}">${h(monthLabel(mo, true))}</th>`).join('')}<th>Usual</th><th>vs usual</th><th>Trend</th></tr>`;
    const rowsHtml = m.groups.map((g) => `<tr class="sub"><th><button class="linkname grp-h" data-grp="${h(g.name)}" aria-label="Edit group ${h(g.name)}">${h(g.name)}${PENCIL}</button></th>${g.shownValues.map((v) => `<td>${n2(v)}</td>`).join('')}<td>${g.usual != null ? n2(g.usual) : '–'}</td><td>${delta(g.vs)}</td><td>${spark(g.trend, 56, 16)}</td></tr>`
      + g.lines.map((l) => { const hot = l.usual != null && l.value >= l.usual * 1.15 && l.value - l.usual > 1; return `<tr><th><button class="linkname" data-line="${h(l.id)}">${h(l.label)}</button></th>${l.shownValues.map((v, i) => `<td${i === l.shownValues.length - 1 && hot ? ' class="hot"' : ''}>${v ? `<button data-cell="${h(l.id)}|${m.shown[i]}">${n2(v)}</button>` : '<span class="nil">–</span>'}</td>`).join('')}<td>${l.usual != null ? n2(l.usual) : '–'}</td><td>${delta(l.vs)}</td><td>${spark(l.trend, 56, 16)}</td></tr>`; }).join('')).join('');
    body = `<div class="tablewrap"><table class="grid clear-tbl"><thead>${head}</thead><tbody>${rowsHtml}</tbody><tfoot><tr class="total"><th>Total</th>${m.totalShown.map((v) => `<td>${n2(v)}</td>`).join('')}<td>${m.totalUsual != null ? n2(m.totalUsual) : '–'}</td><td>${delta(m.totalVs)}</td><td>${spark(m.totalTrend, 56, 16)}</td></tr></tfoot></table></div>
      <div class="pad"><button class="btn" data-act="newgroup">+ New group</button></div>`;
  }
  return `${topbar('Months', 'Variable')}${seg}${nav}<div class="cv-wrap">${top}<div class="cv-body">${body}</div></div>
  <p class="fine pad">Tap an amount to see its bookings and move any of them to another line; tap a line name to see it over time. “Usual” is the average of the 6 months before the month shown. Amounts well above usual are tinted.</p>`;
}
export function topVendors(months, n) {
  const m = {};
  for (const t of state.agg.rows) if (months.includes(monthOf(t.date)) && t.line && lineMeta(t.line).sec === 'variable') m[t.vendor] = (m[t.vendor] || 0) - t.amount;
  return Object.entries(m).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, n);
}
// Count the saved figure up from its previous value: the one orchestrated motion.
export let lastSaved = 0;
export function animateCount() {
  const el = document.querySelector('[data-count]'); if (!el) return;
  const to = +el.dataset.count; const from = lastSaved; lastSaved = to;
  if (reducedMotion() || from === to) return;
  const t0 = performance.now(); const dur = 650 * ({ quick: 0.7, normal: 1, relaxed: 1.5 }[motion.speed]);
  const step = (now) => { const k = Math.min(1, (now - t0) / dur); const e = 1 - Math.pow(1 - k, 3); el.textContent = eur(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); else el.textContent = eur(to); };
  requestAnimationFrame(step);
}

// ---------------- charts (inline SVG), one bar per period of the chosen type ----------------
export let W = 340; const PAD = 34;
export const WIDE = matchMedia('(min-width: 960px)');
WIDE.addEventListener('change', () => render());
export const wideW = () => (WIDE.matches ? 720 : 340);
export function scale(min, max, hgt, top = 10) { const span = max - min || 1; return (v) => top + (max - v) / span * hgt; }
export function axis(y, min, max, unit = '') {
  const ticks = [min, 0, max].filter((v, i, a) => a.indexOf(v) === i && v >= min && v <= max);
  return ticks.map((v) => `<line x1="${PAD}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="${v === 0 ? 'zero' : 'grid'}"/><text x="${PAD - 4}" y="${y(v) + 3}" class="tick" text-anchor="end">${v === 0 ? '0' : (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : Math.round(v))}${v ? unit : ''}</text>`).join('');
}
export const pjumpMode = () => (state.period.mode === 'all' ? 'month' : state.period.mode);
export function series() {
  const mode = state.period.mode === 'all' ? 'month' : state.period.mode;
  return periodList(mode).map((k) => ({ key: k, label: periodLabel(k, mode, true), sel: state.period.mode === 'all' || k === state.period.key, ...sumMonths(monthsIn(k, mode)) }));
}
export function chartFlows() {
  W = wideW(); const S = series(); const H = WIDE.matches ? 200 : 150;
  const out = S.map((s) => s.spent + s.abroad);
  const max = Math.max(...S.map((s) => s.earned), ...out, 1), min = Math.min(0, ...S.map((s) => s.saved));
  const y = scale(min, max, H); const bw = (W - PAD) / S.length;
  const px = (i) => PAD + i * bw + bw * 0.43;
  const bars = S.map((s, i) => {
    const x = PAD + i * bw; const sel = s.sel ? ' sel' : '';
    return `<rect x="${x + bw * 0.12}" width="${bw * 0.3}" y="${y(s.earned)}" height="${y(0) - y(s.earned)}" rx="3" class="b-in${sel}"/>
      <rect x="${x + bw * 0.44}" width="${bw * 0.3}" y="${y(out[i])}" height="${y(0) - y(out[i])}" rx="3" class="b-out${sel}"/>
      <text x="${px(i)}" y="${H + 26}" class="tick" text-anchor="middle">${h(s.label)}</text>
      <rect class="hit" data-pjump="${pjumpMode()}|${s.key}" x="${x}" y="0" width="${bw}" height="${H + 32}"><title>Show ${h(s.label)}</title></rect>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H + 32}" class="chart" role="img" aria-label="Earned, spent and saved per period">${axis(y, Math.round(min), Math.round(max))}${bars}<polyline points="${S.map((s, i) => `${px(i)},${y(s.saved)}`).join(' ')}" class="l-sav"/>${S.map((s, i) => `<circle cx="${px(i)}" cy="${y(s.saved)}" r="3.5" class="d-sav"/>`).join('')}</svg>
  <p class="legend"><span><i class="k-in"></i>Earned</span><span><i class="k-out"></i>${state.agg.inUse && state.agg.inUse.abroad ? 'Spent and sent abroad' : 'Spent'}</span><span><i class="k-sav"></i>Saved</span></p>`;
}
export function chartRate() {
  W = 340; const S = series(); const H = 110;
  const v = S.map((s) => s.savingsRate * 100);
  const max = Math.max(10, ...v), min = Math.min(0, ...v);
  const y = scale(min, max, H); const bw = (W - PAD) / S.length;
  const px = (i) => PAD + i * bw + bw / 2;
  const area = `${px(0)},${y(0)} ${v.map((r, i) => `${px(i)},${y(r)}`).join(' ')} ${px(v.length - 1)},${y(0)}`;
  return `<svg viewBox="0 0 ${W} ${H + 32}" class="chart" role="img" aria-label="Savings rate per period">${axis(y, Math.round(min), Math.round(max), '%')}<polygon points="${area}" class="a-rate"/><polyline points="${v.map((r, i) => `${px(i)},${y(r)}`).join(' ')}" class="l-rate"/>${v.map((r, i) => `<rect class="hit" data-pjump="${pjumpMode()}|${S[i].key}" x="${PAD + i * bw}" y="0" width="${bw}" height="${H + 32}"><title>Show ${h(S[i].label)}</title></rect><circle cx="${px(i)}" cy="${y(r)}" r="3.5" class="d-rate"/><text x="${px(i)}" y="${y(r) - 8}" class="val" text-anchor="middle">${Math.round(r)}%</text><text x="${px(i)}" y="${H + 26}" class="tick" text-anchor="middle">${h(S[i].label)}</text>`).join('')}</svg>
  <p class="fine">Saved as a share of earned income.</p>`;
}
export const GROUP_COLORS = ['var(--indigo)', 'var(--sky)', 'var(--lagoon)', 'var(--saffron)', 'var(--rose)', '#8E7CF0', '#2BA6B8', 'var(--slate)', '#C77D4A', '#5FB36B'];
export function chartStack() {
  W = wideW(); const S = series(); const H = WIDE.matches ? 200 : 150;
  const used = state.agg.order.filter((l) => l.sec === 'variable');
  const groups = [...new Set(used.map((l) => l.group || 'Other'))];
  const mode = state.period.mode === 'all' ? 'month' : state.period.mode;
  const val = (g, key) => { const ms = monthsIn(key, mode); return -state.agg.rows.filter((t) => t.line && ms.includes(monthOf(t.date)) && lineMeta(t.line).sec === 'variable' && (lineMeta(t.line).group || 'Other') === g).reduce((a, t) => a + t.amount, 0); };
  const max = Math.max(...S.map((s) => s.variable), 1);
  const y = scale(0, max, H); const bw = (W - PAD) / S.length;
  const bars = S.map((s, i) => {
    let acc = 0; const x = PAD + i * bw + bw * 0.18;
    return `<g opacity="${s.sel ? 1 : 0.45}">${groups.map((g, gi) => { const v = Math.max(0, val(g, s.key)); const r = v > 0 ? `<rect class="drill" data-drill="${h(g)}|${s.key}" x="${x}" width="${bw * 0.64}" y="${y(acc + v)}" height="${Math.max(0, y(acc) - y(acc + v) - 1)}" fill="${GROUP_COLORS[gi % GROUP_COLORS.length]}"><title>${h(g)}: ${eur(v)}</title></rect>` : ''; acc += v; return r; }).join('')}</g><text x="${x + bw * 0.32}" y="${H + 26}" class="tick" text-anchor="middle">${h(s.label)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H + 32}" class="chart" role="img" aria-label="Variable spend by category per period">${axis(y, 0, Math.round(max))}${bars}</svg>
  <p class="legend">${groups.map((g, gi) => `<span><i style="background:${GROUP_COLORS[gi % GROUP_COLORS.length]}"></i>${h(g)}</span>`).join('')}</p><p class="fine">Tap a bar segment to see its bookings.</p>`;
}
export function barsH(items) {
  const max = items[0][1];
  return `<ul class="hbars">${items.map(([k, v]) => `<li><button data-vendor="${h(k)}"><span>${h(k)}</span><b>${eur(v)}</b><i style="width:${(v / max * 100).toFixed(1)}%"></i></button></li>`).join('')}</ul>`;
}

// ---------------- months (workbook-style tables) + search ----------------
export function shortDates(dates) {
  const s = [...dates].sort(); const dm = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
  return s.length > 2 ? `${s.length}x · ${dm(s[0])}–${dm(s[s.length - 1])}` : s.map(dm).join(', ');
}
// Small trend line from oldest to newest value.
export function spark(vals, w = 48, hgt = 16) {
  if (vals.length < 2 || !vals.some((v) => v)) return `<svg class="spark" width="${w}" height="${hgt}"></svg>`;
  // I55: each line on its own range (a steady €400–€430 still shows its ups and downs); 2 px inset so the stroke is never clipped
  const max = Math.max(...vals), min = Math.min(...vals), span = max - min;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * (w - 4) + 2).toFixed(1)},${(span ? hgt - 2 - (v - min) / span * (hgt - 4) : hgt / 2).toFixed(1)}`).join(' ');
  return `<svg class="spark" width="${w}" height="${hgt}" viewBox="0 0 ${w} ${hgt}" aria-hidden="true"><polyline points="${pts}"/></svg>`;
}
export const SEG = [['fixed', 'Fixed'], ['variable', 'Variable'], ['onetime', 'One-time'], ['income', 'Income'], ['search', 'Search']];
const PENCIL = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
export function monthsView() {
  if (!state.agg.months.length) return rangeView('Months');
  const U = state.agg.inUse || {}; if (state.section === 'onetime' && !U.onetime) state.section = 'fixed';
  const seg = `<div class="seg" role="tablist">${SEG.filter(([k]) => k !== 'onetime' || U.onetime).map(([k, l]) => `<button role="tab" aria-selected="${state.section === k}" data-section="${k}">${l}</button>`).join('')}</div>`;
  if (state.section === 'search') return topbar('Months', 'Search') + seg + searchView();
  if (currentLayout() === 'clear' && state.section === 'variable' && state.agg.months.length) return clearVariableView(seg);
  const a = state.agg;
  const secs = state.section === 'income' ? ['income', 'abroad', 'recv', 'passthrough', 'tosav', 'fromsav', 'wallet'] : [state.section];
  const ls = a.order.filter((l) => secs.includes(l.sec));
  // B52: months with nothing in this section are skipped (Data > "Skip months with nothing in them"); totals still cover every month.
  // B63: on the Income tab the totals underneath also count: a month with spending but no income is not empty.
  const sumFor = Object.fromEntries(a.summary.map((x) => [x.month, x]));
  const hasAny = (m) => ls.some((l) => a.cell[`${l.id}|${m}`]) || (state.section === 'income' && !!sumFor[m] && (sumFor[m].earned || sumFor[m].spent || sumFor[m].abroadGross || sumFor[m].saved));
  const ms = [...a.months].filter((m) => !state.settings.skipEmptyMonths || hasAny(m)).reverse(); // newest month first
  let group = null;
  const groupOf = (l) => (state.section === 'variable' ? l.group : state.section === 'income' ? (l.sec === 'income' ? 'Earned income' : SECTIONS[l.sec]) : '');
  const signOf = (l) => (['income', 'recv', 'passthrough', 'fromsav'].includes(l.sec) ? 1 : -1);
  const last6 = [...ms].reverse().slice(-6);
  const groupTrend = (g) => last6.map((m) => ls.filter((l) => groupOf(l) === g).reduce((x, l) => x + signOf(l) * (a.cell[`${l.id}|${m}`]?.amt || 0), 0));
  const rows = ls.map((l) => {
    const sign = ['income', 'recv', 'passthrough', 'fromsav'].includes(l.sec) ? 1 : -1;
    const g = state.section === 'variable' ? l.group : state.section === 'income' ? (l.sec === 'income' ? 'Earned income' : SECTIONS[l.sec]) : '';
    let bar = '';
    if (g && g !== group) {
      group = g; const inG = ls.filter((x) => groupOf(x) === g);
      const gm = (m) => inG.reduce((x, y) => x + signOf(y) * (a.cell[`${y.id}|${m}`]?.amt || 0), 0);
      bar = `<tr class="sub"><th><span class="tl">${state.section === 'variable' ? `<button class="linkname grp-h" data-grp="${h(g)}" aria-label="Edit group ${h(g)}">${h(g)}${PENCIL}</button>` : h(g)}${spark(groupTrend(g), 48, 14)}</span></th><td class="tot">${n2(ms.reduce((x, m) => x + gm(m), 0))}</td>${ms.map((m) => `<td>${n2(gm(m))}</td>`).join('')}</tr>`;
    }
    let tot = 0;
    const vals = ms.map((m) => sign * (a.cell[`${l.id}|${m}`]?.amt || 0)).filter((v) => v > 0);
    const avgL = vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : 0;
    const shade = ['fixed', 'variable'].includes(l.sec) && vals.length >= 3;
    const cells = ms.map((m) => { const c = a.cell[`${l.id}|${m}`]; if (!c) return '<td class="nil">–</td>'; const v = sign * c.amt; tot += v;
      const heat = shade && avgL ? Math.max(0, Math.min(1, (v / avgL - 1.15) / 1.2)) : 0;
      return `<td${heat > 0 ? ` class="hot" style="--heat:${(heat * 30 + 8).toFixed(0)}%" title="${Math.round(v / avgL * 100)}% of usual"` : ''}><button data-cell="${h(l.id)}|${m}">${n2(v)}<small>${h(shortDates(c.dates))}</small></button></td>`; }).join('');
    return `${bar}<tr><th><button class="linkname" data-line="${h(l.id)}">${h(l.label)}</button></th><td class="tot">${n2(tot)}</td>${cells}</tr>`;
  }).join('');
  const sumOf = Object.fromEntries(a.summary.map((x) => [x.month, x]));
  const all = sumMonths(a.months); // B44: totals are netted once over the whole time, like the Overview
  const footRow = (label, key) => `<tr class="total"><th><span class="tl">${label}${spark(a.summary.slice(-6).map((x) => x[key]), 56, 14)}</span></th><td class="tot">${n2(key in all ? all[key] : a.summary.reduce((x, s) => x + s[key], 0))}</td>${ms.map((m) => `<td>${n2(sumOf[m][key])}</td>`).join('')}</tr>`;
  const foot = state.section === 'income'
    ? [['Earned income', 'earned'], ['Total spent', 'spent'], ...(U.abroad ? [['Sent abroad (own money)', 'abroad']] : []), ['Saved', 'saved'], ...(U.savings ? [['Moved to savings, net', 'movedIn']] : []), ...(a.summary.some((x) => x.takenBack) || all.takenBack ? [['Taken back from savings', 'takenBack']] : []), ['Kept in account', 'keptIn'], ...(a.summary.some((x) => x.fromBalance) || all.fromBalance ? [['From earlier balance', 'fromBalance']] : [])].map(([l, k]) => footRow(l, k)).join('')
    : footRow('Total', state.section);
  // B53: every amount column is as wide as the widest amount in the table (five-digit totals included).
  const widest = Math.max(0, ...((rows + foot).match(/-?\d[\d.]*,\d\d/g) || []).map((x) => x.length));
  const numW = Math.ceil(widest * 10.5 + 24);
  const sm = WIDE.matches ? sumMonth() : null; // I53: on the Mac the summary card follows the month you click
  return `${topbar('Months', (SEG.find(([k]) => k === state.section) || [, ''])[1])}${seg}<div class="split">${WIDE.matches ? summaryColumn() : ''}${sm && ms.includes(sm) ? `<style>.grid.fixed tbody tr > :nth-child(${ms.indexOf(sm) + 3}), .grid.fixed tfoot tr > :nth-child(${ms.indexOf(sm) + 3}) { box-shadow: inset 0 0 0 999px color-mix(in srgb, var(--indigo) 8%, transparent); }</style>` : ''}<div class="tablewrap"><table class="grid fixed" style="--cols:${ms.length + 1};--numw:${numW}px"><colgroup><col class="c-line"><col class="c-num">${ms.map((m) => `<col class="c-num${m === sm ? ' selcol' : ''}">`).join('')}</colgroup><thead><tr><th>Line</th><th class="tot">Total</th>${ms.map((m) => `<th data-m="${m}"${sm ? ` data-summonth="${m}" title="Show ${h(monthLabel(m))} in the summary"` : ''}${m === sm ? ' class="selm"' : ''}>${monthLabel(m, true)}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${ms.length + 2}" class="fine">Nothing in this section yet.</td></tr>`}${state.section === 'variable' && rows ? `<tr class="addg"><th><button class="linkname" data-act="newgroup">＋ New group</button></th>${'<td></td>'.repeat(ms.length + 1)}</tr>` : ''}</tbody><tfoot>${foot}</tfoot></table></div>
</div>
  <p class="fine pad">Tap an amount to see its bookings and move any of them to another line; tap a line name to see it over time. Tinted amounts are well above that line's usual level. Small lines show the last six months.</p>`;
}
// Laptop: the month's totals beside the table, plus Transfers abroad by month.
function sumMonth() { const ms = state.agg.months; return ms.includes(state.sumMonth) ? state.sumMonth : ms[ms.length - 1]; }
function summaryColumn() {
  const a = state.agg; const m = sumMonth(); const s = a.summary.find((x) => x.month === m); const U = a.inUse || {};
  const row = (label, v, sec, cls = '') => `<li class="${cls}${sec && sec === state.section ? ' on' : ''}"${sec ? ` data-section="${sec}"` : ''}><span>${label}</span><b>${eur(v)}</b>${sec ? '<em>›</em>' : ''}</li>`;
  let second;
  if (U.abroad) {
    const abroad = a.summary.map((x) => x.abroadGross); const max = Math.max(1, ...abroad);
    second = `<section class="card"><h2>Transfers abroad</h2><div class="minibars">${a.summary.map((x) => `<button data-summonth="${x.month}" class="${x.month === m ? 'on' : ''}" title="${h(monthLabel(x.month))}: ${eur(x.abroadGross)}" aria-label="${h(monthLabel(x.month))}: ${eur(x.abroadGross)} sent abroad"><i style="height:${Math.max(2, x.abroadGross / max * 100).toFixed(0)}%"></i><span>${h(monthLabel(x.month, true))}</span></button>`).join('')}</div>
    <p class="fine">Sent in total: ${eur(abroad.reduce((x, y) => x + y, 0))}. Tap a bar to open that month.</p></section>`;
  } else {
    // I80: without transfers abroad, the second card shows where the month's variable money went.
    const by = {}; for (const t of a.rows) if (t.line && monthOf(t.date) === m && lineMeta(t.line).sec === 'variable') { const g = lineMeta(t.line).group || 'Other'; by[g] = (by[g] || 0) - t.amount; }
    const top = Object.entries(by).filter(([, v]) => v > 0.005).sort((x, y) => y[1] - x[1]).slice(0, 5); const max = top.length ? top[0][1] : 1;
    second = `<section class="card"><h2>Biggest categories</h2>${top.length ? `<ul class="hbars">${top.map(([g, v]) => `<li><button data-section="variable"><span>${h(g)}</span><b>${eur(v)}</b><i style="width:${(v / max * 100).toFixed(1)}%"></i></button></li>`).join('')}</ul><p class="fine">Variable spending in ${h(monthLabel(m))}. Click to open Variable.</p>` : '<p class="fine">No variable spending this month.</p>'}</section>`;
  }
  return `<aside class="sumcol"><section class="card"><h2>${h(monthLabel(m))}<small class="hint">Click a month in the table to show it here</small></h2><ul class="sumlist">
    ${row('Earned income', s.earned, 'income', 'lead')}${row('Fixed / recurring', -s.fixed, 'fixed')}${row('Variable', -s.variable, 'variable')}${U.onetime ? row('One-time', -s.onetime, 'onetime') : ''}${U.abroad ? row('Sent abroad, own money', -s.abroad, 'income') : ''}${row('Saved', s.saved, '', 'total')}</ul></section>
    ${second}</aside>`;
}
export function searchView() {
  return `<div class="pad"><input type="search" id="q" placeholder="Vendor, text, amount or note" value="${h(state.q)}" autocomplete="off"></div><div id="results">${searchResults()}</div>`;
}
export function searchResults() {
  const terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = searchHits();
  const shown = hit.slice(0, 80);
  return `${bulkBar(terms.length ? hit.length : 0)}<p class="fine pad">${terms.length ? `${hit.length} match${hit.length === 1 ? '' : 'es'}` : `All ${hit.length} bookings, newest first`}${hit.length > 80 ? ' · showing 80' : ''}</p>
  <ul class="results">${shown.map((t) => `<li><button data-tx="${h(t.id)}"><span><b>${h(t.vendor)}</b><small>${deDate(t.date)} · ${h(lineLabel(t.line))}${(state.settings.notes || {})[t.id] ? ` · ${h(state.settings.notes[t.id])}` : ''}</small></span><strong class="${t.amount > 0 ? 'pos' : ''}">${eur(t.amount)}</strong></button></li>`).join('')}</ul>`;
}

// ---------------- line detail (v20, I69) ----------------
// Tap a line name in Months: one sheet with that line over time. Bookings are moved by ticking them; never all at once.
export const ld = { line: null, month: null, sel: new Set(), moving: false, all: false };
const LD_CAP = 20; // long lines show the 20 most recent bookings first
const ldSign = (sec) => (['income', 'recv', 'passthrough', 'fromsav'].includes(sec) ? 1 : -1);
export function lineSheet(id) { ld.line = id; ld.month = null; ld.all = false; ld.sel = new Set(); ld.moving = false; sheet(lineHtml(), lineHtml); }
export function lineBack() { ld.moving = false; sheet(lineHtml(), lineHtml); }
export function lineHtml() {
  const a = state.agg; const meta = lineMeta(ld.line);
  if (!meta) return '<h2>Line</h2><p class="fine">This line no longer exists.</p><button class="btn" data-act="close">Done</button>';
  const sign = ldSign(meta.sec);
  const rows = a.rows.filter((t) => t.line === ld.line);
  const months = a.months.slice(-12);
  const sums = months.map((m) => rows.filter((t) => monthOf(t.date) === m).reduce((x, t) => x + sign * t.amount, 0));
  const max = Math.max(...sums.map(Math.abs), 1);
  const avg = months.length ? sums.reduce((x, y) => x + y, 0) / months.length : 0;
  const hi = months.length ? Math.max(...sums) : 0; const hiM = months[sums.indexOf(hi)];
  const last = sums.length ? sums[sums.length - 1] : 0; const lastM = months[months.length - 1];
  const sel = ld.month && months.includes(ld.month) ? ld.month : null;
  const shown = rows.filter((t) => !sel || monthOf(t.date) === sel).sort((x, y) => y.date.localeCompare(x.date));
  const diff = Math.round((last - avg) * 100) / 100;
  const own = meta.id.startsWith('c.');
  const trip = meta.id.startsWith('trip:'); // trip lines follow the trip dates: their bookings cannot be moved from here
  const listed = ld.all ? shown : shown.slice(0, LD_CAP);
  if (ld.moving) {
    const n = ld.sel.size;
    return `<h2>Move ${n} booking${n === 1 ? '' : 's'}</h2><p class="fine">From ${h(meta.label)} to the line you choose. ${n === 1 ? 'Only the booking you ticked moves.' : `Only the ${n} bookings you ticked move.`} You can undo this right after.</p>
    <form class="stack" data-act="ldmove" data-back="line"><label>Move to<select name="line" required><option value="">Choose a line…</option>${lineOptions('').replace('<optgroup label="Something else"><option value="__new">＋ New line…</option></optgroup>', '')}</select></label>
    <button class="btn primary">Move ${n} booking${n === 1 ? '' : 's'}</button></form>`;
  }
  const byMonth = {}; for (const t of listed) (byMonth[monthOf(t.date)] ||= []).push(t);
  return `<h2>${h(meta.label)}</h2><p class="ld-sub">${h(SECTIONS[meta.sec] || '')}${meta.group ? ` · ${h(meta.group)}` : ''} · ${rows.length} booking${rows.length === 1 ? '' : 's'}</p>
  ${rows.length ? `<div class="ld-bars" role="group" aria-label="Amount per month">${months.map((m, i) => `<button class="${m === sel ? 'on' : ''}" data-ldmonth="${m}" aria-pressed="${m === sel}" aria-label="${h(monthLabel(m))}: ${eur(sums[i])}"><i style="height:${Math.max(2, Math.abs(sums[i]) / max * 100).toFixed(0)}%"></i>${h(monthLabel(m, true))}</button>`).join('')}</div>
  <div class="ld-stats"><div><b>${eur(avg)}</b><span>Average per month</span></div><div><b>${eur(hi)}</b><span>Highest: ${h(monthLabel(hiM, true))}</span></div><div><b>${eur(last)}</b><span>${h(monthLabel(lastM, true))}, ${Math.abs(diff) < 0.005 ? 'same as average' : `${diff > 0 ? '+' : '−'}${eur(Math.abs(diff))} vs average`}</span></div></div>
  ${(() => { // I72: what feeds this line
    const st = state.settings; const gone = st.manualGone || {};
    const vk = live(st.vendorRules).filter(([, v]) => v === meta.id).map(([k]) => k);
    const names = vk.map((k) => (state.agg.rows.find((t) => t.vkey === k) || {}).vendor).filter(Boolean).slice(0, 4);
    const nt = live(st.txRules).filter(([id, v]) => v === meta.id && !gone[id]).length;
    const kr = ((st.profile || {}).rules || []).filter((x) => x.line === meta.id).length;
    const li = [vk.length ? `<li><span><b>${vk.length} vendor answer${vk.length === 1 ? '' : 's'}</b><small>${h(names.join(', '))}${vk.length > names.length ? ' …' : ''}</small></span></li>` : '', kr ? `<li><span><b>${kr} keyword rule${kr === 1 ? '' : 's'}</b></span></li>` : '', nt ? `<li><span><b>${nt} single-booking answer${nt === 1 ? '' : 's'}</b></span></li>` : ''].join('');
    return `<div class="ld-feed"><h3>What feeds this line</h3>${li ? `<ul class="manage">${li}</ul>` : '<p class="fine">Only the built-in rules put bookings here.</p>'}</div>`;
  })()}
  <div class="ld-head"><h3>${sel ? `${h(monthLabel(sel))} · ${shown.length} booking${shown.length === 1 ? '' : 's'}` : `All months · ${shown.length} booking${shown.length === 1 ? '' : 's'}`}</h3>${sel ? '<button class="link" data-ldmonth="">Show all months</button>' : ''}</div>
  <ul class="ld-list">${Object.entries(byMonth).map(([m, ts]) => `${sel ? '' : `<li class="ld-month"><h4>${h(monthLabel(m))}</h4></li>`}${ts.map((t) => `<li${trip ? ' class="notick"' : ''}>${trip ? '' : `<input type="checkbox" data-ldtick="${h(t.id)}" aria-label="Select ${h(t.vendor)}, ${deDate(t.date)}"${ld.sel.has(t.id) ? ' checked' : ''}>`}<div><b>${h(t.vendor)}</b><span>${deDate(t.date)}</span></div><strong>${eur(sign * t.amount)}</strong></li>`).join('')}`).join('')}</ul>${listed.length < shown.length ? `<button class="btn ld-all" data-act="ldall">Show all ${shown.length} bookings</button>` : ''}` : '<p class="fine">No bookings on this line yet.</p>'}
  ${trip ? '<p class="fine">Trip lines follow the trip dates in Settings, so their bookings are not moved from here.</p>' : ''}<div class="ld-actions">${trip ? '' : `<button class="btn primary" id="ld-move" data-act="ldmovego"${ld.sel.size ? '' : ' disabled'}>${ld.sel.size ? `Move ${ld.sel.size} booking${ld.sel.size === 1 ? '' : 's'}…` : 'Tick bookings to move them'}</button>`}${meta.id.startsWith('trip:') ? '' : `<button class="btn" data-renline="${h(meta.id)}">Rename</button>`}<button class="btn" data-act="close">Close</button></div>`;
}

// ---------------- picking a line ----------------
const ownBank = (t) => { const o = state.agg.rows.find((x) => x.id === t.ownPair); return o && o.bank ? o.bank : ''; };
export function lineOptions(selected) {
  const trips = (state.settings.trips || []).map((t) => ({ id: `trip:${t.name}`, sec: 'variable', label: lineLabel(`trip:${t.name}`) }));
  const L = [...lines(), ...trips];
  const order = ['fixed', 'variable', 'onetime', 'income', 'abroad', 'recv', 'passthrough', 'tosav', 'fromsav', 'offset', 'wallet'];
  const used = new Set((state.agg ? state.agg.rows : []).map((t) => t.line)); used.add(selected);
  const opt = (l) => `<option value="${h(l.id)}"${l.id === selected ? ' selected' : ''}>${h(l.label)}</option>`;
  const mine = order.map((sec) => { const ls = L.filter((l) => l.sec === sec && used.has(l.id)); return ls.length ? `<optgroup label="${h(SECTIONS[sec])}">${ls.map(opt).join('')}</optgroup>` : ''; }).join('');
  const more = order.map((sec) => { const ls = L.filter((l) => l.sec === sec && !used.has(l.id)); return ls.length ? `<optgroup label="More lines · ${h(SECTIONS[sec])}">${ls.map(opt).join('')}</optgroup>` : ''; }).join('');
  return '<optgroup label="Something else"><option value="__new">＋ New line…</option></optgroup>' + mine + more;
}
// B65: money coming in that sits on an expense line shows as a negative cost; offer an income line
function moneyInHint(t) {
  if (!(t.amount > 0) || !t.line) return '';
  const m = lineMeta(t.line); if (!m || !['fixed', 'variable', 'onetime'].includes(m.sec)) return '';
  const inc = lines().filter((l) => l.sec === 'income');
  return `<div class="sugg moneyin"><span class="lbl">This is money in. On “${h(lineLabel(t.line))}” it reduces your costs (shown as minus). If it is a refund, keep it. If it is income, move it:</span><label class="frow"><span>Move to an income line</span><select data-txline="${h(t.id)}" data-moneyin="1"><option value="" selected>Choose…</option>${inc.map((l) => `<option value="${h(l.id)}">${h(l.label)}</option>`).join('')}<option value="__new">＋ New line…</option></select></label></div>`;
}
export function txList(txs, allDefault = false, review = false) {
  return `<ul class="txs">${[...txs].sort((x, y) => y.date.localeCompare(x.date)).map((t) => {
    // I68: in Review, up to three suggested lines are one tap; the full list stays under "Other line…"
    const grp = review ? state.agg.review.filter((x) => x.vkey === t.vkey) : [t]; // I73: all of this shop's bookings, not only the one shown
    const same = review && !t.line ? sameShop(t, state.agg.rows, (id) => (lineMeta(id) || {}).sec) : null; // I84
    const sug = review && !t.line ? suggestLines(t, state.agg.rows, 8, grp).filter((id) => lineMeta(id) && !(same && id === same.line)).slice(0, 3) : [];
    return `<li>
    <div><b>${h(t.vendor)}</b><span>${deDate(t.date)}${t.cardDate && t.cardDate !== t.date ? ` · paid ${deDate(t.cardDate)}` : ''}${entryTag(t)}${t.ownPair ? ` · between your own accounts${ownBank(t) ? ` (${h(ownBank(t))})` : ''}` : ''}${t.bank ? ` · ${h(t.bank)}` : ''}</span></div>
    <strong class="${t.amount < 0 ? '' : 'pos'}">${eur(t.amount)}</strong>
    ${same && lineMeta(same.line) ? `<div class="sugg"><span class="lbl">Looks like a shop you already answered</span><div class="chips"><button class="same" data-suggest="${h(same.line)}" data-sugtx="${h(t.id)}">Same shop as “${h(same.vendor)}” · ${h(lineLabel(same.line))}</button></div></div>` : ''}
    ${sug.length ? `<div class="sugg"><span class="lbl">Suggested</span><div class="chips">${sug.map((id) => `<button data-suggest="${h(id)}" data-sugtx="${h(t.id)}">${h(lineLabel(id))}</button>`).join('')}</div></div>` : ''}
    <div class="fgroup">
      <label class="frow"><span>Line</span><select data-txline="${h(t.id)}">${t.line ? '' : `<option value="" selected>${sug.length ? 'Other line…' : 'Choose a line…'}</option>`}${lineOptions(t.line)}</select></label>
      <label class="frow sw"><span>Apply to every booking<small>Use this line for every booking from ${h(t.vendor)}</small></span><input type="checkbox" class="switch" data-txall="${h(t.id)}"${allDefault ? ' checked' : ''}></label>
      ${review ? '' : `<label class="frow"><span>Name<small>Shown instead of the shop name</small></span><input type="text" data-txname="${h(t.id)}" value="${h((state.settings.txNames || {})[t.id] || '')}" placeholder="${h(t.vendor)}" maxlength="80"></label>`}
      <label class="frow"><span>Note</span><input type="text" data-note="${h(t.id)}" value="${h((state.settings.notes || {})[t.id] || '')}" placeholder="e.g. birthday gift" maxlength="200"></label>
      ${isManual(t) ? `<button class="link" data-delentry="${h(t.id)}">Remove this entry</button>` : ''}
    </div>
    ${moneyInHint(t)}
    ${t.amount < 0 ? `<button class="link small" data-onetime="${h(t.id)}">Make this a one-time item…</button>` : ''}
    <details><summary>Booking text</summary><p>${h(t.text)}</p></details></li>`; }).join('')}</ul>`;
}
export async function assign(txId, lineId, allFromVendor) {
  const t = txById(txId); if (!t) return;
  const inReview = state.tab === 'review' && !t.line;
  await change(`Moved to ${lineLabel(lineId)}${allFromVendor ? `, for every booking from ${t.vendor}` : ''}`, (s) => {
    if (allFromVendor) { s.vendorRules[t.vkey] = lineId; delete s.txRules[t.id]; } else s.txRules[t.id] = lineId;
    // I68: the answered booking shrinks to one line (with Undo) instead of the page jumping on
    if (inReview) state.reviewDone = [...state.reviewDone.filter((d) => d.vkey !== t.vkey), { vkey: t.vkey, txId: t.id, line: lineId, vendor: t.vendor, label: lineLabel(lineId), all: !!allFromVendor }];
  });
}
// I68: undo one Review answer from its own row (independent of the order of other answers)
export async function undoReviewAnswer(i) {
  const d = state.reviewDone[i]; if (!d) return;
  state.reviewDone = state.reviewDone.filter((_, k) => k !== i);
  await change('Answer undone', (s) => { if (d.all) delete s.vendorRules[d.vkey]; else delete s.txRules[d.txId]; });
}
// B59: an answered row only stays while its answer exists (undone by the toast, the row or Manage: the row goes too).
const answerLives = (d) => (d.all ? (state.settings.vendorRules || {})[d.vkey] : (state.settings.txRules || {})[d.txId]) === d.line;
function answeredRows() {
  return state.reviewDone.map((d, i) => `<section class="card answered"><div class="done-row" role="status"><i class="ok" aria-hidden="true">✓</i><span><b>${h(d.vendor)}</b> → ${h(d.label)}<small>${d.all ? `Also every future booking from ${h(d.vendor)}` : 'This booking only'}</small></span><button class="link" data-reviewundo="${i}">Undo</button></div></section>`).join('');
}

// New line (any section). ctx = { txId, all } when created while categorising a booking.
export let pendingNew = null;
export function takePendingNew() { const c = pendingNew; pendingNew = null; return c; }
export function sectionSheet(id) {
  const l = state.settings.profile.lines.find((x) => x.id === id); if (!l) return;
  const groups = [...new Set(lines().filter((x) => x.sec === 'variable').map((x) => x.group).filter(Boolean))];
  sheet(`<h2>Move “${h(l.label)}” to another section</h2>
  <form class="stack" data-act="secline" data-id="${h(id)}">
    <label>Section<select name="sec">${USER_SECTIONS.map((s) => `<option value="${s}"${s === l.sec ? ' selected' : ''}>${h(SECTIONS[s])}</option>`).join('')}</select></label>
    <label class="grp"${l.sec === 'variable' ? '' : ' hidden'}>Group<select name="group"><option value="">No group</option>${groups.map((g) => `<option${g === l.group ? ' selected' : ''}>${h(g)}</option>`).join('')}</select></label>
    <p class="fine">All bookings on this line move with it. Totals spent and saved stay the same; only the section changes.</p>
    <button class="btn primary">Move</button>
  </form>`);
}
export function newLineSheet(ctx, presetSec = 'variable', presetName = '', presetGroup = '') {
  pendingNew = ctx;
  const groups = [...new Set(lines().filter((l) => l.sec === 'variable').map((l) => l.group).filter(Boolean))];
  sheet(`<h2>New line</h2>
  <form class="stack" data-act="newline">
    <label>Name<input name="label" required value="${h(presetName)}" placeholder="e.g. Netflix, Laptop, Kita fees"></label>
    <label>Section<select name="sec">${USER_SECTIONS.map((s) => `<option value="${s}"${s === presetSec ? ' selected' : ''}>${h(SECTIONS[s])}</option>`).join('')}</select></label>
    <label class="grp"${presetSec === 'variable' ? '' : ' hidden'}>Group<select name="group">${groups.map((g) => `<option${g === presetGroup ? ' selected' : ''}>${h(g)}</option>`).join('')}<option value="__newgroup">New group…</option></select></label>
    <label class="grp"${presetSec === 'variable' ? '' : ' hidden'}>New group name<input name="newgroup" placeholder="Only if you chose New group"></label>
    <button class="btn primary">Create${ctx ? ' and assign' : ''}</button>
    
  </form>`);
}
// v22.1 (I92): groups of Variable lines. A group exists while it has lines, so it disappears when its last line is moved out.
export const grp = { name: '' };
const varLines = () => lines().filter((l) => l.sec === 'variable');
export const groupNames = () => [...new Set(varLines().map((l) => l.group).filter(Boolean))];
export function groupSheet(name) { grp.name = name; sheet(groupHtml(), groupHtml); }
export function groupHtml() {
  const ls = varLines().filter((l) => (l.group || '') === grp.name);
  if (!ls.length) return `<h2>${h(grp.name)}</h2><p class="fine">This group has no lines left, so it is gone. A group disappears by itself when its last line is moved out.</p><button class="btn" data-act="close">Done</button>`;
  const rows = state.agg.rows; const n = (id) => rows.filter((t) => t.line === id).length;
  const total = -rows.filter((t) => ls.some((l) => l.id === t.line)).reduce((s, t) => s + t.amount, 0);
  return `<h2>${h(grp.name)}</h2><p class="fine">${ls.length} line${ls.length === 1 ? '' : 's'} · ${eur(total)} in total</p>
  <form class="stack" data-act="grpren" data-oldgrp="${h(grp.name)}"><label>Group name<input name="g" value="${h(grp.name)}" required autocomplete="off"></label><button class="btn primary">Save name</button></form>
  <h3 class="grp-lines">Lines in this group</h3>
  <ul class="manage">${ls.map((l) => `<li><span><b>${h(l.label)}</b><small>${n(l.id)} booking${n(l.id) === 1 ? '' : 's'}</small></span><span class="row"><button class="link" data-renline="${h(l.id)}">Rename</button><button class="link" data-grpmove="${h(l.id)}">Move</button></span></li>`).join('')}</ul>
  <div class="row"><button class="btn" data-act="newlinegrp">＋ New line in this group</button></div>
  <p class="fine">Every line can be renamed, also starter lines and lines from your rules file. Only the name changes: bookings, rules and totals stay the same. To remove this group, move all its lines to other groups; it then disappears by itself.</p>`;
}
export function moveGroupSheet(id) {
  const l = lineMeta(id); if (!l) return;
  sheet(`<h2>Move to another group</h2><p class="fine">Line: ${h(l.label)}</p>
  <form class="stack" data-act="grpmove" data-id="${h(id)}"><label>Group<select name="group">${groupNames().map((g) => `<option${g === l.group ? ' selected' : ''}>${h(g)}</option>`).join('')}<option value="__newgroup">New group…</option></select></label>
  <label class="grp" hidden>New group name<input name="newgroup" placeholder="Group name" autocomplete="off"></label>
  <p class="fine">Its bookings move with it. Totals spent and saved stay the same; only the group changes.</p><button class="btn primary">Move</button></form>`);
}
export function newGroupSheet() {
  sheet(`<h2>New group</h2><form class="stack" data-act="grpnew"><label>Group name<input name="g" required placeholder="e.g. Kids, Hobbies" autocomplete="off"></label>
  <p class="fine">Tick the lines that belong in it. You can add more lines later.</p>
  <div class="fgroup">${varLines().map((l) => `<label class="frow"><span>${h(l.label)}<small>now in ${h(l.group || 'No group')}</small></span><input type="checkbox" name="ln" value="${h(l.id)}"></label>`).join('')}</div>
  <button class="btn primary">Create group</button></form>`);
}
export function oneTimeSheet(txId) {
  const t = txById(txId); if (!t) return; const ot = lines().filter((l) => l.sec === 'onetime');
  sheet(`<h2>One-time item</h2><p class="fine">${h(t.vendor)} · ${deDate(t.date)} · ${eur(t.amount)}. Only this booking moves; other bookings from ${h(t.vendor)} stay where they are.</p>
  <form class="stack" data-act="onetime" data-tx="${h(txId)}">
    <label>Name the item<input name="label" value="" placeholder="e.g. New laptop" autocomplete="off"></label>
    <p class="fine">or add it to an existing one-time line:</p>
    <select name="existing"><option value="">—</option>${ot.map((l) => `<option value="${h(l.id)}">${h(l.label)}</option>`).join('')}</select>
    <button class="btn primary">Move to one-time</button>
    
  </form>`);
}
export function createLine(s, { label, sec, group }) {
  const id = `c.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  (s.profile ||= emptyProfile()).lines = [...(s.profile.lines || []), { id, sec, label, group: sec === 'variable' ? group : '' }];
  return id;
}

// ---------------- review ----------------
// B55: bookings whose answer or rule names a line from the rules file that is not loaded on this device.
export function rulesFileNotice() {
  const a = state.agg; const n = a.unknownLine.length; const c = a.orphanCount;
  const s = (k) => (k > 1 ? 's' : '');
  let text = '';
  if (a.oldRulesFile) text = 'Your rules file is from before v19.1. Tap to load the updated one before answering Review';
  else if (n) text = `${n} booking${s(n)} belong${n > 1 ? '' : 's'} to lines from your rules file, which is not loaded on this ${DEVICE}. Tap to load it`;
  else if (c) text = `${c} answer${s(c)} or rule${s(c)} belong${c > 1 ? '' : 's'} to lines from your rules file, which is not loaded on this ${DEVICE}. Tap to load it`;
  // I64: the notice opens the file picker straight away.
  return text ? `<button class="seal bad" data-act="pickrules">${text}</button>` : '';
}
export function reviewView() {
  state.reviewDone = state.reviewDone.filter(answerLives); // B59
  const byNewest = (x, y) => y.date.localeCompare(x.date);
  const r = [...state.agg.review].sort(byNewest); const f = [...state.agg.flags].sort(byNewest); const pf = [...state.agg.passFlags].sort(byNewest);
  const passHtml = pf.length ? `<section class="pad"><h1 class="h1">Forwarded abroad?</h1><p class="fine">Money came in from your savings account in a month when you also sent money abroad. If you passed it on, it is not a top-up and does not reduce your savings.</p></section>
  ${pf.map((t) => `<section class="card flag"><div><b>${h(t.vendor)}</b><span>${deDate(t.date)}, ${eur(t.abroad)} sent abroad that month</span></div><strong class="pos">${eur(t.amount)}</strong>
    <div class="row"><button class="btn primary" data-passyes="${h(t.id)}">Yes, forwarded</button><button class="btn" data-dismiss="${h(t.id)}">No, a top-up</button></div></section>`).join('')}` : '';
  const rf = rulesFileNotice() ? `<section class="pad">${rulesFileNotice()}</section>` : '';
  const done = answeredRows();
  if (!r.length && !f.length && !pf.length) return `${topbar('Review')}${rf}${done}<section class="empty small"><h1>Nothing to review</h1><p>Every booking matched a rule or one of your answers, and nothing looks like a one-time spend.</p></section>`;
  const byV = {};
  for (const t of r) (byV[t.vkey] ||= []).push(t);
  const nV = Object.keys(byV).length; const total = state.reviewDone.length + nV;
  // I85: card payments abroad that look like one trip
  const offer = r.length && !state.reviewSel ? tripOffer(r, state.agg.rows, state.settings.trips || []) : null;
  state.tripOffer = offer && !(state.tripOfferNo || new Set()).has(`${offer.from}|${offer.to}`) ? offer : null;
  const place = (() => { try { return state.tripOffer ? new Intl.DisplayNames(['en'], { type: 'region' }).of(state.tripOffer.country) : ''; } catch { return ''; } })();
  const tripHtml = state.tripOffer ? `<section class="card tripoffer"><h2>Looks like a trip</h2><p class="fine">${state.tripOffer.ids.length} card payments abroad between ${deDate(state.tripOffer.from)} and ${deDate(state.tripOffer.to)} are waiting in Review. Create a trip so they are counted as trip spending?</p>
    <form class="stack" data-act="tripoffer"><div class="fgroup"><label class="frow"><span>Trip name</span><input type="text" name="name" value="${h(place ? `Trip to ${place}` : 'Trip abroad')}" required maxlength="40"></label>
    <label class="frow"><span>From</span><input type="date" name="from" value="${h(state.tripOffer.from)}" required></label><label class="frow"><span>To</span><input type="date" name="to" value="${h(state.tripOffer.to)}" required></label></div>
    <button class="btn primary">Create trip and use it</button></form><button class="link" data-act="tripoffer-no">Not now</button></section>` : '';
  // I86: tick several shops and give them one line together
  const sel = state.reviewSel;
  const selHtml = () => {
    const keys = Object.keys(byV); const nb = [...sel].reduce((x, k) => x + (byV[k] ? byV[k].length : 0), 0);
    return `<section class="card"><ul class="txs">${keys.map((k) => { const ts = byV[k]; const tot = ts.reduce((x, t) => x + t.amount, 0); return `<li class="revpick${sel.has(k) ? ' on' : ''}"><div><label class="chk"><input type="checkbox" data-revtick="${h(k)}" data-n="${ts.length}"${sel.has(k) ? ' checked' : ''}> <b>${h(ts[0].vendor)}</b></label><span>${deDate(ts[0].date)} · ${ts.length} booking${ts.length === 1 ? '' : 's'}</span></div><strong class="${tot < 0 ? '' : 'pos'}">${eur(tot)}</strong></li>`; }).join('')}</ul></section>
    <div id="rev-apply"><form class="card stack" data-act="revapply"${sel.size ? '' : ' hidden'}><label class="frow"><span id="rev-lbl">One line for the ${sel.size} ticked shop${sel.size === 1 ? '' : 's'}</span><select name="line" required><option value="">Choose a line…</option>${lineOptions('').replace(/<optgroup label="Something else">.*?<\/optgroup>/s, '')}</select></label>
    <label class="frow sw"><span>Apply to every booking<small>Use it for these shops from now on</small></span><input type="checkbox" name="all" class="switch" checked></label>
    <button class="btn primary" id="rev-btn">Apply to ${sel.size} shop${sel.size === 1 ? '' : 's'} (${nb} booking${nb === 1 ? '' : 's'})</button><p class="fine">Can be undone with Undo.</p></form><p class="fine pad" id="rev-hint"${sel.size ? ' hidden' : ''}>Tick the shops that belong to the same line.</p></div>`;
  };
  const selBtn = r.length && nV > 1 ? `<section class="pad"><button class="btn" data-act="revselect">${sel ? 'Cancel' : 'Select several'}</button></section>` : '';
  return `${topbar('Review')}${rf}${passHtml}${r.length ? `<section class="pad"><h1 class="h1">Unknown vendors${total > 1 ? ` <span class="rv-count" aria-label="${state.reviewDone.length + 1} of ${total}">${state.reviewDone.length + 1} of ${total}</span>` : ''}</h1><p class="fine"><b>${nV} shop${nV === 1 ? '' : 's'} to answer · ${r.length} booking${r.length === 1 ? '' : 's'}.</b> Pick a line once; with "Apply to every booking" ticked, the app uses it for this vendor from now on.</p></section>
  ${selBtn}${tripHtml}${done}${sel ? selHtml() : Object.values(byV).map((ts) => `<section class="card">${txList(ts.slice(0, 1), true, true)}${ts.length > 1 ? `<p class="fine">${ts.length} bookings from this vendor: ${ts.map((t) => eur(t.amount)).join(', ')}</p>` : ''}</section>`).join('')}` : done}
  ${f.length ? `<section class="pad"><h1 class="h1">Possible one-time items</h1><p class="fine">These are at least three times the usual amount for their line.</p></section>
  ${f.map((t) => `<section class="card flag"><div><b>${h(t.vendor)}</b><span>${deDate(t.date)} · ${h(lineLabel(t.line))} · usually around ${eur(t.median)}</span></div><strong>${eur(t.amount)}</strong>
    <div class="row"><button class="btn primary" data-onetime="${h(t.id)}">One-time…</button><button class="btn" data-dismiss="${h(t.id)}">Regular spend</button></div></section>`).join('')}` : ''}`;
}

// ---------------- data ----------------
export function dataView() {
  if (lock.demo) return `${topbar('Data')}<div class="data-grid"><section class="card"><h2>Demo mode</h2><p class="fine">Importing, exporting, cloud sync and backups are turned off while the demo is on. Exit the demo in Settings to use them.</p></section></div>`;
  const rec = reconcile(state.tx, pdfStatements());
  const cps = state.statements.filter((s) => s.kind === 'checkpoint');
  const anchor = rec[0];
  const cpRows = cps.map((c) => {
    if (!anchor) return `<li><div><b>CSV ${deDate(c.date)}</b><span>Add a PDF statement to check</span></div></li>`;
    const computed = Math.round((anchor.open + state.tx.filter((t) => t.source !== 'manual' && !t.bank && t.date >= anchor.from && t.date <= c.date).reduce((a, t) => a + t.amount, 0)) * 100) / 100;
    const ok = Math.abs(computed - c.close) < 0.005;
    return `<li class="${ok ? 'ok' : 'bad'}"><div><b>Balance on ${deDate(c.date)} (CSV)</b><span>${ok ? 'Ties' : `Off by ${eur(computed - c.close)}`}</span></div><p>Computed ${n2(computed)} · bank ${n2(c.close)}</p></li>`;
  }).join('');
  const s = state.settings; const d = daysSince(state.lastBackup);
  const nAns = live(s.vendorRules).length + live(s.txRules).filter(([id]) => !(s.manualGone || {})[id]).length;
  const own = (s.profile?.lines || []).filter((l) => l.id.startsWith('c.')).length;
  return `${topbar('Data')}<div class="data-grid"><section class="card wide">
    <h2>Add statements</h2>
    <p class="fine">PDF Kontoauszug or CSV export. Overlapping files are fine: bookings already stored are skipped.${WIDE.matches ? ' On the Mac you can also drop files anywhere on this window.' : ''}</p>
    <label class="btn primary">Choose files<input type="file" accept=".pdf,.csv,.json,application/pdf,text/csv,application/json" multiple data-act="import" hidden></label>
  </section>${cloudCard()}
  <section class="card"><h2>Help with a problem</h2><p class="fine">Copies a description of what the app shows, with names, shops, dates and exact amounts replaced, so you can paste it to Claude or Gemini without real data.</p><button class="btn" data-act="debuginfo">Copy anonymised debug info</button></section>
  <section class="card">
    <h2>Your rules and answers</h2>
    <p class="fine">${s.profile ? `${(s.profile.rules || []).length} rules from your rules file, ` : 'No rules file loaded, '}${nAns} answer${nAns === 1 ? '' : 's'} from Review, ${own} line${own === 1 ? '' : 's'} you created. All of it lives only on your devices, in your encrypted vault, your backups and the exported rules file.</p>
    <div class="row"><button class="btn" data-act="manage">Manage</button><button class="btn" data-act="newline">New line</button><button class="btn" data-act="exportrules">Export rules</button><label class="btn">Load rules file<input type="file" accept=".json,application/json" data-act="import" hidden></label></div>
  </section>
  <section class="card">
    <h2>Backup</h2>
    <p class="fine">${d === null ? 'No backup yet.' : `Last backup: ${d === 0 ? 'today' : `${d} day${d > 1 ? 's' : ''} ago`}.`} With cloud sync on, your encrypted vault is the backup; this file is an extra copy you can keep in Files or iCloud Drive.</p>
    <div class="row"><button class="btn primary" data-act="backup">Export backup</button><label class="btn">Restore backup<input type="file" accept=".json,application/json" data-act="import" hidden></label></div>
  </section>
  <section class="card">
    <h2>Excel workbook</h2>
    <p class="fine">Fixed, Variable Expenses, One-Time, Income &amp; Transfers (with the savings summary), plus Reconciliation and all transactions.</p>
    <button class="btn primary" data-act="excel">Export Excel</button>
  </section>
  <section class="card wide">
    <h2>Reconciliation</h2>
    ${rec.length || cpRows ? `<ul class="recon-list">${[...rec].reverse().map((x) => { const ok = Math.abs(x.diff) < 0.005 && x.chainOk; return `<li class="${ok ? 'ok' : 'bad'}"><div><b>${deDate(x.from)} – ${deDate(x.to)}</b><span>${ok ? 'Ties' : Math.abs(x.diff) >= 0.005 ? `Off by ${eur(x.diff)}` : `Gap: opening ≠ ${deDate(x.gapFrom)} closing`}</span></div><p>${n2(x.open)} − ${n2(-x.debits)} + ${n2(x.credits)} = <b>${n2(x.computed)}</b> · bank: ${n2(x.close)}</p></li>`; }).join('')}${cpRows}</ul>` : '<p class="fine">Import a PDF statement to see the balance check.</p>'}
  </section></div>
  <p class="fine pad">Finances ${APP_VERSION}. ${state.tx.length} bookings stored on this device. Works offline; nothing is sent anywhere.</p>`;
}

// ---------------- settings (v18): everything that controls how the app looks and behaves ----------------
const opts = (label, list, cur, attr) => `<div class="modes opts" role="group" aria-label="${label}">${list.map(([k, l]) => `<button data-${attr}="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>`;
function demoCard() {
  if (lock.demo) return `<section class="card"><h2>Demo mode is on</h2><p class="fine">You are looking at made-up data. Changes you make here are not kept. Your own data is encrypted and hidden until you exit.</p><button class="btn primary" data-act="exitdemo">Exit demo</button></section>`;
  return `<section class="card"><h2>Demo mode</h2><p class="fine">Show the app to others with made-up data. Your own data is encrypted and hidden until you exit with ${lock.on ? (isPhone ? 'Face ID' : 'Touch ID') : 'your vault passphrase'}. Import, export, sync and backups are off during the demo, and demo changes are not kept.</p><button class="btn" data-act="startdemo">Start demo</button></section>`;
}
export function settingsView() {
  const s = state.settings;
  const synced = cloudReady() && cloud.meta && cloud.meta.fileId;
  const lockHtml = synced ? lockCard() : `<section class="card"><h2>App lock</h2><p class="fine">Encrypt the data on this ${DEVICE} and open the app with Face ID or Touch ID. Turn on cloud sync in Data first, so your data can always be restored with your passphrase.</p><button class="btn" data-tab="data">Go to Data</button></section>`;
  return `${topbar('Settings')}<div class="data-grid">${lock.demo ? '' : lockHtml}${demoCard()}
  <section class="card">
    <h2>Appearance</h2>
    <div class="theme-row"><label for="layout">Layout</label>
      <select id="layout" data-act="layout">${LAYOUTS.map(([k, l]) => `<option value="${k}"${currentLayout() === k ? ' selected' : ''}>${l}${k === 'classic' ? ' (default)' : ''}</option>`).join('')}</select></div>
    <p class="fine">${h(LAYOUTS.find(([k]) => k === currentLayout())[2])}. The themes below are the ones that fit this layout.</p>
    <div class="theme-row"><label for="palette">Theme</label><span class="dots" aria-hidden="true">${(PALETTES.find(([k]) => k === currentPalette()) || PALETTES[0])[3].map((c) => `<i style="background:${c}"></i>`).join('')}</span>
      <select id="palette" data-act="palette">${themesFor(currentLayout()).map((k) => PALETTES.find(([x]) => x === k)).filter(Boolean).map(([k, l]) => `<option value="${k}"${currentPalette() === k ? ' selected' : ''}>${l}${k === themesFor(currentLayout())[0] ? ' (default)' : ''}</option>`).join('')}</select></div>
    <p class="fine">${h((PALETTES.find(([k]) => k === currentPalette()) || PALETTES[0])[2])}. Every theme has a light and a dark version.</p>
    <span class="lbl">Light or dark</span>
    ${opts('Light or dark', THEMES, currentTheme(), 'themeset')}
    <p class="fine">Auto follows your phone or laptop setting.</p>
  </section>
  <section class="card">
    <h2>Motion</h2>
    ${opts('Motion', MOTIONS, motion.mode, 'motionset')}
    <p class="fine">${motion.mode === 'reduced' ? 'Reduced: screens cross-fade, nothing slides, stretches or zooms.' : 'Full: the tab highlight glides, icons animate and cards rise into place.'}</p>
  </section>
  <section class="card">
    <h2>Animation speed</h2>
    ${opts('Animation speed', SPEEDS, motion.speed, 'speedset')}
    <p class="fine">How long each animation takes. Applies to both Full and Reduced.</p>
  </section>
  <h2 class="group-head">Data settings</h2>
  ${lock.demo ? '' : cashCard()}
  <section class="card">
    <h2>Months table</h2>
    <label class="frow sw"><span>Skip months with nothing in them<small>Months hides any month column that has no bookings in the section you are viewing. Totals still count every month.</small></span><input type="checkbox" class="switch" data-skipempty${s.skipEmptyMonths ? ' checked' : ''}></label>
  </section>
  <section class="card">
    <h2>Tracking starts</h2>
    <form class="row" data-act="start"><input type="month" name="start" value="${h(s.startMonth || '')}"><button class="btn">Save</button></form>
  </section>
  <section class="card">
    <h2>Trips</h2>
    <p class="fine">Spend paid between these dates gets its own trip line: restaurants only, or all variable spend.</p>
    <ul class="trips">${(s.trips || []).map((t, i) => `<li><span>${h(t.name)}<small>${t.scope === 'all' ? 'All variable spend' : 'Restaurants only'}</small></span><span>${deDate(t.from)} – ${deDate(t.to)}</span><button class="link" data-deltrip="${i}">Remove</button></li>`).join('')}</ul>
    <form class="tripform" data-act="addtrip"><input name="name" placeholder="Trip name" required><input name="from" type="date" required><input name="to" type="date" required><label class="check span"><input type="checkbox" name="all"> Include all variable spend, not just restaurants</label><button class="btn">Add trip</button></form>
  </section>
  ${lock.demo ? '' : `<h2 class="group-head">Danger zone</h2>
  <section class="card danger">
    <h2>Erase data on this ${DEVICE}</h2>
    <p class="fine">Removes all bookings, statements, rules and answers. Export a backup first.</p>
    <button class="btn warn" data-act="wipe">Erase everything</button>
  </section>`}</div>
  <p class="fine pad">Finances ${APP_VERSION}. These settings are kept on this ${DEVICE} only.</p>`;
}

export function manageSheet() { sheet(manageHtml(), manageHtml); }
export function manageHtml() {
  const s = state.settings;
  const v = live(s.vendorRules);
  const b = live(s.txRules).filter(([id]) => !(s.manualGone || {})[id]); // answers of removed entries stay out of sight
  const own = (s.profile?.lines || []).filter((l) => l.id.startsWith('c.'));
  const nDis = live(s.flagDismissed).length;
  const usage = (id) => state.agg.rows.filter((t) => t.line === id).length;
  const ur = userRules();
  return `<h2>Your answers and lines</h2>
  <h3>Keyword rules (${ur.length})</h3>
  ${ur.length ? `<ul class="manage">${ur.map((r) => `<li><span><b>"${h(r.label)}"${r.sign ? ` <small>${r.sign === '+' ? 'money in' : 'money out'}</small>` : ''}</b><small>→ ${h(lineLabel(r.line))} · ${ruleMatches(r.label, r.sign).length} bookings</small></span><button class="link" data-delrule="${h(r.label)}|${h(r.sign || '')}">Remove</button></li>`).join('')}</ul>` : '<p class="fine">None yet. A keyword rule catches every booking whose text contains certain words, even when the shop name varies.</p>'}
  <button class="btn" data-act="newrule">New keyword rule</button>
  <h3>Vendor answers (${v.length})</h3>
  ${v.length ? `<ul class="manage">${v.map(([k, id]) => `<li><span><b>${h(k)}</b><small>→ ${h(lineLabel(id))}</small></span><button class="link" data-delvendor="${h(k)}">Remove</button></li>`).join('')}</ul>` : '<p class="fine">None yet.</p>'}
  <h3>Single-booking answers (${b.length})</h3>
  ${b.length ? `<ul class="manage">${b.map(([id, line]) => { const t = txById(id); return `<li><span><b>${h(t ? t.vendor : id)}</b><small>${t ? `${deDate(t.date)} · ${eur(t.amount)} ` : ''}→ ${h(lineLabel(line))}</small></span><button class="link" data-deltx="${h(id)}">Remove</button></li>`; }).join('')}</ul>` : '<p class="fine">None yet.</p>'}
  <h3>Lines you created (${own.length})</h3>
  ${own.length ? `<ul class="manage">${own.map((l) => `<li><span><b>${h(l.label)}</b><small>${h(SECTIONS[l.sec])}${l.group ? ` · ${h(l.group)}` : ''} · ${usage(l.id)} booking${usage(l.id) === 1 ? '' : 's'}</small></span><span class="row"><button class="link" data-renline="${h(l.id)}">Rename</button><button class="link" data-secline="${h(l.id)}">Section</button><button class="link danger" data-delline="${h(l.id)}">Remove</button></span></li>`).join('')}</ul>` : '<p class="fine">None yet.</p>'}
  ${nDis ? `<h3>Confirmed as regular spend (${nDis})</h3><button class="link" data-act="resetflags">Show these as possible one-time items again</button>` : ''}
  <p class="fine">Removing an answer sends its bookings back to the rules (or to Review if no rule matches). Every change can be undone.</p>
  <button class="btn" data-act="close">Done</button>`;
}

export function showImportReport(r) {
  const review = state.agg.review.length;
  sheet(`<h2>${r.errors.length && !r.added && !r.files.length ? 'Import failed' : 'Import finished'}</h2>
    <ul class="report">${r.files.map((f) => `<li>${h(f)}</li>`).join('')}${r.errors.map((e) => `<li class="bad">${h(e)}</li>`).join('')}</ul>
    ${r.added || r.dup ? `<p>${r.added} new booking${r.added === 1 ? '' : 's'} added${r.dup ? `, ${r.dup} duplicate${r.dup === 1 ? '' : 's'} skipped` : ''}.${review ? ` ${review} need${review === 1 ? 's' : ''} review.` : ''}</p>` : ''}
    ${r.undoable ? '<button class="btn" data-act="undo">Undo loading the rules file</button>' : ''}
    ${r.added ? '<p class="fine">Save a backup now so these bookings survive if Safari clears its storage.</p><button class="btn primary" data-act="backup">Export backup</button>' : ''}
    ${review || state.agg.flags.length || state.agg.passFlags.length ? '<button class="btn" data-act="goreview">Open Review</button>' : ''}
    <button class="btn" data-act="close">Done</button>`);
}


// I60: the text is shown first, then copied with one tap
export function debugSheet() {
  sheet(`<h2>Copy anonymised debug info</h2><p class="fine">Names, shops, dates and exact amounts are replaced. Nothing leaves this device until you paste it somewhere.</p>
    <textarea id="dbg-text" class="dbg" readonly rows="12">${h(debugInfo(APP_VERSION))}</textarea>
    <button class="btn primary" data-act="copydebug">Copy</button><button class="btn" data-act="close">Close</button>`);
}
