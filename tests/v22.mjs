// v22 checks: I91 "Keep in your account" tile. Mock data only (ledger values).
import { serve, launch, open, confirmDialog, PHONE, MAC } from './lib.mjs';
import { reporter } from './report.mjs';
import { bankCsv, rulesFile, BASIC } from './mock.mjs';
import { aggregate, DEFAULT_SETTINGS } from '../model.js';
import { dueThisMonth } from '../insights.js';
const { ok, done } = reporter();

const R = (id, date, amount, vendor) => ({ id, date, amount, vendor, text: vendor, vkey: vendor.toUpperCase(), cardDate: null });
const settings = () => { const s = structuredClone(DEFAULT_SETTINGS); s.vendorRules = { 'SHOP B': 'fx.rent', 'SHOP A': 'fx.mobile', 'TEST ONLINE STORE': 'fx.subscription', 'TEST CAFE': 'fx.internet' }; return s; };
const rows = [
  R('r1', '2026-03-01', -1500, 'Shop B'), R('r2', '2026-04-01', -1500, 'Shop B'), R('r3', '2026-05-01', -1500, 'Shop B'),
  R('m1', '2026-03-15', -45.9, 'Shop A'), R('m2', '2026-04-15', -45.9, 'Shop A'),
  R('q1', '2026-03-15', -100, 'Test Online Store'), R('q2', '2026-06-15', -100, 'Test Online Store'),
  R('o1', '2026-05-01', -12.5, 'Test Cafe'),
];
const agg = aggregate(rows, settings());
const D = (y, m, d) => new Date(y, m - 1, d);
{
  const d = dueThisMonth(agg, D(2026, 6, 10));
  ok('I91: only payments whose usual day is today or later are counted', d.items.length === 1 && d.items[0].line === 'fx.mobile' && d.total === 45.9, JSON.stringify(d));
  const d1 = dueThisMonth(agg, D(2026, 6, 1));
  ok('I91: on the usual day itself the payment is still counted, in day order', d1.items.map((x) => x.line).join() === 'fx.rent,fx.mobile' && d1.total === 1545.9, JSON.stringify(d1.items));
  const d2 = dueThisMonth(agg, D(2026, 5, 20));
  ok('I91: a payment already booked this month is not counted but shown as paid', d2.items.length === 0 && d2.paidCount === 2 && d2.paidTotal === 1512.5, JSON.stringify(d2));
  ok('I91: a line with one month of history has no rhythm and is ignored', !dueThisMonth(agg, D(2026, 6, 1)).items.some((x) => x.line === 'fx.internet'));
  const dq = dueThisMonth(agg, D(2026, 9, 10));
  ok('I91: a quarterly payment is due only in its own month', dq.items.some((x) => x.line === 'fx.subscription' && x.amount === 100) && !dueThisMonth(agg, D(2026, 7, 10)).items.some((x) => x.line === 'fx.subscription'));
  ok('I91: statements older than last month are too old to say what is due (stale)', dueThisMonth(agg, D(2026, 9, 10)).stale === true && dueThisMonth(agg, D(2026, 6, 10)).stale === false);
  ok('I91: nothing is counted when the usual day has passed and nothing is booked', dueThisMonth(agg, D(2026, 6, 28)).items.length === 0);
}
// Gemini review fixes (F1, F2) and more cases (I3)
{
  const mk = (rs) => aggregate(rs, settings());
  const future = mk([...rows, R('f1', '2026-08-01', -1500, 'Shop B')]);
  const df = dueThisMonth(future, D(2026, 6, 1));
  ok('F1: a booking dated after today does not hide the line (earlier months still give the rhythm)', df.items.some((x) => x.line === 'fx.rent' && x.amount === 1500), JSON.stringify(df.items));
  const multi = mk([R('a1', '2026-03-01', -10, 'Shop B'), R('a2', '2026-03-15', -20, 'Shop B'), R('a3', '2026-04-01', -10, 'Shop B'), R('a4', '2026-04-15', -20, 'Shop B')]);
  ok('F2: a line with several bookings is counted while its latest usual day is still ahead', dueThisMonth(multi, D(2026, 5, 1)).items[0]?.amount === 30);
  ok('F2: a line with several bookings is dropped once its latest usual day has passed', dueThisMonth(multi, D(2026, 5, 20)).items.length === 0);
  const eom = mk([R('e1', '2026-01-31', -45.9, 'Shop A'), R('e2', '2026-03-31', -45.9, 'Shop A')]);
  const de = dueThisMonth(eom, D(2026, 5, 30));
  ok('I3: the usual day is capped to the month length (a 31st booking day stays 31 in a 31-day month; a passed 28th is dropped)', de.items.length === 1 && de.items[0].day === 31 && dueThisMonth(mk([R('e1', '2026-01-31', -45.9, 'Shop A'), R('e2', '2026-02-28', -45.9, 'Shop A')]), D(2026, 4, 29)).items.length === 0);
  const half = mk([R('h1', '2026-03-01', -100, 'Test Online Store'), R('h2', '2026-09-01', -100, 'Test Online Store')]);
  ok('I3: a half-yearly payment is due only in its own month', dueThisMonth(half, D(2027, 3, 1)).items.length === 1 && dueThisMonth(half, D(2026, 12, 1)).items.length === 0);
  const quiet = mk([R('s1', '2026-03-15', -45.9, 'Shop A'), R('s2', '2026-04-15', -45.9, 'Shop A')]);
  ok('I3: a line that has gone quiet for more than three gaps is not counted', dueThisMonth(quiet, D(2026, 9, 1)).items.length === 0);
  ok('I3: with no bookings at all the tile data is empty', (() => { const d = dueThisMonth(mk([]), D(2026, 6, 1)); return d.items.length === 0 && d.known === 0; })());
}
const { port } = await serve(); const b = await launch();
const csvFile = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
const rulesF = { name: 'rules_test.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(rulesFile())) };
for (const [dn, vp] of [['iPhone', PHONE], ['Mac', MAC]]) for (const scheme of ['light', 'dark']) {
  const N = `${dn} ${scheme}`;
  const p = await open(b, port, vp, { load: false, scheme });
  await p.setInputFiles('input[data-act=import]', [csvFile('statement_test_2026-03.csv', bankCsv('2026-03', BASIC('2026-03'))), csvFile('statement_test_2026-04.csv', bankCsv('2026-04', BASIC('2026-04'))), rulesF]);
  await confirmDialog(p); await p.waitForSelector('#sheet:not([hidden]) .report', { timeout: 30000 }); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  ok(`${N}: I91 no tile while no fixed line has a rhythm`, (await p.$$('.keep')).length === 0);
  await p.evaluate(() => { const a = window.__app; a.state.settings.vendorRules['SHOP B'] = 'fx.rent'; a.state.today = new Date(2026, 4, 1); a.refresh(); });
  await p.waitForTimeout(300);
  const t = await p.evaluate(() => { const k = document.querySelector('.keep'); return k ? { text: k.textContent, after: k.previousElementSibling && k.previousElementSibling.className, over: document.documentElement.scrollWidth > document.documentElement.clientWidth } : null; });
  ok(`${N}: I91 the tile shows the fixed payment still due`, t && /Keep in your account/.test(t.text) && /1\.500,00/.test(t.text) && /1 fixed payment until/.test(t.text), t && t.text.slice(0, 160));
  ok(`${N}: I91 the tile sits directly under the savings card`, t && /hero/.test(t.after), t && t.after);
  ok(`${N}: I91 no sideways scrolling`, t && !t.over);
  await p.evaluate(() => { window.__app.state.today = new Date(2026, 4, 20); window.__app.refresh(); }); await p.waitForTimeout(300);
  const t2 = await p.evaluate(() => { const k = document.querySelector('.keep'); return k ? k.textContent : null; });
  ok(`${N}: I91 after the usual day it says nothing more is due`, t2 && /Nothing more is due/.test(t2), t2);
  ok(`${N}: no errors (I91)`, p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}
await b.close(); done();
