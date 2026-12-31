// ============================================================
//  ROUTE: vendor-eo
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/export-vendor-eo-excel', async (req, res) => {
  try {
    const dataVendor = await VendorEO.find({}).sort({ idVendor: 1, _id: 1 }).lean();
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Data Vendor Event');

    worksheet.columns = [
      { header: 'No', key: 'no', width: 8 },
      { header: 'ID Vendor', key: 'idVendor', width: 15 },
      { header: 'Nama Vendor', key: 'namaVendor', width: 28 },
      { header: 'Kategori', key: 'kategori', width: 20 },
      { header: 'Kota', key: 'kota', width: 18 },
      { header: 'Daerah', key: 'daerah', width: 18 },
      { header: 'Kontak', key: 'kontak', width: 18 },
      { header: 'Alamat', key: 'alamat', width: 30 },
      { header: 'Sosial Media', key: 'sosialMedia', width: 24 },
      { header: 'Website / Katalog', key: 'website', width: 28 },
      { header: 'Deskripsi', key: 'deskripsi', width: 35 },
      { header: 'Diinput Oleh', key: 'diinputOleh', width: 20 },
    ];

    dataVendor.forEach((vendor, index) => {
      worksheet.addRow({
        no: index + 1,
        idVendor: vendor.idVendor || '-',
        namaVendor: vendor.namaVendor || '-',
        kategori: vendor.kategori || '-',
        kota: vendor.kota || '-',
        daerah: vendor.daerah || '-',
        kontak: vendor.kontak || '-',
        alamat: vendor.alamat || '-',
        sosialMedia: vendor.sosialMedia || '-',
        website: vendor.website || vendor.katalog || '-',
        deskripsi: vendor.deskripsi || '-',
        diinputOleh: vendor.diinputOleh || '-',
      });
    });

    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, size: 12 };
    headerRow.height = 24;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=Data_Vendor_Event.xlsx');
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error('Error ekspor vendor event:', error);
    res.status(500).send('Terjadi kesalahan saat mengunduh data vendor event.');
  }
});

app.get('/vendor-eo-admin', isAuthenticated, async (req, res) => {
  try {
    const { search, kategori, kota } = req.query;
    const query = {};

    if (search) {
      query.$or = [
        { namaVendor: { $regex: search, $options: 'i' } },
        { kategori: { $regex: search, $options: 'i' } },
        { kota: { $regex: search, $options: 'i' } },
        { kontak: { $regex: search, $options: 'i' } },
        { deskripsi: { $regex: search, $options: 'i' } },
        { alamat: { $regex: search, $options: 'i' } },
      ];
    }
    if (kategori) query.kategori = kategori;
    if (kota) query.kota = kota;

    const vendors = await VendorEO.find(query).sort({ createdAt: -1, _id: -1 }).lean();
    const kategoriOptions = ['EO', 'Event Equipment', 'Decoration', 'Production', 'Percetakan', 'Transportasi', 'FnB', 'Outbond', 'Oleh-Oleh', 'Medic&Security', 'Golf', 'MC', 'Usher/SPG', 'Entertaiment'];
    const kotaOptions = ['Jakarta Barat', 'Jakarta Utara', 'Jakarta Pusat', 'Jakarta Timur', 'Jakarta Selatan', 'Depok', 'Tangerang', 'Bekasi', 'Banjarmasin', 'Balikpapan', 'Samarinda', 'Balikpapan Selatan', 'Balikpapan Tengah', 'Bogor', 'Bandung', 'Kota Yogyakarta', 'Sleman', 'Bantul', 'Umbulharjo', 'Mantrijeron', 'Tegal Rejo', 'Bali', 'Denpasar', 'Jimbaran', 'Kuta Selatan', 'Malang', 'Surabaya', 'Banyuwangi'];
    const filterKategoriList = (await VendorEO.distinct('kategori')).map(v => String(v || '').trim()).filter(Boolean).sort((a,b)=>a.localeCompare(b,'id'));
    const filterKotaList = (await VendorEO.distinct('kota')).map(v => String(v || '').trim()).filter(Boolean).sort((a,b)=>a.localeCompare(b,'id'));
    const totalVendor = await VendorEO.countDocuments();
    const nextIdVendor = 'VEO-' + String(totalVendor + 1).padStart(3, '0');

    res.render('vendor-eo-admin', {
      vendors,
      search: search || '',
      kategori: kategori || '',
      kota: kota || '',
      kategoriList: kategoriOptions,
      kotaList: kotaOptions,
      filterKategoriList,
      filterKotaList,
      totalVendor,
      totalKategori: filterKategoriList.length,
      totalKota: filterKotaList.length,
      nextIdVendor,
      adminUser: req.session.adminUser || 'Admin',
      adminNamaLengkap: req.session.adminNamaLengkap || req.session.adminUser || 'Administrator',
    });
  } catch (err) {
    console.error('Gagal memuat vendor EO admin:', err);
    res.status(500).send('Gagal memuat data vendor event: ' + err.message);
  }
});

