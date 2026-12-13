// Simulación mínima de la API WebExtension de Firefox para probar background.js
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const { makeBrowser, settle } = require('./mock-browser');

(async () => {
  const B = makeBrowser();
  const W = B._newWindow(3);
  const ctx = { browser: B, console, setTimeout, queueMicrotask };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(__dirname + '/../extension/icons.js', 'utf8'), ctx);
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

  // guardar las pestañas visibles como workspace nuevo: COPIA, te quedás donde estabas
  s = await getState();
  const before = s.active;
  const visIds = [...B._tabs.values()].filter(t => !t.hidden && !t.pinned).map(t => t.id).sort();
  for (const t of B._tabs.values()) if (!t.url) t.url = 'https://example.com/' + t.id;
  const total0 = B._tabs.size;
  assert.equal(s.visible, visIds.length);
  await B.runtime.onMessage.fire({ type: 'create', windowId: W, name: 'Lo dejamos acá', fromVisible: true }); await settle(B);
  s = await getState();
  const nuevo = s.workspaces.find(w => w.name === 'Lo dejamos acá');
  assert.equal(s.active, before, 'sigue en el mismo workspace');
  assert.equal(s.counts[before], visIds.length, 'el original no perdió nada');
  assert.equal(s.counts[nuevo.id], visIds.length, 'el nuevo tiene las copias');
  assert.equal(B._tabs.size, total0 + visIds.length);
  assert.deepEqual([...B._tabs.values()].filter(t => !t.hidden && !t.pinned).map(t => t.id).sort(), visIds, 'lo visible no cambió');

  // memoria: con 10 min no se libera enseguida; con "al toque" sí; nunca la activa ni las que suenan
  const copyIds = new Set([...B._tabs.keys()].slice(-visIds.length));
  const hiddenNow = () => [...B._tabs.values()].filter(t => t.hidden && !copyIds.has(t.id));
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

  // íconos: todos tienen uno, y se puede cambiar
  s = await getState();
  assert.ok(s.workspaces.every(w => ctx.WS_ICONS[w.icon]), 'todos con ícono válido');
  await B.runtime.onMessage.fire({ type: 'setIcon', wsId: s.workspaces[0].id, icon: 'film' }); await settle(B);
  await B.runtime.onMessage.fire({ type: 'setIcon', wsId: s.workspaces[0].id, icon: 'nope' }); await settle(B);
  s = await getState();
  assert.equal(s.workspaces[0].icon, 'film');

  // ---- 0.4: reordenar, acciones en bloque, backup ----
  const call = async (m) => { const [r] = await B.runtime.onMessage.fire(m); await settle(B); return r; };
  s = await getState();
  const last = s.workspaces[s.workspaces.length - 1];
  await call({ type: 'moveTo', wsId: last.id, index: 0 });
  s = await getState();
  assert.equal(s.workspaces[0].id, last.id, 'arrastrado al principio');

  // mover todas las pestañas del activo a otro
  const actWs = s.active, other = s.workspaces.find(w => w.id !== actWs).id;
  const nAct = s.totals[actWs], nOther = s.totals[other] || 0;
  await call({ type: 'moveAll', wsId: actWs, to: other });
  s = await getState();
  assert.equal(s.totals[other], nOther + nAct, 'se movieron todas');
  assert.equal(s.active, actWs, 'sigue en el mismo workspace');
  assert.ok([...B._tabs.values()].some(t => !t.hidden && !t.pinned), 'quedó una pestaña visible');
  assert.ok(B._wins.has(W));

  // copiar URLs
  const urls = await call({ type: 'getUrls', wsId: other });
  assert.ok(urls.length >= nAct && urls.every(u => u.startsWith('https://')));

  // cerrar todas las pestañas del workspace activo: queda una nueva vacía, no salta
  for (const t of B._tabs.values()) if (!t.url) t.url = 'https://example.com/' + t.id;
  await call({ type: 'moveAll', wsId: other, to: actWs });
  s = await getState();
  await call({ type: 'closeTabs', wsId: actWs });
  s = await getState();
  assert.equal(s.active, actWs, 'no saltó de workspace');
  assert.equal(s.totals[actWs], 1, 'queda solo la pestaña nueva');
  assert.ok(B._wins.has(W));

  // backup: exportar, importar suma workspaces con sus pestañas (sin cargar)
  const data = await call({ type: 'export' });
  assert.equal(data.workspaces.length, s.workspaces.length);
  assert.ok(data.workspaces.every(w => w.name && w.icon && Array.isArray(w.tabs)));
  const nWs = s.workspaces.length, nTabs = B._tabs.size;
  const totalTabs = data.workspaces.reduce((a, w) => a + w.tabs.length, 0);
  const r = await call({ type: 'import', windowId: W, data: JSON.parse(JSON.stringify(data)) });
  s = await getState();
  assert.equal(r.added, nWs);
  assert.equal(s.workspaces.length, nWs * 2, 'se sumaron, no reemplazaron');
  assert.equal(B._tabs.size, nTabs + totalTabs);
  // archivo inválido
  let threw = false;
  try { await call({ type: 'import', windowId: W, data: { foo: 1 } }); } catch { threw = true; }
  assert.ok(threw, 'invalid backup rejects');

  console.log('OK — todas las pruebas pasaron');
})().catch(e => { console.error('FALLÓ:', e); process.exit(1); });
