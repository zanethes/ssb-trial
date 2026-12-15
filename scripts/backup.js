'use strict';
/**
 * Backup seluruh data ke satu file Excel (bisa diimpor kembali dengan scripts/import.js).
 *   node scripts/backup.js            -> backup/ssb-backup-YYYY-MM-DD.xlsx
 * Simpan hasilnya di tempat terpisah dari Supabase (mis. Google Drive akun lain, flashdisk, atau email ke diri sendiri).
 */
const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');
const { schema, pool } = require('./common');
(async () => {
  const S = schema(), db = pool(), wb = new ExcelJS.Workbook();
  for (const name of Object.keys(S)) {
    const cols = S[name], ws = wb.addWorksheet(name);
    ws.addRow(cols.map((c) => c.n));
    ws.getRow(1).font = { bold: true };
    const r = await db.query('select ' + cols.map((c) => '"' + c.n + '"').join(',') + ' from "' + name + '" order by "_seq"');
    r.rows.forEach((row) => ws.addRow(cols.map((c) => { const v = row[c.n]; return v === null || v === undefined ? '' : (c.t === 'b' ? (v ? 'TRUE' : 'FALSE') : v); })));
    console.log(name.padEnd(14), r.rows.length, 'baris');
  }
  const dir = path.join(__dirname, '..', 'backup'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, 'ssb-backup-' + new Date().toISOString().slice(0, 10) + '.xlsx');
  await wb.xlsx.writeFile(f);
  console.log('\nBackup tersimpan:', f);
  await db.end();
})().catch((e) => { console.error('GAGAL:', e.message); process.exit(1); });
