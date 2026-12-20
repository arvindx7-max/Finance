// v23.1 checks: Clear > Months > Variable, Groups view: group = main section, lines = quiet rows, one-line groups collapsed, no shop chips. Mock data only (ledger values).
import { serve, launch, open, PHONE, MAC } from './lib.mjs';
import { reporter } from './report.mjs';
import { shortVs, vsUsual } from '../clear.js';
const { ok, done } = reporter();

// ---------- short status words (unit)
{
  const u = (v, us) => shortVs(vsUsual(v, us));
  ok('v23.1: above usual is short, with a plus', u(45.9, 33.4).text === '+€12,50' && u(45.9, 33.4).tone === 'up');
  ok('v23.1: below usual is short, with a minus', u(12.5, 100).text === '−€87,50' && u(12.5, 100).tone === 'down');
  ok('v23.1: within 5% is "about usual", no usual is "no usual yet"', u(100, 100).text === 'about usual' && u(100, null).text === 'no usual yet' && u(100, null).tone === 'none');
}

const { s: srv, port } = await serve(); const b = await launch();
const goSettings = async (p, vp) => { if (await p.$('#palette')) return; await p.click(vp === PHONE ? '[data-act=settings]' : '.tabbar [data-tab=settings]'); await p.waitForTimeout(300); };

for (const [dn, vp] of [['phone', PHONE], ['mac', MAC]]) for (const scheme of ['light', 'dark']) {
  const N = `${dn} ${scheme}`;
  const p = await open(b, port, vp, { scheme });
  await goSettings(p, vp);
  await p.selectOption('#layout', 'clear'); await p.waitForTimeout(300);
  await p.click('.tabbar [data-tab=months]'); await p.waitForTimeout(300); await p.click('[data-section=variable]'); await p.waitForTimeout(350);
  await p.click('[data-mvmode=groups]'); await p.waitForTimeout(400);
  // the mock data has only one-line groups: put the second variable line into the first group, so one group has two lines and the others have one
  await p.evaluate(async () => { const a = window.__app.state.agg; const vl = a.order.filter((l) => l.sec === 'variable'); vl[1].group = vl[0].group; const v = await import('./views.js'); v.render(); });
  await p.waitForTimeout(400);
  const g = await p.evaluate(() => {
    const cards = [...document.querySelectorAll('.cg')];
    const px = (e) => parseFloat(getComputedStyle(e).fontSize);
    return {
      n: cards.length,
      chips: document.querySelectorAll('.cg .chips').length,
      headOk: cards.every((c) => c.querySelector('.cg-top .cg-h b') && c.querySelector('.cg-top .vs-pill')),
      multi: cards.filter((c) => c.querySelectorAll('.cl-row').length >= 2).length,
      oneRows: cards.filter((c) => c.querySelector('.cl-one')).length,
      oneAndRows: cards.filter((c) => c.querySelector('.cl-one') && c.querySelector('.cl-row')).length,
      rowsHaveStatus: [...document.querySelectorAll('.cl-row')].every((r) => r.querySelector('.cl-st') && r.querySelector('.cl-amt') && r.querySelector('.spark')),
      statusText: [...document.querySelectorAll('.cl-st')].every((e) => /^(\+|−)€[\d.,]+$|^about usual$|^no usual yet$/.test(e.textContent.trim())),
      longUsual: [...document.querySelectorAll('.cl-row')].some((r) => /usual €/.test(r.textContent)),
      bigger: px(document.querySelector('.cg-h b')) > px(document.querySelector('.cl-amt')) && px(document.querySelector('.cg-h .grp-h')) >= px(document.querySelector('.cl-row .linkname')),
      indent: (() => { const li = document.querySelector('.cl-list li'); const top = document.querySelector('.cg-top'); return li.getBoundingClientRect().left + parseFloat(getComputedStyle(li).paddingLeft) > top.getBoundingClientRect().left + 20; })(),
      sw: document.documentElement.scrollWidth, iw: innerWidth };
  });
  ok(`${N}: v23.1 each group is a section: name, total and one status pill`, g.n >= 2 && g.headOk, JSON.stringify(g));
  ok(`${N}: v23.1 no shop-name chips under the lines`, g.chips === 0, JSON.stringify(g));
  ok(`${N}: v23.1 lines are quiet rows: trend, amount and a short status; no long "usual" text`, g.rowsHaveStatus && g.statusText && !g.longUsual, JSON.stringify(g));
  ok(`${N}: v23.1 a group with one line is collapsed and never both`, g.oneAndRows === 0 && g.multi >= 1 && g.oneRows >= 1 && g.multi + g.oneRows === g.n, JSON.stringify(g));
  ok(`${N}: v23.1 the group is bigger than its lines and the lines are indented`, g.bigger && g.indent, JSON.stringify(g));
  ok(`${N}: v23.1 nothing scrolls sideways`, g.sw <= g.iw + 1, JSON.stringify(g));
  // tap an amount: its bookings open
  await p.click('.cl-row .cl-amt'); await p.waitForTimeout(400);
  ok(`${N}: v23.1 tapping a line's amount opens its bookings`, await p.evaluate(() => !document.querySelector('#sheet').hidden));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // a one-line group: tap opens the line
  const one = await p.$('.cl-one .linkname');
  if (one) { await one.click(); await p.waitForTimeout(400); ok(`${N}: v23.1 tapping a one-line group opens the line`, await p.evaluate(() => !document.querySelector('#sheet').hidden)); await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
  // the Mac Table keeps group rows apart from line rows
  await p.click('[data-mvmode=table]'); await p.waitForTimeout(350);
  const t = await p.evaluate(() => { const sub = document.querySelector('.clear-tbl tr.sub th'); const line = document.querySelector('.clear-tbl tr:not(.sub) th'); const st = (e) => getComputedStyle(e); return { subBg: st(sub).backgroundColor, lineBg: st(line).backgroundColor, subW: st(sub).fontWeight, lineW: st(line).fontWeight, sw: document.documentElement.scrollWidth <= innerWidth + 1 }; });
  ok(`${N}: v23.1 in the Table the group rows stand out from the line rows`, t.subBg !== t.lineBg && +t.subW >= +t.lineW && t.sw, JSON.stringify(t));
  ok(`${N}: no errors`, p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}
await b.close(); srv.close(); done();
