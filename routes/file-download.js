// ============================================================
//  ROUTE: file-download
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/uploads/:filename', async (req, res) => {
  try {
    const filename = req.params.filename;
    const localPath = path.join(__dirname, 'public/uploads', filename);

    // 1. Jika file ada di penyimpanan lokal, sajikan langsung
    if (fs.existsSync(localPath)) {
      return res.sendFile(localPath);
    }

    // 2. Jika tidak ada di lokal (setelah server restart / wake up dari sleep / deploy baru),
    // ambil dari MongoDB Atlas GridFS
    if (!gridfsBucket) {
      return res.status(404).send('Layanan database file sedang bersiap...');
    }

    const files = await gridfsBucket.find({ filename }).toArray();
    if (!files || files.length === 0) {
      return res.status(404).send('File tidak ditemukan di database.');
    }

    const fileDoc = files[0];
    const contentType = fileDoc.contentType || getMimeType(filename);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);

    // Pastikan folder public/uploads ada untuk caching lokal
    const uploadDir = path.join(__dirname, 'public/uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const downloadStream = gridfsBucket.openDownloadStreamByName(filename);
    const writeStream = fs.createWriteStream(localPath);

    downloadStream.pipe(writeStream);
    downloadStream.pipe(res);

    downloadStream.on('error', (err) => {
      console.error('Error saat streaming file dari GridFS:', err);
      if (!res.headersSent) res.status(404).send('Gagal mengunduh file.');
    });
  } catch (err) {
    console.error('Error route /uploads/:filename:', err);
    if (!res.headersSent) res.status(500).send('Terjadi kesalahan saat memuat file.');
  }
});

app.get('/materi-approval/download/:id', async (req, res) => {
  try {
    const materi = await MateriApproval.findById(req.params.id).lean();
    if (!materi) {
      return res.status(404).send('Data pengajuan tidak ditemukan.');
    }
    if (!materi.fileUrl) {
      return res.status(404).send('Pengajuan ini tidak memiliki berkas pendukung.');
    }

    const namaTersimpan = path.basename(String(materi.fileUrl).split('?')[0]);
    const namaUnduhan = namaBerkasAsli(materi.fileName) || namaTersimpan;
    const localPath = path.join(__dirname, 'public/uploads', namaTersimpan);

    // 1. File tersedia di disk lokal
    if (fs.existsSync(localPath)) {
      res.setHeader('Content-Type', getMimeType(namaTersimpan));
      res.setHeader('Content-Disposition', headerUnduhan(namaUnduhan));
      return res.sendFile(localPath);
    }

    // 2. Fallback ke GridFS
    if (!gridfsBucket) {
      return res.status(404).send('Layanan database file sedang bersiap...');
    }

    const files = await gridfsBucket.find({ filename: namaTersimpan }).toArray();
    if (!files || files.length === 0) {
      return res.status(404).send('Berkas tidak ditemukan di database.');
    }

    res.setHeader('Content-Type', files[0].contentType || getMimeType(namaTersimpan));
    res.setHeader('Content-Disposition', headerUnduhan(namaUnduhan));

    const downloadStream = gridfsBucket.openDownloadStreamByName(namaTersimpan);
    downloadStream.on('error', (err) => {
      console.error('Error saat mengunduh berkas approval dari GridFS:', err);
      if (!res.headersSent) res.status(404).send('Gagal mengunduh berkas.');
    });
    downloadStream.pipe(res);
  } catch (err) {
    console.error('Error route /materi-approval/download/:id:', err);
    if (!res.headersSent) res.status(500).send('Terjadi kesalahan saat mengunduh berkas.');
  }
});

app.get('/payment-request/download/:id', async (req, res) => {
  try {
    const pengajuan = await PaymentRequest.findById(req.params.id).lean();
    if (!pengajuan) {
      return res.status(404).send('Data payment request tidak ditemukan.');
    }
    if (!pengajuan.fileUrl) {
      return res.status(404).send('Pengajuan ini tidak memiliki berkas pendukung.');
    }

    const namaTersimpan = path.basename(String(pengajuan.fileUrl).split('?')[0]);
    const namaUnduhan = namaBerkasAsli(pengajuan.fileName) || namaTersimpan;
    const localPath = path.join(__dirname, 'public/uploads', namaTersimpan);

    if (fs.existsSync(localPath)) {
      res.setHeader('Content-Type', getMimeType(namaTersimpan));
      res.setHeader('Content-Disposition', headerUnduhan(namaUnduhan));
      return res.sendFile(localPath);
    }

    if (!gridfsBucket) {
      return res.status(404).send('Layanan database file sedang bersiap...');
    }

    const files = await gridfsBucket.find({ filename: namaTersimpan }).toArray();
    if (!files || files.length === 0) {
      return res.status(404).send('Berkas tidak ditemukan di database.');
    }

    res.setHeader('Content-Type', files[0].contentType || getMimeType(namaTersimpan));
    res.setHeader('Content-Disposition', headerUnduhan(namaUnduhan));

    const downloadStream = gridfsBucket.openDownloadStreamByName(namaTersimpan);
    downloadStream.on('error', (err) => {
      console.error('Error saat mengunduh berkas payment request dari GridFS:', err);
      if (!res.headersSent) res.status(404).send('Gagal mengunduh berkas.');
    });
    downloadStream.pipe(res);
  } catch (err) {
    console.error('Error route /payment-request/download/:id:', err);
    if (!res.headersSent) res.status(500).send('Terjadi kesalahan saat mengunduh berkas.');
  }
});

