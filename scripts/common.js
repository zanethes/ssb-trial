'use strict';
// Pembantu bersama untuk skrip impor / backup. Skema dibaca dari lib/core.js (SCHEMA).
const fs = require('fs');
const path = require('path');
function loadEnv() {
  // baca .env bila ada (DATABASE_URL=...)
  const f = path.join(__dirname, '..', '.env');
  if (fs.existsSync(f)) fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((l) => { const m = /^\s*([A-Z_]+)\s*=\s*(.*)\s*$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); });
}
function schema() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'core.js'), 'utf8');
  const m = /var SCHEMA = (\{[\s\S]*?\n\});/.exec(src);
  if (!m) throw new Error('SCHEMA tidak ditemukan di lib/core.js');
  const S = (new Function('return ' + m[1]))();
  const out = {};
  Object.keys(S).forEach((n) => { out[n] = S[n].split(',').map((x) => { const p = x.split(':'); return { n: p[0], t: p[1] }; }); });
  return out;
}
function pool() {
  loadEnv();
  const { Pool } = require('pg');
  if (!process.env.DATABASE_URL) { console.error('DATABASE_URL belum diatur. Buat file .env berisi:\nDATABASE_URL=postgresql://...'); process.exit(1); }
  return new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false }, max: 2 });
}
module.exports = { schema, pool, loadEnv };
