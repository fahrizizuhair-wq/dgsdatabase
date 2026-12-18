// ============================================================
//  ROUTE: lpj
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/lpj', (req, res) => {
  if (req.session && req.session.isAdmin) return res.redirect('/lpj-admin');
  return res.redirect('/lpj-user');
});

app.get('/lpj-admin', isAdminAuthenticated, async (req, res) => {
  try {
    const data = await getLpjDashboardData(req.query);
    res.render('lpj-admin', {
      ...data,
      role: 'admin',
      adminUser: req.session.adminUser,
      user: req.session.user,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat data dashboard LPJ admin: ' + err.message);
  }
});

app.post('/lpj-admin/add', isAdminAuthenticated, async (req, res) => {
  try {
    const redirectTo = await simpanLpjBaru(req, '/lpj-admin');
    res.redirect(redirectTo);
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menyimpan LPJ baru: ' + err.message);
  }
});

app.get('/lpj-user', isUserAuthenticated, async (req, res) => {
  try {
    // Admin yang membuka halaman user diarahkan ke versi admin
    if (req.session.isAdmin) return res.redirect('/lpj-admin');

    const data = await getLpjDashboardData(req.query);
    res.render('lpj-user', {
      ...data,
      role: 'user',
      user: req.session.user,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat data dashboard LPJ: ' + err.message);
  }
});

app.post('/lpj-user/add', isUserAuthenticated, async (req, res) => {
  try {
    const redirectTo = await simpanLpjBaru(req, '/lpj-user');
    res.redirect(redirectTo);
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menyimpan LPJ baru: ' + err.message);
  }
});

app.get('/lpj/detail/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const lpj = await Lpj.findById(id).lean();

    if (!lpj) {
      return res.status(404).send('Workspace LPJ tidak ditemukan.');
    }

    const rincian = Array.isArray(lpj.rincianPengeluaran) ? lpj.rincianPengeluaran : [];
    const vault = Array.isArray(lpj.vaultNota) ? lpj.vaultNota : [];

    const kasbon = Number(lpj.anggaranKasbon) || 0;
    const pengeluaran =
      rincian.length > 0
        ? rincian.reduce((acc, row) => acc + (Number(row.nominal) || 0), 0)
        : Number(lpj.totalPengeluaran) || 0;
    const sisaSaldo = kasbon - pengeluaran;

    let progress = kasbon > 0 ? Math.round((pengeluaran / kasbon) * 100) : 0;
    if (progress > 100) progress = 100;
    if (progress < 0) progress = 0;

    lpj.progressBelanja = progress;
    lpj.sisaSaldo = sisaSaldo;
    lpj.totalPengeluaran = pengeluaran;
    lpj.rincianPengeluaran = rincian;
    lpj.vaultNota = vault;

    // Gabungkan seluruh nota: nota dari catatan belanja + upload manual di vault
    const vaultItems = [];
    rincian.forEach((item) => {
      if (item.notaPath) {
        vaultItems.push({
          filePath: item.notaPath,
          fileName: item.notaNama || 'Nota pengeluaran',
          uploadedAt: item.tanggal || lpj.createdAt || new Date(),
          sumber: 'Rincian Belanja',
          keterangan: item.namaItem || '',
        });
      }
    });
    vault.forEach((item) => {
      if (item.filePath) {
        vaultItems.push({
          filePath: item.filePath,
          fileName: item.fileName || 'Nota',
          uploadedAt: item.uploadedAt || lpj.createdAt || new Date(),
          sumber: 'Vault Manual',
          keterangan: item.diinputOleh || '',
        });
      }
    });
    vaultItems.sort((a, b) => {
      const tA = new Date(a.uploadedAt).getTime() || 0;
      const tB = new Date(b.uploadedAt).getTime() || 0;
      return tB - tA;
    });

    const tabDiizinkan = ['ringkasan', 'pencairan', 'rincian', 'vault'];
    const activeTab = tabDiizinkan.includes(req.query.tab) ? req.query.tab : 'ringkasan';

    res.render('lpj-detail', {
      lpj,
      vaultItems,
      totalRincian: rincian.length,
      totalNota: vaultItems.length,
      activeTab,
      role: req.session.isAdmin ? 'admin' : req.session.isUser ? 'user' : 'guest',
      lpjBasePath: req.session && req.session.isAdmin ? '/lpj-admin' : '/lpj-user',
      adminUser: req.session.adminUser,
      user: req.session.user,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat detail LPJ: ' + err.message);
  }
});

app.get('/lpj/export-excel/:id', async (req, res) => {
  try {
    const lpj = await Lpj.findById(req.params.id).lean();
    if (!lpj) {
      return res.status(404).send('Workspace LPJ tidak ditemukan.');
    }

    const workbook = await buildLpjWorkbook(lpj);

    const namaBerkas =
      String(lpj.namaKegiatan || 'LPJ')
        .replace(/[^\x20-\x7E]/g, '')
        .replace(/[\\/:*?"<>|]/g, '')
        .trim()
        .replace(/\s+/g, '_')
        .slice(0, 80) || 'LPJ';

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="LPJ_${namaBerkas}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('Gagal export Excel LPJ:', err);
    res.status(500).send('Gagal export Excel LPJ: ' + err.message);
  }
});

app.post('/lpj/detail/:id/tambah-catatan', upload.single('nota'), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);

    const { id } = req.params;
    const { kategoriPengeluaran, jenisPembayaran, namaItem, keterangan, qty, hargaSatuan, nominal, tanggal } = req.body;

    const lpj = await Lpj.findById(id);
    if (!lpj) return res.status(404).send('LPJ tidak ditemukan');

    const qtyAngka = Number(qty) || 0;
    const hargaAngka = Number(hargaSatuan) || 0;
    const hitungOtomatis = String(req.body.hitungOtomatis == null ? '1' : req.body.hitungOtomatis) !== '0';
    const nominalAngka = hitungOtomatis ? qtyAngka * hargaAngka : (Number(nominal) || 0);
    const jenisDipilih = String(jenisPembayaran || '').trim().toUpperCase() === 'DP' ? 'DP' : 'Lunas';

    let tanggalCatatan = new Date();
    if (tanggal) {
      const parts = String(tanggal).split('-');
      if (parts.length === 3) {
        tanggalCatatan = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
      } else {
        const parsed = new Date(tanggal);
        if (!isNaN(parsed.getTime())) tanggalCatatan = parsed;
      }
    }

    if (!Array.isArray(lpj.rincianPengeluaran)) lpj.rincianPengeluaran = [];
    lpj.rincianPengeluaran.push({
      tanggal: tanggalCatatan,
      kategoriPengeluaran: kategoriPengeluaran || '',
      jenisPembayaran: jenisDipilih,
      namaItem: namaItem || '',
      keterangan: keterangan || '',
      qty: qtyAngka,
      hargaSatuan: hargaAngka,
      hitungOtomatis,
      nominal: nominalAngka,
      notaPath: req.file ? '/uploads/' + req.file.filename : '',
      notaNama: req.file ? req.file.originalname : '',
    });

    sinkronTotalLpj(lpj);
    await lpj.save();

    res.redirect('/lpj/detail/' + id + '?tab=rincian');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menyimpan catatan belanja: ' + err.message);
  }
});

app.post('/lpj/detail/:id/edit-catatan/:itemId', upload.single('nota'), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);

    const { id, itemId } = req.params;
    const { kategoriPengeluaran, jenisPembayaran, namaItem, keterangan, qty, hargaSatuan, nominal, tanggal } = req.body;

    const lpj = await Lpj.findById(id);
    if (!lpj) return res.status(404).send('LPJ tidak ditemukan');

    const qtyAngka = Number(qty) || 0;
    const hargaAngka = Number(hargaSatuan) || 0;
    const hitungOtomatis = String(req.body.hitungOtomatis == null ? '1' : req.body.hitungOtomatis) !== '0';
    const nominalAngka = hitungOtomatis ? qtyAngka * hargaAngka : (Number(nominal) || 0);
    const jenisDipilih = String(jenisPembayaran || '').trim().toUpperCase() === 'DP' ? 'DP' : 'Lunas';

    let tanggalCatatan = new Date();
    if (tanggal) {
      const parts = String(tanggal).split('-');
      if (parts.length === 3) {
        tanggalCatatan = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
      } else {
        const parsed = new Date(tanggal);
        if (!isNaN(parsed.getTime())) tanggalCatatan = parsed;
      }
    }

    if (Array.isArray(lpj.rincianPengeluaran)) {
      const item =
        (typeof lpj.rincianPengeluaran.id === 'function' ? lpj.rincianPengeluaran.id(itemId) : null) ||
        lpj.rincianPengeluaran.find((r) => String(r._id) === String(itemId));

      if (item) {
        item.tanggal = tanggalCatatan;
        item.kategoriPengeluaran = kategoriPengeluaran || item.kategoriPengeluaran;
        item.jenisPembayaran = jenisDipilih;
        item.namaItem = namaItem || item.namaItem;
        item.keterangan = keterangan !== undefined ? keterangan : item.keterangan;
        item.qty = qtyAngka;
        item.hargaSatuan = hargaAngka;
        item.hitungOtomatis = hitungOtomatis;
        item.nominal = nominalAngka;

        if (req.file) {
          item.notaPath = '/uploads/' + req.file.filename;
          item.notaNama = req.file.originalname;
        }
      }
    }

    sinkronTotalLpj(lpj);
    await lpj.save();

    res.redirect('/lpj/detail/' + id + '?tab=rincian');
  } catch (err) {
    console.error('Error saat mengedit catatan belanja:', err);
    res.status(500).send('Gagal mengedit catatan belanja: ' + err.message);
  }
});

