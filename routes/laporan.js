// ============================================================
//  ROUTE: laporan
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/laporan', async (req, res) => {
  try {
    const selectedJenis = req.query.jenis || '';

    let filter = {};
    if (selectedJenis !== '') {
      filter.jenis = selectedJenis;
    }

    const rawListLaporan = await Laporan.find(filter).sort({ _id: -1 }).lean();
    const totalLaporan = await Laporan.countDocuments(filter);

    const listLaporan = rawListLaporan.map((item) => ({
      ...item,
      cleanName: item.filePath ? item.filePath.replace(/^.*[\\\/]/, '') : '',
    }));

    res.render('laporan', {
      listLaporan,
      totalLaporan,
      role: req.session.role || 'admin',
      selectedJenis,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat data laporan: ' + err.message);
  }
});

app.post('/laporan/add', upload.single('fileLaporan'), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { namaDokumen, keterangan, jenis, tujuan } = req.body;
    const filePath = req.file ? '/uploads/' + req.file.filename : '';

    const newLaporan = new Laporan({
      namaDokumen,
      keterangan,
      jenis,
      tujuan,
      filePath,
      tanggal: new Date(),
      diinputOleh: getNamaPenginput(req),
    });

    await newLaporan.save();
    res.redirect('/laporan');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menambah laporan.');
  }
});

app.post('/laporan/delete/:id', async (req, res) => {
  try {
    await Laporan.findByIdAndDelete(req.params.id);
    res.redirect('/laporan');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menghapus laporan.');
  }
});

app.post('/laporan/edit/:id', upload.single('fileLaporan'), async (req, res) => {
  try {
    const { id } = req.params;
    const { namaDokumen, jenis, tujuan, keterangan } = req.body;

    // Siapkan data teks yang pasti di-update
    let updateData = {
      namaDokumen,
      jenis,
      tujuan,
      keterangan,
    };

    // HANYA update data file jika user benar-benar memilih file baru
    if (req.file) {
      updateData.filePath = req.file.path;
      updateData.cleanName = req.file.filename;
    }

    // Lakukan update ke database tanpa merusak file lama jika tidak ada file baru
    await Laporan.findByIdAndUpdate(id, updateData);

    res.redirect('/laporan');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memperbarui data laporan');
  }
});

app.get('/laporan-user', async (req, res) => {
  try {
    const selectedJenis = req.query.jenis || '';

    let filter = {};
    if (selectedJenis !== '') {
      filter.jenis = selectedJenis;
    }

    const rawListLaporan = await Laporan.find(filter).sort({ _id: -1 }).lean();
    const totalLaporan = await Laporan.countDocuments({});

    const listLaporan = rawListLaporan.map((item) => ({
      ...item,
      cleanName: item.filePath ? item.filePath.replace(/^.*[\\\/]/, '') : '',
    }));

    res.render('laporan-user', {
      listLaporan,
      totalLaporan,
      role: req.session.role || 'user',
      selectedJenis,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat data laporan user: ' + err.message);
  }
});

app.post('/laporan-user/add', upload.single('fileLaporan'), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { namaDokumen, keterangan, jenis, tujuan } = req.body;
    const filePath = req.file ? req.file.filename : '';

    const newLaporan = new Laporan({
      namaDokumen,
      keterangan,
      jenis,
      tujuan,
      filePath,
      tanggal: new Date(),
      diinputOleh: getNamaPenginput(req),
    });

    await newLaporan.save();
    res.redirect('/laporan-user');
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menambah laporan: ' + err.message);
  }
});
  }
};
