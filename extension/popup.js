// Workspaces Lite Fast — UI shared by the toolbar popup, the side panel and the backup page.
const api = globalThis.browser;

// popup: toolbar popup (closes after switching) · sidebar: side panel (stays open, live) · page: tab (backup import)
const MODE = document.body.classList.contains('sidebar') ? 'sidebar' : (location.hash === '#page' ? 'page' : 'popup');
document.body.classList.add('mode-' + MODE);

const list = document.getElementById('list');
const newInput = document.getElementById('new');
const fromTabs = document.getElementById('fromTabs');
const unloadSel = document.getElementById('unload');
const ctx = document.getElementById('ctx');
const mainView = document.getElementById('mainView');
const settingsView = document.getElementById('settingsView');
const fileInput = document.getElementById('importFile');
const backupMsg = document.getElementById('backupMsg');
const tabSearch = document.getElementById('tabSearch');
const tabResults = document.getElementById('tabResults');
const showTabs = document.getElementById('showTabs');
const undoDelete = document.getElementById('undoDelete');
const passInput = document.getElementById('backupPassword');
const importPreview = document.getElementById('importPreview');
const unlockImport = document.getElementById('unlockImport');
const autoBackup = document.getElementById('autoBackup');
const localBackupList = document.getElementById('localBackupList');
let pendingImport = null, pendingEncrypted = null, localBackups = [];
let dragTabId = null, searchSeq = 0, browseTabs = false, searchTimer = null;


let commands = {};
let windowId = null;
let state = null;
let palette = [];
let sel = 0;
let editing = null;      // id of the workspace being renamed
let confirming = null;   // { id, kind: 'delete' | 'close' }
let moveMenuFor = null;  // id of the workspace whose "Move all tabs to" list is open

const send = msg => api.runtime.sendMessage(msg);

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  for (const k of kids) if (k != null) e.append(k);
  return e;
}

const done = () => { if (MODE === 'popup') window.close(); else refresh(false); };

async function refresh(keepSel = true) {
  state = await send({ type: 'getState', windowId });
  if (!keepSel) sel = Math.max(0, state.workspaces.findIndex(w => w.id === state.active));
  sel = Math.min(sel, state.workspaces.length - 1);
  render();
}

// ---------- list ----------

function render() {
  if (ctx.parentElement !== document.body) { ctx.hidden = true; document.body.append(ctx); list.classList.remove('menuopen'); }
  list.replaceChildren();
  document.getElementById('nVisible').textContent = String(state.visible);
  fromTabs.disabled = !state.visible;
  unloadSel.value = String(state.unloadAfterMin);
  autoBackup.checked = state.autoBackup;
  undoDelete.hidden = !state.canUndo;

  state.workspaces.forEach((ws, i) => {
    const li = el('li');
    li.style.setProperty('--c', ws.color);
    if (ws.id === state.active) li.classList.add('active');
    if (i === sel) li.classList.add('sel');

    if (confirming && confirming.id === ws.id) {
      const n = state.totals[ws.id] || 0;
      const tabsTxt = `${n} tab${n === 1 ? '' : 's'}`;
      const del = confirming.kind === 'delete';
      li.classList.add('confirm');
      li.append(
        el('span', { className: 'msg', textContent: del ? `Delete “${ws.name}” and close ${tabsTxt}?` : `Close the ${tabsTxt} of “${ws.name}”?` }),
        el('button', { className: 'yes', textContent: del ? 'Delete' : 'Close', onclick: e => { e.stopPropagation(); doConfirm(); } }),
        el('button', { className: 'no', textContent: 'No', onclick: e => { e.stopPropagation(); confirming = null; render(); } })
      );
      list.append(li);
      return;
    }

    const icon = el('button', { className: 'wsicon', title: 'Icon and color' });
    icon.append(wsIconSvg(ws.icon, 22, ws.color));
    icon.onclick = e => { e.stopPropagation(); toggleMenu(i); };

    let name;
    if (editing === ws.id) {
      name = el('input', { value: ws.name, maxLength: 40 });
      name.onclick = e => e.stopPropagation();
      name.oncontextmenu = e => e.stopPropagation();
      name.onkeydown = async e => {
        e.stopPropagation();
        if (e.key === 'Enter') { await send({ type: 'rename', wsId: ws.id, name: name.value }); editing = null; refresh(); }
        if (e.key === 'Escape') { e.preventDefault(); editing = null; render(); }
      };
      name.onblur = async () => {
        if (editing !== ws.id) return;
        await send({ type: 'rename', wsId: ws.id, name: name.value }); editing = null; refresh();
      };
      queueMicrotask(() => { name.focus(); name.select(); });
    } else {
      name = el('span', { className: 'name', textContent: ws.name, title: ws.name });
    }

    const more = el('button', { className: 'act', textContent: '⋯', title: 'More (right-click)' });
    more.onclick = e => { e.stopPropagation(); toggleMenu(i); };

    li.append(
      el('span', { className: 'num' + (i < 9 ? '' : ' empty'), textContent: i < 9 ? String(i + 1) : '', title: i < 9 ? `Press ${i + 1} to switch` : '' }),
      icon, name,
      el('span', { className: 'count', textContent: String(state.counts[ws.id] || 0), title: 'Tabs in this window' }),
      more
    );
    li.onclick = () => switchTo(ws.id);
    // Rename via F2 or the context menu: a single click switches instantly.
    li.oncontextmenu = e => { e.preventDefault(); openMenu(i); };
    makeDraggable(li, i);
    makeTabDropTarget(li, ws.id);
    list.append(li);
  });
  const s = list.children[sel];
  if (s && document.activeElement !== tabSearch) s.scrollIntoView({ block: 'nearest' });
  if (!tabResults.hidden && dragTabId == null) updateTabResults();
}

