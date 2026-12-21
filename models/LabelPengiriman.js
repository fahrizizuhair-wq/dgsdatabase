const mongoose = require('mongoose');

const labelPengirimanSchema = new mongoose.Schema({
  noLabel: { type: String, default: '' },
  tanggal: { type: Date, default: Date.now },
  namaPT: { type: String, default: 'PT. DIAN GIRI SAPUTRA' },
  penerima: { type: String, required: true },
  noTelepon: { type: String, default: '' },
  alamat: { type: String, default: '' },
  namaProject: { type: String, default: '' },
  deskripsi: { type: String, default: '' },
  pengirim: { type: String, default: '' },
  diinputOleh: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('LabelPengiriman', labelPengirimanSchema);