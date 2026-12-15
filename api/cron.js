'use strict';
/** Tugas harian (Vercel Cron): menjaga database tetap aktif dan membersihkan file lama agar penyimpanan gratis tidak penuh. */
const R = require('../lib/runtime');
module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== 'Bearer ' + secret) { res.statusCode = 401; return res.end('{"ok":false}'); }
  try {
    if (!R.db) {
      const { Pool } = require('pg');
      const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL || '') ? false : { rejectUnauthorized: false }, max: 2 });
      R.db = { query: (s, p) => pool.query(s, p) };
    }
    await R.db.query('select 1');
    const r = await R.purgeOld({ selfieDays: Number(process.env.RETENTION_SELFIE_DAYS) || 30, splDays: Number(process.env.RETENTION_SPL_DAYS) || 90 });
    await R.db.query('delete from "Cache" where "expires" < $1', [Date.now()]);
    res.end(JSON.stringify({ ok: true, dihapus: r }));
  } catch (e) { console.error('cron:', e.message); res.statusCode = 500; res.end(JSON.stringify({ ok: false, error: e.message })); }
};
