// Workspaces Lite Fast — background
// Cada pestaña lleva su workspace guardado en la sesión de Firefox (sessions.setTabValue),
// cada ventana su workspace activo (sessions.setWindowValue). Cambiar de workspace
// = mostrar las pestañas de ese workspace y ocultar el resto. Nunca se cierra nada.
// Las pestañas fijadas (pinned) se ven en todos los workspaces.

const api = globalThis.browser;
const PALETTE = ['#16C8EC', '#F4C443', '#7BD88F', '#FF7AA2', '#B48EF7', '#FF9F43', '#5AA9FF', '#9AA0A6'];
const MENU_PARENT = 'wlf-move';
const UNLOAD_ALARM = 'wlf-unload';
const DEFAULT_UNLOAD_MIN = 10;   // minutos que un workspace oculto queda en memoria (-1 = nunca liberar)

// Todas las operaciones van en fila para que no se pisen (cambios rápidos, eventos en cadena).
let chain = Promise.resolve();
function queue(fn) {
  const p = chain.then(fn);
  chain = p.catch(e => console.error('[Workspaces]', e));
  return p;
}

const uid = () => 'ws-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- estado ----------

const ICONS = () => globalThis.WS_ICON_ORDER || ['folder'];
function nextIcon(workspaces) {
  const used = new Set(workspaces.map(w => w.icon));
  return ICONS().find(i => !used.has(i)) || ICONS()[workspaces.length % ICONS().length];
}

async function loadState() {
  const { workspaces, lastWs } = await api.storage.local.get(['workspaces', 'lastWs']);
  if (Array.isArray(workspaces) && workspaces.length) {
    // Workspaces de versiones anteriores no tienen ícono: se les asigna uno.
    if (workspaces.some(w => !w.icon)) {
      for (const w of workspaces) if (!w.icon) w.icon = nextIcon(workspaces);
      await api.storage.local.set({ workspaces });
    }
    return { workspaces, lastWs };
  }
  const ws = [{ id: uid(), name: 'Main', color: PALETTE[0], icon: 'home' }];
  await api.storage.local.set({ workspaces: ws, lastWs: ws[0].id });
  return { workspaces: ws, lastWs: ws[0].id };
}

const saveWorkspaces = workspaces => api.storage.local.set({ workspaces });
const hasWs = (state, id) => state.workspaces.some(w => w.id === id);
const tagOf = tabId => api.sessions.getTabValue(tabId, 'ws');
const setTag = (tabId, wsId) => api.sessions.setTabValue(tabId, 'ws', wsId);

async function isNormalWindow(windowId) {
  try { return (await api.windows.get(windowId)).type === 'normal'; } catch { return false; }
}

// Workspace activo de una ventana (si no tiene o es inválido, el último usado).
async function winWs(windowId, state) {
  let id = await api.sessions.getWindowValue(windowId, 'ws');
  if (!hasWs(state, id)) {
    id = hasWs(state, state.lastWs) ? state.lastWs : state.workspaces[0].id;
    await api.sessions.setWindowValue(windowId, 'ws', id);
  }
  return id;
}

// Pestañas de la ventana con su workspace (las sin etiqueta válida pasan al activo).
async function taggedTabs(windowId, state, fallbackWs) {
  const tabs = await api.tabs.query({ windowId });
  return Promise.all(tabs.map(async t => {
    if (t.pinned) return { tab: t, ws: null };
    let ws = await tagOf(t.id);
    if (!hasWs(state, ws)) { ws = fallbackWs; await setTag(t.id, ws); }
    return { tab: t, ws };
  }));
}

// ---------- mostrar / ocultar ----------

async function applyWindow(windowId, state) {
  const active = await winWs(windowId, state);
  const items = await taggedTabs(windowId, state, active);

  const mine = items.filter(i => i.ws === active).map(i => i.tab);
  const pinned = items.filter(i => i.ws === null).map(i => i.tab);
  const others = items.filter(i => i.ws !== null && i.ws !== active).map(i => i.tab);

  let current = items.map(i => i.tab).find(t => t.active);
  const visible = [...pinned, ...mine];

  if (!mine.length) {
    // Workspace vacío en esta ventana: pestaña nueva.
    const nt = await api.tabs.create({ windowId, active: true });
    await setTag(nt.id, active);
    current = nt;
  } else if (!current || !visible.some(t => t.id === current.id)) {
    const pick = [...mine].sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
    await api.tabs.update(pick.id, { active: true });
    current = pick;
  }

  const toShow = visible.filter(t => t.hidden).map(t => t.id);
  const toHide = others.filter(t => !t.hidden && t.id !== current.id).map(t => t.id);
  if (toShow.length) await api.tabs.show(toShow);
  if (toHide.length) await api.tabs.hide(toHide);
  await Promise.all(toShow.map(id => api.sessions.removeTabValue(id, 'hiddenAt').catch(() => {})));
  const now = Date.now();
  await Promise.all(toHide.map(id => api.sessions.setTabValue(id, 'hiddenAt', now).catch(() => {})));
  if (toHide.length && await getUnloadMin() === 0) await unloadHidden();
  await updateBadge(windowId, state, active);
}

