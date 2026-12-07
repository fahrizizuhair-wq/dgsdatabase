const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  nama: { type: String, required: true, trim: true },
  jenis: { type: String, enum: ['expense', 'income', 'both'], default: 'expense' },
}, { timestamps: true, collection: 'catatan_keuangan_kategori' });

schema.index({ nama: 1, jenis: 1 }, { unique: true });

module.exports = mongoose.models.CatatanKeuanganKategori || mongoose.model('CatatanKeuanganKategori', schema);
