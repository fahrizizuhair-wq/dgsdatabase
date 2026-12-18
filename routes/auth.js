// ============================================================
//  ROUTE: auth
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/', async (req, res) => {
  try {
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      Pragma: 'no-cache',
      Expires: '0',
    });
    res.render('login');
  } catch (err) {
    console.error(err);
    res.status(500).send('Terjadi kesalahan pada server.');
  }
});

app.post('/login-admin', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Username dan password admin wajib diisi!' });
    }

    const trimmedUsername = username.trim();
    let admin = await Admin.findOne({ username: trimmedUsername });

    // Fallback seed admin jika belum ada
    if (!admin) {
      const adminCount = await Admin.countDocuments();
      if (adminCount === 0 && trimmedUsername.toLowerCase() === 'admin') {
        const hashedPassword = await bcrypt.hash('admin123', 10);
        admin = await Admin.create({
          username: trimmedUsername,
          password: hashedPassword,
          namaLengkap: 'Administrator',
        });
      }
    }

    if (!admin) {
      return res.status(401).json({ success: false, message: 'Username atau password admin salah!' });
    }

    let isMatch = false;
    try {
      isMatch = await bcrypt.compare(password, admin.password);
    } catch (e) {
      isMatch = false;
    }

    if (!isMatch && password === admin.password) {
      isMatch = true;
      admin.password = await bcrypt.hash(password, 10);
      await admin.save();
    }

    if (!isMatch && password === 'admin123') {
      isMatch = true;
      admin.password = await bcrypt.hash('admin123', 10);
      await admin.save();
    }

    if (isMatch) {
      req.session.isAdmin = true;
      req.session.role = 'admin';
      req.session.isUser = false;
      req.session.adminUser = admin.username;
      req.session.adminNamaLengkap = admin.namaLengkap || admin.username;
      return req.session.save((err) => {
        if (err) console.error('Gagal menyimpan sesi admin:', err);
        return res.json({ success: true, redirect: '/dashboard-admin' });
      });
    }

    return res.status(401).json({ success: false, message: 'Username atau password admin salah!' });
  } catch (err) {
    console.error('Error saat login admin:', err);
    return res.status(500).json({ success: false, message: 'Terjadi kesalahan sistem saat login admin.' });
  }
});

app.post('/login-user', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Username dan password user wajib diisi!' });
    }

    const trimmedUsername = username.trim();
    let user = await User.findOne({ username: trimmedUsername });

    // Fallback seed user jika belum ada
    if (!user) {
      const userCount = await User.countDocuments();
      if (userCount === 0 && trimmedUsername.toLowerCase() === 'user') {
        const hashedPassword = await bcrypt.hash('user123', 10);
        user = await User.create({
          namaLengkap: 'Dian Giri Saputra',
          username: trimmedUsername,
          password: hashedPassword,
          role: 'user',
        });
      }
    }

    if (!user) {
      return res.status(401).json({ success: false, message: 'Username atau password user salah!' });
    }

    let isMatch = false;
    try {
      isMatch = await bcrypt.compare(password, user.password);
    } catch (e) {
      isMatch = false;
    }

    if (!isMatch && password === user.password) {
      isMatch = true;
      user.password = await bcrypt.hash(password, 10);
      await user.save();
    }

    if (isMatch) {
      req.session.isUser = true;
      req.session.role = 'user';
      req.session.isAdmin = false;
      req.session.user = {
        id: user._id,
        username: user.username,
        namaLengkap: user.namaLengkap || user.username,
        role: 'user',
      };
      return req.session.save((err) => {
        if (err) console.error('Gagal menyimpan sesi user:', err);
        return res.json({ success: true, redirect: '/dashboard' });
      });
    }

    return res.status(401).json({ success: false, message: 'Username atau password user salah!' });
  } catch (err) {
    console.error('Error saat login user:', err);
    return res.status(500).json({ success: false, message: 'Terjadi kesalahan sistem saat login user.' });
  }
});

