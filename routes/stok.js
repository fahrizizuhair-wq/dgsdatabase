// ============================================================
//  ROUTE: stok
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/stok-masuk', isAuthenticated, async (req, res) => {
  try {
    // Urutkan berdasarkan data yang paling baru diinput ke database
    const listStokMasuk = await StokMasuk.find().sort({ createdAt: -1 });
    const totalTransaksi = listStokMasuk.length;
    const totalQtyMasuk = listStokMasuk.reduce((acc, curr) => acc + (Number(curr.jumlah) || 0), 0);
    res.render('stok-masuk', { listStokMasuk, totalTransaksi, totalQtyMasuk });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat data stok masuk.');
  }
});

app.post('/stok-masuk/add', upload.array('foto', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { idTransaksi, namaBarang, namaMerk, jumlah, supplier, tanggal, status, keterangan } = req.body;

    const existing = await StokMasuk.findOne({ idTransaksi });
    if (existing) {
      return res
        .status(400)
        .send(
          `<script>alert('Gagal! ID Transaksi "${idTransaksi}" sudah terdaftar.'); window.history.back();</script>`,
        );
    }

    const newItem = new StokMasuk({
      idTransaksi,
      namaBarang,
      namaMerk,
      jumlah: Number(jumlah) || 0,
      supplier,
      tanggal: tanggal ? new Date(tanggal) : Date.now(),
      status: status || 'Selesai',
      keterangan,
      foto: req.files ? req.files.map((f) => f.filename) : [],
      diinputOleh: getNamaPenginput(req),
    });

    await newItem.save();
    res.redirect('/stok-masuk');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menambah data stok masuk.');
  }
});

app.get('/stok-masuk/detail/:id', isUserAuthenticated, async (req, res) => {
  try {
    const item = await StokMasuk.findById(req.params.id);
    if (!item) {
      return res.status(404).send('Data stok masuk tidak ditemukan.');
    }
    const backUrl = req.query.back || req.headers.referer || '/stok-masuk';
    res.render('stok-masuk-detail', { item, backUrl });
  } catch (err) {
    console.error('Gagal memuat detail stok masuk:', err);
    res.status(500).send('Gagal memuat detail stok masuk: ' + err.message);
  }
});

app.post('/stok-masuk/edit/:id', upload.array('foto', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { idTransaksi, namaBarang, namaMerk, jumlah, supplier, tanggal, status, keterangan } = req.body;

    const existing = await StokMasuk.findById(req.params.id);
    if (!existing) {
      return res.status(404).send('Data stok masuk tidak ditemukan.');
    }

    const hapusFoto = [].concat(req.body.hapusFoto || []);
    let foto = (existing.foto || []).filter((f) => !hapusFoto.includes(f));
    if (req.files && req.files.length > 0) {
      foto = foto.concat(req.files.map((f) => f.filename));
    }

    await StokMasuk.findByIdAndUpdate(req.params.id, {
      idTransaksi,
      namaBarang,
      namaMerk,
      jumlah: Number(jumlah) || 0,
      supplier,
      tanggal: tanggal ? new Date(tanggal) : Date.now(),
      status: status || 'Selesai',
      keterangan,
      foto,
    });

    res.redirect('/stok-masuk');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memperbarui data stok masuk.');
  }
});

app.post('/stok-masuk/delete/:id', async (req, res) => {
  try {
    await StokMasuk.findByIdAndDelete(req.params.id);
    res.redirect('/stok-masuk');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menghapus data stok masuk.');
  }
});

app.get('/stok-keluar', isAuthenticated, async (req, res) => {
  try {
    const listStokKeluar = await StokKeluar.find().sort({ tanggal: -1 });
    const totalTransaksi = listStokKeluar.length;
    const totalQtyKeluar = listStokKeluar.reduce((acc, curr) => acc + (Number(curr.jumlah) || 0), 0);
    res.render('stok-keluar', { listStokKeluar, totalTransaksi, totalQtyKeluar });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat data stok keluar.');
  }
});

