// ============================================================
//  DEPENDENCIES
// ============================================================
require('dotenv').config();
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4']);
} catch (e) {}
const express = require('express');
const app = express();
const mongoose = require('mongoose');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const puppeteer = require('puppeteer');
const ExcelJS = require('exceljs');
const { wrapText } = require('./utils/textWrap');
const { buildPrWorkbook } = require('./utils/pr-excel');
const realtime = require('./utils/realtime');
const PORT = process.env.PORT || 3000;

// ============================================================
// 1. SETUP UTAMA & VIEW ENGINE (HARUS DI PALING ATAS)
// ============================================================
app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
// Static dipasang setelah global access control (lihat app.use(express.static(...))
// di bawah) supaya berkas non-gambar di /uploads tidak bisa lolos tanpa login.

// ============================================================
//  GRIDFS CLOUD STORAGE (FILE TETAP AMAN SAAT SERVER RESTART / SLEEP)
// ============================================================
let gridfsBucket = null;

const getMimeType = (filename) => {
  const ext = path.extname(filename).toLowerCase();
  const mimeTypes = {
    '.pdf': 'application/pdf',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.jfif': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xls': 'application/vnd.ms-excel',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.txt': 'text/plain',
  };
  return mimeTypes[ext] || 'application/octet-stream';
};

// Perbaiki nama berkas asli dari multer (busboy membaca nama sebagai latin1)
function namaBerkasAsli(nama) {
  if (!nama) return 'berkas';
  const asli = String(nama);
  try {
    const hasil = Buffer.from(asli, 'latin1').toString('utf8');
    if (hasil.includes('\uFFFD')) return asli;
    // Karakter kontrol menandakan nama sudah berupa UTF-8 yang benar
    if (/[\u0000-\u001F]/.test(hasil) && !/[\u0000-\u001F]/.test(asli)) return asli;
    return hasil;
  } catch (err) {
    return asli;
  }
}

// Header unduhan agar browser memakai nama dokumen asli
function headerUnduhan(nama) {
  const aman = String(nama || 'berkas').replace(/[\r\n"]/g, '_');
  const cadangan = aman.replace(/[^\x20-\x7E]/g, '_');
  return `attachment; filename="${cadangan}"; filename*=UTF-8''${encodeURIComponent(aman)}`;
}

// Prefiks kode pengajuan sesuai kategori dokumen
function prefiksPengajuan(kategori) {
  const teks = String(kategori || '').toUpperCase();
  if (teks.includes('PURCHASE ORDER') || /\(\s*PO\s*\)/.test(teks) || /\bPO\b/.test(teks)) return 'PO';
  if (teks.includes('PERTANGGUNGJAWABAN') || teks.includes('LPJ')) return 'LPJ';
  return 'PR';
}

// Nomor pengajuan memakai tanggal permohonan: PREFIX-YYYY-DDMM
function nomorPengajuanBaru(kategori, tanggal) {
  const d = tanggal instanceof Date ? tanggal : new Date(tanggal || Date.now());
  const tgl = isNaN(d.getTime()) ? new Date() : d;
  const dd = String(tgl.getDate()).padStart(2, '0');
  const mm = String(tgl.getMonth() + 1).padStart(2, '0');
  return `${prefiksPengajuan(kategori)}-${tgl.getFullYear()}-${dd}${mm}`;
}

// Simpan file lokal ke MongoDB Atlas GridFS
async function saveFileToGridFS(filename, filePath, mimetype) {
  if (!gridfsBucket || !filePath || !fs.existsSync(filePath)) return;
  try {
    const existing = await gridfsBucket.find({ filename }).toArray();
    if (existing && existing.length > 0) return; // sudah ada di cloud

    return new Promise((resolve, reject) => {
      const uploadStream = gridfsBucket.openUploadStream(filename, {
        contentType: mimetype || getMimeType(filename),
      });
      const readStream = fs.createReadStream(filePath);
      readStream
        .pipe(uploadStream)
        .on('finish', () => resolve(true))
        .on('error', (err) => reject(err));
    });
  } catch (err) {
    console.error(`Gagal mencadangkan file ${filename} ke GridFS:`, err.message);
  }
}

// Helper auto-sync req.file & req.files
async function syncReqFilesToGridFS(req) {
  try {
    if (req.file) {
      await saveFileToGridFS(req.file.filename, req.file.path, req.file.mimetype);
    }
    if (req.files && Array.isArray(req.files)) {
      for (const f of req.files) {
        await saveFileToGridFS(f.filename, f.path, f.mimetype);
      }
    }
  } catch (err) {
    console.error('Error auto-sync file upload ke cloud:', err.message);
  }
}

// Sinkronisasi otomatis file lokal lama ke MongoDB Atlas di background
async function syncLocalUploadsToMongo() {
  try {
    if (!gridfsBucket) return;
    const uploadDir = path.join(__dirname, 'public/uploads');
    if (!fs.existsSync(uploadDir)) return;

    const filesOnDisk = fs.readdirSync(uploadDir).filter((f) => !f.startsWith('.'));
    const existingInDb = await gridfsBucket.find({}, { projection: { filename: 1 } }).toArray();
    const existingSet = new Set(existingInDb.map((d) => d.filename));

    let count = 0;
    for (const filename of filesOnDisk) {
      if (!existingSet.has(filename)) {
        const fullPath = path.join(uploadDir, filename);
        try {
          const stat = fs.statSync(fullPath);
          if (stat.isFile()) {
            await saveFileToGridFS(filename, fullPath);
            existingSet.add(filename);
            count++;
          }
        } catch (e) {}
      }
    }
    if (count > 0) {
      console.log(`[Cloud Backup] Berhasil mencadangkan ${count} file lokal ke MongoDB Atlas secara permanen.`);
    }
  } catch (err) {
    console.error('[Cloud Backup Sync Error]', err.message);
  }
}

// ============================================================
//  MODEL IMPORTS
// ============================================================
const Admin = require('./models/Admin');
const Vendor = require('./models/Vendor');
const VendorEO = require('./models/VendorEO');
const HargaDasar = require('./models/HargaDasar');
const ProjectHargaDasar = require('./models/ProjectHargaDasar');
const PengajuanHarga = require('./models/PengajuanHarga');
const ProjectPengajuanHarga = require('./models/ProjectPengajuanHarga');
const ProjectCatatanKeuangan = require('./models/ProjectCatatanKeuangan');
const TransaksiCatatanKeuangan = require('./models/TransaksiCatatanKeuangan');
const Kasbon = require('./models/Kasbon');
const catatanKeuanganConfig = require('./config/catatan-keuangan');
const CatatanKeuanganKategori = require('./models/CatatanKeuanganKategori');

const CK_PALETTE_WARNA = ['#0ea5e9','#f97316','#14b8a6','#ec4899','#6366f1','#a855f7','#84cc16','#06b6d4','#d97706','#64748b'];
function ckWarnaOtomatis(nama, dipakai) {
  let hash = 0; const str = String(nama||'');
  for (let i=0;i<str.length;i++) hash = ((hash<<5)-hash) + str.charCodeAt(i);
  let idx = Math.abs(hash) % CK_PALETTE_WARNA.length;
  for (let i=0;i<CK_PALETTE_WARNA.length;i++) {
    const c = CK_PALETTE_WARNA[(idx+i)%CK_PALETTE_WARNA.length];
    if (!dipakai.has(c)) { dipakai.add(c); return c; }
  }
  return '#64748b';
}
async function getKategoriCatatanKeuangan() {
  const base = catatanKeuanganConfig.KATEGORI.map(k => ({ ...k }));
  const dipakai = new Set(base.map(k => k.warna).filter(Boolean));
  let custom = [];
  try { custom = await CatatanKeuanganKategori.find().sort({ createdAt: 1, nama: 1 }).lean(); } catch (e) { custom = []; }
  custom.forEach(item => {
    const nama = String(item.nama || '').trim();
    const jenis = ['expense','income','both'].includes(item.jenis) ? item.jenis : 'expense';
    if (!nama) return;
    if (base.find(k => k.nama.toLowerCase() === nama.toLowerCase())) return;
    base.push({ nama, jenis, warna: ckWarnaOtomatis(nama, dipakai), ikon: 'circle' });
  });
  return base;
}
function daftarKategoriCK(list, jenis) {
  if (jenis !== 'income' && jenis !== 'expense') return list.slice();
  return list.filter(item => item.jenis === jenis || item.jenis === 'both');
}
function validasiKategoriCK(list, nama, jenis) {
  const meta = list.find(item => item.nama === String(nama || ''));
  if (!meta) return catatanKeuanganConfig.KATEGORI_DEFAULT;
  if (meta.jenis === 'both' || meta.jenis === jenis) return meta.nama;
  return catatanKeuanganConfig.KATEGORI_DEFAULT;
}
const Laporan = require('./models/Laporan');
const StokMasuk = require('./models/StokMasuk');
const StokKeluar = require('./models/StokKeluar');
const StokOpname = require('./models/StokOpname');
const DataBahanKain = require('./models/DataBahanKain');
const User = require('./models/User');
const SuratJalan = require('./models/SuratJalan');
const LabelPengiriman = require('./models/LabelPengiriman');
const Lpj = require('./models/Lpj');
const MateriApproval = require('./models/MateriApproval');
const PaymentRequest = require('./models/PaymentRequest');
const GudangKategori = require('./models/GudangKategori');
const GudangItem = require('./models/GudangItem');
const { buildLpjWorkbook } = require('./utils/lpj-excel');

// ============================================================
//  DATABASE CONNECTION
// ============================================================
const mongoUri =
  process.env.MONGO_URI ||
  'mongodb+srv://fahrizizuhair_db_user:QTzFx9ErXbkYCf5O@cluster0.xp4d3tt.mongodb.net/kiosk_sblk_db?retryWrites=true&w=majority';

// Session — HARUS sebelum seluruh route supaya penjaga akses global bisa
// membaca req.session, termasuk route unduhan yang terdaftar lebih awal.
app.use(
  session({
    secret: 'rahasia-negara-perusahaan-dgs',
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      mongoUrl: mongoUri,
    }),
    cookie: { secure: false, maxAge: 1000 * 60 * 60 * 24 }, // 24 jam
  }),
);

// ============================================================
//  GLOBAL ACCESS CONTROL — SEMUA MENU ADMIN/USER WAJIB LOGIN
// ============================================================
const PUBLIC_EXACT_PATHS = new Set([
  '/',
  '/login',
  '/login-admin',
  '/login-user',
  '/register-admin',
  '/register-user',
  '/forgot-password',
  '/reset-password',
  '/logout',
  '/favicon.ico',
  '/realtime/events',
  '/dashboard-guest',
]);

const ADMIN_PREFIX_PATHS = [
  '/dashboard-admin',
  '/admin',
  '/harga-dasar',
  '/stok-masuk',
  '/stok-keluar',
  '/stok-opname',
  '/laporan',
  '/surat-jalan-admin',
  '/label-admin',
  '/materi-approval-admin',
  '/payment-request-admin',
  '/lpj-admin',
  '/stok-gudang-admin',
  '/data-kain-admin',
  '/vendor-eo-admin',
  '/kasbon-admin',
  '/pengajuan-harga',
  '/catatan-keuangan',
];

