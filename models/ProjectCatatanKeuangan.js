const mongoose = require('mongoose');

const projectCatatanKeuanganSchema = new mongoose.Schema(
  {
    namaProject: { type: String, required: true, trim: true },
    diinputOleh: { type: String, default: '' },
    // Budget per kategori pengeluaran, contoh: { "Bensin": 500000, "Tol": 200000 }
    budgetKategori: { type: Map, of: Number, default: {} },
  },
  { timestamps: true, collection: 'project_catatan_keuangan' },
);

module.exports =
  mongoose.models.ProjectCatatanKeuangan ||
  mongoose.model('ProjectCatatanKeuangan', projectCatatanKeuanganSchema);
