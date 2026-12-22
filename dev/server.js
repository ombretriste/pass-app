'use strict';
// Servidor de pruebas: la app con las cabeceras de vercel.json (CSP incluida) y la API real contra un Redis
// simulado en memoria. Uso: node dev/server.js 5410
//   /__excel/v1.xlsx, /__excel/v2.xlsx  archivos inventados
//   /__db                               lo que hay guardado en el «servidor», para buscar claves en claro
//   http://localhost y http://127.0.0.1 son dos dispositivos distintos (cada uno con su almacenamiento)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { workbook, V1, V2 } = require('./excel.js');
const fakeRedis = require('./fake-redis.js');

const root = path.join(__dirname, '..');
const db = new Map();

process.env.KV_REST_API_URL = 'https://redis.invalid';
process.env.KV_REST_API_TOKEN = 'prueba';
globalThis.fetch = async (_, { body }) => ({ json: async () => ({ result: fakeRedis(db, JSON.parse(body)) }) });
const api = require('../api/vault.js');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x').pathname;
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    if (url === '/api/vault') {
      let raw = '';
      for await (const c of req) raw += c;
      req.body = raw;
      return api(req, res);
    }
    res.setHeader('Cache-Control', 'no-store');
    if (url === '/__db') return res.json(Object.fromEntries(db));
    if (url.startsWith('/__excel/')) return res.end(workbook(url.includes('v2') ? V2 : V1));
    const file = path.join(root, url === '/' ? 'index.html' : path.normalize(url));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !TYPES[path.extname(file)]) return res.status(404).end('404');
    for (const h of JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'))).headers[0].headers) res.setHeader(h.key, h.value);
    res.setHeader('Content-Type', TYPES[path.extname(file)]);
    res.end(fs.readFileSync(file));
  });
}
module.exports = { createServer, db, api };
if (require.main === module) createServer().listen(Number(process.argv[2]) || 5410, '127.0.0.1');