// Endpoint POST di bawah prefix admin yang memang dipakai bersama oleh user.
// (Form user lama mempost ke /pengajuan-harga/* dan /catatan-keuangan/*.)
const SHARED_POST_PATHS = new Set([
  '/pengajuan-harga/project/add',
  '/pengajuan-harga/project/edit/:id',
  '/pengajuan-harga/project/delete/:id',
  '/pengajuan-harga/simpan',
  '/pengajuan-harga/duplikat',
  '/pengajuan-harga/edit',
  '/pengajuan-harga/hapus',
  '/catatan-keuangan/project/add',
  '/catatan-keuangan/budget/save',
  '/catatan-keuangan/transaksi/add',
  '/catatan-keuangan/transaksi/edit',
  '/catatan-keuangan/transaksi/delete',
  '/catatan-keuangan/transaksi/kosongkan',
  '/catatan-keuangan/kategori/add',
]);

const PUBLIC_IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg', '.ico']);

function matchesPath(requestPath, prefix) {
  return requestPath === prefix || requestPath.startsWith(prefix + '/');
}


// Sumber kebenaran peran: sesi login. Jangan pernah menebak dari halaman.
function peranDariSesi(req) {
  if (req && req.session && req.session.isAdmin) return 'admin';
  if (req && req.session && req.session.isUser) return 'user';
  return 'guest';
}

// Peran yang melekat pada URL. Dipakai supaya halaman user tetap user walau
// session menyimpan isAdmin (atau sebaliknya), sehingga sidebar/redirect tidak berpindah peran.
function peranDariPath(requestPath) {
  const p = String(requestPath || '').split('?')[0].toLowerCase();
  const seg = p.split('/')[1] || '';
  if (seg.endsWith('-admin') || ADMIN_PREFIX_PATHS.some((prefix) => matchesPath(p, prefix))) return 'admin';
  if (seg.endsWith('-user') || p.startsWith('/guest')) return 'user';
  if (p === '/admin' || p.startsWith('/admin/')) return 'admin';
  if (p === '/user' || p.startsWith('/user/')) return 'user';
  return '';
}

function peranHalaman(req) {
  return peranDariPath(req && (req.path || req.originalUrl)) || peranDariSesi(req);
}

function isPublicPath(requestPath) {
  if (PUBLIC_EXACT_PATHS.has(requestPath)) return true;
  if (matchesPath(requestPath, '/guest')) return true;
  if (matchesPath(requestPath, '/katalog-vendor')) return true;
  if (matchesPath(requestPath, '/css') || matchesPath(requestPath, '/js') || matchesPath(requestPath, '/images')) {
    return true;
  }
  if (matchesPath(requestPath, '/uploads')) {
    return PUBLIC_IMAGE_EXT.has(path.extname(requestPath).toLowerCase());
  }
  return false;
}

function requiredRole(requestPath, method) {
  const p = String(requestPath || '').toLowerCase();
  const m = String(method || 'GET').toUpperCase();
  if (m !== 'GET' && SHARED_POST_PATHS.has(p)) return 'authenticated';
  return ADMIN_PREFIX_PATHS.some((prefix) => matchesPath(p, prefix)) ? 'admin' : 'authenticated';
}

// Kembali ke halaman asal dengan aman:
// 1. ?back= / ?kembali= (dari link detail)  2. referer same-origin & peran sama
// 3. fallback berdasarkan peran halaman. Referer lintas peran ditolak supaya
//    user tidak tiba-tiba di halaman admin (atau sebaliknya).
function backUrlAman(req, fallback) {
  const pathSekarang = String((req && req.path) || String((req && req.originalUrl) || '/').split('?')[0] || '/').toLowerCase();
  const peranSekarang = peranHalaman(req) || peranDariSesi(req);
  const fallbackAman =
    typeof fallback === 'string' && fallback.startsWith('/') && !fallback.startsWith('//')
      ? fallback
      : peranSekarang === 'admin'
        ? '/dashboard-admin'
        : '/dashboard';

  const host = String(req && req.get && req.get('host') ? req.get('host') : 'localhost');
  const origin = `${(req && req.protocol) || 'http'}://${host}`;
  const kandidat = [];

  if (req && req.query && (req.query.back || req.query.kembali)) {
    kandidat.push(String(req.query.back || req.query.kembali).trim());
  }
  const referer = String((req && req.headers && (req.headers.referer || req.headers.referrer)) || '');
  if (referer) {
    try {
      const diUrai = new URL(referer, origin);
      if (diUrai.origin === origin) kandidat.push(diUrai.pathname + diUrai.search);
    } catch (e) {
      // referer tidak valid -> abaikan
    }
  }

  for (const nilai of kandidat) {
    if (!nilai) continue;
    let url;
    try {
      url = new URL(nilai, origin);
    } catch (e) {
      continue;
    }
    if (url.origin !== origin) continue;
    const target = String(url.pathname || '/');
    if (!target.startsWith('/') || target.startsWith('//')) continue;
    if (target === pathSekarang || target === '/' || target === '/login' || target === '/logout') continue;
    const peranTarget = peranDariPath(target);
    if (peranTarget && peranTarget !== peranSekarang) continue;
    return target + (url.search || '');
  }

  return fallbackAman;
}

function wantsJson(req) {
  const accept = String(req.get && req.get('Accept') ? req.get('Accept') : '');
  const requestedBy = String(req.get && req.get('X-Requested-With') ? req.get('X-Requested-With') : '');
  const fetchMode = String(req.get && req.get('Sec-Fetch-Mode') ? req.get('Sec-Fetch-Mode') : '');
  return accept.includes('application/json') || requestedBy === 'XMLHttpRequest' || fetchMode === 'cors';
}

app.use((req, res, next) => {
  const requestPath = String(req.path || req.originalUrl.split('?')[0] || '/').toLowerCase();

  if (isPublicPath(requestPath)) return next();

  // Cegah halaman terotentikasi tersimpan di cache browser/back-button.
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    Expires: '0',
  });

  if (req.session) {
    const peranSesi = peranDariSesi(req);
    if (req.session.role !== peranSesi) req.session.role = peranSesi;
    req.peranSesi = peranSesi;
  }
  const sessionData = req.session || {};
  const isAdmin = Boolean(sessionData.isAdmin);
  const isAuthenticated = Boolean(sessionData.isUser || sessionData.isAdmin);
  const role = requiredRole(requestPath, req.method);
  const allowed = role === 'admin' ? isAdmin : isAuthenticated;

  if (allowed) return next();

  if (wantsJson(req)) {
    return res.status(401).json({ success: false, message: 'Anda belum login atau tidak memiliki akses.' });
  }
  return res.redirect('/?error=Unauthorized');
});


mongoose
  .connect(mongoUri)
  .then(async () => {
    console.log('Berhasil terhubung ke database MongoDB Atlas');
    gridfsBucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
      bucketName: 'uploads',
    });
    console.log('GridFS Cloud Storage aktif: File & foto tersimpan permanen di cloud');
    setTimeout(syncLocalUploadsToMongo, 3000);

    try {
      const adminCount = await Admin.countDocuments();
      if (adminCount === 0) {
        const hashedPassword = await bcrypt.hash('admin123', 10);
        await Admin.create({ username: 'Admin', password: hashedPassword, namaLengkap: 'Administrator' });
        console.log('Akun default Admin dibuat');
      } else {
        // Akun admin lama belum punya nama lengkap; isi nama default agar sapaan tetap rapi.
        const adminDefault = await Admin.findOne({ username: 'Admin' });
        if (adminDefault && !adminDefault.namaLengkap) {
          adminDefault.namaLengkap = 'Administrator';
          await adminDefault.save();
        }
      }
      const userCount = await User.countDocuments();
      if (userCount === 0) {
        const hashedUserPass = await bcrypt.hash('user123', 10);
        await User.create({
          namaLengkap: 'Dian Giri Saputra',
          username: 'user',
          password: hashedUserPass,
          role: 'user',
        });
        console.log('Akun default User dibuat');
      }
    } catch (seedErr) {
      console.error('Error inisialisasi akun bawaan:', seedErr);
    }

    try {
      await pastikanKategoriGudangAwal();
    } catch (gudangErr) {
      console.error('Error inisialisasi kategori stok gudang:', gudangErr);
    }

    // Kebijakan baru: saldo LPJ tidak dikurangi oleh Payment Request.
    // Kembalikan entri lama yang masih menyimpan penanda pengurangan.
    try {
      const prLama = await PaymentRequest.find({
        $or: [{ saldoDikurangi: true }, { lpjPengeluaranId: { $ne: null } }],
      }).select('_id');
      for (const item of prLama) {
        await batalkanPenguranganSaldoLpjDariPR(item._id);
      }
      if (prLama.length) {
        console.log(`[PR] Pengurangan saldo LPJ lama dibatalkan pada ${prLama.length} pengajuan.`);
      }
    } catch (prErr) {
      console.error('Gagal membatalkan pengurangan saldo LPJ lama:', prErr);
    }
  })
  .catch((err) => console.error('Koneksi MongoDB gagal:', err));

// Rute Pengambilan File Upload (Disk Cache + MongoDB Atlas GridFS Fallback)


// Unduh berkas pendukung materi approval dengan nama dokumen asli


// Unduh berkas pendukung payment request dengan nama dokumen asli




// ---------- CETAK PAYMENT REQUEST (format mengikuti contoh Excel) ----------
function daftarArrayPR(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (value && typeof value === 'object') {
    return Object.keys(value)
      .sort()
      .map((k) => value[k])
      .filter(Boolean);
  }
  return [];
}

function terbilangPR(nilai) {
  const angka = Math.floor(Math.abs(Number(nilai) || 0));
  if (!angka) return 'Nol Rupiah';
  const ucap = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];
  function kata(n) {
    if (n < 12) return ucap[n];
    if (n < 20) return kata(n - 10) + ' Belas';
    if (n < 100) return kata(Math.floor(n / 10)) + ' Puluh' + (n % 10 ? ' ' + kata(n % 10) : '');
    if (n < 200) return 'Seratus' + (n % 100 ? ' ' + kata(n % 100) : '');
    if (n < 1000) return kata(Math.floor(n / 100)) + ' Ratus' + (n % 100 ? ' ' + kata(n % 100) : '');
    if (n < 2000) return 'Seribu' + (n % 1000 ? ' ' + kata(n % 1000) : '');
    if (n < 1000000) return kata(Math.floor(n / 1000)) + ' Ribu' + (n % 1000 ? ' ' + kata(n % 1000) : '');
    if (n < 1000000000) return kata(Math.floor(n / 1000000)) + ' Juta' + (n % 1000000 ? ' ' + kata(n % 1000000) : '');
    if (n < 1000000000000) return kata(Math.floor(n / 1000000000)) + ' Miliar' + (n % 1000000000 ? ' ' + kata(n % 1000000000) : '');
    return '';
  }
  return kata(angka).replace(/\s+/g, ' ').trim() + ' Rupiah';
}

