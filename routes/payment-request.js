// ============================================================
//  ROUTE: payment-request
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/payment-request-admin', async (req, res) => {
  try {
    const listPaymentRequest = await PaymentRequest.find().sort({ tanggalPengajuan: -1 });
    const totalPaymentRequest = listPaymentRequest.length;

    const isMenunggu = (s) => {
      const teks = String(s || '').trim().toLowerCase();
      if (!teks) return true;
      if (['disetujui', 'approved', 'selesai', 'ditolak', 'rejected', 'sudah transfer', 'lunas'].includes(teks)) return false;
      return true;
    };
    const isDisetujui = (s) => {
      const teks = String(s || '').trim().toLowerCase();
      return ['disetujui', 'approved', 'selesai'].includes(teks);
    };
    const isKritis = (u) => ['kritis', 'critical'].includes(String(u || '').trim().toLowerCase());

    const jumlahMenunggu = listPaymentRequest.filter((m) => isMenunggu(m.statusApproval)).length;
    const jumlahDisetujui = listPaymentRequest.filter((m) => isDisetujui(m.statusApproval)).length;
    const jumlahKritis = listPaymentRequest.filter((m) => isKritis(m.urgensi) && isMenunggu(m.statusApproval)).length;
    const totalNominal = listPaymentRequest.reduce((acc, curr) => acc + (Number(curr.totalNominal) || 0), 0);
    const listLpjPR = await daftarLpjUntukPR();

    // Nama variabel dipertahankan agar view turunan materi approval bisa dipakai apa adanya.
    res.render('payment-request-admin', {
      listLpjPR,
      listMateri: listPaymentRequest,
      totalMateri: totalPaymentRequest,
      jumlahMenunggu,
      jumlahDisetujui,
      jumlahKritis,
      totalNominal,
      role: 'admin',
      pageTitle: 'Payment Request — Admin PT. DIAN GIRI SAPUTRA',
      useTailwind: true,
      user: req.session.user || { namaLengkap: req.session.adminUser || 'Admin' },
    });
  } catch (err) {
    console.error('Gagal memuat payment request admin:', err);
    res.status(500).send('Terjadi kesalahan pada server');
  }
});

app.post('/payment-request-admin/update-status/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const statusDiterima = String(req.body && req.body.statusApproval ? req.body.statusApproval : '').trim();

    const statusValid = ['Pending', 'Menunggu', 'Menunggu Persetujuan', 'Disetujui', 'Ditolak', 'Sudah Transfer'];
    if (!statusValid.includes(statusDiterima)) {
      return res.status(400).json({ success: false, message: 'Status tidak valid.' });
    }

    // Status "Pending"/"Menunggu Persetujuan" disimpan sebagai "Menunggu"
    // agar data lama tetap konsisten, tampilan tetap menampilkannya sebagai Pending.
    const statusApproval =
      statusDiterima === 'Pending' || statusDiterima === 'Menunggu Persetujuan' ? 'Menunggu' : statusDiterima;

    const updated = await PaymentRequest.findByIdAndUpdate(id, { statusApproval }, { returnDocument: 'after' }).lean();
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Data payment request tidak ditemukan.' });
    }

    // Status tidak pernah mengurangi saldo LPJ. Bersihkan entri lama jika ada.
    await batalkanPenguranganSaldoLpjDariPR(id);
    const finalData = await PaymentRequest.findById(id).lean();

    res.json({ success: true, message: 'Status berhasil diperbarui.', data: finalData || updated });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui status di server.' });
  }
});

