const api = globalThis.browser;
const list = document.getElementById('list');
const newInput = document.getElementById('new');

let windowId = null;
let state = null;
let sel = 0;
let editing = null;     // id del workspace que se está renombrando
let confirming = null;  // id del workspace que se está por borrar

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
  state.workspaces.forEach((ws, i) => {
    const li = el('li');
    li.style.setProperty('--c', ws.color);
    if (ws.id === state.active) li.classList.add('active');
    if (i === sel) li.classList.add('sel');

    if (confirming === ws.id) {
      const n = state.totals[ws.id] || 0;
      li.classList.add('confirm');
      li.append(
        el('span', { className: 'msg', textContent: `¿Borrar «${ws.name}» y cerrar ${n} pestaña${n === 1 ? '' : 's'}?` }),
        el('button', { className: 'yes', textContent: 'Borrar', onclick: e => { e.stopPropagation(); doDelete(ws.id); } }),
        el('button', { className: 'no', textContent: 'No', onclick: e => { e.stopPropagation(); confirming = null; render(); } })
      );
      list.append(li);
      return;
    }

    const dot = el('button', { className: 'dot', title: 'Cambiar color' });
    dot.onclick = async e => { e.stopPropagation(); await send({ type: 'recolor', wsId: ws.id }); refresh(); };

    let name;
    if (editing === ws.id) {
      name = el('input', { value: ws.name, maxLength: 40 });
      name.onclick = e => e.stopPropagation();
      name.onkeydown = async e => {
        e.stopPropagation();
        if (e.key === 'Enter') { await send({ type: 'rename', wsId: ws.id, name: name.value }); editing = null; refresh(); }
        if (e.key === 'Escape') { editing = null; render(); }
      };
      name.onblur = async () => {
        if (editing !== ws.id) return;
        await send({ type: 'rename', wsId: ws.id, name: name.value }); editing = null; refresh();
      };
      queueMicrotask(() => { name.focus(); name.select(); });
    } else {
      name = el('span', { className: 'name', textContent: ws.name, title: ws.name });
    }

    const rename = el('button', { className: 'act', textContent: '✎', title: 'Renombrar (F2)' });
    rename.onclick = e => { e.stopPropagation(); startRename(ws.id); };
    const del = el('button', { className: 'act del', textContent: '×', title: 'Borrar (Supr)' });
    del.onclick = e => { e.stopPropagation(); askDelete(ws.id); };
    if (state.workspaces.length <= 1) del.disabled = true, del.style.display = 'none';

    li.append(
      el('span', { className: 'num', textContent: i < 9 ? String(i + 1) : '' }),
      dot, name,
      el('span', { className: 'count', textContent: String(state.counts[ws.id] || 0), title: 'Pestañas en esta ventana' }),
      rename, del
    );
    li.onclick = () => switchTo(ws.id);
    li.ondblclick = e => { e.preventDefault(); startRename(ws.id); };
    list.append(li);
  });
  const s = list.children[sel];
  if (s) s.scrollIntoView({ block: 'nearest' });
}

async function switchTo(wsId) {
  if (wsId !== state.active) await send({ type: 'switch', windowId, wsId });
  window.close();
}

function startRename(wsId) { confirming = null; editing = wsId; render(); }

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

newInput.addEventListener('keydown', async e => {
  e.stopPropagation();
  if (e.key === 'Enter' && newInput.value.trim()) {
    await send({ type: 'create', windowId, name: newInput.value });
    window.close();
  }
  if (e.key === 'Escape') { newInput.value = ''; newInput.blur(); e.preventDefault(); }
});

document.addEventListener('keydown', async e => {
  if (!state || editing) return;
  const n = state.workspaces.length;
  const ws = state.workspaces[sel];
  if (confirming) {
    if (e.key === 'Enter') doDelete(confirming);
    if (e.key === 'Escape') { confirming = null; render(); e.preventDefault(); }
    return;
  }
  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    const dir = e.key === 'ArrowUp' ? -1 : 1;
    if (sel + dir < 0 || sel + dir >= n) return;
    await send({ type: 'move', wsId: ws.id, dir });
    sel += dir; refresh();
    e.preventDefault(); return;
  }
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
  // Cualquier otra letra empieza a escribir un workspace nuevo.
  if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && e.key !== ' ') {
    newInput.focus();
  }
});

(async () => {
  windowId = (await api.windows.getCurrent()).id;
  await refresh(false);
})();
