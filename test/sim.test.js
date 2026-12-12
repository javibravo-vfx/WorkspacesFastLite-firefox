// Simulación mínima de la API WebExtension de Firefox para probar background.js
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

function ev() { const ls = []; return { addListener: (f) => ls.push(f), fire: (...a) => Promise.all(ls.map(f => f(...a))) }; }

function makeBrowser() {
  let nextTab = 1, nextWin = 100, clock = 1;
  const wins = new Map(); const tabs = new Map();
  const tabVals = new Map(), winVals = new Map(); let store = {};
  const B = {
    _wins: wins, _tabs: tabs,
    storage: { local: {
      get: async (keys) => { const o = {}; for (const k of keys) if (k in store) o[k] = JSON.parse(JSON.stringify(store[k])); return o; },
      set: async (o) => { Object.assign(store, JSON.parse(JSON.stringify(o))); },
    }},
    sessions: {
      getTabValue: async (id, k) => (tabVals.get(id) || {})[k],
      setTabValue: async (id, k, v) => { if (!tabs.has(id)) throw new Error('no tab'); tabVals.set(id, { ...(tabVals.get(id) || {}), [k]: v }); },
      getWindowValue: async (id, k) => (winVals.get(id) || {})[k],
      removeTabValue: async (id, k) => { const o = { ...(tabVals.get(id) || {}) }; delete o[k]; tabVals.set(id, o); },
      setWindowValue: async (id, k, v) => { winVals.set(id, { ...(winVals.get(id) || {}), [k]: v }); },
    },
    windows: {
      get: async (id) => { if (!wins.has(id)) throw new Error('nowin'); return { ...wins.get(id) }; },
      getAll: async () => [...wins.values()].map(w => ({ ...w })),
      getLastFocused: async () => ({ ...[...wins.values()][0] }),
      getCurrent: async () => ({ ...[...wins.values()][0] }),
      onCreated: ev(),
    },
    tabs: {
      query: async (q) => [...tabs.values()].filter(t =>
        (q.windowId == null || t.windowId === q.windowId) && (q.highlighted == null || t.highlighted === q.highlighted)
        && (q.hidden == null || t.hidden === q.hidden) && (q.discarded == null || !!t.discarded === q.discarded))
        .sort((a, b) => a.index - b.index).map(t => ({ ...t })),
      get: async (id) => { if (!tabs.has(id)) throw new Error('notab'); return { ...tabs.get(id) }; },
      create: async ({ windowId, active, url, discarded, title }) => {
        const t = { id: nextTab++, windowId, url, title, discarded: !!discarded, active: false, hidden: false, pinned: false, highlighted: false, lastAccessed: clock++, index: [...tabs.values()].filter(x => x.windowId === windowId).length };
        tabs.set(t.id, t);
        if (active) activate(t.id, false);
        B.tabs.onCreated.fire({ ...t });
        if (active) B.tabs.onActivated.fire({ tabId: t.id, windowId });
        return { ...t };
      },
      update: async (id, { active }) => { if (active) { activate(id, true); } return { ...tabs.get(id) }; },
      show: async (ids) => { for (const id of ids) tabs.get(id).hidden = false; },
      discard: async (ids) => { for (const id of [].concat(ids)) { const t = tabs.get(id); if (t.active) throw new Error('cannot discard active'); t.discarded = true; } },
      hide: async (ids) => { for (const id of ids) { const t = tabs.get(id); if (t.active) throw new Error('cannot hide active tab'); if (!t.pinned) t.hidden = true; } return ids; },
      remove: async (ids) => {
        for (const id of [].concat(ids)) {
          const t = tabs.get(id); tabs.delete(id);
          const rest = [...tabs.values()].filter(x => x.windowId === t.windowId);
          if (!rest.length) { wins.delete(t.windowId); continue; }
          if (t.active) { const n = rest.find(x => !x.hidden) || rest[0]; activate(n.id, true); }
        }
      },
      onCreated: ev(), onActivated: ev(), onAttached: ev(), onUpdated: ev(),
    },
    menus: { removeAll: async () => {}, create: () => {}, update: async () => {}, refresh: () => {}, onShown: ev(), onClicked: ev() },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {}, setBadgeTextColor: async () => {}, setTitle: async () => {} },
    commands: { onCommand: ev() },
    alarms: { create: () => {}, onAlarm: ev() },
    runtime: { onInstalled: ev(), onStartup: ev(), onMessage: ev() },
  };
  function activate(id, fire) {
    const t = tabs.get(id);
    for (const x of tabs.values()) if (x.windowId === t.windowId) x.active = false;
    t.active = true; t.hidden = false; t.discarded = false; t.lastAccessed = clock++;
    if (fire) B.tabs.onActivated.fire({ tabId: id, windowId: t.windowId });
  }
  B._newWindow = (n) => {
    const w = { id: nextWin++, type: 'normal' }; wins.set(w.id, w);
    for (let i = 0; i < n; i++) {
      const t = { id: nextTab++, windowId: w.id, active: i === 0, hidden: false, pinned: false, highlighted: i === 0, lastAccessed: clock++, index: i };
      tabs.set(t.id, t);
    }
    return w.id;
  };
  B._activate = (id) => activate(id, true);
  return B;
}