// ---------- memoria: liberar pestañas ocultas ----------
// Las pestañas de workspaces que no usás se descargan (tabs.discard) pasado un rato:
// siguen en el workspace con título e ícono, pero no ocupan memoria. Al volver, la pestaña
// activa carga al toque y el resto carga cuando le hacés clic.

async function getUnloadMin() {
  const { unloadAfterMin } = await api.storage.local.get(['unloadAfterMin']);
  return Number.isFinite(unloadAfterMin) ? unloadAfterMin : DEFAULT_UNLOAD_MIN;
}

async function unloadHidden() {
  const min = await getUnloadMin();
  if (min < 0) return;
  const tabs = await api.tabs.query({ hidden: true, discarded: false });
  const now = Date.now();
  const ids = [];
  for (const t of tabs) {
    if (t.audible || t.active) continue;            // no cortar algo que está sonando
    const at = await api.sessions.getTabValue(t.id, 'hiddenAt');
    if (!at) { await api.sessions.setTabValue(t.id, 'hiddenAt', now); if (min > 0) continue; }
    if (min === 0 || now - (at || now) >= min * 60000) ids.push(t.id);
  }
  if (ids.length) await api.tabs.discard(ids).catch(e => console.warn('[Workspaces] discard', e));
}

async function switchTo(windowId, wsId) {
  const state = await loadState();
  if (!hasWs(state, wsId)) return;
  await api.sessions.setWindowValue(windowId, 'ws', wsId);
  await api.storage.local.set({ lastWs: wsId });
  state.lastWs = wsId;
  await applyWindow(windowId, state);
}

async function step(windowId, dir) {
  const state = await loadState();
  const cur = await winWs(windowId, state);
  const i = state.workspaces.findIndex(w => w.id === cur);
  const n = state.workspaces.length;
  await switchTo(windowId, state.workspaces[(i + dir + n) % n].id);
}

// ---------- ícono de la barra: color del workspace + su iconito ----------
// El botón de una extensión es fijo (16 px): se dibuja el iconito del workspace, en su color, lo más grande posible.

const iconCache = new Map();

function initialOf(name) {
  const ch = Array.from((name || '').trim())[0];
  return ch ? ch.toLocaleUpperCase() : '•';
}

// ICON-DRAW-START
// Solo las líneas del iconito, en el color del workspace, ocupando todo el botón.
function drawIcon(color, icon, size) {
  const c = new OffscreenCanvas(size, size);
  const g = c.getContext('2d');
  const box = size * 1.14;            // la grilla de 24 tiene aire alrededor: se agranda para llenar el botón
  const off = (size - box) / 2;
  globalThis.wsIconDraw(g, icon, off, off, box, color, 2.3);
  return g.getImageData(0, 0, size, size);
}
// ICON-DRAW-END

function iconFor(ws) {
  const key = ws.color + ws.icon;
  if (!iconCache.has(key)) {
    iconCache.set(key, { 16: drawIcon(ws.color, ws.icon, 16), 32: drawIcon(ws.color, ws.icon, 32), 64: drawIcon(ws.color, ws.icon, 64) });
  }
  return iconCache.get(key);
}

async function updateBadge(windowId, state, wsId) {
  const ws = state.workspaces.find(w => w.id === wsId);
  if (!ws) return;
  try {
    if (typeof OffscreenCanvas !== 'undefined' && globalThis.wsIconDraw) {
      await api.action.setIcon({ windowId, imageData: iconFor(ws) });
      await api.action.setBadgeText({ windowId, text: '' });
    } else {
      await api.action.setBadgeText({ windowId, text: initialOf(ws.name) });
      await api.action.setBadgeBackgroundColor({ windowId, color: ws.color });
    }
    await api.action.setTitle({ windowId, title: `Workspace: ${ws.name}` });
  } catch (e) { /* ventana cerrada */ }
}

