'use strict';

// De las filas del Excel a entradas, y comparación con lo que ya hay. Sin interfaz ni red (se prueba en dev/test.js).
//
// Excel del trabajo: sin cabecera; B = aplicación, C = contraseña, D = «Usuario: xxxx», F = enlace.
// Una fila que solo tiene B y acaba en «:» es el título de un grupo.
//
// También entiende tablas con títulos de columna (Excel, CSV, exportaciones de navegadores y gestores de claves),
// tablas sin títulos y textos del tipo «Usuario: … / Contraseña: …». Todo se pasa a esas mismas columnas B, C, D y F
// (y G = grupo, si el archivo lo dice) y sigue el mismo camino.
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
    const entries = [], unnamed = [...(rows.unread || [])];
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
      const e = { n, p, u, l, g: clean(cells.G).replace(/\s+/g, ' ') || group, row };
      if (!entries.some((o) => norm(o.n) === norm(n) && o.p === p && o.u === u && o.l === l)) entries.push(e);
    }
    return { entries, unnamed };
  }

  // ---------- Otros formatos ----------

  const WORDS = {
    n: 'aplicacion app nombre name title titulo sitio site servicio service cuenta account sistema programa',
    p: 'contrasena clave password pass pwd login_password',
    u: 'usuario user username user_name usr login login_name login_username email e-mail correo correo_electronico nombre_de_usuario',
    l: 'url urls enlace link web website web_site sitio_web pagina_web direccion login_uri',
    g: 'grupo group carpeta folder categoria category grouping',
  };
  const FIELD_OF = new Map(Object.entries(WORDS).flatMap(([f, list]) => list.split(' ').map((w) => [w, f])));
  const fieldOf = (text) => FIELD_OF.get(norm(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ /g, '_'));
  const PASS_LABEL = /^(contraseña|clave|password|pass)\s*:\s*/i;
  const COLUMN = { n: 'B', p: 'C', u: 'D', l: 'F', g: 'G' };
  const toRow = (row, f, link) => {
    let { n } = f;
    if (!clean(n) && f.l) { // sin nombre (Firefox): el del sitio web
      try { n = new URL(/^https?:/i.test(f.l) ? clean(f.l) : `https://${clean(f.l)}`).hostname.replace(/^www\./, ''); } catch (_) { /* se queda sin nombre */ }
    }
    return { row, cells: Object.fromEntries(Object.entries({ ...f, n }).filter(([, v]) => v).map(([k, v]) => [COLUMN[k], v])), links: link ? { F: link } : {} };
  };

  // Tabla: [{ row, cols: ['…'], links: ['…'] }]. Devuelve filas para parse(), o { ask } si no se puede saber en qué
  // orden van usuario y contraseña (ask('up') = usuario y contraseña; ask('pu') = al revés), o null si no se entiende.
  // `strict`: en un texto, una fila con más columnas que las demás seguramente tiene el separador dentro de una clave.
  function table(all, strict) {
    const rows = all.filter((r) => r.cols.some((c) => clean(c)));
    if (!rows.length) return null;
    const unread = [];
    const check = (list, width) => (strict ? list.filter((r) => {
      const ok = r.cols.slice(width).every((c) => !clean(c) || URLISH.test(clean(c)));
      if (!ok) unread.push(r.row);
      return ok;
    }) : list);
    const finish = (list, map) => Object.assign(list.map((r) => toRow(r.row, Object.fromEntries(Object.entries(map).map(([f, c]) => [f, r.cols[c]])), r.links?.[map.l])), { unread });

    let map = {};
    rows[0].cols.forEach((c, i) => { const f = fieldOf(c); if (f && !(f in map)) map[f] = i; });
    if ('p' in map && Object.keys(map).length > 1) return finish(check(rows.slice(1), rows[0].cols.length), map);

    const sizes = new Map();
    for (const r of rows) sizes.set(r.cols.length, (sizes.get(r.cols.length) || 0) + 1);
    const width = [...sizes].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
    let good = check(rows, width);
    const used = [...Array(Math.max(...rows.map((r) => r.cols.length))).keys()].filter((c) => good.some((r) => clean(r.cols[c])));
    const some = (c, re) => good.some((r) => re.test(clean(r.cols[c])));
    const take = (f, re) => { const c = used.find((i) => some(i, re)); if (c !== undefined) { map[f] = c; used.splice(used.indexOf(c), 1); } };
    map = {};
    take('u', LABEL); take('p', PASS_LABEL); take('l', URLISH);
    if (strict && 'l' in map) good = good.filter((r) => { // en la columna del enlace no hay un enlace: lo mismo
      const c = clean(r.cols[map.l]);
      if (c && !URLISH.test(c)) unread.push(r.row);
      return !c || URLISH.test(c);
    });
    if (used.length < ('p' in map ? 1 : 2)) return null;
    map.n = used[0];
    const strip = (list) => { for (const r of list) if (r.cells.C) r.cells.C = r.cells.C.replace(PASS_LABEL, ''); return list; };
    if ('p' in map) { if (!('u' in map) && used[1] !== undefined) map.u = used[1]; return strip(finish(good, map)); }
    if ('u' in map || used.length === 2) { map.p = used[1]; return finish(good, map); }
    return { ask: (order) => finish(good, { ...map, u: used[order === 'up' ? 1 : 2], p: used[order === 'up' ? 2 : 1] }) };
  }

  // Filas del lector de Excel: las del trabajo (columna A vacía) van tal cual; las demás, como tabla
  function fromSheet(rows) {
    const number = (ref) => [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    const flat = rows.map(({ row, cells, links }) => {
      const cols = [], to = [];
      for (const [ref, v] of Object.entries(cells)) if (number(ref) < 60) cols[number(ref)] = v;
      for (const [ref, v] of Object.entries(links)) to[number(ref)] = v;
      return { row, cols: Array.from(cols, (v) => v ?? ''), links: to };
    });
    const first = flat.find((r) => r.cols.some(clean));
    const titled = first && first.cols.some((c) => fieldOf(c) === 'p') && first.cols.filter((c) => fieldOf(c)).length > 1;
    const inA = flat.filter((r) => clean(r.cols[0])).length;
    if (!titled && inA * 2 < flat.filter((r) => clean(r.cols[1])).length) return rows;
    return table(flat, false);
  }

  // CSV y parecidos, con comillas. Si una comilla no se cierra es que era parte de una clave: se lee sin comillas.
  function split(text, sep, quotes = true) {
    const rows = [];
    let cols = [], cur = '', inside = false, line = 1, start = 1;
    const end = () => { cols.push(cur); rows.push({ row: start, cols }); cols = []; cur = ''; };
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (inside) {
        if (ch === '"' && text[i + 1] === '"') { cur += '"'; i += 1; } else if (ch === '"') inside = false; else cur += ch;
        if (ch === '\n') line += 1;
      } else if (quotes && ch === '"' && !cur) inside = true;
      else if (ch === sep) { cols.push(cur); cur = ''; } else if (ch === '\n') { end(); line += 1; start = line; } else cur += ch;
    }
    if (inside) return split(text, sep, false);
    end();
    return rows;
  }

  // «Usuario: …», «Contraseña: …», una cosa por línea. El nombre puede ir sin etiqueta, en la línea de encima.
  function labelled(lines) {
    const rows = [];
    let f = {}, start = 0;
    const flush = () => { if (f.p || f.u) rows.push(toRow(start, f)); f = {}; };
    lines.forEach((text, i) => {
      const line = clean(text);
      if (!line) { if (f.p) flush(); return; }
      const m = /^([^:=]{1,30})[:=](.*)$/.exec(line);
      const field = m && fieldOf(m[1].replace(/^[-*•\s]+/, ''));
      if (field) {
        if (f[field] && !(field === 'n' && !f.p && !f.u)) flush();
        if (!Object.keys(f).length) start = i + 1;
        f[field] = clean(m[2]);
      } else if (!f.n || f.p || f.u) { // un nombre suelto empieza otra clave
        if (f.p || f.u) flush();
        start = i + 1;
        f.n = line.replace(/:$/, '');
      } else f.n = line.replace(/:$/, '');
    });
    flush();
    return rows;
  }

  function fromText(source) {
    const text = source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    const tables = ['\t', ';', '|', ','].map((sep) => split(text, sep).filter((r) => r.cols.some(clean)));
    const titled = tables.find((rows) => rows[0]?.cols.some((c) => fieldOf(c) === 'p') && rows[0].cols.filter((c) => fieldOf(c)).length > 1);
    if (titled) return table(titled, true);
    const lines = text.split('\n');
    if (lines.some((l) => { const m = /^\s*[-*•]?\s*([^:=]{1,30})[:=]\s*\S/.exec(l); return m && fieldOf(m[1]) === 'p'; })) return labelled(lines);
    const even = tables.find((rows) => rows.length && rows.filter((r) => r.cols.filter(clean).length > 1).length >= rows.length * 0.6);
    return even ? table(even, true) : null;
  }

  // Los bytes de un texto: UTF-8, UTF-16 con marca (Excel «Texto Unicode») o el antiguo de Windows
  function decode(buffer) {
    const b = new Uint8Array(buffer);
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (_) { return new TextDecoder('windows-1252').decode(b); }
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

  return { parse, plan, apply, norm, fromSheet, fromText, decode };
})();
if (typeof module !== 'undefined') module.exports = Importer;
