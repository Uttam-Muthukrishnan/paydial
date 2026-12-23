/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   The safe on this device: tax details, invoices, spending, bank statements and payslips are kept encrypted (AES-256-GCM).
   Each box has its own random key. Normally the browser keeps it in a form no script can read out or copy.
   A box can also get a password: then the key itself is encrypted with it (PBKDF2, 600,000 rounds) and is nowhere on the
   device in readable form. Without the password nobody can open that box, Verdiento included. As a shortcut the key can
   also be kept under a passkey (WebAuthn PRF): the device's security chip gives out what is needed only after a
   fingerprint, face or device PIN, so this isn't a mere yes or no that a script could fake.
   A backup is a file encrypted the same way, with a password of its own.
   Nothing here is ever sent anywhere. */
(function () {
  "use strict";
  const ROUNDS = 600000, enc = new TextEncoder(), dec = new TextDecoder();
  const works = !!(window.indexedDB && window.crypto && crypto.subtle);
  const random = (n) => crypto.getRandomValues(new Uint8Array(n));
  const done = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });

  function database(name) {
    return new Promise((ok, no) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore("keys"); r.result.createObjectStore("data"); };
      r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
      r.onerror = () => no(r.error); r.onblocked = () => no(new Error("blocked"));
    });
  }
  const aes = (raw, extractable, use = ["encrypt", "decrypt"]) => crypto.subtle.importKey("raw", raw, "AES-GCM", extractable, use);
  async function fromPassword(pass, salt, rounds) {
    const base = await crypto.subtle.importKey("raw", enc.encode(pass.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }

  /* The passkey's own secret. It never leaves the security chip as such; each site and salt gets a different one. */
  const canPasskey = async () => { try { return !!(window.isSecureContext && window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; } };
  async function fromPasskey(cred, salt) {
    const got = await navigator.credentials.get({ publicKey: { challenge: random(32), timeout: 60000, userVerification: "required", allowCredentials: [{ type: "public-key", id: cred, transports: ["internal"] }], extensions: { prf: { eval: { first: salt } } } } });
    const r = got && got.getClientExtensionResults().prf, bytes = r && r.results && r.results.first; if (!bytes) throw new Error("noprf");
    const base = await crypto.subtle.importKey("raw", bytes, "HKDF", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: enc.encode("verdiento money") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }

  /* A backup file: nobody can read it without its password, wherever it is kept. */
  const b64 = (b) => { let s = ""; new Uint8Array(b).forEach((x) => { s += String.fromCharCode(x); }); return btoa(s); }, unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const FILE = "verdiento-backup-1";
  async function pack(pass, value) {
    const salt = random(16), iv = random(12), ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(FILE) }, await fromPassword(pass, salt, ROUNDS), enc.encode(JSON.stringify(value)));
    return JSON.stringify({ file: FILE, kdf: "PBKDF2-SHA256", rounds: ROUNDS, cipher: "AES-256-GCM", salt: b64(salt), iv: b64(iv), data: b64(ct) });
  }
  /** Throws "file" if it isn't a backup, "password" if the password is wrong or the file was changed. */
  async function unpack(pass, text) {
    let f, salt, iv, data; try { f = JSON.parse(text); salt = unb64(f.salt); iv = unb64(f.iv); data = unb64(f.data); } catch { throw new Error("file"); }
    if (f.file !== FILE || !(f.rounds >= 100000 && f.rounds <= 5000000)) throw new Error("file");
    try { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: enc.encode(FILE) }, await fromPassword(pass, salt, f.rounds), data))); } catch { throw new Error("password"); }
  }

  /** One box, for one person and one purpose. `ns` keeps the app, its preview and Punchcard apart. */
  function box(ns, uid, purpose) {
    const id = `${uid}|${purpose}`, news = "BroadcastChannel" in window ? new BroadcastChannel(`${ns}-vault`) : null, hear = new Set();
    let db = null, key = null, info = null, line = Promise.resolve(), shut = false;
    // One after the other, so an older state can never overwrite a newer one.
    const next = (fn) => { const p = line.then(fn); line = p.catch(() => {}); return p; };
    const table = (name, mode = "readonly") => db.transaction(name, mode).objectStore(name);
    // The name is part of the seal: a record can't be passed off as another one.
    const seal = async (k, name, value) => { const iv = random(12); return { iv, ct: await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(`${id}|${name}`) }, k, enc.encode(JSON.stringify(value))) }; };
    const unseal = async (k, name, r) => JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: r.iv, additionalData: enc.encode(`${id}|${name}`) }, k, r.ct)));
    const need = () => { if (shut) throw new Error("closed"); if (!key) throw new Error("locked"); };
    const tell = (msg) => { if (news) news.postMessage({ id, ...msg }); };
    if (news) news.onmessage = (e) => { if (e.data && e.data.id === id && !shut) hear.forEach((f) => f(e.data)); };

    /** "open", or "locked" when it needs its password first. */
    async function open() {
      if (!works) throw new Error("unavailable");
      if (!db) db = await database(`${ns}-vault`);
      info = await done(table("keys").get(id));
      if (!info) {
        const fresh = { key: await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) };
        // Two windows can open for the first time together: only the first key counts.
        await new Promise((ok, no) => { const t = db.transaction("keys", "readwrite"); t.objectStore("keys").add(fresh, id).onerror = (e) => { e.preventDefault(); e.stopPropagation(); }; t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error); });
        info = await done(table("keys").get(id));
      }
      if (info.key) key = info.key;
      return key ? "open" : "locked";
    }
    async function names() { return (await done(table("data").getAllKeys(IDBKeyRange.bound(`${id}|`, `${id}|\uffff`)))).map((k) => k.slice(id.length + 1)); }
    // A new key for everything in the box, in one step: either all of it is changed, or nothing.
    async function rekey(record, k) {
      const all = []; for (const n of await names()) all.push([n, await seal(k, n, await unseal(key, n, await done(table("data").get(`${id}|${n}`))))]);
      await new Promise((ok, no) => { const t = db.transaction(["keys", "data"], "readwrite"); t.objectStore("keys").put(record, id); all.forEach(([n, r]) => t.objectStore("data").put(r, `${id}|${n}`)); t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error); });
      info = record; key = k; tell({ rekeyed: true });
    }
    return {
      open,
      state: () => (key ? "open" : "locked"),
      hasPassword: () => !!(info && info.wrapped),
      read: (name) => next(async () => { need(); const r = await done(table("data").get(`${id}|${name}`)); return r ? unseal(key, name, r) : null; }),
      write: (name, value) => next(async () => { need(); const r = await seal(key, name, value); await new Promise((ok, no) => { const t = db.transaction("data", "readwrite"); t.objectStore("data").put(r, `${id}|${name}`); t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error); }); tell({ name }); }),
      remove: (name) => next(async () => { need(); await done(table("data", "readwrite").delete(`${id}|${name}`)); tell({ name }); }),
      async unlock(pass) {
        const k = await fromPassword(pass, info.salt, info.rounds);
        let raw; try { raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: info.iv, additionalData: enc.encode(id) }, k, info.wrapped); } catch { return false; }
        key = await aes(raw, false); return true;
      },
      lock() { if (info && info.wrapped) key = null; return !key; },
      hasPasskey: () => !!(info && info.passkey),
      /** Fingerprint, face or device PIN instead of the password. Needs the password once more, because only that opens the key itself. */
      addPasskey: (pass) => next(async () => {
        need(); let raw; try { raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: info.iv, additionalData: enc.encode(id) }, await fromPassword(pass, info.salt, info.rounds), info.wrapped); } catch { throw new Error("password"); }
        const salt = random(32), made = await navigator.credentials.create({ publicKey: { rp: { name: "Verdiento" }, user: { id: random(16), name: "Verdiento", displayName: "Verdiento" }, challenge: random(32), timeout: 60000, attestation: "none", pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, extensions: { prf: {} } } });
        const prf = made.getClientExtensionResults().prf; if (!prf || prf.enabled === false) throw new Error("noprf");
        const k = await fromPasskey(made.rawId, salt), iv = random(12), ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(id + "|passkey") }, k, raw); new Uint8Array(raw).fill(0);
        const record = { ...info, passkey: { cred: made.rawId, salt, iv, ct } }; await done(table("keys", "readwrite").put(record, id)); info = record;
      }),
      async unlockPasskey() {
        const p = info.passkey, k = await fromPasskey(p.cred, p.salt); key = await aes(await crypto.subtle.decrypt({ name: "AES-GCM", iv: p.iv, additionalData: enc.encode(id + "|passkey") }, k, p.ct), false); return true;
      },
      dropPasskey: () => next(async () => { need(); const { passkey, ...record } = info; await done(table("keys", "readwrite").put(record, id)); info = record; }),
      setPassword: (pass) => next(async () => {
        need(); const raw = random(32), salt = random(16), iv = random(12);
        const wrapped = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(id) }, await fromPassword(pass, salt, ROUNDS), raw);
        await rekey({ wrapped, salt, iv, rounds: ROUNDS }, await aes(raw, false)); raw.fill(0);
      }),
      dropPassword: () => next(async () => { need(); const k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]); await rekey({ key: k }, k); }),
      /** Everything in the box and its key. */
      destroy: () => next(async () => {
        if (!db) db = await database(`${ns}-vault`);
        await new Promise((ok, no) => { const t = db.transaction(["keys", "data"], "readwrite"); t.objectStore("keys").delete(id); t.objectStore("data").delete(IDBKeyRange.bound(`${id}|`, `${id}|\uffff`)); t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error); });
        key = null; info = null; tell({ gone: true });
      }),
      onchange: (f) => hear.add(f),
      // What was asked for before is still done.
      close() { hear.clear(); return next(async () => { shut = true; key = null; if (news) news.close(); if (db) db.close(); db = null; }); },
    };
  }

  /** The same for the demo: only in this tab's memory. */
  function pretend(start = {}) {
    const m = new Map(Object.entries(start)), copy = (x) => JSON.parse(JSON.stringify(x));
    return { open: async () => "open", state: () => "open", hasPassword: () => false, hasPasskey: () => false, read: async (n) => (m.has(n) ? copy(m.get(n)) : null), write: async (n, v) => { m.set(n, copy(v)); }, remove: async (n) => { m.delete(n); },
      unlock: async () => true, lock: () => false, setPassword: async () => { throw new Error("demo"); }, dropPassword: async () => {}, destroy: async () => { m.clear(); }, onchange() {}, close() {} };
  }
  window.PaydialVault = { works, box, pretend, canPasskey, pack, unpack };
})();
