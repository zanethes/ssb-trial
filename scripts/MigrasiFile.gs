/**
 * MIGRASI FILE (sekali jalan) — dijalankan di proyek Apps Script LAMA (yang berisi Code.gs lama).
 * Memindahkan foto profil, lampiran SPL, dan selfie terbaru dari Google Drive ke Supabase Storage,
 * dengan ID yang SAMA, sehingga data absensi/lembur hasil impor tetap menunjuk ke file yang benar.
 *
 * CARA PAKAI
 * 1. Di Apps Script lama: tambah file baru (+ > Script), tempel seluruh isi berkas ini, simpan.
 * 2. Isi SUPABASE_URL dan SERVICE_KEY di bawah (JANGAN dibagikan; hapus setelah selesai).
 * 3. Pilih fungsi `migrasiFile` > Run. Izinkan akses saat diminta.
 * 4. Jika log berakhir "BELUM SELESAI", jalankan lagi (melanjutkan dari posisi terakhir). Ulangi sampai muncul "SELESAI".
 * 5. Setelah selesai: hapus berkas ini dari proyek, dan jangan simpan kunci di mana pun.
 */
var MIG = {
  SUPABASE_URL: 'https://GANTI.supabase.co',   // Supabase > Project Settings > API > Project URL
  SERVICE_KEY: 'GANTI_DENGAN_SERVICE_ROLE_KEY', // Supabase > Project Settings > API > service_role / secret key
  BUCKET: 'ssb-files',
  SELFIE_HARI_TERAKHIR: 7,   // selfie lebih lama dari ini tidak dipindah (hemat penyimpanan). 0 = tidak pindahkan selfie
  MAKS_MENIT: 4.5            // batas waktu satu kali jalan
};

function migrasiFile() {
  var sp = PropertiesService.getScriptProperties();
  var folderId = sp.getProperty('FOLDER_ID');
  if (!folderId) throw new Error('FOLDER_ID tidak ditemukan di Script Properties.');
  var token = sp.getProperty('MIG_TOKEN');
  var it = token ? DriveApp.continueFileIterator(token) : DriveApp.getFolderById(folderId).getFiles();
  var t0 = Date.now(), ok = 0, lewat = 0, gagal = 0, rows = [];
  var cutoff = new Date(Date.now() - MIG.SELFIE_HARI_TERAKHIR * 86400000);
  var base = MIG.SUPABASE_URL.replace(/\/$/, '');
  var hdr = { Authorization: 'Bearer ' + MIG.SERVICE_KEY, apikey: MIG.SERVICE_KEY };

  function flush() {
    if (!rows.length) return;
    var r = UrlFetchApp.fetch(base + '/rest/v1/Files', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: hdr.Authorization, apikey: hdr.apikey, Prefer: 'resolution=merge-duplicates,return=minimal' },
      payload: JSON.stringify(rows)
    });
    if (r.getResponseCode() >= 300) { Logger.log('Gagal mencatat ' + rows.length + ' file: ' + r.getContentText().slice(0, 200)); gagal += rows.length; ok -= rows.length; }
    rows = [];
  }

  while (it.hasNext()) {
    if (Date.now() - t0 > MIG.MAKS_MENIT * 60000) {
      flush();
      sp.setProperty('MIG_TOKEN', it.getContinuationToken());
      Logger.log('BELUM SELESAI — terunggah ' + ok + ', dilewati ' + lewat + ', gagal ' + gagal + '. Jalankan lagi.');
      return;
    }
    var f = it.next(), name = f.getName();
    var isSelfie = /^(IN|OUT|MASUK|PULANG)-/i.test(name) || (!/^PROFIL-/.test(name) && !/^SPL-/.test(name));
    if (isSelfie && (MIG.SELFIE_HARI_TERAKHIR <= 0 || f.getDateCreated() < cutoff)) { lewat++; continue; }
    try {
      var blob = f.getBlob(), mime = blob.getContentType() || 'application/octet-stream';
      var up = UrlFetchApp.fetch(base + '/storage/v1/object/' + MIG.BUCKET + '/' + f.getId(), {
        method: 'post', contentType: mime, payload: blob.getBytes(), muteHttpExceptions: true,
        headers: { Authorization: hdr.Authorization, apikey: hdr.apikey, 'x-upsert': 'true' }
      });
      if (up.getResponseCode() >= 300) { gagal++; Logger.log('Gagal unggah ' + name + ': ' + up.getContentText().slice(0, 120)); continue; }
      rows.push({ id: f.getId(), name: name, mime: mime, size: f.getSize(), createdAt: f.getDateCreated().toISOString() });
      ok++;
      if (rows.length >= 25) flush();
    } catch (e) { gagal++; Logger.log('Galat ' + name + ': ' + e.message); }
  }
  flush();
  sp.deleteProperty('MIG_TOKEN');
  Logger.log('SELESAI — terunggah ' + ok + ', dilewati (selfie lama) ' + lewat + ', gagal ' + gagal + '.');
}

/** Opsional: mulai dari awal lagi. */
function migrasiReset() { PropertiesService.getScriptProperties().deleteProperty('MIG_TOKEN'); }