const sleep = (ms = 5) => new Promise(r => setTimeout(r, ms));
async function settle(B) { for (let i = 0; i < 20; i++) await sleep(2); }

(async () => {
  const B = makeBrowser();
  const W = B._newWindow(3);
  const ctx = { browser: B, console, setTimeout, queueMicrotask };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(__dirname + '/../extension/background.js', 'utf8'), ctx);

  const getState = async () => { const [r] = await B.runtime.onMessage.fire({ type: 'getState', windowId: W }); return r; };

  await B.runtime.onInstalled.fire({}); await settle(B);
  let s = await getState();
  assert.equal(s.workspaces.length, 1);
  assert.equal(s.counts[s.active], 3, 'las 3 pestañas en Principal');
  const principal = s.active;

  // crear workspace B → pestaña nueva, las 3 originales ocultas
  await B.runtime.onMessage.fire({ type: 'create', windowId: W, name: 'Barreda' }); await settle(B);
  s = await getState();
  const wsB = s.workspaces[1].id;
  assert.equal(s.active, wsB);
  let all = [...B._tabs.values()];
  assert.equal(all.filter(t => !t.hidden).length, 1, 'solo 1 visible en Barreda');
  assert.equal(all.filter(t => t.hidden).length, 3);
  const tB = all.find(t => !t.hidden);
  assert.ok(tB.active);

  // abrir otra pestaña en B
  await B.tabs.create({ windowId: W, active: true }); await settle(B);
  s = await getState();
  assert.equal(s.counts[wsB], 2);
  assert.equal(s.counts[principal], 3);

  // volver a Principal
  await B.runtime.onMessage.fire({ type: 'switch', windowId: W, wsId: principal }); await settle(B);
  all = [...B._tabs.values()];
  assert.equal(all.filter(t => !t.hidden).length, 3);
  assert.ok(all.find(t => t.active).id <= 3, 'activa una de Principal');

  // activar una pestaña oculta de B (lista de todas las pestañas) → cambia a B
  B._activate(tB.id); await settle(B);
  s = await getState();
  assert.equal(s.active, wsB, 'cambió solo a Barreda');
  all = [...B._tabs.values()];
  assert.equal(all.filter(t => !t.hidden).length, 2);

  // atajo siguiente → Principal (ciclo)
  await B.commands.onCommand.fire('next-workspace', { windowId: W }); await settle(B);
  s = await getState(); assert.equal(s.active, principal);

  // pinned visible en todos
  const p = [...B._tabs.values()].find(t => t.id === 2); p.pinned = true;
  await B.runtime.onMessage.fire({ type: 'switch', windowId: W, wsId: wsB }); await settle(B);
  assert.equal(B._tabs.get(2).hidden, false, 'pinned sigue visible');

  // mover pestaña activa de B a Principal via menú
  const act = [...B._tabs.values()].find(t => t.active);
  await B.menus.onClicked.fire({ menuItemId: 'wlf-to-' + principal }, { ...act }); await settle(B);
  s = await getState();
  assert.equal(s.active, wsB);
  assert.equal(B._tabs.get(act.id).hidden, true, 'pestaña movida queda oculta');
  assert.equal(s.counts[wsB], 1);

  // borrar B estando parado en B → pasa a Principal, se cierran sus pestañas
  await B.runtime.onMessage.fire({ type: 'delete', wsId: wsB }); await settle(B);
  s = await getState();
  assert.equal(s.workspaces.length, 1);
  assert.equal(s.active, principal);
  all = [...B._tabs.values()];
  assert.ok(all.every(t => !t.hidden), 'todo visible');
  assert.ok(all.some(t => t.active));
  assert.ok(B._wins.has(W), 'ventana sigue abierta');

  // workspace vacío + pinned → crea pestaña propia
  await B.runtime.onMessage.fire({ type: 'create', windowId: W, name: 'Vacío' }); await settle(B);
  all = [...B._tabs.values()];
  const visibleNonPinned = all.filter(t => !t.hidden && !t.pinned);
  assert.equal(visibleNonPinned.length, 1);

  // renombrar / recolor / mover orden
  s = await getState();
  await B.runtime.onMessage.fire({ type: 'rename', wsId: s.workspaces[1].id, name: 'El círculo' }); await settle(B);
  await B.runtime.onMessage.fire({ type: 'move', wsId: s.workspaces[1].id, dir: -1 }); await settle(B);
  s = await getState();
  assert.equal(s.workspaces[0].name, 'El círculo');

  // reinicio: Firefox vuelve a mostrar todo, onStartup reaplica
  for (const t of B._tabs.values()) t.hidden = false;
  await B.runtime.onStartup.fire(); await settle(B);
  s = await getState();
  all = [...B._tabs.values()];
  const shown = all.filter(t => !t.hidden && !t.pinned);
  assert.equal(shown.length, s.counts[s.active], 'tras reinicio solo se ve el activo');

  // crear workspace con las pestañas visibles: se mueven al nuevo y queda activo
  s = await getState();
  const before = s.active;
  const visIds = [...B._tabs.values()].filter(t => !t.hidden && !t.pinned).map(t => t.id).sort();
  assert.equal(s.visible, visIds.length);
  await B.runtime.onMessage.fire({ type: 'create', windowId: W, name: 'Lo dejamos acá', fromVisible: true }); await settle(B);
  s = await getState();
  const nuevo = s.workspaces.find(w => w.name === 'Lo dejamos acá');
  assert.equal(s.active, nuevo.id);
  assert.equal(s.counts[nuevo.id], visIds.length, 'se llevó las visibles');
  assert.ok(!s.counts[before], 'el anterior quedó vacío');
  assert.deepEqual([...B._tabs.values()].filter(t => !t.hidden && !t.pinned).map(t => t.id).sort(), visIds, 'no se abrió nada nuevo');

  // memoria: con 10 min no se libera enseguida; con "al toque" sí; nunca la activa ni las que suenan
  const hiddenNow = () => [...B._tabs.values()].filter(t => t.hidden);
  await B.alarms.onAlarm.fire({ name: 'wlf-unload' }); await settle(B);
  assert.ok(hiddenNow().every(t => !t.discarded), 'a los 10 min: todavía en memoria');
  const h = hiddenNow(); assert.ok(h.length >= 2);
  h[0].audible = true;
  await B.runtime.onMessage.fire({ type: 'setUnload', min: 0 }); await settle(B);
  assert.ok(!B._tabs.get(h[0].id).discarded, 'la que suena no se libera');
  assert.ok(hiddenNow().filter(t => t.id !== h[0].id).every(t => t.discarded), 'ocultas liberadas');
  assert.ok([...B._tabs.values()].filter(t => !t.hidden).every(t => !t.discarded), 'visibles intactas');
  // al volver a un workspace liberado: se muestran, la activa carga
  const otro = s.workspaces.find(w => w.id !== s.active && s.totals[w.id]);
  await B.runtime.onMessage.fire({ type: 'switch', windowId: W, wsId: otro.id }); await settle(B);
  const act2 = [...B._tabs.values()].find(t => t.active);
  assert.ok(!act2.discarded && !act2.hidden, 'la activa del workspace cargó');

  // duplicar: copia las pestañas (descargadas, ocultas), no cambia de workspace
  for (const t of B._tabs.values()) if (!t.url) t.url = 'https://example.com/' + t.id;
  s = await getState();
  const actNow = s.active, nSrc = s.totals[actNow];
  const tabsBefore = B._tabs.size;
  await B.runtime.onMessage.fire({ type: 'duplicate', windowId: W, wsId: actNow }); await settle(B);
  s = await getState();
  const iSrc = s.workspaces.findIndex(w => w.id === actNow);
  const dup = s.workspaces[iSrc + 1];
  assert.ok(dup.name.endsWith(' copy'), 'nombre copy, justo debajo');
  assert.equal(s.active, actNow, 'sigue en el mismo workspace');
  assert.equal(s.totals[dup.id], nSrc, 'misma cantidad de pestañas');
  assert.equal(B._tabs.size, tabsBefore + nSrc);
  const copies = [...B._tabs.values()].slice(-nSrc);
  assert.ok(copies.every(t => t.hidden && t.discarded), 'copias ocultas y sin cargar');

  console.log('OK — todas las pruebas pasaron');
})().catch(e => { console.error('FALLÓ:', e); process.exit(1); });