app.post('/vendor-eo-admin/add', isAuthenticated, upload.array('foto', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const body = req.body || {};
    const fotoFiles = req.files ? req.files.map((f) => f.filename) : [];
    const totalVendor = await VendorEO.countDocuments();
    const idVendor = String(body.idVendor || '').trim() || 'VEO-' + String(totalVendor + 1).padStart(3, '0');
    await VendorEO.create({
      idVendor: idVendor.toUpperCase(),
      namaVendor: String(body.namaVendor || '').trim(),
      kategori: String(body.kategori || '').trim(),
      deskripsi: String(body.deskripsi || '').trim(),
      daerah: String(body.daerah || '').trim(),
      kota: String(body.kota || '').trim(),
      alamat: String(body.alamat || '').trim(),
      kontak: String(body.kontak || '').trim(),
      sosialMedia: String(body.sosialMedia || '').trim(),
      website: String(body.website || '').trim(),
      katalog: String(body.katalog || '').trim(),
      status: String(body.status || 'Aktif').trim(),
      diinputOleh: getNamaPenginput(req),
      foto: fotoFiles,
    });
    res.redirect('/vendor-eo-admin?success=tambah');
  } catch (err) {
    console.error('Gagal menambah vendor EO:', err);
    res.status(500).send('Gagal menambah vendor event: ' + err.message);
  }
});

app.post('/vendor-eo-admin/edit/:id', isAuthenticated, upload.array('foto', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const body = req.body || {};
    const updateData = {
      idVendor: String(body.idVendor || '').trim().toUpperCase(),
      namaVendor: String(body.namaVendor || '').trim(),
      kategori: String(body.kategori || '').trim(),
      deskripsi: String(body.deskripsi || '').trim(),
      daerah: String(body.daerah || '').trim(),
      kota: String(body.kota || '').trim(),
      alamat: String(body.alamat || '').trim(),
      kontak: String(body.kontak || '').trim(),
      sosialMedia: String(body.sosialMedia || '').trim(),
      website: String(body.website || '').trim(),
      katalog: String(body.katalog || '').trim(),
      status: String(body.status || 'Aktif').trim(),
    };
    if (req.files && req.files.length > 0) {
      updateData.foto = req.files.map((f) => f.filename);
    }
    await VendorEO.findByIdAndUpdate(req.params.id, updateData);
    res.redirect('/vendor-eo-admin?success=edit');
  } catch (err) {
    console.error('Gagal mengubah vendor EO:', err);
    res.status(500).send('Gagal mengubah vendor event: ' + err.message);
  }
});

app.post('/vendor-eo-admin/delete/:id', isAuthenticated, async (req, res) => {
  try {
    await VendorEO.findByIdAndDelete(req.params.id);
    res.redirect('/vendor-eo-admin?success=hapus');
  } catch (err) {
    console.error('Gagal menghapus vendor EO:', err);
    res.status(500).send('Gagal menghapus vendor event: ' + err.message);
  }
});

app.get('/vendor-eo-user', isUserAuthenticated, async (req, res) => {
  try {
    const { search, kategori, kota } = req.query;
    const query = {};

    if (search) {
      query.$or = [
        { namaVendor: { $regex: search, $options: 'i' } },
        { kategori: { $regex: search, $options: 'i' } },
        { kota: { $regex: search, $options: 'i' } },
        { kontak: { $regex: search, $options: 'i' } },
        { deskripsi: { $regex: search, $options: 'i' } },
        { alamat: { $regex: search, $options: 'i' } },
      ];
    }
    if (kategori) query.kategori = kategori;
    if (kota) query.kota = kota;

    const vendors = await VendorEO.find(query).sort({ createdAt: -1, _id: -1 }).lean();
    const kategoriOptions = ['EO', 'Event Equipment', 'Decoration', 'Production', 'Percetakan', 'Transportasi', 'FnB', 'Outbond', 'Oleh-Oleh', 'Medic&Security', 'Golf', 'MC', 'Usher/SPG', 'Entertaiment'];
    const kotaOptions = ['Jakarta Barat', 'Jakarta Utara', 'Jakarta Pusat', 'Jakarta Timur', 'Jakarta Selatan', 'Depok', 'Tangerang', 'Bekasi', 'Banjarmasin', 'Balikpapan', 'Samarinda', 'Balikpapan Selatan', 'Balikpapan Tengah', 'Bogor', 'Bandung', 'Kota Yogyakarta', 'Sleman', 'Bantul', 'Umbulharjo', 'Mantrijeron', 'Tegal Rejo', 'Bali', 'Denpasar', 'Jimbaran', 'Kuta Selatan', 'Malang', 'Surabaya', 'Banyuwangi'];
    const filterKategoriList = (await VendorEO.distinct('kategori')).map(v => String(v || '').trim()).filter(Boolean).sort((a,b)=>a.localeCompare(b,'id'));
    const filterKotaList = (await VendorEO.distinct('kota')).map(v => String(v || '').trim()).filter(Boolean).sort((a,b)=>a.localeCompare(b,'id'));
    const totalVendor = await VendorEO.countDocuments();
    const nextIdVendor = 'VEO-' + String(totalVendor + 1).padStart(3, '0');

    res.render('vendor-eo-user', {
      vendors,
      search: search || '',
      kategori: kategori || '',
      kota: kota || '',
      kategoriList: kategoriOptions,
      kotaList: kotaOptions,
      filterKategoriList,
      filterKotaList,
      totalVendor,
      totalKategori: filterKategoriList.length,
      totalKota: filterKotaList.length,
      nextIdVendor,
      user: req.session.user || {},
      role: peranHalaman(req),
    });
  } catch (err) {
    console.error('Gagal memuat vendor EO user:', err);
    res.status(500).send('Gagal memuat data vendor event: ' + err.message);
  }
});