// ---------- drag & drop to reorder ----------

let dragFrom = null;
function makeDraggable(li, i) {
  if (editing) return;
  li.draggable = true;
  li.addEventListener('dragstart', e => {
    dragFrom = i; closeMenu();
    li.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(i));
  });
  li.addEventListener('dragend', () => { dragFrom = null; clearDrop(); li.classList.remove('dragging'); });
  li.addEventListener('dragover', e => {
    if (dragFrom == null) return;
    e.preventDefault();
    const r = li.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    clearDrop();
    li.classList.add(after ? 'drop-after' : 'drop-before');
  });
  li.addEventListener('drop', async e => {
    if (dragFrom == null) return;
    e.preventDefault();
    const r = li.getBoundingClientRect();
    let to = e.clientY > r.top + r.height / 2 ? i + 1 : i;
    if (dragFrom < to) to--;
    const from = dragFrom; dragFrom = null; clearDrop();
    if (to === from) return;
    await send({ type: 'moveTo', wsId: state.workspaces[from].id, index: to });
    sel = to; refresh();
  });
}
function clearDrop() { for (const x of list.querySelectorAll('.drop-before, .drop-after')) x.classList.remove('drop-before', 'drop-after'); }

// ---------- find / browse tabs, drag a tab onto any workspace ----------
function makeTabDropTarget(li, wsId) {
  li.addEventListener('dragover', e => {
    if (dragTabId == null) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    li.classList.add('tab-drop-target');
  });
  li.addEventListener('dragleave', () => li.classList.remove('tab-drop-target'));
  li.addEventListener('drop', async e => {
    if (dragTabId == null) return;
    e.preventDefault(); e.stopPropagation();
    const id = dragTabId; dragTabId = null;
    li.classList.remove('tab-drop-target');
    try { await send({type:'moveTab', tabId:id, to:wsId}); await refresh(); flash('Tab moved'); }
    catch { flash('Could not move tab'); }
  });
}
async function updateTabResults() {
  const token = ++searchSeq;
  const q = tabSearch.value.trim();
  if (!q && !browseTabs) { tabResults.hidden = true; return; }
  tabResults.hidden = false;
  try {
    const tabs = await send({type:'listTabs',windowId,query:q,allWorkspaces:false});
    if (token !== searchSeq || dragTabId != null) return;
    tabResults.replaceChildren();
    if (!tabs.length) { tabResults.append(el('div',{className:'sdesc',textContent:'No tabs found'})); return; }
    for (const t of tabs) {
      const item = el('button',{className:'tab-result',title:t.url,draggable:true},
        el('span',{className:'tab-title',textContent:t.title}),
        el('span',{className:'tab-info',textContent:t.workspace + (t.windowId !== windowId ? ' · Other window' : '') + (t.url ? ' · ' + t.url : '')}));
      item.style.setProperty('--c',t.color);
      item.onclick = async () => { try { await send({type:'openTab',tabId:t.id}); done(); } catch { flash('Tab no longer available'); }};
      item.addEventListener('dragstart',e=>{dragTabId=t.id; e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(t.id));});
      item.addEventListener('dragend',()=>{dragTabId=null;list.querySelectorAll('.tab-drop-target').forEach(x=>x.classList.remove('tab-drop-target'));refresh();});
      tabResults.append(item);
    }
  } catch { if (token===searchSeq) tabResults.textContent='Could not list tabs'; }
}
tabSearch.addEventListener('input',()=>{clearTimeout(searchTimer); searchTimer=setTimeout(updateTabResults,120);});
tabSearch.addEventListener('keydown',e=>{
  e.stopPropagation();
  if (e.key==='Enter') {e.preventDefault();tabResults.querySelector('button')?.click();}
  if (e.key==='Escape'){tabSearch.value='';browseTabs=false;showTabs.setAttribute('aria-expanded','false');updateTabResults();tabSearch.blur();}
});
showTabs.onclick=()=>{browseTabs=!browseTabs;showTabs.setAttribute('aria-expanded',String(browseTabs));updateTabResults();};
undoDelete.onclick=async()=>{
  try { const r=await send({type:'undo',windowId});await refresh();flash(`Restored ${r.tabs} tabs${r.skipped ? ' · '+r.skipped+' skipped' : ''}`); }
  catch(e){flash(e.message || 'Could not restore');}
};

