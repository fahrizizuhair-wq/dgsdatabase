const mongoose = require('mongoose');

const terminSchema = new mongoose.Schema({
  label: { type: String, default: '' },
  persen: { type: Number, default: 0 },
  nominal: { type: Number, default: 0 },
  statusBayar: { type: String, default: '' },
  isSelected: { type: Boolean, default: false },
}, { _id: false });

const approvalSchema = new mongoose.Schema({
  approved: { type: Boolean, default: false },
  date: { type: String, default: '' },
  signer: { type: String, default: '' },
}, { _id: false });

const kasbonSchema = new mongoose.Schema({
  noReg: { type: String, default: '' },
  orderNo: { type: String, default: '' },
  tanggal: { type: String, default: '' },
  kota: { type: String, default: 'Jakarta' },
  judulPekerjaan: { type: String, default: '' },
  statusProyek: { type: String, default: '' },
  deskripsiUtama: { type: String, default: '' },
  totalRAB: { type: Number, default: 0 },
  termins: { type: [terminSchema], default: [] },
  bank: { type: String, default: '' },
  atasNama: { type: String, default: '' },
  noRek: { type: String, default: '' },
  noteTransfer: { type: String, default: '' },
  kodeAdr: { type: String, default: 'ADR' },
  approvals: {
    penerima: { type: approvalSchema, default: () => ({}) },
    kasir: { type: approvalSchema, default: () => ({}) },
    direktur: { type: approvalSchema, default: () => ({}) },
    dirut: { type: approvalSchema, default: () => ({}) },
  },
  diinputOleh: { type: String, default: '' },
}, { timestamps: true, collection: 'kasbon' });

module.exports = mongoose.models.Kasbon || mongoose.model('Kasbon', kasbonSchema);
