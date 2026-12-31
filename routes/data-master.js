// ============================================================
//  ROUTE: data-master
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {

const escapeReKatalog = (nilai) => String(nilai || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ID vendor dibuat dari angka terbesar yang sudah dipakai, bukan dari jumlah data,
// supaya tidak duplikat setelah ada penghapusan.
async function idVendorBerikutnya() {
  const semua = await DataBahanKain.find({}, { idVendor: 1 }).lean();
  let maks = 0;
  (semua || []).forEach((d) => {
    const m = /^VND-(\d+)$/i.exec(String(d.idVendor || '').trim());
    if (m) maks = Math.max(maks, parseInt(m[1], 10) || 0);
  });
  return 'VND-' + String(maks + 1).padStart(3, '0');
}

// Cari katalog berdasarkan ID vendor (VND-xxx), bukan berdasarkan nama/slug.
// Fallback ke vendorId hanya untuk link lama yang masih tersimpan.
async function cariVendorBahanKain(kunci) {
  const k = String(kunci || '').trim();
  if (!k) return null;
  let v = await DataBahanKain.findOne({
    idVendor: { $regex: '^' + escapeReKatalog(k) + '$', $options: 'i' },
  }).sort({ _id: -1 });
  if (!v) v = await DataBahanKain.findOne({ vendorId: k }).sort({ _id: -1 });
  return v;
}

app.get('/export-vendor-excel', async (req, res) => {
  try {
    const dataVendor = await Vendor.find({});
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Data Vendor');

    worksheet.columns = [
      { header: 'No', key: 'no', width: 8 },
      { header: 'ID Vendor', key: 'idVendor', width: 15 },
      { header: 'Nama Vendor', key: 'namaVendor', width: 25 },
      { header: 'Wilayah', key: 'wilayah', width: 20 },
      { header: 'Kategori', key: 'kategori', width: 20 },
      { header: 'Kontak', key: 'kontak', width: 18 },
      { header: 'Rating', key: 'rating', width: 10 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'Deskripsi', key: 'deskripsi', width: 30 },
    ];

    dataVendor.forEach((vendor, index) => {
      worksheet.addRow({
        no: index + 1,
        idVendor: vendor.idVendor || '-',
        namaVendor: vendor.namaVendor || '-',
        wilayah: vendor.wilayah || '-',
        kategori: vendor.kategori || '-',
        kontak: vendor.kontak || '-',
        rating: vendor.rating != null ? vendor.rating : '-',
        status: vendor.status || '-',
        deskripsi: vendor.deskripsi || '-',
      });
    });

    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, size: 12 };
    headerRow.height = 24;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=Data_Vendor_Kiosk.xlsx');
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error('Error ekspor vendor:', error);
    res.status(500).send('Terjadi kesalahan saat mengunduh data vendor.');
  }
});

app.get('/export-vendor-kain-excel', async (req, res) => {
  try {
    const dataVendor = await DataBahanKain.find({}).sort({ idVendor: 1, _id: 1 }).lean();
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Data Vendor Kain');

    worksheet.columns = [
      { header: 'No', key: 'no', width: 8 },
      { header: 'ID Vendor', key: 'idVendor', width: 15 },
      { header: 'Nama Vendor', key: 'namaVendor', width: 28 },
      { header: 'Wilayah', key: 'wilayah', width: 18 },
      { header: 'Kategori Supply', key: 'kategoriSupply', width: 20 },
      { header: 'Kontak', key: 'kontak', width: 18 },
      { header: 'Rating', key: 'rating', width: 10 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'Deskripsi', key: 'deskripsi', width: 35 },
      { header: 'Diinput Oleh', key: 'diinputOleh', width: 20 },
    ];

    dataVendor.forEach((vendor, index) => {
      worksheet.addRow({
        no: index + 1,
        idVendor: vendor.idVendor || vendor.vendorId || '-',
        namaVendor: vendor.namaVendor || '-',
        wilayah: vendor.wilayah || '-',
        kategoriSupply: vendor.kategoriSupply || '-',
        kontak: vendor.kontak || '-',
        rating: vendor.rating != null ? vendor.rating : '-',
        status: vendor.status || '-',
        deskripsi: vendor.deskripsi || '-',
        diinputOleh: vendor.diinputOleh || '-',
      });
    });

    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, size: 12 };
    headerRow.height = 24;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=Data_Vendor_Kain.xlsx');
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error('Error ekspor vendor kain:', error);
    res.status(500).send('Terjadi kesalahan saat mengunduh data vendor kain.');
  }
});

