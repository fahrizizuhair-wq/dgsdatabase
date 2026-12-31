const mongoose = require('mongoose');

const materiApprovalSchema = new mongoose.Schema(
  {
    nomorPengajuan: { type: String, default: '', trim: true },
    tanggalPengajuan: { type: Date, default: Date.now },
    pemohon: { type: String, default: '', trim: true },
    unitKerja: { type: String, required: true, trim: true },
    vendor: { type: String, default: '', trim: true },
    kategori: { type: String, default: '', trim: true },
    namaMaterial: { type: String, default: '', trim: true },
    deskripsi: { type: String, default: '', trim: true },
    totalNominal: { type: Number, default: 0 },
    urgensi: {
      type: String,
      enum: ['Rendah', 'Normal', 'Sedang', 'Tinggi', 'High', 'Kritis', 'Critical'],
      default: 'Normal',
    },
    statusApproval: {
      type: String,
      enum: ['Draft', 'Menunggu', 'Menunggu Persetujuan', 'Sedang Ditinjau', 'Disetujui', 'Ditolak', 'Direvisi'],
      default: 'Menunggu',
    },
    catatan: { type: String, default: '' },
    catatanRevisi: { type: String, default: '' },
    diinputOleh: { type: String, default: '' },
    fileUrl: { type: String, default: '' },
    fileName: { type: String, default: '' },
    foto: [{ url: { type: String, default: '' }, name: { type: String, default: '' } }],
    items: [
      {
        no: Number,
        diskripsi: { type: String, default: '' },
        jumlah: { type: Number, default: 1 },
        satuan: { type: String, default: 'Pcs' },
        hargaSatuan: { type: Number, default: 0 },
        subtotal: { type: Number, default: 0 },
      },
    ],
  },
  { timestamps: true },
);

module.exports = mongoose.models.MateriApproval || mongoose.model('MateriApproval', materiApprovalSchema);