app.post('/lpj/detail/:id/tambah-pencairan', async (req, res) => {
  try {
    const { id } = req.params;
    const { nominal, keterangan, tanggal } = req.body;

    const lpj = await Lpj.findById(id);
    if (!lpj) return res.status(404).send('LPJ tidak ditemukan');

    const nominalAngka = Number(nominal) || 0;

    let tanggalPencairan = new Date();
    if (tanggal) {
      const parts = String(tanggal).split('-');
      if (parts.length === 3) {
        tanggalPencairan = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
      } else {
        const parsed = new Date(tanggal);
        if (!isNaN(parsed.getTime())) tanggalPencairan = parsed;
      }
    }

    if (!lpj.riwayatPencairan) lpj.riwayatPencairan = [];
    lpj.riwayatPencairan.push({
      tanggal: tanggalPencairan,
      nominal: nominalAngka,
      keterangan: keterangan || '',
    });

    // Tambah juga ke total anggaran kasbon jika pencairan baru menambah dana
    lpj.anggaranKasbon = (lpj.anggaranKasbon || 0) + nominalAngka;

    sinkronTotalLpj(lpj);
    await lpj.save();

    res.redirect('/lpj/detail/' + id + '?tab=pencairan');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menyimpan pencairan: ' + err.message);
  }
});

