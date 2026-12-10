// ============================================================
//  KONFIGURASI KATEGORI CATATAN KEUANGAN
// ------------------------------------------------------------
//  CARA MENAMBAH / MENGUBAH KATEGORI:
//  Cukup tambah atau edit SATU BARIS NAMA di salah satu daftar
//  di bawah ini (mirip menambah <option> pada <select>).
//
//    PENGELUARAN  -> muncul hanya di transaksi pengeluaran
//    PEMASUKAN    -> muncul hanya di transaksi pemasukan
//    BERSAMA      -> muncul di keduanya
//
//  Warna dan ikon untuk grafik dibuat otomatis. Jika ingin
//  warna/ikon tertentu, tambahkan override di META_KATEGORI.
//  Setelah mengubah daftar, restart server.
//
//  Tidak perlu mengubah server.js, view EJS, atau CSS lagi.
// ============================================================

const PENGELUARAN = [
  'Transportasi',
  'Belanja',
  'Tagihan',
  'Tol',
  'Parkir',
  'Bensin Mobil',
  'Bensin Motor',
  'Pelunasan',
  'DP',
  'Biaya Meals',
  'Ongkir',
  'Biaya Produksi',
  'Biaya Oprasional',
  

  
  // 'Biaya Produksi',  <-- contoh penambahan kategori
];

const PEMASUKAN = [
  'Anggaran Kasbon',
  'Pencairan Kembali',
];

const BERSAMA = [
  'Lainnya',
];

// Warna & ikon opsional. Tidak wajib diisi untuk kategori baru.
const META_KATEGORI = {
  'Anggaran Kasbon': { warna: '#33a849', ikon: 'banknote' },
  'Pencairan Kembali': { warna: '#e8df37', ikon: 'rotate-ccw' },
  'Makan & Minum': { warna: 'rgb(120, 114, 146)', ikon: 'utensils' },
  Transportasi: { warna: '#803232', ikon: 'car' },
  Belanja: { warna: '#d32f2f', ikon: 'shopping-bag' },
  Tagihan: { warna: 'rgb(172, 35, 35)', ikon: 'receipt' },
  'Gaji/Pendapatan': { warna: '#346939', ikon: 'wallet' },
  Lainnya: { warna: '#4e4e4e', ikon: 'ellipsis' },
};

const KATEGORI_DEFAULT = 'Lainnya';

const PALETTE_WARNA = [
  '#0ea5e9', // Sky Blue (belum dipakai di META_KATEGORI)
  '#f97316', // Warm Orange (memperkaya spektrum hangat)
  '#14b8a6', // Teal (seimbang di antara hijau & biru)
  '#ec4899', // Rose Pink (pembeda jelas dari ungu & merah)
  '#6366f1', // Indigo
  '#a855f7', // Purple
  '#84cc16', // Lime
  '#06b6d4', // Cyan
  '#d97706', // Amber
  '#64748b', // Slate
];

let penunjukWarna = 0;
const warnaTerpakai = new Set(
  Object.values(META_KATEGORI)
    .map((meta) => meta.warna)
    .filter(Boolean),
);

function warnaOtomatis() {
  if (warnaTerpakai.size >= PALETTE_WARNA.length) return '#64748b';
  let warna = PALETTE_WARNA[penunjukWarna % PALETTE_WARNA.length];
  while (warnaTerpakai.has(warna)) {
    penunjukWarna += 1;
    warna = PALETTE_WARNA[penunjukWarna % PALETTE_WARNA.length];
  }
  penunjukWarna += 1;
  warnaTerpakai.add(warna);
  return warna;
}

function bangunKategori(daftar, jenis) {
  return daftar.map((nama) => {
    const namaBersih = String(nama || '').trim();
    const meta = META_KATEGORI[namaBersih] || {};
    return {
      nama: namaBersih,
      jenis,
      warna: meta.warna || warnaOtomatis(),
      ikon: meta.ikon || 'circle',
    };
  });
}

const KATEGORI = [
  ...bangunKategori(PENGELUARAN, 'expense'),
  ...bangunKategori(PEMASUKAN, 'income'),
  ...bangunKategori(BERSAMA, 'both'),
].filter((item, indeks, semua) => semua.findIndex((k) => k.nama === item.nama) === indeks);

function daftarKategori(jenis) {
  if (jenis !== 'income' && jenis !== 'expense') return KATEGORI.slice();
  return KATEGORI.filter((item) => item.jenis === jenis || item.jenis === 'both');
}

function metaKategori(nama) {
  return (
    KATEGORI.find((item) => item.nama === String(nama || '')) || {
      nama: String(nama || KATEGORI_DEFAULT),
      jenis: 'both',
      warna: '#64748b',
      ikon: 'ellipsis',
    }
  );
}

function validasiKategori(nama, jenis) {
  const meta = KATEGORI.find((item) => item.nama === String(nama || ''));
  if (!meta) return KATEGORI_DEFAULT;
  if (meta.jenis === 'both' || meta.jenis === jenis) return meta.nama;
  return KATEGORI_DEFAULT;
}

module.exports = {
  KATEGORI,
  KATEGORI_DEFAULT,
  daftarKategori,
  metaKategori,
  validasiKategori,
};