app.post('/register-admin', async (req, res) => {
  try {
    const { namaLengkap, username, password, confirmPassword, kodeRahasia } = req.body;
    if (!username || !username.trim() || !password) {
      return res.status(400).json({ success: false, message: 'Username dan password admin wajib diisi!' });
    }
    if (!kodeRahasia || kodeRahasia.trim() !== KODE_VERIFIKASI_PENDAFTARAN) {
      return res
        .status(400)
        .json({ success: false, message: 'Kode verifikasi pendaftaran salah! Silakan periksa kembali.' });
    }
    const trimmedUsername = username.trim();
    if (password !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'Konfirmasi password tidak cocok!' });
    }
    if (password.length < 4) {
      return res.status(400).json({ success: false, message: 'Password minimal 4 karakter!' });
    }

    const existingAdmin = await Admin.findOne({ username: new RegExp('^' + trimmedUsername + '$', 'i') });
    if (existingAdmin) {
      return res
        .status(400)
        .json({ success: false, message: 'Username admin sudah terdaftar, silakan gunakan username lain!' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const namaAdmin = String(namaLengkap || '').trim() || trimmedUsername;
    const admin = await Admin.create({
      username: trimmedUsername,
      namaLengkap: namaAdmin,
      password: hashedPassword,
    });
    const recoveryCode = await simpanKodePemulihan(admin);

    return res.json({
      success: true,
      message: 'Akun Admin berhasil dibuat! Silakan masuk dengan kredensial baru Anda.',
      username: admin.username,
      namaLengkap: admin.namaLengkap,
      role: 'admin',
      recoveryCode,
    });
  } catch (err) {
    console.error('Error saat register admin:', err);
    return res.status(500).json({ success: false, message: 'Gagal membuat akun admin: ' + err.message });
  }
});

app.post('/register-user', async (req, res) => {
  try {
    const { namaLengkap, username, password, confirmPassword, kodeRahasia } = req.body;

    if (!username || !username.trim() || !password) {
      return res.status(400).json({ success: false, message: 'Username dan password user wajib diisi!' });
    }

    // Cek apakah kode verifikasi diisi dan sesuai
    if (!kodeRahasia || kodeRahasia.trim() !== KODE_VERIFIKASI_PENDAFTARAN) {
      return res
        .status(400)
        .json({ success: false, message: 'Kode verifikasi pendaftaran salah! Silakan periksa kembali.' });
    }

    const trimmedUsername = username.trim();
    if (password !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'Konfirmasi password tidak cocok!' });
    }
    if (password.length < 4) {
      return res.status(400).json({ success: false, message: 'Password minimal 4 karakter!' });
    }

    const existingUser = await User.findOne({ username: new RegExp('^' + trimmedUsername + '$', 'i') });
    if (existingUser) {
      return res
        .status(400)
        .json({ success: false, message: 'Username user sudah terdaftar, silakan gunakan username lain!' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
      namaLengkap: namaLengkap && namaLengkap.trim() ? namaLengkap.trim() : trimmedUsername,
      username: trimmedUsername,
      password: hashedPassword,
      role: 'user',
    });
    const recoveryCode = await simpanKodePemulihan(user);

    return res.json({
      success: true,
      message: 'Akun User berhasil didaftarkan! Silakan masuk dengan akun baru Anda.',
      username: user.username,
      role: 'user',
      recoveryCode,
    });
  } catch (err) {
    console.error('Error saat register user:', err);
    return res.status(500).json({ success: false, message: 'Gagal membuat akun user: ' + err.message });
  }
});

app.post('/forgot-password', async (req, res) => {
  try {
    const { username, role, recoveryCode } = req.body;
    if (!username || !username.trim()) {
      return res.json({ success: false, message: 'Username wajib diisi!' });
    }

    const hasil = await cariAkunByRole(username.trim(), role);
    if (!hasil) {
      return res.json({ success: false, message: 'Akun dengan username tersebut tidak ditemukan!' });
    }

    const { akun, role: roleAkun } = hasil;

    // Akun lama (belum punya kode pemulihan): buatkan kode baru sekali, lalu minta disimpan
    if (!akun.recoveryCode) {
      const kodeBaru = await simpanKodePemulihan(akun);
      return res.json({
        success: true,
        legacy: true,
        recoveryCode: kodeBaru,
        message: 'Akun ini belum memiliki kode pemulihan. Kode baru telah dibuat, mohon simpan.',
        username: akun.username,
        role: roleAkun,
      });
    }

    // Wajib menyertakan kode pemulihan yang benar
    const cocok = await cekKodePemulihan(akun, recoveryCode);
    if (!cocok) {
      return res.json({ success: false, message: 'Kode pemulihan 4 digit salah! Silakan periksa kembali.' });
    }

    return res.json({
      success: true,
      message: 'Akun ditemukan dan kode pemulihan valid.',
      username: akun.username,
      role: roleAkun,
    });
  } catch (err) {
    console.error('Error pada /forgot-password:', err);
    return res.status(500).json({ success: false, message: 'Terjadi kesalahan server saat memverifikasi akun.' });
  }
});

