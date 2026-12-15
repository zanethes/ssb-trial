'use strict';
/** Endpoint API SSB MOBILE (Vercel Function). Frontend memanggil POST /api dengan JSON {token, action, p}. */
const R = require('../lib/runtime');
const H = require('../lib/handler');

let pool = null;
function ensureDb() {
  if (R.db) return;
  const { Pool } = require('pg');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL belum diatur di Vercel.');
  pool = new Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false }, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 8000 });
  pool.on('error', () => { /* koneksi menganggur putus: abaikan, pool membuat ulang */ });
  R.db = { query: (sql, params) => pool.query(sql, params) };
}

function readBody(req) {
  if (typeof req.body === 'string') return Promise.resolve(req.body);
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return Promise.resolve(JSON.stringify(req.body));
  if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body.toString('utf8'));
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > 6 * 1024 * 1024) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  // Frontend dan API satu domain (Vercel), jadi CORS tidak dibutuhkan. Izinkan hanya origin yang dikonfigurasi (opsional).
  const allow = process.env.ALLOWED_ORIGIN;
  if (allow) { res.setHeader('Access-Control-Allow-Origin', allow); res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS'); }
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method !== 'POST') { res.statusCode = 200; return res.end(JSON.stringify(H.info())); }
  let out;
  try {
    ensureDb();
    out = await H.handle(await readBody(req));
  } catch (e) {
    console.error('API error:', e && e.message);
    out = { ok: false, error: /DATABASE_URL/.test(String(e && e.message)) ? String(e.message) : 'Permintaan tidak valid.' };
  }
  res.statusCode = 200;
  res.end(JSON.stringify(out));
};
