const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../extension');

test('both UI entry points declare all referenced IDs and load the backup crypto module first',()=>{
  const script=fs.readFileSync(path.join(root,'popup.js'),'utf8');
  const ids=[...script.matchAll(/getElementById\('([^']+)'\)/g)].map(m=>m[1]);
  for(const file of ['popup.html','sidebar.html']){
    const html=fs.readFileSync(path.join(root,file),'utf8');
    for(const id of ids) assert.ok(html.includes('id="'+id+'"'),file+' missing '+id);
    for(const [,src] of html.matchAll(/<script src="([^"]+)"/g)) assert.ok(fs.existsSync(path.join(root,src)));
    assert.ok(html.indexOf('src="backup-crypto.js"')<html.indexOf('src="popup.js"'));
  }
});