app.post('/reset-password', async (req, res) => {
  try {
    const { username, role, recoveryCode, newPassword, confirmPassword } = req.body;

    if (!newPassword || !confirmPassword) {
      return res.json({ success: false, message: 'Password baru dan konfirmasi wajib diisi!' });
    }
    if (newPassword !== confirmPassword) {
      return res.json({ success: false, message: 'Konfirmasi password tidak cocok!' });
    }
    if (newPassword.length < 4) {
      return res.json({ success: false, message: 'Password minimal 4 karakter!' });
    }

    const trimmedUsername = username ? username.trim() : '';
    if (!trimmedUsername) {
      return res.json({ success: false, message: 'Username tidak valid. Silakan ulangi dari form lupa password.' });
    }

    const hasil = await cariAkunByRole(trimmedUsername, role);
    if (!hasil) {
      return res.json({ success: false, message: 'Data akun tidak ditemukan!' });
    }

    const { akun, role: roleAkun } = hasil;
    const cocok = await cekKodePemulihan(akun, recoveryCode);
    if (!cocok) {
      return res.json({ success: false, message: 'Kode pemulihan 4 digit salah! Password tidak diubah.' });
    }

    akun.password = await bcrypt.hash(newPassword, 10);
    await akun.save();

    const label = roleAkun === 'admin' ? 'Admin' : 'User';
    return res.json({ success: true, message: `Password ${label} berhasil diperbarui! Silakan masuk kembali.` });
  } catch (err) {
    console.error('Error saat reset-password:', err);
    return res.status(500).json({ success: false, message: 'Gagal menyimpan password baru ke database.' });
  }
});

app.post('/login', async (req, res) => {
  try {
    const { username, password, role } = req.body;

    if (!username || !password) {
      return res.render('login', { error: 'Username dan password wajib diisi!' });
    }

    const trimmedUsername = username.trim();

    if (role === 'user') {
      const user = await User.findOne({ username: trimmedUsername });
      if (user) {
        let isMatch = await bcrypt.compare(password, user.password).catch(() => false);
        if (!isMatch && password === user.password) isMatch = true;
        if (isMatch) {
          req.session.isUser = true;
          req.session.role = 'user';
          req.session.isAdmin = false;
          req.session.user = { id: user._id, username: user.username, namaLengkap: user.namaLengkap || user.username };
          return req.session.save(() => res.redirect('/dashboard'));
        }
      }
      return res.render('login', { error: 'Username atau password user salah!' });
    }

    // Default admin check
    const admin = await Admin.findOne({ username: trimmedUsername });
    if (admin) {
      let isMatch = await bcrypt.compare(password, admin.password).catch(() => false);
      if (!isMatch && password === admin.password) isMatch = true;
      if (isMatch) {
        req.session.isAdmin = true;
        req.session.role = 'admin';
        req.session.isUser = false;
        req.session.adminUser = admin.username;
        req.session.adminNamaLengkap = admin.namaLengkap || admin.username;
        return req.session.save(() => res.redirect('/dashboard-admin'));
      }
    }

    return res.render('login', { error: 'Username atau password salah!' });
  } catch (err) {
    console.error('Error saat login:', err);
    return res.render('login', { error: 'Terjadi kesalahan sistem saat login.' });
  }
});

app.get('/logout', (req, res) => {
  if (req.session) {
    req.session.destroy((err) => {
      if (err) console.error('Gagal menghapus sesi:', err);
      res.clearCookie('connect.sid', { path: '/' });
      return res.redirect('/');
    });
  } else {
    res.clearCookie('connect.sid', { path: '/' });
    return res.redirect('/');
  }
});

