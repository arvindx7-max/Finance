// v23 step 1 checks: I93 new themes (Ocean, Fresh & Calm, Midnight Premium) and I94 Appearance setting (Layout, then the themes that fit it). Mock data only (ledger values).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { serve, launch, open, PHONE, MAC } from './lib.mjs';
import { reporter } from './report.mjs';
import { MONTHS } from './mock.mjs';
import { usualOf, vsUsual, variableModel, whereRows, latestBookings } from '../clear.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { ok, done } = reporter();
const rd = (f) => fs.readFileSync(path.join(ROOT, f)).toString();
const NEW = ['ocean', 'fresh', 'midnight'];

// ---------- static: styles, pre-paint script, service worker, workflow
{
  const idx = rd('index.html'), sw = rd('sw.js'), wf = rd('.github/workflows/tests.yml'), pk = rd('tests/package.json');
  for (const k of NEW) ok(`I93: ${k} has a light, a dark and an automatic-dark style`, idx.includes(`:root[data-palette="${k}"] {`) && idx.includes(`:root[data-palette="${k}"][data-theme="dark"]`) && idx.includes(`:root[data-palette="${k}"]:not([data-theme="light"])`));
  ok('I93: the first-paint script knows every theme and the layout', NEW.every((k) => idx.includes(`'${k}'`)) && idx.includes("getItem('layout')"));
  for (const k of NEW) { // Gemini I1: the automatic-dark block must always equal the dark block
    const dark = idx.match(new RegExp(`:root\\[data-palette="${k}"\\]\\[data-theme="dark"\\] \\{(.*)\\}`))[1].trim();
    const auto = idx.match(new RegExp(`:root\\[data-palette="${k}"\\]:not\\(\\[data-theme="light"\\]\\) \\{(.*?)\\} \\}`))[1].trim();
    ok(`I93: ${k} automatic-dark values equal the dark values`, dark.length > 100 && dark === auto);
  }
  ok('I94: clear.js is cached by the service worker', /'\.\/clear\.js'/.test(sw));
  ok('v23: service worker version is fin-v23', /VERSION\s*=\s*'fin-v23(\.[123])?'/.test(sw));
  ok('v23: this suite runs in the workflow and in npm test', wf.includes('tests/v23.mjs') && /v23 checks in WebKit[\s\S]*?tests\/v23\.mjs[\s\S]*?BROWSER: webkit/.test(wf) && pk.includes('node v23.mjs'));
}

