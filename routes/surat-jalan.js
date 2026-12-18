// ============================================================
//  ROUTE: surat-jalan
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/surat-jalan-admin', async (req, res) => {
  try {
    const daftarSurat = await SuratJalan.find().sort({ createdAt: -1 });
    res.render('surat-jalan-admin', {
      user: req.session.user || { username: 'Admin' },
      suratJalans: daftarSurat,
      daftarSurat: daftarSurat,
    });
  } catch (err) {
    console.error('Error fetching admin surat jalan:', err);
    res.status(500).send('Terjadi kesalahan pada server');
  }
});

app.post('/surat-jalan-admin/add', async (req, res) => {
  try {
    const {
      jenisSurat,
      noSuratJalan,
      tanggal,
      namaPerusahaan,
      kepadaYth,
      namaPenerima,
      namaPenyerah,
      noTelepon,
      alamat,
      perihal,
      pekerjaan,
      jenisKirim,
      items,
      kodeBarangList,
    } = req.body;

    const namaUser =
      req.session.user && (req.session.user.namaLengkap || req.session.user.username)
        ? req.session.user.namaLengkap || req.session.user.username
        : 'Administrator';

    const daftarItem = (Array.isArray(items) ? items : [items])
      .filter((item) => item && (item.diskripsi || item.jumlah))
      .map((item, index) => ({
        no: index + 1,
        diskripsi: item.diskripsi || '',
        jumlah: item.jumlah === undefined || item.jumlah === null ? '' : String(item.jumlah).trim(),
        satuan: item.satuan || '',
        keterangan: item.keterangan || '',
      }));

    const daftarKodeBarang = (Array.isArray(kodeBarangList) ? kodeBarangList : [kodeBarangList])
      .filter((kb) => kb && (kb.namaBarang || kb.kodeBarang))
      .map((kb, index) => ({
        no: index + 1,
        namaBarang: kb.namaBarang || '',
        kodeBarang: kb.kodeBarang || '',
      }));

    const suratBaru = new SuratJalan({
      jenisSurat: jenisSurat || 'Surat Jalan',
      noSuratJalan,
      tanggal: tanggal || Date.now(),
      namaPerusahaan,
      kepadaYth,
      namaPenerima: namaPenerima || '',
      namaPenyerah: namaPenyerah || '',
      noTelepon,
      alamat,
      perihal,
      pekerjaan,
      jenisKirim: jenisKirim || 'Barang',
      items: daftarItem,
      kodeBarangList: daftarKodeBarang,
      diinputOleh: namaUser,
    });

    await suratBaru.save();
    res.redirect('/surat-jalan-admin');
  } catch (err) {
    console.error('Error menyimpan surat jalan admin:', err);
    res.status(500).send('Gagal menyimpan Surat Jalan: ' + err.message);
  }
});

app.post('/surat-jalan-admin/edit/:id', async (req, res) => {
  try {
    const {
      jenisSurat,
      noSuratJalan,
      tanggal,
      namaPerusahaan,
      kepadaYth,
      namaPenerima,
      namaPenyerah,
      noTelepon,
      alamat,
      perihal,
      pekerjaan,
      jenisKirim,
      items,
      kodeBarangList,
    } = req.body;

    const daftarItem = (Array.isArray(items) ? items : [items])
      .filter((item) => item && (item.diskripsi || item.jumlah))
      .map((item, index) => ({
        no: index + 1,
        diskripsi: item.diskripsi || '',
        jumlah: item.jumlah === undefined || item.jumlah === null ? '' : String(item.jumlah).trim(),
        satuan: item.satuan || '',
        keterangan: item.keterangan || '',
      }));

    const daftarKodeBarang = (Array.isArray(kodeBarangList) ? kodeBarangList : [kodeBarangList])
      .filter((kb) => kb && (kb.namaBarang || kb.kodeBarang))
      .map((kb, index) => ({
        no: index + 1,
        namaBarang: kb.namaBarang || '',
        kodeBarang: kb.kodeBarang || '',
      }));

    await SuratJalan.findByIdAndUpdate(req.params.id, {
      jenisSurat: jenisSurat || 'Surat Jalan',
      noSuratJalan,
      tanggal: tanggal || Date.now(),
      namaPerusahaan,
      kepadaYth,
      namaPenerima: namaPenerima || '',
      namaPenyerah: namaPenyerah || '',
      noTelepon,
      alamat,
      perihal,
      pekerjaan,
      jenisKirim: jenisKirim || 'Barang',
      items: daftarItem,
      kodeBarangList: daftarKodeBarang,
    });

    res.redirect('/surat-jalan-admin');
  } catch (err) {
    console.error('Error mengupdate surat jalan admin:', err);
    res.status(500).send('Gagal mengupdate Surat Jalan: ' + err.message);
  }
});

