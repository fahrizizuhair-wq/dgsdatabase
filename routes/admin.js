// ============================================================
//  ROUTE: admin
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/dashboard-admin', isAuthenticated, async (req, res) => {
  try {
    const totalVendor = await Vendor.countDocuments();
    const totalHargaDasar = await HargaDasar.countDocuments();
    const stokMasukList = await StokMasuk.find();
    const totalStokMasuk = stokMasukList.reduce((acc, item) => acc + (Number(item.jumlah) || Number(item.qty) || 0), 0);

    // Statistik per bulan (Jan–Jun) untuk grafik
    let statistikPerBulan = [0, 0, 0, 0, 0, 0];
    stokMasukList.forEach((item) => {
      if (item.tanggal) {
        const bulan = new Date(item.tanggal).getMonth(); // 0 = Jan
        if (bulan >= 0 && bulan < 6) {
          statistikPerBulan[bulan] += Number(item.jumlah) || Number(item.qty) || 0;
        }
      }
    });

    const totalVolumeSemester = statistikPerBulan.reduce((a, b) => a + b, 0);
    const rataRataBulan = Math.round(totalVolumeSemester / 6);

    // Sesi lama mungkin belum menyimpan nama lengkap; ambil dari database bila perlu.
    let adminNamaLengkap = req.session.adminNamaLengkap;
    if (!adminNamaLengkap && req.session.adminUser) {
      const adminAktif = await Admin.findOne({ username: req.session.adminUser }).lean();
      adminNamaLengkap = adminAktif && adminAktif.namaLengkap
        ? adminAktif.namaLengkap
        : req.session.adminUser;
    }

    res.render('dashboard-admin', {
      totalVendor,
      totalHargaDasar,
      totalStokMasuk,
      statistikPerBulan,
      totalVolumeSemester,
      rataRataBulan,
      currentUser: req.session.user,
      user: req.session.user, // <-- Tambahkan baris ini agar profil/sapaan admin di sidebar ikut tampil normal
      adminUser: req.session.adminUser || '',
      adminNamaLengkap: adminNamaLengkap || 'Administrator',
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat dashboard admin.');
  }
});

app.get('/admin', isAuthenticated, async (req, res) => {
  try {
    const perPage = 20;
    const page = parseInt(req.query.page) || 1;
    const search = req.query.search || '';
    const kategori = req.query.kategori || '';
    const status = req.query.status || '';
    const wilayah = req.query.wilayah || '';

    let query = {};
    if (search) {
      query.$or = [
        { idVendor: { $regex: search, $options: 'i' } },
        { namaVendor: { $regex: search, $options: 'i' } },
        { kategori: { $regex: search, $options: 'i' } },
        { wilayah: { $regex: search, $options: 'i' } },
        { kontak: { $regex: search, $options: 'i' } },
      ];
    }
    if (kategori) query.kategori = kategori;
    if (status) query.status = status;
    if (wilayah) query.wilayah = wilayah;

    const vendors = await Vendor.find(query)
      .sort({ idVendor: 1 })
      .skip((page - 1) * perPage)
      .limit(perPage);
    const totalData = await Vendor.countDocuments(query);
    const totalPages = Math.ceil(totalData / perPage);

    const totalVendorAktif = await Vendor.countDocuments({ status: 'Aktif' });
    const totalVendorTidakAktif = await Vendor.countDocuments({ status: { $ne: 'Aktif' } });
    const kategoriList = await Vendor.distinct('kategori');
    const totalKategori = kategoriList.length;
    const nextIdVendor = 'VND-' + String((await Vendor.countDocuments()) + 1).padStart(3, '0');

    res.render('admin', {
      vendors,
      currentPage: page,
      totalPages,
      totalVendorAktif,
      totalVendorTidakAktif,
      totalKategori,
      nextIdVendor,
      search,
      kategori,
      status,
      wilayah,
      namaPenginput: getNamaPenginput(req),
    });
  } catch (err) {
    console.error('Gagal memuat data admin:', err);
    res.status(500).send('Terjadi kesalahan pada server.');
  }
});

app.post('/admin/vendor/add', upload.array('foto', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { idVendor, namaVendor, wilayah, kategori, kontak, rating, status, deskripsi } = req.body;
    const fotoFiles = req.files ? req.files.map((f) => f.filename) : [];

    const newVendor = new Vendor({
      idVendor: idVendor ? idVendor.toUpperCase() : '',
      namaVendor: namaVendor || '',
      wilayah: wilayah || '',
      kategori,
      kontak,
      rating,
      status,
      deskripsi: deskripsi || '',
      diinputOleh: getNamaPenginput(req),
      foto: fotoFiles,
    });

    await newVendor.save();
    res.redirect('/admin?success=tambah');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menambah vendor: ' + err.message);
  }
});

app.get('/admin/vendor/:id', isAuthenticated, async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.id);
    res.render('vendor-detail', { vendor, isAdmin: true });
  } catch (err) {
    console.error(err);
    res.status(500).send('Error');
  }
});

app.post('/admin/vendor/edit/:id', upload.array('foto', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { idVendor, namaVendor, wilayah, kategori, kontak, rating, status, deskripsi } = req.body;

    const updateData = {
      idVendor: idVendor ? idVendor.toUpperCase() : '',
      namaVendor: namaVendor || '',
      wilayah: wilayah || '',
      kategori,
      kontak,
      rating,
      status,
      deskripsi: deskripsi ? deskripsi.toUpperCase() : '',
    };
    if (req.files && req.files.length > 0) {
      updateData.foto = req.files.map((f) => f.filename);
    }

    await Vendor.findByIdAndUpdate(req.params.id, updateData);
    res.redirect('/admin');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memperbarui data vendor: ' + err.message);
  }
});

app.post('/admin/vendor/delete/:id', async (req, res) => {
  try {
    await Vendor.findByIdAndDelete(req.params.id);
    res.redirect('/admin');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menghapus vendor.');
  }
});
  }
};