app.post('/vendor-eo-user/add', isUserAuthenticated, upload.array('foto', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const body = req.body || {};
    const fotoFiles = req.files ? req.files.map((f) => f.filename) : [];
    const totalVendor = await VendorEO.countDocuments();
    const idVendor = String(body.idVendor || '').trim() || 'VEO-' + String(totalVendor + 1).padStart(3, '0');
    await VendorEO.create({
      idVendor: idVendor.toUpperCase(),
      namaVendor: String(body.namaVendor || '').trim(),
      kategori: String(body.kategori || '').trim(),
      deskripsi: String(body.deskripsi || '').trim(),
      daerah: String(body.daerah || '').trim(),
      kota: String(body.kota || '').trim(),
      alamat: String(body.alamat || '').trim(),
      kontak: String(body.kontak || '').trim(),
      sosialMedia: String(body.sosialMedia || '').trim(),
      website: String(body.website || '').trim(),
      katalog: String(body.katalog || '').trim(),
      status: String(body.status || 'Aktif').trim(),
      diinputOleh: getNamaPenginput(req),
      foto: fotoFiles,
    });
    res.redirect('/vendor-eo-user?success=tambah');
  } catch (err) {
    console.error('Gagal menambah vendor EO:', err);
    res.status(500).send('Gagal menambah vendor event: ' + err.message);
  }
});

app.post('/vendor-eo-user/edit/:id', isUserAuthenticated, upload.array('foto', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const body = req.body || {};
    const updateData = {
      idVendor: String(body.idVendor || '').trim().toUpperCase(),
      namaVendor: String(body.namaVendor || '').trim(),
      kategori: String(body.kategori || '').trim(),
      deskripsi: String(body.deskripsi || '').trim(),
      daerah: String(body.daerah || '').trim(),
      kota: String(body.kota || '').trim(),
      alamat: String(body.alamat || '').trim(),
      kontak: String(body.kontak || '').trim(),
      sosialMedia: String(body.sosialMedia || '').trim(),
      website: String(body.website || '').trim(),
      katalog: String(body.katalog || '').trim(),
      status: String(body.status || 'Aktif').trim(),
    };
    if (req.files && req.files.length > 0) {
      updateData.foto = req.files.map((f) => f.filename);
    }
    await VendorEO.findByIdAndUpdate(req.params.id, updateData);
    res.redirect('/vendor-eo-user?success=edit');
  } catch (err) {
    console.error('Gagal mengubah vendor EO user:', err);
    res.status(500).send('Gagal mengubah vendor event: ' + err.message);
  }
});

app.post('/vendor-eo-user/delete/:id', isUserAuthenticated, async (req, res) => {
  try {
    await VendorEO.findByIdAndDelete(req.params.id);
    res.redirect('/vendor-eo-user?success=hapus');
  } catch (err) {
    console.error('Gagal menghapus vendor EO user:', err);
    res.status(500).send('Gagal menghapus vendor event: ' + err.message);
  }
});

app.get('/vendor-eo-admin/detail/:id', isAuthenticated, async (req, res) => {
  try {
    const vendor = await VendorEO.findById(req.params.id).lean();
    if (!vendor) return res.status(404).send('Vendor event tidak ditemukan');
    res.render('vendor-eo-detail', { vendor, isAdmin: true });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat detail vendor event.');
  }
});

app.get('/vendor-eo-user/detail/:id', isUserAuthenticated, async (req, res) => {
  try {
    const vendor = await VendorEO.findById(req.params.id).lean();
    if (!vendor) return res.status(404).send('Vendor event tidak ditemukan');
    res.render('vendor-eo-detail', { vendor, isAdmin: false });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat detail vendor event.');
  }
});
  }
};
