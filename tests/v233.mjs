// v23.3 checks: fixes from the full app review. Mock data only (ledger in CLAUDE.md).
import { serve, launch, open, PHONE, MAC } from './lib.mjs';
import { reporter } from './report.mjs';
const { ok, done } = reporter();
const { s: srv, port } = await serve(); const b = await launch();
for (const [dn, vp] of [['phone', PHONE], ['mac', MAC]]) for (const scheme of ['light', 'dark']) {
  const N = `${dn} ${scheme}`;
  const p = await open(b, port, vp, { scheme });
  // a start month after every booking must not break any tab
  await p.evaluate(() => { window.__app.state.settings.startMonth = '2030-01'; window.__app.refresh(); });
  for (const tab of ['overview', 'months', 'insights', 'review', 'data', 'settings']) {
    await p.evaluate((t) => { window.__app.state.tab = t; window.__app.refresh(); }, tab); await p.waitForTimeout(150);
  }
  ok(`${N}: v23.3 a start month after all bookings does not break any tab`, p.errs.length === 0, p.errs.join('; '));
  await p.evaluate(() => { window.__app.state.settings.startMonth = ''; window.__app.state.tab = 'overview'; window.__app.refresh(); });
  p.errs.length = 0;
  // the Skip-empty-months setting syncs between devices
  const whole = await p.evaluate(async () => (await import('./sync.js')).WHOLE);
  ok(`${N}: v23.3 skipEmptyMonths is part of what syncs`, whole.includes('skipEmptyMonths'), whole.join(','));
  // turning the app lock off keeps the older settings backup
  const kept = await p.evaluate(async () => {
    const A = window.__app; A.state.settingsBackup = { test: 1 };
    const sec = await import('./security.js'); const st = await import('./storage.js');
    await sec.disableLock(); return await st.kvGet('settingsBackup', null);
  });
  ok(`${N}: v23.3 turning the lock off keeps the settings backup`, kept && kept.test === 1, JSON.stringify(kept));
  // a stale booking id does not break the one-time sheet
  const stale = await p.evaluate(async () => { try { (await import('./views.js')).oneTimeSheet('no_such_id'); return true; } catch (e) { return e.message; } });
  ok(`${N}: v23.3 the one-time sheet ignores a booking that no longer exists`, stale === true, String(stale));
  // text that comes from stored data is escaped in Settings
  await p.evaluate(() => { const A = window.__app; A.state.settings.startMonth = '2026-03\"><img id=\"test-inj\" src=\"x\">'; A.state.tab = 'settings'; A.refresh(); });
  await p.waitForTimeout(200);
  const inj = await p.evaluate(() => !!document.querySelector('#test-inj'));
  ok(`${N}: v23.3 the start month is escaped in Settings`, !inj, String(inj));
  await p.evaluate(() => { const A = window.__app; A.state.settings.startMonth = ''; A.refresh(); });
  // Excel: control characters are removed, savings rate has a Total
  const x = await p.evaluate(() => {
    const A = window.__app; A.state.settings.profile ||= {}; const lines = A.state.settings.profile.lines ||= [];
    lines.push({ id: 'c.test_line', sec: 'variable', label: 'Test\u0001 line', group: 'Test Group' }); A.state.settings.vendorRules = { ...A.state.settings.vendorRules, 'SHOP A': 'c.test_line' }; A.refresh();
    try { const d = A.buildWorkbook(A.state.agg, [], A.state.settings); let s = ''; for (let i = 0; i < d.length; i++) s += String.fromCharCode(d[i]); return { ok: true, found: s.includes('Test line'), bad: s.includes('Test\u0001'), size: d.length }; } catch (e) { return { ok: false, err: e.message }; }
  });
  ok(`${N}: v23.3 the Excel export builds with a control character in a line name`, x.ok, JSON.stringify(x));
  ok(`${N}: v23.3 no control character reaches the Excel file text`, x.ok && x.found && !x.bad, JSON.stringify(x));
  ok(`${N}: no errors`, p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}
await b.close(); srv.close(); done();
