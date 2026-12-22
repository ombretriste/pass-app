'use strict';
// Crea dev-preview.html (index.html + la API simulada). Con una carpeta como argumento, deja allí los Excel inventados.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('  <script src="xlsx.js">',
  ['shim-pre.js', '../api/vault.js', 'fake-redis.js', 'shim.js'].map((f) => `  <script src="${path.posix.join('dev', f)}"></script>\n`).join('') + '  <script src="xlsx.js">');
fs.writeFileSync(path.join(root, 'dev-preview.html'), html);
if (process.argv[2]) {
  const { workbook, V1, V2 } = require('./excel.js');
  fs.writeFileSync(path.join(process.argv[2], 'claves-v1.xlsx'), workbook(V1));
  fs.writeFileSync(path.join(process.argv[2], 'claves-v2.xlsx'), workbook(V2));
}
