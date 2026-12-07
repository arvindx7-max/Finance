// Taps, forms and start-up. The rest of the app lives in the modules imported below.
import { aggregate, reconcile, DEFAULT_SETTINGS, emptyProfile, lines, SECTIONS, USER_SECTIONS, lineLabel, lineMeta, monthLabel, deDate, monthOf, setLineProps } from './model.js';
import { buildWorkbook } from './xlsx.js';
import * as C from './cloud.js';
import { $, closeSheet, eur, h, hideBusy, sheet, showBusy, toast } from './util.js';
import { all, clear, kvGet, kvSet, lock, rawClear, rawDel, scheduleSeal, sealAll } from './storage.js';
import { clearDemoFlag, exitDemoEmpty, exitWithBiometrics, exitWithPassphrase, startDemo, startDemoEmpty, startDemoLocked } from './demo.js';
import { change, fresh, load, recompute, state, txById, undo } from './state.js';
import { cfg, chooseVault, cloud, createVaultFlow, loadCloud, refreshStatus, saveCloudMeta, syncNow, unlockFlow } from './sync.js';
import { BIO, ask, dialogDone, disableLock, enableLock, lockFallback, lockNow, unlockApp } from './security.js';
import { applyMotion, setMotion } from './motion.js';
import { exportBackup, exportExcel, exportRules, importFiles } from './io.js';
import { syncMappingForm } from './banks.js';
import { countRest, entrySheet, removeEntry, saveEntry, syncEntryForm } from './entries.js';
import { APP_VERSION, addUserRule, applyLayout, currentLayout, applyPalette, applyTheme, currentPalette, assign, budgetSheet, createLine, currentTheme, drillSheet, forgetView, goalSheet, isDark, ld, lineHtml, lineBack, lineSheet, undoReviewAnswer, debugSheet, manageSheet, monthsIn, newLineSheet, sectionSheet, grp, groupNames, groupSheet, moveGroupSheet, newGroupSheet, oneTimeSheet, overviewSheet, periodLabel, render, ruleMatches, ruleSheetHtml, savBalSheet, searchHits, searchResults, takePendingNew, txList } from './views.js';
// ---------------- events ----------------
// B40: no pinch zoom (iPhone and Mac Safari send gesture events; other browsers send ctrl + wheel).
['gesturestart', 'gesturechange'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
document.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
const TAB_LABEL = { overview: 'Overview', months: 'Months', insights: 'Insights', review: 'Review', data: 'Data', settings: 'Settings' };
// Open Months at a section (and month), remembering where we came from for the "‹ back" link.
function goMonths(section, month) {
  if (state.tab !== 'months') state.back = { tab: state.tab, label: TAB_LABEL[state.tab], y: window.scrollY };
  state.tab = 'months'; state.section = section; state.focusMonth = month || null;
  forgetView(); render(); window.scrollTo(0, 0);
}
// I65 Demo mode. Import, export, sync, backup and erase are off while it runs (and their buttons are not shown).
const DEMO_OFF = new Set(['backup', 'excel', 'exportrules', 'pickrules', 'gsignin', 'syncnow', 'pickvault', 'lockvault', 'forgetvault', 'disconnect', 'wipe', 'lockoff', 'lockfallback', 'unlockapp', 'addentry', 'countrest']);
// I79: a device with nothing on it has nothing to protect, so "See a demo" needs no passphrase there.
const nothingToProtect = () => !lock.on && !state.tx.length && !state.statements.length && !(cloud.meta && cloud.meta.fileId) && JSON.stringify(state.settings) === JSON.stringify(fresh());
async function startDemoFlow() {
  if (nothingToProtect()) { try { await startDemoEmpty(); } catch (err) { toast(err.message); return; } location.reload(); return; }
  if (!lock.on && !(cloud.meta && cloud.meta.fileId && cloud.key)) { toast('Turn on cloud sync or app lock first, so your data can be protected during the demo.'); return; }
  let pass = null;
  if (lock.on) {
    if (!(await ask({ title: 'Start the demo?', text: `Your bookings, answers and rules stay encrypted and hidden. The app then shows made-up data only. To see your data again, exit the demo with ${BIO}.`, ok: 'Start demo' }))) return;
  } else {
    pass = await ask({ title: 'Start the demo?', text: 'Your bookings, answers and rules are encrypted with your vault passphrase and hidden. The app then shows made-up data only, and your Google sign-in on this device ends. To see your data again, exit the demo with the same passphrase.', input: '', password: true, ok: 'Start demo' });
    if (!pass) return;
  }
  showBusy('Starting the demo…');
  try { await startDemo(pass); } catch (err) { hideBusy(); toast(err.message); return; }
  location.reload();
}
async function exitDemoFlow() {
  const dm = await kvGet('demo', null); const locked = !!dm && dm.mode === 'lock';
  if (dm && dm.mode === 'empty') { await exitDemoEmpty(); location.reload(); return; } // nothing was hidden: no proof needed
  const d = $('#dialog'); const close = () => { d.hidden = true; d.innerHTML = ''; d.onclick = null; };
  d.innerHTML = `<div class="dialog-card" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t"><h2 id="dlg-t">Exit the demo?</h2><p>Confirm it is you to show your own data again. Demo changes are discarded.</p>
    <div class="stack">${locked ? `<button class="btn primary" data-xd="bio">Exit with ${BIO}</button><button class="link" data-xd="fallback">Use my passphrase instead</button>` : '<input id="xd-pass" type="password" placeholder="Vault passphrase" autocomplete="current-password"><button class="btn primary" data-xd="pass">Exit with passphrase</button><button class="link" data-xd="restore">Restore from Google Drive instead</button>'}<button class="btn" data-xd="stay">Stay in demo</button></div><p class="fine bad" id="xd-msg" role="status"></p></div>`;
  d.hidden = false;
  d.onclick = async (e) => {
    const k = e.target.closest('[data-xd]')?.dataset.xd; if (!k) return;
    if (k === 'stay') { close(); return; }
    if (k === 'fallback') { close(); await lockFallback(); return; }
    if (k === 'restore') { // B61: forgot the passphrase, or the protected copy cannot be opened
      close();
      if (!(await ask({ title: 'Restore from Google Drive instead?', text: 'This ends the demo on this device without opening your protected copy. Changes made on this device that were not yet synced to Google Drive are lost. Afterwards you sign in with Google and enter your vault passphrase to bring your data back.', ok: 'Restore from Google Drive', danger: true }))) return;
      try { await clearDemoFlag(); location.reload(); } catch (err) { toast(err.message); }
      return;
    }
    try { if (k === 'bio') await exitWithBiometrics(); else await exitWithPassphrase($('#xd-pass').value); location.reload(); }
    catch (err) { $('#xd-msg').textContent = err.message; }
  };
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button, [data-section], [data-cell], [data-drill], [data-pjump], [data-gosec], [data-summonth], [data-mvmode]');
  if (!b) return;
  const ds = b.dataset;
  if (ds.tab) {
    closeSheet();
    if (ds.tab === state.tab) { // already here: back to the start of this tab
      if (state.tab === 'months') state.focusMonth = null;
      if (state.tab === 'overview' || state.tab === 'insights') { const ms = state.agg.months; state.period = { mode: 'month', key: ms[ms.length - 1] }; }
      forgetView();
    }
    state.back = null; state.tab = ds.tab; render(); window.scrollTo(0, 0); return;
  }
  if (ds.pmode) { state.period.mode = ds.pmode; state.period.key = null; render(); return; }
  if (ds.pkey) { state.period.key = ds.pkey; render(); return; }
  if (ds.themeset) { applyTheme(ds.themeset); render(); return; }
  if (ds.motionset) { setMotion('mode', ds.motionset); render(); return; }
  if (ds.speedset) { setMotion('speed', ds.speedset); render(); return; }
  if (ds.mvmode) { state.mvMode = ds.mvmode; render(); return; } // v23: Clear > Months > Variable: Groups or Table
  if (ds.summonth) { state.sumMonth = ds.summonth; render(); return; } // I53/I54: Mac summary follows the chosen month
  if (ds.section) { state.section = ds.section; render(); return; }
  if (ds.cell) {
    const key = ds.cell; const i = key.lastIndexOf('|'); const id = key.slice(0, i), m = key.slice(i + 1);
    const html = () => { const c = state.agg.cell[key]; return `<h2>${h(lineLabel(id))}</h2><p class="fine">${monthLabel(m)} · ${c ? `${c.txs.length} booking${c.txs.length > 1 ? 's' : ''} · ${eur(c.amt)}` : 'no bookings left on this line'}</p>${c ? txList(c.txs) : ''}<button class="btn" data-act="close">Done</button>`; };
    sheet(html(), html);
    return;
  }
  if (ds.dlg) {
    if (dialogDone) {
      const inp = $('#dlg-in'); const fm = $('#dialog form[data-dlgform]');
      let v = inp ? inp.value : true;
      if (fm) { const fd = new FormData(fm); v = {}; for (const k of new Set(fd.keys())) { const all = fd.getAll(k); v[k] = all.length > 1 || k === 'desc' ? all : all[0]; } }
      dialogDone(ds.dlg === 'ok' ? v : null);
    }
    return;
  }
  if (ds.pjump) { const i = ds.pjump.indexOf('|'); state.period = { mode: ds.pjump.slice(0, i), key: ds.pjump.slice(i + 1) }; render(); return; }
  if (ds.delrule) { const i = ds.delrule.lastIndexOf('|'); const kw = ds.delrule.slice(0, i), sg = ds.delrule.slice(i + 1); await change(`Rule "${kw}" removed`, (s) => { s.profile.rules = s.profile.rules.filter((r) => !(r.mine && r.label === kw && (r.sign || '') === sg)); }); return; }
  if (ds.gosec) { goMonths(ds.gosec, state.period.mode === 'month' ? state.period.key : null); return; }
  if (ds.drill) {
    const i = ds.drill.lastIndexOf('|'); const g = ds.drill.slice(0, i), key = ds.drill.slice(i + 1); const mode = state.period.mode === 'all' ? 'month' : state.period.mode; const ms = monthsIn(key, mode);
    overviewSheet(`${g}, ${periodLabel(key, mode)}`, state.agg.rows.filter((t) => t.line && ms.includes(monthOf(t.date)) && lineMeta(t.line).sec === 'variable' && (lineMeta(t.line).group || 'Other') === g).map((t) => t.id), { section: 'variable', month: ms[ms.length - 1] });
    return;
  }
  if (ds.vendor) {
    const ms = monthsIn(state.period.key, state.period.mode);
    overviewSheet(`${ds.vendor}, ${periodLabel(state.period.key, state.period.mode)}`, state.agg.rows.filter((t) => t.vendor === ds.vendor && ms.includes(monthOf(t.date)) && t.line && lineMeta(t.line).sec === 'variable').map((t) => t.id), { section: 'variable', month: ms[ms.length - 1] });
    return;
  }
  if (ds.tx) { const id = ds.tx; const html = () => { const t = txById(id); return `<h2>${h(t.vendor)}</h2>${txList([t])}<button class="btn" data-act="close">Done</button>`; }; sheet(html(), html); return; }
  if (ds.onetime) { oneTimeSheet(ds.onetime); return; }
  if (ds.suggest) { // I68: one tap on a suggested line = the same as picking it in the list (honours the "Apply to every booking" switch)
    const box = document.querySelector(`[data-txall="${CSS.escape(ds.sugtx)}"]`);
    await assign(ds.sugtx, ds.suggest, !!(box && box.checked)); return;
  }
  if (ds.reviewundo !== undefined) { await undoReviewAnswer(+ds.reviewundo); return; }
  if (ds.line) { lineSheet(ds.line); return; } // I69
  if (ds.ldmonth !== undefined) { ld.month = ds.ldmonth || null; sheet(lineHtml(), lineHtml); return; }
  if (ds.passyes) { const id = ds.passyes; await change('Marked as forwarded abroad from savings', (s) => { s.txRules[id] = 'pt.sav'; }); return; }
  if (ds.dismiss) { const id = ds.dismiss; await change('Kept as regular spend', (s) => { (s.flagDismissed ||= {})[id] = true; }); return; }
  if (ds.deltrip) { const i = +ds.deltrip; await change('Trip removed', (s) => { s.trips.splice(i, 1); }); return; }
  if (ds.delvendor) { const k = ds.delvendor; await change('Vendor answer removed', (s) => { delete s.vendorRules[k]; }); return; }
  if (ds.delentry) { await removeEntry(ds.delentry); return; }
  if (ds.deltx) { const k = ds.deltx; await change('Booking answer removed', (s) => { delete s.txRules[k]; }); return; }
  if (ds.secline) { sectionSheet(ds.secline); return; }
  if (ds.grp) { groupSheet(ds.grp); return; }
  if (ds.grpmove) { moveGroupSheet(ds.grpmove); return; }
  if (ds.renline) { // any line can be renamed (I92); the name is kept in your private rules
    const id = ds.renline; const m = lineMeta(id); if (!m) return;
    const name = await ask({ title: 'Rename line', text: 'Only the name changes. Bookings, rules and totals stay the same.', input: m.label, ok: 'Rename' }); if (!name || !name.trim()) return;
    await change('Line renamed', (s) => { setLineProps(s, id, { label: name.trim() }); }); return;
  }
  if (ds.delline) {
    const id = ds.delline; const n = state.agg.rows.filter((t) => t.line === id).length;
    if (n && !(await ask({ title: 'Remove this line?', text: `${n} booking${n > 1 ? 's use' : ' uses'} it. They will go back to the rules or to Review.`, ok: 'Remove', danger: true }))) return;
    await change('Line removed', (s) => {
      s.profile.lines = s.profile.lines.filter((x) => x.id !== id);
      for (const k of Object.keys(s.vendorRules)) if (s.vendorRules[k] === id) delete s.vendorRules[k];
      for (const k of Object.keys(s.txRules)) if (s.txRules[k] === id) delete s.txRules[k];
    });
    return;
  }
  const act = ds.act;
  if (lock.demo && DEMO_OFF.has(act)) { toast('Not available in the demo.'); return; }
  if (act === 'addentry') entrySheet();
  else if (act === 'countrest') await countRest();
  else if (act === 'backup') await exportBackup();
  else if (act === 'excel') await exportExcel();
  else if (act === 'exportrules') await exportRules();
  else if (act === 'pickrules') pickRulesFile();
  else if (act === 'ldmovego') { if (ld.sel.size) { ld.moving = true; sheet(lineHtml(), lineHtml); } }
  else if (act === 'ldback') lineBack();
  else if (act === 'ldall') { ld.all = true; sheet(lineHtml(), lineHtml); }
  else if (act === 'manage') manageSheet();
  else if (act === 'newrule') sheet(ruleSheetHtml());
  else if (act === 'settings') { closeSheet(); state.back = { tab: state.tab, label: TAB_LABEL[state.tab], y: window.scrollY }; state.tab = 'settings'; render(); window.scrollTo(0, 0); } // I50: the gear on the phone
  else if (act === 'search') { closeSheet(); if (state.tab !== 'months') state.back = { tab: state.tab, label: TAB_LABEL[state.tab], y: window.scrollY }; // B48: remember where you were
    state.tab = 'months'; state.section = 'search'; render(); window.scrollTo(0, 0); const q = $('#q'); if (q) q.focus(); }
  else if (act === 'back') { const bk = state.back; state.back = null; if (bk) { state.tab = bk.tab; render(); window.scrollTo(0, bk.y || 0); } }
  else if (act === 'editmonths') { closeSheet(); goMonths(b.dataset.sec, b.dataset.month); }
  else if (act === 'startdemo') await startDemoFlow();
  else if (act === 'exitdemo') await exitDemoFlow();
  else if (act === 'showdemo') { try { await startDemoLocked(); location.reload(); } catch (err) { toast(err.message); } }
  else if (act === 'seedemo') await startDemoFlow();
  else if (act === 'opendemo') { state.demoStart = false; render(); window.scrollTo(0, 0); }
  else if (act === 'locknow') await lockNow();
  else if (act === 'startrestore') { state.start = 'restore'; render(); }
  else if (act === 'startback') { state.start = null; render(); }
  else if (act === 'unlockapp') await unlockApp();
  else if (act === 'lockfallback') await lockFallback();
  else if (act === 'lockoff') { if (await ask({ title: 'Turn off app lock?', text: `The data on this device will no longer be encrypted with ${BIO}; your device's own lock still protects it.`, ok: 'Turn off', danger: true })) { await disableLock(); render(); toast('App lock is off'); } }
  else if (act === 'editbudgets') budgetSheet();
  else if (act === 'editgoal') goalSheet();
  else if (act === 'editsavbal') savBalSheet();
  else if (act === 'clearsavbal') { closeSheet(); await change('Savings starting balance removed', (s) => { s.savingsStart = null; }); }
  else if (act === 'cleargoal') { closeSheet(); await change('Savings goal removed', (s) => { s.goal = null; }); }

  else if (act === 'gsignin') {
    if (C.isStandalone()) { C.signIn(cfg.googleClientId, 'sync'); return; }
    try {
      cloud.token = await C.signInWindow(cfg.googleClientId); await kvSet('gtoken', cloud.token);
      refreshStatus(); if (!cloud.meta || !cloud.meta.fileId) await chooseVault(); else await syncNow();
      render();
    } catch (err) { if (err.code === 'popup_failed_to_open') C.signIn(cfg.googleClientId, 'sync'); else toast(err.message); }
  }
  else if (act === 'syncnow') await syncNow();
  else if (act === 'pickvault') await cloudAction('Opening Google Drive…', async () => { const id = await C.pickVault(cloud.token.token, cfg.googleApiKey, cfg.googleAppId); if (id) { cloud.meta = { fileId: id, owner: false }; await saveCloudMeta(); } });
  else if (act === 'lockvault') { cloud.key = null; await kvSet('cloudKey', null); forgetLockedVaultKey(); refreshStatus(); render(); toast('Vault locked on this device'); }
  else if (act === 'forgetvault' || act === 'disconnect') {
    if (act === 'disconnect' && !(await ask({ title: 'Stop syncing this device?', text: 'Your data stays on this device and in Google Drive.', ok: 'Stop syncing', danger: true }))) return;
    cloud.meta = null; cloud.key = null; cloud.dirty = false; await kvSet('cloud', null); await kvSet('cloudKey', null); forgetLockedVaultKey(); refreshStatus(); render();
  }
  else if (act === 'theme') { applyTheme(isDark() ? 'light' : 'dark'); render(); }
  else if (act === 'newline') newLineSheet(null);
  else if (act === 'newgroup') newGroupSheet();
  else if (act === 'newlinegrp') newLineSheet(null, 'variable', '', grp.name);
  else if (act === 'undo') { $('#toast').hidden = true; closeSheet(); await undo(); }
  else if (act === 'resetflags') { await change('One-time checks reset', (s) => { s.flagDismissed = {}; }); }
  else if (act === 'close') closeSheet();
  else if (act === 'debuginfo') debugSheet();
  else if (act === 'copydebug') { const ta = $('#dbg-text'); try { await navigator.clipboard.writeText(ta.value); } catch { ta.select(); try { document.execCommand('copy'); } catch { /* the text stays selected */ } } toast('Copied'); }
  else if (act === 'revselect') { state.reviewSel = state.reviewSel ? null : new Set(); render(); }
  else if (act === 'tripoffer-no') { if (!state.tripOffer) return; (state.tripOfferNo ||= new Set()).add(`${state.tripOffer.from}|${state.tripOffer.to}`); render(); }
  else if (act === 'goreview') { closeSheet(); state.tab = 'review'; render(); }
  else if (act === 'wipe') {
    if (!(await ask({ title: 'Erase everything on this device?', text: 'All bookings, statements, rules and answers on this device are removed. Your vault in Google Drive is not touched.', ok: 'Erase', danger: true }))) return;
    await clear('tx'); await clear('statements'); await clear('kv');
    lock.on = false; lock.key = null; lock.meta = null; lock.vaultRaw = null;
    state.tx = []; state.statements = []; state.settings = fresh(); state.lastBackup = null; state.settingsBackup = null; state.undo = []; cloud.meta = null; cloud.key = null; cloud.token = null; refreshStatus(); recompute(); render();
  }
});
// I70: drop statements anywhere on the window (devices with a mouse or trackpad). A dropped file must never open in the browser, so every file drop is handled here.
{
  let depth = 0; const dz = $('#dropzone');
  const files = (e) => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  const openNow = () => !$('#dialog').hidden || !$('#sheet').hidden || !$('#busy').hidden; // a question, sheet or import is open
  const canDrop = () => !(lock.on && !lock.key) && !lock.demo && !openNow() && matchMedia('(hover: hover) and (pointer: fine)').matches;
  const wanted = (f) => /\.(pdf|csv|json)$/i.test(f.name) || /^(application\/pdf|text\/csv|application\/json)$/.test(f.type);
  document.addEventListener('dragenter', (e) => { if (!files(e)) return; e.preventDefault(); depth++; if (canDrop()) dz.hidden = false; });
  document.addEventListener('dragover', (e) => { if (!files(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = canDrop() ? 'copy' : 'none'; });
  document.addEventListener('dragleave', (e) => { if (!files(e)) return; depth = Math.max(0, depth - 1); if (!depth) dz.hidden = true; });
  document.addEventListener('drop', async (e) => {
    if (!files(e)) return; e.preventDefault(); depth = 0; dz.hidden = true;
    if (!canDrop()) { toast(lock.demo ? 'Not available in the demo.' : openNow() ? 'Close the open window first, then drop the files again.' : 'Unlock the app first to import files.'); return; }
    const all = [...e.dataTransfer.files]; const ok = all.filter(wanted);
    if (!ok.length) { toast('Only PDF and CSV statements, and rules or backup files can be imported.'); return; }
    if (ok.length < all.length) toast(`${all.length - ok.length} other file${all.length - ok.length > 1 ? 's were' : ' was'} ignored.`);
    await importFiles(ok);
  });
}
// I64: the rules-file notice opens the file picker directly (must run inside the tap).
function pickRulesFile() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
  i.onchange = async () => { if (i.files.length) await importFiles([...i.files]); };
  i.click();
}
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset.act === 'import' && t.files.length) { await importFiles([...t.files]); t.value = ''; return; }
  if (t.dataset.revtick !== undefined) { // I86: tick a shop
    if (!state.reviewSel) return;
    if (t.checked) state.reviewSel.add(t.dataset.revtick); else state.reviewSel.delete(t.dataset.revtick);
    // Update in place (no full render) so keyboard and screen-reader focus stays on the checkbox.
    const li = t.closest('li'); if (li) li.classList.toggle('on', t.checked);
    const n = state.reviewSel.size, form = $('form[data-act=revapply]'), hint = $('#rev-hint');
    if (!form || !hint) { render(); return; }
    const nb = [...document.querySelectorAll('[data-revtick]')].filter((c) => c.checked).reduce((x, c) => x + (+c.dataset.n || 0), 0);
    form.hidden = !n; hint.hidden = !!n;
    $('#rev-lbl').textContent = `One line for the ${n} ticked shop${n === 1 ? '' : 's'}`;
    $('#rev-btn').textContent = `Apply to ${n} shop${n === 1 ? '' : 's'} (${nb} booking${nb === 1 ? '' : 's'})`;
    return;
  }
  if (t.dataset.ldtick !== undefined) { // I69: tick bookings of a line to move them
    if (t.checked) ld.sel.add(t.dataset.ldtick); else ld.sel.delete(t.dataset.ldtick);
    const mv = $('#ld-move'); if (mv) { const n = ld.sel.size; mv.disabled = !n; mv.textContent = n ? `Move ${n} booking${n === 1 ? '' : 's'}…` : 'Tick bookings to move them'; }
    return;
  }
  if (t.dataset.cashtrack !== undefined) { const on = t.checked; await change(on ? 'Cash is tracked: ATM withdrawals move to a wallet' : 'ATM withdrawals count as spent', (s) => { s.cash = on ? 'track' : 'count'; }); return; }
  if (t.form && t.form.dataset.act === 'addentry') { syncEntryForm(t.form); return; }
  if (t.form && t.form.dataset.dlgform !== undefined && t.name === 'amountMode') { syncMappingForm(t.form); return; }
  if (t.dataset.skipempty !== undefined) { const on = t.checked; await change(on ? 'Months with nothing in them are skipped' : 'All months are shown', (s) => { s.skipEmptyMonths = on; }); return; }
  if (t.dataset.act === 'palette') { applyPalette(t.value); render(); return; }
  if (t.dataset.act === 'layout') { applyLayout(t.value); render(); return; }
  if (t.name === 'sec' && t.closest('form[data-act="secline"], form[data-act="newline"]')) { // the Group choice only matters for Variable
    t.closest('form').querySelectorAll('label.grp').forEach((el) => { el.hidden = t.value !== 'variable'; });
    return;
  }
  if (t.name === 'group' && t.form && t.form.dataset.act === 'grpmove') { // the new-group name is only asked for when "New group…" is chosen
    t.form.querySelectorAll('label.grp').forEach((el) => { el.hidden = t.value !== '__newgroup'; }); return;
  }
  if (t.dataset.txline !== undefined && t.value) {
    const allBox = document.querySelector(`[data-txall="${CSS.escape(t.dataset.txline)}"]`);
    const all_ = !!(allBox && allBox.checked);
    if (t.value === '__new') { newLineSheet({ txId: t.dataset.txline, all: all_ }, t.dataset.moneyin ? 'income' : 'variable'); return; }
    await assign(t.dataset.txline, t.value, all_);
    const li = t.closest('li'); if (li) li.classList.add('saved');
  }
  if (t.dataset.txname !== undefined) { // I88: a name for this booking, shown instead of the shop name
    const id = t.dataset.txname; const v = t.value.trim();
    await change(v ? 'Name saved' : 'Name removed', (s) => { s.txNames ||= {}; if (v) s.txNames[id] = v; else delete s.txNames[id]; });
    return;
  }
  if (t.dataset.note !== undefined) {
    const id = t.dataset.note; const v = t.value.trim();
    await change(v ? 'Note saved' : 'Note removed', (s) => { s.notes ||= {}; if (v) s.notes[id] = v; else delete s.notes[id]; });
    return;
  }
  if (t.name === 'sec') { const f = t.form; f.querySelectorAll('.grp').forEach((g) => { g.hidden = t.value !== 'variable'; }); }
});
document.addEventListener('input', (e) => {
  const rf = e.target.form && e.target.form.dataset.act === 'saverule' ? e.target.form : null;
  if (rf) { const kw = rf.kw.value.trim(); const hits = kw.length >= 2 ? ruleMatches(kw, rf.sign.value) : []; $('#rule-preview').textContent = kw.length >= 2 ? `Matches ${hits.length} booking${hits.length === 1 ? '' : 's'} so far${hits.length ? `: ${[...new Set(hits.map((t) => t.vendor))].slice(0, 4).join(', ')}` : ''}.` : 'Type at least 2 characters to see which bookings match.'; }
  if (e.target.id === 'q') { state.q = e.target.value; $('#results').innerHTML = searchResults(); }
  if (e.target.form && e.target.form.dataset.act === 'saverule' && e.target.name === 'sign') e.target.form.kw.dispatchEvent(new Event('input', { bubbles: true }));
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target; const fd = new FormData(f);
  if (f.dataset.act === 'addentry') { await saveEntry(fd); return; }
  if (f.dataset.act === 'revapply') { // I86: one line for every ticked shop
    const line = fd.get('line'); const keys = [...(state.reviewSel || [])]; if (!line || !keys.length) return;
    const all = !!fd.get('all'); const byV = {}; for (const t of state.agg.review) (byV[t.vkey] ||= []).push(t);
    await change(`${keys.length} shop${keys.length === 1 ? '' : 's'} moved to ${lineLabel(line)}`, (s) => {
      for (const k of keys) {
        const ts = byV[k] || []; if (!ts.length) continue;
        if (all) { s.vendorRules[k] = line; for (const t of ts) delete s.txRules[t.id]; } else for (const t of ts) s.txRules[t.id] = line;
        state.reviewDone = [...state.reviewDone.filter((d) => d.vkey !== k), { vkey: k, txId: ts[0].id, line, vendor: ts[0].vendor, label: lineLabel(line), all }];
      }
    });
    state.reviewSel = null; render(); return;
  }
  if (f.dataset.act === 'tripoffer') { // I85: create the trip and put its waiting bookings on it
    const name = fd.get('name').trim(); const from = fd.get('from'), to = fd.get('to');
    if (to < from) { toast('The trip ends before it starts.'); return; }
    if ((state.settings.trips || []).some((x) => x.name === name)) { toast('A trip with this name exists already.'); return; }
    const ids = (state.tripOffer ? state.tripOffer.ids : []).filter((id) => { const t = txById(id); return t && t.date >= from && t.date <= to; });
    await change(`Trip "${name}" added`, (s) => { s.trips.push({ name, from, to, scope: 'all' }); for (const id of ids) s.txRules[id] = `trip:${name}`; });
    return;
  }
  if (f.dataset.act === 'addtrip') {
    if (fd.get('to') < fd.get('from')) { toast('The trip ends before it starts.'); return; }
    const trip = { name: fd.get('name').trim(), from: fd.get('from'), to: fd.get('to'), scope: fd.get('all') ? 'all' : 'dining' };
    await change(`Trip "${trip.name}" added`, (s) => { s.trips.push(trip); });
  } else if (f.dataset.act === 'start') {
    const v = fd.get('start') || null; await change('Start month saved', (s) => { s.startMonth = v; });
  } else if (f.dataset.act === 'secline') {
    const fd = new FormData(f); const id = f.dataset.id, sec = fd.get('sec'), grp = sec === 'variable' ? (fd.get('group') || '') : '';
    if (!USER_SECTIONS.includes(sec)) return;
    closeSheet();
    await change('Line moved to another section', (s) => { const l = s.profile.lines.find((x) => x.id === id); if (l) { l.sec = sec; l.group = grp; } });
  } else if (f.dataset.act === 'grpren') {
    const old = f.dataset.oldgrp, nm = (fd.get('g') || '').trim(); if (!nm || nm === old) return;
    if (groupNames().includes(nm)) { toast('A group with this name exists already.'); return; }
    const ids = lines().filter((l) => l.sec === 'variable' && (l.group || '') === old).map((l) => l.id);
    grp.name = nm;
    await change('Group renamed', (s) => { for (const id of ids) setLineProps(s, id, { group: nm }); });
  } else if (f.dataset.act === 'grpmove') {
    let g = fd.get('group'); if (g === '__newgroup') g = (fd.get('newgroup') || '').trim();
    if (!g) { toast('Name the new group.'); return; }
    const id = f.dataset.id; closeSheet();
    await change('Line moved to another group', (s) => { setLineProps(s, id, { group: g }); });
  } else if (f.dataset.act === 'grpnew') {
    const nm = (fd.get('g') || '').trim(), ids = fd.getAll('ln');
    if (!nm) { toast('Name the group.'); return; }
    if (groupNames().includes(nm)) { toast('A group with this name exists already.'); return; }
    if (!ids.length) { toast('Tick at least one line to put in the group.'); return; }
    closeSheet();
    await change(`Group "${nm}" created`, (s) => { for (const id of ids) setLineProps(s, id, { group: nm }); });
  } else if (f.dataset.act === 'newline') {
    const sec = fd.get('sec'); let group = fd.get('group');
    if (group === '__newgroup') group = (fd.get('newgroup') || '').trim() || 'Other';
    const ctx = takePendingNew();
    const label = fd.get('label').trim();
    const tx = ctx ? txById(ctx.txId) : null;
    closeSheet();
    await change(tx ? `Created "${label}" and moved ${tx.vendor}` : `Line "${label}" created`, (s) => {
      const id = createLine(s, { label, sec, group });
      if (tx) { if (ctx.all) s.vendorRules[tx.vkey] = id; else s.txRules[tx.id] = id; }
    });
  } else if (f.dataset.act === 'onetime') {
    const txId = f.dataset.tx; const label = (fd.get('label') || '').trim(); const existing = fd.get('existing');
    if (!label && !existing) { toast('Name the item or pick an existing one-time line.'); return; }
    closeSheet();
    await change(`Moved to one-time: ${label || lineLabel(existing)}`, (s) => {
      s.txRules[txId] = existing || createLine(s, { label, sec: 'onetime', group: '' });
      if (s.flagDismissed) s.flagDismissed[txId] = null;
    });
  } else if (f.dataset.act === 'budgets') {
    const nb = {}; for (const [k, v] of fd.entries()) if (v !== '' && +v > 0) nb[k] = +v;
    closeSheet(); await change('Budgets saved', (s) => { s.budgets = nb; });
  } else if (f.dataset.act === 'savbal') {
    const v = { month: fd.get('month'), amount: Math.round(parseFloat(String(fd.get('amount')).replace(',', '.')) * 100) / 100 };
    if (Number.isNaN(v.amount)) return;
    closeSheet(); await change('Savings starting balance saved', (s) => { s.savingsStart = v; });
  } else if (f.dataset.act === 'goal') {
    const goal = { year: +fd.get('year'), amount: +fd.get('amount') };
    closeSheet(); await change('Savings goal saved', (s) => { s.goal = goal; });
  } else if (f.dataset.act === 'saverule') {
    const kw = fd.get('kw').trim(); const line = fd.get('line'); const sign = fd.get('sign') || '';
    if (kw.length < 2 || !line) return;
    await change(`Rule "${kw}" saved`, (s) => addUserRule(s, kw, line, sign)); manageSheet();
  } else if (f.dataset.act === 'bulk') {
    const line = fd.get('line'); if (!line) return; const ids = searchHits().map((t) => t.id); const kw = state.q.trim();
    const n = ids.length;
    await change(`${n} booking${n === 1 ? '' : 's'} moved to ${lineLabel(line)}${fd.get('future') ? ', with a rule for future ones' : ''}`, (s) => {
      for (const id of ids) s.txRules[id] = line;
      if (fd.get('future')) addUserRule(s, kw, line, '');
    });
  } else if (f.dataset.act === 'ldmove') {
    const line = fd.get('line'); const ids = [...ld.sel]; if (!line || !ids.length) return;
    const from = ld.line; ld.sel = new Set(); ld.moving = false;
    await change(`${ids.length} booking${ids.length === 1 ? '' : 's'} moved to ${lineLabel(line)}`, (s) => { for (const id of ids) s.txRules[id] = line; });
    if (state.agg.rows.some((t) => t.line === from)) lineBack(); else closeSheet();
  } else if (f.dataset.act === 'lockon') {
    showBusy(`Setting up ${BIO}…`);
    try { await enableLock(fd.get('p')); toast('App lock is on'); } catch (err) { toast(err.message); } finally { hideBusy(); render(); }
  } else if (f.dataset.act === 'createvault') {
    if (fd.get('p1') !== fd.get('p2')) { toast('The two passphrases are different.'); return; }
    await cloudAction('Creating your encrypted vault…', () => createVaultFlow(fd.get('p1'), !!fd.get('remember')));
  } else if (f.dataset.act === 'unlock') {
    await cloudAction('Unlocking…', () => unlockFlow(fd.get('p'), !!fd.get('remember')));
  }
});
// B46: with App lock on, the vault key also lives inside the locked data; drop it there too, or Face ID would reopen the vault.
function forgetLockedVaultKey() { if (lock.vaultRaw) { lock.vaultRaw = null; if (lock.on) scheduleSeal(); } }
export async function cloudAction(msg, fn) {
  showBusy(msg);
  try { await fn(); refreshStatus(); toast('Cloud sync is on'); }
  catch (e) { if (e.code === 401) { cloud.token = null; await kvSet('gtoken', null); } refreshStatus(); vaultProblem(e); }
  finally { hideBusy(); render(); }
}
// B11: when connecting to a vault fails, say exactly why and keep it on screen (a screenshot then shows the cause).
function vaultProblem(e) {
  const code = e.code || (e.name === 'TypeError' ? 'network' : 'other');
  sheet(`<h2>Couldn't connect to the vault</h2><p>${h(e.message || 'Something went wrong.')}</p><p class="fine">Details for a screenshot: ${h(String(code))} · ${new Date().toLocaleString('de-DE')} · ${h(APP_VERSION)}</p><button class="btn" data-act="close">Done</button>`);
}
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });
$('#dialog').addEventListener('dlgopen', () => syncMappingForm($('#dialog form[data-dlgform]')));
document.addEventListener('keydown', (e) => {
  // A file picker dressed as a button (a label around a hidden file input): Enter and Space open it too.
  const fb = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('label[role=button]');
  if (fb) { const inp = fb.querySelector('input[type=file]'); if (inp) { e.preventDefault(); inp.click(); return; } }
  // I74: on the Review tab, keys 1 to 3 pick the first suggested line of the shop on top
  if (/^[1-3]$/.test(e.key) && state.tab === 'review' && !state.reviewSel && !e.metaKey && !e.ctrlKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') && $('#sheet').hidden && $('#dialog').hidden) {
    const card = [...document.querySelectorAll('#main section.card')].find((c) => c.querySelector('button[data-suggest]'));
    const btn = card && card.querySelectorAll('button[data-suggest]')[+e.key - 1]; if (btn) { e.preventDefault(); btn.click(); return; }
  }
  if (e.key !== 'Escape') return;
  if (dialogDone) dialogDone(null); else if (!$('#sheet').hidden) closeSheet();
});

