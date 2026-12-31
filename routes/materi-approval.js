// ============================================================
//  ROUTE: materi-approval
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/materi-approval-admin', async (req, res) => {
  try {
    const listMateri = await MateriApproval.find().sort({ tanggalPengajuan: -1 });
    const totalMateri = listMateri.length;

    // Helper normalisasi status (case-insensitive & robust)
    const isMenunggu = (s) => {
      const teks = String(s || '').trim().toLowerCase();
      if (!teks) return true;
      if (['disetujui', 'approved', 'selesai'].includes(teks)) return false;
      if (['ditolak', 'rejected'].includes(teks)) return false;
      if (['direvisi', 'revisi', 'perlu revisi'].includes(teks)) return true;
      return true;
    };
    const isDisetujui = (s) => {
      const teks = String(s || '').trim().toLowerCase();
      return ['disetujui', 'approved', 'selesai'].includes(teks);
    };
    const isKritis = (u) => {
      const teks = String(u || '').trim().toLowerCase();
      return ['kritis', 'critical'].includes(teks);
    };

    // Hitung statistik
    const jumlahMenunggu = listMateri.filter((m) => isMenunggu(m.statusApproval)).length;
    const jumlahDisetujui = listMateri.filter((m) => isDisetujui(m.statusApproval)).length;
    const jumlahKritis = listMateri.filter((m) => isKritis(m.urgensi) && isMenunggu(m.statusApproval)).length;
    const totalNominal = listMateri.reduce((acc, curr) => acc + (Number(curr.totalNominal) || 0), 0);

    res.render('materi-approval-admin', {
      listMateri,
      totalMateri,
      jumlahMenunggu,
      jumlahDisetujui,
      jumlahKritis,
      totalNominal,
      user: req.session.user || null,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Terjadi kesalahan pada server');
  }
});

