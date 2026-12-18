// ============================================================
//  ROUTE: pengajuan-harga
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/pengajuan-harga', isAdminAuthenticated, (req, res) => renderPengajuanHarga(req, res, 'admin', null));

app.get('/pengajuan-harga/project/:id', isAdminAuthenticated, (req, res) =>
  renderPengajuanHarga(req, res, 'admin', req.params.id));

app.get('/pengajuan-harga-user', isUserAuthenticated, (req, res) => renderPengajuanHarga(req, res, 'user', null));

app.get('/pengajuan-harga-user/project/:id', isUserAuthenticated, (req, res) =>
  renderPengajuanHarga(req, res, 'user', req.params.id));

app.post('/pengajuan-harga/project/add', isUserAuthenticated, async (req, res) => {
  const peran = peranPengajuanHarga(req);
  const baseUrl = dasarUrlPengajuanHarga(req, peran);
  try {
    const body = req.body || {};
    const namaProject = String(body.namaProject || '').trim();
    const totalKasbonSampel = Math.max(0, Number(body.totalKasbonSampel) || 0);
    const totalQtyBoq = Number(body.totalQtyBoq) || 0;

    if (!namaProject || totalQtyBoq <= 0) {
      return res.redirect(`${baseUrl}?gagal=1`);
    }

    await ProjectPengajuanHarga.create({
      namaProject,
      totalKasbonSampel,
      totalQtyBoq,
      sampelPerUnit: hitungSampelPerUnitPengajuanHarga(totalKasbonSampel, totalQtyBoq),
      diinputOleh: getNamaPenginput(req),
    });

    return res.redirect(`${baseUrl}?simpan=1`);
  } catch (err) {
    console.error('Gagal menyimpan project pengajuan harga:', err);
    return res.redirect(`${baseUrl}?gagal=1`);
  }
});

