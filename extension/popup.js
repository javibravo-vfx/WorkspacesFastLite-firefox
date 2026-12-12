const api = globalThis.browser;
const list = document.getElementById('list');
const newInput = document.getElementById('new');
const fromTabs = document.getElementById('fromTabs');
const unloadSel = document.getElementById('unload');
const ctx = document.getElementById('ctx');

let windowId = null;
let state = null;
let palette = [];
let sel = 0;
let editing = null;     // id of the workspace being renamed
let confirming = null;  // id of the workspace about to be deleted

const send = msg => api.runtime.sendMessage(msg);

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  for (const k of kids) if (k != null) e.append(k);
  return e;
}

async function refresh(keepSel = true) {
  state = await send({ type: 'getState', windowId });
  if (!keepSel) sel = Math.max(0, state.workspaces.findIndex(w => w.id === state.active));
  sel = Math.min(sel, state.workspaces.length - 1);
  render();
}

function render() {
  list.replaceChildren();
  document.getElementById('nVisible').textContent = String(state.visible);
  fromTabs.disabled = !state.visible;
  unloadSel.value = String(state.unloadAfterMin);

  state.workspaces.forEach((ws, i) => {
    const li = el('li');
    li.style.setProperty('--c', ws.color);
    if (ws.id === state.active) li.classList.add('active');
    if (i === sel) li.classList.add('sel');

    if (confirming === ws.id) {
      const n = state.totals[ws.id] || 0;
      li.classList.add('confirm');
      li.append(
        el('span', { className: 'msg', textContent: `Delete “${ws.name}” and close ${n} tab${n === 1 ? '' : 's'}?` }),
        el('button', { className: 'yes', textContent: 'Delete', onclick: e => { e.stopPropagation(); doDelete(ws.id); } }),
        el('button', { className: 'no', textContent: 'No', onclick: e => { e.stopPropagation(); confirming = null; render(); } })
      );
      list.append(li);
      return;
    }

    const dot = el('button', { className: 'dot', title: 'Change color' });
    dot.onclick = async e => { e.stopPropagation(); await send({ type: 'recolor', wsId: ws.id }); refresh(); };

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
    more.onclick = e => { e.stopPropagation(); const r = more.getBoundingClientRect(); openMenu(i, r.left, r.bottom); };

    li.append(
      el('span', { className: 'num', textContent: i < 9 ? String(i + 1) : '' }),
      dot, name,
      el('span', { className: 'count', textContent: String(state.counts[ws.id] || 0), title: 'Tabs in this window' }),
      more
    );
    li.onclick = () => switchTo(ws.id);
    li.ondblclick = e => { e.preventDefault(); startRename(ws.id); };
    li.oncontextmenu = e => { e.preventDefault(); openMenu(i, e.clientX, e.clientY); };
    list.append(li);
  });
  const s = list.children[sel];
  if (s) s.scrollIntoView({ block: 'nearest' });
}

// ---------- right-click menu ----------

function openMenu(i, x, y) {
  sel = i; editing = null; confirming = null;
  render();
  const ws = state.workspaces[i];
  const n = state.workspaces.length;
  const item = (label, key, fn, opts = {}) => {
    const b = el('button', { className: 'item' + (opts.danger ? ' danger' : ''), disabled: !!opts.disabled },
      el('span', { textContent: label }), key ? el('kbd', { textContent: key }) : null);
    b.onclick = e => { e.stopPropagation(); closeMenu(); fn(); };
    return b;
  };
  const swatches = el('div', { className: 'swatches' });
  for (const c of palette) {
    const sw = el('button', { className: 'sw' + (c === ws.color ? ' on' : ''), title: c });
    sw.style.background = c;
    sw.onclick = async e => { e.stopPropagation(); closeMenu(); await send({ type: 'setColor', wsId: ws.id, color: c }); refresh(); };
    swatches.append(sw);
  }
  ctx.replaceChildren(
    el('div', { className: 'head', textContent: ws.name }),
    item('Switch to', 'Enter', () => switchTo(ws.id), { disabled: ws.id === state.active }),
    item('Rename', 'F2', () => startRename(ws.id)),
    item('Duplicate', 'Ctrl+D', () => duplicate(ws.id)),
    swatches,
    el('div', { className: 'sep' }),
    item('Move up', 'Alt+↑', () => move(ws.id, -1), { disabled: i === 0 }),
    item('Move down', 'Alt+↓', () => move(ws.id, 1), { disabled: i === n - 1 }),
    el('div', { className: 'sep' }),
    item('Delete', 'Del', () => askDelete(ws.id), { danger: true, disabled: n <= 1 })
  );
  ctx.hidden = false;
  const w = ctx.offsetWidth, h = ctx.offsetHeight;
  // Short list: grow the popup so the whole menu fits.
  document.body.style.minHeight = (h + 8) + 'px';
  const W = document.documentElement.clientWidth, H = Math.max(document.documentElement.clientHeight, document.body.scrollHeight);
  ctx.style.left = Math.max(4, Math.min(x, W - w - 4)) + 'px';
  ctx.style.top = Math.max(4, Math.min(y, H - h - 4)) + 'px';
  const first = ctx.querySelector('.item:not(:disabled)');
  if (first) first.focus();
}

