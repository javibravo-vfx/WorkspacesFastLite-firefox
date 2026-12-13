const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../extension/backup-crypto.js');
const cryptoBackup=globalThis.WLFBackupCrypto;
test('AES-GCM password export roundtrip, fresh salt/IV, wrong password and tampering rejected',async()=>{
  const original={app:'Workspaces Lite Fast',workspaces:[{name:'Private',tabs:[{url:'https://bank.example/'}]}]};
  const password='long test password';
  const a=await cryptoBackup.encrypt(original,password), b=await cryptoBackup.encrypt(original,password);
  assert.notEqual(a.salt,b.salt);assert.notEqual(a.iv,b.iv);
  assert.ok(!JSON.stringify(a).includes('bank.example'));
  assert.deepEqual(await cryptoBackup.decrypt(a,password),original);
  await assert.rejects(cryptoBackup.decrypt(a,'wrong password'));
  const bytes=Buffer.from(a.data,'base64');bytes[0]^=1;
  await assert.rejects(cryptoBackup.decrypt({...a,data:bytes.toString('base64')},password));
  await assert.rejects(cryptoBackup.decrypt({...a,iterations:1},password));
  await assert.rejects(cryptoBackup.encrypt(original,'short'));
});
