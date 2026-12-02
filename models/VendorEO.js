const mongoose = require('mongoose');

const VendorEOSchema = new mongoose.Schema(
  {
    idVendor: { type: String, default: '' },
    namaVendor: { type: String, default: '' },
    kategori: { type: String, default: '' },
    deskripsi: { type: String, default: '' },
    daerah: { type: String, default: '' },
    kota: { type: String, default: '' },
    alamat: { type: String, default: '' },
    kontak: { type: String, default: '' },
    sosialMedia: { type: String, default: '' },
    website: { type: String, default: '' },
    katalog: { type: String, default: '' },
    status: { type: String, default: 'Aktif' },
    diinputOleh: { type: String, default: '' },
    foto: mongoose.Schema.Types.Mixed,
  },
  {
    timestamps: true,
    collection: 'vendor_eo',
  },
);

module.exports = mongoose.model('VendorEO', VendorEOSchema);