app.post('/stok-keluar/add', upload.array('foto', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { idTransaksi, namaBarang, namaMerk, jumlah, tujuan, tanggal, status, keterangan } = req.body;

    const existing = await StokKeluar.findOne({ idTransaksi });
    if (existing) {
      return res
        .status(400)
        .send(
          `<script>alert('Gagal! ID Transaksi "${idTransaksi}" sudah terdaftar.'); window.history.back();</script>`,
        );
    }

    const newItem = new StokKeluar({
      idTransaksi,
      namaBarang,
      namaMerk,
      jumlah: Number(jumlah) || 0,
      tujuan,
      tanggal: tanggal ? new Date(tanggal) : Date.now(),
      status: status || 'Selesai',
      keterangan,
      foto: req.files ? req.files.map((f) => f.filename) : [],
      diinputOleh: getNamaPenginput(req),
    });

    await newItem.save();
    res.redirect('/stok-keluar');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menambah data stok keluar.');
  }
});

app.get('/stok-keluar/detail/:id', isUserAuthenticated, async (req, res) => {
  try {
    const item = await StokKeluar.findById(req.params.id);
    if (!item) {
      return res.status(404).send('Data stok keluar tidak ditemukan.');
    }
    const backUrl = req.query.back || req.headers.referer || '/stok-keluar';
    res.render('stok-keluar-detail', { item, backUrl });
  } catch (err) {
    console.error('Gagal memuat detail stok keluar:', err);
    res.status(500).send('Gagal memuat detail stok keluar: ' + err.message);
  }
});

app.post('/stok-keluar/edit/:id', upload.array('foto', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { idTransaksi, namaBarang, namaMerk, jumlah, tujuan, tanggal, status, keterangan } = req.body;

    const existing = await StokKeluar.findById(req.params.id);
    if (!existing) {
      return res.status(404).send('Data stok keluar tidak ditemukan.');
    }

    const hapusFoto = [].concat(req.body.hapusFoto || []);
    let foto = (existing.foto || []).filter((f) => !hapusFoto.includes(f));
    if (req.files && req.files.length > 0) {
      foto = foto.concat(req.files.map((f) => f.filename));
    }

    await StokKeluar.findByIdAndUpdate(req.params.id, {
      idTransaksi,
      namaBarang,
      namaMerk,
      jumlah: Number(jumlah) || 0,
      tujuan,
      tanggal: tanggal ? new Date(tanggal) : Date.now(),
      status: status || 'Selesai',
      keterangan,
      foto,
    });

    res.redirect('/stok-keluar');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memperbarui data stok keluar.');
  }
});

app.post('/stok-keluar/delete/:id', async (req, res) => {
  try {
    await StokKeluar.findByIdAndDelete(req.params.id);
    res.redirect('/stok-keluar');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menghapus data stok keluar.');
  }
});

app.get('/stok-opname', isAuthenticated, async (req, res) => {
  try {
    const listStokOpname = await StokOpname.find().sort({ namaBarang: 1 });
    const totalOpname = listStokOpname.length;
    res.render('stok-opname', { listStokOpname, totalOpname });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat data stok opname.');
  }
});

app.post('/stok-opname/add', async (req, res) => {
  try {
    const { namaBarang, kategori, stokAwal, stokMasuk, stokKeluar } = req.body;

    const newItem = new StokOpname({
      namaBarang,
      kategori,
      stokAwal: Number(stokAwal) || 0,
      stokMasuk: Number(stokMasuk) || 0,
      stokKeluar: Number(stokKeluar) || 0,
      diinputOleh: getNamaPenginput(req),
    });

    await newItem.save();
    res.redirect('/stok-opname');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menambah data stok opname: ' + err.message);
  }
});

app.post('/stok-opname/edit/:id', async (req, res) => {
  try {
    const { namaBarang, kategori, stokAwal, stokMasuk, stokKeluar } = req.body;

    await StokOpname.findByIdAndUpdate(req.params.id, {
      namaBarang,
      kategori,
      stokAwal: Number(stokAwal) || 0,
      stokMasuk: Number(stokMasuk) || 0,
      stokKeluar: Number(stokKeluar) || 0,
    });

    res.redirect('/stok-opname');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memperbarui data stok opname.');
  }
});