async function normalWindows() {
  return (await api.windows.getAll({ windowTypes: ['normal'] })).filter(w => w.type === 'normal');
}

async function updateAllBadges(state) {
  for (const w of await normalWindows()) await updateBadge(w.id, state, await winWs(w.id, state));
}

// ---------- menú contextual de pestaña: Mover a workspace ----------

async function rebuildMenus(state) {
  await api.menus.removeAll();
  api.menus.create({ id: MENU_PARENT, title: 'Move to workspace', contexts: ['tab'] });
  for (const w of state.workspaces) {
    api.menus.create({ id: 'wlf-to-' + w.id, parentId: MENU_PARENT, title: w.name, contexts: ['tab'] });
  }
}

async function moveTabs(tab, wsId) {
  const state = await loadState();
  if (!hasWs(state, wsId)) return;
  // Si la pestaña es parte de una selección múltiple, se mueven todas las seleccionadas.
  let tabs = [tab];
  if (tab.highlighted) {
    const hl = await api.tabs.query({ windowId: tab.windowId, highlighted: true });
    if (hl.some(t => t.id === tab.id)) tabs = hl;
  }
  for (const t of tabs) if (!t.pinned) await setTag(t.id, wsId);
  await applyWindow(tab.windowId, state);
}

// ---------- CRUD de workspaces ----------

async function getState(windowId) {
  const state = await loadState();
  const active = await winWs(windowId, state);
  const counts = {};
  for (const w of state.workspaces) counts[w.id] = 0;
  const all = await api.tabs.query({});
  const tags = await Promise.all(all.map(t => t.pinned ? null : tagOf(t.id)));
  const here = {};
  all.forEach((t, i) => {
    const tg = tags[i];
    if (tg in counts) {
      counts[tg]++;
      if (t.windowId === windowId) here[tg] = (here[tg] || 0) + 1;
    }
  });
  const visible = (await api.tabs.query({ windowId })).filter(t => !t.hidden && !t.pinned).length;
  return { workspaces: state.workspaces, active, counts: here, totals: counts, visible, unloadAfterMin: await getUnloadMin() };
}

// Workspace nuevo con una COPIA de las pestañas visibles; te quedás donde estabas.
async function createFromVisible(windowId, name) {
  const state = await loadState();
  const active = await winWs(windowId, state);
  const items = await taggedTabs(windowId, state, active);
  const visible = items.filter(i => i.ws === active && !i.tab.hidden).map(i => i.tab)
    .sort((a, b) => a.index - b.index);
  const used = new Set(state.workspaces.map(w => w.color));
  const color = PALETTE.find(c => !used.has(c)) || PALETTE[state.workspaces.length % PALETTE.length];
  const cur = state.workspaces.find(w => w.id === active);
  const ws = { id: uid(), name: (name || '').trim() || `${cur ? cur.name : 'Workspace'} copy`, color, icon: cur ? cur.icon : nextIcon(state.workspaces) };
  state.workspaces.push(ws);
  await saveWorkspaces(state.workspaces);
  await copyTabsInto(windowId, visible, ws.id);
  await rebuildMenus(state);
  await applyWindow(windowId, state);
  return ws;
}

async function createWs(windowId, name) {
  const state = await loadState();
  const used = new Set(state.workspaces.map(w => w.color));
  const color = PALETTE.find(c => !used.has(c)) || PALETTE[state.workspaces.length % PALETTE.length];
  const ws = { id: uid(), name: (name || '').trim() || `Workspace ${state.workspaces.length + 1}`, color, icon: nextIcon(state.workspaces) };
  state.workspaces.push(ws);
  await saveWorkspaces(state.workspaces);
  await rebuildMenus(state);
  await switchTo(windowId, ws.id);
  return ws;
}

// Copia pestañas a un workspace (las copias quedan descargadas: no cargan hasta que les hacés clic).
async function copyTabsInto(windowId, tabs, wsId) {
  for (const t of tabs) {
    const url = t.url || '';
    const web = /^(https?|ftp):/i.test(url);
    const props = { windowId, active: false };
    if (web) Object.assign(props, { url, discarded: true, title: t.title });
    else if (url && !/^about:(newtab|home|blank)/i.test(url)) props.url = url;
    try {
      const nt = await api.tabs.create(props);
      await setTag(nt.id, wsId);
    } catch (e) {
      try { const nt = await api.tabs.create({ windowId, active: false }); await setTag(nt.id, wsId); } catch {}
    }
  }
}

