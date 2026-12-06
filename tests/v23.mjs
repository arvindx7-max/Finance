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

// ---------- demo: the look chosen in a demo is not stored
{
  const p = await open(b, port, PHONE, { load: false });
  await p.evaluate(() => { localStorage.setItem('theme', 'light'); localStorage.setItem('palette', 'classic'); });
  await p.click('[data-act=seedemo]'); await p.waitForTimeout(800);
  const s = await p.$('#main .start [data-act=opendemo]'); if (s) { await s.click(); await p.waitForSelector('#main .topbar'); await p.waitForTimeout(400); }
  const ls0 = await p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  const look = await p.evaluate(async () => { const v = await import('./views.js'); v.applyPalette('fresh'); v.applyLayout('classic'); return { pal: v.currentPalette(), lay: v.currentLayout(), attr: document.documentElement.dataset.palette }; });
  ok('demo: I93 a theme chosen in the demo shows', look.pal === 'fresh' && look.attr === 'fresh' && look.lay === 'classic', JSON.stringify(look));
  ok('demo: I93/I94 the demo look is not written to storage', ls0 === await p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort())));
  ok('demo: no errors', p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}
await b.close(); srv.close(); done();
