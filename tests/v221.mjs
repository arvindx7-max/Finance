// v22.1 checks: B69 original logo, B66 icons and service worker, B67 tile wrapping, B68 workflow, I92 groups and renaming. Mock data only (ledger values).
import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { serve, launch, open, confirmDialog, PHONE, MAC } from './lib.mjs';
import { reporter } from './report.mjs';
import { rulesFile } from './mock.mjs';
import { applyProfile, lines, setLineProps, DEFAULT_SETTINGS } from '../model.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { ok, done } = reporter();
const rd = (f) => fs.readFileSync(path.join(ROOT, f));
const LONG = 'Test Line With A Very Long Name That Must Wrap Inside The Tile';

// ---------- B69: the original logo (first icon set of v19.1), byte for byte, under new names
const ORIGINAL = {"apple-touch-icon-v221.png": "117ed41a4a07015755ee889c0f6c61c3cded61d14024fb157890c2e87a42b887", "favicon-v221-32.png": "a1bf38753f9757083e3b07f4ad7e747703bd5c3a9ad1a7f70afc52317b5b620e", "icon-v221-192.png": "aa8c8c9a5facbe031e56a30d938d16e5e9f5f76a6c8e2c5f53a8ac424cae7041", "icon-v221-512.png": "5465b5fbb10c9dc6e7bcaef9c7142ec8bb08a038a5c93740563250e2eac86774", "icon-v221-maskable-512.png": "ce638dc384d9704cd26b62257b4de00c1400095e2ad28c3ace772044ce177d69"};
for (const [f, sum] of Object.entries(ORIGINAL)) ok(`B69: ${f} is the original logo file`, fs.existsSync(path.join(ROOT, f)) && crypto.createHash('sha256').update(rd(f)).digest('hex') === sum);
{
  const man = rd('manifest.webmanifest').toString(), idx = rd('index.html').toString(), sw = rd('sw.js').toString();
  ok('B69: manifest, index and service worker use the v221 names', ['icon-v221-192.png', 'icon-v221-512.png', 'icon-v221-maskable-512.png'].every((f) => man.includes(f)) && idx.includes('apple-touch-icon-v221.png') && idx.includes('favicon-v221-32.png') && ['icon-v221-192.png', 'icon-v221-512.png', 'apple-touch-icon-v221.png'].every((f) => sw.includes(f)));
}
// ---------- B66: old icon names stay, now as copies of the original logo
for (const s of ['v21', 'v213']) for (const [o, n] of [[`apple-touch-icon-${s}.png`, 'apple-touch-icon-v221.png'], [`icon-${s}-192.png`, 'icon-v221-192.png'], [`icon-${s}-512.png`, 'icon-v221-512.png'], [`icon-${s}-maskable-512.png`, 'icon-v221-maskable-512.png'], [`favicon-${s}-32.png`, 'favicon-v221-32.png']])
  ok(`B66: ${o} still exists and is the original logo`, fs.existsSync(path.join(ROOT, o)) && rd(o).equals(rd(n)));
{
  const sw = rd('sw.js').toString();
  ok('B66: the page, manifest and icons are fetched from the network first', /navigate/.test(sw) && /destination === 'image'/.test(sw) && /webmanifest/.test(sw));
  ok('B66: the service worker version is bumped', /VERSION\s*=\s*'fin-v(22\.1|23|23\.1|23\.2|23\.3)'/.test(sw));
}
// ---------- B68: workflow pinned and complete
{
  const wf = rd('.github/workflows/tests.yml').toString();
  ok('B68: test machine is pinned to Ubuntu 24.04', /runs-on:\s*ubuntu-24\.04/.test(wf) && !/ubuntu-latest/.test(wf.replace(/#.*$/gm, '')));
  ok('B68: every suite runs in the workflow', ['unit', 'e2e', 'v20', 'v21', 'v21b', 'v21c', 'v212', 'v213', 'v22', 'v221'].every((n) => wf.includes(`tests/${n}.mjs`)));
}
// ---------- I92 unit: names and groups of any line, contiguous groups
{
  const s = structuredClone(DEFAULT_SETTINGS);
  setLineProps(s, 'v.drugstore', { label: 'Test line', group: 'Test Group' });
  setLineProps(s, 'v.bakery', { group: 'Test Group' });
  applyProfile(s.profile);
  const v = lines().filter((l) => l.sec === 'variable');
  ok('I92: a starter line can be renamed', v.find((l) => l.id === 'v.drugstore').label === 'Test line');
  const idx = v.map((l, i) => (l.group === 'Test Group' ? i : -1)).filter((i) => i >= 0);
  ok('I92: lines moved into a group sit together (one header)', idx.length === 2 && idx[1] - idx[0] === 1, JSON.stringify(idx));
  ok('I92: the override is kept as your own entry', s.profile.lines.every((l) => l.mine === true) && s.profile.lines.length === 2);
  setLineProps(s, 'v.drugstore', { label: 'Test note' });
  ok('I92: renaming again updates the same entry', s.profile.lines.length === 2 && s.profile.lines.find((l) => l.id === 'v.drugstore').label === 'Test note');
  applyProfile(null);
}

const { port } = await serve(); const b = await launch();
const rulesF = { name: 'rules_test.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(rulesFile())) };
const dlgOk = async (p, text) => { await p.waitForSelector('#dialog:not([hidden]) #dlg-in'); await p.fill('#dlg-in', text); await p.click('#dialog [data-dlg=ok]'); await p.waitForTimeout(500); };
const toMonths = async (p) => { await p.click('[data-tab=months]'); await p.waitForTimeout(300); await p.click('.seg [data-section=variable]'); await p.waitForTimeout(400); };
const grpState = (p) => p.evaluate(() => { const o = window.__app.state.agg.order.filter((l) => l.sec === 'variable'); return { groups: [...new Set(o.map((l) => l.group))], order: o.map((l) => [l.id, l.label, l.group]), headers: [...document.querySelectorAll('.grid tr.sub .grp-h')].map((e) => e.dataset.grp) }; });
for (const [dn, vp] of [['iPhone', PHONE], ['Mac', MAC]]) for (const scheme of ['light', 'dark']) {
  const N = `${dn} ${scheme}`;
  // ----- B67: long names wrap inside the Keep tile
  let p = await open(b, port, vp, { scheme });
  await p.evaluate((LONG) => { const a = window.__app; a.state.settings.profile.lines.push({ id: 'fx.rent', label: LONG, mine: true }); a.state.settings.vendorRules['SHOP B'] = 'fx.rent'; const ms = a.state.agg.months; const [yy, mm] = ms[ms.length - 1].split('-').map(Number); a.state.today = new Date(yy, mm, 1); a.refresh(); }, LONG);
  await p.waitForTimeout(400);
  const t = await p.evaluate(() => { const k = document.querySelector('.keep'); if (!k) return null; const kr = k.getBoundingClientRect(); const li = [...k.querySelectorAll('.keep-list li')]; return { inside: li.every((l) => { const c = l.getBoundingClientRect(); return c.right <= kr.right + 0.5 && c.left >= kr.left - 0.5; }), amountsInside: li.every((l) => l.lastElementChild.getBoundingClientRect().right <= kr.right + 0.5), amountOneLine: li.every((l) => l.lastElementChild.getBoundingClientRect().height < 40), nameH: Math.max(...li.map((l) => l.firstElementChild.getBoundingClientRect().height)), over: document.documentElement.scrollWidth > document.documentElement.clientWidth, text: k.textContent }; });
  ok(`${N}: B67 the tile shows the long line name`, t && t.text.includes(LONG), t && t.text.slice(0, 120));
  ok(`${N}: B67 name and amount stay inside the card`, t && t.inside && t.amountsInside, JSON.stringify(t));
  ok(`${N}: B67 the amount stays on one line`, t && t.amountOneLine);
  ok(`${N}: B67 no sideways scrolling`, t && !t.over);
  if (dn === 'iPhone') ok(`${N}: B67 the long name wraps onto more lines`, t && t.nameH > 40, String(t && t.nameH));
  ok(`${N}: no errors (B67)`, p.errs.length === 0, p.errs.join('; ')); await p.context().close();

  // ----- B66 in the browser: the old icon name is still served
  p = await open(b, port, vp, { scheme, load: false });
  const ic = await p.evaluate(async () => { const r = await fetch('apple-touch-icon-v21.png'); return [r.status, r.headers.get('content-type')]; });
  ok(`${N}: B66 the old icon name is served`, ic[0] === 200 && /image\/png/.test(ic[1] || ''), JSON.stringify(ic));
  await p.context().close();

  // ----- I92: groups
  p = await open(b, port, vp, { scheme });
  const before = await p.evaluate(() => { const s = window.__app.state.agg.summary; return s.reduce((x, m) => x + m.spent, 0); });
  await toMonths(p);
  const g0 = await grpState(p);
  ok(`${N}: I92 every group name in Variable is a button`, g0.headers.length >= 2 && g0.headers.length === g0.groups.filter(Boolean).length, JSON.stringify(g0.headers));
  ok(`${N}: I92 "New group" row at the end of Variable`, (await p.$$('tr.addg [data-act=newgroup]')).length === 1);
  await p.click('.seg [data-section=income]'); await p.waitForTimeout(300);
  ok(`${N}: I92 no group buttons or New group row on Income`, (await p.$$('.grp-h')).length === 0 && (await p.$$('tr.addg')).length === 0);
  await p.click('.seg [data-section=variable]'); await p.waitForTimeout(300);
  const first = g0.headers[0];
  await p.click(`.grp-h[data-grp="${first}"]`); await p.waitForSelector('form[data-act=grpren]');
  ok(`${N}: I92 the group sheet lists its lines with Rename and Move`, (await p.$$('#sheet .manage li [data-renline]')).length >= 1 && (await p.$$('#sheet .manage li [data-grpmove]')).length >= 1);
  ok(`${N}: I92 there is no Remove button, only the rule that explains it`, (await p.$$('#sheet [data-delgrp]')).length === 0 && /move all its lines to other groups/.test(await p.textContent('#sheet')));
  await p.fill('form[data-act=grpren] input[name=g]', first); await p.click('form[data-act=grpren] button.primary'); await p.waitForTimeout(300);
  await p.fill('form[data-act=grpren] input[name=g]', g0.headers[1]); await p.click('form[data-act=grpren] button.primary'); await p.waitForTimeout(300);
  ok(`${N}: I92 renaming to an existing group name is refused`, (await grpState(p)).headers.includes(first));
  await p.fill('form[data-act=grpren] input[name=g]', 'Test Group'); await p.click('form[data-act=grpren] button.primary'); await p.waitForTimeout(600);
  const g1 = await grpState(p);
  ok(`${N}: I92 the group is renamed in the table and the sheet`, g1.headers.includes('Test Group') && !g1.headers.includes(first) && /Test Group/.test(await p.textContent('#sheet h2, #sheet .sheet-bar b')), JSON.stringify(g1.headers));
  // rename a line (starter or rules-file line)
  const lid = await p.evaluate(() => document.querySelector('#sheet .manage li [data-renline]').dataset.renline);
  await p.click(`#sheet [data-renline="${lid}"]`); await dlgOk(p, 'Test line');
  const g2 = await grpState(p);
  ok(`${N}: I92 any line can be renamed`, g2.order.some(([id, label]) => id === lid && label === 'Test line'), JSON.stringify(g2.order.find((o) => o[0] === lid)));
  // move it to a new group; the old group disappears when it was the last line
  await p.click(`#sheet [data-grpmove="${lid}"]`); await p.waitForSelector('form[data-act=grpmove]');
  ok(`${N}: I92 the new-group name is hidden until "New group…" is chosen`, await p.evaluate(() => document.querySelector('form[data-act=grpmove] label.grp').hidden));
  await p.selectOption('form[data-act=grpmove] select[name=group]', '__newgroup');
  ok(`${N}: I92 the new-group name shows when chosen`, await p.evaluate(() => !document.querySelector('form[data-act=grpmove] label.grp').hidden));
  await p.fill('form[data-act=grpmove] input[name=newgroup]', 'Test Group Two'); await p.click('form[data-act=grpmove] button.primary'); await p.waitForTimeout(700);
  const g3 = await grpState(p);
  ok(`${N}: I92 the line moved to the new group`, g3.order.some(([id, , g]) => id === lid && g === 'Test Group Two') && g3.headers.includes('Test Group Two'), JSON.stringify(g3.headers));
  ok(`${N}: I92 every group header appears once`, new Set(g3.headers).size === g3.headers.length);
  const gone = !g3.order.some(([, , g]) => g === 'Test Group');
  ok(`${N}: I92 a group with no lines left is gone`, gone === !g3.headers.includes('Test Group'));
  // new group sheet
  await p.click('[data-act=newgroup]'); await p.waitForSelector('form[data-act=grpnew]');
  await p.fill('form[data-act=grpnew] input[name=g]', 'Test Group Two'); await p.click('form[data-act=grpnew] button.primary'); await p.waitForTimeout(300);
  ok(`${N}: I92 a new group with an existing name is refused (sheet stays)`, (await p.$$('form[data-act=grpnew]')).length === 1);
  await p.fill('form[data-act=grpnew] input[name=g]', 'Test Group'); await p.click('form[data-act=grpnew] button.primary'); await p.waitForTimeout(300);
  ok(`${N}: I92 a new group needs at least one ticked line (sheet stays)`, (await p.$$('form[data-act=grpnew]')).length === 1);
  const pick = await p.evaluate((lid) => { const shown = window.__app.state.agg.order.filter((l) => l.sec === 'variable' && l.id !== lid).map((l) => l.id); return [...document.querySelectorAll('form[data-act=grpnew] input[name=ln]')].map((e) => e.value).find((v) => shown.includes(v)); }, lid);
  await p.check(`form[data-act=grpnew] input[value="${pick}"]`); await p.click('form[data-act=grpnew] button.primary'); await p.waitForTimeout(700);
  const g4 = await grpState(p);
  ok(`${N}: I92 the new group holds the ticked line`, g4.order.some(([id, , g]) => id === pick && g === 'Test Group') && g4.headers.includes('Test Group'), JSON.stringify(g4.headers));
  // New line in group
  await p.click('.grp-h[data-grp="Test Group"]'); await p.waitForSelector('form[data-act=grpren]'); await p.click('[data-act=newlinegrp]'); await p.waitForSelector('form[data-act=newline]');
  ok(`${N}: I92 "New line in this group" presets the group`, await p.evaluate(() => document.querySelector('form[data-act=newline] select[name=group]').value) === 'Test Group');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  const after = await p.evaluate(() => window.__app.state.agg.summary.reduce((x, m) => x + m.spent, 0));
  ok(`${N}: I92 total spent does not change`, Math.abs(after - before) < 0.005, `${before} ${after}`);
  // loading a rules file keeps your own names and groups
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.click('[data-tab=data]'); await p.waitForTimeout(300);
  await p.setInputFiles('input[data-act=import]', [rulesF]); await confirmDialog(p); await p.waitForTimeout(1200); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  const g5 = await p.evaluate(() => window.__app.state.agg.order.filter((l) => l.sec === 'variable').map((l) => [l.id, l.label, l.group]));
  ok(`${N}: I92 loading a rules file keeps your own names and groups`, g5.some(([id, label, g]) => id === lid && label === 'Test line' && g === 'Test Group Two'), JSON.stringify(g5.find((x) => x[0] === lid)));
  ok(`${N}: no errors (B66, I92)`, p.errs.length === 0, p.errs.join('; ')); await p.context().close();
}
await b.close(); done();