app.post('/stok-opname/delete/:id', async (req, res) => {
  try {
    await StokOpname.findByIdAndDelete(req.params.id);
    res.redirect('/stok-opname');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menghapus data stok opname.');
  }
});

app.get('/stok-masuk-user', async (req, res) => {
  try {
    // Urutkan juga untuk halaman user agar sama persis
    const listStokMasuk = await StokMasuk.find().sort({ createdAt: -1 });
    const totalTransaksi = listStokMasuk.length;
    const totalQtyMasuk = listStokMasuk.reduce((acc, item) => acc + Number(item.jumlah || 0), 0);

    res.render('stok-masuk-user', { listStokMasuk, totalTransaksi, totalQtyMasuk });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat data stok masuk: ' + err.message);
  }
});

app.post('/stok-masuk-user/add', upload.array('foto', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { idTransaksi, namaBarang, namaMerk, jumlah, supplier, tanggal, status, keterangan } = req.body;

    const existing = await StokMasuk.findOne({ idTransaksi });
    if (existing) {
      return res
        .status(400)
        .send(
          `<script>alert('Gagal! ID Transaksi "${idTransaksi}" sudah terdaftar.'); window.history.back();</script>`,
        );
    }

    const newItem = new StokMasuk({
      idTransaksi,
      namaBarang,
      namaMerk,
      jumlah: Number(jumlah) || 0,
      supplier,
      tanggal: tanggal ? new Date(tanggal) : Date.now(),
      status: status || 'Selesai',
      keterangan,
      foto: req.files ? req.files.map((f) => f.filename) : [],
      diinputOleh: getNamaPenginput(req),
    });

    await newItem.save();
    res.redirect('/stok-masuk-user');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menambah stok masuk: ' + err.message);
  }
});

app.get('/stok-masuk-user/detail/:id', isUserAuthenticated, async (req, res) => {
  try {
    const item = await StokMasuk.findById(req.params.id);
    if (!item) {
      return res.status(404).send('Data stok masuk tidak ditemukan.');
    }
    const backUrl = req.query.back || req.headers.referer || '/stok-masuk-user';
    res.render('stok-masuk-detail', { item, backUrl });
  } catch (err) {
    console.error('Gagal memuat detail stok masuk:', err);
    res.status(500).send('Gagal memuat detail stok masuk: ' + err.message);
  }
});

app.get('/stok-keluar-user', async (req, res) => {
  try {
    const listStokKeluar = await StokKeluar.find().sort({ _id: -1 });
    const totalTransaksi = listStokKeluar.length;
    const totalQtyKeluar = listStokKeluar.reduce((acc, item) => acc + Number(item.jumlah || 0), 0);

    res.render('stok-keluar-user', { listStokKeluar, totalTransaksi, totalQtyKeluar });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat data stok keluar: ' + err.message);
  }
});

app.post('/stok-keluar-user/add', upload.array('foto', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { idTransaksi, namaBarang, namaMerk, jumlah, tujuan, tanggal, status, keterangan } = req.body;

    const existing = await StokKeluar.findOne({ idTransaksi });
    if (existing) {
      return res
        .status(400)
        .send(
          `<script>alert('Gagal! ID Transaksi "${idTransaksi}" sudah terdaftar.'); window.history.back();</script>`,
        );
    }

    const newItem = new StokKeluar({
      idTransaksi,
      namaBarang,
      namaMerk,
      jumlah: Number(jumlah) || 0,
      tujuan,
      tanggal: tanggal ? new Date(tanggal) : Date.now(),
      status: status || 'Selesai',
      keterangan,
      foto: req.files ? req.files.map((f) => f.filename) : [],
      diinputOleh: getNamaPenginput(req),
    });

    await newItem.save();
    res.redirect('/stok-keluar-user');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menambah stok keluar: ' + err.message);
  }
});

