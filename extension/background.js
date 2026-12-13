// Workspaces Lite Fast — background
// Cada pestaña lleva su workspace guardado en la sesión de Firefox (sessions.setTabValue),
// cada ventana su workspace activo (sessions.setWindowValue). Cambiar de workspace
// = mostrar las pestañas de ese workspace y ocultar el resto. Nunca se cierra nada.
// Las pestañas fijadas (pinned) se ven en todos los workspaces.

const api = globalThis.browser;
const PALETTE = ['#16C8EC', '#F4C443', '#7BD88F', '#FF7AA2', '#B48EF7', '#FF9F43', '#5AA9FF', '#9AA0A6'];
const MENU_PARENT = 'wlf-move';
const UNLOAD_ALARM = 'wlf-unload';
const HIDDEN_KEY = 'wlfHiddenAt';
const BACKUP_ALARM = 'wlf-backup';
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
// Session values are authoritative; the event-page cache is disposable.
const tagsCache = new Map();
const accessedCache = new Map();
async function lastActive(t) {
  if (accessedCache.has(t.id)) return accessedCache.get(t.id);
  const at = await api.sessions.getTabValue(t.id, 'wlfLastActive').catch(() => undefined);
  if (Number.isFinite(at)) accessedCache.set(t.id, at);
  return Number.isFinite(at) ? at : (t.lastAccessed || 0);
}
async function rememberActive(id) {
  const now = Date.now(); accessedCache.set(id, now);
  await api.sessions.setTabValue(id, 'wlfLastActive', now).catch(() => {});
}
async function tagOf(tabId) {
  if (tagsCache.has(tabId)) return tagsCache.get(tabId);
  try {
    const ws = await api.sessions.getTabValue(tabId, 'ws');
    // Do not cache absent values: a restored tab can receive its session data later.
    if (ws !== undefined) tagsCache.set(tabId, ws);
    return ws;
  } catch { return undefined; } // tab closed while querying
}
async function setTag(tabId, wsId) {
  await api.sessions.setTabValue(tabId, 'ws', wsId);
  tagsCache.set(tabId, wsId);
}
const nonPrivate = t => !t.incognito;
const ordinaryTabs = tabs => tabs.filter(t => !t.pinned && !t.incognito);


async function isNormalWindow(windowId) {
  try { const w = await api.windows.get(windowId); return w.type === 'normal' && !w.incognito; } catch { return false; }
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
  return (await Promise.all(tabs.map(async t => {
    if (t.pinned) return { tab: t, ws: null };
    let ws = await tagOf(t.id);
    if (!hasWs(state, ws)) { ws = fallbackWs; try { await setTag(t.id, ws); } catch { return null; } }
    return { tab: t, ws };
  }))).filter(Boolean);
}

// ---------- mostrar / ocultar ----------

