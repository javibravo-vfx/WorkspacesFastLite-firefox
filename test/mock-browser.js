function ev() { const ls = []; return { addListener: (f) => ls.push(f), fire: (...a) => Promise.all(ls.map(f => f(...a))) }; }

function makeBrowser() {
  let nextTab = 1, nextWin = 100, clock = 1;
  const wins = new Map(); const tabs = new Map();
  const tabVals = new Map(), winVals = new Map(); let store = {}; const alarms = new Map(); const sessionStore = {};
  const B = {
    _wins: wins, _tabs: tabs,
    storage: { local: {
      get: async (keys) => { const o = {}; for (const k of keys) if (k in store) o[k] = JSON.parse(JSON.stringify(store[k])); return o; },
      set: async (o) => { Object.assign(store, JSON.parse(JSON.stringify(o))); },
    }, session: { get: async keys => Object.fromEntries(keys.map(k=>[k,sessionStore[k]])), set: async o => Object.assign(sessionStore,o), remove: async k => delete sessionStore[k] }},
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
      update: async id => ({...wins.get(id)}),
      onCreated: ev(),
    },
    tabs: {
      query: async (q) => [...tabs.values()].filter(t =>
        (q.windowId == null || t.windowId === q.windowId) && (q.highlighted == null || t.highlighted === q.highlighted)
        && (q.hidden == null || t.hidden === q.hidden) && (q.discarded == null || !!t.discarded === q.discarded))
        .sort((a, b) => a.index - b.index).map(t => ({ ...t })),
      get: async (id) => { if (!tabs.has(id)) throw new Error('notab'); return { ...tabs.get(id) }; },
      create: async ({ windowId, active, url, discarded, title, cookieStoreId = 'firefox-default' }) => {
        const t = { id: nextTab++, windowId, url, title, cookieStoreId, discarded: !!discarded, active: false, hidden: false, pinned: false, highlighted: false, lastAccessed: clock++, index: [...tabs.values()].filter(x => x.windowId === windowId).length };
        tabs.set(t.id, t);
        if (active) activate(t.id, false);
        B.tabs.onCreated.fire({ ...t });
        if (active) B.tabs.onActivated.fire({ tabId: t.id, windowId });
        return { ...t };
      },
      update: async (id, { active }) => { if (active) { activate(id, true); } return { ...tabs.get(id) }; },
      show: async (ids) => { for (const id of [].concat(ids)) tabs.get(id).hidden = false; },
      discard: async (ids) => { for (const id of [].concat(ids)) { const t = tabs.get(id); if (t.active) throw new Error('cannot discard active'); t.discarded = true; } },
      hide: async (ids) => { for (const id of [].concat(ids)) { const t = tabs.get(id); if (t.active) throw new Error('cannot hide active tab'); if (!t.pinned && !t.sharingState?.screen && !t.sharingState?.camera && !t.sharingState?.microphone) t.hidden = true; } return [].concat(ids).filter(id=>tabs.get(id).hidden); },
      remove: async (ids) => {
        for (const id of [].concat(ids)) {
          const t = tabs.get(id); tabs.delete(id); B.tabs.onRemoved.fire(id, {windowId: t.windowId});
          const rest = [...tabs.values()].filter(x => x.windowId === t.windowId);
          if (!rest.length) { wins.delete(t.windowId); continue; }
          if (t.active) { const n = rest.find(x => !x.hidden) || rest[0]; activate(n.id, true); }
        }
      },
      onCreated: ev(), onActivated: ev(), onAttached: ev(), onUpdated: ev(), onRemoved: ev(),
    },
    menus: { removeAll: async () => {}, create: () => {}, update: async () => {}, refresh: () => {}, onShown: ev(), onClicked: ev() },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {}, setBadgeTextColor: async () => {}, setTitle: async () => {} },
    commands: { onCommand: ev() },
    alarms: { create: (name,props) => alarms.set(name,{name, scheduledTime: props.when || Date.now()+props.periodInMinutes*60000}), clear: async name=>alarms.delete(name), get: async name=>alarms.get(name), onAlarm: ev() },
    _identities: [],
    contextualIdentities: { query: async ()=>B._identities.map(x=>({...x})) },
    runtime: { getURL: path=>'moz-extension://wlf/'+path, onInstalled: ev(), onStartup: ev(), onMessage: ev(), getManifest: () => ({ version: 'test' }) },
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


module.exports = { makeBrowser, settle };