// ---------- step 3 unit: "usual", words, Where the money went, Variable groups (invented numbers from the ledger)
{
  ok('I94 usual: average of the months before (3 earlier months)', usualOf([10, 20, 30, 40], 3) === 20);
  ok('I94 usual: needs 2 earlier months', usualOf([10, 20, 30], 1) === null && usualOf([10, 20, 30], 2) === 15 && usualOf([10, 20, 30], -1) === null && usualOf([10, 20, 30], 0) === null);
  ok('I94 usual: only the 6 months before count', usualOf([100, 10, 10, 10, 10, 10, 10, 50], 7) === 10);
  ok('I94 words: about usual inside 5%', vsUsual(104, 100).tone === 'same' && vsUsual(96, 100).text === 'about usual');
  ok('I94 words: above usual outside 5%', vsUsual(106, 100).tone === 'up' && /above usual/.test(vsUsual(106, 100).text));
  ok('I94 words: below usual', vsUsual(12.5, 45.9).tone === 'down' && /below usual/.test(vsUsual(12.5, 45.9).text));
  ok('I94 words: no usual yet', vsUsual(5, null).tone === 'none');
  const months = MONTHS; // the ledger's months
  const [M0, M1, , , M4, M5] = months;
  const mk = (id, vals, vendor) => Object.fromEntries(vals.map((v, i) => [`${id}|${months[i]}`, { amt: -v, dates: [`${months[i]}-15`], txs: [{ id: `${id}-${i}`, date: `${months[i]}-15`, vendor, amount: -v }] }]));
  const a = { months, order: [{ id: 'v.a', sec: 'variable', label: 'Groceries', group: 'Test Group' }, { id: 'v.b', sec: 'variable', label: 'Fuel', group: 'Test Group Two' }, { id: 'fx.rent', sec: 'fixed', label: 'Rent' }],
    cell: { ...mk('v.a', [45.9, 45.9, 45.9, 45.9, 45.9, 100], 'Test Supermarket'), ...mk('v.b', [12.5, 12.5, 12.5, 12.5, 12.5, 12.5], 'Test Cafe') },
    summary: months.map((m, i) => ({ month: m, fixed: 1500, variable: (i === 5 ? 100 : 45.9) + 12.5, onetime: 0, abroad: 0 })), review: [{ id: 'r1', date: `${M5}-15`, vendor: 'Shop A', amount: -12.5 }] };
  const vm = variableModel(a, M5);
  ok('I94 Variable: total is the sum of the groups', Math.abs(vm.total - 112.5) < 0.005 && Math.abs(vm.groups.reduce((x, g) => x + g.value, 0) - vm.total) < 0.005);
  ok('I94 Variable: usual is the average of the 5 months before (all 6 shown)', vm.shown.length === 6 && Math.abs(vm.groups[0].usual - 45.9) < 0.005 && vm.groups[0].vs.tone === 'up' && vm.groups[1].vs.tone === 'same');
  ok('I94 Variable: line vendors and months arrows', vm.groups[0].lines[0].vendors.join() === 'Test Supermarket' && vm.prev === M4 && vm.next === null);
  const early = variableModel(a, M1);
  ok('I94 Variable: an early month has fewer columns and no usual yet', early.shown.length === 2 && early.groups[0].usual === null && early.groups[0].vs.tone === 'none' && early.next === months[2] && early.prev === M0);
  const rows = whereRows(a, months, {});
  ok('I94 Where the money went: Fixed, then each Variable group; nothing for unused sections', rows.map((r) => r.label).join() === 'Fixed / recurring,Test Group,Test Group Two');
  ok('I94 Where the money went: group series match the lines', rows[1].series[5] === 100 && rows[2].series[0] === 12.5);
  const lb = latestBookings(a, [M5], 6);
  ok('I94 Latest bookings: newest first, no duplicates, Review marked', lb.length === 3 && lb.filter((x) => x.review).length === 1 && lb[0].t.date >= lb[lb.length - 1].t.date);
}
const { s: srv, port } = await serve(); const b = await launch();
const lum = (hex) => { const m = hex.match(/\d+/g).map(Number); const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); };
const ratio = (a, c) => { const [x, y] = [lum(a), lum(c)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
const goSettings = async (p, vp) => { if (await p.$('#palette')) return; await p.click(vp === PHONE ? '[data-act=settings]' : '.tabbar [data-tab=settings]'); await p.waitForTimeout(300); };
const rgb = (p, name) => p.evaluate((n) => { const e = document.createElement('i'); e.style.color = `var(${n})`; document.body.appendChild(e); const c = getComputedStyle(e).color; e.remove(); return c; }, name);

// ---------- mapping (data) in the page's own module
{
  const p = await open(b, port, PHONE, { load: false });
  const m = await p.evaluate(async () => { const v = await import('./views.js'); return { classic: v.themesFor('classic'), frosted: v.themesFor('frosted'), clear: v.themesFor('clear'), other: v.themesFor('nope'), layouts: v.LAYOUTS.map((l) => l[0]), def: v.currentLayout(), pal: v.PALETTES.map((x) => x[0]) }; });
  ok('I94: Classic offers Electric, Lagoon, Classic, Ocean, Fresh & Calm, Midnight Premium', m.classic.join() === 'electric,lagoon,classic,ocean,fresh,midnight', m.classic.join());
  ok('I94: Frosted offers Ocean, Fresh & Calm, Midnight Premium', m.frosted.join() === 'ocean,fresh,midnight', m.frosted.join());
  ok('I94: Clear offers Ocean, Fresh & Calm, Midnight Premium, Classic', m.clear.join() === 'ocean,fresh,midnight,classic', m.clear.join());
  ok('I94: an unknown layout falls back to the Classic list', m.other.join() === m.classic.join());
  ok('I94: every listed theme exists', ['classic', 'frosted', 'clear'].every((l) => (l === 'classic' ? m.classic : l === 'frosted' ? m.frosted : m.clear).every((k) => m.pal.includes(k))));
  ok('I94: Classic is the default layout', m.def === 'classic' && m.layouts[0] === 'classic');
  // a theme that does not fit the layout is replaced when the layout changes (rule used by Frosted and Clear)
  const rule = await p.evaluate(async () => { const v = await import('./views.js'); v.applyPalette('electric'); const before = v.currentPalette(); return { before, fits: v.themesFor('frosted').includes('electric') }; });
  ok('I94: Electric does not fit Frosted, so changing to Frosted must replace it', rule.before === 'electric' && rule.fits === false);
  ok('I94: no errors (mapping)', p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}

// ---------- screens: phone and Mac, light and dark
for (const [dn, vp] of [['phone', PHONE], ['mac', MAC]]) for (const scheme of ['light', 'dark']) {
  const N = `${dn} ${scheme}`;
  const p = await open(b, port, vp, { scheme });
  await goSettings(p, vp);
  ok(`${N}: I94 Settings shows Layout, then Theme, then Light or dark`, await p.evaluate(() => { const a = document.querySelector('#layout'), t = document.querySelector('#palette'); return !!a && !!t && !!(a.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING); }));
  ok(`${N}: I94 Layout starts as Classic (default)`, await p.evaluate(() => document.querySelector('#layout').value === 'classic' && /Classic \(default\)/.test(document.querySelector('#layout').selectedOptions[0].textContent) && document.documentElement.dataset.layout === 'classic'));
  const opts = await p.evaluate(() => [...document.querySelectorAll('#palette option')].map((o) => o.value).join());
  ok(`${N}: I94 (default) marks the first theme of the layout list`, await p.evaluate(() => [...document.querySelectorAll('#palette option')].map((o) => /\(default\)/.test(o.textContent)).join() === 'true,false,false,false,false,false'));
  ok(`${N}: I94 the Theme list is the Classic list`, opts === 'electric,lagoon,classic,ocean,fresh,midnight', opts);
  for (const k of NEW) {
    await p.selectOption('#palette', k); await p.waitForTimeout(250);
    const r = await p.evaluate(() => ({ pal: document.documentElement.dataset.palette, stored: localStorage.getItem('palette'), meta: document.querySelector('meta[name=theme-color]').content }));
    ok(`${N}: I93 ${k} applies, is stored and sets the browser bar colour`, r.pal === k && r.stored === k && /^#/.test(r.meta), JSON.stringify(r));
    const [paper, ink, muted] = await Promise.all([rgb(p, '--paper'), rgb(p, '--ink'), rgb(p, '--muted')]);
    const scheme2 = await p.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    ok(`${N}: I93 ${k} text is readable (ink 7:1, muted 4.5:1 on the page colour)`, ratio(ink, paper) >= 7 && ratio(muted, paper) >= 4.5, `${ratio(ink, paper).toFixed(1)} ${ratio(muted, paper).toFixed(1)}`);
    ok(`${N}: I93 ${k} follows ${scheme} mode (${scheme2})`, scheme2.includes(scheme));
    await p.click('[data-tab=overview]').catch(() => {}); await p.waitForTimeout(250);
    const vis = await p.evaluate(() => { const h = document.querySelector('.hero-top'); if (!h) return null; const r = h.getBoundingClientRect(); return { w: Math.round(r.width), over: h.scrollWidth > h.clientWidth + 1 }; });
    ok(`${N}: I93 ${k} the Overview top band shows and does not overflow`, vis && vis.w > 100 && !vis.over, JSON.stringify(vis));
    await goSettings(p, vp);
  }
  // reload keeps the choice
  await p.selectOption('#palette', 'midnight'); await p.reload(); await p.waitForTimeout(600);
  ok(`${N}: I93 the theme and layout come back after a restart`, await p.evaluate(() => document.documentElement.dataset.palette === 'midnight' && document.documentElement.dataset.layout === 'classic'));
  ok(`${N}: no errors`, p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}


// ---------- step 2: Frosted layout (phone and Mac, light and dark)
for (const [dn, vp] of [['phone', PHONE], ['mac', MAC]]) for (const scheme of ['light', 'dark']) {
  const N = `${dn} ${scheme} frosted`;
  const p = await open(b, port, vp, { scheme });
  await goSettings(p, vp);
  ok(`${N}: I94 the Layout list is Classic, Frosted`, await p.evaluate(() => [...document.querySelectorAll('#layout option')].map((o) => o.value).join()) === 'classic,frosted,clear');
  await p.selectOption('#palette', 'electric'); await p.waitForTimeout(150); // a Classic-only theme
  await p.selectOption('#layout', 'frosted'); await p.waitForTimeout(350);
  const st = await p.evaluate(() => ({ lay: document.documentElement.dataset.layout, pal: document.documentElement.dataset.palette, stored: localStorage.getItem('layout'), opts: [...document.querySelectorAll('#palette option')].map((o) => o.value).join(), def: [...document.querySelectorAll('#palette option')].map((o) => /\(default\)/.test(o.textContent)).join() }));
  ok(`${N}: I94 choosing Frosted replaces a theme that does not fit with Ocean`, st.lay === 'frosted' && st.pal === 'ocean' && st.stored === 'frosted', JSON.stringify(st));
  ok(`${N}: I94 the Theme list is Ocean, Fresh & Calm, Midnight Premium, Ocean marked (default)`, st.opts === 'ocean,fresh,midnight' && st.def === 'true,false,false', JSON.stringify(st));
  for (const k of NEW) {
    await p.selectOption('#palette', k); await p.waitForTimeout(300);
    const c = await p.evaluate(() => { const probe = (css) => { const e = document.createElement('i'); e.style.cssText = css; document.body.appendChild(e); const s = getComputedStyle(e); const r = { bg: s.backgroundColor, color: s.color }; e.remove(); return r; };
      const cardBg = probe('background: var(--glass)').bg, pgs = ['--pg1', '--pg2', '--pg3'].map((n) => probe(`color: var(${n})`).color);
      return { cardBg, pgs, bodyBg: getComputedStyle(document.body).backgroundColor, pre: getComputedStyle(document.body, '::before').backgroundImage.slice(0, 40), blur: getComputedStyle(document.querySelector('.card, .hero')).backdropFilter || getComputedStyle(document.querySelector('.card, .hero')).webkitBackdropFilter }; });
    const num = (s) => s.match(/[\d.]+/g).map(Number);
    const over = (g, bgc) => { const [r, gg, bb, a = 1] = num(g), [R, G, B] = num(bgc); return `rgb(${Math.round(r * a + R * (1 - a))}, ${Math.round(gg * a + G * (1 - a))}, ${Math.round(bb * a + B * (1 - a))})`; };
    const [paperInk, mutedInk] = await Promise.all([rgb(p, '--ink'), rgb(p, '--muted')]);
    const worst = c.pgs.map((pg) => { const m = over(c.cardBg, pg); return [ratio(paperInk, m), ratio(mutedInk, m)]; });
    ok(`${N}: I94 ${k} text on glass cards is readable on every part of the background (ink 7:1, muted 4.5:1)`, worst.every(([a, m]) => a >= 7 && m >= 4.5), JSON.stringify(worst));
    ok(`${N}: I94 ${k} sky background and frosted cards are on`, c.bodyBg === 'rgba(0, 0, 0, 0)' && /gradient/.test(c.pre) && /blur/.test(c.blur || ''), JSON.stringify(c));
  }
  await p.selectOption('#palette', 'ocean');
  // every screen: nothing sticks out sideways; the floating tab bar never hides the last line
  for (const tab of ['overview', 'months', 'insights', 'review', 'data']) {
    await p.click(`.tabbar [data-tab=${tab}]`); await p.waitForTimeout(450);
    const g = await p.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); const tb = document.querySelector('.tabbar').getBoundingClientRect(); const last = [...document.querySelectorAll('#main > *')].filter((e) => e.getBoundingClientRect().height > 0).pop(); const lr = last ? last.getBoundingClientRect() : null; return { sw: document.documentElement.scrollWidth, iw: innerWidth, tbLeft: Math.round(tb.left), tbTop: Math.round(tb.top), tbBottom: Math.round(innerHeight - tb.bottom), tbW: Math.round(tb.width), lastBottom: lr ? Math.round(lr.bottom) : 0 }; });
    ok(`${N}: I94 ${tab} does not scroll sideways`, g.sw <= g.iw + 1, JSON.stringify(g));
    if (vp === PHONE) ok(`${N}: I94 ${tab} the floating tab bar floats and does not cover the last line`, g.tbLeft > 4 && g.tbBottom > 4 && g.tbW < g.iw - 8 && g.lastBottom <= g.tbTop + 1, JSON.stringify(g));
    else ok(`${N}: I94 ${tab} the Mac sidebar stays a sidebar`, g.tbLeft === 0 && g.tbW >= 200, JSON.stringify(g));
  }
  await goSettings(p, vp);
  await p.reload(); await p.waitForTimeout(600);
  ok(`${N}: I94 Frosted and the theme come back after a restart`, await p.evaluate(() => document.documentElement.dataset.layout === 'frosted' && document.documentElement.dataset.palette === 'ocean'));
  await goSettings(p, vp);
  await p.selectOption('#layout', 'classic'); await p.waitForTimeout(250);
  ok(`${N}: I94 going back to Classic keeps a theme that fits and offers all six`, await p.evaluate(() => document.documentElement.dataset.layout === 'classic' && document.documentElement.dataset.palette === 'ocean' && document.querySelectorAll('#palette option').length === 6));
  ok(`${N}: no errors`, p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}

// ---------- step 3: Clear layout (phone and Mac, light and dark)
for (const [dn, vp] of [['phone', PHONE], ['mac', MAC]]) for (const scheme of ['light', 'dark']) {
  const N = `${dn} ${scheme} clear`;
  const p = await open(b, port, vp, { scheme });
  await goSettings(p, vp);
  await p.selectOption('#palette', 'electric'); await p.waitForTimeout(150);
  await p.selectOption('#layout', 'clear'); await p.waitForTimeout(350);
  const st = await p.evaluate(() => ({ lay: document.documentElement.dataset.layout, pal: document.documentElement.dataset.palette, opts: [...document.querySelectorAll('#palette option')].map((o) => o.value).join() }));
  ok(`${N}: I94 choosing Clear replaces a theme that does not fit; the list is Ocean, Fresh & Calm, Midnight Premium, Classic`, st.lay === 'clear' && st.pal === 'ocean' && st.opts === 'ocean,fresh,midnight,classic', JSON.stringify(st));
  for (const k of ['ocean', 'fresh', 'midnight', 'classic']) {
    await goSettings(p, vp); await p.selectOption('#palette', k); await p.waitForTimeout(250);
    await p.click('.tabbar [data-tab=overview]'); await p.waitForTimeout(400);
    const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, kpis: [...document.querySelectorAll('.kpi b')].map((e) => e.scrollWidth <= e.clientWidth + 1), kpiTxt: [...document.querySelectorAll('.kpi b')].map((e) => e.textContent), rows: document.querySelectorAll('.wm').length, ticks: document.querySelectorAll('.wm-bar u').length, latest: document.querySelectorAll('.latest li').length, rv: document.querySelectorAll('.latest .rv').length, hasWent: !!document.querySelector('.clear-went'), hero: !!document.querySelector('.clear-hero .hero-top'), more: !!document.querySelector('.clear-detail .went') }));
    ok(`${N}: I94 ${k} Overview shows Saved, Earned, Spent, Still due, Where the money went and Latest bookings`, o.hero && o.kpis.length === 3 && o.hasWent && o.rows >= 3 && o.latest >= 3 && o.more, JSON.stringify(o));
    ok(`${N}: I94 ${k} no figure is cut off and nothing scrolls sideways`, o.sw <= o.iw + 1 && o.kpis.every(Boolean), JSON.stringify(o));
    const wide = await p.evaluate(() => { const b = [...document.querySelectorAll('.kpi b')]; b.forEach((e) => { e.textContent = '-123.456,78 €'; }); return { fits: b.every((e) => e.scrollWidth <= e.parentElement.clientWidth + 1), n: b.length }; });
    ok(`${N}: I94 ${k} a six-figure total still fits its tile`, wide.n === 3 && wide.fits, JSON.stringify(wide));
    ok(`${N}: I94 ${k} usual ticks show and the booking that needs review is marked`, o.ticks >= 3 && o.rv === 1, JSON.stringify(o));
    const [ink, muted, paper] = await Promise.all([rgb(p, '--ink'), rgb(p, '--muted'), rgb(p, '--surface')]);
    ok(`${N}: I94 ${k} text on cards is readable`, ratio(ink, paper) >= 7 && ratio(muted, paper) >= 4.5, `${ratio(ink, paper).toFixed(1)} ${ratio(muted, paper).toFixed(1)}`);
    await p.click('.tabbar [data-tab=months]'); await p.waitForTimeout(300); await p.click('[data-section=variable]'); await p.waitForTimeout(450);
    const measure = () => p.evaluate(() => ({ groups: document.querySelectorAll('.cg').length, table: !!document.querySelector('.clear-tbl'), sw: document.documentElement.scrollWidth, iw: innerWidth }));
    let mode = await measure(); if (mode.sw > mode.iw + 1) { await p.waitForTimeout(800); mode = await measure(); } // WebKit can report a stale page width right after a screen change
    ok(`${N}: I94 ${k} Variable opens as ${vp === PHONE ? 'Groups' : 'Table'} and does not scroll sideways`, vp === PHONE ? mode.groups >= 3 && !mode.table && mode.sw <= mode.iw + 1 : mode.table && mode.groups === 0 && mode.sw <= mode.iw + 1, JSON.stringify(mode));
  }
  await goSettings(p, vp); await p.selectOption('#palette', 'ocean');
  await p.click('.tabbar [data-tab=months]'); await p.waitForTimeout(250); await p.click('[data-section=variable]'); await p.waitForTimeout(350);
  // both views, in both sizes
  for (const m of ['groups', 'table']) {
    await p.click(`[data-mvmode=${m}]`); await p.waitForTimeout(350);
    const v = await p.evaluate((m) => ({ groups: document.querySelectorAll('.cg').length, table: !!document.querySelector('.clear-tbl'), cols: document.querySelectorAll('.clear-tbl thead th').length, total: document.querySelector('.cv-fig b').textContent, lastTotal: [...document.querySelectorAll('.clear-tbl tfoot td')].map((e) => e.textContent), sw: document.documentElement.scrollWidth <= innerWidth + 1, tw: (() => { const w = document.querySelector('.tablewrap'); return w ? w.scrollWidth <= w.clientWidth + 1 || getComputedStyle(w).overflowX !== 'visible' : true; })() }), m);
    ok(`${N}: I94 the ${m} view shows`, m === 'groups' ? v.groups >= 3 && !v.table : v.table && v.cols === 10, JSON.stringify(v));
    if (m === 'table') { const w = await p.evaluate(() => { const st = document.createElement('style'); st.textContent = '.clear-tbl td, .clear-tbl th { padding-left: 24px !important; padding-right: 24px !important; }'; document.head.append(st); const r = { sw: document.documentElement.scrollWidth, iw: innerWidth }; st.remove(); return r; }); ok(`${N}: I94 a wider table scrolls inside its card, not the page`, w.sw <= w.iw + 1, JSON.stringify(w)); }
    if (m === 'table') ok(`${N}: I94 the table total for the month equals the card total`, v.lastTotal[5] && v.total.replace('€', '') === v.lastTotal[5], JSON.stringify(v));
    ok(`${N}: I94 the ${m} view stays inside the screen`, v.sw && v.tw, JSON.stringify(v));
  }
  // numbers agree with the classic Months and Overview figures
  const agree = await p.evaluate(async () => { const { variableModel } = await import('./clear.js'); const a = window.__app.state.agg; const m = a.months[a.months.length - 1]; const vm = variableModel(a, m); const sm = a.summary.find((x) => x.month === m); return { vm: vm.total, sm: sm.variable }; });
  ok(`${N}: I94 the Variable total equals the Overview figure`, Math.abs(agree.vm - agree.sm) < 0.005, JSON.stringify(agree));
  // a month much above usual is tinted and named in words
  await p.evaluate(async () => { const a = window.__app.state.agg; const m = a.months[a.months.length - 1]; const k = Object.keys(a.cell).find((x) => x.endsWith('|' + m) && a.order.find((l) => l.id === x.split('|')[0] && l.sec === 'variable')); a.cell[k].amt *= 3; const v = await import('./views.js'); v.render(); });
  await p.waitForTimeout(350);
  await p.click('[data-mvmode=table]'); await p.waitForTimeout(300);
  const hot = await p.evaluate(() => ({ hot: document.querySelectorAll('.clear-tbl td.hot').length, up: document.querySelectorAll('.vs.up').length, txt: [...document.querySelectorAll('.vs.up')].map((e) => e.textContent).join('|') }));
  ok(`${N}: I94 an amount well above usual is tinted and named "above usual"`, hot.hot >= 1 && hot.up >= 1 && /above usual/.test(hot.txt), JSON.stringify(hot));
  // month arrows
  const before = await p.evaluate(() => document.querySelector('.mnav > b').textContent);
  await p.click('.mnav [aria-label="Previous month"]'); await p.waitForTimeout(300);
  const after = await p.evaluate(() => document.querySelector('.mnav > b').textContent);
  ok(`${N}: I94 the month arrows change the month`, before !== after, `${before} -> ${after}`);
  // a tap on an amount opens its bookings
  await p.click('.clear-tbl [data-cell]'); await p.waitForTimeout(400);
  ok(`${N}: I94 tapping an amount opens its bookings`, await p.evaluate(() => !document.querySelector('#sheet').hidden), '');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await goSettings(p, vp);
  await p.reload(); await p.waitForTimeout(600);
  ok(`${N}: I94 Clear comes back after a restart`, await p.evaluate(() => document.documentElement.dataset.layout === 'clear'));
  await goSettings(p, vp);
  await p.selectOption('#layout', 'classic'); await p.waitForTimeout(250);
  ok(`${N}: I94 back to Classic offers all six themes again`, await p.evaluate(() => document.documentElement.dataset.layout === 'classic' && document.querySelectorAll('#palette option').length === 6));
  ok(`${N}: no errors`, p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}

// ---------- demo: the look chosen in a demo is not stored
{
  const p = await open(b, port, PHONE, { load: false });
  await p.evaluate(() => { localStorage.setItem('theme', 'light'); localStorage.setItem('palette', 'classic'); });
  await p.click('[data-act=seedemo]'); await p.waitForTimeout(800);
  const s = await p.$('#main .start [data-act=opendemo]'); if (s) { await s.click(); await p.waitForSelector('#main .topbar'); await p.waitForTimeout(400); }
  const ls0 = await p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  const look = await p.evaluate(async () => { const v = await import('./views.js'); v.applyLayout('frosted'); v.applyPalette('fresh'); return { pal: v.currentPalette(), lay: v.currentLayout(), attr: document.documentElement.dataset.palette, layAttr: document.documentElement.dataset.layout }; });
  ok('demo: I93 a theme chosen in the demo shows', look.pal === 'fresh' && look.attr === 'fresh' && look.lay === 'frosted' && look.layAttr === 'frosted', JSON.stringify(look));
  ok('demo: I93/I94 the demo look is not written to storage', ls0 === await p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort())));
  ok('demo: no errors', p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}
await b.close(); srv.close(); done();