app.get('/stok-keluar-user/detail/:id', isUserAuthenticated, async (req, res) => {
  try {
    const item = await StokKeluar.findById(req.params.id);
    if (!item) {
      return res.status(404).send('Data stok keluar tidak ditemukan.');
    }
    const backUrl = req.query.back || req.headers.referer || '/stok-keluar-user';
    res.render('stok-keluar-detail', { item, backUrl });
  } catch (err) {
    console.error('Gagal memuat detail stok keluar:', err);
    res.status(500).send('Gagal memuat detail stok keluar: ' + err.message);
  }
});

app.get('/stok-opname-user', async (req, res) => {
  try {
    const listStokOpname = await StokOpname.find().sort({ _id: -1 });
    const totalOpname = listStokOpname.length;

    res.render('stok-opname-user', { listStokOpname, totalOpname });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat data stok opname: ' + err.message);
  }
});

app.post('/stok-opname-user/add', async (req, res) => {
  try {
    const newItem = new StokOpname({ ...req.body, diinputOleh: getNamaPenginput(req) });
    await newItem.save();
    res.redirect('/stok-opname-user');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menambah stok opname: ' + err.message);
  }
});

app.get('/stok-gudang', isUserAuthenticated, (req, res) => {
  if (req.session && req.session.isAdmin) return res.redirect('/stok-gudang-admin');
  return res.redirect('/stok-gudang-user');
});

app.get('/stok-gudang-admin', isAdminAuthenticated, async (req, res) => {
  try {
    await renderDashboardGudang(res, 'stok-gudang-admin', req, { peran: 'admin' });
  } catch (err) {
    console.error('Error route /stok-gudang-admin:', err);
    res.status(500).send('Gagal memuat stok gudang admin: ' + err.message);
  }
});

app.post('/stok-gudang-admin/kategori/add', isAdminAuthenticated, async (req, res) => {
  try {
    res.redirect(await tambahKategoriGudang(req, '/stok-gudang-admin'));
  } catch (err) {
    console.error('Error tambah kategori gudang admin:', err);
    res.status(500).send('Gagal menyimpan kategori: ' + err.message);
  }
});

app.get('/stok-gudang-admin/kategori/:id', isAdminAuthenticated, async (req, res) => {
  try {
    if (!idGudangValid(req.params.id)) return res.status(404).send('Kategori gudang tidak ditemukan.');
    await renderDetailGudang(res, 'stok-gudang-detail', req, req.params.id, { peran: 'admin' });
  } catch (err) {
    console.error('Error detail kategori gudang admin:', err);
    res.status(500).send('Gagal memuat detail kategori: ' + err.message);
  }
});

app.post('/stok-gudang-admin/kategori/:id/item/add', isAdminAuthenticated, uploadFotoGudang, async (req, res) => {
  try {
    if (!idGudangValid(req.params.id)) return res.status(404).send('Kategori gudang tidak ditemukan.');
    const kategori = await GudangKategori.findById(req.params.id);
    if (!kategori) return res.status(404).send('Kategori gudang tidak ditemukan.');

    const nama = namaItemGudang(req.body);
    if (!nama) return res.redirect('/stok-gudang-admin/kategori/' + req.params.id + '?error=nama');

    await syncReqFilesToGridFS(req);
    const foto = (req.files || [])
      .filter((file) => String(file.mimetype || '').startsWith('image/'))
      .map((file) => '/uploads/' + file.filename);

    await GudangItem.create({
      kategoriId: kategori._id,
      nama,
      namaDaftarBarang: nama,
      kode: String(req.body.kode || '').trim(),
      jumlah: Math.max(0, Number(req.body.jumlah) || 0),
      satuan: String(req.body.satuan || 'pcs').trim() || 'pcs',
      lokasi: String(req.body.lokasi || '').trim(),
      keterangan: String(req.body.keterangan || '').trim(),
      foto,
      diinputOleh: pelakuGudang(req),
    });

    res.redirect('/stok-gudang-admin/kategori/' + req.params.id + '?ditambah=1');
  } catch (err) {
    console.error('Error tambah item gudang admin:', err);
    res.status(500).send('Gagal menyimpan item: ' + err.message);
  }
});