// ---------- workspace menu (right-click / ⋯ / icon) ----------

function toggleMenu(i) { if (!ctx.hidden && sel === i) closeMenu(); else openMenu(i); }

// The menu opens inline, right under the workspace, so the popup grows and nothing gets cut.
function openMenu(i) {
  if (moveMenuFor && state.workspaces[i]?.id !== moveMenuFor) moveMenuFor = null;
  sel = i; editing = null; confirming = null;
  if (ctx.parentElement !== document.body) { ctx.hidden = true; document.body.append(ctx); }
  const keepMove = moveMenuFor;
  render();
  moveMenuFor = keepMove;
  const ws = state.workspaces[i];
  const n = state.workspaces.length;
  const nTabs = state.totals[ws.id] || 0;
  const item = (label, key, fn, opts = {}) => {
    const b = el('button', { className: 'item' + (opts.danger ? ' danger' : ''), disabled: !!opts.disabled },
      el('span', { textContent: label }), key ? el('kbd', { textContent: key }) : null);
    b.onclick = e => { e.stopPropagation(); if (!opts.keepOpen) closeMenu(); fn(); };
    return b;
  };

  const swatches = el('div', { className: 'swatches' });
  for (const c of palette) {
    const sw = el('button', { className: 'sw' + (c === ws.color ? ' on' : ''), title: c });
    sw.style.background = c;
    sw.onclick = async e => { e.stopPropagation(); closeMenu(); await send({ type: 'setColor', wsId: ws.id, color: c }); refresh(); };
    swatches.append(sw);
  }
  const icons = el('div', { className: 'icongrid' });
  for (const name of WS_ICON_ORDER) {
    const b = el('button', { className: 'ic' + (name === ws.icon ? ' on' : ''), title: name });
    b.style.setProperty('--c', ws.color);
    b.append(wsIconSvg(name, 18));
    b.onclick = async e => { e.stopPropagation(); closeMenu(); await send({ type: 'setIcon', wsId: ws.id, icon: name }); refresh(); };
    icons.append(b);
  }

  // "Move all tabs to" opens a small list of the other workspaces.
  const moveList = el('div', { className: 'movelist' });
  if (moveMenuFor === ws.id) {
    for (const other of state.workspaces) {
      if (other.id === ws.id) continue;
      const b = el('button', { className: 'item sub-item' });
      const ic = wsIconSvg(other.icon, 16, other.color);
      b.append(ic, el('span', { textContent: other.name }));
      b.onclick = async e => { e.stopPropagation(); moveMenuFor = null; closeMenu(); await send({ type: 'moveAll', wsId: ws.id, to: other.id }); refresh(); };
      moveList.append(b);
    }
  }

  ctx.replaceChildren(
    el('div', { className: 'head', textContent: ws.name }),
    item('Switch to', i < 9 ? String(i + 1) : 'Enter', () => switchTo(ws.id), { disabled: ws.id === state.active }),
    item('Rename', 'F2', () => startRename(ws.id)),
    item('Duplicate', 'Ctrl+D', () => duplicate(ws.id)),
    el('div', { className: 'sep' }),
    el('div', { className: 'sub', textContent: 'Icon' }),
    icons,
    el('div', { className: 'sub', textContent: 'Color' }),
    swatches,
    el('div', { className: 'sep' }),
    el('div', { className: 'sub', textContent: `Tabs · ${nTabs}` }),
    item(moveMenuFor === ws.id ? 'Move all tabs to…  ▾' : 'Move all tabs to…  ▸', '', () => { moveMenuFor = moveMenuFor === ws.id ? null : ws.id; openMenu(i); },
      { disabled: !nTabs || n <= 1, keepOpen: true }),
    moveList,
    item('Copy all URLs', '', () => copyUrls(ws.id), { disabled: !nTabs }),
    item('Close all tabs', '', () => ask(ws.id, 'close'), { danger: true, disabled: !nTabs }),
    el('div', { className: 'sep' }),
    item('Move up', 'Alt+↑', () => move(ws.id, -1), { disabled: i === 0 }),
    item('Move down', 'Alt+↓', () => move(ws.id, 1), { disabled: i === n - 1 }),
    el('div', { className: 'sep' }),
    item('Delete workspace', 'Del', () => ask(ws.id, 'delete'), { danger: true, disabled: n <= 1 })
  );
  const holder = el('li', { className: 'ctxrow' });
  holder.append(ctx);
  list.children[i].after(holder);
  list.classList.add('menuopen');
  ctx.hidden = false;
  holder.scrollIntoView({ block: 'nearest' });
  const first = ctx.querySelector('.item:not(:disabled)');
  if (first && !moveMenuFor) first.focus();
}

