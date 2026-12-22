'use strict';
// Redis simulado para las pruebas: solo las órdenes que usa api/vault.js. `db` tiene get/set/delete.
function fakeRedis(db, [cmd, ...a]) {
  switch (cmd) {
    case 'DEL': return db.delete(a[0]) ? 1 : 0;
    case 'HGET': return db.get(a[0])?.[a[1]] ?? null;
    case 'HMGET': return a.slice(1).map((f) => db.get(a[0])?.[f] ?? null);
    case 'EVAL': { // los guiones de api/vault.js
      const [script, , key, verifier, ...v] = a;
      if (script.includes('INCR')) { db.set(key, Number(db.get(key) || 0) + 1); return db.get(key); }
      if (script.includes('DECR')) { if (db.get(key) === undefined) return 0; db.set(key, db.get(key) - 1); return db.get(key); }
      const have = db.get(key);
      if (script.includes('EXISTS')) {
        if (have) return 0;
        db.set(key, { verifier, rev: '1', blob: v[0], at: String(v[1]) });
        return 1;
      }
      if (have?.verifier !== verifier) return [-1, 0];
      if (Number(have.rev) !== Number(v[0])) return [0, Number(have.rev)];
      db.set(key, { verifier, rev: String(Number(have.rev) + 1), blob: v[1], at: String(v[2]) });
      return [1, Number(have.rev) + 1];
    }
    default: throw new Error(`orden no simulada: ${cmd}`);
  }
}
if (typeof window === 'undefined') module.exports = fakeRedis;