app.post('/stok-gudang-admin/kategori/:id/hapus', isAdminAuthenticated, async (req, res) => {
  try {
    if (!idGudangValid(req.params.id)) return res.status(404).send('Kategori gudang tidak ditemukan.');
    await GudangItem.deleteMany({ kategoriId: req.params.id });
    await GudangKategori.findByIdAndDelete(req.params.id);
    res.redirect('/stok-gudang-admin');
  } catch (err) {
    console.error('Error hapus kategori gudang admin:', err);
    res.status(500).send('Gagal menghapus kategori: ' + err.message);
  }
});

app.post('/stok-gudang-admin/item/:id/hapus', isAdminAuthenticated, async (req, res) => {
  try {
    if (!idGudangValid(req.params.id)) return res.status(404).send('Item gudang tidak ditemukan.');
    const item = await GudangItem.findByIdAndDelete(req.params.id);
    res.redirect(item ? '/stok-gudang-admin/kategori/' + item.kategoriId : '/stok-gudang-admin');
  } catch (err) {
    console.error('Error hapus item gudang admin:', err);
    res.status(500).send('Gagal menghapus item: ' + err.message);
  }
});

app.get('/stok-gudang-user', isUserAuthenticated, async (req, res) => {
  try {
    if (req.session.isAdmin) return res.redirect('/stok-gudang-admin');
    await renderDashboardGudang(res, 'stok-gudang-user', req, { peran: 'user' });
  } catch (err) {
    console.error('Error route /stok-gudang-user:', err);
    res.status(500).send('Gagal memuat stok gudang: ' + err.message);
  }
});

app.post('/stok-gudang-user/kategori/add', isUserAuthenticated, async (req, res) => {
  try {
    res.redirect(await tambahKategoriGudang(req, '/stok-gudang-user'));
  } catch (err) {
    console.error('Error tambah kategori gudang user:', err);
    res.status(500).send('Gagal menyimpan kategori: ' + err.message);
  }
});

app.get('/stok-gudang-user/kategori/:id', isUserAuthenticated, async (req, res) => {
  try {
    if (!idGudangValid(req.params.id)) return res.status(404).send('Kategori gudang tidak ditemukan.');
    await renderDetailGudang(res, 'stok-gudang-detail', req, req.params.id, { peran: 'user' });
  } catch (err) {
    console.error('Error detail kategori gudang user:', err);
    res.status(500).send('Gagal memuat detail kategori: ' + err.message);
  }
});

app.post('/stok-gudang-user/kategori/:id/item/add', isUserAuthenticated, uploadFotoGudang, async (req, res) => {
  try {
    if (!idGudangValid(req.params.id)) return res.status(404).send('Kategori gudang tidak ditemukan.');
    const kategori = await GudangKategori.findById(req.params.id);
    if (!kategori) return res.status(404).send('Kategori gudang tidak ditemukan.');

    const nama = namaItemGudang(req.body);
    if (!nama) return res.redirect('/stok-gudang-user/kategori/' + req.params.id + '?error=nama');

    await syncReqFilesToGridFS(req);
    const foto = (req.files || [])
      .filter((file) => String(file.mimetype || '').startsWith('image/'))
      .map((file) => '/uploads/' + file.filename);

    await GudangItem.create({
      kategoriId: kategori._id,
      nama,
      namaDaftarBarang: nama,
      kode: String(req.body.kode || '').trim(),
      jumlah: Math.max(0, Number(req.body.jumlah) || 0),
      satuan: String(req.body.satuan || 'pcs').trim() || 'pcs',
      lokasi: String(req.body.lokasi || '').trim(),
      keterangan: String(req.body.keterangan || '').trim(),
      foto,
      diinputOleh: pelakuGudang(req),
    });

    res.redirect('/stok-gudang-user/kategori/' + req.params.id + '?ditambah=1');
  } catch (err) {
    console.error('Error tambah item gudang user:', err);
    res.status(500).send('Gagal menyimpan item: ' + err.message);
  }
});
  }
};