// Duplica un workspace: copia sus pestañas (descargadas, no cargan hasta que les hacés clic).
async function duplicateWs(windowId, wsId) {
  const state = await loadState();
  const i = state.workspaces.findIndex(w => w.id === wsId);
  if (i < 0) return;
  const src = state.workspaces[i];
  const used = new Set(state.workspaces.map(w => w.color));
  const color = PALETTE.find(c => !used.has(c)) || src.color;
  const ws = { id: uid(), name: `${src.name} copy`, color, icon: src.icon };
  state.workspaces.splice(i + 1, 0, ws);
  await saveWorkspaces(state.workspaces);

  const all = (await api.tabs.query({})).filter(t => !t.pinned);
  const tags = await Promise.all(all.map(t => tagOf(t.id)));
  const srcTabs = all.filter((t, k) => tags[k] === wsId)
    .sort((a, b) => (a.windowId - b.windowId) || (a.index - b.index));
  await copyTabsInto(windowId, srcTabs, ws.id);
  await rebuildMenus(state);
  await applyWindow(windowId, state);
  return ws;
}

async function setIconOf(wsId, icon) {
  const state = await loadState();
  const ws = state.workspaces.find(w => w.id === wsId);
  if (!ws || !ICONS().includes(icon)) return;
  ws.icon = icon;
  await saveWorkspaces(state.workspaces);
  await updateAllBadges(state);
}

async function setColor(wsId, color) {
  const state = await loadState();
  const ws = state.workspaces.find(w => w.id === wsId);
  if (!ws || !PALETTE.includes(color)) return;
  ws.color = color;
  await saveWorkspaces(state.workspaces);
  await updateAllBadges(state);
}

async function renameWs(wsId, name) {
  const state = await loadState();
  const ws = state.workspaces.find(w => w.id === wsId);
  if (!ws || !(name || '').trim()) return;
  ws.name = name.trim();
  await saveWorkspaces(state.workspaces);
  await rebuildMenus(state);
  await updateAllBadges(state);
}

async function recolorWs(wsId) {
  const state = await loadState();
  const ws = state.workspaces.find(w => w.id === wsId);
  if (!ws) return;
  ws.color = PALETTE[(PALETTE.indexOf(ws.color) + 1) % PALETTE.length];
  await saveWorkspaces(state.workspaces);
  await updateAllBadges(state);
}

async function moveWs(wsId, dir) {
  const state = await loadState();
  const i = state.workspaces.findIndex(w => w.id === wsId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= state.workspaces.length) return;
  [state.workspaces[i], state.workspaces[j]] = [state.workspaces[j], state.workspaces[i]];
  await saveWorkspaces(state.workspaces);
  await rebuildMenus(state);
}

// Reordenar arrastrando: lleva el workspace a la posición `index`.
async function moveWsTo(wsId, index) {
  const state = await loadState();
  const i = state.workspaces.findIndex(w => w.id === wsId);
  if (i < 0) return;
  const [ws] = state.workspaces.splice(i, 1);
  state.workspaces.splice(Math.max(0, Math.min(index, state.workspaces.length)), 0, ws);
  await saveWorkspaces(state.workspaces);
  await rebuildMenus(state);
}

async function tabsOfWs(wsId) {
  const all = (await api.tabs.query({})).filter(t => !t.pinned);
  const tags = await Promise.all(all.map(t => tagOf(t.id)));
  return all.filter((t, k) => tags[k] === wsId).sort((a, b) => (a.windowId - b.windowId) || (a.index - b.index));
}

// Cierra todas las pestañas de un workspace (el workspace queda, vacío).
async function closeWsTabs(wsId) {
  const state = await loadState();
  if (!hasWs(state, wsId)) return;
  const ids = (await tabsOfWs(wsId)).map(t => t.id);
  // Ventanas paradas en ese workspace: una pestaña nueva antes de cerrar, para no saltar a otro.
  for (const w of await normalWindows()) {
    if (await winWs(w.id, state) === wsId) {
      const nt = await api.tabs.create({ windowId: w.id, active: true });
      await setTag(nt.id, wsId);
    }
  }
  if (ids.length) await api.tabs.remove(ids);
}