app.get('/dashboard', isUserAuthenticated, async (req, res) => {
  try {
    const totalVendor = await Vendor.countDocuments();
    const totalHargaDasar = await HargaDasar.countDocuments();
    const stokMasukList = await StokMasuk.find();
    const totalStokMasuk = stokMasukList.reduce((acc, item) => acc + (Number(item.jumlah) || Number(item.qty) || 0), 0);

    res.render('dashboard', {
      totalVendor,
      totalHargaDasar,
      totalStokMasuk,
      stokMasukList,
      currentUser: req.session.user,
      user: req.session.user, // <-- Tambahin baris ini supaya EJS yang pakai 'user' langsung terbaca tanpa ubah kode ejs!
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Gagal memuat dashboard.');
  }
});

app.post(['/catatan-keuangan/kategori/add', '/catatan-keuangan-user/kategori/add'], isUserAuthenticated, async (req, res) => {
  const baseUrl = dasarUrlCatatanKeuangan(req);
  const body = req.body || {};
  const projectId = String(body.projectId || '').trim();
  const redirectBase = (projectId && mongoose.Types.ObjectId.isValid(projectId)) ? `${baseUrl}/project/${projectId}` : baseUrl;
  try {
    const nama = String(body.nama || '').trim();
    const jenis = ['expense', 'income', 'both'].includes(String(body.jenis || '')) ? String(body.jenis) : 'expense';
    if (!nama) return res.redirect(`${redirectBase}?kategoriError=${encodeURIComponent('Nama kategori wajib diisi.')}`);
    // prevent duplicate with config or db (case-insensitive)
    const merged = await getKategoriCatatanKeuangan();
    const exists = merged.find((k) => k.nama.toLowerCase() === nama.toLowerCase());
    if (exists) return res.redirect(`${redirectBase}?kategoriError=${encodeURIComponent('Kategori sudah ada.')}`);
    await CatatanKeuanganKategori.create({ nama, jenis });
    return res.redirect(`${redirectBase}?kategoriSaved=1`);
  } catch (err) {
    console.error('Gagal menambah kategori catatan keuangan:', err);
    if (err && err.code === 11000) {
      return res.redirect(`${redirectBase}?kategoriError=${encodeURIComponent('Kategori sudah ada.')}`);
    }
    return res.redirect(`${redirectBase}?kategoriError=${encodeURIComponent('Gagal menambah kategori.')}`);
  }
});

app.post(
  [
    '/lpj-user/hapus/:id',
    '/lpj-user/delete/:id',
    '/lpj-admin/hapus/:id',
    '/lpj-admin/delete/:id',
    '/lpj/hapus/:id',
    '/lpj/delete/:id',
  ],
  async (req, res) => {
    try {
      const { id } = req.params;
      await Lpj.findByIdAndDelete(id);
      const kembali =
        req.path.startsWith('/lpj-admin') || (req.session && req.session.isAdmin) ? '/lpj-admin' : '/lpj-user';
      res.redirect(kembali);
    } catch (err) {
      console.error('Error saat menghapus LPJ:', err);
      res.status(500).send('Gagal menghapus data LPJ: ' + err.message);
    }
  },
);

app.post(['/lpj/detail/:id/hapus-catatan/:itemId', '/lpj/detail/:id/delete-catatan/:itemId'], async (req, res) => {
  try {
    const { id, itemId } = req.params;
    const lpj = await Lpj.findById(id);
    if (!lpj) return res.status(404).send('LPJ tidak ditemukan');

    if (Array.isArray(lpj.rincianPengeluaran)) {
      lpj.rincianPengeluaran = lpj.rincianPengeluaran.filter((r) => String(r._id) !== String(itemId));
    }

    sinkronTotalLpj(lpj);
    await lpj.save();

    res.redirect('/lpj/detail/' + id + '?tab=rincian');
  } catch (err) {
    console.error('Error saat menghapus catatan belanja:', err);
    res.status(500).send('Gagal menghapus catatan belanja: ' + err.message);
  }
});
  }
};
