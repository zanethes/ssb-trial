'use strict';
/**
 * Impor data dari file Excel (unduhan Spreadsheet lama: File > Unduh > Microsoft Excel) ke Supabase.
 *   node scripts/import.js "SSB MOBILE - Database.xlsx"          (tabel yang sudah berisi dilewati)
 *   node scripts/import.js file.xlsx --timpa                      (kosongkan lalu isi ulang semua tabel di file)
 * Nama sheet harus sama dengan nama tabel (Users, Employees, Attendance, dst.). Sheet yang tidak ada dilewati.
 */
const ExcelJS = require('exceljs');
const { schema, pool } = require('./common');

const TZ_OFFSET_MIN = 7 * 60;
function iso(d) { // Date -> 'yyyy-MM-ddTHH:mm:ss+07:00' (waktu Jakarta)
  const t = new Date(d.getTime() + TZ_OFFSET_MIN * 60000), p = (n) => String(n).padStart(2, '0');
  return t.getUTCFullYear() + '-' + p(t.getUTCMonth() + 1) + '-' + p(t.getUTCDate()) + 'T' + p(t.getUTCHours()) + ':' + p(t.getUTCMinutes()) + ':' + p(t.getUTCSeconds()) + '+07:00';
}
function cell(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return iso(v);
  if (typeof v === 'object') { if (v.text !== undefined) return String(v.text); if (v.result !== undefined) return cell(v.result); if (v.richText) return v.richText.map((x) => x.text).join(''); return String(v); }
  return v;
}
function convert(t, v) {
  v = cell(v);
  if (t === 'n') { if (v === '') return null; const n = Number(String(v).replace(',', '.')); return isNaN(n) ? null : n; }
  if (t === 'b') return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1';
  if (v instanceof Date) return iso(v);
  return String(v);
}

(async () => {
  const file = process.argv[2], force = process.argv.includes('--timpa');
  if (!file) { console.error('Pakai: node scripts/import.js file.xlsx [--timpa]'); process.exit(1); }
  const S = schema(), db = pool();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const report = [];
  for (const name of Object.keys(S)) {
    const ws = wb.getWorksheet(name);
    if (!ws) { report.push([name, '-', 'sheet tidak ada, dilewati']); continue; }
    const cols = S[name];
    const head = []; ws.getRow(1).eachCell({ includeEmpty: true }, (c, i) => { head[i] = String(cell(c.value)).trim(); });
    const idx = cols.map((c) => head.indexOf(c.n));
    const rows = [];
    ws.eachRow({ includeEmpty: false }, (row, rn) => {
      if (rn === 1) return;
      const vals = cols.map((c, k) => (idx[k] > 0 ? convert(c.t, row.getCell(idx[k]).value) : convert(c.t, '')));
      if (vals.every((v, k) => v === '' || v === null || v === false)) return; // baris kosong
      rows.push(vals);
    });
    const cnt = (await db.query('select count(*)::int n from "' + name + '"')).rows[0].n;
    if (cnt > 0 && !force) { report.push([name, rows.length, 'tabel sudah berisi ' + cnt + ' baris, dilewati (pakai --timpa untuk menimpa)']); continue; }
    if (force) await db.query('delete from "' + name + '"');
    // lewati baris tanpa kunci utama & hilangkan duplikat kunci (ambil yang terakhir)
    const seen = new Map(); rows.forEach((r) => { if (r[0] !== '' && r[0] !== null) seen.set(String(r[0]), r); });
    const uniq = Array.from(seen.values());
    const colSql = cols.map((c) => '"' + c.n + '"').join(',');
    const per = Math.max(1, Math.floor(30000 / cols.length));
    let done = 0;
    for (let s = 0; s < uniq.length; s += per) {
      const part = uniq.slice(s, s + per), params = [], tuples = [];
      for (const r of part) { const ph = r.map((v) => { params.push(v); return '$' + params.length; }); tuples.push('(' + ph.join(',') + ')'); }
      await db.query('insert into "' + name + '" (' + colSql + ') values ' + tuples.join(',') + ' on conflict do nothing', params);
      done += part.length;
    }
    report.push([name, rows.length, 'diimpor ' + done + (rows.length !== uniq.length ? ' (kunci ganda dibuang: ' + (rows.length - uniq.length) + ')' : '')]);
  }
  console.log('\nTabel'.padEnd(16) + 'Baris di Excel'.padEnd(16) + 'Hasil');
  report.forEach((r) => console.log(String(r[0]).padEnd(15) + String(r[1]).padEnd(16) + r[2]));
  const fin = await db.query('select (select count(*) from "Users")::int u, (select count(*) from "Employees")::int e');
  console.log('\nDi database sekarang: ' + fin.rows[0].u + ' akun login, ' + fin.rows[0].e + ' karyawan.');
  await db.end();
})().catch((e) => { console.error('GAGAL:', e.message); process.exit(1); });
