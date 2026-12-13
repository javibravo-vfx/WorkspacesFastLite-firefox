const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { makeBrowser, settle } = require('./mock-browser');

async function setup(n=3) {
  const B=makeBrowser(), W=B._newWindow(n);
  const ctx={browser:B,console,setTimeout,queueMicrotask};ctx.globalThis=ctx;vm.createContext(ctx);
  for(const f of ['icons','background']) vm.runInContext(fs.readFileSync(__dirname+'/../extension/'+f+'.js','utf8'),ctx);
  const msg=async (type,props={})=>(await B.runtime.onMessage.fire({type,windowId:W,...props}))[0];
  await B.runtime.onInstalled.fire({});
  return {B,W,msg,ctx};
}
async function mk(msg,name) {await msg('create',{name});return (await msg('getState')).active;}
const activeTab = (B,W) => [...B._tabs.values()].find(t=>t.windowId===W && t.active);
const tabsOf = async (B,id) => {
  const all=[...B._tabs.values()];const out=[];
  for(const t of all)if(!t.pinned && await B.sessions.getTabValue(t.id,'ws')===id)out.push(t);
  return out;
};

test('three rapid workspace requests do not replay stale activation events',async()=>{
  const {B,msg}=await setup();
  const A=(await msg('getState')).active, BId=await mk(msg,'B'), C=await mk(msg,'C');
  let count=0;const orig=B.tabs.update;
  B.tabs.update=async(...args)=>{assert.ok(++count<=3,'unexpected activation loop');return orig(...args);};
  await Promise.all([msg('switch',{wsId:A}),msg('switch',{wsId:BId}),msg('switch',{wsId:C})]);
  await settle();assert.equal((await msg('getState')).active,C);assert.equal(count,3);
});

test('popup tag cache warms once; export scans tabs once; other windows remain intact',async()=>{
  const {B,W,msg}=await setup(1000);
  const A=(await msg('getState')).active;
  const W2=B._newWindow(4);await B.windows.onCreated.fire(B._wins.get(W2));
  for(const t of B._tabs.values())if(t.windowId===W2)await B.tabs.onCreated.fire(t);
  const BId=await mk(msg,'B');
  let reads=0,queries=0;const get=B.sessions.getTabValue,q=B.tabs.query;
  B.sessions.getTabValue=async(...args)=>{if(args[1]==='ws')reads++;return get(...args);};
  B.tabs.query=async(...args)=>{queries++;return q(...args);};
  const s=await msg('getState');assert.equal(s.totals[A],1004);assert.equal(reads,0);assert.equal(queries,1);
  queries=reads=0;await msg('export');assert.equal(queries,1);assert.equal(reads,0);
  const before=[...B._tabs.values()].filter(t=>t.windowId===W2).length;
  await msg('moveAll',{wsId:BId,to:A});assert.equal([...B._tabs.values()].filter(t=>t.windowId===W2).length,before);
  assert.equal((await msg('getState',{windowId:W2})).active,A);
});

test('only tabs hidden by WLF are unloaded; never clears the alarm',async()=>{
  const {B,W,msg}=await setup();
  const A=(await msg('getState')).active;
  B._tabs.get(2).sharingState={screen:'Screen'};
  await mk(msg,'B');
  const hidden=B._tabs.get(1);assert.equal(hidden.hidden,true);
  const ext=await B.tabs.create({windowId:W,active:false,url:'https://example.com/'});
  await settle();B._tabs.get(ext.id).hidden=true; // external feature, no ownership marker
  B._tabs.get(3).autoDiscardable=false;
  await msg('setUnload',{min:0});
  assert.equal(hidden.discarded,true);
  assert.equal(!!B._tabs.get(2).discarded,false);
  assert.equal(!!B._tabs.get(3).discarded,false);
  assert.equal(!!B._tabs.get(ext.id).discarded,false);
  assert.equal(await B.sessions.getTabValue(2,'wlfHiddenAt'),undefined);
  await msg('setUnload',{min:-1});
  assert.equal(await B.alarms.get('wlf-unload'),undefined);
  await msg('switch',{wsId:A});
  assert.equal(activeTab(B,W).hidden,false);
});