function dataCetakPR(pengajuan, infoAnggaranPR) {
  const penerima = daftarArrayPR(pengajuan.penerimaTransfer).map((p, index) => {
    let itemsRaw = daftarArrayPR(p.items);
    const rincian = daftarArrayPR(p.rincianBiaya);
    if (!itemsRaw.length && rincian.length) {
      itemsRaw = rincian.map((r) => ({
        desc: r.deskripsi || '',
        qty: r.qty || 1,
        price: r.hargaSatuan || r.jumlah || 0,
      }));
    }
    if (!itemsRaw.length) {
      itemsRaw = [{ desc: p.keterangan || '', qty: 1, price: Number(p.subtotal) || 0 }];
    }
    const items = itemsRaw.map((it) => {
      const qty = Number(it.qty != null ? it.qty : 1) || 1;
      const price = Number(it.price != null ? it.price : it.hargaSatuan || it.jumlah || 0) || 0;
      return {
        desc: String(it.desc || it.deskripsi || ''),
        qty,
        price,
        total: qty * price,
      };
    });
    const bank = String(p.bank || '');
    const noRekening = String(p.accountNo || p.noRekening || '');
    const atasNama = String(p.accountHolder || p.atasNama || '');
    const rekening = [bank, noRekening].filter(Boolean).join(' ') + (atasNama ? ' a.n ' + atasNama : '');
    const totalPenerima = items.reduce((sum, it) => sum + it.total, 0);
    return {
      no: index + 1,
      summaryTitle: String(p.summaryTitle || p.namaPenerima || '-'),
      vendorName: String(p.vendorName || p.namaPenerima || '-'),
      pic: String(p.pic || p.keterangan || '-'),
      rekening,
      items,
      total: totalPenerima,
      terbilang: terbilangPR(totalPenerima),
    };
  });

  const grandTotal = penerima.reduce((sum, p) => sum + p.total, 0);
  const attachments = daftarArrayPR(pengajuan.attachments).map(String);
  const anggaran =
    Number(infoAnggaranPR && infoAnggaranPR.anggaranKasbon) ||
    Number(pengajuan.anggaranKasbon) ||
    0;
  const itemsSemua = penerima.reduce(
    (acc, p) => acc.concat(p.items.map((it) => ({ ...it, vendor: p.vendorName }))),
    [],
  );

  // Jika kemudian hari ada data kasbon/aktual tersendiri, pakai itu.
  // Untuk sekarang keduanya mengikuti rincian item Payment Request.
  const barisDariOpsi = (value, fallback) => {
    const daftar = daftarArrayPR(value);
    if (!daftar.length) return fallback;
    return daftar.map((it) => {
      const qty = Number(it.qty != null ? it.qty : 1) || 1;
      const price = Number(it.price != null ? it.price : it.hargaSatuan || it.nominal || 0) || 0;
      return {
        desc: String(it.desc || it.deskripsi || it.keterangan || ''),
        qty,
        price,
        total: it.total != null ? Number(it.total) || 0 : qty * price,
        vendor: String(it.vendor || it.vendorName || '-'),
      };
    });
  };

  return {
    pekerjaan: String(pengajuan.pekerjaan || pengajuan.namaMaterial || '-'),
    estTransfer: String(
      pengajuan.estimasiTransfer ||
        (pengajuan.tanggalTransfer
          ? new Date(pengajuan.tanggalTransfer).toLocaleDateString('id-ID')
          : '-'),
    ),
    lokasi: String(pengajuan.lokasi || '-'),
    detail: String(pengajuan.detailPekerjaan || pengajuan.deskripsi || '-'),
    penerima,
    grandTotal,
    terbilang: terbilangPR(grandTotal),
    lampiran: attachments.length ? attachments.join(' ') : String(pengajuan.daftarDokumen || '-'),
    anggaran,
    sisaAnggaran: anggaran - grandTotal,
    itemsSemua,
    kasbonItems: barisDariOpsi(pengajuan.kasbonItems || pengajuan.daftarKasbon, itemsSemua),
    aktualItems: barisDariOpsi(pengajuan.aktualItems || pengajuan.aktualPengeluaran, itemsSemua),
    info: infoAnggaranPR || {},
  };
}



// ==========================================
//  EXPORT EXCEL PAYMENT REQUEST (format PR Sampel)
// ==========================================




// Multer – konfigurasi penyimpanan file
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, 'public/uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, 'file-' + uniqueSuffix + path.extname(file.originalname));
  },
});
const upload = multer({ storage });
const uploadMultiple = upload.array('foto'); // DIPERBAIKI: Koma menggantung dihapus

// Upload khusus foto produk Pengajuan Harga (wajib gambar, maksimal 5 file, maks 15MB/file)
const uploadFotoPengajuan = multer({
  storage,
  limits: { files: 5, fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\//i.test(file.mimetype || '')) return cb(null, true);
    return cb(new Error('Foto produk harus berupa file gambar (JPG, PNG, WebP).'));
  },
}).array('foto', 5);

// ============================================================
//  REAL-TIME (SSE) — UPDATE DATA ANTAR PENGGUNA
// ============================================================
realtime.install(app);

// ============================================================
//  MIDDLEWARE AUTH
// ============================================================
const isAdminAuthenticated = (req, res, next) => {
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    Expires: '0',
  });
  if (req.session && req.session.isAdmin) {
    return next();
  }
  return res.redirect('/?error=Unauthorized');
};

const isUserAuthenticated = (req, res, next) => {
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
    Expires: '0',
  });
  if (req.session && (req.session.isUser || req.session.isAdmin)) {
    return next();
  }
  return res.redirect('/?error=Unauthorized');
};

const isAuthenticated = isAdminAuthenticated;

// ============================================================
//  HELPER: Nama penginput otomatis dari sesi login
// ============================================================
const getNamaPenginput = (req) => {
  if (req.session) {
    if (req.session.isAdmin && req.session.adminUser) return req.session.adminUser;
    if (req.session.user) return req.session.user.namaLengkap || req.session.user.username || 'User';
    if (req.session.adminUser) return req.session.adminUser;
  }
  return 'Guest';
};

// ============================================================
//  RUTE: PORTAL / LOGIN
// ============================================================



// 1. LOGIN ADMIN (AJAX / JSON)


// 2. LOGIN USER (AJAX / JSON)


// ============================================================
//  KODE VERIFIKASI PENDAFTARAN & KODE PEMULIHAN 4 DIGIT
// ============================================================
const KODE_VERIFIKASI_PENDAFTARAN = process.env.KODE_VERIFIKASI_PENDAFTARAN || 'DGS2026';

// Membuat 4 angka acak, contoh: "4821"
function buatKodePemulihan() {
  return String(crypto.randomInt(1000, 10000));
}

// Menyimpan kode pemulihan dalam bentuk hash, lalu mengembalikan kode aslinya
async function simpanKodePemulihan(akun) {
  const kode = buatKodePemulihan();
  akun.recoveryCode = await bcrypt.hash(kode, 10);
  await akun.save();
  return kode;
}

function normalisasiKode(kode) {
  return String(kode || '').replace(/\s+/g, '');
}

async function cekKodePemulihan(akun, kode) {
  if (!akun || !akun.recoveryCode) return false;
  const bersih = normalisasiKode(kode);
  if (!/^\d{4}$/.test(bersih)) return false;
  try {
    return await bcrypt.compare(bersih, akun.recoveryCode);
  } catch (err) {
    return false;
  }
}

// Mencari akun admin/user berdasarkan username & role
async function cariAkunByRole(username, role) {
  const pola = new RegExp('^' + String(username).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
  if (role === 'admin') {
    const akun = await Admin.findOne({ username: pola });
    return akun ? { akun, role: 'admin' } : null;
  }
  if (role === 'user') {
    const akun = await User.findOne({ username: pola });
    return akun ? { akun, role: 'user' } : null;
  }
  const admin = await Admin.findOne({ username: pola });
  if (admin) return { akun: admin, role: 'admin' };
  const user = await User.findOne({ username: pola });
  if (user) return { akun: user, role: 'user' };
  return null;
}

// 3. REGISTER ADMIN (AJAX / JSON) DENGAN KODE VERIFIKASI


// 4. REGISTER USER (AJAX / JSON) DENGAN KODE VERIFIKASI


// 5. LUPA PASSWORD (Verifikasi username + kode pemulihan 4 digit)


// 6. RESET PASSWORD (Wajib verifikasi kode pemulihan, lalu simpan password baru)


// 7. FALLBACK STANDARD FORM POST /login


// 8. LOGOUT UNIVERSAL (ADMIN & USER)


// ============================================================
//  RUTE: DASHBOARD (USER)
// ============================================================




// ============================================================
//  RUTE: MASTER VENDOR (ADMIN)
// ============================================================










// ============================================================
//  RUTE: VENDOR EVENT / EO (ADMIN)
// ============================================================








// ============================================================
//  RUTE: VENDOR EVENT / EO (USER)
// ============================================================












// ============================================================
//  RUTE: HARGA DASAR (ADMIN & USER) — MULTI PROJECT
// ============================================================

function dasarUrlHargaDasar(req) {
  const p = String((req && req.path) || String((req && req.originalUrl) || '').split('?')[0] || '').toLowerCase();
  if (/^\/guest\/harga-dasar(?:\/|$)/.test(p) || (req && req.session && req.session.isGuest)) return '/guest/harga-dasar';
  if (/^\/harga-dasar-user(?:\/|$)/.test(p)) return '/harga-dasar-user';
  if (/^\/harga-dasar(?:\/|$)/.test(p)) return '/harga-dasar';
  return peranDariSesi(req) === 'admin' ? '/harga-dasar' : '/harga-dasar-user';
}

function urlProjectHargaDasar(req, idProject) {
  return `${dasarUrlHargaDasar(req)}/project/${idProject}`;
}

// Total harga sampel dipakai bersama oleh kartu project dan kartu estimasi kasbon.
function totalHargaSampelItems(items) {
  return items.reduce((acc, i) => {
    const final = Number(i.final);
    const hitung = (Number(i.qty) || 0) * (Number(i.harga) || 0);
    return acc + (Number.isFinite(final) && final > 0 ? final : hitung);
  }, 0);
}

async function renderHargaDasar(req, res, role, idProject) {
  try {
    const isAdmin = role === 'admin';
    const isGuest = role === 'guest';
    const baseUrl = isAdmin ? '/harga-dasar' : (isGuest ? '/guest/harga-dasar' : '/harga-dasar-user');

    // Cek dan migrasi item lama tanpa projectId ke project default jika ada
    const allItems = await HargaDasar.find().lean();
    const orphanItems = allItems.filter((i) => !i.projectId);
    if (orphanItems.length > 0) {
      let defaultProject = await ProjectHargaDasar.findOne({ namaProject: 'Project Sampel Utama' });
      if (!defaultProject) {
        defaultProject = await ProjectHargaDasar.create({
          namaProject: 'Project Sampel Utama',
          biayaOperasional: 0,
          biayaTransferBedaBank: 0,
          diinputOleh: 'System',
        });
      }
      await HargaDasar.updateMany(
        { $or: [{ projectId: null }, { projectId: { $exists: false } }] },
        { $set: { projectId: defaultProject._id, projectNama: defaultProject.namaProject } }
      );
      return res.redirect(idProject ? `${baseUrl}/project/${idProject}` : baseUrl);
    }

    const projects = await ProjectHargaDasar.find().sort({ createdAt: -1, _id: -1 }).lean();

    projects.forEach((project) => {
      const pItems = allItems.filter((i) => String(i.projectId) === String(project._id));
      project.totalItem = pItems.length;
      project.totalQty = pItems.reduce((acc, i) => acc + (Number(i.qty) || 0), 0);
      project.totalHargaSampel = totalHargaSampelItems(pItems);
      project.estimasiTotalKasbon =
        project.totalHargaSampel +
        (Number(project.biayaOperasional) || 0) +
        (Number(project.biayaTransferBedaBank) || 0);
    });

    const totalProject = projects.length;
    const totalQtyAll = projects.reduce((acc, p) => acc + p.totalQty, 0);
    // Kartu halaman awal: akumulasi estimasi kasbon dari seluruh project.
    const estimasiTotalKasbonAll = projects.reduce((acc, p) => acc + (p.estimasiTotalKasbon || 0), 0);

    let projectAktif = null;
    let items = [];

    if (idProject) {
      if (!mongoose.Types.ObjectId.isValid(String(idProject))) {
        return res.redirect(baseUrl);
      }
      projectAktif = projects.find((p) => String(p._id) === String(idProject)) || null;
      if (!projectAktif) {
        return res.redirect(baseUrl);
      }
      items = allItems.filter((i) => String(i.projectId) === String(projectAktif._id));
      items.sort((a, b) => new Date(b.tanggal || b.createdAt || 0) - new Date(a.tanggal || a.createdAt || 0));
    }

    const totalItemProject = items.length;
    const totalQtyProject = items.reduce((acc, i) => acc + (Number(i.qty) || 0), 0);
    const totalHargaSampelProject = totalHargaSampelItems(items);
    const estimasiKasbonProject = projectAktif
      ? totalHargaSampelProject +
        (Number(projectAktif.biayaOperasional) || 0) +
        (Number(projectAktif.biayaTransferBedaBank) || 0)
      : 0;

    const viewName = isAdmin ? 'harga-dasar' : (isGuest ? 'guest-harga-dasar' : 'harga-dasar-user');

    const nama = req.session && req.session.user
      ? req.session.user.namaLengkap || req.session.user.username || 'User'
      : req.session.adminUser || 'Admin';

    res.render(viewName, {
      role,
      baseUrl,
      projects,
      projectAktif,
      items,
      totalProject,
      totalQtyAll,
      estimasiTotalKasbonAll,
      totalItem: totalItemProject,
      totalQty: totalQtyProject,
      totalHargaSampel: totalHargaSampelProject,
      estimasiTotalKasbon: estimasiKasbonProject,
      user: req.session.user || { username: req.session.adminUser || nama, namaLengkap: nama },
      adminUser: req.session.adminUser || nama,
      simpan: req.query.simpan === '1',
      edit: req.query.edit === '1',
      hapus: req.query.hapus === '1',
      gagal: req.query.gagal === '1',
    });
  } catch (err) {
    console.error('Error render harga dasar:', err);
    res.status(500).send('Gagal memuat data harga dasar: ' + err.message);
  }
}

// Rute Admin Harga Dasar









// Detail Harga Dasar – dipakai admin & user (baca backUrl dari referer)








// ============================================================
//  RUTE: PENGAJUAN HARGA (ADMIN & USER)
// ============================================================
const OPSI_BIAYA_PENGAJUAN_HARGA = {
  branding: ['sablon', 'bordir', 'grafir 1 sisi', 'grafir 2 sisi', 'print'],
  packaging: ['plastic sealed', 'slongsong', 'custom box'],
  packing: ['kardus', 'karung'],
};

const STATUS_PENGAJUAN_HARGA = ['Diajukan', 'Disetujui', 'Direvisi'];

function arrayBodyPengajuanHarga(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null) return [];
  return [value];
}