app.get('/export-harga-dasar-excel', async (req, res) => {
  try {
    const filter = {};
    if (req.query.projectId && mongoose.Types.ObjectId.isValid(String(req.query.projectId))) {
      filter.projectId = req.query.projectId;
    }
    const dataHargaDasar = await HargaDasar.find(filter).sort({ tanggal: -1 });
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Data Harga Sampel');

    worksheet.columns = [
      { header: 'No', key: 'no', width: 8 },
      { header: 'ID Barang', key: 'idBarang', width: 15 },
      { header: 'Nama Barang', key: 'namaBarang', width: 25 },
      { header: 'Nama Merk', key: 'namaMerk', width: 20 },
      { header: 'Spesifikasi', key: 'spesifikasi', width: 30 },
      { header: 'Qty', key: 'qty', width: 10 },
      { header: 'Harga Satuan', key: 'harga', width: 16 },
      { header: 'Total Harga', key: 'final', width: 18 },
      { header: 'Waktu Produksi / Keterangan', key: 'keterangan', width: 30 },
      { header: 'Tanggal', key: 'tanggal', width: 18 },
    ];

    dataHargaDasar.forEach((item, index) => {
      const formattedDate = item.tanggal ? new Date(item.tanggal).toLocaleDateString('id-ID') : '-';
      const q = Number(item.qty) || 1;
      const h = Number(item.harga) || 0;
      const f = Number(item.final) || (q * h);

      worksheet.addRow({
        no: index + 1,
        idBarang: item.idBarang || '-',
        namaBarang: item.namaBarang || '-',
        namaMerk: item.namaMerk || '-',
        spesifikasi: item.spesifikasi || '-',
        qty: q,
        harga: h,
        final: f,
        keterangan: item.keterangan || '-',
        tanggal: formattedDate,
      });
    });

    worksheet.getColumn('harga').numFmt = '#,##0';
    worksheet.getColumn('final').numFmt = '#,##0';

    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, size: 12 };
    headerRow.height = 24;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=Data_Harga_Sampel.xlsx');
    await workbook.xlsx.write(res);
    return res.end();
  } catch (error) {
    console.error('ERROR EKSPOR HARGA DASAR:', error);
    if (!res.headersSent) {
      res.status(500).send('Gagal mengekspor data harga dasar: ' + error.message);
    }
  }
});

app.get('/vendors', async (req, res) => {
  try {
    const { search, kategori, status, wilayah } = req.query;
    let query = {};

    if (search) query.namaVendor = { $regex: search, $options: 'i' };
    if (kategori && kategori !== '') query.kategori = kategori;
    if (status && status !== '') query.status = status;
    if (wilayah && wilayah !== '') query.wilayah = wilayah;

    const vendors = await Vendor.find(query);
    res.json({ success: true, data: vendors });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data vendor' });
  }
});

app.get('/data-bahan-kain', async (req, res) => {
  try {
    // Ambil semua data vendor untuk tabel
    const listVendor = await DataBahanKain.find().sort({ _id: -1 });

    const nextId = await idVendorBerikutnya();

    res.render('data-bahan-kain', {
      vendors: listVendor,
      nextIdVendor: nextId, // Ubah dari nextId menjadi nextIdVendor agar cocok dengan EJS
      backUrl: '/dashboard',
    });
  } catch (err) {
    console.error('Gagal memuat data:', err);
    res.status(500).send('Terjadi kesalahan pada server.');
  }
});

app.post('/data-bahan-kain/add', uploadMultiple, async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { namaVendor, wilayah, kategoriSupply, kontak, rating, deskripsi } = req.body;

    if (!namaVendor) {
      return res.status(400).send('Nama vendor wajib diisi!');
    }

    const idVendor = await idVendorBerikutnya();

    // Fallback aman untuk slug vendorId jika hanya diisi simbol (misal: '-')
    let vendorId = namaVendor
      ? namaVendor
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')
      : '';

    if (!vendorId) {
      vendorId = 'vendor-' + Date.now();
    }

    const fotoPaths = req.files && req.files.length > 0 ? req.files.map((f) => '/uploads/' + f.filename) : [];

    const vendorBaru = new DataBahanKain({
      idVendor,
      vendorId,
      namaVendor,
      wilayah: wilayah || '-',
      kategoriSupply: kategoriSupply || 'Bahan Kain',
      kontak: kontak || '-',
      rating: rating ? parseFloat(rating) : 5,
      deskripsi: deskripsi || 'Belum ada deskripsi untuk vendor ini.',
      foto: fotoPaths,
      status: 'Aktif',
      diinputOleh: getNamaPenginput(req),
    });

    await vendorBaru.save();
    res.redirect('/data-bahan-kain');
  } catch (err) {
    console.error('Gagal menyimpan data:', err);
    res.status(500).send('Gagal menyimpan ke database.');
  }
});

