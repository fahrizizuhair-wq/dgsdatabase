// ============================================================
//  ROUTE: harga-dasar
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/harga-dasar', isAuthenticated, (req, res) => renderHargaDasar(req, res, 'admin', null));

app.get('/harga-dasar/project/:idProject', isAuthenticated, (req, res) => renderHargaDasar(req, res, 'admin', req.params.idProject));

app.post('/harga-dasar/project/add', isAuthenticated, async (req, res) => {
  try {
    const { namaProject, biayaOperasional, biayaTransferBedaBank } = req.body;
    if (!namaProject || !namaProject.trim()) {
      return res.redirect('/harga-dasar?gagal=1');
    }
    const newProject = await ProjectHargaDasar.create({
      namaProject: namaProject.trim(),
      biayaOperasional: Math.max(0, Number(biayaOperasional) || 0),
      biayaTransferBedaBank: Math.max(0, Number(biayaTransferBedaBank) || 0),
      diinputOleh: getNamaPenginput(req),
    });
    return res.redirect(`/harga-dasar/project/${newProject._id}?simpan=1`);
  } catch (err) {
    console.error('Error tambah project harga dasar:', err);
    return res.redirect('/harga-dasar?gagal=1');
  }
});

app.post('/harga-dasar/project/edit/:id', isAuthenticated, async (req, res) => {
  try {
    const { namaProject, biayaOperasional, biayaTransferBedaBank } = req.body;
    const project = await ProjectHargaDasar.findById(req.params.id);
    if (!project) return res.redirect('/harga-dasar?gagal=1');

    project.namaProject = (namaProject || '').trim() || project.namaProject;
    project.biayaOperasional = Math.max(0, Number(biayaOperasional) || 0);
    project.biayaTransferBedaBank = Math.max(0, Number(biayaTransferBedaBank) || 0);
    await project.save();

    await HargaDasar.updateMany({ projectId: project._id }, { $set: { projectNama: project.namaProject } });
    return res.redirect(`/harga-dasar/project/${project._id}?edit=1`);
  } catch (err) {
    console.error('Error edit project harga dasar:', err);
    return res.redirect('/harga-dasar?gagal=1');
  }
});

app.post('/harga-dasar/project/delete/:id', isAuthenticated, async (req, res) => {
  try {
    await HargaDasar.deleteMany({ projectId: req.params.id });
    await ProjectHargaDasar.findByIdAndDelete(req.params.id);
    return res.redirect('/harga-dasar?hapus=1');
  } catch (err) {
    console.error('Error hapus project harga dasar:', err);
    return res.redirect('/harga-dasar?gagal=1');
  }
});

app.get('/harga-dasar/detail/:id', async (req, res) => {
  try {
    const barang = await HargaDasar.findById(req.params.id);
    if (!barang) {
      return res.status(404).send('Data harga dasar tidak ditemukan.');
    }
    const backUrl = backUrlAman(req, barang.projectId ? `/harga-dasar/project/${barang.projectId}` : '/harga-dasar');
    res.render('harga-dasar-detail', { barang, backUrl });
  } catch (err) {
    console.error('Error detail harga dasar:', err);
    res.status(500).send('Terjadi kesalahan pada server.');
  }
});

