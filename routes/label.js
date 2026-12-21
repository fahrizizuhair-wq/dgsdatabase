// ============================================================
//  ROUTE: label pengiriman
// ============================================================
module.exports = function (ctx) {
  with (ctx) {

function normalizeLabelBody(body) {
  const src = body || {};
  return {
    noLabel: String(src.noLabel || '').trim(),
    tanggal: src.tanggal ? new Date(src.tanggal) : new Date(),
    namaPT: ['PT. DIAN GIRI SAPUTRA', 'PT. PRASASTI NUSALESTARI', 'PT. PUSPITA JAYAGIRI', 'PT. INSAN GIRIMAHARTA'].includes(src.namaPT) ? src.namaPT : 'PT. DIAN GIRI SAPUTRA',
    penerima: String(src.penerima || '').trim(),
    noTelepon: String(src.noTelepon || '').trim(),
    alamat: String(src.alamat || '').trim(),
    namaProject: String(src.namaProject || '').trim(),
    deskripsi: String(src.deskripsi || '').trim(),
    pengirim: String(src.pengirim || '').trim(),
  };
}

async function buatNoLabel() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const prefix = `LBL/${y}${m}/`;
  const last = await LabelPengiriman.findOne({ noLabel: { $regex: '^' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') } })
    .sort({ noLabel: -1, createdAt: -1 }).lean();
  let seq = 1;
  if (last && last.noLabel) {
    const mSeq = String(last.noLabel).match(/(\d+)\s*$/);
    if (mSeq) seq = parseInt(mSeq[1], 10) + 1;
  }
  return prefix + String(seq).padStart(4, '0');
}

async function renderLabelPage(req, res, role) {
  const isAdmin = role === 'admin';
  const baseUrl = isAdmin ? '/label-admin' : '/label-user';
  const items = await LabelPengiriman.find().sort({ createdAt: -1, _id: -1 }).lean();
  const nama = req.session && req.session.user
    ? (req.session.user.namaLengkap || req.session.user.username || 'User')
    : (req.session.adminUser || 'Admin');
  res.render('label-admin', {
    items,
    baseUrl,
    role,
    pageTitle: 'Label Pengiriman - PT. DIAN GIRI SAPUTRA',
    activePage: 'label',
    useTailwind: true,
    user: req.session.user || { username: req.session.adminUser || nama, namaLengkap: nama },
    adminUser: req.session.adminUser || nama,
    adminNamaLengkap: req.session.adminNamaLengkap || req.session.adminUser || nama,
    berhasil: req.query.simpan === '1',
    hapus: req.query.hapus === '1',
    gagal: req.query.gagal === '1',
  });
}

app.get('/label-admin', isAdminAuthenticated, async (req, res) => {
  try { await renderLabelPage(req, res, 'admin'); }
  catch (err) { console.error('Error label admin:', err); res.status(500).send('Gagal memuat halaman label.'); }
});

app.get('/label-user', isUserAuthenticated, async (req, res) => {
  try { await renderLabelPage(req, res, 'user'); }
  catch (err) { console.error('Error label user:', err); res.status(500).send('Gagal memuat halaman label.'); }
});

async function handleLabelSave(req, res, forcedBaseUrl) {
  const role = (req.session && req.session.isAdmin) ? 'admin' : 'user';
  const baseUrl = forcedBaseUrl || (role === 'admin' ? '/label-admin' : '/label-user');
  try {
    const data = normalizeLabelBody(req.body);
    if (!data.penerima) return res.redirect(baseUrl + '?gagal=1');
    if (!data.noLabel) data.noLabel = await buatNoLabel();
    data.diinputOleh = getNamaPenginput(req);
    const id = String((req.body && req.body.id) || '').trim();
    if (id && mongoose.Types.ObjectId.isValid(id)) {
      await LabelPengiriman.findByIdAndUpdate(id, { $set: data });
    } else {
      await LabelPengiriman.create(data);
    }
    return res.redirect(baseUrl + '?simpan=1');
  } catch (err) {
    console.error('Gagal menyimpan label:', err);
    return res.redirect(baseUrl + '?gagal=1');
  }
}

app.post('/label-admin/add', isUserAuthenticated, (req, res) => handleLabelSave(req, res, (req.session && req.session.isAdmin) ? '/label-admin' : '/label-user'));
app.post('/label-admin/edit/:id', isUserAuthenticated, (req, res) => { req.body.id = req.params.id; return handleLabelSave(req, res, (req.session && req.session.isAdmin) ? '/label-admin' : '/label-user'); });
app.post('/label-user/add', isUserAuthenticated, (req, res) => handleLabelSave(req, res, '/label-user'));
app.post('/label-user/edit/:id', isUserAuthenticated, (req, res) => { req.body.id = req.params.id; return handleLabelSave(req, res, '/label-user'); });

async function handleLabelDelete(req, res, forcedBaseUrl) {
  const role = (req.session && req.session.isAdmin) ? 'admin' : 'user';
  const baseUrl = forcedBaseUrl || (role === 'admin' ? '/label-admin' : '/label-user');
  try {
    const id = req.params.id;
    if (mongoose.Types.ObjectId.isValid(id)) await LabelPengiriman.findByIdAndDelete(id);
    return res.redirect(baseUrl + '?hapus=1');
  } catch (err) {
    console.error('Gagal hapus label:', err);
    return res.redirect(baseUrl + '?gagal=1');
  }
}
app.post('/label-admin/delete/:id', isUserAuthenticated, (req, res) => handleLabelDelete(req, res, (req.session && req.session.isAdmin) ? '/label-admin' : '/label-user'));
app.post('/label-user/delete/:id', isUserAuthenticated, (req, res) => handleLabelDelete(req, res, '/label-user'));

app.get('/label/print/:id', isUserAuthenticated, async (req, res) => {
  try {
    const item = await LabelPengiriman.findById(req.params.id).lean();
    if (!item) return res.status(404).send('Label tidak ditemukan.');
    res.render('label-print', { item, pageTitle: 'Cetak Label - ' + (item.penerima || '') });
  } catch (err) {
    console.error('Error print label:', err);
    res.status(500).send('Gagal memuat label.');
  }
});

  }
};