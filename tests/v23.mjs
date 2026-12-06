// v23 step 1 checks: I93 new themes (Ocean, Fresh & Calm, Midnight Premium) and I94 Appearance setting (Layout, then the themes that fit it). Mock data only (ledger values).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { serve, launch, open, PHONE, MAC } from './lib.mjs';
import { reporter } from './report.mjs';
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
  ok('v23: service worker version is fin-v23', /VERSION\s*=\s*'fin-v23'/.test(sw));
  ok('v23: this suite runs in the workflow and in npm test', wf.includes('tests/v23.mjs') && /v23 checks in WebKit[\s\S]*?tests\/v23\.mjs[\s\S]*?BROWSER: webkit/.test(wf) && pk.includes('node v23.mjs'));
}
const { s: srv, port } = await serve(); const b = await launch();
const lum = (hex) => { const m = hex.match(/\d+/g).map(Number); const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); };
const ratio = (a, c) => { const [x, y] = [lum(a), lum(c)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
const goSettings = async (p, vp) => { await p.click(vp === PHONE ? '[data-act=settings]' : '.tabbar [data-tab=settings]'); await p.waitForTimeout(300); };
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
  ok(`${N}: I94 the Layout list is Classic, Frosted`, await p.evaluate(() => [...document.querySelectorAll('#layout option')].map((o) => o.value).join()) === 'classic,frosted');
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

// ---------- demo: the look chosen in a demo is not stored
{
  const p = await open(b, port, PHONE, { load: false });
  await p.evaluate(() => { localStorage.setItem('theme', 'light'); localStorage.setItem('palette', 'classic'); });
  await p.click('[data-act=seedemo]'); await p.waitForTimeout(800);
  const s = await p.$('#main .start [data-act=opendemo]'); if (s) { await s.click(); await p.waitForSelector('#main .topbar'); await p.waitForTimeout(400); }
  const ls0 = await p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  const look = await p.evaluate(async () => { const v = await import('./views.js'); v.applyLayout('frosted'); v.applyPalette('fresh'); return { pal: v.currentPalette(), lay: v.currentLayout(), attr: document.documentElement.dataset.palette }; });
  ok('demo: I93 a theme chosen in the demo shows', look.pal === 'fresh' && look.attr === 'fresh' && look.lay === 'frosted' && look.attr === 'fresh', JSON.stringify(look));
  ok('demo: I93/I94 the demo look is not written to storage', ls0 === await p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort())));
  ok('demo: no errors', p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}
await b.close(); srv.close(); done();