// Mueve todas las pestañas de un workspace a otro.
async function moveAllTabs(wsId, toId) {
  const state = await loadState();
  if (!hasWs(state, wsId) || !hasWs(state, toId) || wsId === toId) return;
  for (const t of await tabsOfWs(wsId)) await setTag(t.id, toId);
  for (const w of await normalWindows()) await applyWindow(w.id, state);
}

async function getUrls(wsId) {
  return (await tabsOfWs(wsId)).map(t => t.url).filter(u => u && !/^about:(newtab|home|blank)/i.test(u));
}

// ---------- backup ----------

async function exportData() {
  const state = await loadState();
  const workspaces = [];
  for (const w of state.workspaces) {
    const tabs = (await tabsOfWs(w.id)).map(t => ({ url: t.url || 'about:newtab', title: t.title || '' }));
    workspaces.push({ name: w.name, color: w.color, icon: w.icon, tabs });
  }
  const { version } = api.runtime.getManifest();
  return { app: 'Workspaces Lite Fast', version, exportedAt: new Date().toISOString(), workspaces };
}

// Importa un backup: suma sus workspaces (no borra nada). Las pestañas quedan sin cargar hasta que entrás.
async function importData(windowId, data) {
  if (!data || !Array.isArray(data.workspaces)) throw new Error('Not a Workspaces backup file');
  const state = await loadState();
  let added = 0, tabsAdded = 0;
  for (const src of data.workspaces.slice(0, 200)) {
    if (!src || typeof src.name !== 'string') continue;
    const ws = {
      id: uid(),
      name: src.name.trim().slice(0, 40) || `Workspace ${state.workspaces.length + 1}`,
      color: PALETTE.includes(src.color) ? src.color : PALETTE[state.workspaces.length % PALETTE.length],
      icon: ICONS().includes(src.icon) ? src.icon : nextIcon(state.workspaces),
    };
    state.workspaces.push(ws);
    await saveWorkspaces(state.workspaces);
    const tabs = (Array.isArray(src.tabs) ? src.tabs : [])
      .filter(t => t && typeof t.url === 'string').slice(0, 500)
      .map(t => ({ url: t.url, title: typeof t.title === 'string' ? t.title : t.url }));
    await copyTabsInto(windowId, tabs, ws.id);
    added++; tabsAdded += tabs.length;
  }
  await rebuildMenus(state);
  await applyWindow(windowId, state);
  return { added, tabs: tabsAdded };
}

// Borra el workspace y cierra sus pestañas (el popup pide confirmación si tiene pestañas).
async function deleteWs(wsId) {
  let state = await loadState();
  if (state.workspaces.length <= 1 || !hasWs(state, wsId)) return;
  const fallback = state.workspaces.find(w => w.id !== wsId).id;
  const target = state.lastWs && state.lastWs !== wsId ? state.lastWs : fallback;

  // 1) Ventanas paradas en ese workspace se pasan a otro (así nunca queda una ventana vacía).
  for (const w of await normalWindows()) {
    if (await winWs(w.id, state) === wsId) await switchTo(w.id, target);
  }
  // 2) Cerrar sus pestañas.
  const all = await api.tabs.query({});
  const tags = await Promise.all(all.map(t => t.pinned ? null : tagOf(t.id)));
  const ids = all.filter((t, i) => tags[i] === wsId).map(t => t.id);
  if (ids.length) await api.tabs.remove(ids);
  // 3) Sacarlo de la lista.
  state = await loadState();
  state.workspaces = state.workspaces.filter(w => w.id !== wsId);
  await saveWorkspaces(state.workspaces);
  if (state.lastWs === wsId) await api.storage.local.set({ lastWs: target });
  await rebuildMenus(state);
}

// ---------- arranque ----------

async function initAll() {
  const state = await loadState();
  api.alarms.create(UNLOAD_ALARM, { periodInMinutes: 1 });
  await rebuildMenus(state);
  for (const w of await normalWindows()) await applyWindow(w.id, state);
}

// ---------- eventos (registrados arriba de todo, background no persistente) ----------

api.alarms.onAlarm.addListener(a => { if (a.name === UNLOAD_ALARM) queue(unloadHidden); });

api.runtime.onInstalled.addListener(() => queue(initAll));
api.runtime.onStartup.addListener(() => queue(initAll));

api.tabs.onCreated.addListener(tab => queue(async () => {
  if (tab.pinned || !(await isNormalWindow(tab.windowId))) return;
  const state = await loadState();
  const tag = await tagOf(tab.id);
  if (!hasWs(state, tag)) await setTag(tab.id, await winWs(tab.windowId, state));
}));

