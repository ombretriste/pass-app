'use strict';

// La caja de claves: cifrado, copia en el dispositivo y sincronización.
//
//   clave maestra --PBKDF2 (600.000 vueltas, sal = usuario)--> secreto --HKDF--> auth  (identifica ante el servidor)
//                                                                          └--> clave AES-GCM (no sale del dispositivo)
//
// En localStorage y en el servidor solo hay el bloque cifrado. La clave maestra, `auth` y la clave de
// cifrado viven en memoria y desaparecen al bloquear.
//
// Face ID / Touch ID (opcional, por dispositivo): una llave de acceso del sistema da, solo tras reconocer al dueño,
// un valor secreto (extensión PRF de WebAuthn) con el que se cifra aquí el «secreto» de arriba. Sin esa huella o
// cara, lo guardado no sirve; al servidor no llega nada de esto.
const Vault = (() => {
  const API = 'api/vault';
  const LOCAL_KEY = 'passctrl:vault'; // { v, name, rev, dirty, blob }
  const FACE_KEY = 'passctrl:face';   // { v, name, id, salt, blob }
  const PBKDF2_ITERATIONS = 600000;
  const TOMBSTONE_MS = 365 * 864e5;   // cuánto se recuerda un borrado, para que llegue a los demás dispositivos
  const utf8 = new TextEncoder();

  let ses = null; // sesión abierta; null = bloqueada
  // Sube al abrir otra sesión o quitar la cuenta: lo que quede en marcha de la anterior ya no escribe aquí.
  // Bloquear no la sube, para que termine de guardarse un cambio hecho justo antes.
  let epoch = 0;
  let lastSaving = Promise.resolve();
  let onChange = () => {};
  const status = { state: 'idle', error: '' }; // idle | sync | offline | error

  // ---------- Cifrado ----------

  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const toB64 = (buf) => {
    const bytes = new Uint8Array(buf);
    let str = '';
    for (let i = 0; i < bytes.length; i += 0x8000) str += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(str);
  };
  const fromB64 = (str) => Uint8Array.from(atob(str), (ch) => ch.charCodeAt(0));
  const cleanName = (name) => name.normalize('NFKC').trim().toLowerCase();

  async function stretch(username, password) {
    const name = cleanName(username);
    const base = await crypto.subtle.importKey('raw', utf8.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
    const secret = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: utf8.encode(`passctrl:v1:${name}`), iterations: PBKDF2_ITERATIONS }, base, 256));
    return { name, secret };
  }
  async function keysFrom({ name, secret }) {
    const root = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits', 'deriveKey']);
    const hkdf = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: utf8.encode(info) });
    const [user, auth, key] = await Promise.all([
      crypto.subtle.digest('SHA-256', utf8.encode(`passctrl-user:${name}`)),
      crypto.subtle.deriveBits(hkdf('passctrl-auth'), root, 256),
      crypto.subtle.deriveKey(hkdf('passctrl-enc'), root, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    ]);
    return { name, secret, user: hex(user), auth: hex(auth), key };
  }
  const derive = async (username, password) => keysFrom(await stretch(username, password));

  const aad = (s) => utf8.encode(`passctrl:v1:${s.user}`); // ata el bloque a su cuenta
  async function seal(s, items) {
    const plain = utf8.encode(JSON.stringify({ v: 1, items }));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(s) }, s.key, plain);
    return `${toB64(iv)}.${toB64(ct)}`;
  }
  async function open(s, blob) {
    const [iv, ct] = blob.split('.');
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv), additionalData: aad(s) }, s.key, fromB64(ct));
    return JSON.parse(new TextDecoder().decode(plain)).items;
  }

  // ---------- Mezcla de dos copias ----------
  // De cada entrada queda la versión más reciente; un borrado es una entrada { id, upd, del: true }.

  const canon = (it) => JSON.stringify(it, Object.keys(it).concat(Object.keys(it.x || {})).sort());
  const fingerprint = (items) => items.map(canon).sort().join('\n');
  function merge(mine, theirs) {
    const byId = new Map(mine.map((it) => [it.id, it]));
    for (const it of theirs) {
      const have = byId.get(it.id);
      if (!have || it.upd > have.upd || (it.upd === have.upd && canon(it) > canon(have))) byId.set(it.id, it);
    }
    return [...byId.values()];
  }

  // ---------- Copia en el dispositivo ----------

  function readLocal() {
    try {
      const rec = JSON.parse(localStorage.getItem(LOCAL_KEY));
      return rec && rec.v === 1 && rec.name && rec.blob ? rec : null;
    } catch (_) { return null; }
  }
  // Los guardados van en fila, para que uno antiguo no termine después de uno nuevo.
  function persist(s) {
    const run = async () => {
      const { rev, dirty, items } = s;
      const blob = await seal(s, items);
      if (s.epoch === epoch) localStorage.setItem(LOCAL_KEY, JSON.stringify({ v: 1, name: s.name, rev, dirty, blob }));
    };
    s.saving = s.saving.then(run, run);
    lastSaving = s.saving.catch(() => {});
    return s.saving;
  }

  // ---------- Servidor ----------

  async function call(s, action, extra = {}) {
    let res;
    try {
      res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, user: s.user, auth: s.auth, ...extra }),
        signal: AbortSignal.timeout?.(20000),
      });
    } catch (_) { throw new Error('offline'); }
    const out = await res.json().catch(() => null);
    if (!res.ok) throw new Error(out?.error || 'server');
    // Respuesta cortada a medias: como si no hubiera llegado
    if (!out || (action !== 'delete' && !Number.isInteger(out.rev))) throw new Error('offline');
    return out;
  }

  const ERRORS = {
    auth: 'Usuario o clave maestra incorrectos.',
    'bad-key': 'La clave maestra no es correcta.',
    exists: 'Ese usuario ya existe. Elige otro o entra con tu clave maestra.',
    'same-key': 'La clave nueva es igual que la actual.',
    'old-first': 'La clave ha cambiado en otro dispositivo y aquí hay cambios sin subir. Entra con la clave anterior y luego te pediremos la nueva.',
    'rekey-unknown': 'Se ha cortado la conexión justo al cambiarla. Cuando vuelva, prueba a entrar con la clave nueva y, si no vale, con la anterior.',
    'too-many': 'Demasiados intentos. Espera 15 minutos.',
    'too-many-signups': 'Demasiadas cuentas nuevas desde esta conexión. Prueba mañana.',
    'not-configured': 'Falta conectar la base de datos en Vercel (Storage › Upstash Redis).',
    offline: 'No hay conexión con el servidor.',
    OperationError: 'No se han podido descifrar los datos de la nube.',
    QuotaExceededError: 'No queda sitio en este dispositivo para guardar los datos.',
  };
  const errorText = (err) => ERRORS[err.message] || ERRORS[err.name] || 'El servidor no ha podido completar la operación.';

  function setStatus(s, state, error = '') {
    if (s !== ses) return;
    status.state = state;
    status.error = error;
    onChange('status');
  }

  async function absorb(s, remote) {
    const theirs = await open(s, remote.blob);
    s.items = merge(s.items, theirs);
    s.rev = remote.rev;
    s.dirty = fingerprint(s.items) !== fingerprint(theirs);
    s.seq += 1;
    await persist(s);
    if (s === ses) onChange('items');
  }

  async function round(s) {
    for (let i = 0; i < 6 && s.epoch === epoch; i += 1) {
      if (!s.dirty) {
        const out = await call(s, 'get', { rev: s.rev });
        if (out.same) return;
        await absorb(s, out);
        if (!s.dirty) return;
      }
      const seq = s.seq;
      try {
        const out = await call(s, 'put', { baseRev: s.rev, blob: await seal(s, s.items) });
        s.rev = out.rev;
        if (s.seq === seq) s.dirty = false; // si se ha editado mientras subía, queda otra vuelta
        await persist(s);
        if (!s.dirty) return;
      } catch (err) {
        if (err.message !== 'conflict') throw err;
        await absorb(s, await call(s, 'get'));
        if (!s.dirty) return;
      }
    }
    if (s.epoch === epoch) throw new Error('server');
  }

  function sync() {
    const s = ses;
    if (!s) return Promise.resolve();
    if (s.stale || s.rekeying) return Promise.resolve();
    if (s.running) { s.again = true; return s.running; }
    setStatus(s, 'sync');
    s.running = (async () => {
      try {
        do { s.again = false; await round(s); } while (s.again);
        setStatus(s, 'idle');
      } catch (err) {
        if (err.message === 'offline') setStatus(s, 'offline');
        else if (err.message === 'auth') {
          s.stale = true; // no se insiste: gastaría los intentos de esta conexión
          setStatus(s, 'error', 'La clave maestra ha cambiado en otro dispositivo. Toca aquí para escribir la nueva.');
        }
        else setStatus(s, 'error', errorText(err));
      } finally { s.running = null; }
    })();
    return s.running;
  }

  // ---------- Abrir y cerrar ----------

  const start = (keys, { items, rev, dirty }) => {
    status.state = 'idle';
    status.error = '';
    epoch += 1;
    ses = { ...keys, items, rev, dirty, epoch, seq: 0, saving: Promise.resolve(), running: null, again: false };
    return ses;
  };
  async function create(username, password) {
    const keys = await derive(username, password);
    const out = await call(keys, 'register', { blob: await seal(keys, []) });
    await persist(start(keys, { items: [], rev: out.rev, dirty: false }));
  }
  async function login(username, password) {
    const keys = await derive(username, password);
    const out = await call(keys, 'get');
    await persist(start(keys, { items: await open(keys, out.blob), rev: out.rev, dirty: false }));
  }
  async function unlock(password) {
    const rec = readLocal();
    if (!rec) throw new Error('bad-key');
    const keys = await derive(rec.name, password);
    try { return await openLocal(keys); } catch (err) { if (err.message !== 'bad-key') throw err; }
    // Aquí no vale, pero puede ser la nueva si se ha cambiado en otro dispositivo: lo dice el servidor
    let out;
    try { out = await call(keys, 'get'); } catch (_) { throw new Error('bad-key'); }
    if (readLocal()?.dirty) throw new Error('old-first');
    return persist(start(keys, { items: await open(keys, out.blob), rev: out.rev, dirty: false }));
  }
  async function openLocal(keys) {
    await lastSaving; // lo que la sesión anterior estuviera terminando de guardar
    const rec = readLocal();
    if (!rec || rec.name !== keys.name) throw new Error('bad-key');
    let items;
    try { items = await open(keys, rec.blob); } catch (_) { throw new Error('bad-key'); }
    start(keys, { items, rev: rec.rev, dirty: !!rec.dirty });
  }
  const lock = () => { ses = null; };

  // Cambia la clave maestra: vuelve a cifrarlo todo con la nueva y la sube junto con la nueva identificación.
  async function rekey(oldPassword, newPassword) {
    const s = ses;
    if (!s) throw new Error('bad-key');
    const [was, keys] = await Promise.all([derive(s.name, oldPassword), derive(s.name, newPassword)]);
    if (was.auth !== s.auth) throw new Error('bad-key');
    if (keys.auth === s.auth) throw new Error('same-key');
    s.rekeying = true; // mientras tanto no se sincroniza
    try {
      await s.running;
      if (s.stale) throw new Error('auth');
      await call(s, 'get', { rev: s.rev }); // sin conexión ni se empieza
      for (let i = 0; ; i += 1) {
        const { seq } = s;
        try {
          const out = await call(s, 'put', { baseRev: s.rev, blob: await seal(keys, s.items), newAuth: keys.auth });
          s.rev = out.rev;
          s.dirty = s.seq !== seq;
          break;
        } catch (err) {
          if (err.message === 'conflict' && i < 6) { await absorb(s, await call(s, 'get')); continue; }
          if (err.message !== 'offline') throw err;
          // Sin respuesta no se sabe si ha llegado: se pregunta con la clave nueva
          let out;
          try { out = await call(keys, 'get'); } catch (e) { throw new Error(e.message === 'auth' ? 'offline' : 'rekey-unknown'); }
          s.rev = out.rev;
          s.dirty = s.seq !== seq;
          break;
        }
      }
      Object.assign(s, keys);
      await persist(s);
    } finally { s.rekeying = false; }
    sync();
  }
  // La clave se ha cambiado en otro dispositivo: con la nueva se sigue aquí, sin perder lo que no hubiera subido.
  async function adopt(password) {
    const s = ses;
    if (!s) throw new Error('bad-key');
    const keys = await derive(s.name, password);
    const out = await call(keys, 'get');
    Object.assign(s, keys, { stale: false });
    await absorb(s, out);
    await sync();
  }

  // Quita la cuenta de este dispositivo; en la nube sigue.
  function forget() {
    epoch += 1;
    ses = null;
    localStorage.removeItem(LOCAL_KEY);
    localStorage.removeItem(FACE_KEY);
  }
  async function deleteAccount() {
    await call(ses, 'delete');
    forget();
  }

  // ---------- Face ID / Touch ID ----------

  let asking = null; // petición al sistema en marcha
  const random = (n) => crypto.getRandomValues(new Uint8Array(n));
  function readFace() {
    try {
      const rec = JSON.parse(localStorage.getItem(FACE_KEY));
      return rec && rec.v === 1 && rec.blob && rec.name === readLocal()?.name ? rec : null;
    } catch (_) { return null; }
  }
  const faceOff = () => localStorage.removeItem(FACE_KEY);
  const cancelFace = () => { asking?.abort(); asking = null; };
  async function system(kind, publicKey) {
    cancelFace();
    const mine = asking = new AbortController();
    try { return await navigator.credentials[kind]({ publicKey: { challenge: random(32), timeout: 60000, ...publicKey }, signal: mine.signal }); }
    finally { if (asking === mine) asking = null; }
  }
  const prfOf = (cred) => cred?.getClientExtensionResults?.().prf;
  async function askFace(id, salt) {
    const cred = await system('get', {
      allowCredentials: [{ type: 'public-key', id, transports: ['internal'] }],
      userVerification: 'required',
      extensions: { prf: { eval: { first: salt } } },
    });
    const out = prfOf(cred)?.results?.first;
    if (!out) throw new Error('no-prf');
    return out;
  }
  async function faceKey(out) {
    const root = await crypto.subtle.importKey('raw', out, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: utf8.encode('passctrl-face') },
      root, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const faceAad = (name) => utf8.encode(`passctrl-face:v1:${name}`);

  async function faceEnable() {
    const s = ses;
    if (!s) throw new Error('bad-key');
    const salt = random(32);
    // Identificador al azar: así la llave de otro dispositivo de la misma persona no se sustituye
    const cred = await system('create', {
      rp: { name: 'PassCTRL' },
      user: { id: random(16), name: s.name, displayName: s.name },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
      extensions: { prf: { eval: { first: salt } } },
    });
    const prf = prfOf(cred);
    if (!prf?.enabled && !prf?.results?.first) throw new Error('no-prf');
    const id = new Uint8Array(cred.rawId);
    const out = prf.results?.first || await askFace(id, salt); // algunos sistemas solo lo dan al usarla
    await wrap(s, id, salt, out);
  }
  async function wrap(s, id, salt, out) {
    const iv = random(12);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: faceAad(s.name) }, await faceKey(out), s.secret);
    if (s.epoch !== epoch) throw new Error('bad-key'); // se ha quitado la cuenta mientras tanto
    localStorage.setItem(FACE_KEY, JSON.stringify({ v: 1, name: s.name, id: toB64(id), salt: toB64(salt), blob: `${toB64(iv)}.${toB64(ct)}` }));
  }
  // Tras cambiar la clave maestra: la misma llave del sistema pasa a guardar la nueva
  async function faceRenew() {
    const s = ses, rec = readFace();
    if (!s || !rec) return;
    faceOff(); // la anterior ya no abre nada
    const id = fromB64(rec.id), salt = fromB64(rec.salt);
    await wrap(s, id, salt, await askFace(id, salt));
  }
  async function unlockFace() {
    const rec = readFace();
    if (!rec) throw new Error('bad-key');
    const out = await askFace(fromB64(rec.id), fromB64(rec.salt));
    if (ses) return; // se ha abierto con la clave maestra mientras tanto
    let keys;
    try {
      const [iv, ct] = rec.blob.split('.');
      const secret = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv), additionalData: faceAad(rec.name) }, await faceKey(out), fromB64(ct));
      keys = await keysFrom({ name: rec.name, secret: new Uint8Array(secret) });
    } catch (_) { faceOff(); throw new Error('bad-key'); }
    try { await openLocal(keys); } catch (err) { faceOff(); throw err; }
  }

  // ---------- Entradas ----------

  const newId = () => hex(crypto.getRandomValues(new Uint8Array(12)));
  const list = () => (ses ? ses.items.filter((it) => !it.del && !it.pf) : []);

  // Perfiles (Trabajo, Personal…): son entradas { id, pf: 1, n: nombre } dentro del mismo bloque cifrado, y cada
  // clave lleva en `w` el id del suyo. El principal existe siempre, aunque no se haya guardado nunca; a él van
  // las claves sin perfil o de un perfil que ya no existe, para que ninguna quede escondida.
  const MAIN = 'main';
  function profiles() {
    const saved = ses ? ses.items.filter((it) => it.pf && !it.del) : [];
    const main = saved.find((it) => it.id === MAIN) || { id: MAIN, pf: 1, n: 'Trabajo' };
    return [main, ...saved.filter((it) => it.id !== MAIN).sort((a, b) => a.n.localeCompare(b.n, 'es') || (a.id < b.id ? -1 : 1))];
  }
  const profileOf = (it) => (it.w && profiles().some((p) => p.id === it.w) ? it.w : MAIN);
  // Claves con las que se compara el Excel de un perfil. Una importada que se ha movido a otro perfil sigue
  // ligada al suyo (`xw`): así no vuelve a entrar como nueva en la siguiente importación.
  function importScope(id) {
    const ids = new Set(profiles().map((p) => p.id));
    return list().filter((it) => (it.src && ids.has(it.xw) ? it.xw : profileOf(it)) === id);
  }
  // `puts`: entradas nuevas o cambiadas (completas); `removes`: identificadores que se borran.
  async function change({ puts = [], removes = [] }) {
    const s = ses;
    if (!s) throw new Error('bad-key');
    const now = Date.now();
    const byId = new Map(s.items.map((it) => [it.id, it]));
    const stamp = (id) => Math.max(now, (byId.get(id)?.upd || 0) + 1); // aunque el reloj vaya atrasado
    for (const it of puts) { const id = it.id || newId(); byId.set(id, { ...it, id, upd: stamp(id) }); }
    for (const id of removes) if (byId.has(id)) byId.set(id, { id, upd: stamp(id), del: true });
    s.items = [...byId.values()].filter((it) => !it.del || now - it.upd < TOMBSTONE_MS);
    s.dirty = true;
    s.seq += 1;
    onChange('items');
    await persist(s);
    sync();
  }

  // Otra pestaña del mismo navegador ha guardado algo: se incorpora para no pisarlo.
  if (typeof window !== 'undefined') window.addEventListener('storage', async (e) => {
    if (e.key !== LOCAL_KEY && e.key !== null) return;
    const s = ses;
    const rec = readLocal();
    if (!rec || (s && rec.name !== s.name)) epoch += 1;
    if (!s || !rec || rec.name !== s.name) { ses = null; onChange('locked'); return; }
    try {
      const theirs = await open(s, rec.blob);
      const before = fingerprint(s.items);
      s.items = merge(s.items, theirs);
      const now = fingerprint(s.items);
      if (now !== fingerprint(theirs)) await persist(s); // la otra pestaña tenía una copia más antigua
      if (now === before) return;
      s.dirty = true;
      s.seq += 1;
      if (s === ses) { onChange('items'); sync(); }
    } catch (_) { // la otra pestaña ha cambiado la clave maestra: aquí hay que volver a entrar
      if (s !== ses) return;
      epoch += 1;
      ses = null;
      onChange('locked');
    }
  });

  return {
    status, errorText, create, login, unlock, lock, forget, deleteAccount, sync, list, change,
    rekey, adopt, get stale() { return !!ses?.stale; },
    faceEnable, faceRenew, unlockFace, faceOff, cancelFace,
    get hasFace() { return !!readFace(); },
    MAIN, profiles, profileOf, importScope,
    get open() { return !!ses; },
    get name() { return ses?.name || readLocal()?.name || ''; },
    get hasLocal() { return !!readLocal(); },
    get pending() { return ses ? ses.dirty : !!readLocal()?.dirty; },
    set onChange(fn) { onChange = fn; },
    _test: { merge },
  };
})();
if (typeof module !== 'undefined') module.exports = Vault;
