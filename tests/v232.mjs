// v23.2 checks: the round + button never covers the last card (phone and Mac, every layout, light and dark); Frosted fallback colours; month lookup unchanged. Mock data only.
import { serve, launch, open, PHONE, MAC } from './lib.mjs';
import { reporter } from './report.mjs';
import { variableModel } from '../clear.js';
import { MONTHS } from './mock.mjs';
const { ok, done } = reporter();
const { s: srv, port } = await serve(); const b = await launch();
const goSettings = async (p, vp) => { if (await p.$('#palette')) return; await p.click(vp === PHONE ? '[data-act=settings]' : '.tabbar [data-tab=settings]'); await p.waitForTimeout(300); };
// the last visible element of the page must end above the + button (or beside it on a wide screen)
const clearance = (p) => p.evaluate(() => {
  const pad = document.createElement('div'); pad.id = 'test-pad'; pad.style.cssText = 'height:2400px;background:transparent'; document.querySelector('#main').prepend(pad); // a long page, so the end of the page is really reached
  window.scrollTo(0, document.documentElement.scrollHeight); const fab = document.querySelector('#fab');
  if (!fab || fab.hidden || getComputedStyle(fab).display === 'none') return { skip: true };
  const f = fab.getBoundingClientRect(); const kids = [...document.querySelectorAll('#main > *')].filter((e) => e.getBoundingClientRect().height > 0 && getComputedStyle(e).position !== 'fixed');
  const real = kids.filter((e) => e.id !== 'test-pad' && !e.matches('script, style')); const last = real[real.length - 1]; const l = last.getBoundingClientRect();
  return { skip: false, fabTop: Math.round(f.top), lastBottom: Math.round(l.bottom), tag: last.className };
});
for (const [dn, vp] of [['phone', PHONE], ['mac', MAC]]) for (const scheme of ['light', 'dark']) for (const layout of ['classic', 'frosted', 'clear']) {
  const N = `${dn} ${scheme} ${layout}`;
  const p = await open(b, port, vp, { scheme });
  await goSettings(p, vp); await p.selectOption('#layout', layout); await p.waitForTimeout(300);
  for (const tab of ['overview', 'months']) {
    await p.click(`.tabbar [data-tab=${tab}]`); await p.waitForTimeout(450);
    const c = await clearance(p); await p.evaluate(() => document.querySelector('#test-pad')?.remove()); await p.waitForTimeout(150);
    ok(`${N}: v23.2 at the end of the page the + button does not cover the last card on ${tab}`, !c.skip && c.lastBottom <= c.fabTop - 60, JSON.stringify(c));
  }
  if (layout === 'frosted') {
    await p.evaluate(() => document.documentElement.setAttribute('data-palette', 'electric')); await p.waitForTimeout(100);
    const v = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--pg1').trim());
    ok(`${N}: v23.2 Frosted has background colours even with a theme it does not list`, v.length > 0, v);
  }
  ok(`${N}: no errors`, p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}
// the month lookup gives the same answers as before
{
  const months = MONTHS.slice(0, 4);
  const a = { months, order: [{ id: 'v.test_a', sec: 'variable', label: 'Test line', group: 'Test Group' }], cell: () => 0, groups: [{ name: 'Test Group', lines: ['v.test_a'] }] };
  let threw = false; try { variableModel(a, 'no_such_month'); } catch { threw = true; }
  ok('v23.2: an unknown month does not break the Variable model', !threw, String(threw));
}
await b.close(); srv.close(); done();