async function kodePengajuanHargaBaru() {
  const tahun = new Date().getFullYear();
  let nomor = (await PengajuanHarga.countDocuments()) + 1;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const kode = `PH-${tahun}-${String(nomor).padStart(4, '0')}`;
    // eslint-disable-next-line no-await-in-loop
    const ada = await PengajuanHarga.exists({ kode });
    if (!ada) return kode;
    nomor += 1;
  }
}

// Sampel per unit = kasbon sampel / qty BOQ. Sengaja TIDAK dibulatkan di sini.
function hitungSampelPerUnitPengajuanHarga(kasbonSampel, qtyBoq) {
  const qty = Number(qtyBoq) || 0;
  const kasbon = Math.max(0, Number(kasbonSampel) || 0);
  return qty > 0 ? kasbon / qty : 0;
}

// Susun field turunan pengajuan harga. Dipakai bersama oleh create dan edit
// supaya aturan float penuh & override totalManual tidak berbeda antar rute.
function susunDataPengajuanHarga(body, project) {
  const totalKasbonSampel = Math.max(0, Number(project.totalKasbonSampel) || 0);
  const totalQtyBoq = Number(project.totalQtyBoq) || 0;
  const sampelSurvey = hitungSampelPerUnitPengajuanHarga(totalKasbonSampel, totalQtyBoq);

  const grupList = arrayBodyPengajuanHarga(body.biayaGrup);
  const itemList = arrayBodyPengajuanHarga(body.biayaItem);
  const hargaList = arrayBodyPengajuanHarga(body.biayaHarga);

  const biayaTambahan = [];
  for (let i = 0; i < itemList.length; i += 1) {
    const grup = String(grupList[i] || '').trim().toLowerCase();
    const item = String(itemList[i] || '').trim().toLowerCase();
    const harga = Number(hargaList[i]) || 0;
    const daftarOpsi = OPSI_BIAYA_PENGAJUAN_HARGA[grup] || [];

    if (grup && item && harga > 0 && daftarOpsi.includes(item) && !biayaTambahan.some((b) => b.item === item)) {
      biayaTambahan.push({ grup, item, harga });
    }
  }

  const qty = Math.max(1, Number(body.qty) || 1);
  const hargaProduksi = Math.max(0, Number(body.hargaProduksi) || 0);
  const includeAllIn = String(body.includeAllIn || '') === 'on';
  const totalManual = Math.max(0, Number(body.totalManual) || 0);

  const ongkirTimDgs = Math.max(0, Number(body.ongkirTimDgs) || 0);
  const ongkirDgsClient = Math.max(0, Number(body.ongkirDgsClient) || 0);

  const biayaDariDropdown = biayaTambahan.reduce((acc, b) => acc + (Number(b.harga) || 0), 0);
  const totalBiayaTambahan = includeAllIn
    ? 0
    : biayaDariDropdown + ongkirTimDgs + sampelSurvey + ongkirDgsClient;
  const hargaAllIn = hargaProduksi + totalBiayaTambahan;
  // Float penuh. Pembulatan hanya terjadi di fungsi rupiah() saat ditampilkan.
  const totalHarga = totalManual > 0 ? totalManual : hargaAllIn * qty;

  return {
    projectId: project._id,
    projectNama: project.namaProject || '',
    namaBarang: String(body.namaBarang || '').trim(),
    qty,
    satuan: String(body.satuan || 'pcs').trim() || 'pcs',
    timProduksi: String(body.timProduksi || '').trim(),
    hargaProduksi,
    includeAllIn,
    biayaTambahan,
    ongkirTimDgs,
    sampelSurvey,
    ongkirDgsClient,
    totalBiayaTambahan,
    totalKasbonSampel,
    totalQtyBoq,
    totalManual,
    hargaAllIn,
    totalHarga,
    spesifikasi: String(body.spesifikasi || '').trim(),
    keterangan: String(body.keterangan || '').trim(),
    pic: String(body.pic || '').trim(),
    jangkaWaktu: String(body.jangkaWaktu || '').trim(),
  };
}

function dasarUrlPengajuanHarga(req, role) {
  // Role halaman yang diminta adalah sumber kebenaran. Sesi boleh saja masih
  // menyimpan isAdmin (misalnya setelah pindah akun), tetapi halaman user
  // harus tetap memakai rute user.
  if (role === 'admin') return '/pengajuan-harga';
  if (role === 'user') return '/pengajuan-harga-user';
  return req.session && req.session.isAdmin ? '/pengajuan-harga' : '/pengajuan-harga-user';
}

function peranPengajuanHarga(req) {
  const path = String((req && req.path) || String((req && req.originalUrl) || '').split('?')[0] || '').toLowerCase();
  // GET: URL halaman adalah sumber kebenaran (tidak terpengaruh sesi/admin).
  if (/^\/pengajuan-harga-user(?:\/|$)/.test(path)) return 'user';
  if (String((req && req.method) || 'GET').toUpperCase() === 'GET' && /^\/pengajuan-harga(?:\/|$)/.test(path)) {
    return 'admin';
  }
  // POST: form user historical mempost ke endpoint /pengajuan-harga/*, jadi
  // halaman asal (referer) yang menentukan tujuan redirect.
  const referer = String((req.headers && (req.headers.referer || req.headers.referrer)) || '');
  if (/\/pengajuan-harga-user(?:\/|\?|$)/.test(referer)) return 'user';
  if (/\/pengajuan-harga(?:\/|\?|$)/.test(referer)) return 'admin';
  return peranDariSesi(req) === 'admin' && !path.includes('user') ? 'admin' : 'user';
}

function urlProjectPengajuanHarga(req, idProject, role) {
  return `${dasarUrlPengajuanHarga(req, role)}/project/${idProject}`;
}

function jalankanUploadFotoPengajuan(req, res, next) {
  uploadFotoPengajuan(req, res, function (err) {
    if (err) {
      const peran = peranPengajuanHarga(req);
      const baseUrl = dasarUrlPengajuanHarga(req, peran);
      const idProject = req.body && req.body.projectId;
      const kodeGagal = err.code === 'LIMIT_FILE_SIZE'
        ? 'file_terlalu_besar'
        : (err.code === 'LIMIT_FILE_COUNT' ? 'terlalu_banyak_file' : 'upload');
      const tujuanGagal =
        idProject && mongoose.Types.ObjectId.isValid(String(idProject))
          ? `${urlProjectPengajuanHarga(req, idProject, peran)}?gagal=${kodeGagal}`
          : `${baseUrl}?gagal=${kodeGagal}`;

      console.error('Error upload foto pengajuan harga:', err.code || err.name, err.message);
      return res.redirect(tujuanGagal);
    }
    return next();
  });
}

async function renderPengajuanHarga(req, res, role, idProject) {
  try {
    const baseUrl = dasarUrlPengajuanHarga(req, role);
    const projects = await ProjectPengajuanHarga.find().sort({ createdAt: -1, _id: -1 }).lean();
    projects.forEach((project) => {
      project.sampelPerUnit = hitungSampelPerUnitPengajuanHarga(
        project.totalKasbonSampel,
        project.totalQtyBoq,
      );
    });

    let projectAktif = null;
    let items = [];

    if (idProject) {
      if (!mongoose.Types.ObjectId.isValid(String(idProject))) {
        return res.redirect(baseUrl);
      }

      projectAktif = projects.find((p) => String(p._id) === String(idProject)) || null;
      if (!projectAktif) {
        const proyekDariDb = await ProjectPengajuanHarga.findById(idProject).lean();
        if (proyekDariDb) {
          proyekDariDb.sampelPerUnit = hitungSampelPerUnitPengajuanHarga(
            proyekDariDb.totalKasbonSampel,
            proyekDariDb.totalQtyBoq,
          );
          projectAktif = proyekDariDb;
        }
      }

      if (!projectAktif) return res.redirect(`${baseUrl}?gagal=1`);

      items = await PengajuanHarga.find({ projectId: projectAktif._id })
        .sort({ urutan: 1, createdAt: -1, _id: -1 })
        .lean();
    }

    const nama = req.session && req.session.user
      ? req.session.user.namaLengkap || req.session.user.username || 'User'
      : req.session.adminUser || 'Admin';

    const namaView = role === 'admin' ? 'pengajuan-harga-admin' : 'pengajuan-harga-user';

    return res.render(namaView, {
      items,
      projects,
      projectAktif,
      baseUrl,
      role,
      pageTitle: 'Pengajuan Harga — PT. DIAN GIRI SAPUTRA',
      useTailwind: true,
      user: req.session.user || { username: req.session.adminUser || nama, namaLengkap: nama },
      adminUser: req.session.adminUser || nama,
      berhasil: req.query.simpan === '1',
      duplikat: req.query.duplikat === '1',
      edit: req.query.edit === '1',
      hapus: req.query.hapus === '1',
      statusUbah: req.query.status === '1',
      gagal: req.query.gagal ? String(req.query.gagal) : '',
    });
  } catch (err) {
    console.error('Gagal memuat pengajuan harga:', err);
    res.status(500).send('Gagal memuat data pengajuan harga: ' + err.message);
  }
}











async function susunUlangUrutanPengajuanHarga(projectId, idsBerurutan) {
  await Promise.all(
    idsBerurutan.map((id, indeks) =>
      PengajuanHarga.updateOne({ _id: id, projectId }, { $set: { urutan: indeks } }),
    ),
  );
}