app.post('/lpj/detail/:id/hapus-nota/:notaId', async (req, res) => {
  try {
    const { id, notaId } = req.params;
    const lpj = await Lpj.findById(id);
    if (lpj && Array.isArray(lpj.vaultNota)) {
      lpj.vaultNota = lpj.vaultNota.filter((v) => String(v._id) !== String(notaId));
      await lpj.save();
    }
    res.redirect('/lpj/detail/' + id + '?tab=vault');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menghapus nota: ' + err.message);
  }
});

app.post('/lpj/detail/:id/tambah-nota', upload.single('nota'), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);

    const { id } = req.params;
    const lpj = await Lpj.findById(id);
    if (!lpj) return res.status(404).send('LPJ tidak ditemukan');

    if (!req.file) {
      return res.redirect('/lpj/detail/' + id + '?tab=vault');
    }

    if (!Array.isArray(lpj.vaultNota)) lpj.vaultNota = [];
    lpj.vaultNota.push({
      filePath: '/uploads/' + req.file.filename,
      fileName: req.file.originalname,
      uploadedAt: new Date(),
      diinputOleh: getNamaPenginput(req),
    });

    await lpj.save();

    res.redirect('/lpj/detail/' + id + '?tab=vault');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menyimpan nota ke vault: ' + err.message);
  }
});
  }
};