function closeMenu() {
  if (ctx.hidden) return;
  ctx.hidden = true;
  list.classList.remove('menuopen');
  const holder = ctx.parentElement;
  document.body.append(ctx);
  if (holder && holder.classList.contains('ctxrow')) holder.remove();
}
document.addEventListener('mousedown', e => {
  if (!ctx.hidden && !ctx.contains(e.target) && !e.target.closest('.act, .wsicon')) { moveMenuFor = null; closeMenu(); }
});

// ---------- shortcuts ----------

const pretty = k => (k || '').replace('PageDown', 'PgDn').replace('PageUp', 'PgUp').replace('Right', '→').replace('Left', '←').replace(/\+/g, ' + ');

async function loadCommands() {
  try {
    for (const c of await api.commands.getAll()) commands[c.name] = c.shortcut || '';
  } catch { /* no API */ }
}

function renderKeys() {
  const foot = document.getElementById('keys');
  const chip = (key, label) => key ? el('span', { className: 'k' }, el('kbd', { textContent: pretty(key) }), label) : null;
  foot.replaceChildren(
    chip(commands['next-workspace'], 'next'),
    chip(commands['prev-workspace'], 'previous'),
    chip('1–9', 'switch here'),
    MODE === 'sidebar' ? chip(commands['_execute_sidebar_action'], 'panel') : chip(commands['_execute_action'], 'open')
  );
  const sl = document.getElementById('shortcutList');
  const rows = [
    ['Next workspace', commands['next-workspace']],
    ['Previous workspace', commands['prev-workspace']],
    ['Open workspace list', commands['_execute_action']],
    ['Show / hide side panel', commands['_execute_sidebar_action']],
    ['Switch (inside the list)', '1–9'],
    ['Rename / Duplicate / Delete', 'F2 · Ctrl+D · Del'],
  ];
  sl.replaceChildren(...rows.flatMap(([l, k]) => [el('span', { textContent: l }), el('kbd', { textContent: k ? pretty(k) : 'not set' })]));
}

