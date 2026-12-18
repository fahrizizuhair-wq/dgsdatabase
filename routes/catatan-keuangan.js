// ============================================================
//  ROUTE: catatan-keuangan
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/catatan-keuangan', isAdminAuthenticated, (req, res) => renderCatatanKeuangan(req, res, 'admin', null));

app.get('/catatan-keuangan/project/:id', isAdminAuthenticated, (req, res) =>
  renderCatatanKeuangan(req, res, 'admin', req.params.id));

app.get('/catatan-keuangan-user', isUserAuthenticated, (req, res) => renderCatatanKeuangan(req, res, 'user', null));

app.get('/catatan-keuangan-user/project/:id', isUserAuthenticated, (req, res) =>
  renderCatatanKeuangan(req, res, 'user', req.params.id));

app.post('/catatan-keuangan/project/add', isUserAuthenticated, async (req, res) => {
  const baseUrl = dasarUrlCatatanKeuangan(req);
  try {
    const namaProject = String((req.body || {}).namaProject || '').trim();
    if (!namaProject) return res.redirect(`${baseUrl}?gagal=1`);

    await ProjectCatatanKeuangan.create({
      namaProject,
      diinputOleh: getNamaPenginput(req),
    });

    return res.redirect(`${baseUrl}?simpan=1`);
  } catch (err) {
    console.error('Gagal menyimpan project catatan keuangan:', err);
    return res.redirect(`${baseUrl}?gagal=1`);
  }
});

app.post('/catatan-keuangan/budget/save', isUserAuthenticated, async (req, res) => {
  const baseUrl = dasarUrlCatatanKeuangan(req);
  const body = req.body || {};
  const idProject = String(body.projectId || '');
  const idValid = mongoose.Types.ObjectId.isValid(idProject);
  const urlProject = idValid ? urlProjectCatatanKeuangan(req, idProject) : baseUrl;
  try {
    if (!idValid) return res.redirect(`${baseUrl}?gagal=1`);
    const project = await ProjectCatatanKeuangan.findById(idProject);
    if (!project) return res.redirect(`${baseUrl}?gagal=1`);

    const budgetKategori = {};
    const source = (body.budget && typeof body.budget === 'object') ? body.budget : {};
    const kategoriList = await getKategoriCatatanKeuangan();
    daftarKategoriCK(kategoriList, 'expense').forEach((k) => {
      const raw = source[k.nama];
      const num = Math.max(0, Number(String(raw ?? '').replace(/[^0-9.-]/g, '')) || 0);
      if (num > 0) budgetKategori[k.nama] = num;
    });

    project.budgetKategori = budgetKategori;
    await project.save();
    return res.redirect(`${urlProject}?budget=1`);
  } catch (err) {
    console.error('Gagal menyimpan budget catatan keuangan:', err);
    return res.redirect(`${urlProject}?gagal=1`);
  }
});

app.post('/catatan-keuangan/transaksi/add', isUserAuthenticated, async (req, res) => {
  const baseUrl = dasarUrlCatatanKeuangan(req);
  const body = req.body || {};
  const idProject = String(body.projectId || '');
  const idValid = mongoose.Types.ObjectId.isValid(idProject);
  const urlProject = idValid ? urlProjectCatatanKeuangan(req, idProject) : baseUrl;

  try {
    if (!idValid) return res.redirect(`${baseUrl}?gagal=1`);
    const project = await ProjectCatatanKeuangan.findById(idProject).lean();
    if (!project) return res.redirect(`${baseUrl}?gagal=1`);

    const deskripsi = String(body.deskripsi || '').trim();
    const amount = Number(body.amount) || 0;
    const type = String(body.type || 'expense') === 'income' ? 'income' : 'expense';
    const kategoriListCK = await getKategoriCatatanKeuangan();
    const category = validasiKategoriCK(kategoriListCK, body.category, type);
    const tanggal = body.tanggal ? new Date(body.tanggal) : new Date();

    if (!deskripsi || amount <= 0 || isNaN(tanggal.getTime())) {
      return res.redirect(`${urlProject}?gagal=1`);
    }

    await TransaksiCatatanKeuangan.create({
      projectId: project._id,
      projectNama: project.namaProject || '',
      deskripsi,
      amount,
      type,
      category,
      tanggal,
      diinputOleh: getNamaPenginput(req),
    });

    return res.redirect(`${urlProject}?simpan=1`);
  } catch (err) {
    console.error('Gagal menyimpan transaksi catatan keuangan:', err);
    return res.redirect(`${urlProject}?gagal=1`);
  }
});