app.post('/materi-approval-admin/update-status/:id', isAdminAuthenticated, async (req, res) => {
  try {
    const { id } = req.params;
    const statusApproval = String((req.body && req.body.statusApproval) || '').trim();
    const catatanRevisi = String((req.body && req.body.catatanRevisi) || '').trim();

    if (!['Disetujui', 'Ditolak', 'Direvisi', 'Menunggu Persetujuan'].includes(statusApproval)) {
      return res.status(400).json({ success: false, message: 'Status tidak valid.' });
    }

    if (statusApproval === 'Direvisi' && !catatanRevisi) {
      return res.status(400).json({ success: false, message: 'Catatan hal yang perlu direvisi wajib diisi.' });
    }

    const update = { statusApproval };
    if (statusApproval === 'Direvisi') {
      update.catatanRevisi = catatanRevisi;
    } else {
      update.catatanRevisi = '';
    }

    const updated = await MateriApproval.findByIdAndUpdate(id, update, { new: true });

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Data pengajuan tidak ditemukan.' });
    }

    res.json({
      success: true,
      message: statusApproval === 'Direvisi'
        ? 'Catatan revisi berhasil dikirim ke pemohon.'
        : 'Status berhasil diperbarui.',
      data: updated,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui status di server.' });
  }
});

app.get('/materi-approval-user', isUserAuthenticated, async (req, res) => {
  try {
    const dataMateri = await MateriApproval.find().sort({ tanggalPengajuan: -1, createdAt: -1 }).lean();

    // Helper normalisasi status (case-insensitive & robust)
    const isMenunggu = (s) => {
      const teks = String(s || '').trim().toLowerCase();
      if (!teks) return true;
      if (['disetujui', 'approved', 'selesai'].includes(teks)) return false;
      if (['ditolak', 'rejected'].includes(teks)) return false;
      if (['direvisi', 'revisi', 'perlu revisi'].includes(teks)) return true;
      return true;
    };
    const isDisetujui = (s) => {
      const teks = String(s || '').trim().toLowerCase();
      return ['disetujui', 'approved', 'selesai'].includes(teks);
    };
    const isKritis = (u) => {
      const teks = String(u || '').trim().toLowerCase();
      return ['kritis', 'critical'].includes(teks);
    };

    const totalMateri = dataMateri.length;
    const totalNominal = dataMateri.reduce((acc, item) => acc + (Number(item.totalNominal) || 0), 0);
    const jumlahMenunggu = dataMateri.filter((m) => isMenunggu(m.statusApproval)).length;
    const jumlahDisetujui = dataMateri.filter((item) => isDisetujui(item.statusApproval)).length;
    const jumlahKritis = dataMateri.filter((item) => isKritis(item.urgensi) && isMenunggu(item.statusApproval)).length;

    res.render('materi-approval-user', {
      listMateri: dataMateri,
      totalMateri,
      totalNominal,
      jumlahMenunggu,
      jumlahDisetujui,
      jumlahKritis,
      dibuat: req.query.dibuat === '1',
      gagal: req.query.error === '1',
      role: 'user',
      user: req.session.user || {
        username: req.session.adminUser || 'User',
        namaLengkap: req.session.adminUser || 'User',
      },
    });
  } catch (err) {
    console.error('Gagal memuat materi approval user:', err);
    res.status(500).send('Gagal memuat materi approval: ' + err.message);
  }
});

function parseMateriItems(items) {
  let itemList = [];
  if (Array.isArray(items)) {
    itemList = items.filter((it) => it && (it.diskripsi || it.nama || it.namaBarang));
  } else if (items && typeof items === 'object') {
    itemList = Object.values(items).filter((it) => it && (it.diskripsi || it.nama || it.namaBarang));
  }
  return itemList.map((it, idx) => {
    const diskripsi = String(it.diskripsi || it.nama || it.namaBarang || '').trim();
    const jumlah = Number(String(it.jumlah || it.qty || '1').replace(/[^\d.-]/g, '')) || 1;
    const satuan = String(it.satuan || 'Pcs').trim();
    const hargaSatuan = Number(String(it.hargaSatuan || it.harga || '0').replace(/[^\d.-]/g, '')) || 0;
    const subtotal = Number(String(it.subtotal || jumlah * hargaSatuan).replace(/[^\d.-]/g, '')) || jumlah * hargaSatuan;
    return { no: idx + 1, diskripsi, jumlah, satuan, hargaSatuan, subtotal };
  });
}

function materiPayloadFromBody(req, body, existing) {
  const { unitKerja, pemohon, kategori, vendor, urgensi, namaMaterial, deskripsi, totalNominal, items } = body;
  const parsedItems = parseMateriItems(items);
  const calculatedTotal = parsedItems.reduce((acc, curr) => acc + (Number(curr.subtotal) || 0), 0);
  const finalTotalNominal = calculatedTotal > 0 ? calculatedTotal : Math.max(0, Number(totalNominal) || 0);
  const derivedNamaMaterial = parsedItems.length > 0 ? parsedItems.map((it) => it.diskripsi).join(', ') : String(namaMaterial || '').trim();
  const urgensiValid = ['Rendah', 'Normal', 'Sedang', 'Tinggi', 'High', 'Kritis', 'Critical'];
  const namaPenginput = getNamaPenginput(req);
  return {
    parsedItems,
    derivedNamaMaterial,
    data: {
      unitKerja: String(unitKerja || '').trim(),
      pemohon: String(pemohon || namaPenginput).trim(),
      kategori: String(kategori || '').trim(),
      vendor: String(vendor || '').trim(),
      urgensi: urgensiValid.includes(urgensi) ? urgensi : (existing && existing.urgensi) || 'Normal',
      namaMaterial: derivedNamaMaterial,
      deskripsi: String(deskripsi || '').trim(),
      totalNominal: finalTotalNominal,
      items: parsedItems,
    },
  };
}

app.post('/materi-approval-user/add', isUserAuthenticated, upload.array('fotoMaterial', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);

    const { parsedItems, derivedNamaMaterial, data } = materiPayloadFromBody(req, req.body);
    if (!data.unitKerja || !data.kategori || !data.vendor || (!derivedNamaMaterial && parsedItems.length === 0)) {
      return res.redirect('/materi-approval-user?error=1');
    }

    const namaPenginput = getNamaPenginput(req);
    const tanggalPengajuan = new Date();
    const draft = new MateriApproval({
      ...data,
      nomorPengajuan: nomorPengajuanBaru(data.kategori, tanggalPengajuan),
      tanggalPengajuan,
      statusApproval: 'Menunggu',
      diinputOleh: namaPenginput,
    });

    const fotoFiles = Array.isArray(req.files) ? req.files : (req.file ? [req.file] : []);
    if (fotoFiles.length > 0) {
      draft.foto = fotoFiles.map((f) => ({ url: '/uploads/' + f.filename, name: namaBerkasAsli(f.originalname) }));
      draft.fileUrl = draft.foto[0].url;
      draft.fileName = draft.foto[0].name;
    }

    await draft.save();
    res.redirect('/materi-approval-user?dibuat=1');
  } catch (err) {
    console.error('Gagal menyimpan draft pengajuan:', err);
    res.status(500).send('Gagal menyimpan draft pengajuan: ' + err.message);
  }
});