// ---------- settings ----------

function showSettings(on) {
  closeMenu();
  settingsView.hidden = !on;
  mainView.hidden = on;
  backupMsg.textContent = '';
  if (!on) { passInput.value=''; clearPreview(); }
}
document.getElementById('gear').onclick = () => showSettings(settingsView.hidden);
document.getElementById('back').onclick = () => showSettings(false);
document.getElementById('editKeys').onclick = async () => {
  try { await api.commands.openShortcutSettings(); if (MODE === 'popup') window.close(); }
  catch { document.getElementById('editKeys').textContent = 'about:addons → ⚙ → Manage Extension Shortcuts'; }
};
document.getElementById('openPanel').onclick = async () => {
  try { await api.sidebarAction.open(); if (MODE === 'popup') window.close(); } catch { /* needs a user click */ }
};
unloadSel.addEventListener('change', () => send({ type: 'setUnload', min: Number(unloadSel.value) }));
unloadSel.addEventListener('keydown', e => e.stopPropagation());

// ---------- backup ----------

function backupMessage(text) { backupMsg.textContent = text; }
function clearPreview() {
  pendingImport = null; pendingEncrypted = null; importPreview.hidden = true; unlockImport.hidden = true;
  document.getElementById('importChoices').replaceChildren();
  document.getElementById('restoreSettings').checked=false;
}
function previewBackup(data) {
  if (!data || data.app !== 'Workspaces Lite Fast' || !Array.isArray(data.workspaces) ||
      data.workspaces.length>200 || data.workspaces.some(w=>!w || typeof w.name!=='string' || !Array.isArray(w.tabs)) ||
      data.workspaces.reduce((n,w)=>n+w.tabs.length,0)>5000) throw Error('Invalid or oversized backup');
  pendingImport=data; pendingEncrypted=null; unlockImport.hidden=true;
  const choices=document.getElementById('importChoices');
  choices.replaceChildren(...data.workspaces.map((w,i)=>{
    const box=el('input',{type:'checkbox',checked:true,value:String(i)});
    return el('label',{className:'checkrow'},box,el('span',{textContent:w.name+' · '+w.tabs.length+' tabs'}));
  }));
  importPreview.hidden=false;
  backupMessage(data.format === 2 ? 'Select workspaces to add. Tabs with unavailable Containers or unsupported URLs will be skipped.' : 'Legacy backup: Container identities were not recorded; restored tabs use the default identity. Review before importing.');
}
document.getElementById('exportBtn').onclick = async () => {
  try {
    const data = await send({ type: 'export' });
    const encrypted=document.getElementById('encryptBackup').checked;
    const output=encrypted ? await WLFBackupCrypto.encrypt(data, passInput.value) : data;
    passInput.value='';
    const blob = new Blob([JSON.stringify(output,null,2)],{type:'application/json'});
    const url = URL.createObjectURL(blob);
    const stamp=new Date().toISOString().slice(0,10);
    const a=el('a',{href:url,download:`workspaces-backup-${stamp}${encrypted?'-encrypted':''}.json`});
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    backupMessage(`Saved ${data.workspaces.length} workspaces · ${data.workspaces.reduce((n,w)=>n+w.tabs.length,0)} tabs${encrypted?' · Encrypted':''}.`);
  } catch(e) { backupMessage(e.message || 'Could not export'); }
};

