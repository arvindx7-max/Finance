// v21.3 checks: B65, I88, I89, I90. Mock data only (ledger values).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { serve, launch, open, confirmDialog, PHONE, MAC } from './lib.mjs';
import { reporter } from './report.mjs';
import { bankCsv, rulesFile, BASIC } from './mock.mjs';
import { aggregate, DEFAULT_SETTINGS } from '../model.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { ok, done } = reporter();

// ---------- unit: a name typed for a booking changes the shown name, not the shop key
{
  const s = structuredClone(DEFAULT_SETTINGS); s.txNames = { x1: 'Test note' };
  const tx = [{ id: 'x1', date: '2026-03-01', amount: 45.9, text: 'Shop A', vendor: 'Shop A', vkey: 'SHOP A', cardDate: null }];
  const r = aggregate(tx, s).rows[0];
  ok('I88: a typed name replaces the shown shop name', r.vendor === 'Test note');
  ok('I88: the shop key stays the same, so answers still match', r.vkey === 'SHOP A');
}
// ---------- icons
{
  const files = ['apple-touch-icon-v213.png', 'icon-v213-192.png', 'icon-v213-512.png', 'icon-v213-maskable-512.png', 'favicon-v213-32.png'];
  ok('I90: new icon files exist', files.every((f) => fs.existsSync(path.join(ROOT, f))));
  ok('I90: icon files of v21 are gone (new names, no stale cache)', ['apple-touch-icon-v21.png', 'icon-v21-192.png', 'icon-v21-512.png'].every((f) => !fs.existsSync(path.join(ROOT, f))));
  const man = fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'), idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  ok('I90: manifest, index and service worker use the new names', ['icon-v213-192.png', 'icon-v213-512.png', 'icon-v213-maskable-512.png'].every((f) => man.includes(f)) && idx.includes('apple-touch-icon-v213.png') && idx.includes('favicon-v213-32.png') && ['icon-v213-192.png', 'icon-v213-512.png', 'apple-touch-icon-v213.png'].every((f) => sw.includes(f)));
}
const { port } = await serve(); const b = await launch();
{
  const p = await (await b.newContext()).newPage(); await p.goto(`http://localhost:${port}/index.html`);
  const res = await p.evaluate(async () => { const img = new Image(); img.src = 'apple-touch-icon-v213.png'; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; const strong = []; for (let i = 0; i < d.length; i += 4) { const dist = Math.hypot(d[i] - 252, d[i + 1] - 246, d[i + 2] - 236); if (dist > 235) strong.push([d[i], d[i + 1], d[i + 2]]); } const off = strong.filter(([r, g, bl]) => Math.abs(r - 0x3b) > 40 || Math.abs(g - 0x5b) > 40 || Math.abs(bl - 0xdb) > 40).length; return { strong: strong.length, off, corner: [...x.getImageData(2, 2, 1, 1).data].join(',') }; });
  ok('I90: the mark is one solid colour (no gradient)', res.strong > 300 && res.off === 0, JSON.stringify(res));
  ok('I90: plain light background', res.corner === '252,246,236,255', res.corner);
  await p.context().close();
}
// ---------- browser
const csvFile = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
const rulesF = { name: 'rules_test.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(rulesFile())) };
const ROWS = [['15', 'Gutschrift', 'Shop A', 'Shop A', 45.9], ['15', 'Kartenzahlung', 'Test Cafe', 'Test Cafe', -12.5]];
const openWith = async (vp, scheme) => {
  const p = await open(b, port, vp, { load: false, scheme });
  await p.setInputFiles('input[data-act=import]', [csvFile('statement_test_2026-03.csv', bankCsv('2026-03', [...BASIC('2026-03'), ...ROWS])), rulesF]);
  await confirmDialog(p); await p.waitForSelector('#sheet:not([hidden]) .report', { timeout: 30000 }); await p.keyboard.press('Escape'); await p.waitForTimeout(400); return p;
};
const openTx = async (p, q, id) => { await p.click('[data-act=search]'); await p.waitForSelector('#q'); await p.fill('#q', q); await p.waitForTimeout(300); await p.click(`[data-tx="${id}"]`); await p.waitForSelector('#sheet:not([hidden]) .txs'); };
for (const [dn, vp] of [['iPhone', PHONE], ['Mac', MAC]]) for (const scheme of ['light', 'dark']) {
  const N = `${dn} ${scheme}`;
  let p = await openWith(vp, scheme);
  const ids = await p.evaluate(() => { const r = window.__app.state.agg.rows; const a = r.find((t) => t.amount === 45.9), c = r.find((t) => t.amount === -12.5); window.__app.state.settings.txRules[a.id] = 'v.drugstore'; window.__app.state.settings.txRules[c.id] = 'v.drugstore'; window.__app.refresh(); return { a: a.id, c: c.id }; });
  await openTx(p, 'Shop A', ids.a);
  ok(`${N}: B65 money in on an expense line shows the hint`, (await p.$$('#sheet .moneyin')).length === 1);
  ok(`${N}: B65 the hint offers income lines`, (await p.$$('#sheet .moneyin option')).length >= 3);
  const first = await p.evaluate(() => document.querySelector('#sheet [data-txline]:not(.x)').closest('.fgroup').querySelector('select').querySelector('optgroup').label);
  ok(`${N}: I88 "New line…" is at the top of the line picker`, first === 'Something else', first);
  await p.selectOption('#sheet .moneyin select', '__new'); await p.waitForSelector('form[data-act=newline]');
  const nl = await p.evaluate(() => ({ sec: document.querySelector('form[data-act=newline] select[name=sec]').value, hidden: [...document.querySelectorAll('form[data-act=newline] label.grp')].every((e) => e.hidden) }));
  ok(`${N}: I1 "New line…" from the money-in hint presets the Income section`, nl.sec === 'income', JSON.stringify(nl));
  ok(`${N}: F3 the Group choice is hidden for a non-Variable section`, nl.hidden);
  await p.selectOption('form[data-act=newline] select[name=sec]', 'variable');
  ok(`${N}: F3 the Group choice shows when Variable is chosen`, await p.evaluate(() => [...document.querySelectorAll('form[data-act=newline] label.grp')].every((e) => !e.hidden)));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await openTx(p, 'Shop A', ids.a);
  await p.selectOption('#sheet .moneyin select', 'in.employerOther'); await p.waitForTimeout(500);
  const ln = await p.evaluate((id) => window.__app.state.agg.rows.find((t) => t.id === id).line, ids.a);
  ok(`${N}: B65 one choice moves it to an income line`, ln === 'in.employerOther', ln);
  const hint2 = await p.evaluate(() => document.querySelectorAll('#sheet .moneyin').length);
  ok(`${N}: B65 no hint once it is on an income line`, hint2 === 0);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await openTx(p, 'Test Cafe', ids.c);
  ok(`${N}: B65 no hint for money out`, (await p.$$('#sheet .moneyin')).length === 0);
  ok(`${N}: I88 the booking sheet has a free-text name field`, (await p.$$('#sheet [data-txname]')).length === 1);
  await p.fill('#sheet [data-txname]', 'Test note'); await p.press('#sheet [data-txname]', 'Tab'); await p.waitForTimeout(500);
  const nm = await p.evaluate((id) => { const r = window.__app.state.agg.rows.find((t) => t.id === id); return [r.vendor, r.vkey, window.__app.state.settings.txNames[id]]; }, ids.c);
  ok(`${N}: I88 the typed name is saved and shown`, nm[0] === 'Test note' && nm[1] === 'TEST CAFE' && nm[2] === 'Test note', JSON.stringify(nm));
  ok(`${N}: no errors (B65, I88)`, p.errs.length === 0, p.errs.join('; ')); await p.context().close();

  // I89: move an own line to another section
  p = await openWith(vp, scheme);
  const before = await p.evaluate(() => { const st = window.__app.state; const t = st.agg.rows.find((x) => x.amount === -12.5); st.settings.profile.lines.push({ id: 'c.test_trip', sec: 'onetime', label: 'Test Trip', group: '' }); st.settings.txRules[t.id] = 'c.test_trip'; window.__app.refresh(); const s = st.agg.summary.find((m) => m.month === '2026-03'); return { spent: s.spent, ot: s.onetime, variable: s.variable }; });
  await p.click('[data-tab=data]'); await p.waitForTimeout(300); await p.click('[data-act=manage]'); await p.waitForSelector('[data-secline="c.test_trip"]');
  await p.click('[data-secline="c.test_trip"]'); await p.waitForSelector('form[data-act=secline]');
  ok(`${N}: F3 the section sheet hides Group for a One-time line`, await p.evaluate(() => document.querySelector('form[data-act=secline] label.grp').hidden));
  await p.selectOption('form[data-act=secline] select[name=sec]', 'variable');
  ok(`${N}: F3 the section sheet shows Group once Variable is chosen`, await p.evaluate(() => !document.querySelector('form[data-act=secline] label.grp').hidden));
  await p.click('form[data-act=secline] button.primary'); await p.waitForTimeout(600);
  const after = await p.evaluate(() => { const st = window.__app.state; const s = st.agg.summary.find((m) => m.month === '2026-03'); return { spent: s.spent, ot: s.onetime, variable: s.variable, sec: st.settings.profile.lines.find((l) => l.id === 'c.test_trip').sec }; });
  ok(`${N}: I89 the line moves to the new section`, after.sec === 'variable' && Math.abs(after.variable - before.variable - 12.5) < 0.005 && Math.abs(before.ot - after.ot - 12.5) < 0.005, JSON.stringify([before, after]));
  ok(`${N}: I89 total spent does not change`, Math.abs(after.spent - before.spent) < 0.005);
  ok(`${N}: no errors (I89)`, p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}
await b.close(); done();
