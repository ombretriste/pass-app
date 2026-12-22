'use strict';

// Lector mínimo de .xlsx sin dependencias (del de SheetCTRL): un .xlsx es un ZIP de XML.
// Solo saca el texto de las celdas y los enlaces de la primera hoja visible.
const Xlsx = (() => {
  async function readZip(buffer) {
    const u8 = new Uint8Array(buffer), dv = new DataView(buffer);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('xlsx');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const dec = new TextDecoder();
    const entries = new Map();
    for (let n = 0; n < count && dv.getUint32(p, true) === 0x02014b50; n++) {
      const nameLen = dv.getUint16(p + 28, true);
      entries.set(dec.decode(u8.subarray(p + 46, p + 46 + nameLen)).replace(/^\//, ''),
        { method: dv.getUint16(p + 10, true), csize: dv.getUint32(p + 20, true), local: dv.getUint32(p + 42, true) });
      p += 46 + nameLen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    }
    return async (name) => {
      const e = entries.get(name);
      if (!e) return null;
      const from = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
      const raw = u8.subarray(from, from + e.csize);
      if (e.method === 0) return dec.decode(raw);
      if (typeof DecompressionStream === 'undefined') throw new Error('old'); // Safari anterior a 16.4
      return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    };
  }

  // ---------- XML ----------
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const unesc = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#'
    ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? m));
  // Árbol de nodos { tag, at, kids, text }, sin prefijos de espacio de nombres
  function xml(text) {
    const root = { tag: '', at: {}, kids: [], text: '' };
    const stack = [root];
    const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!\w[^>]*>|<\/[^>]*>|<([^\s/>]+)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)/g;
    for (let m; (m = re.exec(text));) {
      const top = stack[stack.length - 1];
      if (m[1] !== undefined) top.text += m[1];
      else if (m[4] !== undefined) top.text += unesc(m[4].replace(/\r\n?/g, '\n'));
      else if (m[2]) {
        const node = { tag: m[2].replace(/^.*:/, ''), at: {}, kids: [], text: '' };
        for (const a of m[3].matchAll(/([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.at[a[1]] = unesc(a[2] ?? a[3]);
        top.kids.push(node);
        if (!m[3].endsWith('/')) stack.push(node);
      } else if (m[0].startsWith('</') && stack.length > 1) stack.pop();
    }
    return root;
  }
  const kids = (n, tag) => (n ? n.kids.filter((k) => k.tag === tag) : []);
  const find = (n, tag) => { for (const k of n.kids) { if (k.tag === tag) return k; const f = find(k, tag); if (f) return f; } return null; };
  // Texto normal y por partes (<r>); las notas fonéticas (rPh) se ignoran
  const richText = (n) => kids(n, 't').concat(kids(n, 'r').flatMap((r) => kids(r, 't'))).map((t) => t.text).join('')
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  const resolvePath = (base, target) => {
    if (target.startsWith('/')) return target.slice(1);
    const parts = base.split('/').slice(0, -1);
    for (const p of target.split('/')) { if (p === '..') parts.pop(); else if (p !== '.') parts.push(p); }
    return parts.join('/');
  };
  // Un número largo no debe salir como 1.2E+17 ni con decimales de más
  const numText = (s) => {
    const n = Number(s);
    if (!Number.isFinite(n)) return s;
    return Number.isInteger(n) && Math.abs(n) < 1e21 ? BigInt(n).toString() : String(n);
  };

  // Devuelve las filas con datos: [{ row, cells: { B: 'texto', … }, links: { F: 'https://…' } }]
  async function read(buffer) {
    const file = await readZip(buffer);
    const rels = async (path) => {
      const text = await file(path.replace(/([^/]+)$/, '_rels/$1.rels'));
      return text ? (find(xml(text), 'Relationships')?.kids || []).map((r) => r.at) : [];
    };
    const wbText = await file('xl/workbook.xml');
    if (!wbText) throw new Error('xlsx');
    const wbRels = await rels('xl/workbook.xml');
    const sheets = kids(find(xml(wbText), 'sheets'), 'sheet');
    const sheet = sheets.find((s) => !s.at.state || s.at.state === 'visible') || sheets[0];
    const rel = wbRels.find((r) => sheet && r.Id === sheet.at['r:id']) || wbRels.find((r) => /\/worksheet$/.test(r.Type || ''));
    if (!rel) throw new Error('xlsx');
    const path = resolvePath('xl/workbook.xml', rel.Target);
    const sst = wbRels.find((r) => /\/sharedStrings$/.test(r.Type || ''));
    const sstText = sst && await file(resolvePath('xl/workbook.xml', sst.Target));
    const strings = sstText ? kids(find(xml(sstText), 'sst'), 'si').map(richText) : [];
    const text = await file(path);
    if (!text) throw new Error('xlsx');
    const doc = xml(text);

    const rows = new Map();
    const rowOf = (n) => { if (!rows.has(n)) rows.set(n, { row: n, cells: {}, links: {} }); return rows.get(n); };
    kids(find(doc, 'sheetData'), 'row').forEach((r, i) => {
      for (const c of kids(r, 'c')) {
        const ref = /^([A-Z]+)(\d+)$/.exec(c.at.r || '');
        if (!ref) continue;
        const v = kids(c, 'v')[0]?.text ?? '';
        const t = c.at.t || 'n';
        const value = t === 's' ? strings[Number(v)] ?? '' : t === 'inlineStr' ? richText(kids(c, 'is')[0]) : t === 'e' ? '' : t === 'n' && v !== '' ? numText(v) : v;
        if (value.trim()) rowOf(Number(ref[2] || i + 1)).cells[ref[1]] = value;
      }
    });
    const links = find(doc, 'hyperlinks');
    if (links) {
      const targets = await rels(path);
      for (const h of kids(links, 'hyperlink')) {
        const ref = /^([A-Z]+)(\d+)/.exec(h.at.ref || '');
        const target = targets.find((r) => r.Id === h.at['r:id'])?.Target;
        if (ref && target) rowOf(Number(ref[2])).links[ref[1]] = target;
      }
    }
    return [...rows.values()].sort((a, b) => a.row - b.row);
  }
  return { read };
})();
if (typeof module !== 'undefined') module.exports = Xlsx;