// Si se activa una pestaña de otro workspace (lista de todas las pestañas, deshacer cierre, etc.)
// se cambia a ese workspace.
api.tabs.onActivated.addListener(({ tabId, windowId }) => queue(async () => {
  let tab;
  try { tab = await api.tabs.get(tabId); } catch { return; }
  if (tab.pinned || !(await isNormalWindow(windowId))) return;
  const state = await loadState();
  const tag = await tagOf(tabId);
  if (!hasWs(state, tag)) return;
  if (tag !== await winWs(windowId, state)) await switchTo(windowId, tag);
}));

// Pestaña arrastrada a otra ventana: si la ventana es nueva (solo esa pestaña) la ventana adopta
// su workspace; si no, la pestaña pasa al workspace de esa ventana.
api.tabs.onAttached.addListener((tabId, { newWindowId }) => queue(async () => {
  const state = await loadState();
  const tabs = await api.tabs.query({ windowId: newWindowId });
  const tag = await tagOf(tabId);
  if (tabs.length === 1 && hasWs(state, tag)) {
    await api.sessions.setWindowValue(newWindowId, 'ws', tag);
    await updateBadge(newWindowId, state, tag);
  } else {
    await setTag(tabId, await winWs(newWindowId, state));
  }
}));

// Fijar / desfijar: al desfijar, la pestaña queda en el workspace actual.
api.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (!('pinned' in info) || info.pinned) return;
  queue(async () => {
    const state = await loadState();
    await setTag(tabId, await winWs(tab.windowId, state));
  });
}, { properties: ['pinned'] });

api.windows.onCreated.addListener(win => queue(async () => {
  if (win.type !== 'normal') return;
  const state = await loadState();
  await updateBadge(win.id, state, await winWs(win.id, state));
}));

api.menus.onShown.addListener((info, tab) => {
  if (!tab || !info.contexts.includes('tab')) return;
  queue(async () => {
    const state = await loadState();
    const cur = tab.pinned ? null : await tagOf(tab.id);
    for (const w of state.workspaces) {
      await api.menus.update('wlf-to-' + w.id, { enabled: w.id !== cur }).catch(() => {});
    }
    api.menus.refresh();
  });
});

api.menus.onClicked.addListener((info, tab) => {
  const id = String(info.menuItemId);
  if (!id.startsWith('wlf-to-') || !tab) return;
  queue(() => moveTabs(tab, id.slice('wlf-to-'.length)));
});

api.commands.onCommand.addListener((cmd, tab) => queue(async () => {
  const windowId = tab ? tab.windowId : (await api.windows.getLastFocused()).id;
  if (cmd === 'next-workspace') await step(windowId, 1);
  if (cmd === 'prev-workspace') await step(windowId, -1);
}));

api.runtime.onMessage.addListener(msg => {
  switch (msg && msg.type) {
    case 'getState': return queue(() => getState(msg.windowId));
    case 'switch': return queue(() => switchTo(msg.windowId, msg.wsId));
    case 'create': return queue(() => msg.fromVisible ? createFromVisible(msg.windowId, msg.name) : createWs(msg.windowId, msg.name));
    case 'setUnload': return queue(async () => { await api.storage.local.set({ unloadAfterMin: msg.min }); await unloadHidden(); });
    case 'rename': return queue(() => renameWs(msg.wsId, msg.name));
    case 'duplicate': return queue(() => duplicateWs(msg.windowId, msg.wsId));
    case 'setIcon': return queue(() => setIconOf(msg.wsId, msg.icon));
    case 'setColor': return queue(() => setColor(msg.wsId, msg.color));
    case 'palette': return Promise.resolve(PALETTE);
    case 'recolor': return queue(() => recolorWs(msg.wsId));
    case 'move': return queue(() => moveWs(msg.wsId, msg.dir));
    case 'delete': return queue(() => deleteWs(msg.wsId));
    case 'moveTo': return queue(() => moveWsTo(msg.wsId, msg.index));
    case 'closeTabs': return queue(() => closeWsTabs(msg.wsId));
    case 'moveAll': return queue(() => moveAllTabs(msg.wsId, msg.to));
    case 'getUrls': return queue(() => getUrls(msg.wsId));
    case 'export': return queue(() => exportData());
    case 'import': return queue(() => importData(msg.windowId, msg.data));
  }
  return undefined;
});
