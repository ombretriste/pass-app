// Función serverless de Vercel: guarda la caja CIFRADA de cada cuenta de PassCTRL.
// El cifrado y el descifrado ocurren en el dispositivo; aquí solo llega un bloque ilegible.
//
//   GET  /api/vault                                    -> { configured }
//   POST { action: 'register', user, auth, blob }      -> { rev } | 409 exists
//   POST { action: 'get', user, auth, rev? }           -> { rev, same: true } | { rev, blob }
//   POST { action: 'put', user, auth, baseRev, blob }  -> { rev } | 409 conflict
//   POST { action: 'delete', user, auth }              -> { ok }
//
// `user` = SHA-256 del nombre de usuario; `auth` = clave de acceso derivada de la clave maestra
// (distinta de la de cifrado, que nunca sale del dispositivo). Aquí solo se guarda el SHA-256 de `auth`.
// Sin cabeceras CORS: solo la propia app puede llamar desde un navegador.
// Almacenamiento: Upstash Redis (integración de Vercel), con claves que empiezan por «pss:».

function findRedisEnv(env = process.env) {
  const known = [['KV_REST_API_URL', 'KV_REST_API_TOKEN'], ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']];
  for (const [u, t] of known) if (env[u] && env[t]) return { url: env[u], token: env[t] };
  for (const k of Object.keys(env)) {
    const m = k.match(/^(.*)(REST_API_URL|REDIS_REST_URL)$/);
    if (!m || !/^https:\/\//.test(env[k] || '')) continue;
    const tk = m[1] + m[2].replace('URL', 'TOKEN');
    if (env[tk]) return { url: env[k], token: env[tk] };
  }
  return { url: null, token: null };
}
const { url: REDIS_URL, token: REDIS_TOKEN } = findRedisEnv();

const HEX64 = /^[a-f0-9]{64}$/;
const BLOB = /^[A-Za-z0-9+/]{16}\.[A-Za-z0-9+/]+={0,2}$/; // iv (12 bytes) . texto cifrado, en base64
const MAX_BLOB = 1000000;
const MAX_FAILS = 20;                 // accesos fallidos por IP…
const FAIL_WINDOW_S = 15 * 60;        // …cada 15 minutos
const MAX_SIGNUPS = 5;                // cuentas nuevas por IP…
const SIGNUP_WINDOW_S = 24 * 60 * 60; // …al día

// Cada operación comprueba el acceso y actúa en un solo guion. Así dos dispositivos no se pisan y, además, se
// ejecuta siempre en la base principal: una lectura suelta puede ir a una réplica atrasada, que justo después
// de crear la cuenta todavía no la conoce y contestaría «no autorizado».
const REGISTER_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
redis.call('HSET', KEYS[1], 'verifier', ARGV[1], 'rev', 1, 'blob', ARGV[2], 'at', ARGV[3])
return 1`;
const GET_SCRIPT = `
if redis.call('HGET', KEYS[1], 'verifier') ~= ARGV[1] then return {-1, 0, ''} end
return {1, redis.call('HGET', KEYS[1], 'rev'), redis.call('HGET', KEYS[1], 'blob')}`;
const DELETE_SCRIPT = `
if redis.call('HGET', KEYS[1], 'verifier') ~= ARGV[1] then return -1 end
return redis.call('DEL', KEYS[1])`;
// Con ARGV[5] cambia también la clave de acceso, en el mismo paso que los datos cifrados con la nueva:
// nunca quedan unos con la clave de los otros.
const PUT_SCRIPT = `
if redis.call('HGET', KEYS[1], 'verifier') ~= ARGV[1] then return {-1, 0} end
local rev = tonumber(redis.call('HGET', KEYS[1], 'rev') or '0')
if rev ~= tonumber(ARGV[2]) then return {0, rev} end
redis.call('HSET', KEYS[1], 'rev', rev + 1, 'blob', ARGV[3], 'at', ARGV[4])
if ARGV[5] then redis.call('HSET', KEYS[1], 'verifier', ARGV[5]) end
return {1, rev + 1}`;

async function redis(...command) {
  const res = await fetch(REDIS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  const json = await res.json();
  if (json.error) throw new Error(json.error);
  return json.result;
}

async function sha256hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Se apunta el intento ANTES de mirarlo, en un solo paso: así tampoco se salta el tope con peticiones a la vez.
// Si el intento era bueno, se descuenta después.
const HIT_SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return n`;
const REFUND_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 1 then return redis.call('DECR', KEYS[1]) end
return 0`;
const hit = (key, seconds) => redis('EVAL', HIT_SCRIPT, 1, key, seconds);
const refund = (key) => redis('EVAL', REFUND_SCRIPT, 1, key);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ configured: !!(REDIS_URL && REDIS_TOKEN) });
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!REDIS_URL || !REDIS_TOKEN) return res.status(503).json({ error: 'not-configured' });

  let body = req.body || {};
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const { action, user, auth, blob } = body;
  const badBlob = () => typeof blob !== 'string' || blob.length > MAX_BLOB || !BLOB.test(blob);
  if (typeof user !== 'string' || typeof auth !== 'string' || !HEX64.test(user) || !HEX64.test(auth)) {
    return res.status(400).json({ error: 'bad-request' });
  }

  const key = `pss:acct:${user}`;
  try {
    const verifier = await sha256hex(auth);
    // Vercel escribe estas cabeceras: quien llama no puede inventárselas.
    const ip = String(req.headers?.['x-real-ip'] || req.headers?.['x-forwarded-for'] || 'desconocida').split(',')[0].trim()
      .replace(/^((?:[0-9a-f]*:){4}).*$/i, '$1'); // en IPv6, la red /64 entera
    const ipHash = await sha256hex(`passctrl-ip:${ip}`);
    const failKey = `pss:fail:${ipHash}`;
    // El límite va por IP y no por cuenta, para que nadie pueda dejar fuera al dueño fallando a propósito.
    if (await hit(failKey, FAIL_WINDOW_S) > MAX_FAILS) return res.status(429).json({ error: 'too-many' });

    if (action === 'register') {
      if (badBlob()) return res.status(400).json({ error: 'bad-request' });
      const signupKey = `pss:signup:${ipHash}`;
      if (await hit(signupKey, SIGNUP_WINDOW_S) > MAX_SIGNUPS) return res.status(429).json({ error: 'too-many-signups' });
      const created = await redis('EVAL', REGISTER_SCRIPT, 1, key, verifier, blob, Date.now());
      if (!created) {
        await refund(signupKey);
        return res.status(409).json({ error: 'exists' });
      }
      await refund(failKey);
      return res.status(200).json({ rev: 1 });
    }

    let reply;
    if (action === 'get') {
      const [ok, rev, saved] = await redis('EVAL', GET_SCRIPT, 1, key, verifier);
      if (ok === 1) reply = body.rev === Number(rev) ? { rev: Number(rev), same: true } : { rev: Number(rev), blob: saved };
    } else if (action === 'put') {
      if (badBlob() || !Number.isInteger(body.baseRev)) return res.status(400).json({ error: 'bad-request' });
      const { newAuth } = body;
      if (newAuth !== undefined && (typeof newAuth !== 'string' || !HEX64.test(newAuth))) return res.status(400).json({ error: 'bad-request' });
      const [ok, rev] = await redis('EVAL', PUT_SCRIPT, 1, key, verifier, body.baseRev, blob, Date.now(), ...(newAuth ? [await sha256hex(newAuth)] : []));
      if (ok === 1) reply = { rev };
      else if (ok === 0) reply = { conflict: true };
    } else if (action === 'delete') {
      if (await redis('EVAL', DELETE_SCRIPT, 1, key, verifier) === 1) reply = { ok: true };
    } else return res.status(400).json({ error: 'bad-action' });

    if (!reply) return res.status(401).json({ error: 'auth' }); // mismo error si no existe: no revela usuarios
    await refund(failKey);
    if (reply.conflict) return res.status(409).json({ error: 'conflict' });
    return res.status(200).json(reply);
  } catch (err) {
    console.error('almacén:', err.message);
    return res.status(502).json({ error: 'storage' });
  }
};