app.post('/catatan-keuangan/transaksi/edit', isUserAuthenticated, async (req, res) => {
  const baseUrl = dasarUrlCatatanKeuangan(req);
  const body = req.body || {};
  const idProject = String(body.projectId || '');
  const idTransaksi = String(body.id || '');
  const idValid = mongoose.Types.ObjectId.isValid(idProject);
  const urlProject = idValid ? urlProjectCatatanKeuangan(req, idProject) : baseUrl;

  try {
    if (!idValid || !mongoose.Types.ObjectId.isValid(idTransaksi)) {
      return res.redirect(`${urlProject}?gagal=1`);
    }

    const transaksiLama = await TransaksiCatatanKeuangan.findOne({
      _id: idTransaksi,
      projectId: idProject,
    }).lean();
    if (!transaksiLama) return res.redirect(`${urlProject}?gagal=1`);

    const deskripsi = String(body.deskripsi || '').trim();
    const amount = Number(body.amount) || 0;
    const type = String(body.type || 'expense') === 'income' ? 'income' : 'expense';
    const kategoriListCK = await getKategoriCatatanKeuangan();
    const category = validasiKategoriCK(kategoriListCK, body.category, type);
    const tanggal = body.tanggal ? new Date(body.tanggal) : new Date(transaksiLama.tanggal);

    if (!deskripsi || amount <= 0 || isNaN(tanggal.getTime())) {
      return res.redirect(`${urlProject}?gagal=1`);
    }

    await TransaksiCatatanKeuangan.updateOne(
      { _id: idTransaksi, projectId: idProject },
      {
        $set: {
          deskripsi,
          amount,
          type,
          category,
          tanggal,
          diupdateOleh: getNamaPenginput(req),
        },
      },
    );

    return res.redirect(`${urlProject}?edit=1`);
  } catch (err) {
    console.error('Gagal mengupdate transaksi catatan keuangan:', err);
    return res.redirect(`${urlProject}?gagal=1`);
  }
});

app.post('/catatan-keuangan/transaksi/delete', isUserAuthenticated, async (req, res) => {
  const baseUrl = dasarUrlCatatanKeuangan(req);
  const body = req.body || {};
  const idProject = String(body.projectId || '');
  const idTransaksi = String(body.id || '');
  const idValid = mongoose.Types.ObjectId.isValid(idProject);
  const urlProject = idValid ? urlProjectCatatanKeuangan(req, idProject) : baseUrl;

  try {
    if (!idValid || !mongoose.Types.ObjectId.isValid(idTransaksi)) {
      return res.redirect(`${urlProject}?gagal=1`);
    }
    await TransaksiCatatanKeuangan.deleteOne({ _id: idTransaksi, projectId: idProject });
    return res.redirect(`${urlProject}?hapus=1`);
  } catch (err) {
    console.error('Gagal menghapus transaksi catatan keuangan:', err);
    return res.redirect(`${urlProject}?gagal=1`);
  }
});

app.post('/catatan-keuangan/transaksi/kosongkan', isUserAuthenticated, async (req, res) => {
  const baseUrl = dasarUrlCatatanKeuangan(req);
  const idProject = String((req.body || {}).projectId || '');
  const idValid = mongoose.Types.ObjectId.isValid(idProject);
  const urlProject = idValid ? urlProjectCatatanKeuangan(req, idProject) : baseUrl;

  try {
    if (!idValid) return res.redirect(`${baseUrl}?gagal=1`);
    await TransaksiCatatanKeuangan.deleteMany({ projectId: idProject });
    return res.redirect(`${urlProject}?hapus=1`);
  } catch (err) {
    console.error('Gagal mengosongkan transaksi catatan keuangan:', err);
    return res.redirect(`${urlProject}?gagal=1`);
  }
});
  }
};