app.post('/surat-jalan-admin/delete/:id', async (req, res) => {
  try {
    await SuratJalan.findByIdAndDelete(req.params.id);
    res.redirect('/surat-jalan-admin');
  } catch (err) {
    console.error('Error menghapus surat jalan admin:', err);
    res.status(500).send('Gagal menghapus Surat Jalan');
  }
});

app.get('/surat-jalan-user', async (req, res) => {
  try {
    const suratJalans = await SuratJalan.find().sort({ createdAt: -1 });

    res.render('surat-jalan-user', {
      user: req.session.user || { username: 'User' },
      suratJalans: suratJalans,
    });
  } catch (err) {
    console.error('Error fetching surat jalan:', err);
    res.render('surat-jalan-user', {
      user: req.session.user || { username: 'User' },
      suratJalans: [],
    });
  }
});

app.post('/surat-jalan-user/add', async (req, res) => {
  try {
    const {
      jenisSurat,
      noSuratJalan,
      tanggal,
      namaPerusahaan,
      kepadaYth,
      namaPenerima,
      namaPenyerah,
      noTelepon,
      alamat,
      perihal,
      pekerjaan,
      jenisKirim,
      items,
      kodeBarangList,
    } = req.body;

    const namaUser =
      req.session.user && (req.session.user.namaLengkap || req.session.user.username)
        ? req.session.user.namaLengkap || req.session.user.username
        : 'User Operasional';

    const daftarItem = (Array.isArray(items) ? items : [items])
      .filter((item) => item && (item.diskripsi || item.jumlah))
      .map((item, index) => ({
        no: index + 1,
        diskripsi: item.diskripsi || '',
        jumlah: item.jumlah === undefined || item.jumlah === null ? '' : String(item.jumlah).trim(),
        satuan: item.satuan || '',
        keterangan: item.keterangan || '',
      }));

    const daftarKodeBarang = (Array.isArray(kodeBarangList) ? kodeBarangList : [kodeBarangList])
      .filter((kb) => kb && (kb.namaBarang || kb.kodeBarang))
      .map((kb, index) => ({
        no: index + 1,
        namaBarang: kb.namaBarang || '',
        kodeBarang: kb.kodeBarang || '',
      }));

    const suratBaru = new SuratJalan({
      jenisSurat: jenisSurat || 'Surat Jalan',
      noSuratJalan,
      tanggal: tanggal || Date.now(),
      namaPerusahaan,
      kepadaYth,
      namaPenerima: namaPenerima || '',
      namaPenyerah: namaPenyerah || '',
      noTelepon,
      alamat,
      perihal,
      pekerjaan,
      jenisKirim: jenisKirim || 'Barang',
      items: daftarItem,
      kodeBarangList: daftarKodeBarang,
      diinputOleh: namaUser,
    });

    await suratBaru.save();
    res.redirect('/surat-jalan-user');
  } catch (err) {
    console.error('Error menyimpan surat jalan:', err);
    res.status(500).send('Gagal menyimpan Surat Jalan: ' + err.message);
  }
});

app.get('/surat-jalan/detail/:id', async (req, res) => {
  try {
    const suratJalan = await SuratJalan.findById(req.params.id);
    if (!suratJalan) {
      return res.status(404).send('Data Surat Jalan tidak ditemukan.');
    }
    res.render('surat-jalan-detail', {
      user: req.session.user || { username: 'User' },
      suratJalan: suratJalan,
    });
  } catch (err) {
    console.error('Error fetching detail surat jalan:', err);
    res.status(500).send('Terjadi kesalahan pada server');
  }
});

app.get('/surat-jalan/cetak/:id', async (req, res) => {
  try {
    const suratJalan = await SuratJalan.findById(req.params.id);
    if (!suratJalan) {
      return res.status(404).send('Data Surat Jalan tidak ditemukan.');
    }
    if (suratJalan.namaPerusahaan && suratJalan.namaPerusahaan.toUpperCase().includes('PUSPITA')) {
      return res.render('surat-jalan-print-puspita', { suratJalan, wrapText });
    }

    res.render('surat-jalan-print', { suratJalan, wrapText });
  } catch (err) {
    console.error('Error mencetak surat jalan:', err);
    res.status(500).send('Gagal mencetak Surat Jalan: ' + err.message);
  }
});

