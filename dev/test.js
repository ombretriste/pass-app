'use strict';
// Pruebas sin navegador: node dev/test.js   (solo datos inventados)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { api, db } = require('./server.js');
const { workbook, V1, V2 } = require('./excel.js');
const Xlsx = require('../xlsx.js');
const Importer = require('../importer.js');

const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const read = async (rows) => Importer.parse(Importer.fromSheet(await Xlsx.read(ab(workbook(rows)))));
const all = (pl, kinds) => Object.fromEntries(['changed', 'edited', 'missing'].map((k) => [k, new Set(kinds.includes(k) ? pl[k].map((o) => (o.it || o).id) : [])]));

// Un «dispositivo»: vault.js con su propio almacenamiento, contra la API real
let ip = 0;
// Un «Face ID» de mentira: cada llave guarda un secreto y da HMAC(secreto, sal) si el dueño aparece
function authenticator(d) {
  const { createHmac, randomBytes } = require('node:crypto');
  const keys = new Map();
  d.face = { owner: true, prf: true, late: false, asked: 0 };
  const answer = (id, eva, give) => ({ rawId: new Uint8Array(id).buffer, getClientExtensionResults: () => (d.face.prf
    ? { prf: { enabled: true, ...(give ? { results: { first: new Uint8Array(createHmac('sha256', keys.get(Buffer.from(id).toString('hex'))).update(eva.first).digest()).buffer } } : {}) } } : {}) });
  const ask = () => { d.face.asked += 1; if (!d.face.owner) throw new DOMException('no', 'NotAllowedError'); };
  return {
    async create({ publicKey: k }) { ask(); const id = randomBytes(16); keys.set(id.toString('hex'), randomBytes(32)); return answer(id, k.extensions.prf.eval, !d.face.late); },
    async get({ publicKey: k }) { ask(); const id = Buffer.from(k.allowCredentials[0].id); if (!keys.has(id.toString('hex'))) throw new DOMException('no', 'NotAllowedError'); return answer(id, k.extensions.prf.eval, true); },
  };
}
function device(address = `10.0.0.${ip += 1}`) {
  const store = new Map();
  const d = { store, online: true, calls: 0, before: null };
  const sandbox = {
    crypto, TextEncoder, TextDecoder, btoa, atob, Uint8Array, JSON, console,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    AbortSignal, AbortController, navigator: { credentials: authenticator(d) },
    fetch: async (_, { body }) => {
      if (!d.online) throw new TypeError('sin red');
      d.calls += 1;
      const due = !d.only || d.only === JSON.parse(body).action; // `only`: cortes y pausas solo en esa operación
      if (due && d.before) { const f = d.before; d.before = null; await f(JSON.parse(body)); }
      return new Promise((resolve) => {
        const res = { setHeader() {}, status(c) { this.c = c; return this; }, json(o) { resolve({ ok: this.c < 400, status: this.c, json: async () => { if (due && d.cut) { d.cut = false; throw new SyntaxError('cortada'); } return o; } }); } };
        api({ method: 'POST', body, headers: { 'x-real-ip': address } }, res);
      });
    },
  };
  vm.runInNewContext(`${fs.readFileSync(path.join(__dirname, '../vault.js'), 'utf8')};this.Vault = Vault`, sandbox);
  d.v = sandbox.Vault;
  d.idle = async () => { await d.v.sync(); };
  d.names = () => d.v.list().map((i) => `${i.n}|${i.p}`).sort().join(' ');
  return d;
}
const code = (p) => p.then(() => 'ok', (e) => e.message);

