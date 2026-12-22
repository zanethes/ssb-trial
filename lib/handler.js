'use strict';
/** Penanganan permintaan API (setara doGet/doPost di Apps Script). */
const R = require('./runtime');
const core = require('./core');

async function handle(raw) {
  try {
    raw = raw || '';
    if (typeof raw !== 'string') raw = JSON.stringify(raw);
    if (raw.length > 45 * 1024 * 1024) throw new Error('too large');
    const body = JSON.parse(raw || '{}');
    if (!body || typeof body.action !== 'string') throw new Error('bad request');
    return await R.runRequest(() => core.api(typeof body.token === 'string' ? body.token : '', body.action, (body.p && typeof body.p === 'object') ? body.p : {}, typeof body.rid === 'string' ? body.rid : ''));
  } catch (err) {
    return { ok: false, error: 'Permintaan tidak valid.' };
  }
}
const info = () => ({ ok: true, app: 'SSB MOBILE API', note: 'Endpoint API. Gunakan aplikasi web resmi untuk login.' });
module.exports = { handle, info };
