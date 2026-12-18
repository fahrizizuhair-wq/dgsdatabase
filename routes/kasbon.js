// ============================================================
//  ROUTE: kasbon
//  Dipindahkan dari server.js ke folder routes/.
//  ctx = dependency bersama dari server.js (akses lazy).
// ============================================================
module.exports = function (ctx) {
  with (ctx) {
app.get('/kasbon-admin', isAdminAuthenticated, async (req, res) => {
  try { await renderKasbon(req, res, 'admin'); }
  catch (err) { console.error('Gagal memuat kasbon admin:', err); res.status(500).send('Gagal memuat kasbon: ' + err.message); }
});

app.get('/kasbon-user', isUserAuthenticated, async (req, res) => {
  try { await renderKasbon(req, res, 'user'); }
  catch (err) { console.error('Gagal memuat kasbon user:', err); res.status(500).send('Gagal memuat kasbon: ' + err.message); }
});

app.post('/kasbon-admin/save', isUserAuthenticated, (req, res) => handleKasbonSave(req, res, (req.session && req.session.isAdmin) ? '/kasbon-admin' : '/kasbon-user'));

app.post('/kasbon-user/save', isUserAuthenticated, (req, res) => handleKasbonSave(req, res, '/kasbon-user'));

app.post('/kasbon-admin/delete/:id', isUserAuthenticated, (req, res) => handleKasbonDelete(req, res, (req.session && req.session.isAdmin) ? '/kasbon-admin' : '/kasbon-user'));

app.post('/kasbon-user/delete/:id', isUserAuthenticated, (req, res) => handleKasbonDelete(req, res, '/kasbon-user'));
  }
};