// Use a full tab for the Firefox file picker; toolbar popup otherwise closes.
document.getElementById('importBtn').onclick=async()=>{
  if (MODE==='popup'){await api.tabs.create({url:api.runtime.getURL('popup.html#page')});window.close();}
  else fileInput.click();
};
fileInput.onchange=async()=>{
  const f=fileInput.files[0];fileInput.value='';if(!f)return;
  clearPreview();
  try {
    if(f.size>24*1024*1024)throw Error('Backup too large');
    const data=JSON.parse(await f.text());
    if(WLFBackupCrypto.isEncrypted(data)){pendingEncrypted=data;unlockImport.hidden=false;backupMessage('Enter the backup password, then Unlock backup.');}
    else previewBackup(data);
  }catch(e){backupMessage(e.message || 'Invalid backup');}
};
unlockImport.onclick=async()=>{
  try {const data=await WLFBackupCrypto.decrypt(pendingEncrypted,passInput.value);passInput.value='';previewBackup(data);}
  catch(e){passInput.value='';backupMessage(e.message || 'Could not unlock');}
};
document.getElementById('cancelImport').onclick=()=>{clearPreview();backupMessage('');};
document.getElementById('restoreSelected').onclick=async e=>{
  if(!pendingImport)return;
  const selection=[...document.querySelectorAll('#importChoices input:checked')].map(x=>Number(x.value));
  if(!selection.length){backupMessage('Select at least one workspace');return;}
  e.currentTarget.disabled=true;
  try{
    const r=await send({type:'import',windowId,data:pendingImport,selection,restoreSettings:document.getElementById('restoreSettings').checked});
    clearPreview();backupMessage(`Imported ${r.added} workspaces · ${r.tabs} tabs · ${r.skipped||0} skipped.`);refresh();
  }catch(err){backupMessage(err.message || 'Could not import');}finally{document.getElementById('restoreSelected').disabled=false;}
};
autoBackup.onchange=async()=>{
  try{await send({type:'setAutoBackup',enabled:autoBackup.checked});backupMessage(autoBackup.checked?'Local daily backups enabled.':'Automatic backups disabled. Existing copies remain.');}
  catch(e){backupMessage(e.message || 'Could not change setting');refresh();}
};
document.getElementById('reviewLocal').onclick=async()=>{
  try{
    localBackups=await send({type:'getAutoBackups'});
    localBackupList.replaceChildren(el('option',{value:'',textContent:'Choose a backup…'}),...localBackups.map((x,i)=>el('option',{value:String(i),textContent:new Date(x.exportedAt).toLocaleString()})));
    localBackupList.hidden=!localBackups.length;backupMessage(localBackups.length?'Choose a local backup to preview.':'No automatic backups yet.');
  }catch(e){backupMessage(e.message || 'Could not read backups');}
};
localBackupList.onchange=()=>{if(localBackupList.value!==''){try{previewBackup(localBackups[Number(localBackupList.value)]);}catch(e){backupMessage(e.message);}}};
document.getElementById('clearLocal').onclick=async()=>{
  // Explicit click confirmation without a popup-modal that closes Firefox's panel.
  const b=document.getElementById('clearLocal');
  if(b.dataset.confirm!=='yes'){b.dataset.confirm='yes';b.textContent='Confirm clear';setTimeout(()=>{b.dataset.confirm='';b.textContent='Clear';},5000);return;}
  await send({type:'clearAutoBackups'});b.dataset.confirm='';b.textContent='Clear';localBackups=[];localBackupList.hidden=true;clearPreview();backupMessage('Local backup copies removed.');
};

// ---------- actions ----------

async function switchTo(wsId) {
  if (wsId !== state.active) await send({ type: 'switch', windowId, wsId });
  done();
}

function startRename(wsId) { confirming = null; editing = wsId; render(); }

async function duplicate(wsId) {
  const r = await send({ type: 'duplicate', windowId, wsId });
  if (r?.skipped) flash(r.skipped+' tab(s) skipped; originals unchanged');
  sel = Math.min(sel + 1, state.workspaces.length);
  refresh();
}

async function move(wsId, dir) {
  const i = state.workspaces.findIndex(w => w.id === wsId);
  if (i + dir < 0 || i + dir >= state.workspaces.length) return;
  await send({ type: 'move', wsId, dir });
  sel = i + dir; refresh();
}

async function copyUrls(wsId) {
  const urls = await send({ type: 'getUrls', wsId });
  try {
    await navigator.clipboard.writeText(urls.join('\n'));
    flash(`Copied ${urls.length} URL${urls.length === 1 ? '' : 's'}`);
  } catch { flash('Could not copy'); }
}

function flash(text) {
  const t = el('div', { className: 'toast', textContent: text });
  document.body.append(t);
  setTimeout(() => t.remove(), 1600);
}