app.post('/harga-dasar/add', uploadMultiple, async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { projectId, idBarang, namaBarang, namaMerk, spesifikasi, qty, harga, keterangan, tanggal } = req.body;

    const qtyNum = Math.max(1, Number(qty) || 1);
    const hargaNum = Math.max(0, Number(harga) || 0);
    const finalNum = qtyNum * hargaNum;

    let projectNama = '';
    if (projectId && mongoose.Types.ObjectId.isValid(String(projectId))) {
      const p = await ProjectHargaDasar.findById(projectId).lean();
      if (p) projectNama = p.namaProject;
    }

    const normalizedIdBarang = (idBarang || '').trim();
    const normalizedProjectId = projectId && mongoose.Types.ObjectId.isValid(String(projectId)) ? new mongoose.Types.ObjectId(String(projectId)) : null;
    const duplicateQuery = {
      idBarang: { $regex: new RegExp(`^${normalizedIdBarang.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      projectId: normalizedProjectId,
    };
    const existingDuplicate = await HargaDasar.findOne(duplicateQuery).lean();
    if (existingDuplicate) {
      const tujuan = normalizedProjectId ? `/harga-dasar/project/${normalizedProjectId}?gagal=duplikat_id` : '/harga-dasar?gagal=duplikat_id';
      return res.redirect(tujuan);
    }

    const fotoBarang = req.files ? req.files.map((f) => f.filename) : [];
    const newItem = new HargaDasar({
      projectId: normalizedProjectId,
      projectNama,
      idBarang: normalizedIdBarang,
      namaBarang: (namaBarang || '').trim(),
      namaMerk: (namaMerk || '').trim(),
      spesifikasi: (spesifikasi || '').trim(),
      qty: qtyNum,
      harga: hargaNum,
      final: finalNum,
      keterangan: (keterangan || '').trim(),
      tanggal: tanggal ? new Date(tanggal) : Date.now(),
      diinputOleh: getNamaPenginput(req),
      gambar: fotoBarang,
    });

    try {
      await newItem.save();
    } catch (saveErr) {
      if (saveErr && saveErr.code === 11000) {
        const kp = saveErr.keyPattern ? Object.keys(saveErr.keyPattern) : [];
        const isGlobalIdOnly = kp.length === 1 && kp[0] === 'idBarang';
        if (isGlobalIdOnly) {
          try {
            const indexes = await HargaDasar.collection.indexes();
            for (const idx of indexes) {
              const keys = Object.keys(idx.key || {});
              if (keys.length === 1 && keys[0] === 'idBarang' && idx.unique) {
                await HargaDasar.collection.dropIndex(idx.name);
              }
            }
          } catch (_) {}
          await newItem.save();
        } else {
          const tujuan = normalizedProjectId ? `/harga-dasar/project/${normalizedProjectId}?gagal=duplikat_id` : '/harga-dasar?gagal=duplikat_id';
          return res.redirect(tujuan);
        }
      } else {
        throw saveErr;
      }
    }
    const tujuan = normalizedProjectId ? `/harga-dasar/project/${normalizedProjectId}?simpan=1` : '/harga-dasar?simpan=1';
    res.redirect(tujuan);
  } catch (err) {
    console.error('Error tambah harga dasar:', err);
    if (err && err.code === 11000) {
      const pid = req.body && req.body.projectId;
      const ok = pid && mongoose.Types.ObjectId.isValid(String(pid));
      const tujuan = ok ? `/harga-dasar/project/${pid}?gagal=duplikat_id` : '/harga-dasar?gagal=duplikat_id';
      return res.redirect(tujuan);
    }
    res.status(500).send('Gagal menambah harga dasar: ' + err.message);
  }
});

app.post('/harga-dasar/edit/:id', uploadMultiple, async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { idBarang, namaBarang, namaMerk, spesifikasi, qty, harga, keterangan, tanggal } = req.body;

    const current = await HargaDasar.findById(req.params.id).lean();
    if (!current) return res.status(404).send('Data harga dasar tidak ditemukan.');

    const qtyNum = Math.max(1, Number(qty) || 1);
    const hargaNum = Math.max(0, Number(harga) || 0);
    const finalNum = qtyNum * hargaNum;
    const normalizedIdBarang = (idBarang || '').trim();
    const normalizedProjectId = current.projectId || null;

    const duplicateQuery = {
      _id: { $ne: current._id },
      idBarang: { $regex: new RegExp(`^${normalizedIdBarang.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      projectId: normalizedProjectId,
    };
    const existingDuplicate = await HargaDasar.findOne(duplicateQuery).lean();
    if (existingDuplicate) {
      const tujuan = normalizedProjectId ? `/harga-dasar/project/${normalizedProjectId}?gagal=duplikat_id` : '/harga-dasar?gagal=duplikat_id';
      return res.redirect(tujuan);
    }

    const updateData = {
      idBarang: normalizedIdBarang,
      namaBarang: (namaBarang || '').trim(),
      namaMerk: (namaMerk || '').trim(),
      spesifikasi: (spesifikasi || '').trim(),
      qty: qtyNum,
      harga: hargaNum,
      final: finalNum,
      keterangan: (keterangan || '').trim(),
      tanggal: tanggal ? new Date(tanggal) : Date.now(),
    };
    if (req.files && req.files.length > 0) {
      updateData.gambar = req.files.map((f) => f.filename);
    }

    let updated;
    try {
      updated = await HargaDasar.findByIdAndUpdate(req.params.id, updateData, { new: true });
    } catch (saveErr) {
      if (saveErr && saveErr.code === 11000) {
        const kp = saveErr.keyPattern ? Object.keys(saveErr.keyPattern) : [];
        const isGlobalIdOnly = kp.length === 1 && kp[0] === 'idBarang';
        if (isGlobalIdOnly) {
          try {
            const indexes = await HargaDasar.collection.indexes();
            for (const idx of indexes) {
              const keys = Object.keys(idx.key || {});
              if (keys.length === 1 && keys[0] === 'idBarang' && idx.unique) {
                await HargaDasar.collection.dropIndex(idx.name);
              }
            }
          } catch (_) {}
          updated = await HargaDasar.findByIdAndUpdate(req.params.id, updateData, { new: true });
        } else {
          const tujuan = normalizedProjectId ? `/harga-dasar/project/${normalizedProjectId}?gagal=duplikat_id` : '/harga-dasar?gagal=duplikat_id';
          return res.redirect(tujuan);
        }
      } else {
        throw saveErr;
      }
    }
    const tujuan = updated && updated.projectId ? `/harga-dasar/project/${updated.projectId}?edit=1` : '/harga-dasar?edit=1';
    res.redirect(tujuan);
  } catch (err) {
    console.error(err);
    if (err && err.code === 11000) {
      const tujuan = req.body ? '/harga-dasar?gagal=duplikat_id' : '/harga-dasar?gagal=duplikat_id';
      return res.redirect(tujuan);
    }
    res.status(500).send('Gagal memperbarui data.');
  }
});

app.post('/harga-dasar/delete/:id', async (req, res) => {
  try {
    const item = await HargaDasar.findByIdAndDelete(req.params.id);
    const tujuan = item && item.projectId ? `/harga-dasar/project/${item.projectId}?hapus=1` : '/harga-dasar?hapus=1';
    res.redirect(tujuan);
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menghapus harga dasar.');
  }
});

app.get('/harga-dasar-user', (req, res) => renderHargaDasar(req, res, 'user', null));

app.get('/harga-dasar-user/project/:idProject', (req, res) => renderHargaDasar(req, res, 'user', req.params.idProject));

app.post('/harga-dasar-user/project/add', async (req, res) => {
  try {
    const { namaProject, biayaOperasional, biayaTransferBedaBank } = req.body;
    if (!namaProject || !namaProject.trim()) {
      return res.redirect('/harga-dasar-user?gagal=1');
    }
    const newProject = await ProjectHargaDasar.create({
      namaProject: namaProject.trim(),
      biayaOperasional: Math.max(0, Number(biayaOperasional) || 0),
      biayaTransferBedaBank: Math.max(0, Number(biayaTransferBedaBank) || 0),
      diinputOleh: getNamaPenginput(req),
    });
    return res.redirect(`/harga-dasar-user/project/${newProject._id}?simpan=1`);
  } catch (err) {
    console.error('Error tambah project harga dasar user:', err);
    return res.redirect('/harga-dasar-user?gagal=1');
  }
});

app.post('/harga-dasar-user/project/edit/:id', async (req, res) => {
  try {
    const { namaProject, biayaOperasional, biayaTransferBedaBank } = req.body;
    const project = await ProjectHargaDasar.findById(req.params.id);
    if (!project) return res.redirect('/harga-dasar-user?gagal=1');

    project.namaProject = (namaProject || '').trim() || project.namaProject;
    project.biayaOperasional = Math.max(0, Number(biayaOperasional) || 0);
    project.biayaTransferBedaBank = Math.max(0, Number(biayaTransferBedaBank) || 0);
    await project.save();

    await HargaDasar.updateMany({ projectId: project._id }, { $set: { projectNama: project.namaProject } });
    return res.redirect(`/harga-dasar-user/project/${project._id}?edit=1`);
  } catch (err) {
    console.error('Error edit project harga dasar user:', err);
    return res.redirect('/harga-dasar-user?gagal=1');
  }
});

app.post('/harga-dasar-user/project/delete/:id', async (req, res) => {
  try {
    await HargaDasar.deleteMany({ projectId: req.params.id });
    await ProjectHargaDasar.findByIdAndDelete(req.params.id);
    return res.redirect('/harga-dasar-user?hapus=1');
  } catch (err) {
    console.error('Error hapus project harga dasar user:', err);
    return res.redirect('/harga-dasar-user?gagal=1');
  }
});

app.post('/harga-dasar-user/add', uploadMultiple, async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { projectId, idBarang, namaBarang, namaMerk, spesifikasi, qty, harga, keterangan, tanggal } = req.body;

    const qtyNum = Math.max(1, Number(qty) || 1);
    const hargaNum = Math.max(0, Number(harga) || 0);
    const finalNum = qtyNum * hargaNum;

    let projectNama = '';
    if (projectId && mongoose.Types.ObjectId.isValid(String(projectId))) {
      const p = await ProjectHargaDasar.findById(projectId).lean();
      if (p) projectNama = p.namaProject;
    }

    const normalizedIdBarang = (idBarang || '').trim();
    const normalizedProjectId = projectId && mongoose.Types.ObjectId.isValid(String(projectId)) ? new mongoose.Types.ObjectId(String(projectId)) : null;
    const duplicateQuery = {
      idBarang: { $regex: new RegExp(`^${normalizedIdBarang.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      projectId: normalizedProjectId,
    };
    const existingDuplicate = await HargaDasar.findOne(duplicateQuery).lean();
    if (existingDuplicate) {
      const tujuan = normalizedProjectId ? `/harga-dasar-user/project/${normalizedProjectId}?gagal=duplikat_id` : '/harga-dasar-user?gagal=duplikat_id';
      return res.redirect(tujuan);
    }

    const fotoBarang = req.files ? req.files.map((f) => f.filename) : [];
    const newItem = new HargaDasar({
      projectId: normalizedProjectId,
      projectNama,
      idBarang: normalizedIdBarang,
      namaBarang: (namaBarang || '').trim(),
      namaMerk: (namaMerk || '').trim(),
      spesifikasi: (spesifikasi || '').trim(),
      qty: qtyNum,
      harga: hargaNum,
      final: finalNum,
      keterangan: (keterangan || '').trim(),
      tanggal: tanggal ? new Date(tanggal) : Date.now(),
      diinputOleh: getNamaPenginput(req),
      gambar: fotoBarang,
    });

    try {
      await newItem.save();
    } catch (saveErr) {
      if (saveErr && saveErr.code === 11000) {
        const kp = saveErr.keyPattern ? Object.keys(saveErr.keyPattern) : [];
        const isGlobalIdOnly = kp.length === 1 && kp[0] === 'idBarang';
        if (isGlobalIdOnly) {
          try {
            const indexes = await HargaDasar.collection.indexes();
            for (const idx of indexes) {
              const keys = Object.keys(idx.key || {});
              if (keys.length === 1 && keys[0] === 'idBarang' && idx.unique) {
                await HargaDasar.collection.dropIndex(idx.name);
              }
            }
          } catch (_) {}
          await newItem.save();
        } else {
          const tujuan = normalizedProjectId ? `/harga-dasar-user/project/${normalizedProjectId}?gagal=duplikat_id` : '/harga-dasar-user?gagal=duplikat_id';
          return res.redirect(tujuan);
        }
      } else {
        throw saveErr;
      }
    }
    const tujuan = normalizedProjectId ? `/harga-dasar-user/project/${normalizedProjectId}?simpan=1` : '/harga-dasar-user?simpan=1';
    res.redirect(tujuan);
  } catch (err) {
    console.error('Error tambah harga dasar user:', err);
    if (err && err.code === 11000) {
      const pid = req.body && req.body.projectId;
      const ok = pid && mongoose.Types.ObjectId.isValid(String(pid));
      const tujuan = ok ? `/harga-dasar-user/project/${pid}?gagal=duplikat_id` : '/harga-dasar-user?gagal=duplikat_id';
      return res.redirect(tujuan);
    }
    res.status(500).send('Gagal menambah harga dasar: ' + err.message);
  }
});

app.post('/harga-dasar-user/edit/:id', uploadMultiple, async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const { idBarang, namaBarang, namaMerk, spesifikasi, qty, harga, keterangan, tanggal } = req.body;

    const current = await HargaDasar.findById(req.params.id).lean();
    if (!current) return res.status(404).send('Data harga dasar tidak ditemukan.');

    const qtyNum = Math.max(1, Number(qty) || 1);
    const hargaNum = Math.max(0, Number(harga) || 0);
    const finalNum = qtyNum * hargaNum;
    const normalizedIdBarang = (idBarang || '').trim();
    const normalizedProjectId = current.projectId || null;

    const duplicateQuery = {
      _id: { $ne: current._id },
      idBarang: { $regex: new RegExp(`^${normalizedIdBarang.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      projectId: normalizedProjectId,
    };
    const existingDuplicate = await HargaDasar.findOne(duplicateQuery).lean();
    if (existingDuplicate) {
      const tujuan = normalizedProjectId ? `/harga-dasar-user/project/${normalizedProjectId}?gagal=duplikat_id` : '/harga-dasar-user?gagal=duplikat_id';
      return res.redirect(tujuan);
    }

    const updateData = {
      idBarang: normalizedIdBarang,
      namaBarang: (namaBarang || '').trim(),
      namaMerk: (namaMerk || '').trim(),
      spesifikasi: (spesifikasi || '').trim(),
      qty: qtyNum,
      harga: hargaNum,
      final: finalNum,
      keterangan: (keterangan || '').trim(),
      tanggal: tanggal ? new Date(tanggal) : Date.now(),
    };
    if (req.files && req.files.length > 0) {
      updateData.gambar = req.files.map((f) => f.filename);
    }

    let updated;
    try {
      updated = await HargaDasar.findByIdAndUpdate(req.params.id, updateData, { new: true });
    } catch (saveErr) {
      if (saveErr && saveErr.code === 11000) {
        const kp = saveErr.keyPattern ? Object.keys(saveErr.keyPattern) : [];
        const isGlobalIdOnly = kp.length === 1 && kp[0] === 'idBarang';
        if (isGlobalIdOnly) {
          try {
            const indexes = await HargaDasar.collection.indexes();
            for (const idx of indexes) {
              const keys = Object.keys(idx.key || {});
              if (keys.length === 1 && keys[0] === 'idBarang' && idx.unique) {
                await HargaDasar.collection.dropIndex(idx.name);
              }
            }
          } catch (_) {}
          updated = await HargaDasar.findByIdAndUpdate(req.params.id, updateData, { new: true });
        } else {
          const tujuan = normalizedProjectId ? `/harga-dasar-user/project/${normalizedProjectId}?gagal=duplikat_id` : '/harga-dasar-user?gagal=duplikat_id';
          return res.redirect(tujuan);
        }
      } else {
        throw saveErr;
      }
    }
    const tujuan = updated && updated.projectId ? `/harga-dasar-user/project/${updated.projectId}?edit=1` : '/harga-dasar-user?edit=1';
    res.redirect(tujuan);
  } catch (err) {
    console.error(err);
    if (err && err.code === 11000) {
      const pid = current && current.projectId;
      const tujuan = pid ? `/harga-dasar-user/project/${pid}?gagal=duplikat_id` : '/harga-dasar-user?gagal=duplikat_id';
      return res.redirect(tujuan);
    }
    res.status(500).send('Gagal memperbarui data.');
  }
});

app.post('/harga-dasar-user/delete/:id', async (req, res) => {
  try {
    const item = await HargaDasar.findByIdAndDelete(req.params.id);
    const tujuan = item && item.projectId ? `/harga-dasar-user/project/${item.projectId}?hapus=1` : '/harga-dasar-user?hapus=1';
    res.redirect(tujuan);
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal menghapus harga dasar.');
  }
});

app.get('/harga-dasar-user/detail/:id', async (req, res) => {
  try {
    const barang = await HargaDasar.findById(req.params.id);
    if (!barang) {
      return res.status(404).send('Data harga dasar tidak ditemukan.');
    }
    const backUrl = backUrlAman(req, barang.projectId ? `/harga-dasar-user/project/${barang.projectId}` : '/harga-dasar-user');
    res.render('harga-dasar-detail', { barang, backUrl });
  } catch (err) {
    console.error('Error detail harga dasar:', err);
    res.status(500).send('Terjadi kesalahan pada server.');
  }
});
  }
};