// ============================================================
//  RUTE: CATATAN KEUANGAN PER PROJECT (ADMIN & USER)
// ============================================================
// Daftar kategori dikelola terpusat di config/catatan-keuangan.js
const KATEGORI_CATATAN_KEUANGAN = catatanKeuanganConfig.KATEGORI;

function dasarUrlCatatanKeuangan(req) {
  return req.session && req.session.isAdmin ? '/catatan-keuangan' : '/catatan-keuangan-user';
}

function urlProjectCatatanKeuangan(req, idProject) {
  return `${dasarUrlCatatanKeuangan(req)}/project/${idProject}`;
}

async function renderCatatanKeuangan(req, res, role, idProject) {
  try {
    const baseUrl = dasarUrlCatatanKeuangan(req);
    const projects = await ProjectCatatanKeuangan.find().sort({ createdAt: -1, _id: -1 }).lean();
    let projectAktif = null;
    let items = [];

    if (idProject) {
      if (!mongoose.Types.ObjectId.isValid(String(idProject))) return res.redirect(baseUrl);

      projectAktif =
        projects.find((p) => String(p._id) === String(idProject)) ||
        (await ProjectCatatanKeuangan.findById(idProject).lean());
      if (!projectAktif) return res.redirect(`${baseUrl}?gagal=1`);

      items = await TransaksiCatatanKeuangan.find({ projectId: projectAktif._id })
        .sort({ tanggal: -1, createdAt: -1, _id: -1 })
        .lean();
    } else {
      // Dipakai untuk statistik ringkas pada halaman draft project.
      items = await TransaksiCatatanKeuangan.find().lean();
    }

    const nama = req.session && req.session.user
      ? req.session.user.namaLengkap || req.session.user.username || 'User'
      : req.session.adminUser || 'Admin';
    const namaView = role === 'admin' ? 'catatan-keuangan-admin' : 'catatan-keuangan-user';

    const budgetKategori = (projectAktif && projectAktif.budgetKategori)
      ? (projectAktif.budgetKategori instanceof Map
          ? Object.fromEntries(projectAktif.budgetKategori)
          : (typeof projectAktif.budgetKategori.toObject === 'function' ? projectAktif.budgetKategori.toObject() : projectAktif.budgetKategori))
      : {};

    return res.render(namaView, {
      items,
      projects,
      projectAktif,
      baseUrl,
      role,
      kategoriList: await getKategoriCatatanKeuangan(),
      kategoriDefault: catatanKeuanganConfig.KATEGORI_DEFAULT,
      budgetKategori,
      pageTitle: 'Catatan Keuangan - PT. DIAN GIRI SAPUTRA',
      useTailwind: true,
      user: req.session.user || { username: req.session.adminUser || nama, namaLengkap: nama },
      adminUser: req.session.adminUser || nama,
      berhasil: req.query.simpan === '1',
      edit: req.query.edit === '1',
      hapus: req.query.hapus === '1',
      gagal: req.query.gagal === '1',
      budgetSaved: req.query.budget === '1',
      kategoriSaved: req.query.kategoriSaved === '1',
      kategoriError: req.query.kategoriError ? String(req.query.kategoriError) : '',
    });
  } catch (err) {
    console.error('Gagal memuat catatan keuangan:', err);
    return res.status(500).send('Gagal memuat catatan keuangan: ' + err.message);
  }
}




















// ============================================================
//  RUTE: STOK MASUK (ADMIN)
// ============================================================










// ============================================================
//  RUTE: STOK KELUAR (ADMIN)
// ============================================================










// ============================================================
//  RUTE: STOK OPNAME (ADMIN)
// ============================================================








// ============================================================
//  RUTE: LAPORAN (ADMIN)
// ============================================================


// 2. Rute POST Tambah Laporan (Diproteksi preventGuestWrite agar Guest tidak bisa menambah data)


// 3. Rute POST Hapus Laporan (Diproteksi preventGuestWrite agar Guest tidak bisa menghapus data)


// Rute untuk memproses update/edit data laporan


// 1. RUTE SURAT JALAN VERSI ADMIN








// Route untuk menampilkan halaman Materi Approval Admin


// Endpoint AJAX untuk mengubah status approval (Disetujui / Ditolak)


// ============================================================
//  PAYMENT REQUEST – ADMIN
// ============================================================




// ============================================================
//  RUTE: USER – Data Vendor
// ============================================================






// ============================================================
//  RUTE: HARGA DASAR – USER (MULTI PROJECT)
// ============================================================















// Detail Harga Dasar – dipakai admin & user (baca backUrl dari referer)




// ============================================================
//  RUTE: STOK MASUK – USER
// ============================================================






// ============================================================
//  RUTE: STOK KELUAR – USER
// ============================================================






// ============================================================
//  3. RUTE: STOK OPNAME – USER
// ============================================================




// ============================================================
//  RUTE: LAPORAN – USER
// ============================================================




// Route Halaman Surat Jalan (User)




// Route Menampilkan Detail Surat Jalan


// Route Menampilkan Halaman Cetak Surat Jalan (PDF / Print View)


// Route Halaman Edit Surat Jalan (User)


// Route Proses Simpan Edit Surat Jalan (User)



// ==========================================
// RUTE LPJ LAPORAN PERTANGGUNGJAWABAN
// ==========================================
// Helper: ambil dan hitung data dashboard LPJ (dipakai versi user & admin)
async function getLpjDashboardData(query) {
  const search = query.search || '';
  const statusFilter = query.status || '';

  let filter = {};
  if (search) {
    filter.namaKegiatan = { $regex: search, $options: 'i' };
  }
  if (statusFilter) {
    filter.status = statusFilter;
  }

  const rawListLpj = await Lpj.find(filter).sort({ _id: -1 }).lean();

  // Perhitungan otomatis progress belanja tiap LPJ.
  // Jika LPJ sudah punya rincian pengeluaran, total dihitung dari rincian.
  const listLpj = rawListLpj.map((item) => {
    const rincian = Array.isArray(item.rincianPengeluaran) ? item.rincianPengeluaran : [];
    const pengeluaran =
      rincian.length > 0
        ? rincian.reduce((acc, row) => acc + (Number(row.nominal) || 0), 0)
        : item.totalPengeluaran || 0;
    const anggaran = item.anggaranKasbon || 0;
    let progress = anggaran > 0 ? Math.round((pengeluaran / anggaran) * 100) : 0;
    if (progress > 100) progress = 100;
    if (progress < 0) progress = 0;

    return {
      ...item,
      totalPengeluaran: pengeluaran,
      sisaSaldo: anggaran - pengeluaran,
      progressBelanja: progress,
      cleanName: item.filePath ? item.filePath.replace(/^.*[\\\/]/, '') : '',
    };
  });

  // Hitung Statistik Anggaran, Pengeluaran, dan Sisa Saldo secara Otomatis
  const totalAnggaranKelolaan = listLpj.reduce((acc, curr) => acc + (curr.anggaranKasbon || 0), 0);
  const totalPengeluaran = listLpj.reduce((acc, curr) => acc + (curr.totalPengeluaran || 0), 0);
  const totalSisaSaldo = totalAnggaranKelolaan - totalPengeluaran;
  const totalLpjTerdaftar = listLpj.length;

  return {
    listLpj,
    totalLpjTerdaftar,
    totalAnggaranKelolaan,
    totalPengeluaran,
    totalSisaSaldo,
    search,
    statusFilter,
  };
}

// Helper: simpan LPJ baru lalu kembalikan tujuan redirect sesuai halaman asal
async function simpanLpjBaru(req, redirectTo) {
  const { namaKegiatan, kategori, status, anggaranKasbon, keterangan, tanggal } = req.body;

  const namaUser =
    (req.session.user && (req.session.user.namaLengkap || req.session.user.username)) ||
    req.session.adminUser ||
    'Administrator';

  const nominalKasbon = Number(anggaranKasbon) || 0;

  let tanggalLpj = new Date();
  if (tanggal) {
    const parts = String(tanggal).split('-');
    if (parts.length === 3) {
      tanggalLpj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
    } else {
      const parsed = new Date(tanggal);
      if (!isNaN(parsed.getTime())) tanggalLpj = parsed;
    }
  }

  const newLpj = new Lpj({
    namaKegiatan,
    kategori,
    status: status || 'Draft',
    anggaranKasbon: nominalKasbon,
    totalPengeluaran: 0,
    tanggal: tanggalLpj,
    keterangan: keterangan || '',
    diinputOleh: namaUser,
    // Masukkan otomatis sebagai riwayat pencairan awal jika ada nilainya
    riwayatPencairan:
      nominalKasbon > 0
        ? [
            {
              tanggal: tanggalLpj,
              nominal: nominalKasbon,
              keterangan: keterangan || 'Pencairan Kasbon Awal',
            },
          ]
        : [],
  });

  await newLpj.save();
  return redirectTo;
}

// Redirect pintar: admin ke versi admin, user ke versi user


// ==========================================
// DASHBOARD LPJ VERSI ADMIN
// ==========================================




// ==========================================
// DASHBOARD LPJ VERSI USER
// ==========================================




// ==========================================
// STOK GUDANG — KATEGORI & ITEM (ADMIN / USER)
// ==========================================
const uploadFotoGudang = upload.array('foto');

// Pastikan kategori gudang bawaan tersedia saat database masih kosong.
async function pastikanKategoriGudangAwal() {
  const jumlah = await GudangKategori.countDocuments();
  if (jumlah > 0) return;

  const bawaan = [
    {
      nama: 'Stok/Data Sampel',
      deskripsi: 'Penyimpanan data dan barang sampel produksi.',
      warna: 'maroon',
      urutan: 1,
      sistem: true,
      diinputOleh: 'Sistem',
    },
    {
      nama: 'Stok ATK',
      deskripsi: 'Penyimpanan alat tulis kantor dan kebutuhan operasional.',
      warna: 'maroon',
      urutan: 2,
      sistem: true,
      diinputOleh: 'Sistem',
    },
  ];

  for (const kategori of bawaan) {
    // eslint-disable-next-line no-await-in-loop
    const ada = await GudangKategori.exists({ nama: kategori.nama });
    if (!ada) {
      // eslint-disable-next-line no-await-in-loop
      await GudangKategori.create(kategori);
    }
  }
}