function ask(wsId, kind) {
  if (kind === 'delete' && state.workspaces.length <= 1) return;
  editing = null;
  confirming = { id: wsId, kind, expectedCount:state.totals[wsId] || 0 };
  if (!confirming.expectedCount) return doConfirm();
  render();
}

async function doConfirm() {
  const c = confirming; confirming = null;
  if (!c) return;
  try { await send({ type: c.kind === 'delete' ? 'delete' : 'closeTabs', wsId: c.id, expectedCount:c.expectedCount }); }
  catch { flash('Tabs changed or operation failed; review and try again'); }
  refresh(c.kind !== 'delete');
}

// Copies the visible tabs into a new workspace; you stay where you are.
async function createFromVisible() {
  if (!state.visible) return;
  const r=await send({ type: 'create', windowId, name: newInput.value, fromVisible: true });
  if(r?.skipped)flash(r.skipped+' tab(s) skipped; originals unchanged');
  newInput.value = '';
  refresh();
}

fromTabs.addEventListener('click', createFromVisible);

newInput.addEventListener('keydown', async e => {
  e.stopPropagation();
  if (e.key === 'Enter' && newInput.value.trim()) {
    await send({ type: 'create', windowId, name: newInput.value });
    newInput.value = '';
    done();
  }
  if (e.key === 'Escape') { newInput.value = ''; newInput.blur(); e.preventDefault(); }
});

// ---------- keyboard ----------

document.addEventListener('keydown', async e => {
  if (!state || editing || ['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)) return;
  if (!settingsView.hidden) { if (e.key === 'Escape') { showSettings(false); e.preventDefault(); } return; }
  if (!ctx.hidden) {
    const items = [...ctx.querySelectorAll('.item:not(:disabled)')];
    const k = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { moveMenuFor = null; closeMenu(); e.preventDefault(); }
    if (e.key === 'ArrowDown') { items[(k + 1) % items.length].focus(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { items[(k - 1 + items.length) % items.length].focus(); e.preventDefault(); }
    return;
  }
  const n = state.workspaces.length;
  const ws = state.workspaces[sel];
  if (confirming) {
    if (e.key === 'Enter') doConfirm();
    if (e.key === 'Escape') { confirming = null; render(); e.preventDefault(); }
    return;
  }
  if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { openMenu(sel); e.preventDefault(); return; }
  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    move(ws.id, e.key === 'ArrowUp' ? -1 : 1); e.preventDefault(); return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { duplicate(ws.id); e.preventDefault(); return; }
  if (e.key === 'ArrowDown') { sel = (sel + 1) % n; render(); e.preventDefault(); return; }
  if (e.key === 'ArrowUp') { sel = (sel - 1 + n) % n; render(); e.preventDefault(); return; }
  if (e.key === 'Enter') { switchTo(ws.id); return; }
  if (e.key === 'F2') { startRename(ws.id); e.preventDefault(); return; }
  if (e.key === 'Delete') { ask(ws.id, 'delete'); return; }
  if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey) {
    const t = state.workspaces[Number(e.key) - 1];
    if (t) switchTo(t.id);
    return;
  }
  // Any other letter starts typing a new workspace name.
  if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && e.key !== ' ') newInput.focus();
});

// ---------- live updates (side panel and backup page stay open) ----------

if (MODE !== 'popup') {
  let t = null;
  const later = () => { clearTimeout(t); t = setTimeout(() => { if (!editing && ctx.hidden && !confirming && dragFrom == null && dragTabId == null) refresh(); }, 150); };
  api.storage.onChanged.addListener(later);
  api.tabs.onCreated.addListener(later);
  api.tabs.onRemoved.addListener(later);
  api.tabs.onAttached.addListener(later);
  api.tabs.onDetached.addListener(later);
  api.tabs.onActivated.addListener(later);
  api.tabs.onUpdated.addListener(later, { properties: ['hidden', 'pinned'] });
}

(async () => {
  windowId = (await api.windows.getCurrent()).id;
  palette = await send({ type: 'palette' });
  await loadCommands();
  renderKeys();
  await refresh(false);
  if (MODE === 'page') showSettings(true);
})();