app.get('/surat-jalan-user/edit/:id', async (req, res) => {
  try {
    const suratJalan = await SuratJalan.findById(req.params.id);
    if (!suratJalan) {
      return res.status(404).send('Data Surat Jalan tidak ditemukan.');
    }

    // Form edit memang hidup di dalam surat-jalan-user.ejs (mode edit),
    // bukan di view terpisah.
    res.render('surat-jalan-user', {
      user: req.session.user || { username: 'User' },
      suratJalans: [suratJalan],
      suratJalan: suratJalan,
      editMode: true,
    });
  } catch (err) {
    console.error('Error memuat form edit surat jalan:', err);
    res.status(500).send('Terjadi kesalahan pada server');
  }
});

app.post('/surat-jalan-user/edit/:id', async (req, res) => {
  try {
    const suratJalan = await SuratJalan.findById(req.params.id);
    if (!suratJalan) {
      return res.status(404).send('Data Surat Jalan tidak ditemukan.');
    }

    const {
      jenisSurat,
      noSuratJalan,
      tanggal,
      namaPerusahaan,
      kepadaYth,
      namaPenerima,
      namaPenyerah,
      noTelepon,
      alamat,
      perihal,
      pekerjaan,
      jenisKirim,
      items,
      kodeBarangList,
    } = req.body;

    // Normalisasi array items (sama seperti pada /surat-jalan-user/add)
    const rawItems = items ? (Array.isArray(items) ? items : Object.values(items)) : [];
    const daftarItem = rawItems
      .filter((item) => item && (item.diskripsi || item.jumlah))
      .map((item, index) => ({
        no: index + 1,
        diskripsi: item.diskripsi || '',
        jumlah: item.jumlah === undefined || item.jumlah === null ? '' : String(item.jumlah).trim(),
        satuan: item.satuan || '',
        keterangan: item.keterangan || '',
      }));

    // Normalisasi array kodeBarangList (sama seperti pada /surat-jalan-user/add)
    const rawKodeBarang = kodeBarangList
      ? (Array.isArray(kodeBarangList) ? kodeBarangList : Object.values(kodeBarangList))
      : [];
    const daftarKodeBarang = rawKodeBarang
      .filter((kb) => kb && (kb.namaBarang || kb.kodeBarang))
      .map((kb, index) => ({
        no: index + 1,
        namaBarang: kb.namaBarang || '',
        kodeBarang: kb.kodeBarang || '',
      }));

    suratJalan.jenisSurat = jenisSurat || suratJalan.jenisSurat || 'Surat Jalan';
    suratJalan.noSuratJalan = noSuratJalan;
    suratJalan.tanggal = tanggal || suratJalan.tanggal || Date.now();
    suratJalan.namaPerusahaan = namaPerusahaan;
    suratJalan.kepadaYth = kepadaYth;
    suratJalan.namaPenerima = namaPenerima || '';
    suratJalan.namaPenyerah = namaPenyerah || '';
    suratJalan.noTelepon = noTelepon;
    suratJalan.alamat = alamat;
    suratJalan.perihal = perihal;
    suratJalan.pekerjaan = pekerjaan;
    suratJalan.jenisKirim = jenisKirim || suratJalan.jenisKirim || 'Barang';
    suratJalan.items = daftarItem;
    suratJalan.kodeBarangList = daftarKodeBarang;

    await suratJalan.save();
    res.redirect('/surat-jalan-user');
  } catch (err) {
    console.error('Error mengupdate surat jalan:', err);
    res.status(500).send('Gagal mengupdate Surat Jalan: ' + err.message);
  }
});

app.get('/surat-jalan/download-pdf/:id', async (req, res) => {
  try {
    const suratJalan = await SuratJalan.findById(req.params.id);
    if (!suratJalan) {
      return res.status(404).send('Data tidak ditemukan.');
    }

    // Render template EJS menjadi HTML string
    const html = await res.app.render('surat-jalan-print', { suratJalan });

    // Jalankan browser headless puppeteer untuk mencetak PDF
    const browser = await puppeteer.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    const page = await browser.newPage();

    await page.setContent(html, { waitUntil: 'networkidle0' });

    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
    });

    await browser.close();

    // Kirim response file PDF ke browser
    const fileName = `${(suratJalan.jenisSurat || 'Surat-Jalan').replace(/\s+/g, '-')}-${suratJalan.noSuratJalan.replace(/\//g, '-')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(pdfBuffer);
  } catch (err) {
    console.error('Error generating PDF:', err);
    res.status(500).send('Gagal mengunduh PDF: ' + err.message);
  }
});
  }
};