// ---------------- boot ----------------
(async () => {
  if (navigator.storage && navigator.storage.persist) { try { await navigator.storage.persist(); } catch { /* not granted */ } }
  document.documentElement.dataset.palette = currentPalette(); document.documentElement.dataset.layout = currentLayout(); applyTheme(currentTheme()); applyMotion();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (currentTheme() === 'auto') applyTheme('auto'); });
  await load(); await loadCloud();
  const red = lock.demo ? null : C.readRedirect();
  if (red && red.token) { cloud.token = { token: red.token, exp: red.exp }; await kvSet('gtoken', cloud.token); refreshStatus(); if (!cloud.meta || !cloud.meta.fileId) { state.tab = 'data'; try { await chooseVault(); } catch (e) { toast(e.message); } } }
  else if (red && red.error) { state.tab = 'data'; toast(red.error); }
  refreshStatus(); render();
  if (cloud.status === 'synced' && !(lock.on && !lock.key)) syncNow(true);
  // B34: iOS can close the app right after an edit; save the encrypted data immediately.
  window.addEventListener('pagehide', () => { if (lock.on && lock.key) sealAll(); });
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); if (lock.on && lock.key) await sealAll(); return; }
    if (lock.on && lock.key && hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000) { location.reload(); return; }
    if (cloud.status === 'synced' && !(lock.on && !lock.key)) syncNow(true);
  });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => { /* offline copy not available here */ });
  window.__app = { state, cloud, importFiles, exportExcel, buildWorkbook, reconcile, refresh: () => { recompute(); render(); } }; // used by automated checks
})();
