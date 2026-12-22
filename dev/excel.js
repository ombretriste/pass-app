'use strict';
// Genera un .xlsx INVENTADO con la misma estructura que el archivo del usuario (nunca datos reales).
const zlib = require('node:zlib');

function zip(files) {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return ~c >>> 0; };
  const parts = [], central = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const nm = Buffer.from(name), data = Buffer.from(text), body = zlib.deflateRawSync(data);
    const h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(0x21, 8);
    h.writeUInt32LE(crc(data), 10); h.writeUInt32LE(body.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(nm.length, 22);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), h, nm, body);
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, tail.subarray(0, 14), nm);
    at += 30 + nm.length + body.length;
  }
  const c = Buffer.concat(central), end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  const n = Object.keys(files).length;
  end.writeUInt16LE(n, 8); end.writeUInt16LE(n, 10); end.writeUInt32LE(c.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, c, end]);
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// rows: [[fila, { B, C, D, F }]]; un número va como celda numérica y { link } como enlace con texto
function workbook(rows) {
  const sst = [], links = [];
  const cell = (ref, v) => {
    if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
    if (typeof v === 'object') { links.push([ref, v.link]); v = v.text; }
    let i = sst.indexOf(v);
    if (i < 0) i = sst.push(v) - 1;
    return `<c r="${ref}" t="s"><v>${i}</v></c>`;
  };
  const data = rows.map(([r, cs]) => `<row r="${r}">${Object.entries(cs).map(([c, v]) => cell(c + r, v)).join('')}</row>`).join('');
  const M = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const T = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const P = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';
  return zip({
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': `<?xml version="1.0"?><workbook ${M}><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships ${P}><Relationship Id="rId1" Type="${T}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${T}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `<worksheet ${M}><sheetData>${data}</sheetData>${links.length ? `<hyperlinks>${links.map(([ref], i) => `<hyperlink ref="${ref}" r:id="h${i}"/>`).join('')}</hyperlinks>` : ''}</worksheet>`,
    'xl/worksheets/_rels/sheet1.xml.rels': `<Relationships ${P}>${links.map(([, u], i) => `<Relationship Id="h${i}" Type="${T}/hyperlink" Target="${esc(u)}" TargetMode="External"/>`).join('')}</Relationships>`,
    'xl/sharedStrings.xml': `<sst ${M}>${sst.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`,
  });
}

const V1 = [
  [2, { B: 'Portal del Empleado Demo', C: 'Inv3ntada-01' }],
  [4, { B: 'Correo Ficticio ', C: 'Inv3ntada&<02>', D: 'Usuario: demo.uno' }],
  [6, { B: 'ERP', C: 'Inv3ntada-03', D: 'Usuario:  DEMO03' }],
  [8, { B: 'Viajes Falsos', C: 12345678, D: 'Usuario: demo.viajes' }],
  [10, { B: 'Repetida', C: 'Inv3ntada-05', D: 'Usuario: ana' }],
  [12, { B: 'Repetida', C: 'Inv3ntada-06', D: 'Usuario: luis' }],
  [14, { B: '   ' }],
  [42, { B: 'BASES:' }],
  [44, { B: 'AB 100 X', C: 'Inv3ntada-07' }],
  [46, { B: 'AB200', C: 'Inv3ntada-08', D: 'Usuario: tec200' }],
  [48, { B: 'C300', C: 'Inv3ntada-09' }],
  [60, { B: 'Intranet', C: 'Inv3ntada-10', D: 'Usuario: demo.intra', F: { text: 'intranet de prueba', link: 'https://example.com/intranet' } }],
  [62, { B: 'Nota de Gastos', C: 'Inv3ntada-11' }],
];
// Segunda versión: cambia la clave del ERP y de «Repetida / luis», falta C300 y aparecen dos nuevas
const V2 = V1.filter(([r]) => r !== 48)
  .map(([r, c]) => [r, r === 6 ? { ...c, C: 'Camb1ada-03' } : r === 12 ? { ...c, C: 'Camb1ada-06' } : c])
  .concat([[64, { B: 'Archivo Nuevo', C: 'Nu3va-12', D: 'Usuario: demo.nuevo' }], [66, { B: 'Otra Nueva', C: 'Nu3va-13' }]]);

module.exports = { workbook, V1, V2 };