app.post('/materi-approval-user/edit/:id', isUserAuthenticated, upload.array('fotoMaterial', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const existing = await MateriApproval.findById(req.params.id);
    if (!existing) return res.status(404).send('Data pengajuan tidak ditemukan.');

    const { parsedItems, derivedNamaMaterial, data } = materiPayloadFromBody(req, req.body, existing);
    if (!data.unitKerja || !data.kategori || !data.vendor) {
      return res.redirect('/materi-approval-user?error=1');
    }
    // Jika form edit tidak mengirim item (mis. edit cepat admin), pertahankan item lama.
    if (parsedItems.length === 0 && Array.isArray(existing.items) && existing.items.length > 0) {
      data.items = existing.items;
      data.namaMaterial = existing.namaMaterial || data.namaMaterial;
      data.totalNominal = Number(existing.totalNominal) || data.totalNominal;
    } else if (parsedItems.length === 0 && existing.namaMaterial) {
      data.items = existing.items || [];
      data.namaMaterial = existing.namaMaterial;
      data.totalNominal = Number(existing.totalNominal) || data.totalNominal;
    } else if (!derivedNamaMaterial && parsedItems.length === 0) {
      return res.redirect('/materi-approval-user?error=1');
    }

    Object.assign(existing, data);
    const fotoFiles = Array.isArray(req.files) ? req.files : (req.file ? [req.file] : []);
    if (fotoFiles.length > 0) {
      existing.foto = fotoFiles.map((f) => ({ url: '/uploads/' + f.filename, name: namaBerkasAsli(f.originalname) }));
      existing.fileUrl = existing.foto[0].url;
      existing.fileName = existing.foto[0].name;
    }
    await existing.save();
    res.redirect('/materi-approval-user?diubah=1');
  } catch (err) {
    console.error('Gagal mengubah pengajuan:', err);
    res.status(500).send('Gagal mengubah pengajuan: ' + err.message);
  }
});

app.post('/materi-approval-user/delete/:id', isUserAuthenticated, async (req, res) => {
  try {
    await MateriApproval.findByIdAndDelete(req.params.id);
    res.redirect('/materi-approval-user?dihapus=1');
  } catch (err) {
    console.error('Gagal menghapus pengajuan:', err);
    res.status(500).send('Gagal menghapus pengajuan: ' + err.message);
  }
});

app.post('/materi-approval-admin/edit/:id', isAdminAuthenticated, upload.array('fotoMaterial', 10), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);
    const existing = await MateriApproval.findById(req.params.id);
    if (!existing) return res.status(404).send('Data pengajuan tidak ditemukan.');
    const { parsedItems, derivedNamaMaterial, data } = materiPayloadFromBody(req, req.body, existing);
    if (!data.unitKerja || !data.kategori || !data.vendor) {
      return res.redirect('/materi-approval-admin?error=1');
    }
    if (parsedItems.length === 0 && Array.isArray(existing.items) && existing.items.length > 0) {
      data.items = existing.items;
      data.namaMaterial = existing.namaMaterial || data.namaMaterial;
      data.totalNominal = Number(existing.totalNominal) || data.totalNominal;
    } else if (parsedItems.length === 0 && existing.namaMaterial) {
      data.items = existing.items || [];
      data.namaMaterial = existing.namaMaterial;
      data.totalNominal = Number(existing.totalNominal) || data.totalNominal;
    } else if (!derivedNamaMaterial && parsedItems.length === 0) {
      return res.redirect('/materi-approval-admin?error=1');
    }
    Object.assign(existing, data);
    const fotoFiles = Array.isArray(req.files) ? req.files : (req.file ? [req.file] : []);
    if (fotoFiles.length > 0) {
      existing.foto = fotoFiles.map((f) => ({ url: '/uploads/' + f.filename, name: namaBerkasAsli(f.originalname) }));
      existing.fileUrl = existing.foto[0].url;
      existing.fileName = existing.foto[0].name;
    }
    await existing.save();
    res.redirect('/materi-approval-admin?diubah=1');
  } catch (err) {
    console.error('Gagal mengubah pengajuan:', err);
    res.status(500).send('Gagal mengubah pengajuan: ' + err.message);
  }
});

app.post('/materi-approval-admin/delete/:id', isAdminAuthenticated, async (req, res) => {
  try {
    await MateriApproval.findByIdAndDelete(req.params.id);
    res.redirect('/materi-approval-admin?dihapus=1');
  } catch (err) {
    console.error('Gagal menghapus pengajuan:', err);
    res.status(500).send('Gagal menghapus pengajuan: ' + err.message);
  }
});
  }
};