app.get('/payment-request/detail/:id', async (req, res) => {
  try {
    const pengajuan = await PaymentRequest.findById(req.params.id).lean();
    if (!pengajuan) {
      return res.status(404).send('Payment request tidak ditemukan.');
    }

    const totalPR = Number(pengajuan.totalNominal) || 0;
    const lpjAktif = pengajuan.lpjId ? await Lpj.findById(pengajuan.lpjId).lean() : null;
    const anggaranKasbon = lpjAktif
      ? Number(lpjAktif.anggaranKasbon) || 0
      : Number(pengajuan.anggaranKasbon) || 0;
    const sisaSaldoSaatIni = lpjAktif
      ? hitungSisaSaldoLpj(lpjAktif)
      : Number(pengajuan.sisaSaldoAwal) || 0;
    const sisaSaldoSaatPengajuan = Number(pengajuan.sisaSaldoAwal) || 0;
    const infoAnggaranPR = {
      adaLpj: Boolean(pengajuan.lpjId),
      namaLpj: lpjAktif
        ? String(lpjAktif.namaKegiatan || '')
        : String(pengajuan.namaLpj || pengajuan.pekerjaan || ''),
      anggaranKasbon,
      totalPengeluaranPR: totalPR,
      sisaSaldoSaatIni,
      sisaSaldoSaatPengajuan,
      // Kompatibel dengan data lama: sisaSaldoAwal kini berarti saldo saat ini.
      sisaSaldoAwal: sisaSaldoSaatIni,
      sisaSaldoSetelahPR: sisaSaldoSaatIni - totalPR,
      saldoDikurangi: false,
    };

    res.render('payment-request-detail', {
      pengajuan,
      infoAnggaranPR,
      dataCetak: dataCetakPR(pengajuan, infoAnggaranPR),
      role: (function () {
        const q = String((req.query && req.query.peran) || '').toLowerCase();
        return q === 'user' || q === 'admin' ? q : peranDariSesi(req);
      })(),
      user: req.session.user || {
        username: req.session.adminUser || 'User',
        namaLengkap: req.session.adminUser || 'User',
      },
      adminUser: req.session.adminUser || '',
      pageTitle: 'Dokumen Payment Request — PT. DIAN GIRI SAPUTRA',
      useTailwind: true,
    });
  } catch (err) {
    console.error('Error route /payment-request/detail/:id:', err);
    if (!res.headersSent) res.status(500).send('Gagal memuat dokumen payment request.');
  }
});

app.get('/payment-request/cetak/:id', async (req, res) => {
  try {
    const pengajuan = await PaymentRequest.findById(req.params.id).lean();
    if (!pengajuan) return res.status(404).send('Payment request tidak ditemukan.');

    const totalPR = Number(pengajuan.totalNominal) || 0;
    const lpjAktif = pengajuan.lpjId ? await Lpj.findById(pengajuan.lpjId).lean() : null;
    const infoAnggaranPR = {
      adaLpj: Boolean(pengajuan.lpjId),
      namaLpj: lpjAktif
        ? String(lpjAktif.namaKegiatan || '')
        : String(pengajuan.namaLpj || pengajuan.pekerjaan || ''),
      anggaranKasbon: lpjAktif
        ? Number(lpjAktif.anggaranKasbon) || 0
        : Number(pengajuan.anggaranKasbon) || 0,
      totalPengeluaranPR: totalPR,
    };

    res.render('payment-request-print', {
      pengajuan,
      dataCetak: dataCetakPR(pengajuan, infoAnggaranPR),
      pageTitle: 'Cetak Payment Request',
      useTailwind: false,
    });
  } catch (err) {
    console.error('Error route /payment-request/cetak/:id:', err);
    if (!res.headersSent) res.status(500).send('Gagal menyiapkan cetak payment request.');
  }
});

app.get('/payment-request/export-excel/:id', async (req, res) => {
  try {
    const pengajuan = await PaymentRequest.findById(req.params.id).lean();
    if (!pengajuan) return res.status(404).send('Payment request tidak ditemukan.');

    const totalPR = Number(pengajuan.totalNominal) || 0;
    const lpjAktif = pengajuan.lpjId ? await Lpj.findById(pengajuan.lpjId).lean() : null;
    const infoAnggaranPR = {
      adaLpj: Boolean(pengajuan.lpjId),
      namaLpj: lpjAktif
        ? String(lpjAktif.namaKegiatan || '')
        : String(pengajuan.namaLpj || pengajuan.pekerjaan || ''),
      anggaranKasbon: lpjAktif
        ? Number(lpjAktif.anggaranKasbon) || 0
        : Number(pengajuan.anggaranKasbon) || 0,
      totalPengeluaranPR: totalPR,
      sisaSaldoSaatIni: lpjAktif ? hitungSisaSaldoLpj(lpjAktif) : Number(pengajuan.sisaSaldoAwal) || 0,
      sisaSaldoSaatPengajuan: Number(pengajuan.sisaSaldoAwal) || 0,
    };

    const dataCetak = dataCetakPR(pengajuan, infoAnggaranPR);
    const workbook = await buildPrWorkbook(dataCetak, pengajuan);

    const namaBerkas =
      String(pengajuan.pekerjaan || 'Payment-Request')
        .replace(/[^\x20-\x7E]/g, '')
        .replace(/[\\/:*?"<>|]/g, '')
        .trim()
        .replace(/\s+/g, '_')
        .slice(0, 80) || 'Payment-Request';

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="PR_${namaBerkas}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('Gagal export Excel Payment Request:', err);
    if (!res.headersSent) res.status(500).send('Gagal export Excel Payment Request: ' + err.message);
  }
});
  }
};
