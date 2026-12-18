// ============================================================
//  ROUTE: guest
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/guest/vendor', async (req, res) => {
  try {
    const vendors = await Vendor.find().sort({ idVendor: 1 }).lean();
    const totalVendor = vendors.length;
    const totalVendorAktif = vendors.filter((v) => v.status === 'Aktif').length;
    const totalVendorTidakAktif = vendors.filter((v) => v.status && v.status !== 'Aktif').length;
    const totalKategori = new Set(vendors.map((v) => (v.kategori || '').trim()).filter(Boolean)).size;

    res.render('guest-vendor', {
      vendors,
      totalVendor,
      totalVendorAktif,
      totalVendorTidakAktif,
      totalKategori,
    });
  } catch (err) {
    console.error('Gagal memuat data vendor guest:', err);
    res.status(500).send('Gagal memuat data vendor: ' + err.message);
  }
});

app.get('/guest/vendor/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).send('Vendor tidak ditemukan.');
    }

    const vendor = await Vendor.findById(req.params.id).lean();
    if (!vendor) {
      return res.status(404).send('Vendor tidak ditemukan.');
    }

    res.render('guest-vendor-detail', {
      vendor,
      fotoUrls: normalizeFotoUrls(vendor.foto),
    });
  } catch (err) {
    console.error('Gagal memuat detail vendor guest:', err);
    res.status(500).send('Gagal memuat detail vendor: ' + err.message);
  }
});

app.get('/guest/harga-dasar', async (req, res) => {
  return renderHargaDasar(req, res, 'guest');
});

app.get('/guest/harga-dasar/project/:idProject', async (req, res) => {
  return renderHargaDasar(req, res, 'guest', req.params.idProject);
});

app.get('/guest/data-kain', async (req, res) => {
  try {
    const items = await DataBahanKain.find().sort({ _id: -1 }).lean();
    const totalDataKain = items.length;
    const totalAktif = items.filter((i) => i.status === 'Aktif').length;
    const totalReview = items.filter((i) => i.status === 'Review').length;

    res.render('guest-data-kain', {
      items,
      totalDataKain,
      totalAktif,
      totalReview,
    });
  } catch (err) {
    console.error('Gagal memuat data kain guest:', err);
    res.status(500).send('Gagal memuat data kain: ' + err.message);
  }
});

app.get('/guest/laporan', async (req, res) => {
  try {
    const rawListLaporan = await Laporan.find().sort({ _id: -1 }).lean();
    const listLaporan = rawListLaporan.map((item) => ({
      ...item,
      cleanName: item.filePath ? item.filePath.replace(/^.*[\\\/]/, '') : '',
    }));
    const totalLaporan = listLaporan.length;
    const totalBerkas = listLaporan.filter((item) => item.filePath).length;
    const totalTanpaBerkas = totalLaporan - totalBerkas;

    res.render('guest-laporan', {
      listLaporan,
      totalLaporan,
      totalBerkas,
      totalTanpaBerkas,
    });
  } catch (err) {
    console.error('Gagal memuat laporan guest:', err);
    res.status(500).send('Gagal memuat data laporan: ' + err.message);
  }
});

app.get('/dashboard-guest', async (req, res) => {
  try {
    const [totalVendor, totalHargaDasar, totalDataKain, totalLaporan] = await Promise.all([
      Vendor.countDocuments(),
      HargaDasar.countDocuments(),
      DataBahanKain.countDocuments(),
      Laporan.countDocuments(),
    ]);

    res.render('dashboard-guest', {
      totalVendor,
      totalHargaDasar,
      totalDataKain,
      totalLaporan,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat halaman guest: ' + err.message);
  }
});
  }
};
