'use strict';

// De las filas del Excel a entradas, y comparación con lo que ya hay. Sin interfaz ni red (se prueba en dev/test.js).
//
// Formato del archivo: sin cabecera; B = aplicación, C = contraseña, D = «Usuario: xxxx», F = enlace.
// Una fila que solo tiene B y acaba en «:» es el título de un grupo.
//
// Entrada: { id, n: nombre, p: contraseña, u: usuario, l: enlace, g: grupo, upd,
//            src: nombre en el archivo (solo las importadas), x: { p, u, l } valores del último archivo,
//            gx: true si el grupo se ha corregido a mano (entonces el archivo ya no lo cambia) }
const Importer = (() => {
  const clean = (s) => String(s ?? '').replace(/[\u00a0\u200b\ufeff]/g, ' ').trim();
  const norm = (s) => clean(s).replace(/\s+/g, ' ').normalize('NFC').toLowerCase();
  const LABEL = /^(usuario|user|usr|login)\s*:\s*/i;
  const URLISH = /^(https?:\/\/|www\.)\S+$/i;
  // Código corto, como los que van debajo del título de grupo: mayúsculas con alguna cifra
  const isCode = (n) => n.length <= 16 && /\d/.test(n) && n === n.toUpperCase();

  function parse(rows) {
    const entries = [], unnamed = [];
    let group = '', codes = false, first = false;
    for (const { row, cells, links } of rows) {
      const n = clean(cells.B).replace(/\s+/g, ' ');
      const p = clean(cells.C);
      const u = clean(cells.D).replace(LABEL, '');
      const text = clean(cells.F);
      const l = URLISH.test(text) ? text : clean(links.F) || text;
      if (!n) { if (p) unnamed.push(row); continue; }
      if (!p && !u && !l && n.endsWith(':')) { group = clean(n.slice(0, -1)); first = true; continue; }
      if (/^(aplicaci[oó]n|nombre|app|sistema)$/i.test(n) && /^(contraseña|clave|password)s?$/i.test(p)) continue; // cabecera, si un día la hay
      // El archivo no marca dónde acaba un grupo. Si empieza con códigos cortos, acaba en el primer nombre
      // que no lo es; si no, llega hasta el siguiente título.
      if (first) { codes = isCode(n); first = false; }
      else if (group && codes && !isCode(n)) group = '';
      const e = { n, p, u, l, g: group, row };
      if (!entries.some((o) => norm(o.n) === norm(n) && o.p === p && o.u === u && o.l === l)) entries.push(e);
    }
    return { entries, unnamed };
  }

  // Empareja cada entrada del archivo con una de la app, sin que dos con el mismo nombre se pisen:
  // primero las idénticas, luego por usuario, por contraseña y, si quedan tantas a un lado como al otro, por orden.
  // Si no cuadran, no se adivina: la del archivo entra como nueva y la de la app sale como ausente.
  function pair(entries, items) {
    const pairs = [], fresh = [], used = new Set();
    const groups = new Map();
    for (const e of entries) { const k = norm(e.n); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
    for (const [k, list] of groups) {
      let left = list;
      const match = (pool, test) => {
        left = left.filter((e) => {
          const it = pool.find((o) => !used.has(o.id) && test(e, o));
          if (it) { used.add(it.id); pairs.push([e, it]); }
          return !it;
        });
      };
      const last = (it, f) => (it.x ? it.x[f] : it[f]) || '';
      const imported = items.filter((it) => it.src === k);
      match(imported, (e, it) => e.p && e.p === last(it, 'p') && norm(e.u) === norm(last(it, 'u')));
      // Mismo usuario: solo si hay tantas a un lado como al otro
      const sameUser = (e, it) => e.u && norm(e.u) === norm(last(it, 'u'));
      const even = left.filter((e) => left.filter((o) => norm(o.u) === norm(e.u)).length === imported.filter((it) => !used.has(it.id) && sameUser(e, it)).length);
      match(imported, (e, it) => even.includes(e) && sameUser(e, it));
      match(imported, (e, it) => e.p && e.p === last(it, 'p'));
      const rest = imported.filter((it) => !used.has(it.id));
      if (rest.length === left.length) match(rest, () => true);
      // Las creadas a mano con ese nombre: mismo usuario, o una sola a cada lado y sin usuario en alguno
      const manual = items.filter((it) => !it.src && norm(it.n) === k);
      match(manual, (e, it) => norm(e.u) === norm(it.u));
      const alone = manual.filter((it) => !used.has(it.id));
      if (alone.length === 1 && left.length === 1) match(alone, (e, it) => !e.u || !it.u);
      fresh.push(...left);
    }
    return { pairs, fresh, missing: items.filter((it) => it.src && !used.has(it.id)) };
  }

  // Resumen de lo que haría la importación. No cambia nada.
  //   changed: el archivo trae un valor nuevo.  edited: se había cambiado a mano en la app (no se pisa sin pedirlo).
  // Una celda vacía nunca borra lo que hay en la app.
  function plan(items, parsed) {
    const { pairs, fresh, missing } = pair(parsed.entries, items);
    const changed = [], edited = [];
    for (const [e, it] of pairs) {
      const inFile = [], inApp = [];
      for (const f of ['p', 'u', 'l']) {
        if (!e[f] || e[f] === (it[f] || '')) continue;
        const mine = it.x ? (it[f] || '') !== (it.x[f] || '') : !!it[f];
        (mine ? inApp : inFile).push(f);
      }
      if (it.src && !it.gx && e.g !== (it.g || '')) inFile.push('g');
      if (inFile.length) changed.push({ e, it, fields: inFile });
      if (inApp.length) edited.push({ e, it, fields: inApp });
    }
    const touched = new Set([...changed, ...edited].map((c) => c.it.id));
    return { pairs, fresh, missing, changed, edited, same: pairs.filter(([, it]) => !touched.has(it.id)).length };
  }

  // Lo que hay que guardar. `take`: conjuntos de id elegidos en el resumen { changed, edited, missing }.
  function apply(pl, take) {
    const puts = pl.fresh.map((e) => ({ n: e.n, p: e.p, u: e.u, l: e.l, g: e.g, src: norm(e.n), x: { p: e.p, u: e.u, l: e.l } }));
    for (const [e, it] of pl.pairs) {
      const out = { ...it, src: norm(e.n), x: { p: e.p, u: e.u, l: e.l } };
      if (!it.src && (it.g || '') !== e.g) out.gx = true; // creada a mano: su grupo se respeta
      for (const kind of ['changed', 'edited']) {
        const c = take[kind].has(it.id) && pl[kind].find((o) => o.it.id === it.id);
        if (c) for (const f of c.fields) out[f] = e[f];
      }
      if (JSON.stringify(out) !== JSON.stringify(it)) puts.push(out);
    }
    return { puts, removes: pl.missing.filter((it) => take.missing.has(it.id)).map((it) => it.id) };
  }

  return { parse, plan, apply, norm };
})();
if (typeof module !== 'undefined') module.exports = Importer;