app.post('/pengajuan-harga/simpan', isUserAuthenticated, jalankanUploadFotoPengajuan, async (req, res) => {
  const peran = peranPengajuanHarga(req);
  const baseUrl = dasarUrlPengajuanHarga(req, peran);
  let urlKembali = `${baseUrl}?gagal=1`;

  try {
    await syncReqFilesToGridFS(req);

    const body = req.body || {};
    const idProject = String(body.projectId || '');

    if (!mongoose.Types.ObjectId.isValid(idProject)) {
      return res.redirect(`${baseUrl}?gagal=1`);
    }

    const project = await ProjectPengajuanHarga.findById(idProject).lean();
    if (!project) return res.redirect(`${baseUrl}?gagal=1`);

    urlKembali = `${urlProjectPengajuanHarga(req, idProject, peran)}?gagal=1`;

    const dataPengajuan = susunDataPengajuanHarga(body, project);
    const foto = (req.files || [])
      .filter((f) => /^image\//i.test(f.mimetype || ''))
      .map((f) => f.filename);

    if (!foto.length) return res.redirect(urlKembali);

    const terakhir = await PengajuanHarga.find({ projectId: project._id })
      .sort({ urutan: -1, _id: -1 })
      .limit(1)
      .lean();

    const dokumen = new PengajuanHarga({
      ...dataPengajuan,
      kode: await kodePengajuanHargaBaru(),
      gambar: foto,
      status: 'Diajukan',
      catatanRevisi: '',
      tanggalDiproses: null,
      urutan: terakhir.length ? (Number(terakhir[0].urutan) || 0) + 1 : 0,
      diinputOleh: getNamaPenginput(req),
    });

    await dokumen.save();

    return res.redirect(`${urlProjectPengajuanHarga(req, idProject, peran)}?simpan=1`);
  } catch (err) {
    console.error('Gagal menyimpan pengajuan harga:', err);
    return res.redirect(urlKembali);
  }
});

app.post('/pengajuan-harga/duplikat', isUserAuthenticated, async (req, res) => {
  const peran = peranPengajuanHarga(req);
  const baseUrl = dasarUrlPengajuanHarga(req, peran);
  const body = req.body || {};
  const id = String(body.id || '');
  const idProject = String(body.projectId || '');
  const idValid =
    mongoose.Types.ObjectId.isValid(id) && mongoose.Types.ObjectId.isValid(idProject);
  const urlProject = idValid ? urlProjectPengajuanHarga(req, idProject, peran) : baseUrl;

  try {
    if (!idValid) return res.redirect(`${baseUrl}?gagal=1`);

    const sumber = await PengajuanHarga.findOne({ _id: id, projectId: idProject }).lean();
    if (!sumber) return res.redirect(`${urlProject}?gagal=1`);

    const daftar = await PengajuanHarga.find({ projectId: idProject })
      .sort({ urutan: 1, createdAt: -1, _id: -1 })
      .lean();

    // Kode dan audit tidak ikut disalin; field lainnya identik, termasuk foto.
    // eslint-disable-next-line no-unused-vars
    const { _id, __v, kode, createdAt, updatedAt, urutan, diinputOleh, diupdateOleh, ...isi } = sumber;
    const salinan = await PengajuanHarga.create({
      ...isi,
      kode: await kodePengajuanHargaBaru(),
      projectId: sumber.projectId,
      projectNama: sumber.projectNama || '',
      gambar: Array.isArray(sumber.gambar) ? sumber.gambar.slice() : [],
      status: sumber.status || 'Diajukan',
      catatanRevisi: sumber.status === 'Direvisi' ? (sumber.catatanRevisi || '') : '',
      tanggalDiproses: sumber.tanggalDiproses || null,
      urutan: -1,
      diinputOleh: getNamaPenginput(req),
    });

    const ids = [];
    daftar.forEach((item) => {
      ids.push(String(item._id));
      if (String(item._id) === String(id)) ids.push(String(salinan._id));
    });
    await susunUlangUrutanPengajuanHarga(idProject, ids);

    return res.redirect(`${urlProject}?duplikat=1`);
  } catch (err) {
    console.error('Gagal menduplikat pengajuan harga:', err);
    return res.redirect(`${urlProject}?gagal=1`);
  }
});

app.post(
  '/pengajuan-harga/edit',
  isUserAuthenticated,
  jalankanUploadFotoPengajuan,
  async (req, res) => {
    const peran = peranPengajuanHarga(req);
    const baseUrl = dasarUrlPengajuanHarga(req, peran);
    const body = req.body || {};
    const id = String(body.id || '');
    const idProject = String(body.projectId || '');
    const idValid =
      mongoose.Types.ObjectId.isValid(id) && mongoose.Types.ObjectId.isValid(idProject);
    const urlProject = idValid ? urlProjectPengajuanHarga(req, idProject, peran) : baseUrl;

    try {
      if (!idValid) return res.redirect(`${baseUrl}?gagal=1`);

      const project = await ProjectPengajuanHarga.findById(idProject).lean();
      const existing = await PengajuanHarga.findOne({ _id: id, projectId: idProject }).lean();
      if (!project || !existing) return res.redirect(`${urlProject}?gagal=1`);

      const dataPengajuan = susunDataPengajuanHarga(body, project);
      let gambar = Array.isArray(existing.gambar) ? existing.gambar.slice() : [];
      const fotoBaru = (req.files || [])
        .filter((f) => /^image\//i.test(f.mimetype || ''))
        .map((f) => f.filename);

      if (fotoBaru.length) {
        await syncReqFilesToGridFS(req);
        gambar = gambar.concat(fotoBaru).slice(0, 5);
      }

      const sedangRevisi = existing.status === 'Direvisi';
      const statusBerikutnya = sedangRevisi ? 'Diajukan' : existing.status || 'Diajukan';
      const catatanBerikutnya = sedangRevisi ? '' : existing.catatanRevisi || '';

      await PengajuanHarga.updateOne(
        { _id: id, projectId: idProject },
        {
          $set: {
            ...dataPengajuan,
            gambar,
            status: statusBerikutnya,
            catatanRevisi: catatanBerikutnya,
            diupdateOleh: getNamaPenginput(req),
          },
        },
      );

      return res.redirect(`${urlProject}?edit=1`);
    } catch (err) {
      console.error('Gagal mengubah pengajuan harga:', err);
      return res.redirect(`${urlProject}?gagal=1`);
    }
  },
);

app.post('/pengajuan-harga/status', isAdminAuthenticated, async (req, res) => {
  const peran = peranPengajuanHarga(req);
  const baseUrl = dasarUrlPengajuanHarga(req, peran);
  const body = req.body || {};
  const id = String(body.id || '');
  const idProject = String(body.projectId || '');
  const statusBaru = String(body.status || '').trim();
  const catatanRevisi = String(body.catatanRevisi || '').trim();

  const idValid =
    mongoose.Types.ObjectId.isValid(id) && mongoose.Types.ObjectId.isValid(idProject);
  const urlProject = idValid ? urlProjectPengajuanHarga(req, idProject, peran) : baseUrl;

  try {
    if (!idValid) return res.redirect(`${baseUrl}?gagal=1`);

    if (!STATUS_PENGAJUAN_HARGA.includes(statusBaru)) {
      return res.redirect(`${urlProject}?gagal=1`);
    }

    if (statusBaru === 'Direvisi' && !catatanRevisi) {
      return res.redirect(`${urlProject}?gagal=1`);
    }

    const existing = await PengajuanHarga.findOne({ _id: id, projectId: idProject }).lean();
    if (!existing) return res.redirect(`${urlProject}?gagal=1`);

    await PengajuanHarga.updateOne(
      { _id: id, projectId: idProject },
      {
        $set: {
          status: statusBaru,
          catatanRevisi: statusBaru === 'Direvisi' ? catatanRevisi : '',
          tanggalDiproses: new Date(),
          diupdateOleh: getNamaPenginput(req),
        },
      },
    );

    return res.redirect(`${urlProject}?status=1`);
  } catch (err) {
    console.error('Gagal mengubah status pengajuan harga:', err);
    return res.redirect(`${urlProject}?gagal=1`);
  }
});

app.post('/pengajuan-harga/hapus', isUserAuthenticated, async (req, res) => {
  const peran = peranPengajuanHarga(req);
  const baseUrl = dasarUrlPengajuanHarga(req, peran);
  const body = req.body || {};
  const id = String(body.id || '');
  const idProject = String(body.projectId || '');
  const idValid =
    mongoose.Types.ObjectId.isValid(id) && mongoose.Types.ObjectId.isValid(idProject);
  const urlProject = idValid ? urlProjectPengajuanHarga(req, idProject, peran) : baseUrl;

  try {
    if (!idValid) return res.redirect(`${baseUrl}?gagal=1`);
    await PengajuanHarga.deleteOne({ _id: id, projectId: idProject });
    return res.redirect(`${urlProject}?hapus=1`);
  } catch (err) {
    console.error('Gagal menghapus pengajuan harga:', err);
    return res.redirect(`${urlProject}?gagal=1`);
  }
});
  }
};