function escapeRegexGudang(nilai) {
  return String(nilai || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pelakuGudang(req) {
  if (req.session && req.session.isAdmin) {
    return String(req.session.adminUser || 'Admin');
  }
  const u = req.session && req.session.user;
  return String((u && (u.namaLengkap || u.username)) || 'User');
}

function idGudangValid(id) {
  return mongoose.Types.ObjectId.isValid(String(id || ''));
}

function namaItemGudang(body) {
  return String((body && (body.namaDaftarBarang || body.nama)) || '').trim();
}

async function dataDashboardGudang(query) {
  const search = String((query && query.search) || '').trim();
  const filter = search ? { nama: { $regex: escapeRegexGudang(search), $options: 'i' } } : {};

  const daftarKategori = await GudangKategori.find(filter).sort({ urutan: 1, createdAt: 1 }).lean();
  const ids = daftarKategori.map((k) => k._id);
  const semuaItem = ids.length
    ? await GudangItem.find({ kategoriId: { $in: ids } }).lean()
    : [];

  const ringkasan = new Map();
  ids.forEach((id) => ringkasan.set(String(id), { jumlahItem: 0, totalStok: 0 }));

  let totalStok = 0;
  semuaItem.forEach((item) => {
    const kunci = String(item.kategoriId);
    const entri = ringkasan.get(kunci);
    const jumlah = Number(item.jumlah) || 0;
    if (entri) {
      entri.jumlahItem += 1;
      entri.totalStok += jumlah;
    }
    totalStok += jumlah;
  });

  daftarKategori.forEach((kategori) => {
    const entri = ringkasan.get(String(kategori._id)) || { jumlahItem: 0, totalStok: 0 };
    kategori.jumlahItem = entri.jumlahItem;
    kategori.totalStok = entri.totalStok;
  });

  return {
    daftarKategori,
    search,
    statistik: {
      totalKategori: daftarKategori.length,
      totalItem: semuaItem.length,
      totalStok,
    },
  };
}

async function dataDetailGudang(idKategori, query) {
  const kategori = await GudangKategori.findById(idKategori).lean();
  if (!kategori) return null;

  const semuaItem = await GudangItem.find({ kategoriId: kategori._id })
    .sort({ createdAt: -1 })
    .lean();
  const search = String((query && query.search) || '').trim();
  const regex = search ? new RegExp(escapeRegexGudang(search), 'i') : null;
  const daftarItem = regex
    ? semuaItem.filter(
        (item) =>
          regex.test(String(item.nama || '')) ||
          regex.test(String(item.namaDaftarBarang || '')) ||
          regex.test(String(item.kode || '')),
      )
    : semuaItem;

  return {
    kategori,
    daftarItem,
    search,
    statistik: {
      totalItem: semuaItem.length,
      totalStok: semuaItem.reduce((sum, item) => sum + (Number(item.jumlah) || 0), 0),
      totalBergambar: semuaItem.filter((item) => Array.isArray(item.foto) && item.foto.length > 0).length,
    },
  };
}

async function tambahKategoriGudang(req, redirectTo) {
  const nama = String(req.body.nama || '').trim();
  if (!nama) return redirectTo + '?error=nama';

  const deskripsi = String(req.body.deskripsi || '').trim();
  const terakhir = await GudangKategori.findOne().sort({ urutan: -1 }).select('urutan').lean();
  const urutan = (Number(terakhir && terakhir.urutan) || 0) + 1;

  await GudangKategori.create({
    nama,
    deskripsi,
    urutan,
    sistem: false,
    diinputOleh: pelakuGudang(req),
  });

  return redirectTo;
}

function renderDashboardGudang(res, view, req, extra) {
  return dataDashboardGudang(req.query).then((data) =>
    res.render(view, {
      ...data,
      ...extra,
      adminUser: req.session.adminUser,
      user: req.session.user,
    }),
  );
}

async function renderDetailGudang(res, view, req, idKategori, extra) {
  const data = await dataDetailGudang(idKategori, req.query);
  if (!data) return res.status(404).send('Kategori gudang tidak ditemukan.');

  const peran = extra && extra.peran === 'admin' ? 'admin' : 'user';
  const baseUrl = (extra && extra.baseUrl) || (peran === 'admin' ? '/stok-gudang-admin' : '/stok-gudang-user');

  return res.render(view, {
    ...data,
    ...extra,
    peran,
    baseUrl,
    ditambah: req.query.ditambah === '1',
    adminUser: req.session.adminUser,
    user: req.session.user,
  });
}

// Redirect pintar: admin ke versi admin, user ke versi user


// DASHBOARD ADMIN












// DASHBOARD USER








// ==========================================
// MATERI APPROVAL VERSI USER
// ==========================================




// ==========================================
// PAYMENT REQUEST VERSI USER
// ==========================================




// Helper parser Payment Request: menerima format acuan baru dan format lama.
function jadiArrayPR(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (value && typeof value === 'object') {
    return Object.keys(value)
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => value[k])
      .filter(Boolean);
  }
  return [];
}

function angkaPR(value, fallback) {
  const teks = String(value == null ? '' : value).replace(/[^\d.-]/g, '');
  const angka = Number(teks);
  return Number.isFinite(angka) ? angka : Number(fallback) || 0;
}

function tanggalIndoPR(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Sisa saldo LPJ dihitung konsisten dengan dashboard LPJ: memakai rincian
// pengeluaran bila ada, jika tidak fallback ke totalPengeluaran lama.
function hitungSisaSaldoLpj(lpj) {
  if (!lpj) return 0;
  const rincian = Array.isArray(lpj.rincianPengeluaran) ? lpj.rincianPengeluaran : [];
  const terpakai = rincian.length
    ? rincian.reduce((acc, row) => acc + (Number(row.nominal) || 0), 0)
    : Number(lpj.totalPengeluaran) || 0;
  return (Number(lpj.anggaranKasbon) || 0) - terpakai;
}

// Daftar project PR diambil dari nama kegiatan LPJ.
async function daftarLpjUntukPR() {
  const docs = await Lpj.find().sort({ namaKegiatan: 1 }).lean();
  return docs
    .filter((item) => String(item.namaKegiatan || '').trim())
    .map((item) => ({
      id: String(item._id),
      nama: String(item.namaKegiatan).trim(),
      anggaranKasbon: Number(item.anggaranKasbon) || 0,
      sisaSaldo: hitungSisaSaldoLpj(item),
    }));
}

// Payment Request tidak pernah mengurangi saldo LPJ secara otomatis.
// Fungsi ini hanya membersihkan entri lama yang dulu dibuat saat status
// Disetujui / Sudah Transfer, supaya saldo LPJ kembali utuh.
async function batalkanPenguranganSaldoLpjDariPR(pengajuanId) {
  const pr = await PaymentRequest.findById(pengajuanId);
  if (!pr) return null;

  const penanda = pr.lpjPengeluaranId ? String(pr.lpjPengeluaranId) : '';
  if (pr.lpjId && penanda) {
    const lpj = await Lpj.findById(pr.lpjId);
    if (lpj && Array.isArray(lpj.rincianPengeluaran)) {
      const indeks = lpj.rincianPengeluaran.findIndex(
        (row) => String(row && row._id) === penanda,
      );
      if (indeks >= 0) {
        lpj.rincianPengeluaran.splice(indeks, 1);
        sinkronTotalLpj(lpj);
        await lpj.save();
      }
    }
  }

  if (pr.lpjPengeluaranId || pr.saldoDikurangi) {
    pr.lpjPengeluaranId = null;
    pr.saldoDikurangi = false;
    await pr.save();
  }

  return pr.toObject();
}

function parseItemPR(raw) {
  const qty = Math.max(1, angkaPR(raw.qty != null ? raw.qty : raw.jumlah, 1));
  const price = Math.max(0, angkaPR(raw.price != null ? raw.price : (raw.hargaSatuan || raw.harga || 0), 0));
  return {
    desc: String(raw.desc || raw.deskripsi || raw.diskripsi || raw.nama || raw.namaBarang || '').trim(),
    qty,
    price,
    subtotal: qty * price,
  };
}

function parsePenerimaPR(body) {
  const hasil = jadiArrayPR(body && body.penerimaTransfer).map((p) => {
    let itemsRaw = jadiArrayPR(p.items);
    const rincianRaw = jadiArrayPR(p.rincianBiaya);

    if (itemsRaw.length === 0 && rincianRaw.length > 0) {
      itemsRaw = rincianRaw;
    }

    let items = itemsRaw
      .map(parseItemPR)
      .filter((it) => it.desc || it.price > 0);

    if (items.length === 0 && rincianRaw.length > 0) {
      items = rincianRaw
        .map((r) => ({
          desc: String(r.deskripsi || r.diskripsi || '').trim(),
          qty: Math.max(1, angkaPR(r.qty, 1)),
          price: Math.max(0, angkaPR(r.hargaSatuan || r.jumlah, 0)),
          subtotal: 0,
        }))
        .filter((it) => it.desc || it.price > 0)
        .map((it) => ({ ...it, subtotal: it.qty * it.price }));
    }

    if (items.length === 0 && angkaPR(p.subtotal, 0) > 0) {
      items = [{ desc: String(p.keterangan || '').trim(), qty: 1, price: angkaPR(p.subtotal, 0), subtotal: angkaPR(p.subtotal, 0) }];
    }

    const subtotal = items.reduce((acc, it) => acc + it.subtotal, 0);
    const namaPenerima = String(p.namaPenerima || p.vendorName || '').trim();
    const noRekening = String(p.noRekening || p.accountNo || '').trim();
    const atasNama = String(p.atasNama || p.accountHolder || '').trim();
    const keterangan = String(p.keterangan || p.pic || '').trim();

    return {
      summaryTitle: String(p.summaryTitle || namaPenerima || '').trim(),
      vendorName: String(p.vendorName || namaPenerima || '').trim(),
      pic: String(p.pic || keterangan || '').trim(),
      bank: String(p.bank || '').trim(),
      accountNo: String(p.accountNo || noRekening || '').trim(),
      accountHolder: String(p.accountHolder || atasNama || '').trim(),
      items,
      namaPenerima,
      noRekening,
      atasNama,
      keterangan,
      rincianBiaya: items.map((it) => ({
        deskripsi: it.desc,
        jumlah: it.subtotal,
        qty: it.qty,
        hargaSatuan: it.price,
      })),
      subtotal,
    };
  });

  // Kompatibilitas dengan form lama yang hanya mengirim items[].
  if (hasil.length === 0) {
    const itemLama = jadiArrayPR(body && body.items).map(parseItemPR).filter((it) => it.desc || it.price > 0);
    if (itemLama.length > 0) {
      const vendorLama = String((body && body.vendor) || '').trim();
      hasil.push({
        summaryTitle: vendorLama || 'Pembayaran',
        vendorName: vendorLama,
        pic: '',
        bank: '',
        accountNo: '',
        accountHolder: '',
        items: itemLama,
        namaPenerima: vendorLama,
        noRekening: '',
        atasNama: '',
        keterangan: '',
        rincianBiaya: itemLama.map((it) => ({
          deskripsi: it.desc,
          jumlah: it.subtotal,
          qty: it.qty,
          hargaSatuan: it.price,
        })),
        subtotal: itemLama.reduce((acc, it) => acc + it.subtotal, 0),
      });
    }
  }

  return hasil.filter((p) => p.vendorName || p.bank || p.accountNo || p.items.length > 0);
}

async function dataPaymentRequestDariBody(req, existing, opts = {}) {
  const body = req.body || {};
  const penerima = parsePenerimaPR(body);
  const itemLama = jadiArrayPR(body.items).map(parseItemPR).filter((it) => it.desc || it.price > 0);
  const itemsLegacy = itemLama.length
    ? itemLama.map((it, idx) => ({
        no: idx + 1,
        diskripsi: it.desc,
        jumlah: it.qty,
        satuan: 'Pcs',
        hargaSatuan: it.price,
        subtotal: it.subtotal,
      }))
    : penerima.reduce((acc, p) => {
        p.items.forEach((it) => {
          acc.push({
            no: acc.length + 1,
            diskripsi: it.desc,
            jumlah: it.qty,
            satuan: 'Pcs',
            hargaSatuan: it.price,
            subtotal: it.subtotal,
          });
        });
        return acc;
      }, []);

  const tanggalPengajuan = existing ? new Date(existing.tanggalPengajuan || Date.now()) : new Date();
  const estimasiTransfer = String(body.estimasiTransfer || '').trim();
  const tanggalTransferMentah = String(body.tanggalTransfer || '').trim();
  let tanggalTransfer = existing ? existing.tanggalTransfer || null : tanggalPengajuan;
  if (tanggalTransferMentah) {
    const parsed = new Date(tanggalTransferMentah);
    if (!isNaN(parsed.getTime())) tanggalTransfer = parsed;
  } else if (estimasiTransfer) {
    const parsed = new Date(estimasiTransfer);
    if (!isNaN(parsed.getTime())) tanggalTransfer = parsed;
  }

  const teksDokumen = String(body.daftarDokumen || '').trim();
  const attachments = teksDokumen
    ? teksDokumen.split(/\r?\n/).map((s) => s.replace(/^[-•*]\s*/, '').trim()).filter(Boolean)
    : [];

  const pekerjaanDariItem = itemLama.length ? itemLama.map((it) => it.desc).join(', ') : '';
  const pekerjaan =
    String(body.pekerjaan || body.namaMaterial || '').trim() ||
    pekerjaanDariItem ||
    String(body.unitKerja || '').trim();
  const detailPekerjaan = String(body.detailPekerjaan || body.deskripsi || '').trim();
  const kategori = String(body.kategori || '').trim() || 'Payment Request';
  const urgensiValid = ['Rendah', 'Normal', 'Sedang', 'Tinggi', 'High', 'Kritis', 'Critical'];
  const urgensi = urgensiValid.includes(String(body.urgensi || '').trim()) ? String(body.urgensi).trim() : 'Normal';
  const vendor = penerima.map((p) => p.vendorName).filter(Boolean).join(', ') || String(body.vendor || '').trim();
  const totalNominal = penerima.reduce((acc, p) => acc + (Number(p.subtotal) || 0), 0);

  const parseParaf = (src, fallback) => {
    const f = fallback && typeof fallback === 'object' ? fallback : {};
    const s = src && typeof src === 'object' ? src : {};
    const approvedRaw = s.approved;
    const approved = approvedRaw === true || approvedRaw === 'true' || approvedRaw === '1' || approvedRaw === 'on';
    const signer = String(s.signer || '').trim();
    const date = String(s.date || '').trim();
    return {
      approved,
      date: approved ? (date || tanggalIndoPR(new Date())) : '',
      signer: approved ? signer : '',
    };
  };

  const parafLama = (existing && existing.paraf && typeof existing.paraf.toObject === 'function')
    ? existing.paraf.toObject()
    : ((existing && existing.paraf) || {});
  let parafMasuk = body.paraf;
  if (typeof parafMasuk === 'string') {
    try { parafMasuk = JSON.parse(parafMasuk); } catch (_) { parafMasuk = {}; }
  }
  parafMasuk = parafMasuk && typeof parafMasuk === 'object' ? parafMasuk : {};
  // Sumber kebenaran peran: sesi login, bukan field dari form.
  const roleParaf = peranDariSesi(req);
  const paraf = {
    diajukanOleh: parseParaf(parafLama.diajukanOleh, {}),
    approvedBy: parseParaf(parafLama.approvedBy, {}),
    mengetahui: parseParaf(parafLama.mengetahui, {}),
  };
  if (roleParaf === 'admin') {
    if (Object.prototype.hasOwnProperty.call(parafMasuk, 'approvedBy')) {
      paraf.approvedBy = parseParaf(parafMasuk.approvedBy, paraf.approvedBy);
    }
    if (Object.prototype.hasOwnProperty.call(parafMasuk, 'mengetahui')) {
      paraf.mengetahui = parseParaf(parafMasuk.mengetahui, paraf.mengetahui);
    }
  } else if (roleParaf === 'user') {
    if (Object.prototype.hasOwnProperty.call(parafMasuk, 'diajukanOleh')) {
      paraf.diajukanOleh = parseParaf(parafMasuk.diajukanOleh, paraf.diajukanOleh);
    }
  }

  const lpjIdMentah = String(body.lpjId || '').trim();
  let lpj = null;
  if (lpjIdMentah && mongoose.Types.ObjectId.isValid(lpjIdMentah)) {
    lpj = await Lpj.findById(lpjIdMentah).lean();
  }
  const lpjSama = Boolean(
    lpj && existing && existing.lpjId && String(existing.lpjId) === String(lpj._id),
  );
  const sisaSaldoAwal = lpjSama && existing && existing.sisaSaldoAwal != null
    ? Number(existing.sisaSaldoAwal) || 0
    : (lpj ? hitungSisaSaldoLpj(lpj) : 0);
  const anggaranKasbon = lpj ? Number(lpj.anggaranKasbon) || 0 : 0;
  const namaLpj = lpj ? String(lpj.namaKegiatan || '').trim() : '';
  const pekerjaanAkhir = namaLpj || pekerjaan;

  return {
    data: {
      nomorPengajuan: existing ? existing.nomorPengajuan : nomorPengajuanBaru(kategori, tanggalPengajuan),
      tanggalPengajuan,
      pekerjaan: pekerjaanAkhir,
      namaLpj,
      lpjId: lpj ? lpj._id : null,
      anggaranKasbon,
      sisaSaldoAwal,
      totalPengeluaranPR: totalNominal,
      lpjPengeluaranId: null,
      saldoDikurangi: false,
      tanggalTransfer,
      estimasiTransfer: estimasiTransfer || tanggalIndoPR(tanggalTransfer),
      lokasi: String(body.lokasi || '').trim(),
      detailPekerjaan,
      daftarDokumen: teksDokumen,
      attachments,
      penerimaTransfer: penerima,
      unitKerja: String(body.unitKerja || pekerjaanAkhir).trim(),
      pemohon: String(body.pemohon || getNamaPenginput(req)).trim(),
      kategori,
      vendor,
      urgensi,
      namaMaterial: pekerjaanAkhir,
      deskripsi: detailPekerjaan,
      totalNominal,
      statusApproval: existing ? existing.statusApproval || 'Menunggu' : 'Menunggu',
      diinputOleh: getNamaPenginput(req),
      // Nama/jabatan penandatangan admin hanya bisa diisi oleh sesi admin.
      approvedByNama: roleParaf === 'admin'
        ? String(body.approvedByNama || '').trim()
        : String((existing && existing.approvedByNama) || '').trim(),
      approvedByJabatan: roleParaf === 'admin'
        ? String(body.approvedByJabatan || '').trim()
        : String((existing && existing.approvedByJabatan) || '').trim(),
      mengetahuiNama: roleParaf === 'admin'
        ? String(body.mengetahuiNama || '').trim()
        : String((existing && existing.mengetahuiNama) || '').trim(),
      mengetahuiJabatan: roleParaf === 'admin'
        ? String(body.mengetahuiJabatan || '').trim()
        : String((existing && existing.mengetahuiJabatan) || '').trim(),
      paraf,
      items: itemsLegacy,
    },
    valid: Boolean(pekerjaanAkhir && penerima.length > 0),
  };
}



// Edit data Payment Request dari halaman yang sama (AJAX). Status tetap dikunci
// untuk user: nilai statusApproval dari form tidak pernah dipakai di sini.


// Hapus LPJ


// Menghitung ulang total pengeluaran, sisa saldo, dan progress dari rincian belanja
function sinkronTotalLpj(lpj) {
  const rincian = Array.isArray(lpj.rincianPengeluaran) ? lpj.rincianPengeluaran : [];
  const total = rincian.reduce((acc, row) => acc + (Number(row.nominal) || 0), 0);
  const anggaran = Number(lpj.anggaranKasbon) || 0;

  lpj.totalPengeluaran = total;
  lpj.sisaSaldo = anggaran - total;

  let progress = anggaran > 0 ? Math.round((total / anggaran) * 100) : 0;
  if (progress > 100) progress = 100;
  if (progress < 0) progress = 0;
  lpj.progressBelanja = progress;
}



// ==========================================
//  EXPORT EXCEL LPJ (mengikuti template)
// ==========================================


// ==========================================
// RUTE TAMBAH CATATAN, PENCAIRAN & NOTA
// ==========================================


// Edit Catatan Belanja


// Hapus Catatan Belanja




// Hapus Nota dari Vault




// ============================================================
//  RUTE: EKSPOR EXCEL
// ============================================================

// Ekspor Vendor


// Ekspor Harga Dasar


// Route khusus untuk Download PDF secara langsung


// ============================================================
//  RUTE: VENDORS (API JSON – Filter/Pencarian)
// ============================================================


// ============================================================
//  RUTE: DATA BAHAN KAIN – USER
// ============================================================








// ============================================================
//  RUTE: KATALOG VENDOR (Detail per vendorId)
// ============================================================


// ============================================================
//  RUTE: DATA BAHAN KAIN – ADMIN
// ============================================================








// ============================================================
//  RUTE: GUEST (READ-ONLY)
// ============================================================
function normalizeFotoUrls(foto) {
  if (!foto) return [];
  const list = Array.isArray(foto) ? foto : [foto];

  return list
    .filter(Boolean)
    .map((item) => {
      const value = String(item).trim();
      if (!value) return null;
      if (/^https?:\/\//i.test(value) || value.startsWith('/')) return value;
      return '/uploads/' + value;
    })
    .filter(Boolean);
}















// ============================================================
//  START SERVER
// ============================================================

// =====================
// KASBON ADMIN
// =====================
function normalizeKasbonPayload(body) {
  const src = body || {};
  const totalRAB = Math.max(0, Number(src.totalRAB) || 0);
  const termins = Array.isArray(src.termins) ? src.termins.map((t, i) => {
    let persen = Number(t.persen) || 0;
    let nominalManual = Math.max(0, Number(t.nominal) || 0);
    let nominal = 0;
    if (totalRAB > 0) {
      if (persen > 0) {
        // Nominal dihitung otomatis dari persen x RAB (nominal manual diabaikan)
        nominal = Math.round(totalRAB * persen / 100);
      } else if (nominalManual > 0) {
        // Data lama: nominal ada tapi persen kosong -> turunkan persen agar konsisten
        persen = Math.round((nominalManual / totalRAB) * 10000) / 100;
        nominal = Math.round(totalRAB * persen / 100);
      }
    } else {
      // Tanpa RAB tidak bisa hitung persen x RAB; pertahankan nominal lama agar data tidak hilang
      nominal = nominalManual;
    }
    return {
      label: String(t.label || `Termin ${i+1}`).trim(),
      persen,
      nominal,
      statusBayar: String(t.statusBayar || '').trim(),
      isSelected: !!t.isSelected,
    };
  }) : [];
  const normApproval = (a) => ({
    approved: !!(a && a.approved),
    date: String((a && a.date) || '').trim(),
    signer: String((a && a.signer) || '').trim(),
  });
  const approvalsSrc = src.approvals || {};
  return {
    noReg: String(src.noReg || '').trim(),
    orderNo: String(src.orderNo || '').trim(),
    tanggal: String(src.tanggal || '').trim(),
    kota: String(src.kota || 'Jakarta').trim(),
    judulPekerjaan: String(src.judulPekerjaan || '').trim(),
    statusProyek: String(src.statusProyek || '').trim(),
    deskripsiUtama: String(src.deskripsiUtama || '').trim(),
    totalRAB,
    termins,
    bank: String(src.bank || '').trim(),
    atasNama: String(src.atasNama || '').trim(),
    noRek: String(src.noRek || '').trim(),
    noteTransfer: String(src.noteTransfer || '').trim(),
    kodeAdr: String(src.kodeAdr || 'ADR').trim(),
    approvals: {
      penerima: normApproval(approvalsSrc.penerima),
      kasir: normApproval(approvalsSrc.kasir),
      direktur: normApproval(approvalsSrc.direktur),
      dirut: normApproval(approvalsSrc.dirut),
    },
  };
}

async function renderKasbon(req, res, role) {
  const isAdmin = role === 'admin';
  const baseUrl = isAdmin ? '/kasbon-admin' : '/kasbon-user';
  const items = await Kasbon.find().sort({ createdAt: -1, _id: -1 }).lean();
  const nama = req.session && req.session.user
    ? req.session.user.namaLengkap || req.session.user.username || 'User'
    : req.session.adminUser || 'Admin';
  res.render('kasbon-admin', {
    items,
    baseUrl,
    role,
    pageTitle: 'Kasbon - PT. DIAN GIRI SAPUTRA',
    activePage: 'kasbon',
    useTailwind: true,
    user: req.session.user || { username: req.session.adminUser || nama, namaLengkap: nama },
    adminUser: req.session.adminUser || nama,
    adminNamaLengkap: req.session.adminNamaLengkap || req.session.adminUser || nama,
    berhasil: req.query.simpan === '1',
    hapus: req.query.hapus === '1',
    gagal: req.query.gagal === '1',
  });
}





async function handleKasbonSave(req, res, forcedBaseUrl) {
  const body = req.body || {};
  const role = (req.session && req.session.isAdmin) ? 'admin' : 'user';
  const baseUrl = forcedBaseUrl || (role === 'admin' ? '/kasbon-admin' : '/kasbon-user');
  try {
    let payload = body;
    if (body.payload) {
      try { payload = JSON.parse(body.payload); } catch (e) { payload = body; }
    }
    const data = normalizeKasbonPayload(payload);
    data.diinputOleh = getNamaPenginput(req);
    const id = String((payload && payload.id) || body.id || '').trim();
    let savedId = '';
    if (id && mongoose.Types.ObjectId.isValid(id)) {
      const existing = await Kasbon.findById(id);
      if (existing) {
        // preserve existing approvals.signer defaults if missing
        Object.keys(data.approvals).forEach(k => {
          if (!data.approvals[k].signer && existing.approvals && existing.approvals[k] && existing.approvals[k].signer) {
            data.approvals[k].signer = existing.approvals[k].signer;
          }
        });
        await Kasbon.findByIdAndUpdate(id, { $set: data }, { new: true });
        savedId = id;
        const extra = req.query.preview === '1' ? ('&preview=' + savedId) : '';
        return res.redirect(baseUrl + '?simpan=1' + extra);
      }
    }
    const created = await Kasbon.create(data);
    savedId = String(created._id);
    const extra = req.query.preview === '1' ? ('&preview=' + savedId) : '';
    return res.redirect(baseUrl + '?simpan=1' + extra);
  } catch (err) {
    console.error('Gagal menyimpan kasbon:', err);
    return res.redirect(baseUrl + '?gagal=1');
  }
}
async function handleKasbonDelete(req, res, forcedBaseUrl) {
  const role = (req.session && req.session.isAdmin) ? 'admin' : 'user';
  const baseUrl = forcedBaseUrl || (role === 'admin' ? '/kasbon-admin' : '/kasbon-user');
  try {
    const id = req.params.id;
    if (mongoose.Types.ObjectId.isValid(id)) await Kasbon.findByIdAndDelete(id);
    return res.redirect(baseUrl + '?hapus=1');
  } catch (err) {
    console.error('Gagal hapus kasbon:', err);
    return res.redirect(baseUrl + '?gagal=1');
  }
}






// ============================================================
//  PENDAFTARAN ROUTE
//  Semua route website berada di folder ./routes
// ============================================================
const routeContext = {
  // route modules berada di folder routes/, jadi kembalikan __dirname root aplikasi
  get __dirname() { return __dirname; },
  get dns() { return dns; },
  get express() { return express; },
  get app() { return app; },
  get mongoose() { return mongoose; },
  get session() { return session; },
  get MongoStore() { return MongoStore; },
  get multer() { return multer; },
  get path() { return path; },
  get fs() { return fs; },
  get crypto() { return crypto; },
  get bcrypt() { return bcrypt; },
  get puppeteer() { return puppeteer; },
  get ExcelJS() { return ExcelJS; },
  get wrapText() { return wrapText; },
  get buildPrWorkbook() { return buildPrWorkbook; },
  get realtime() { return realtime; },
  get PORT() { return PORT; },
  get gridfsBucket() { return gridfsBucket; },
  get getMimeType() { return getMimeType; },
  get namaBerkasAsli() { return namaBerkasAsli; },
  get headerUnduhan() { return headerUnduhan; },
  get prefiksPengajuan() { return prefiksPengajuan; },
  get nomorPengajuanBaru() { return nomorPengajuanBaru; },
  get saveFileToGridFS() { return saveFileToGridFS; },
  get syncReqFilesToGridFS() { return syncReqFilesToGridFS; },
  get syncLocalUploadsToMongo() { return syncLocalUploadsToMongo; },
  get Admin() { return Admin; },
  get Vendor() { return Vendor; },
  get VendorEO() { return VendorEO; },
  get HargaDasar() { return HargaDasar; },
  get ProjectHargaDasar() { return ProjectHargaDasar; },
  get PengajuanHarga() { return PengajuanHarga; },
  get ProjectPengajuanHarga() { return ProjectPengajuanHarga; },
  get ProjectCatatanKeuangan() { return ProjectCatatanKeuangan; },
  get TransaksiCatatanKeuangan() { return TransaksiCatatanKeuangan; },
  get Kasbon() { return Kasbon; },
  get catatanKeuanganConfig() { return catatanKeuanganConfig; },
  get CatatanKeuanganKategori() { return CatatanKeuanganKategori; },
  get CK_PALETTE_WARNA() { return CK_PALETTE_WARNA; },
  get ckWarnaOtomatis() { return ckWarnaOtomatis; },
  get getKategoriCatatanKeuangan() { return getKategoriCatatanKeuangan; },
  get daftarKategoriCK() { return daftarKategoriCK; },
  get validasiKategoriCK() { return validasiKategoriCK; },
  get Laporan() { return Laporan; },
  get StokMasuk() { return StokMasuk; },
  get StokKeluar() { return StokKeluar; },
  get StokOpname() { return StokOpname; },
  get DataBahanKain() { return DataBahanKain; },
  get User() { return User; },
  get SuratJalan() { return SuratJalan; },
  get LabelPengiriman() { return LabelPengiriman; },
  get Lpj() { return Lpj; },
  get MateriApproval() { return MateriApproval; },
  get PaymentRequest() { return PaymentRequest; },
  get GudangKategori() { return GudangKategori; },
  get GudangItem() { return GudangItem; },
  get buildLpjWorkbook() { return buildLpjWorkbook; },
  get mongoUri() { return mongoUri; },
  get PUBLIC_EXACT_PATHS() { return PUBLIC_EXACT_PATHS; },
  get ADMIN_PREFIX_PATHS() { return ADMIN_PREFIX_PATHS; },
  get PUBLIC_IMAGE_EXT() { return PUBLIC_IMAGE_EXT; },
  get matchesPath() { return matchesPath; },
  get isPublicPath() { return isPublicPath; },
  get requiredRole() { return requiredRole; },
  get wantsJson() { return wantsJson; },
  get peranDariSesi() { return peranDariSesi; },
  get peranDariPath() { return peranDariPath; },
  get peranHalaman() { return peranHalaman; },
  get backUrlAman() { return backUrlAman; },
  get SHARED_POST_PATHS() { return SHARED_POST_PATHS; },
  get daftarArrayPR() { return daftarArrayPR; },
  get terbilangPR() { return terbilangPR; },
  get dataCetakPR() { return dataCetakPR; },
  get storage() { return storage; },
  get upload() { return upload; },
  get uploadMultiple() { return uploadMultiple; },
  get uploadFotoPengajuan() { return uploadFotoPengajuan; },
  get isAdminAuthenticated() { return isAdminAuthenticated; },
  get isUserAuthenticated() { return isUserAuthenticated; },
  get isAuthenticated() { return isAuthenticated; },
  get getNamaPenginput() { return getNamaPenginput; },
  get KODE_VERIFIKASI_PENDAFTARAN() { return KODE_VERIFIKASI_PENDAFTARAN; },
  get buatKodePemulihan() { return buatKodePemulihan; },
  get simpanKodePemulihan() { return simpanKodePemulihan; },
  get normalisasiKode() { return normalisasiKode; },
  get cekKodePemulihan() { return cekKodePemulihan; },
  get cariAkunByRole() { return cariAkunByRole; },
  get dasarUrlHargaDasar() { return dasarUrlHargaDasar; },
  get urlProjectHargaDasar() { return urlProjectHargaDasar; },
  get totalHargaSampelItems() { return totalHargaSampelItems; },
  get renderHargaDasar() { return renderHargaDasar; },
  get OPSI_BIAYA_PENGAJUAN_HARGA() { return OPSI_BIAYA_PENGAJUAN_HARGA; },
  get STATUS_PENGAJUAN_HARGA() { return STATUS_PENGAJUAN_HARGA; },
  get arrayBodyPengajuanHarga() { return arrayBodyPengajuanHarga; },
  get kodePengajuanHargaBaru() { return kodePengajuanHargaBaru; },
  get hitungSampelPerUnitPengajuanHarga() { return hitungSampelPerUnitPengajuanHarga; },
  get susunDataPengajuanHarga() { return susunDataPengajuanHarga; },
  get dasarUrlPengajuanHarga() { return dasarUrlPengajuanHarga; },
  get peranPengajuanHarga() { return peranPengajuanHarga; },
  get urlProjectPengajuanHarga() { return urlProjectPengajuanHarga; },
  get jalankanUploadFotoPengajuan() { return jalankanUploadFotoPengajuan; },
  get renderPengajuanHarga() { return renderPengajuanHarga; },
  get susunUlangUrutanPengajuanHarga() { return susunUlangUrutanPengajuanHarga; },
  get KATEGORI_CATATAN_KEUANGAN() { return KATEGORI_CATATAN_KEUANGAN; },
  get dasarUrlCatatanKeuangan() { return dasarUrlCatatanKeuangan; },
  get urlProjectCatatanKeuangan() { return urlProjectCatatanKeuangan; },
  get renderCatatanKeuangan() { return renderCatatanKeuangan; },
  get getLpjDashboardData() { return getLpjDashboardData; },
  get simpanLpjBaru() { return simpanLpjBaru; },
  get uploadFotoGudang() { return uploadFotoGudang; },
  get pastikanKategoriGudangAwal() { return pastikanKategoriGudangAwal; },
  get escapeRegexGudang() { return escapeRegexGudang; },
  get pelakuGudang() { return pelakuGudang; },
  get idGudangValid() { return idGudangValid; },
  get namaItemGudang() { return namaItemGudang; },
  get dataDashboardGudang() { return dataDashboardGudang; },
  get dataDetailGudang() { return dataDetailGudang; },
  get tambahKategoriGudang() { return tambahKategoriGudang; },
  get renderDashboardGudang() { return renderDashboardGudang; },
  get renderDetailGudang() { return renderDetailGudang; },
  get jadiArrayPR() { return jadiArrayPR; },
  get angkaPR() { return angkaPR; },
  get tanggalIndoPR() { return tanggalIndoPR; },
  get hitungSisaSaldoLpj() { return hitungSisaSaldoLpj; },
  get daftarLpjUntukPR() { return daftarLpjUntukPR; },
  get batalkanPenguranganSaldoLpjDariPR() { return batalkanPenguranganSaldoLpjDariPR; },
  get parseItemPR() { return parseItemPR; },
  get parsePenerimaPR() { return parsePenerimaPR; },
  get dataPaymentRequestDariBody() { return dataPaymentRequestDariBody; },
  get sinkronTotalLpj() { return sinkronTotalLpj; },
  get normalizeFotoUrls() { return normalizeFotoUrls; },
  get normalizeKasbonPayload() { return normalizeKasbonPayload; },
  get renderKasbon() { return renderKasbon; },
  get handleKasbonSave() { return handleKasbonSave; },
  get handleKasbonDelete() { return handleKasbonDelete; },
};

// Static dipasang setelah access control, sebelum route dijalankan.
app.use(express.static(path.join(__dirname, 'public')));

require('./routes')(routeContext);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server berjalan di http://0.0.0.0:${PORT}`);
});
