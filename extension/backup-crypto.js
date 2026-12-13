// Password-protected backup envelope. Passwords/keys are never persisted.
(() => {
  'use strict';
  const MARKER = 'Workspaces Lite Fast encrypted backup';
  const ITERATIONS = 600000;
  const MAX = 16 * 1024 * 1024;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const encode = bytes => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s);
  };
  const decode = (s, max) => {
    if (typeof s !== 'string' || s.length > Math.ceil(max / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw Error('Invalid encrypted backup');
    return Uint8Array.from(atob(s), c => c.charCodeAt(0));
  };
  const aad = encoder.encode(MARKER + ':1:AES-256-GCM:PBKDF2-SHA256:600000');
  async function key(password, salt) {
    if (typeof password !== 'string' || !password || password.length > 1024) throw Error('Enter a password');
    const base = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name:'PBKDF2', hash:'SHA-256', salt, iterations:ITERATIONS }, base,
      { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']);
  }
  async function encrypt(data,password) {
    if (password.length < 8) throw Error('Use a password of at least 8 characters');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = encoder.encode(JSON.stringify(data));
    if (plain.length > MAX) throw Error('Backup too large');
    const encrypted = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},await key(password,salt),plain));
    return { app: MARKER, format: 1, kdf: 'PBKDF2-SHA256', iterations: ITERATIONS, cipher: 'AES-256-GCM', salt: encode(salt), iv: encode(iv), data: encode(encrypted) };
  }
  async function decrypt(obj,password) {
    if (!obj || obj.app !== MARKER || obj.format !== 1 || obj.kdf !== 'PBKDF2-SHA256' ||
      obj.iterations !== ITERATIONS || obj.cipher !== 'AES-256-GCM') throw Error('Unsupported encrypted backup');
    const salt = decode(obj.salt,16), iv = decode(obj.iv,12), bytes = decode(obj.data,MAX+16);
    if (salt.length !== 16 || iv.length !== 12 || bytes.length < 16) throw Error('Invalid encrypted backup');
    try {
      const result = await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad},await key(password,salt),bytes);
      return JSON.parse(decoder.decode(result));
    } catch { throw Error('Wrong password or damaged backup'); }
  }
  globalThis.WLFBackupCrypto = { encrypt, decrypt, isEncrypted: obj => obj?.app === MARKER };
})();