// Paraf digital Payment Request, mengikuti model paraf kasbon:
//   { approved, date, signer }
// Hak akses Strict mengikuti sesi login:
//   - admin: approvedBy & mengetahui
//   - user : diajukanOleh saja
app.post('/payment-request/paraf/:id', isUserAuthenticated, async (req, res) => {
  try {
    const peran = peranDariSesi(req);
    const langkah = String((req.body && req.body.step) || '').trim();
    const langkahDiizinkan = peran === 'admin'
      ? ['approvedBy', 'mengetahui']
      : peran === 'user'
        ? ['diajukanOleh']
        : [];

    if (!langkahDiizinkan.includes(langkah)) {
      return res.status(403).json({ success: false, message: 'Anda tidak memiliki akses untuk paraf ini.' });
    }

    const existing = await PaymentRequest.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Data payment request tidak ditemukan.' });
    }

    const parafLama = (existing.paraf && typeof existing.paraf.toObject === 'function')
      ? existing.paraf.toObject()
      : ((existing.paraf) || {});
    const nilaiLama = parafLama[langkah] || {};
    const approvedRaw = req.body && req.body.approved;
    const disetujui = approvedRaw === undefined
      ? !nilaiLama.approved
      : (approvedRaw === true || approvedRaw === 'true' || approvedRaw === '1' || approvedRaw === 'on');

    const akun = getNamaPenginput(req) || (peran === 'admin' ? 'Admin' : 'User');
    const fieldNama = langkah === 'approvedBy' ? 'approvedByNama' : 'mengetahuiNama';
    const signer = disetujui
      ? (peran === 'admin'
          ? (String((existing[fieldNama] || '').trim()) || akun)
          : akun)
      : '';

    const update = {
      ['paraf.' + langkah]: {
        approved: disetujui,
        date: disetujui ? tanggalIndoPR(new Date()) : '',
        signer,
      },
    };
    if (peran === 'admin' && fieldNama && !String((existing[fieldNama] || '').trim())) {
      update[fieldNama] = signer;
    }

    const updated = await PaymentRequest.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true },
    );

    return res.json({
      success: true,
      message: disetujui ? 'Paraf berhasil disimpan.' : 'Paraf berhasil dibatalkan.',
      data: updated ? updated.toObject() : null,
      paraf: updated ? updated.paraf : null,
    });
  } catch (err) {
    console.error('Gagal menyimpan paraf payment request:', err);
    res.status(500).json({ success: false, message: 'Gagal menyimpan paraf: ' + err.message });
  }
});

app.get('/payment-request-user', isUserAuthenticated, async (req, res) => {
  try {
    const dataPaymentRequest = await PaymentRequest.find().sort({ tanggalPengajuan: -1, createdAt: -1 }).lean();

    const isMenunggu = (s) => {
      const teks = String(s || '').trim().toLowerCase();
      if (!teks) return true;
      if (['disetujui', 'approved', 'selesai', 'ditolak', 'rejected', 'sudah transfer', 'lunas'].includes(teks)) return false;
      return true;
    };
    const isDisetujui = (s) => ['disetujui', 'approved', 'selesai'].includes(String(s || '').trim().toLowerCase());
    const isKritis = (u) => ['kritis', 'critical'].includes(String(u || '').trim().toLowerCase());

    const totalPaymentRequest = dataPaymentRequest.length;
    const totalNominal = dataPaymentRequest.reduce((acc, item) => acc + (Number(item.totalNominal) || 0), 0);
    const jumlahMenunggu = dataPaymentRequest.filter((m) => isMenunggu(m.statusApproval)).length;
    const jumlahDisetujui = dataPaymentRequest.filter((m) => isDisetujui(m.statusApproval)).length;
    const jumlahKritis = dataPaymentRequest.filter((m) => isKritis(m.urgensi) && isMenunggu(m.statusApproval)).length;
    const listLpjPR = await daftarLpjUntukPR();

    res.render('payment-request-user', {
      listLpjPR,
      listMateri: dataPaymentRequest,
      totalMateri: totalPaymentRequest,
      totalNominal,
      jumlahMenunggu,
      jumlahDisetujui,
      jumlahKritis,
      dibuat: req.query.dibuat === '1',
      gagal: req.query.error === '1',
      role: 'user',
      startView: 'list',
      pageTitle: 'Payment Request — PT. DIAN GIRI SAPUTRA',
      useTailwind: true,
      user: req.session.user || {
        username: req.session.adminUser || 'User',
        namaLengkap: req.session.adminUser || 'User',
      },
    });
  } catch (err) {
    console.error('Gagal memuat payment request user:', err);
    res.status(500).send('Gagal memuat payment request: ' + err.message);
  }
});