app.post('/data-bahan-kain/edit/:id', async (req, res) => {
  try {
    const { namaVendor, wilayah, kategoriSupply, kontak, rating } = req.body;
    const vendorId = namaVendor
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    await DataBahanKain.findByIdAndUpdate(req.params.id, {
      namaVendor,
      vendorId,
      wilayah: wilayah || '-',
      kategoriSupply: kategoriSupply || '-',
      kontak: kontak || '-',
      rating: rating ? parseFloat(rating) : 5,
    });

    res.json({ success: true, message: 'Data vendor berhasil diperbarui!' });
  } catch (err) {
    console.error('Gagal memperbarui data:', err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui data di database.' });
  }
});

app.delete('/data-bahan-kain/delete/:id', async (req, res) => {
  try {
    await DataBahanKain.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Data vendor berhasil dihapus!' });
  } catch (err) {
    console.error('Gagal menghapus data:', err);
    res.status(500).json({ success: false, message: 'Gagal menghapus data dari database.' });
  }
});

app.get('/katalog-vendor/:vendorId', async (req, res) => {
  try {
    // Jika link membawa _id, pakai itu agar benar-benar dokumen yang diklik
    // (tetap aman kalau suatu hari ada idVendor yang kembar).
    const idDokumen = String(req.query.id || '').trim();
    let vendor = /^[a-f0-9]{24}$/i.test(idDokumen) ? await DataBahanKain.findById(idDokumen) : null;
    if (!vendor) vendor = await cariVendorBahanKain(req.params.vendorId);
    if (!vendor) {
      return res.status(404).send('Vendor tidak ditemukan.');
    }

    const isFromAdmin =
      req.query.from === 'admin' || (req.headers.referer && req.headers.referer.includes('/data-kain-admin'));
    const backUrl = backUrlAman(req, isFromAdmin ? '/data-kain-admin' : '/data-bahan-kain');

    res.render('katalog-vendor', { vendor, backUrl });
  } catch (err) {
    console.error('Gagal memuat katalog vendor:', err);
    res.status(500).send('Terjadi kesalahan pada server.');
  }
});

app.get('/data-kain-admin', async (req, res) => {
  try {
    const vendors = await DataBahanKain.find().sort({ createdAt: -1 });
    const count = await DataBahanKain.countDocuments();
    const kategoriUnik = await DataBahanKain.distinct('kategoriSupply');
    const totalKategori = kategoriUnik.length;
    const nextIdVendor = await idVendorBerikutnya();

    res.render('data-kain-admin', { vendors, nextIdVendor, totalKategori });
  } catch (err) {
    console.error('Gagal memuat data admin:', err);
    res.status(500).send('Terjadi kesalahan pada server.');
  }
});

app.post('/data-kain-admin/add', uploadMultiple, async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { namaVendor, wilayah, kategoriSupply, kontak, rating, deskripsi, status } = req.body;

    if (!namaVendor) {
      return res.status(400).send('Nama vendor wajib diisi!');
    }

    const idVendor = await idVendorBerikutnya();

    // Fallback aman untuk slug vendorId jika hanya diisi simbol (misal: '-')
    let vendorId = namaVendor
      ? namaVendor
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')
      : '';

    if (!vendorId) {
      vendorId = 'vendor-' + Date.now();
    }

    const fotoPaths = req.files && req.files.length > 0 ? req.files.map((f) => '/uploads/' + f.filename) : [];

    const vendorBaru = new DataBahanKain({
      idVendor,
      vendorId,
      namaVendor,
      wilayah: wilayah || '-',
      kategoriSupply: kategoriSupply || 'Bahan Kain',
      kontak: kontak || '-',
      rating: rating ? parseFloat(rating) : 5,
      deskripsi: deskripsi || 'Belum ada deskripsi untuk vendor ini.',
      foto: fotoPaths,
      status: status || 'Aktif',
      diinputOleh: getNamaPenginput(req),
    });

    await vendorBaru.save();
    res.redirect('/data-kain-admin');
  } catch (err) {
    console.error('Gagal menyimpan data admin:', err);
    res.status(500).send('Gagal menyimpan ke database.');
  }
});

app.post('/data-kain-admin/edit/:id', uploadMultiple, async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { namaVendor, wilayah, kategoriSupply, kontak, rating, deskripsi, status } = req.body;
    const vendorIdUpdate = namaVendor
      ? namaVendor
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')
      : undefined;

    let updateData = {
      namaVendor,
      vendorId: vendorIdUpdate,
      wilayah: wilayah || '-',
      kategoriSupply: kategoriSupply || 'Bahan Kain',
      kontak: kontak || '-',
      rating: rating ? parseFloat(rating) : 5,
      deskripsi: deskripsi || '-',
      status: status || 'Aktif',
    };
    if (req.files && req.files.length > 0) {
      updateData.foto = req.files.map((f) => '/uploads/' + f.filename);
    }

    await DataBahanKain.findByIdAndUpdate(req.params.id, updateData);
    res.redirect('/data-kain-admin');
  } catch (err) {
    console.error('Gagal mengupdate vendor:', err);
    res.status(500).send('Gagal mengupdate data.');
  }
});

app.get('/data-kain-admin/delete/:id', async (req, res) => {
  try {
    await DataBahanKain.findByIdAndDelete(req.params.id);
    res.redirect('/data-kain-admin');
  } catch (err) {
    console.error('Gagal menghapus vendor:', err);
    res.status(500).send('Gagal menghapus data.');
  }
});
  }
};