test('duplication, backup and selective import preserve Container identities',async()=>{
  const {B,msg}=await setup();
  B._identities=[{name:'Bank',cookieStoreId:'firefox-container-7'},{name:'Work',cookieStoreId:'firefox-container-8'}];
  B._tabs.get(1).cookieStoreId='firefox-container-7';B._tabs.get(2).cookieStoreId='firefox-container-8';
  B._tabs.get(1).url='https://bank.example/';B._tabs.get(2).url='https://work.example/';
  const A=(await msg('getState')).active;
  const duplicated=await msg('duplicate',{wsId:A});
  assert.equal(duplicated.added,3);
  const copies=await tabsOf(B,duplicated.id);
  assert.ok(copies.some(t=>t.cookieStoreId==='firefox-container-7'));
  const data=JSON.parse(JSON.stringify(await msg('export')));
  assert.equal(data.workspaces[0].tabs[0].container.name,'Bank');
  B._identities=[{name:'Bank',cookieStoreId:'firefox-container-20'}]; // different profile
  const r=await msg('import',{data,selection:[0]});
  assert.equal(r.added,1);assert.equal(r.tabs,2);assert.equal(r.skipped,1);
  const imported=(await msg('getState')).workspaces.at(-1);
  const restored=await tabsOf(B,imported.id);
  assert.ok(restored.some(t=>t.cookieStoreId==='firefox-container-20'));
  assert.ok(!restored.some(t=>t.url==='https://work.example/'));
  assert.equal(B._tabs.get(2).cookieStoreId,'firefox-container-8');
});

test('search and move a tab across workspaces without recreating it; undo restores last delete',async()=>{
  const {B,W,msg}=await setup();
  B._tabs.get(1).url='https://bank.example/';B._tabs.get(1).title='Bank account';
  B._tabs.get(1).cookieStoreId='firefox-container-7';
  B._identities=[{name:'Bank',cookieStoreId:'firefox-container-7'}];
  const A=(await msg('getState')).active, BId=await mk(msg,'B');
  const search=await msg('listTabs',{query:'bank account'});
  assert.equal(search[0].id,1);
  await msg('moveTab',{tabId:1,to:BId});
  assert.equal(await B.sessions.getTabValue(1,'ws'),BId);
  assert.equal(B._tabs.get(1).cookieStoreId,'firefox-container-7');
  await msg('openTab',{tabId:1});assert.equal(activeTab(B,W).id,1);
  await assert.rejects(msg('delete',{wsId:BId,expectedCount:99}));
  assert.ok(B._tabs.has(1));
  await msg('delete',{wsId:BId,expectedCount:2});
  assert.equal((await msg('getState')).canUndo,true);
  const undo=await msg('undo');
  assert.equal(undo.added,1);assert.equal(undo.tabs,2);
  assert.equal((await msg('getState')).canUndo,false);
  assert.ok([...B._tabs.values()].some(t=>t.url==='https://bank.example/' && t.cookieStoreId==='firefox-container-7'));
  assert.equal((await msg('getState')).active,A);
});

test('opt-in daily automatic backups retain three, can be disabled and cleared',async()=>{
  const {B,msg}=await setup();
  assert.equal((await msg('getAutoBackups')).length,0);
  await msg('setAutoBackup',{enabled:true});
  assert.equal((await msg('getAutoBackups')).length,1);
  for(let i=0;i<5;i++)await B.alarms.onAlarm.fire({name:'wlf-backup'});
  await settle();assert.equal((await msg('getAutoBackups')).length,3);
  await msg('setAutoBackup',{enabled:false});
  assert.equal(await B.alarms.get('wlf-backup'),undefined);
  await msg('clearAutoBackups');assert.equal((await msg('getAutoBackups')).length,0);
});

test('returning to a workspace restores its last active unpinned tab', async()=>{
  const {B,W,msg}=await setup();
  const A=(await msg('getState')).active;
  B._activate(3);await settle();
  const BId=await mk(msg,'B');
  B._tabs.get(2).pinned=true; B._tabs.get(2).hidden=false;
  B._activate(2);await settle();
  await msg('switch',{wsId:A});await settle();
  assert.equal(activeTab(B,W).id,3);
  await msg('switch',{wsId:BId});
  assert.notEqual(activeTab(B,W).id,3);
});