async function applyWindow(windowId, state, preferMine = false) {
  if (!(await isNormalWindow(windowId))) return;
  const active = await winWs(windowId, state);
  const items = await taggedTabs(windowId, state, active);

  const mineAll = items.filter(i => i.ws === active).map(i => i.tab);
  const mine = (await Promise.all(mineAll.map(async t => {
    if (!t.hidden) return t;
    // Preserve tabs hidden by another feature/extension. Legacy WLF timestamps
    // are accepted for showing only, not automatic discard.
    const owned = await api.sessions.getTabValue(t.id, HIDDEN_KEY).catch(() => undefined);
    const legacy = owned || await api.sessions.getTabValue(t.id, 'hiddenAt').catch(() => undefined);
    return legacy ? t : null;
  }))).filter(Boolean);
  const pinned = items.filter(i => i.ws === null).map(i => i.tab);
  const others = items.filter(i => i.ws !== null && i.ws !== active).map(i => i.tab);

  let current = items.map(i => i.tab).find(t => t.active);
  const visible = [...pinned, ...mine];

  const toShow = visible.filter(t => t.hidden).map(t => t.id);
  if (toShow.length) {
    try { await api.tabs.show(toShow); } catch {
      await Promise.all(toShow.map(id => api.tabs.show(id).catch(() => {})));
    }
  }
  if (!mine.length || !current || (preferMine && current.pinned) || !visible.some(t => t.id === current.id)) {
    const ranked = await Promise.all(mine.map(async t => ({ t, at: await lastActive(t) })));
    ranked.sort((a,b) => b.at-a.at || (b.t.lastAccessed||0)-(a.t.lastAccessed||0));
    let chosen = null;
    for (const { t } of ranked) {
      try { await api.tabs.update(t.id, { active:true }); chosen=t; break; } catch { /* closed while switching */ }
    }
    if (!chosen) {
      chosen = await api.tabs.create({ windowId, active: true });
      await setTag(chosen.id, active);
    }
    current = chosen;
  }

  const toHide = others.filter(t => !t.hidden && t.id !== current.id).map(t => t.id);
  let hidden = [];
  if (toHide.length) {
    try { hidden = await api.tabs.hide(toHide); }
    catch {
      // Tabs may close during a switch; salvage remaining eligible tabs.
      hidden = (await Promise.all(toHide.map(async id => {
        try { return await api.tabs.hide(id); } catch { return []; }
      }))).flat();
    }
  }
  await Promise.all(toShow.map(id => clearHidden(id)));
  const now = Date.now();
  await Promise.all(hidden.map(id => api.sessions.setTabValue(id, HIDDEN_KEY, now).catch(() => {})));
  if (hidden.length) await scheduleUnload();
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

async function clearHidden(id) {
  await Promise.all([HIDDEN_KEY, 'hiddenAt'].map(k => api.sessions.removeTabValue(id, k).catch(() => {})));
}

async function alarmAt(when) {
  if (!Number.isFinite(when)) { await api.alarms.clear(UNLOAD_ALARM); return; }
  const old = await api.alarms.get(UNLOAD_ALARM);
  if (!old || old.scheduledTime > when) api.alarms.create(UNLOAD_ALARM, { when });
}

async function scheduleUnload() {
  const min = await getUnloadMin();
  if (min < 0) { await api.alarms.clear(UNLOAD_ALARM); return; }
  if (min === 0) return unloadHidden();
  await alarmAt(Date.now() + min * 60000);
}

async function unloadHidden() {
  await api.alarms.clear(UNLOAD_ALARM);
  const min = await getUnloadMin();
  if (min < 0) return;
  const tabs = (await api.tabs.query({ hidden: true, discarded: false })).filter(nonPrivate);
  const now = Date.now();
  let next = Infinity;
  const state = await loadState();
  const activeByWindow = new Map();
  for (const t of tabs) {
    const at = await api.sessions.getTabValue(t.id, HIDDEN_KEY).catch(() => undefined);
    if (!at || t.pinned || t.active || t.autoDiscardable === false) continue;
    if (!activeByWindow.has(t.windowId)) activeByWindow.set(t.windowId, await winWs(t.windowId, state).catch(() => null));
    const tag = await tagOf(t.id);
    if (!hasWs(state, tag) || tag === activeByWindow.get(t.windowId)) continue;
    const due = at + min * 60000;
    if (due > now) { next = Math.min(next, due); continue; }
    if (t.audible || t.sharingState?.camera || t.sharingState?.microphone || t.sharingState?.screen) {
      next = Math.min(next, now + 60000); continue;
    }
    try {
      // Recheck after awaits: never discard a tab the user just showed.
      const live = await api.tabs.get(t.id);
      if (live.hidden && !live.active && !live.audible && live.autoDiscardable !== false &&
          !live.sharingState?.camera && !live.sharingState?.microphone && !live.sharingState?.screen) {
        await api.tabs.discard(t.id);
      }
    } catch { /* closed or ineligible */ }
  }
  await alarmAt(next);
}

async function switchTo(windowId, wsId) {
  const state = await loadState();
  if (!hasWs(state, wsId)) return;
  if (!(await isNormalWindow(windowId))) return;
  const previous = await winWs(windowId, state);
  await api.sessions.setWindowValue(windowId, 'ws', wsId);
  await api.storage.local.set({ lastWs: wsId });
  state.lastWs = wsId;
  await applyWindow(windowId, state, previous !== wsId);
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
  return (await api.windows.getAll({ windowTypes: ['normal'] })).filter(w => w.type === 'normal' && !w.incognito);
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
  const all = (await api.tabs.query({})).filter(nonPrivate);
  const tags = await Promise.all(all.map(t => t.pinned ? null : tagOf(t.id)));
  const here = {};
  all.forEach((t, i) => {
    const tg = tags[i];
    if (tg in counts) {
      counts[tg]++;
      if (t.windowId === windowId) here[tg] = (here[tg] || 0) + 1;
    }
  });
  const visible = all.filter(t => t.windowId === windowId && !t.hidden && !t.pinned).length;
  const { autoBackup = false, autoBackupCount = 0 } = await api.storage.local.get(['autoBackup', 'autoBackupCount']);
  const { undoWorkspace } = await api.storage.session.get(['undoWorkspace']);
  return { workspaces: state.workspaces, active, counts: here, totals: counts, visible,
    unloadAfterMin: await getUnloadMin(), autoBackup, backupCount: autoBackupCount, canUndo: !!undoWorkspace };
}

// Workspace nuevo con una COPIA de las pestañas visibles; te quedás donde estabas.
async function createFromVisible(windowId, name) {
  if (!(await isNormalWindow(windowId))) return;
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
  const result = await copyTabsInto(windowId, visible, ws.id);
  await rebuildMenus(state);
  await applyWindow(windowId, state);
  return { ...ws, ...result };
}

async function createWs(windowId, name) {
  if (!(await isNormalWindow(windowId))) return;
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
  let added = 0, skipped = 0;
  for (const t of tabs) {
    const url = t.url || 'about:newtab';
    const web = /^(https?|ftp):/i.test(url);
    const blank = /^about:(newtab|home|blank)$/i.test(url);
    if (t.incognito || (!web && !blank && !/^file:/i.test(url))) { skipped++; continue; }
    const props = { windowId, active: false };
    if (web) Object.assign(props, { url, discarded: true, title: (t.title || url).slice(0, 512) });
    else if (!blank) props.url = url;
    if (t.cookieStoreId && t.cookieStoreId !== 'firefox-default') props.cookieStoreId = t.cookieStoreId;
    try {
      const nt = await api.tabs.create(props);
      try { await setTag(nt.id, wsId); } catch (e) { await api.tabs.remove(nt.id).catch(() => {}); throw e; }
      // Hide each copy immediately, so long imports never flood the tab bar.
      const hidden = await api.tabs.hide(nt.id);
      if (hidden.includes(nt.id)) await api.sessions.setTabValue(nt.id, HIDDEN_KEY, Date.now());
      added++;
    } catch (e) { skipped++; console.warn('[Workspaces] Could not copy tab', e.message); }
  }
  if (added) await scheduleUnload();
  return { added, skipped };
}

// Duplica un workspace: copia sus pestañas (descargadas, no cargan hasta que les hacés clic).
async function duplicateWs(windowId, wsId) {
  if (!(await isNormalWindow(windowId))) return;
  const state = await loadState();
  const i = state.workspaces.findIndex(w => w.id === wsId);
  if (i < 0) return;
  const src = state.workspaces[i];
  const used = new Set(state.workspaces.map(w => w.color));
  const color = PALETTE.find(c => !used.has(c)) || src.color;
  const ws = { id: uid(), name: `${src.name} copy`, color, icon: src.icon };
  state.workspaces.splice(i + 1, 0, ws);
  await saveWorkspaces(state.workspaces);

  const all = ordinaryTabs(await api.tabs.query({}));
  const tags = await Promise.all(all.map(t => tagOf(t.id)));
  const srcTabs = all.filter((t, k) => tags[k] === wsId)
    .sort((a, b) => (a.windowId - b.windowId) || (a.index - b.index));
  const result = await copyTabsInto(windowId, srcTabs, ws.id);
  await rebuildMenus(state);
  await applyWindow(windowId, state);
  return { ...ws, ...result };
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
  const all = ordinaryTabs(await api.tabs.query({}));
  const tags = await Promise.all(all.map(t => tagOf(t.id)));
  return all.filter((t, k) => tags[k] === wsId).sort((a, b) => (a.windowId - b.windowId) || (a.index - b.index));
}

// Cierra todas las pestañas de un workspace (el workspace queda, vacío).
async function closeWsTabs(wsId, expectedCount) {
  const state = await loadState();
  if (!hasWs(state, wsId)) return;
  const ids = (await tabsOfWs(wsId)).map(t => t.id);
  if (expectedCount !== undefined && ids.length !== expectedCount) throw Error('Tab count changed; confirm again');
  // Ventanas paradas en ese workspace: una pestaña nueva antes de cerrar, para no saltar a otro.
  for (const w of await normalWindows()) {
    if (await winWs(w.id, state) === wsId) {
      const nt = await api.tabs.create({ windowId: w.id, active: true });
      await setTag(nt.id, wsId);
    }
  }
  if (ids.length) {
    try { await api.tabs.remove(ids); } catch {
      await Promise.all(ids.map(id => api.tabs.remove(id).catch(() => {})));
    }
  }
}

// Mueve todas las pestañas de un workspace a otro.
async function moveAllTabs(wsId, toId) {
  const state = await loadState();
  if (!hasWs(state, wsId) || !hasWs(state, toId) || wsId === toId) return;
  const affected = new Set();
  for (const t of await tabsOfWs(wsId)) {
    try { await setTag(t.id, toId); affected.add(t.windowId); } catch { /* tab closed */ }
  }
  for (const id of affected) await applyWindow(id, state);
}

async function getUrls(wsId) {
  return (await tabsOfWs(wsId)).map(t => t.url).filter(u => u && !/^about:(newtab|home|blank)/i.test(u));
}

// ---------- backup ----------

const BACKUP_APP = 'Workspaces Lite Fast';
const MAX_BACKUP_WORKSPACES = 200;
const MAX_BACKUP_TABS = 5000;
const BACKUP_PERIOD = 24 * 60; // minutes
const safeBackupURL = url => typeof url === 'string' && url.length <= 16384 &&
  (/^https?:\/\//i.test(url) || /^ftp:\/\//i.test(url) || /^about:(newtab|home|blank)$/i.test(url));

async function containers() {
  try { return await api.contextualIdentities.query({}); } catch { return []; }
}

function backupTab(t, identities) {
  const result = { url: t.url || 'about:newtab', title: (t.title || '').slice(0, 512) };
  if (t.cookieStoreId && t.cookieStoreId !== 'firefox-default') {
    const c = identities.find(c => c.cookieStoreId === t.cookieStoreId);
    result.container = { id: t.cookieStoreId, ...(c ? { name: c.name } : {}) };
  }
  return result;
}

async function exportData(onlyWsId = null) {
  const state = await loadState();
  const identities = await containers();
  const ws = state.workspaces.filter(w => !onlyWsId || w.id === onlyWsId);
  const buckets = new Map(ws.map(w => [w.id, []]));
  const tabs = ordinaryTabs(await api.tabs.query({})).sort((a,b) => (a.windowId-b.windowId) || (a.index-b.index));
  const tags = await Promise.all(tabs.map(t => tagOf(t.id)));
  tabs.forEach((t, i) => { if (buckets.has(tags[i]) && !t.url?.startsWith(api.runtime.getURL?.('') || 'moz-extension://')) buckets.get(tags[i]).push(backupTab(t, identities)); });
  const workspaces = ws.map(w => ({ name: w.name, color: w.color, icon: w.icon, tabs: buckets.get(w.id) }));
  return { app: BACKUP_APP, format: 2, version: api.runtime.getManifest().version, exportedAt: new Date().toISOString(),
    settings: { unloadAfterMin: await getUnloadMin() }, workspaces };
}

function validateBackup(data) {
  if (!data || data.app !== BACKUP_APP || (data.format !== undefined && ![1, 2].includes(data.format)) ||
      !Array.isArray(data.workspaces) || data.workspaces.length > MAX_BACKUP_WORKSPACES ||
      data.workspaces.some(w => !w || typeof w.name !== 'string' || !Array.isArray(w.tabs)) ||
      data.workspaces.reduce((n,w) => n + w.tabs.length, 0) > MAX_BACKUP_TABS) throw Error('Invalid or oversized Workspaces backup');
}

function resolveContainer(t, identities) {
  if (!t.container) return null; // original normal session, also legacy backups
  const c = t.container;
  if (typeof c.id !== 'string' && typeof c.name !== 'string') return false;
  const match = identities.find(i => i.cookieStoreId === c.id && (!c.name || i.name === c.name));
  if (match) return match.cookieStoreId;
  const names = identities.filter(i => typeof c.name === 'string' && i.name === c.name);
  return names.length === 1 ? names[0].cookieStoreId : false;
}

async function importData(windowId, data, selection, restoreSettings = false) {
  if (!(await isNormalWindow(windowId))) throw Error('Use a normal window');
  validateBackup(data);
  const state = await loadState();
  const identities = await containers();
  const chosen = selection == null ? null : new Set(selection);
  let added = 0, tabsAdded = 0, skipped = 0;
  for (const [i, src] of data.workspaces.entries()) {
    if (chosen && !chosen.has(i)) continue;
    const ws = {
      id: uid(), name: src.name.trim().slice(0, 40) || `Workspace ${state.workspaces.length + 1}`,
      color: PALETTE.includes(src.color) ? src.color : PALETTE[state.workspaces.length % PALETTE.length],
      icon: ICONS().includes(src.icon) ? src.icon : nextIcon(state.workspaces),
    };
    state.workspaces.push(ws);
    await saveWorkspaces(state.workspaces);
    const tabs = [];
    for (const t of src.tabs) {
      if (!t || !safeBackupURL(t.url)) { skipped++; continue; }
      const cookieStoreId = resolveContainer(t, identities);
      if (cookieStoreId === false) { skipped++; continue; } // never silently open in another identity
      tabs.push({ url: t.url, title: typeof t.title === 'string' ? t.title : t.url, cookieStoreId });
    }
    const result = await copyTabsInto(windowId, tabs, ws.id);
    added++; tabsAdded += result.added; skipped += result.skipped;
  }
  if (restoreSettings && [0,5,10,30,60,-1].includes(data.settings?.unloadAfterMin)) {
    await api.storage.local.set({ unloadAfterMin: data.settings.unloadAfterMin });
    await unloadHidden();
  }
  await rebuildMenus(state);
  await applyWindow(windowId, state);
  return { added, tabs: tabsAdded, skipped };
}

async function snapshotBackup() {
  const { autoBackup, autoBackups = [] } = await api.storage.local.get(['autoBackup','autoBackups']);
  if (!autoBackup) return;
  const snapshot = await exportData();
  validateBackup(snapshot);
  const next = [snapshot, ...autoBackups].slice(0,3);
  await api.storage.local.set({ autoBackups: next, autoBackupCount: next.length });
}

async function configureBackups(enabled) {
  await api.alarms.clear(BACKUP_ALARM);
  if (enabled) {
    api.alarms.create(BACKUP_ALARM, { periodInMinutes: BACKUP_PERIOD });
    const { autoBackups = [] } = await api.storage.local.get(['autoBackups']);
    if (!autoBackups.length || Date.now() - Date.parse(autoBackups[0].exportedAt) >= BACKUP_PERIOD * 60000) await snapshotBackup();
  }
}

async function setAutoBackup(enabled) {
  await api.storage.local.set({ autoBackup: !!enabled });
  await configureBackups(!!enabled);
}

async function restoreDeleted(windowId) {
  const { undoWorkspace } = await api.storage.session.get(['undoWorkspace']);
  if (!undoWorkspace) return { added: 0, tabs: 0, skipped: 0 };
  const result = await importData(windowId, undoWorkspace.data);
  await api.storage.session.remove('undoWorkspace');
  // Restore the list position if the other workspaces still exist.
  const state = await loadState();
  const ws = state.workspaces.at(-1);
  if (ws && result.added) await moveWsTo(ws.id, undoWorkspace.index);
  return result;
}

async function listTabs(windowId, query, allWorkspaces = false) {
  const state = await loadState();
  const active = await winWs(windowId, state);
  const terms = String(query || '').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const all = ordinaryTabs(await api.tabs.query({}));
  const tags = await Promise.all(all.map(t => tagOf(t.id)));
  return all.flatMap((t,i) => {
    const id = tags[i];
    const ws = state.workspaces.find(w => w.id === id);
    if (!ws || (!allWorkspaces && !terms.length && (t.windowId !== windowId || id !== active))) return [];
    const text = `${t.title || ''} ${t.url || ''} ${ws.name}`.toLocaleLowerCase();
    if (!terms.every(term => text.includes(term))) return [];
    return [{ id: t.id, windowId: t.windowId, wsId: id, workspace: ws.name, color: ws.color,
      title: t.title || t.url || 'New tab', url: t.url || '', cookieStoreId: t.cookieStoreId, active: t.active }];
  }).slice(0, 500);
}

async function openListedTab(tabId) {
  const t = await api.tabs.get(tabId);
  if (t.incognito || !(await isNormalWindow(t.windowId))) return;
  const state = await loadState();
  const id = await tagOf(tabId);
  if (hasWs(state, id) && id !== await winWs(t.windowId, state)) await switchTo(t.windowId, id);
  const live = await api.tabs.get(tabId);
  if (live.hidden) await api.tabs.show(tabId);
  await api.tabs.update(tabId, { active: true });
  await api.windows.update(t.windowId, { focused: true });
}

async function moveOneTab(tabId, toId) {
  const state = await loadState();
  const tab = await api.tabs.get(tabId);
  if (!hasWs(state,toId) || tab.pinned || tab.incognito || !(await isNormalWindow(tab.windowId))) return;
  await setTag(tabId,toId);
  await applyWindow(tab.windowId,state);
}

// Borra el workspace y cierra sus pestañas (el popup pide confirmación si tiene pestañas).
async function deleteWs(wsId, expectedCount) {
  let state = await loadState();
  if (state.workspaces.length <= 1 || !hasWs(state, wsId)) return;
  const original = await tabsOfWs(wsId);
  if (expectedCount !== undefined && original.length !== expectedCount) throw Error('Tab count changed; confirm again');
  const index = state.workspaces.findIndex(w => w.id === wsId);
  const data = await exportData(wsId);
  validateBackup(data);
  await api.storage.session.set({ undoWorkspace: { data, index } });
  const fallback = state.workspaces.find(w => w.id !== wsId).id;
  const target = hasWs(state,state.lastWs) && state.lastWs !== wsId ? state.lastWs : fallback;

  // 1) Ventanas paradas en ese workspace se pasan a otro (así nunca queda una ventana vacía).
  for (const w of await normalWindows()) {
    if (await winWs(w.id, state) === wsId) await switchTo(w.id, target);
  }
  // 2) Cerrar sus pestañas.
  const ids = original.map(t => t.id);
  if (ids.length) {
    try { await api.tabs.remove(ids); } catch {
      await Promise.all(ids.map(id => api.tabs.remove(id).catch(() => {})));
    }
  }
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
  await api.alarms.clear(UNLOAD_ALARM);
  await rebuildMenus(state);
  for (const w of await normalWindows()) await applyWindow(w.id, state);
  await unloadHidden();
  const { autoBackup } = await api.storage.local.get(['autoBackup']);
  await configureBackups(autoBackup);
}

// ---------- eventos (registrados arriba de todo, background no persistente) ----------

api.alarms.onAlarm.addListener(a => { if (a.name === UNLOAD_ALARM) queue(unloadHidden); else if (a.name === BACKUP_ALARM) queue(snapshotBackup); });

api.runtime.onInstalled.addListener(() => queue(initAll));
api.runtime.onStartup.addListener(() => queue(initAll));

api.tabs.onRemoved.addListener(tabId => { tagsCache.delete(tabId); accessedCache.delete(tabId); });
api.tabs.onCreated.addListener(tab => queue(async () => {
  if (tab.pinned || !(await isNormalWindow(tab.windowId))) return;
  const state = await loadState();
  const tag = await tagOf(tab.id);
  const active = await winWs(tab.windowId, state);
  if (!hasWs(state, tag)) await setTag(tab.id, active);
  else if (tag !== active) {
    const current = await api.tabs.get(tab.id).catch(() => null);
    if (current?.active) await switchTo(tab.windowId, tag);
    else if (current && !current.hidden) await applyWindow(tab.windowId, state);
  }
}));

// Si se activa una pestaña de otro workspace (lista de todas las pestañas, deshacer cierre, etc.)
// se cambia a ese workspace.
api.tabs.onActivated.addListener(({ tabId, windowId }) => queue(async () => {
  let tab;
  try { tab = await api.tabs.get(tabId); } catch { return; }
  if (!tab.active || tab.windowId !== windowId || tab.pinned || !(await isNormalWindow(windowId))) return;
  const state = await loadState();
  const tag = await tagOf(tabId);
  if (!hasWs(state, tag)) return;
  await rememberActive(tabId);
  if (tag !== await winWs(windowId, state)) await switchTo(windowId, tag);
}));

// Pestaña arrastrada a otra ventana: si la ventana es nueva (solo esa pestaña) la ventana adopta
// su workspace; si no, la pestaña pasa al workspace de esa ventana.
api.tabs.onAttached.addListener((tabId, { newWindowId }) => queue(async () => {
  if (!(await isNormalWindow(newWindowId))) return;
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
  if ('hidden' in info && !info.hidden) queue(async () => {
    const current = await api.tabs.get(tabId).catch(() => null);
    if (current && !current.hidden) await clearHidden(tabId);
  });
  if (!('pinned' in info) || info.pinned || tab.incognito) return;
  queue(async () => {
    const state = await loadState();
    await setTag(tabId, await winWs(tab.windowId, state));
  });
}, { properties: ['pinned', 'hidden'] });

api.windows.onCreated.addListener(win => queue(async () => {
  if (win.type !== 'normal' || win.incognito) return;
  const state = await loadState();
  await updateBadge(win.id, state, await winWs(win.id, state));
}));

api.menus.onShown.addListener((info, tab) => {
  if (!tab || tab.incognito || !info.contexts.includes('tab')) return;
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
  if (!id.startsWith('wlf-to-') || !tab || tab.incognito) return;
  queue(() => moveTabs(tab, id.slice('wlf-to-'.length)));
});

api.commands.onCommand.addListener((cmd, tab) => queue(async () => {
  const windowId = tab ? tab.windowId : (await api.windows.getLastFocused()).id;
  if (!(await isNormalWindow(windowId))) return;
  if (cmd === 'next-workspace') await step(windowId, 1);
  if (cmd === 'prev-workspace') await step(windowId, -1);
}));

api.runtime.onMessage.addListener((msg, sender) => {
  if (sender?.tab?.incognito) return;
  switch (msg && msg.type) {
    case 'getState': return queue(() => getState(msg.windowId));
    case 'switch': return queue(() => switchTo(msg.windowId, msg.wsId));
    case 'create': return queue(() => msg.fromVisible ? createFromVisible(msg.windowId, msg.name) : createWs(msg.windowId, msg.name));
    case 'setUnload': return queue(async () => { if (![0, 5, 10, 30, 60, -1].includes(msg.min)) return; await api.storage.local.set({ unloadAfterMin: msg.min }); await unloadHidden(); });
    case 'rename': return queue(() => renameWs(msg.wsId, msg.name));
    case 'duplicate': return queue(() => duplicateWs(msg.windowId, msg.wsId));
    case 'setIcon': return queue(() => setIconOf(msg.wsId, msg.icon));
    case 'setColor': return queue(() => setColor(msg.wsId, msg.color));
    case 'palette': return Promise.resolve(PALETTE);
    case 'recolor': return queue(() => recolorWs(msg.wsId));
    case 'move': return queue(() => moveWs(msg.wsId, msg.dir));
    case 'delete': return queue(() => deleteWs(msg.wsId, msg.expectedCount));
    case 'moveTo': return queue(() => moveWsTo(msg.wsId, msg.index));
    case 'closeTabs': return queue(() => closeWsTabs(msg.wsId, msg.expectedCount));
    case 'moveAll': return queue(() => moveAllTabs(msg.wsId, msg.to));
    case 'getUrls': return queue(() => getUrls(msg.wsId));
    case 'export': return queue(() => exportData());
    case 'import': return queue(() => importData(msg.windowId, msg.data, msg.selection, msg.restoreSettings));
    case 'listTabs': return queue(() => listTabs(msg.windowId, msg.query, msg.allWorkspaces));
    case 'openTab': return queue(() => openListedTab(msg.tabId));
    case 'moveTab': return queue(() => moveOneTab(msg.tabId, msg.to));
    case 'undo': return queue(() => restoreDeleted(msg.windowId));
    case 'setAutoBackup': return queue(() => setAutoBackup(msg.enabled));
    case 'getAutoBackups': return queue(async () => (await api.storage.local.get(['autoBackups'])).autoBackups || []);
    case 'clearAutoBackups': return queue(() => api.storage.local.set({autoBackups: [], autoBackupCount: 0}));
  }
  return undefined;
});