function closeMenu() { ctx.hidden = true; document.body.style.minHeight = ''; }
document.addEventListener('mousedown', e => { if (!ctx.hidden && !ctx.contains(e.target)) closeMenu(); });

// ---------- actions ----------

async function switchTo(wsId) {
  if (wsId !== state.active) await send({ type: 'switch', windowId, wsId });
  window.close();
}

function startRename(wsId) { confirming = null; editing = wsId; render(); }

async function duplicate(wsId) {
  await send({ type: 'duplicate', windowId, wsId });
  sel = Math.min(sel + 1, state.workspaces.length);
  refresh();
}

async function move(wsId, dir) {
  const i = state.workspaces.findIndex(w => w.id === wsId);
  if (i + dir < 0 || i + dir >= state.workspaces.length) return;
  await send({ type: 'move', wsId, dir });
  sel = i + dir; refresh();
}

function askDelete(wsId) {
  if (state.workspaces.length <= 1) return;
  editing = null;
  if (!(state.totals[wsId] || 0)) return doDelete(wsId);
  confirming = wsId; render();
}

async function doDelete(wsId) {
  confirming = null;
  await send({ type: 'delete', wsId });
  refresh(false);
}

async function createFromVisible() {
  if (!state.visible) return;
  await send({ type: 'create', windowId, name: newInput.value, fromVisible: true });
  window.close();
}

fromTabs.addEventListener('click', createFromVisible);
unloadSel.addEventListener('change', () => send({ type: 'setUnload', min: Number(unloadSel.value) }));
unloadSel.addEventListener('keydown', e => e.stopPropagation());

newInput.addEventListener('keydown', async e => {
  e.stopPropagation();
  if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); return createFromVisible(); }
  if (e.key === 'Enter' && newInput.value.trim()) {
    await send({ type: 'create', windowId, name: newInput.value });
    window.close();
  }
  if (e.key === 'Escape') { newInput.value = ''; newInput.blur(); e.preventDefault(); }
});

// ---------- keyboard ----------

document.addEventListener('keydown', async e => {
  if (!state || editing) return;
  if (!ctx.hidden) {
    const items = [...ctx.querySelectorAll('.item:not(:disabled)')];
    const k = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { closeMenu(); e.preventDefault(); }
    if (e.key === 'ArrowDown') { items[(k + 1) % items.length].focus(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { items[(k - 1 + items.length) % items.length].focus(); e.preventDefault(); }
    return;
  }
  const n = state.workspaces.length;
  const ws = state.workspaces[sel];
  if (confirming) {
    if (e.key === 'Enter') doDelete(confirming);
    if (e.key === 'Escape') { confirming = null; render(); e.preventDefault(); }
    return;
  }
  if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
    const r = list.children[sel].getBoundingClientRect();
    openMenu(sel, r.left + 40, r.bottom); e.preventDefault(); return;
  }
  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    move(ws.id, e.key === 'ArrowUp' ? -1 : 1); e.preventDefault(); return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { duplicate(ws.id); e.preventDefault(); return; }
  if (e.key === 'ArrowDown') { sel = (sel + 1) % n; render(); e.preventDefault(); return; }
  if (e.key === 'ArrowUp') { sel = (sel - 1 + n) % n; render(); e.preventDefault(); return; }
  if (e.key === 'Enter') { switchTo(ws.id); return; }
  if (e.key === 'F2') { startRename(ws.id); e.preventDefault(); return; }
  if (e.key === 'Delete') { askDelete(ws.id); return; }
  if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey) {
    const t = state.workspaces[Number(e.key) - 1];
    if (t) switchTo(t.id);
    return;
  }
  // Any other letter starts typing a new workspace name.
  if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && e.key !== ' ') newInput.focus();
});

(async () => {
  windowId = (await api.windows.getCurrent()).id;
  palette = await send({ type: 'palette' });
  await refresh(false);
})();
