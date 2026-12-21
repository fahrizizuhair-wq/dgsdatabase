// ============================================================
//  INDEX ROUTE
//  Semua route aplikasi didaftarkan lewat folder routes/.
//  Urutan pendaftaran mengikuti urutan asli di server.js.
// ============================================================
module.exports = function (ctx) {
  require('./file-download')(ctx);
  require('./auth')(ctx);
  require('./admin')(ctx);
  require('./vendor-eo')(ctx);
  require('./harga-dasar')(ctx);
  require('./pengajuan-harga')(ctx);
  require('./catatan-keuangan')(ctx);
  require('./stok')(ctx);
  require('./laporan')(ctx);
  require('./surat-jalan')(ctx);
  require('./label')(ctx);
  require('./materi-approval')(ctx);
  require('./payment-request')(ctx);
  require('./user')(ctx);
  require('./lpj')(ctx);
  require('./data-master')(ctx);
  require('./guest')(ctx);
  require('./kasbon')(ctx);
};
