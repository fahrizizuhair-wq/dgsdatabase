// ============================================================
//  ROUTE: user
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/user', async (req, res) => {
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

    res.render('user', {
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
      role: peranDariSesi(req),
      namaPenginput: getNamaPenginput(req),
    });
  } catch (err) {
    console.error('Gagal memuat data user:', err);
    res.status(500).send('Terjadi kesalahan pada server.');
  }
});

app.post('/user/vendor/add', upload.array('foto', 10), async (req, res) => {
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
      status: status || 'Review',
      deskripsi: deskripsi || '',
      foto: fotoFiles,
      diinputOleh: getNamaPenginput(req),
    });

    await newVendor.save();
    res.redirect('/user?success=true');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menambah vendor: ' + err.message);
  }
});

app.get('/user/vendor/:id', isUserAuthenticated, async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.id);
    res.render('vendor-detail', { vendor, isAdmin: false });
  } catch (err) {
    console.error(err);
    res.status(500).send('Error');
  }
});
  }
};
