'use strict';
// Vista previa sin Vercel: ejecuta api/vault.js en la propia página contra un Redis simulado en localStorage.
// `node dev/build-preview.js` crea dev-preview.html; se abre con el servidor «apps» (puerto 5400).
//   ?d=mac / ?d=iphone   cada valor es un dispositivo con su propio almacenamiento (el «servidor» es común)
//   __red(false)         simula que no hay conexión
(() => {
  const DEVICE = `dev-${new URLSearchParams(location.search).get('d') || 'mac'}:`;
  const raw = { get: Storage.prototype.getItem, set: Storage.prototype.setItem, del: Storage.prototype.removeItem };
  Storage.prototype.getItem = function (k) { return raw.get.call(this, DEVICE + k); };
  Storage.prototype.setItem = function (k, v) { raw.set.call(this, DEVICE + k, v); };
  Storage.prototype.removeItem = function (k) { raw.del.call(this, DEVICE + k); };
  const db = {
    all: () => JSON.parse(raw.get.call(localStorage, 'SERVIDOR') || '{}'),
    get(k) { return this.all()[k]; },
    set(k, v) { raw.set.call(localStorage, 'SERVIDOR', JSON.stringify({ ...this.all(), [k]: v })); },
    delete(k) { const o = this.all(); const had = k in o; delete o[k]; raw.set.call(localStorage, 'SERVIDOR', JSON.stringify(o)); return had; },
  };
  const handler = window.module.exports;
  delete window.module;
  let online = true;
  window.__red = (on) => { online = on; };
  const real = window.fetch.bind(window);
  window.fetch = async (url, init) => {
    if (url === 'https://redis.invalid') return { json: async () => ({ result: fakeRedis(db, JSON.parse(init.body)) }) };
    if (url !== 'api/vault') return real(url, init);
    if (!online) throw new TypeError('sin red');
    return new Promise((resolve) => {
      const res = { setHeader() {}, status(c) { this.c = c; return this; }, json(o) { resolve({ ok: this.c < 400, status: this.c, json: async () => o }); } };
      handler({ method: 'POST', body: init.body, headers: { 'x-real-ip': '127.0.0.1' } }, res);
    });
  };
})();
