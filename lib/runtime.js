/**
 * Lapisan platform untuk SSB MOBILE (versi Vercel + Supabase).
 * Menggantikan SpreadsheetApp / PropertiesService / CacheService / LockService / DriveApp / MailApp / UrlFetchApp
 * milik Google Apps Script. Semua fungsi akses data bersifat async (Postgres).
 */
'use strict';
const crypto = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');

const R = {
  schema: null, schemaVersion: '', db: null, storage: null,
  cacheImpl: null, fetchImpl: null, mailHook: null,
  als: new AsyncLocalStorage()
};

/* ---------- skema ---------- */
const _colsCache = {};
function cols(name) {
  if (!_colsCache[name]) {
    if (!R.schema[name]) throw new Error('Tabel tidak dikenal: ' + name);
    _colsCache[name] = R.schema[name].split(',').map((x) => { const p = x.split(':'); return { n: p[0], t: p[1] }; });
  }
  return _colsCache[name];
}
const pkOf = (name) => cols(name)[0].n;
const q = async (sql, params) => {
  try { return await R.db.query(sql, params || []); }
  catch (e) { console.error('DB error:', e && e.message, '| SQL:', String(sql).slice(0, 120)); throw new Error('Gangguan database sementara. Coba lagi sebentar.'); }
};
const ident = (s) => '"' + String(s).replace(/"/g, '""') + '"';

function conv(t, v) {
  if (t === 'n') {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return isNaN(n) ? null : n;
  }
  if (t === 'b') return v === true || v === 'TRUE' || v === 'true' || v === 't';
  if (v === null || v === undefined) return '';
  return String(v);
}
function rowToObj(c, r) {
  const o = {};
  for (let i = 0; i < c.length; i++) o[c[i].n] = conv(c[i].t, r[c[i].n]);
  return o;
}
function objVal(x, o) {
  const v = o[x.n];
  if (x.t === 'n') return (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v);
  if (x.t === 'b') return v === true;
  return (v === null || v === undefined) ? '' : String(v);
}
const colList = (c) => c.map((x) => ident(x.n)).join(',');

/* ---------- akses data ---------- */
async function readAll_(name) {
  const c = cols(name);
  const res = await q('select ' + colList(c) + ' from ' + ident(name) + ' order by "_seq"');
  return res.rows.map((r) => { const o = rowToObj(c, r); o._row = o[c[0].n]; return o; });
}

function specSql(spec, ci, params) {
  const col = ident(ci.n);
  const need = (v) => (v === null || v === undefined) ? null : String(v);
  switch (spec.op) {
    case 'eq': { const v = need(spec.val); if (v === null) return false; params.push(v); return col + ' = $' + params.length; }
    case 'equ': { const v = need(spec.val); if (v === null) return false; params.push(v); return 'upper(' + col + ') = $' + params.length; }
    case 'gte': { const v = need(spec.val); if (v === null) return false; params.push(v); return col + ' COLLATE "C" >= $' + params.length; }
    case 'range': {
      const a = need(spec.lo), b = need(spec.hi); if (a === null || b === null) return false;
      params.push(a); const i = params.length; params.push(b);
      return col + ' COLLATE "C" >= $' + i + ' and ' + col + ' COLLATE "C" <= $' + params.length;
    }
    case 'pre': { const v = need(spec.val); if (v === null) return false; params.push(v); return 'starts_with(' + col + ', $' + params.length + ')'; }
    default: return null;
  }
}

/** N baris terakhir, terbaru lebih dulu. */
async function readTail_(name, n) {
  const c = cols(name), pk = c[0].n;
  const res = await q('select ' + colList(c) + ' from ' + ident(name) + ' order by "_seq" desc limit ' + (Number(n) | 0));
  return res.rows.map((r) => { const o = rowToObj(c, r); o._row = o[pk]; return o; });
}
/** Ganti nilai satu kolom di seluruh baris. Mengembalikan jumlah baris berubah. */
async function renameColumn_(name, colName, oldV, newV) {
  cols(name);
  const res = await q('update ' + ident(name) + ' set ' + ident(colName) + ' = $1 where ' + ident(colName) + ' = $2', [String(newV), String(oldV)]);
  return res.rowCount || 0;
}

/** Baca baris yang nilai kolom `colName`-nya lolos `test`. `spec` (opsional) = padanan SQL dari `test` agar tidak memindai seluruh tabel. */
async function readWhere_(name, colName, test, spec) {
  const c = cols(name), pk = c[0].n;
  const ci = c.find((x) => x.n === colName);
  if (!ci) throw new Error('Kolom tidak ada: ' + colName);
  if (spec) {
    const params = [];
    const w = specSql(spec, ci, params);
    if (w === false) return [];
    if (w !== null) {
      const res = await q('select ' + colList(c) + ' from ' + ident(name) + ' where ' + w + ' order by "_seq"', params);
      const out = [];
      for (const r of res.rows) {
        const o = rowToObj(c, r);
        if (test(o[colName])) { o._row = o[pk]; out.push(o); }
      }
      return out;
    }
  }
  // tanpa padanan SQL: saring di JS lewat kolom kunci saja
  const keys = await q('select ' + ident(pk) + ' as k, ' + ident(colName) + ' as v from ' + ident(name) + ' order by "_seq"');
  const hit = [];
  for (const r of keys.rows) { if (test(conv(ci.t, r.v))) hit.push(r.k); }
  if (!hit.length) return [];
  const res = await q('select ' + colList(c) + ' from ' + ident(name) + ' where ' + ident(pk) + ' = any($1) order by "_seq"', [hit]);
  return res.rows.map((r) => { const o = rowToObj(c, r); o._row = o[pk]; return o; });
}

async function appendObjs_(name, objs) {
  if (!objs.length) return;
  const c = cols(name), pk = c[0].n;
  const per = Math.max(1, Math.floor(30000 / c.length));
  for (let s = 0; s < objs.length; s += per) {
    const part = objs.slice(s, s + per), params = [], tuples = [];
    for (const o of part) {
      const ph = [];
      for (const x of c) { params.push(objVal(x, o)); ph.push('$' + params.length); }
      tuples.push('(' + ph.join(',') + ')');
    }
    await q('insert into ' + ident(name) + ' (' + colList(c) + ') values ' + tuples.join(','), params);
  }
  for (const o of objs) o._row = o[pk];
}
async function appendObj_(name, obj) { await appendObjs_(name, [obj]); return obj; }

async function writeRow_(name, obj) {
  const c = cols(name), pk = c[0].n;
  const params = c.map((x) => objVal(x, obj));
  const sets = c.map((x, i) => ident(x.n) + ' = $' + (i + 1)).join(',');
  params.push(obj._row !== undefined && obj._row !== null && obj._row !== true ? obj._row : obj[pk]);
  const res = await q('update ' + ident(name) + ' set ' + sets + ' where ' + ident(pk) + ' = $' + params.length, params);
  if (!res.rowCount) await appendObjs_(name, [obj]);
  obj._row = obj[pk];
}

async function deleteRow_(name, obj) {
  const pk = pkOf(name);
  await q('delete from ' + ident(name) + ' where ' + ident(pk) + ' = $1', [obj._row !== undefined ? obj._row : obj[pk]]);
}

/** Ganti seluruh isi tabel. Baris yang sudah ada (punya _row) dianggap tidak berubah; baris baru disisipkan, yang hilang dihapus. */
async function rewriteAll_(name, objs) {
  const pk = pkOf(name);
  const keep = new Set(), fresh = [];
  for (const o of objs) { if (o._row !== undefined && o._row !== null) keep.add(String(o._row)); else fresh.push(o); }
  const cur = await q('select ' + ident(pk) + ' as k from ' + ident(name));
  const del = cur.rows.map((r) => r.k).filter((k) => !keep.has(String(k)));
  for (let i = 0; i < del.length; i += 5000) await q('delete from ' + ident(name) + ' where ' + ident(pk) + ' = any($1)', [del.slice(i, i + 5000)]);
  await appendObjs_(name, fresh);
}

/* ---------- properti, cache, lock ---------- */
const _propMem = {};
const props_ = () => ({
  async getProperty(k) {
    if (Object.prototype.hasOwnProperty.call(_propMem, k)) return _propMem[k];
    const env = process.env['SSB_' + k];
    if (env) return env;
    const r = await q('select "value" from "Props" where "key" = $1', [k]);
    const v = r.rows.length ? r.rows[0].value : null;
    if (v !== null) _propMem[k] = v;
    return v;
  },
  async setProperty(k, v) {
    await q('insert into "Props" ("key","value") values ($1,$2) on conflict ("key") do update set "value" = excluded."value"', [k, String(v)]);
    _propMem[k] = String(v);
  },
  async deleteProperty(k) { await q('delete from "Props" where "key" = $1', [k]); delete _propMem[k]; }
});

const CacheService = {
  getScriptCache() {
    if (R.cacheImpl) return R.cacheImpl;
    return {
      async get(k) {
        const r = await q('select "value" from "Cache" where "key" = $1 and "expires" > $2', [k, Date.now()]);
        return r.rows.length ? r.rows[0].value : null;
      },
      async put(k, v, sec) {
        await q('insert into "Cache" ("key","value","expires") values ($1,$2,$3) on conflict ("key") do update set "value" = excluded."value", "expires" = excluded."expires"', [k, String(v), Date.now() + (sec || 600) * 1000]);
        if (Math.random() < 0.02) await q('delete from "Cache" where "expires" < $1', [Date.now()]);
      },
      async remove(k) { await q('delete from "Cache" where "key" = $1', [k]); }
    };
  }
};

const LockService = {
  getScriptLock() {
    const owner = crypto.randomUUID();
    return {
      async waitLock(ms) {
        const t0 = Date.now();
        for (;;) {
          const now = Date.now();
          const r = await q('insert into "Locks" ("name","until","owner") values (\'main\', $1, $2) on conflict ("name") do update set "until" = $1, "owner" = $2 where "Locks"."until" < $3 returning "name"', [now + 35000, owner, now]);
          if (r.rows.length) return;
          if (Date.now() - t0 > ms) throw new Error('Lock timeout');
          await new Promise((res) => setTimeout(res, 40 + Math.floor(Math.random() * 40)));
        }
      },
      async releaseLock() { await q('update "Locks" set "until" = 0 where "name" = \'main\' and "owner" = $1', [owner]); }
    };
  }
};

/* ---------- Utilities (setara Apps Script) ---------- */
const sb = (buf) => Array.from(buf, (b) => (b > 127 ? b - 256 : b));
const toBuf = (x) => Buffer.isBuffer(x) ? x : (typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(Array.from(x, (b) => b & 255)));
const tzParts = (d, tz) => {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const o = {}; f.formatToParts(d).forEach((p) => { o[p.type] = p.value; });
  return o;
};
function formatDate(d, tz, pat) {
  const p = tzParts(d, tz);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const offMin = Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
  const sign = offMin < 0 ? '-' : '+', ab = Math.abs(offMin), oh = String(Math.floor(ab / 60)).padStart(2, '0'), om = String(ab % 60).padStart(2, '0');
  return pat.replace(/'([^']*)'|yyyy|MM|dd|HH|mm|ss|XXX/g, (m, lit) => {
    if (lit !== undefined) return lit;
    switch (m) { case 'yyyy': return p.year; case 'MM': return p.month; case 'dd': return p.day; case 'HH': return p.hour; case 'mm': return p.minute; case 'ss': return p.second; default: return sign + oh + ':' + om; }
  });
}
const Utilities = {
  DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
  getUuid: () => crypto.randomUUID(),
  formatDate,
  computeDigest: (alg, v) => sb(crypto.createHash('sha256').update(toBuf(v)).digest()),
  computeHmacSha256Signature: (v, k) => sb(crypto.createHmac('sha256', toBuf(k)).update(toBuf(v)).digest()),
  base64Encode: (b) => toBuf(b).toString('base64'),
  base64EncodeWebSafe: (b) => toBuf(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
  base64Decode: (s) => sb(Buffer.from(String(s), 'base64')),
  base64DecodeWebSafe: (s) => sb(Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
  newBlob: (bytes, mime, name) => ({ getBytes: () => sb(toBuf(bytes)), getDataAsString: () => toBuf(bytes).toString('utf8'), getContentType: () => mime, getName: () => name })
};
const Logger = { log: (...a) => console.log(...a) };

/* ---------- HTTP keluar ---------- */
const UrlFetchApp = {
  async fetch(url, opt) {
    if (R.fetchImpl) return R.fetchImpl(url, opt);
    opt = opt || {};
    const headers = Object.assign({}, opt.headers || {});
    if (opt.contentType) headers['Content-Type'] = opt.contentType;
    const res = await fetch(url, { method: (opt.method || 'get').toUpperCase(), headers, body: opt.payload, redirect: opt.followRedirects === false ? 'manual' : 'follow', signal: AbortSignal.timeout(25000) });
    const text = await res.text();
    const hd = {}; res.headers.forEach((v, k) => { hd[k] = v; });
    return { getResponseCode: () => res.status, getContentText: () => text, getHeaders: () => hd };
  }
};

/* ---------- Email ---------- */
const Mail = {
  async send(o) {
    if (R.mailHook) return R.mailHook(o);
    const brevo = process.env.BREVO_API_KEY, resend = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM || '';
    if (!(brevo || resend) || !from) throw new Error('Pengiriman email belum dikonfigurasi di server. Hubungi Admin.');
    const m = /^(.*?)\s*<([^>]+)>$/.exec(from), fromName = (o.name || (m && m[1]) || 'SSB MOBILE'), fromMail = m ? m[2] : from;
    let res;
    if (brevo) {
      res = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': brevo, 'content-type': 'application/json' }, body: JSON.stringify({ sender: { name: fromName, email: fromMail }, to: [{ email: o.to }], subject: o.subject, textContent: o.body }) });
    } else {
      res = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer ' + resend, 'content-type': 'application/json' }, body: JSON.stringify({ from: fromName + ' <' + fromMail + '>', to: [o.to], subject: o.subject, text: o.body }) });
    }
    if (!res.ok) throw new Error('Email gagal dikirim (HTTP ' + res.status + ').');
  }
};

/* ---------- File (foto selfie, SPL, foto profil) ---------- */
const BUCKET = 'ssb-files';
function defaultStorage() {
  const base = () => (process.env.SUPABASE_URL || '').replace(/\/$/, '') + '/storage/v1/object/' + BUCKET + '/';
  const hdr = () => ({ authorization: 'Bearer ' + process.env.SUPABASE_SERVICE_KEY, apikey: process.env.SUPABASE_SERVICE_KEY });
  return {
    async put(id, bytes, mime) {
      const r = await fetch(base() + id, { method: 'POST', headers: Object.assign({ 'content-type': mime || 'application/octet-stream', 'x-upsert': 'true' }, hdr()), body: bytes });
      if (!r.ok) throw new Error('Gagal menyimpan file (HTTP ' + r.status + ').');
    },
    async get(id) {
      const r = await fetch(base() + id, { headers: hdr() });
      if (!r.ok) return null;
      return Buffer.from(await r.arrayBuffer());
    },
    async del(id) { await fetch(base() + id, { method: 'DELETE', headers: hdr() }); },
    async delMany(ids) {
      const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '') + '/storage/v1/object/' + BUCKET;
      const r = await fetch(url, { method: 'DELETE', headers: Object.assign({ 'content-type': 'application/json' }, hdr()), body: JSON.stringify({ prefixes: ids }) });
      if (!r.ok) throw new Error('Gagal menghapus file lama (HTTP ' + r.status + ').');
    }
  };
}
const st = () => R.storage || (R.storage = defaultStorage());
const Files = {
  async save(b64, mime, name) {
    const id = crypto.randomUUID(), bytes = Buffer.from(String(b64), 'base64');
    await st().put(id, bytes, mime);
    await q('insert into "Files" ("id","name","mime","size","createdAt") values ($1,$2,$3,$4,$5)', [id, String(name || ''), String(mime || ''), bytes.length, new Date().toISOString()]);
    return id;
  },
  /** -> { id, name, mime, size, base64 } atau null */
  async get(id, withData) {
    const r = await q('select "id","name","mime","size" from "Files" where "id" = $1', [String(id)]);
    if (!r.rows.length) return null;
    const f = r.rows[0], o = { id: f.id, name: f.name, mime: f.mime, size: Number(f.size) };
    if (withData !== false) {
      const b = await st().get(id);
      if (!b) return null;
      o.base64 = b.toString('base64');
    }
    return o;
  },
  async trash(id) {
    try { await st().del(id); } catch (e) { /* abaikan */ }
    await q('delete from "Files" where "id" = $1', [String(id)]);
  }
};

/* ---------- pembantu transformasi async ---------- */
const AF = {
  async forEach(a, f) { for (let i = 0; i < a.length; i++) await f(a[i], i, a); },
  async map(a, f) { const o = []; for (let i = 0; i < a.length; i++) o.push(await f(a[i], i, a)); return o; },
  async filter(a, f) { const o = []; for (let i = 0; i < a.length; i++) { if (await f(a[i], i, a)) o.push(a[i]); } return o; },
  async some(a, f) { for (let i = 0; i < a.length; i++) { if (await f(a[i], i, a)) return true; } return false; },
  async every(a, f) { for (let i = 0; i < a.length; i++) { if (!(await f(a[i], i, a))) return false; } return true; },
  async reduce(a, f, init) { let acc = init, i = 0; if (arguments.length < 3) { acc = a[0]; i = 1; } for (; i < a.length; i++) acc = await f(acc, a[i], i, a); return acc; }
};
async function callAction_(fn, ctx, p) { return fn(ctx, p); }

/* ---------- memo per-permintaan (aman untuk permintaan bersamaan) ---------- */
const memoStore = () => { const s = R.als.getStore(); return s ? s.memo : (R._fallbackMemo || (R._fallbackMemo = {})); };
const _memo = new Proxy({}, {
  get: (t, k) => memoStore()[k],
  set: (t, k, v) => { memoStore()[k] = v; return true; },
  has: (t, k) => k in memoStore(),
  deleteProperty: (t, k) => { delete memoStore()[k]; return true; },
  ownKeys: () => Reflect.ownKeys(memoStore()),
  getOwnPropertyDescriptor: (t, k) => ({ enumerable: true, configurable: true, value: memoStore()[k] })
});

/** Hapus file lama sesuai masa simpan. Mengembalikan jumlah file yang dibersihkan. */
async function purgeOld(opt) {
  opt = opt || {};
  const day = 86400000, ymd = (n) => new Date(Date.now() - n * day + 7 * 3600000).toISOString().slice(0, 10);
  const limit = opt.limit || 400, out = { selfie: 0, spl: 0 };
  const targets = [
    ['selfie', 'Attendance', ['checkInSelfieId', 'checkOutSelfieId'], ymd(opt.selfieDays || 30)],
    ['spl', 'Overtime', ['splFileId'], ymd(opt.splDays || 90)]
  ];
  for (const [label, table, idCols, cutoff] of targets) {
    const cond = idCols.map((c) => ident(c) + " <> ''").join(' or ');
    const rows = (await q('select "id", ' + idCols.map(ident).join(',') + ' from ' + ident(table) + ' where "date" COLLATE "C" < $1 and (' + cond + ') order by "_seq" limit $2', [cutoff, limit])).rows;
    if (!rows.length) continue;
    const ids = []; rows.forEach((x) => idCols.forEach((c) => { if (x[c]) ids.push(x[c]); }));
    if (ids.length) {
      try { if (st().delMany) await st().delMany(ids); else for (const i of ids) await st().del(i); } catch (e) { out.error = e.message; continue; }
      await q('delete from "Files" where "id" = any($1)', [ids]);
    }
    const sets = idCols.map((c) => ident(c) + " = ''").join(',');
    await q('update ' + ident(table) + ' set ' + sets + ' where "id" = any($1)', [rows.map((x) => x.id)]);
    out[label] = ids.length;
  }
  return out;
}

R.setSchema = (schema, ver) => { R.schema = schema; R.schemaVersion = ver; };
R.purgeOld = purgeOld;
R.runRequest = (fn) => R.als.run({ memo: {} }, fn);
R.clearPropCache = () => { Object.keys(_propMem).forEach((k) => delete _propMem[k]); };
R.platform = { readTail_, renameColumn_, readAll_, readWhere_, appendObjs_, appendObj_, writeRow_, deleteRow_, rewriteAll_, props_, CacheService, LockService, Utilities, Logger, UrlFetchApp, Mail, Files, AF, callAction_, _memo, cols_: cols, conv_: conv };
module.exports = R;