const tests = {
  async 'lector y análisis del Excel'() {
    const { entries } = await read(V1);
    assert.equal(entries.length, 11);
    const by = (n) => entries.find((e) => e.n === n);
    assert.equal(by('Correo Ficticio').p, 'Inv3ntada&<02>');
    assert.equal(by('Correo Ficticio').u, 'demo.uno');
    assert.equal(by('ERP').u, 'DEMO03');
    assert.equal(by('Viajes Falsos').p, '12345678');
    assert.equal(by('Intranet').l, 'https://example.com/intranet');
    assert.deepEqual(entries.filter((e) => e.g).map((e) => [e.n, e.g]), [['AB 100 X', 'BASES'], ['AB200', 'BASES'], ['C300', 'BASES']]);
  },
  async 'reimportar: altas, cambios, ausencias y correcciones a mano'() {
    let items = [];
    const put = (r) => {
      for (const p of r.puts) { const id = p.id || `i${items.length}`; items = items.filter((i) => i.id !== id).concat({ ...p, id }); }
      items = items.filter((i) => !r.removes.includes(i.id));
    };
    let pl = Importer.plan(items, await read(V1));
    assert.equal(pl.fresh.length, 11);
    put(Importer.apply(pl, all(pl, [])));
    pl = Importer.plan(items, await read(V1));
    assert.deepEqual([pl.fresh.length, pl.changed.length, pl.edited.length, pl.missing.length, pl.same], [0, 0, 0, 0, 11]);
    assert.equal(Importer.apply(pl, all(pl, [])).puts.length, 0);
    // corrección del grupo, cambio de nombre y edición de clave en la app
    const get = (n) => items.find((i) => i.n === n);
    Object.assign(get('AB200'), { g: 'Otro', gx: true });
    Object.assign(get('Nota de Gastos'), { n: 'Gastos', p: 'EnLaApp' });
    items.push({ id: 'mano', n: 'Solo en la app', p: 'x', u: '', l: '', g: '' });
    pl = Importer.plan(items, await read(V2));
    assert.deepEqual(pl.fresh.map((e) => e.n), ['Archivo Nuevo', 'Otra Nueva']);
    assert.deepEqual(pl.changed.map((c) => [c.it.n, c.it.u, c.fields.join()]), [['ERP', 'DEMO03', 'p'], ['Repetida', 'luis', 'p']]);
    assert.deepEqual(pl.edited.map((c) => c.it.n), ['Gastos']);
    assert.deepEqual(pl.missing.map((i) => i.n), ['C300']);
    put(Importer.apply(pl, all(pl, ['changed'])));
    assert.equal(get('ERP').p, 'Camb1ada-03');
    assert.equal(items.find((i) => i.u === 'luis').p, 'Camb1ada-06');
    assert.equal(items.find((i) => i.u === 'ana').p, 'Inv3ntada-05');
    assert.equal(get('AB200').g, 'Otro');
    assert.equal(get('Gastos').p, 'EnLaApp');
    assert.ok(get('C300') && get('Solo en la app'));
    pl = Importer.plan(items, await read(V2));
    put(Importer.apply(pl, all(pl, ['missing', 'edited'])));
    assert.ok(!get('C300') && get('Solo en la app'));
    assert.equal(get('Gastos').p, 'Inv3ntada-11');
  },
  async 'nombres repetidos ambiguos: no se pisa ninguno'() {
    const items = [{ id: 'a', n: 'X', p: '1', u: '', l: '', g: '', src: 'x', x: { p: '1', u: '', l: '' } }];
    const pl = Importer.plan(items, { entries: [{ n: 'X', p: '2', u: '', l: '', g: '' }, { n: 'X', p: '3', u: '', l: '', g: '' }] });
    assert.deepEqual([pl.fresh.length, pl.missing.length, pl.pairs.length], [2, 1, 0]);
  },
  async 'grupo que no empieza con códigos llega hasta el siguiente título'() {
    const { entries } = await read([[1, { B: 'Bancos:' }], [2, { B: 'Uno Demo', C: 'a' }], [3, { B: 'Dos Demo', C: 'b' }], [4, { B: 'Otros:' }], [5, { B: 'Tres', C: 'c' }]]);
    assert.deepEqual(entries.map((e) => e.g), ['Bancos', 'Bancos', 'Otros']);
  },
  async 'crear, bloquear, desbloquear, clave incorrecta y nada en claro'() {
    const a = device();
    await a.v.create('Demo', 'maestra de prueba');
    await a.v.change({ puts: [{ n: 'SecretoNombre', p: 'SecretoClave', u: 'SecretoUsuario', l: '', g: '' }] });
    await a.idle();
    a.v.lock();
    assert.equal(a.v.list().length, 0);
    assert.equal(await code(a.v.unlock('otra')), 'bad-key');
    a.online = false;
    await a.v.unlock('maestra de prueba');
    assert.equal(a.names(), 'SecretoNombre|SecretoClave');
    const saved = JSON.stringify([...a.store]) + JSON.stringify([...db]);
    assert.ok(!/Secreto|maestra/.test(saved));
  },
  async 'dos dispositivos: ediciones a la vez, borrados y sin conexión'() {
    const a = device(), b = device();
    await a.v.create('duo', 'clave larga 1');
    await a.v.change({ puts: ['uno', 'dos', 'tres'].map((n) => ({ n, p: '0', u: '', l: '', g: '' })) });
    await a.idle();
    await b.v.login('DUO ', 'clave larga 1');
    assert.equal(b.names(), a.names());
    const id = (d, n) => d.v.list().find((i) => i.n === n);
    a.online = false;
    await a.v.change({ puts: [{ ...id(a, 'uno'), p: 'A' }], removes: [id(a, 'tres').id] });
    await a.idle();
    assert.equal(a.v.status.state, 'offline');
    assert.ok(a.v.pending);
    await b.v.change({ puts: [{ ...id(b, 'dos'), p: 'B' }] });
    await b.idle();
    a.v.lock(); await a.v.unlock('clave larga 1'); // los cambios sin subir sobreviven al bloqueo
    a.online = true;
    await a.idle(); await b.idle();
    assert.equal(a.names(), 'dos|B uno|A');
    assert.equal(b.names(), a.names());
    assert.ok(!a.v.pending && !b.v.pending);
    // edición mientras se está subiendo la anterior
    a.before = async () => { await a.v.change({ puts: [{ ...id(a, 'uno'), p: 'A2' }] }); };
    await a.v.change({ puts: [{ ...id(a, 'dos'), p: 'B2' }] });
    await a.idle(); await b.idle();
    assert.equal(b.names(), 'dos|B2 uno|A2');
  },
  async 'perfiles: separados, sincronizados y cada uno con su Excel'() {
    const a = device(), b = device();
    const names = (d, id) => d.v.list().filter((i) => d.v.profileOf(i) === id).map((i) => i.n).sort().join();
    const load = async (d, id, rows, kinds = ['changed']) => {
      const pl = Importer.plan(d.v.importScope(id), await read(rows));
      const r = Importer.apply(pl, all(pl, kinds));
      for (const it of r.puts) if (!it.id) it.w = id;
      await d.v.change(r);
      return [pl.fresh.length, pl.changed.length, pl.edited.length, pl.missing.length];
    };
    await a.v.create('perfiles', 'clave larga 2');
    await a.v.change({ puts: [{ n: 'Antigua', p: '1', u: '', l: '', g: '' }] }); // sin perfil, como en la 0.1
    assert.equal(a.v.profiles().map((p) => p.n).join(), 'Trabajo');
    assert.equal(names(a, 'main'), 'Antigua');
    await a.v.change({ puts: [{ pf: 1, n: 'NombrePerfil' }, { id: 'main', pf: 1, n: 'Oficina' }] });
    const per = a.v.profiles()[1].id;
    assert.equal(a.v.profiles().map((p) => p.n).join(), 'Oficina,NombrePerfil');
    assert.equal(a.v.list().length, 1); // los perfiles no salen como claves
    assert.deepEqual(await load(a, 'main', V1), [11, 0, 0, 0]);
    // el Excel de un perfil no ve las claves del otro
    const own = [[1, { B: 'Banco Demo', C: 'zz', D: 'Usuario: yo' }], [2, { B: 'ERP', C: 'otra', D: 'Usuario: DEMO03' }]];
    assert.deepEqual(await load(a, per, own), [2, 0, 0, 0]);
    assert.deepEqual(await load(a, 'main', V1), [0, 0, 0, 0]);
    assert.equal(names(a, per), 'Banco Demo,ERP');
    // una importada que se mueve sigue ligada a su Excel
    const inv = a.v.list().find((i) => i.n === 'Intranet');
    await a.v.change({ puts: [{ ...inv, w: per, xw: 'main' }] });
    assert.deepEqual(await load(a, 'main', V1), [0, 0, 0, 0]);
    assert.deepEqual(await load(a, per, own), [0, 0, 0, 0]);
    assert.equal(names(a, per), 'Banco Demo,ERP,Intranet');
    await a.idle(); await b.v.login('perfiles', 'clave larga 2');
    assert.equal(names(b, per), names(a, per));
    // se borra un perfil mientras otro dispositivo añade ahí una clave: no se pierde, pasa al principal
    b.online = false;
    await b.v.change({ puts: [{ n: 'Tardía', p: 'x', u: '', l: '', g: '', w: per }] });
    await a.v.change({ removes: [per, ...a.v.list().filter((i) => a.v.profileOf(i) === per).map((i) => i.id)] });
    await a.idle(); b.online = true; await b.idle(); await a.idle();
    for (const d of [a, b]) {
      assert.equal(d.v.profiles().length, 1);
      assert.ok(names(d, 'main').includes('Tardía') && !names(d, 'main').includes('Banco Demo'));
    }
    assert.ok(!/NombrePerfil|Oficina/.test(JSON.stringify([...a.store]) + JSON.stringify([...db])));
  },
  async 'Face ID: abre de verdad, solo al dueño y solo en su dispositivo'() {
    const a = device(), b = device();
    await a.v.create('cara', 'clave larga 5');
    await a.v.change({ puts: [{ n: 'X', p: 'SecretoCara', u: '', l: '', g: '' }] });
    await a.idle();
    assert.ok(!a.v.hasFace);
    a.face.prf = false;
    assert.equal(await code(a.v.faceEnable()), 'no-prf');
    assert.ok(!a.v.hasFace);
    a.face.prf = true; a.face.late = true; // sistemas que solo dan el valor al usar la llave
    await a.v.faceEnable();
    assert.ok(a.v.hasFace);
    a.v.lock();
    a.face.owner = false;
    assert.equal(await code(a.v.unlockFace()), 'no');
    assert.ok(!a.v.open && a.v.hasFace);
    a.face.owner = true; a.online = false;
    await a.v.unlockFace(); // también sin conexión
    assert.equal(a.names(), 'X|SecretoCara');
    a.online = true;
    await a.v.change({ puts: [{ n: 'Y', p: '2', u: '', l: '', g: '' }] });
    await a.idle();
    assert.equal(a.v.status.state, 'idle'); // la sesión abierta así también sincroniza
    // copiar el almacenamiento a otro dispositivo no sirve de nada
    for (const [k, v] of a.store) b.store.set(k, v);
    assert.equal(await code(b.v.unlockFace()), 'no');
    assert.ok(!/Secreto|clave larga/.test(JSON.stringify([...a.store])));
    // un dato alterado no abre y se descarta; la clave maestra sigue valiendo
    a.v.lock();
    const rec = JSON.parse(a.store.get('passctrl:face'));
    a.store.set('passctrl:face', JSON.stringify({ ...rec, salt: rec.blob.slice(0, 16) }));
    assert.equal(await code(a.v.unlockFace()), 'bad-key');
    assert.ok(!a.v.hasFace);
    await a.v.unlock('clave larga 5');
    await a.v.faceEnable();
    a.v.forget();
    assert.equal(a.store.size, 0);
  },
  async 'cambiar la clave maestra: aquí, en otros dispositivos y con cortes'() {
    const N = (n) => ({ n, p: '1', u: '', l: '', g: '' });
    const a = device(), b = device(), c = device(), d = device();
    await a.v.create('cambio', 'clave vieja 1');
    await a.v.change({ puts: [N('uno')] }); await a.idle();
    for (const x of [b, c]) await x.v.login('cambio', 'clave vieja 1');
    await b.v.faceEnable(); await a.v.faceEnable();
    assert.equal(await code(a.v.rekey('mala', 'clave nueva 2')), 'bad-key');
    assert.equal(await code(a.v.rekey('clave vieja 1', 'clave vieja 1')), 'same-key');
    b.online = false; await b.v.change({ puts: [N('sin subir')] }); await b.idle();
    await c.v.change({ puts: [N('dos')] }); await c.idle(); // «a» no lo sabe: conflicto al cambiar la clave
    await a.v.rekey('clave vieja 1', 'clave nueva 2'); await a.idle();
    assert.equal(a.names(), 'dos|1 uno|1');
    assert.equal(a.v.status.state, 'idle');
    await a.v.faceRenew(); a.v.lock();
    a.online = false;
    assert.equal(await code(a.v.unlock('clave vieja 1')), 'bad-key');
    await a.v.unlock('clave nueva 2'); a.v.lock();
    await a.v.unlockFace(); a.online = true;
    // la anterior ya no entra en ningún sitio
    assert.equal(await code(d.v.login('cambio', 'clave vieja 1')), 'auth');
    // bloqueado y sin nada pendiente: entra directamente con la nueva
    c.v.lock();
    await c.v.unlock('clave nueva 2');
    assert.equal(c.names(), a.names());
    // con cambios pendientes: primero la anterior, luego la nueva, y no se pierde nada
    b.v.lock(); b.online = true;
    assert.equal(await code(b.v.unlock('clave nueva 2')), 'old-first');
    await b.v.unlockFace(); await b.idle();
    assert.ok(b.v.stale);
    const calls = b.calls; await b.idle(); assert.equal(b.calls, calls); // no insiste
    assert.equal(await code(b.v.adopt('otra')), 'auth');
    await b.v.adopt('clave nueva 2'); await b.v.faceRenew();
    assert.ok(!b.v.stale && !b.v.pending);
    await a.idle();
    assert.equal(a.names(), 'dos|1 sin subir|1 uno|1');
    // la respuesta se corta, pero el servidor sí lo había cambiado
    a.only = 'put'; a.cut = true;
    await a.v.rekey('clave nueva 2', 'clave final 3');
    assert.ok(!a.cut);
    await a.idle(); assert.equal(a.v.status.state, 'idle');
    await d.v.login('cambio', 'clave final 3');
    // no llega a salir: sigue la de antes
    a.online = false;
    assert.equal(await code(a.v.rekey('clave final 3', 'clave cuarta 4')), 'offline');
    a.online = true; await a.v.change({ puts: [N('tres')] }); await a.idle();
    assert.equal(a.v.status.state, 'idle');
    // un cambio hecho mientras se cambia la clave tampoco se pierde
    a.before = async () => { await a.v.change({ puts: [N('a la vez')] }); };
    await a.v.rekey('clave final 3', 'clave cuarta 4'); await a.idle();
    assert.ok(!a.v.pending);
    a.v.lock(); await a.v.unlock('clave cuarta 4');
    assert.ok(a.names().includes('a la vez'));
    assert.ok(!/clave (vieja|nueva|final|cuarta)/.test(JSON.stringify([...a.store, ...b.store]) + JSON.stringify([...db])));
  },
  async 'archivos de texto, CSV y tablas'() {
    const show = (rows) => Importer.parse(rows).entries.map((e) => [e.n, e.u, e.p, e.l, e.g].join('|'));
    const text = (t) => Importer.fromText(t);
    const two = ['Banco|ana|a1|https://b.es|', 'Tienda|eva|b;2|https://t.es|'];
    // exportaciones conocidas
    assert.deepEqual(show(text('Title,URL,Username,Password,Notes,OTPAuth\r\nBanco,https://b.es,ana,a1,"nota, larga\nen dos",\r\nTienda,https://t.es,eva,b;2,,\r\n')), two);
    assert.deepEqual(show(text('name,url,username,password,note\nBanco,https://b.es,ana,a1,\nTienda,https://t.es,eva,"b;2",')), two);
    assert.deepEqual(show(text('"url","username","password","httpRealm"\n"https://www.b.es/x","ana","a""1",""')), ['b.es|ana|a"1|https://www.b.es/x|']);
    assert.deepEqual(show(text('folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\nCasa,,login,Banco,,,0,https://b.es,ana,a1,')), ['Banco|ana|a1|https://b.es|Casa']);
    assert.deepEqual(show(text('\ufeffAplicación;Usuario;Contraseña;Enlace\nBanco;ana;a1;https://b.es\nTienda;eva;"b;2";https://t.es')), two);
    // sin títulos: se pregunta el orden; con «Usuario:» o solo dos columnas no hace falta
    const t = text('Banco;ana;a1\nTienda;eva;b2;https://t.es\nRara;x;y;z');
    assert.deepEqual(show(t.ask('up')), ['Banco|ana|a1||', 'Tienda|eva|b2|https://t.es|']);
    assert.deepEqual(show(t.ask('pu')), ['Banco|a1|ana||', 'Tienda|b2|eva|https://t.es|']);
    assert.deepEqual(Importer.parse(t.ask('up')).unnamed, [3]); // el separador dentro de una clave: se avisa, no se guarda mal
    assert.deepEqual(show(text('Banco\ta1\nTienda\tb2')), ['Banco||a1||', 'Tienda||b2||']);
    assert.deepEqual(show(text('\tBanco\ta1\tUsuario: ana\t\t\n\t\t\t\t\t\n\tBASES:\t\t\t\t\n\tAB1\tb2\t\t\t')), ['Banco|ana|a1||', 'AB1||b2||BASES']);
    // etiquetas
    assert.deepEqual(show(text('Banco\nUsuario: ana\nContraseña: a:1=\nWeb: https://b.es\n\nAplicación: Tienda\nemail: eva\nClave: b2\nGrupo: Casa\nHBO:\n- user: leo\n- password: c3\nuna nota')),
      ['Banco|ana|a:1=|https://b.es|', 'Tienda|eva|b2||Casa', 'HBO|leo|c3||']);
    // lo que no se entiende no se inventa
    assert.equal(text('Hola, esto es una carta.\nNada más'), null);
    assert.equal(text(''), null);
    const enc = (s, e) => { const b = Buffer.from(s, e); return Importer.decode(ab(b)); };
    assert.equal(enc('Contraseña', 'utf8'), 'Contraseña');
    assert.equal(enc('Contraseña', 'latin1'), 'Contraseña');
    assert.equal(enc('\ufeffContraseña', 'utf16le').replace('\ufeff', ''), 'Contraseña');
    // Excel personal con títulos, desde la columna A, y sin títulos
    const sheet = async (rows) => Importer.fromSheet(await Xlsx.read(ab(workbook(rows))));
    assert.deepEqual(show(await sheet([[1, { A: 'Nombre', B: 'Usuario', C: 'Clave', D: 'Grupo' }], [2, { A: 'Banco', B: 'ana', C: 123, D: 'Casa' }]])), ['Banco|ana|123||Casa']);
    assert.deepEqual(show((await sheet([[1, { A: 'Banco', B: 'ana', C: 'a1' }]])).ask('up')), ['Banco|ana|a1||']);
    // reimportar el mismo texto no cambia nada
    const p1 = Importer.parse(text('Banco;ana;a1\nTienda;eva;b2').ask('up'));
    const items = Importer.apply(Importer.plan([], p1), all({ changed: [], edited: [], missing: [] }, [])).puts.map((x, i) => ({ ...x, id: `t${i}` }));
    assert.equal(Importer.plan(items, p1).same, 2);
  },
  async 'terceros: ni leer, ni escribir, ni crear encima'() {
    const a = device(), c = device();
    await a.v.create('dueño', 'la buena clave');
    assert.equal(await code(c.v.login('dueño', 'mala')), 'auth');
    assert.equal(await code(c.v.create('dueño', 'mala')), 'exists');
    const key = `pss:acct:${require('node:crypto').createHash('sha256').update('passctrl-user:dueño').digest('hex')}`;
    const raw = (body, headers = { 'x-real-ip': '9.9.9.9' }) => new Promise((r) => {
      const res = { setHeader() {}, status(n) { this.n = n; return this; }, json(o) { r([this.n, o.error]); } };
      api({ method: 'POST', body, headers }, res);
    });
    const user = key.slice(9), rec = { ...db.get(key) };
    const blob = `${'A'.repeat(16)}.AAAA`;
    for (const action of ['get', 'put', 'delete']) assert.deepEqual(await raw({ action, user, auth: '0'.repeat(64), baseRev: 1, blob }), [401, 'auth']);
    assert.deepEqual(await raw({ action: 'get', user, auth: rec.verifier }), [401, 'auth']); // lo guardado no sirve para entrar
    assert.deepEqual(await raw({ action: 'get', user: { x: 1 }, auth: [] }), [400, 'bad-request']);
    assert.deepEqual(await raw({ action: 'register', user: 'a'.repeat(64), auth: 'b'.repeat(64), blob: 'texto en claro' }), [400, 'bad-request']);
    assert.deepEqual(db.get(key), rec);
    for (let i = 0; i < 20; i += 1) await raw({ action: 'get', user, auth: '0'.repeat(64) });
    assert.deepEqual(await raw({ action: 'get', user, auth: '0'.repeat(64) }), [429, 'too-many']);
    await a.idle();
    assert.equal(a.v.status.state, 'idle'); // el dueño, desde otra conexión, no se queda fuera
  },
  async 'mismo nombre y usuario: reordenar, quitar una y corregir a mano'() {
    const E = (p, u = 'yo') => ({ n: 'SAP', p, u, l: '', g: '' });
    const I = (id, p, now = p) => ({ id, ...E(p), p: now, src: 'sap', x: { p, u: 'yo', l: '' } });
    const go = (items, entries) => Importer.plan(items, { entries });
    let pl = go([I('a', 'aaa'), I('b', 'bbb')], [E('bbb'), E('aaa')]);
    assert.deepEqual([pl.changed.length, pl.edited.length, pl.missing.length, pl.same], [0, 0, 0, 2]);
    pl = go([I('a', 'aaa'), I('b', 'bbb')], [E('bbb')]);
    assert.deepEqual([pl.changed.length, pl.missing.map((i) => i.id).join()], [0, 'a']);
    pl = go([I('a', 'aaa'), I('b', 'bbb')], [E('ccc')]);
    assert.deepEqual([pl.changed.length, pl.fresh.length, pl.missing.length], [0, 1, 2]);
    pl = go([I('a', 'aaa', 'mia')], [E('nueva')]); // corregida aquí y cambiada en el Excel: no se pisa sola
    assert.deepEqual([pl.changed.length, pl.edited.length], [0, 1]);
  },
  async 'bloquear con una subida en marcha no pierde ni resucita nada'() {
    const a = device();
    await a.v.create('carrera', 'clave larga 3');
    let free; const gate = new Promise((r) => { free = r; });
    a.before = () => gate; // la subida de X se queda en el aire
    await a.v.change({ puts: [{ n: 'X', p: '1', u: '', l: '', g: '' }] });
    a.v.lock(); await a.v.unlock('clave larga 3');
    a.online = false;
    await a.v.change({ puts: [{ n: 'Y', p: '2', u: '', l: '', g: '' }] });
    free(); await new Promise((r) => setTimeout(r, 100));
    a.v.lock(); await a.v.unlock('clave larga 3');
    assert.equal(a.names(), 'X|1 Y|2');
    a.online = true; await a.idle();
    let free2; const gate2 = new Promise((r) => { free2 = r; });
    a.before = () => gate2;
    await a.v.change({ puts: [{ n: 'Z', p: '3', u: '', l: '', g: '' }] });
    a.v.lock(); a.v.forget();
    free2(); await new Promise((r) => setTimeout(r, 100));
    assert.equal(a.store.size, 0);
  },
  async 'respuesta cortada: se recupera en el siguiente intento'() {
    const a = device();
    await a.v.create('corte', 'clave larga 4');
    a.cut = true;
    await a.v.change({ puts: [{ n: 'X', p: '1', u: '', l: '', g: '' }] });
    await a.idle();
    assert.equal(a.v.status.state, 'offline');
    await a.idle();
    assert.equal(a.v.status.state, 'idle');
    assert.ok(!a.v.pending);
  },
  async 'límites por IP con peticiones a la vez'() {
    const raw = (body) => new Promise((r) => {
      const res = { setHeader() {}, status(n) { this.n = n; return this; }, json() { r(this.n); } };
      api({ method: 'POST', body, headers: { 'x-real-ip': '7.7.7.7' } }, res);
    });
    const codes = await Promise.all(Array.from({ length: 60 }, () => raw({ action: 'get', user: 'c'.repeat(64), auth: '1'.repeat(64) })));
    assert.equal(codes.filter((c) => c === 401).length, 20);
    assert.equal(codes.filter((c) => c === 429).length, 40);
  },
  async 'olvidar en el dispositivo y borrar la cuenta'() {
    const a = device(), b = device();
    await a.v.create('adios', 'clave larga 2');
    await b.v.login('adios', 'clave larga 2');
    b.v.forget();
    assert.equal(b.store.size, 0);
    await a.v.deleteAccount();
    assert.equal(a.store.size, 0);
    assert.equal(await code(b.v.login('adios', 'clave larga 2')), 'auth');
  },
};

(async () => {
  let bad = 0;
  await Promise.all(Object.entries(tests).map(async ([name, fn]) => {
    try { await fn(); console.log(`✓ ${name}`); } catch (e) { bad += 1; console.log(`✗ ${name}\n  ${e.stack}`); }
  }));
  process.exit(bad ? 1 : 0);
})();