app.get('/payment-request-user/form', isUserAuthenticated, (req, res) => {
  res.render('payment-request-form', {
    role: 'user',
    user: req.session.user || {
      username: req.session.adminUser || 'User',
      namaLengkap: req.session.adminUser || 'User',
    },
  });
});

app.post('/payment-request-user/add', isUserAuthenticated, upload.single('fileLaporan'), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);

    const hasil = await dataPaymentRequestDariBody(req, null);
    if (!hasil.valid) {
      if (wantsJson(req)) {
        return res.status(400).json({ success: false, message: 'Pekerjaan dan minimal satu penerima transfer wajib diisi.' });
      }
      return res.redirect('/payment-request-user?error=1');
    }

    const draft = new PaymentRequest(hasil.data);
    if (req.file) {
      draft.fileUrl = '/uploads/' + req.file.filename;
      draft.fileName = namaBerkasAsli(req.file.originalname);
    }
    await draft.save();

    if (wantsJson(req)) {
      return res.status(201).json({
        success: true,
        message: 'Payment request berhasil dibuat.',
        data: draft.toObject(),
      });
    }
    res.redirect('/payment-request-user?dibuat=1');
  } catch (err) {
    console.error('Gagal menyimpan payment request:', err);
    if (wantsJson(req)) {
      return res.status(500).json({ success: false, message: 'Gagal menyimpan payment request: ' + err.message });
    }
    res.status(500).send('Gagal menyimpan payment request: ' + err.message);
  }
});

app.post('/payment-request-user/update/:id', isUserAuthenticated, upload.single('fileLaporan'), async (req, res) => {
  try {
    await syncReqFilesToGridFS(req);

    const existing = await PaymentRequest.findById(req.params.id).lean();
    if (!existing) {
      if (wantsJson(req)) {
        return res.status(404).json({ success: false, message: 'Data payment request tidak ditemukan.' });
      }
      return res.redirect('/payment-request-user?error=1');
    }

    const hasil = await dataPaymentRequestDariBody(req, existing);
    if (!hasil.valid) {
      if (wantsJson(req)) {
        return res.status(400).json({ success: false, message: 'Pekerjaan dan minimal satu penerima transfer wajib diisi.' });
      }
      return res.redirect('/payment-request-user?error=1');
    }

    // Bersihkan entri pengurangan saldo lama (jika ada). PR tidak pernah
    // membuat entri baru, berapapun statusnya.
    await batalkanPenguranganSaldoLpjDariPR(req.params.id);

    const updateData = { ...hasil.data, statusApproval: existing.statusApproval || 'Menunggu' };
    if (req.file) {
      updateData.fileUrl = '/uploads/' + req.file.filename;
      updateData.fileName = namaBerkasAsli(req.file.originalname);
    }

    const updated = await PaymentRequest.findByIdAndUpdate(req.params.id, updateData, { returnDocument: 'after' }).lean();
    const finalData = await PaymentRequest.findById(req.params.id).lean();
    if (wantsJson(req)) {
      return res.json({ success: true, message: 'Payment request berhasil diperbarui.', data: finalData || updated });
    }
    res.redirect('/payment-request-user?dibuat=1');
  } catch (err) {
    console.error('Gagal memperbarui payment request:', err);
    if (wantsJson(req)) {
      return res.status(500).json({ success: false, message: 'Gagal memperbarui payment request: ' + err.message });
    }
    res.status(500).send('Gagal memperbarui payment request: ' + err.message);
  }
});
  }
};
