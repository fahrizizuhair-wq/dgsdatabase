const path = require('path');
const ExcelJS = require('exceljs');

const TEMPLATE_PATH = path.join(__dirname, '..', 'templates', 'lpj-template.xlsx');
const TEMPLATE_SHEET = 'LPJ Produksi';

// ============================================================
//  FORMAT & GAYA (mengikuti template LPJ)
// ============================================================
const RUPIAH = '_-[$Rp-421]* #,##0_-;_-[$Rp-421]* -#,##0_-;_-[$Rp-421]* "-"??_-;_-@';
const RUPIAH_HEADER = '"Rp"#,##0.00';
const DATE_FMT = 'd" "mmm" "yyyy';
const QTY_FMT = '#,##0';

const THIN = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER_BOX = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const BORDER_NONE = {};

const FONT = { name: 'Calibri', size: 12, color: { theme: 1 } };
const FONT_BOLD = { name: 'Calibri', size: 12, bold: true, color: { theme: 1 } };
const FONT_TITLE = { name: 'Calibri', size: 14, bold: true, color: { theme: 1 } };
const FONT_SECTION = { name: 'Calibri', size: 14, bold: false, color: { theme: 1 } };

const FILL_NONE = { type: 'pattern', pattern: 'none' };
const FILL_GROUP = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00FFFF' } };
const FILL_YELLOW = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
const FILL_CREAM = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };

const ALIGN_CENTER = { horizontal: 'center', vertical: 'middle', wrapText: true };
const ALIGN_LEFT = { horizontal: 'left', vertical: 'middle', wrapText: true };
const ALIGN_RIGHT = { horizontal: 'right', vertical: 'middle', wrapText: true };

const COLUMN_WIDTHS = [8.63, 21.5, 42.63, 11.88, 16.88, 15.88, 46.75];

const clone = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));

function styleCell(cell, opts = {}) {
  cell.font = clone(opts.font || FONT);
  cell.fill = clone(opts.fill || FILL_NONE);
  cell.border = clone(opts.border || BORDER_BOX);
  cell.alignment = clone(opts.align || ALIGN_LEFT);
  cell.numFmt = opts.numFmt || 'General';
}

function writeCell(ws, row, col, value, opts = {}) {
  const cell = ws.getCell(row, col);
  cell.value = value;
  styleCell(cell, opts);
  return cell;
}

function writeMerged(ws, row1, col1, row2, col2, value, opts = {}) {
  ws.mergeCells(row1, col1, row2, col2);
  for (let r = row1; r <= row2; r += 1) {
    for (let c = col1; c <= col2; c += 1) {
      styleCell(ws.getCell(r, c), opts);
    }
  }
  ws.getCell(row1, col1).value = value;
}

// ============================================================
//  AUTO-FIT: lebar kolom & tinggi baris mengikuti isi tulisan
// ============================================================
// Batas lebar kolom A-G. Minimum = lebar template (agar posisi logo tetap rapi),
// maksimum = batas melebar; lebih dari itu teks turun ke bawah dan baris meninggi.
const MAX_WIDTHS = [10, 34, 60, 16, 24, 24, 60];

// Perkiraan lebar teks dalam pixel (Calibri). ExcelJS tidak bisa mengukur teks asli.
function lebarTeks(text, font = {}) {
  let px = 0;
  for (const ch of text) {
    if (/[ilIj.,:;'|! ()\[\]]/.test(ch)) px += 4.5;
    else if (/[mwMW@%]/.test(ch)) px += 13;
    else if (/[A-Z]/.test(ch)) px += 10;
    else px += 8.2;
  }
  return px * ((font.size || 12) / 12) * (font.bold ? 1.06 : 1);
}

// Teks sebagaimana akan tampil di Excel
function teksTampil(cell) {
  let value = cell.value;
  if (value && typeof value === 'object' && !(value instanceof Date)) value = value.result;
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return '00 Agu 0000';
  if (typeof value === 'number') {
    const angka = Math.round(value).toLocaleString('id-ID');
    return String(cell.numFmt || '').includes('Rp') ? `Rp  ${angka}  ` : angka;
  }
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return String(value);
}

// Meniru word wrap Excel: hitung jumlah baris teks pada lebar tertentu
function hitungBaris(text, font, lebarPx) {
  let total = 0;
  text.split(/\r?\n/).forEach((paragraf) => {
    let baris = 1;
    let terpakai = 0;
    paragraf.split(/(\s+)/).forEach((kata) => {
      const w = lebarTeks(kata, font);
      if (terpakai + w <= lebarPx) {
        terpakai += w;
      } else if (!kata.trim()) {
        terpakai = lebarPx; // spasi di ujung baris
      } else {
        if (terpakai > 0) baris += 1;
        // kata yang lebih panjang dari kolom akan terpotong ke baris berikutnya
        baris += Math.ceil(w / lebarPx) - 1;
        terpakai = w % lebarPx || lebarPx;
      }
    });
    total += baris;
  });
  return total;
}

function autoFit(ws) {
  // Kumpulkan sel (termasuk rentang merge-nya)
  const area = new Map();
  ws.eachRow({ includeEmpty: true }, (row, r) => {
    row.eachCell({ includeEmpty: true }, (cell, c) => {
      const master = cell.isMerged ? cell.master : cell;
      const item = area.get(master.address) || { cell: master, r1: r, r2: r, c1: c, c2: c };
      item.r2 = Math.max(item.r2, r);
      item.c2 = Math.max(item.c2, c);
      area.set(master.address, item);
    });
  });
  const daftar = [...area.values()];

  // 1. Lebar kolom (dari sel yang tidak digabung ke samping)
  COLUMN_WIDTHS.forEach((minimum, index) => {
    let lebar = minimum;
    daftar.forEach(({ cell, c1, c2 }) => {
      if (c1 !== index + 1 || c2 !== c1) return;
      const terpanjang = Math.max(...teksTampil(cell).split(/\r?\n/).map((t) => lebarTeks(t, cell.font)));
      let perlu = Math.ceil((terpanjang + 14) / 7);
      // Angka & tanggal tidak boleh terpotong (####), jadi tidak dibatasi maksimum
      const nilai = cell.value && cell.value.result !== undefined ? cell.value.result : cell.value;
      const angka = typeof nilai === 'number' || nilai instanceof Date;
      if (!angka) perlu = Math.min(perlu, MAX_WIDTHS[index]);
      lebar = Math.max(lebar, perlu);
    });
    ws.getColumn(index + 1).width = lebar;
  });

  // 2. Tinggi baris (sel gabungan memakai total lebar kolomnya)
  const tinggi = new Map();
  for (let r = 1; r <= ws.rowCount; r += 1) tinggi.set(r, r >= 2 && r <= 4 ? 30 : 19.5); // baris 2-4: ruang untuk logo

  // Sel satu baris diproses dulu, baru sel gabungan vertikal (mis. judul)
  daftar.sort((a, b) => a.r2 - a.r1 - (b.r2 - b.r1));
  daftar.forEach(({ cell, r1, r2, c1, c2 }) => {
    const text = teksTampil(cell);
    if (!text) return;
    let lebarPx = -10; // padding dalam sel
    for (let c = c1; c <= c2; c += 1) lebarPx += ws.getColumn(c).width * 7 + 5;
    const size = (cell.font && cell.font.size) || 12;
    const perlu = hitungBaris(text, cell.font, lebarPx) * size * 1.35 + 4;

    let tersedia = 0;
    for (let r = r1; r <= r2; r += 1) tersedia += tinggi.get(r);
    if (perlu > tersedia) {
      const tambahan = (perlu - tersedia) / (r2 - r1 + 1);
      for (let r = r1; r <= r2; r += 1) tinggi.set(r, tinggi.get(r) + tambahan);
    }
  });

  tinggi.forEach((height, r) => {
    ws.getRow(r).height = Math.min(409, height); // 409 = batas maksimum Excel
  });
}

function toDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

function formatTanggal(value) {
  const date = toDate(value);
  if (!date) return '-';
  return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ============================================================
//  PENGELOMPOKAN DATA
// ============================================================
function normalisasiKategori(kategori) {
  return /operasional|oprasional/i.test(String(kategori || '')) ? 'operasional' : 'produksi';
}

function normalisasiTeks(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// DP dan pelunasan dianggap satu pengeluaran bila keterangannya sama
// (dalam kategori yang sama). Bila keterangan kosong, uraian dipakai sebagai fallback.
function kunciPengeluaran(row) {
  const keterangan = normalisasiTeks(row.keterangan);
  const fallback = normalisasiTeks(row.namaDasar) || 'tanpa-keterangan';
  return `${normalisasiKategori(row.kategori)}|${keterangan || fallback}`;
}

function bersihkanNamaRekap(value) {
  return String(value || '')
    .replace(/^\s*(?:dp\s*\d+\s*%\s*|dp\s+|pelunasan\s+)/i, '')
    .trim() || 'Tanpa uraian';
}

// Menaruh pasangan DP/Lunas bersebelahan tanpa mengubah urutan grup pengeluaran.
function rapikanPasangan(rows) {
  const indeksPertama = new Map();
  const buckets = new Map();

  rows.forEach((row, index) => {
    if (!indeksPertama.has(row.kunciPasangan)) indeksPertama.set(row.kunciPasangan, index);
    if (!buckets.has(row.kunciPasangan)) buckets.set(row.kunciPasangan, []);
    buckets.get(row.kunciPasangan).push(row);
  });

  const hasil = [];
  Array.from(indeksPertama.entries())
    .sort((a, b) => a[1] - b[1])
    .forEach(([kunci]) => {
      const grup = buckets.get(kunci) || [];
      grup
        .slice()
        .sort((a, b) => {
          if (a.jenis === b.jenis) return 0;
          return a.jenis === 'DP' ? -1 : 1;
        })
        .forEach((row) => hasil.push(row));
    });

  return hasil;
}

function siapkanData(lpj) {
  const pencairan = (Array.isArray(lpj.riwayatPencairan) ? lpj.riwayatPencairan : [])
    .map((row) => ({
      tanggal: toDate(row.tanggal),
      nominal: Number(row.nominal) || 0,
      keterangan: String(row.keterangan || '').trim(),
    }))
    .sort((a, b) => (a.tanggal ? a.tanggal.getTime() : 0) - (b.tanggal ? b.tanggal.getTime() : 0));

  const rincianMentah = (Array.isArray(lpj.rincianPengeluaran) ? lpj.rincianPengeluaran : [])
    .map((row) => {
      const qty = Number(row.qty) || 0;
      const harga = Number(row.hargaSatuan) || 0;
      const nominal = Number(row.nominal) || qty * harga;
      const jenisMentah = row.jenisPembayaran;
      const jenis = String(jenisMentah || '').toUpperCase() === 'DP' ? 'DP' : 'Lunas';
      const namaDasar = String(row.namaItem || '').trim() || 'Tanpa uraian';
      const kategori = String(row.kategoriPengeluaran || '').trim();
      const keterangan = String(row.keterangan || '').trim();
      return {
        tanggal: toDate(row.tanggal),
        kategori,
        namaItem: jenisMentah ? `${namaDasar} (${jenis})` : namaDasar,
        namaDasar,
        kunciPasangan: kunciPengeluaran({ kategori, keterangan, namaDasar }),
        jenis,
        keterangan,
        qty,
        hargaSatuan: harga,
        nominal,
      };
    })
    .sort((a, b) => (a.tanggal ? a.tanggal.getTime() : 0) - (b.tanggal ? b.tanggal.getTime() : 0));

  const rincianUrut = rapikanPasangan(rincianMentah);

  // DP yang belum punya pasangan Lunas (keterangan sama) tetap disiapkan
  // sebagai baris kosong di export, supaya bentuk tabelnya konsisten.
  const kunciSudahLunas = new Set(
    rincianUrut.filter((row) => row.jenis === 'Lunas').map((row) => row.kunciPasangan),
  );
  const rincian = [];
  rincianUrut.forEach((row) => {
    rincian.push(row);
    if (row.jenis === 'DP' && !kunciSudahLunas.has(row.kunciPasangan)) {
      rincian.push({
        ...row,
        placeholder: true,
        tanggal: null,
        namaItem: '',
        kunciPasangan: '',
        keterangan: '',
        qty: 0,
        hargaSatuan: 0,
        nominal: 0,
      });
    }
  });

  const rincianAktual = rincian.filter((row) => !row.placeholder);
  const grupProduksi = rincian.filter((row) => normalisasiKategori(row.kategori) === 'produksi');
  const grupOperasional = rincian.filter((row) => normalisasiKategori(row.kategori) === 'operasional');

  const totalPencairan = pencairan.reduce((total, row) => total + row.nominal, 0) || Number(lpj.anggaranKasbon) || 0;
  const totalPengeluaran = rincianAktual.reduce((total, row) => total + row.nominal, 0);

  // Rekap barang untuk bagian bawah template HANYA mengambil biaya produksi.
  // Satu pasangan DP/Lunas hanya dihitung sekali qty-nya, nominalnya tetap dijumlah.
  const rekapMap = new Map();
  rincianAktual
    .filter((row) => normalisasiKategori(row.kategori) === 'produksi')
    .forEach((row) => {
    const kunci = row.kunciPasangan || `${normalisasiKategori(row.kategori)}|${normalisasiTeks(row.namaDasar)}`;
    if (!rekapMap.has(kunci)) {
      rekapMap.set(kunci, {
        namaItem: bersihkanNamaRekap(row.namaDasar),
        qty: row.qty,
        nominal: 0,
      });
    }
    const rekap = rekapMap.get(kunci);
    rekap.nominal += row.nominal;
    if (row.jenis === 'Lunas') rekap.namaItem = bersihkanNamaRekap(row.namaDasar);
  });
  const rekapBarang = Array.from(rekapMap.values());
  const totalRekap = rekapBarang.reduce((total, item) => total + item.nominal, 0);

  const notaVault = Array.isArray(lpj.vaultNota) ? lpj.vaultNota.filter((nota) => nota && nota.filePath).length : 0;
  const notaRincian = Array.isArray(lpj.rincianPengeluaran)
    ? lpj.rincianPengeluaran.filter((baris) => baris && baris.notaPath).length
    : 0;

  return {
    pencairan,
    grupProduksi,
    grupOperasional,
    totalPencairan,
    totalPengeluaran,
    rekapBarang,
    totalRekap,
    jumlahNota: notaVault + notaRincian,
  };
}

// ============================================================
//  PEMBUATAN WORKBOOK
// ============================================================
async function buildLpjWorkbook(lpj) {
  const template = new ExcelJS.Workbook();
  await template.xlsx.readFile(TEMPLATE_PATH);
  const source = template.getWorksheet(TEMPLATE_SHEET) || template.worksheets[0];

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'DGS Procurement';
  workbook.created = new Date();
  workbook.calcProperties.fullCalcOnLoad = true;

  const ws = workbook.addWorksheet('LPJ', {
    views: [{ showGridLines: false, zoomScale: 100 }],
  });

  ws.columns = COLUMN_WIDTHS.map((width) => ({ width }));
  Object.assign(ws.pageSetup, {
    paperSize: 9,
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: false,
    verticalCentered: false,
    showGridLines: false,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.2, header: 0, footer: 0 },
  });

  const data = siapkanData(lpj);
  const namaKegiatan = String(lpj.namaKegiatan || 'LPJ Pengadaan').trim();
  const judul = `Laporan Pertanggungjawaban (LPJ)\n${namaKegiatan}`;

  // ---------- JUDUL ----------
  writeMerged(ws, 2, 1, 4, 7, judul, {
    font: FONT_TITLE,
    fill: FILL_NONE,
    border: BORDER_NONE,
    align: ALIGN_CENTER,
  });

  let row = 6;

  // ---------- TABEL PENERIMAAN DANA ----------
  writeCell(ws, row, 1, 'No.', { font: FONT_BOLD, align: ALIGN_CENTER });
  writeCell(ws, row, 2, 'Tanggal', { font: FONT_BOLD, align: ALIGN_CENTER });
  writeCell(ws, row, 3, 'Uraian', { font: FONT_BOLD, align: ALIGN_CENTER });
  writeMerged(ws, row, 4, row, 6, '', { font: FONT_BOLD, align: ALIGN_CENTER });
  writeCell(ws, row, 7, 'Pencairan', { font: FONT_BOLD, align: ALIGN_CENTER, numFmt: RUPIAH_HEADER });
  row += 1;

  writeMerged(ws, row, 1, row, 7, 'Penerimaan Dana', { font: FONT_BOLD, align: ALIGN_CENTER });
  row += 1;

  const barisPencairanPertama = row;
  if (data.pencairan.length === 0) {
    writeCell(ws, row, 1, 1, { align: ALIGN_CENTER });
    writeCell(ws, row, 2, '-', { align: ALIGN_CENTER });
    writeCell(ws, row, 3, 'Belum ada pencairan dana', {});
    writeMerged(ws, row, 4, row, 6, String(lpj.kategori || ''), { align: ALIGN_CENTER });
    writeCell(ws, row, 7, 0, { align: ALIGN_RIGHT, numFmt: RUPIAH });
    row += 1;
  } else {
    data.pencairan.forEach((item, index) => {
      writeCell(ws, row, 1, index + 1, { align: ALIGN_CENTER });
      writeCell(ws, row, 2, item.tanggal, { align: ALIGN_CENTER, numFmt: DATE_FMT });
      writeCell(ws, row, 3, item.keterangan || `Pencairan ${formatTanggal(item.tanggal)}`, {});
      writeMerged(ws, row, 4, row, 6, String(lpj.kategori || ''), { align: ALIGN_CENTER });
      writeCell(ws, row, 7, item.nominal, { align: ALIGN_RIGHT, numFmt: RUPIAH });
      row += 1;
    });
  }
  const barisPencairanTerakhir = row - 1;

  // Total kasbon
  writeMerged(ws, row, 1, row, 6, 'Total Kasbon', { font: FONT_BOLD, align: ALIGN_CENTER });
  writeCell(
    ws,
    row,
    7,
    {
      formula: `SUM(G${barisPencairanPertama}:G${barisPencairanTerakhir})`,
      result: data.totalPencairan,
    },
    { font: FONT_BOLD, align: ALIGN_RIGHT, numFmt: RUPIAH },
  );
  const barisTotalKasbon = row;
  row += 1;

  // ---------- TABEL PENGELUARAN DANA ----------
  writeMerged(ws, row, 1, row, 7, 'Pengeluaran Dana', { font: FONT_BOLD, align: ALIGN_CENTER });
  row += 1;

  const barisHeaderPengeluaran = row;
  const barisHeaderPengeluaran2 = row + 1;
  writeMerged(ws, barisHeaderPengeluaran, 1, barisHeaderPengeluaran2, 1, 'No.', {
    font: FONT_BOLD,
    align: ALIGN_CENTER,
  });
  writeMerged(ws, barisHeaderPengeluaran, 2, barisHeaderPengeluaran2, 2, 'Tanggal', {
    font: FONT_BOLD,
    align: ALIGN_CENTER,
  });
  writeMerged(ws, barisHeaderPengeluaran, 3, barisHeaderPengeluaran2, 3, 'Uraian', {
    font: FONT_BOLD,
    align: ALIGN_CENTER,
  });
  writeMerged(ws, barisHeaderPengeluaran, 4, barisHeaderPengeluaran, 6, 'Pemakaian', {
    font: FONT_BOLD,
    align: ALIGN_CENTER,
    numFmt: RUPIAH_HEADER,
  });
  writeCell(ws, barisHeaderPengeluaran2, 4, 'Qty', {
    font: FONT_BOLD,
    align: ALIGN_CENTER,
    numFmt: QTY_FMT,
  });
  writeCell(ws, barisHeaderPengeluaran2, 5, 'Satuan', {
    font: FONT_BOLD,
    align: ALIGN_CENTER,
    numFmt: RUPIAH,
  });
  writeCell(ws, barisHeaderPengeluaran2, 6, 'Harga', {
    font: FONT_BOLD,
    align: ALIGN_CENTER,
    numFmt: RUPIAH,
  });
  writeMerged(ws, barisHeaderPengeluaran, 7, barisHeaderPengeluaran2, 7, 'Keterangan', {
    font: FONT_BOLD,
    align: ALIGN_CENTER,
  });
  row += 2;

  // Grup biaya: BIAYA PRODUKSI lalu BIAYA OPERASIONAL.
  // Penggabungan qty/satuan hanya boleh pada biaya produksi.
  const grup = [
    { label: 'BIAYA PRODUKSI', rows: data.grupProduksi, bolehGabung: true },
    { label: 'BIAYA OPERASIONAL', rows: data.grupOperasional, bolehGabung: false },
  ].filter((item) => item.rows.length > 0);
  if (grup.length === 0) grup.push({ label: 'BIAYA PRODUKSI', rows: [], bolehGabung: true });

  const totalPerGrup = [];
  grup.forEach((item) => {
    const barisJudulGrup = row;
    writeMerged(ws, row, 1, row, 5, item.label, { font: FONT_BOLD, fill: FILL_GROUP, align: ALIGN_CENTER });
    const selTotalGrup = ws.getCell(row, 6);
    styleCell(selTotalGrup, { font: FONT_BOLD, fill: FILL_GROUP, align: ALIGN_CENTER, numFmt: RUPIAH });
    writeCell(ws, row, 7, '', { fill: FILL_GROUP });
    row += 1;

    const barisAwalItem = row;
    const barisItem = [];
    if (item.rows.length === 0) {
      const teksKosong = 'Belum ada pengeluaran';
      writeCell(ws, row, 1, '', { align: ALIGN_CENTER });
      writeCell(ws, row, 2, '', { align: ALIGN_CENTER });
      writeCell(ws, row, 3, teksKosong, {});
      writeCell(ws, row, 4, 0, { align: ALIGN_CENTER, numFmt: QTY_FMT });
      writeCell(ws, row, 5, 0, { align: ALIGN_RIGHT, numFmt: RUPIAH });
      writeCell(ws, row, 6, 0, { align: ALIGN_RIGHT, numFmt: RUPIAH });
      writeCell(ws, row, 7, '', {});
      row += 1;
    }
    item.rows.forEach((baris, index) => {
      if (baris.placeholder) {
        for (let col = 1; col <= 7; col += 1) writeCell(ws, row, col, '', { align: ALIGN_CENTER });
        row += 1;
        return;
      }
      barisItem.push({ baris, nomorBaris: row });
      writeCell(ws, row, 1, index + 1, { align: ALIGN_CENTER });
      writeCell(ws, row, 2, baris.tanggal, { align: ALIGN_CENTER, numFmt: DATE_FMT });
      writeCell(ws, row, 3, baris.namaItem, {});
      writeCell(ws, row, 4, baris.qty, { align: ALIGN_CENTER, numFmt: QTY_FMT });
      writeCell(ws, row, 5, baris.hargaSatuan, { align: ALIGN_RIGHT, numFmt: RUPIAH });
      writeCell(ws, row, 6, baris.nominal, { align: ALIGN_RIGHT, numFmt: RUPIAH });
      writeCell(ws, row, 7, baris.keterangan, {});
      row += 1;
    });

    // Satu pengeluaran (DP + pelunasan dengan keterangan sama) boleh digabung
    // sel qty/satuannya HANYA di biaya produksi, dan hanya bila qty, harga
    // satuan, serta keterangannya benar-benar sama. Biaya operasional tidak
    // pernah digabung walaupun keterangannya sama.
    const grupPasangan = new Map();
    barisItem.forEach((entri) => {
      if (!entri.baris.kunciPasangan) return;
      if (!grupPasangan.has(entri.baris.kunciPasangan)) grupPasangan.set(entri.baris.kunciPasangan, []);
      grupPasangan.get(entri.baris.kunciPasangan).push(entri);
    });
    grupPasangan.forEach((anggota) => {
      if (anggota.length < 2 || !item.bolehGabung) return;
      const awal = Math.min(...anggota.map((entri) => entri.nomorBaris));
      const akhir = Math.max(...anggota.map((entri) => entri.nomorBaris));
      const utama = anggota.find((entri) => entri.nomorBaris === awal);
      const qtySama = new Set(anggota.map((entri) => Number(entri.baris.qty) || 0)).size === 1;
      const hargaSama = new Set(anggota.map((entri) => Number(entri.baris.hargaSatuan) || 0)).size === 1;
      const bolehGabung = qtySama && hargaSama;
      [
        { col: 4, value: utama.baris.qty, align: ALIGN_CENTER, numFmt: QTY_FMT, gabung: bolehGabung },
        { col: 5, value: utama.baris.hargaSatuan, align: ALIGN_RIGHT, numFmt: RUPIAH, gabung: bolehGabung },
      ].forEach(({ col, value, align, numFmt, gabung }) => {
        if (!gabung) return;
        ws.mergeCells(awal, col, akhir, col);
        for (let r = awal; r <= akhir; r += 1) {
          styleCell(ws.getCell(r, col), { align, numFmt });
        }
        ws.getCell(awal, col).value = value;
      });
    });

    const barisAkhirItem = row - 1;
    const totalGrup = item.rows.reduce((total, baris) => total + baris.nominal, 0);
    if (barisAkhirItem >= barisAwalItem) {
      selTotalGrup.value = {
        formula: `SUM(F${barisAwalItem}:F${barisAkhirItem})`,
        result: totalGrup,
      };
    } else {
      selTotalGrup.value = 0;
    }
    totalPerGrup.push({ baris: barisJudulGrup, total: totalGrup });
  });

  // Total keseluruhan
  writeMerged(ws, row, 1, row, 5, 'Total Keseluruhan', { font: FONT_BOLD, align: ALIGN_CENTER });
  const selTotalKeseluruhan = ws.getCell(row, 6);
  styleCell(selTotalKeseluruhan, { font: FONT_BOLD, align: ALIGN_RIGHT, numFmt: RUPIAH });
  selTotalKeseluruhan.value = {
    formula: totalPerGrup.map((item) => `F${item.baris}`).join('+') || '0',
    result: data.totalPengeluaran,
  };
  writeCell(ws, row, 7, '', {});
  const barisTotalKeseluruhan = row;
  row += 1;

  // Balance
  writeMerged(ws, row, 1, row, 5, 'Balance', { font: FONT_BOLD, align: { ...ALIGN_RIGHT, indent: 1 } });
  const selBalance = ws.getCell(row, 6);
  styleCell(selBalance, { font: FONT_BOLD, align: ALIGN_RIGHT, numFmt: RUPIAH });
  ws.mergeCells(row, 6, row, 7);
  styleCell(ws.getCell(row, 7), { font: FONT_BOLD, align: ALIGN_RIGHT, numFmt: RUPIAH });
  selBalance.value = {
    formula: `G${barisTotalKasbon}-F${barisTotalKeseluruhan}`,
    result: data.totalPencairan - data.totalPengeluaran,
  };
  row += 2;

  // ---------- SUMMARY LPJ ----------
  writeMerged(ws, row, 1, row, 2, 'Summary LPJ', {
    font: FONT_SECTION,
    border: BORDER_NONE,
    align: ALIGN_LEFT,
  });
  row += 1;

  writeCell(ws, row, 1, 'No.', { font: FONT_BOLD, align: ALIGN_CENTER });
  writeMerged(ws, row, 2, row, 4, 'Uraian', { font: FONT_BOLD, align: ALIGN_CENTER });
  writeCell(ws, row, 5, 'Pengeluaran', { font: FONT_BOLD, align: ALIGN_CENTER, numFmt: RUPIAH_HEADER });
  writeCell(ws, row, 6, 'Pencairan', { font: FONT_BOLD, align: ALIGN_CENTER, numFmt: RUPIAH_HEADER });
  writeCell(ws, row, 7, '', { border: BORDER_NONE });
  row += 1;

  const uraianSummary = String(lpj.keterangan || '').trim() || namaKegiatan;
  writeCell(ws, row, 1, 1, { align: ALIGN_CENTER });
  writeMerged(ws, row, 2, row, 4, uraianSummary, {});
  writeCell(ws, row, 5, '', {});
  writeCell(ws, row, 6, data.totalPencairan, { align: ALIGN_RIGHT, numFmt: RUPIAH });
  writeCell(ws, row, 7, '', { border: BORDER_NONE });
  row += 1;

  writeCell(ws, row, 1, 2, { align: ALIGN_CENTER });
  writeMerged(ws, row, 2, row, 4, 'Pengeluaran Kasbon', {});
  writeCell(ws, row, 5, data.totalPengeluaran, { align: ALIGN_RIGHT, numFmt: RUPIAH });
  writeCell(ws, row, 6, '', {});
  writeCell(ws, row, 7, '', { border: BORDER_NONE });
  row += 1;

  writeMerged(ws, row, 1, row, 4, 'Total Lebih Bayar', { font: FONT_BOLD, fill: FILL_YELLOW, align: { ...ALIGN_RIGHT, indent: 1 } });
  writeMerged(ws, row, 5, row, 6, data.totalPencairan - data.totalPengeluaran, {
    font: FONT_BOLD,
    fill: FILL_YELLOW,
    align: ALIGN_RIGHT,
    numFmt: RUPIAH,
  });
  writeCell(ws, row, 7, '', { border: BORDER_NONE });
  row += 1;

  // ---------- PENCAIRAN DANA PER TAHAP (masuk bagian Summary LPJ) ----------
  writeMerged(ws, row, 1, row, 7, 'Pencairan Dana per Tahap', {
    font: FONT_SECTION,
    border: BORDER_NONE,
    align: ALIGN_LEFT,
  });
  row += 1;

  writeCell(ws, row, 1, 'No.', { font: FONT_BOLD, align: ALIGN_CENTER });
  writeCell(ws, row, 2, 'Tahap', { font: FONT_BOLD, align: ALIGN_CENTER });
  writeCell(ws, row, 3, 'Tanggal', { font: FONT_BOLD, align: ALIGN_CENTER });
  writeMerged(ws, row, 4, row, 6, 'Uraian', { font: FONT_BOLD, align: ALIGN_CENTER });
  writeCell(ws, row, 7, 'Pencairan', { font: FONT_BOLD, align: ALIGN_CENTER, numFmt: RUPIAH_HEADER });
  row += 1;

  const daftarTahapPencairan = data.pencairan.length
    ? data.pencairan
    : [{ tanggal: null, nominal: 0, keterangan: 'Belum ada pencairan dana' }];
  daftarTahapPencairan.forEach((item, index) => {
    writeCell(ws, row, 1, index + 1, { align: ALIGN_CENTER });
    writeCell(ws, row, 2, 'Tahap ' + (index + 1), { align: ALIGN_CENTER });
    writeCell(ws, row, 3, item.tanggal, { align: ALIGN_CENTER, numFmt: DATE_FMT });
    const uraian = item.keterangan || 'Pencairan tahap ' + (index + 1);
    writeMerged(ws, row, 4, row, 6, uraian, {});
    writeCell(ws, row, 7, item.nominal, { align: ALIGN_RIGHT, numFmt: RUPIAH });
    row += 1;
  });

  writeMerged(ws, row, 1, row, 6, 'Total Pencairan', { font: FONT_BOLD, align: ALIGN_CENTER });
  writeCell(ws, row, 7, data.totalPencairan, { font: FONT_BOLD, align: ALIGN_RIGHT, numFmt: RUPIAH });
  row += 2;

  // ---------- SUPPORTING DOCUMENTS ----------
  writeMerged(ws, row, 5, row, 7, 'Supporting Documents:', {
    font: FONT_SECTION,
    border: BORDER_NONE,
    align: ALIGN_LEFT,
  });
  row += 1;

  const dokumen = [
    { label: 'Lembar LPJ', ada: true },
    { label: 'FC Kasbon', ada: data.pencairan.length > 0 },
    { label: 'Bukti Transfer Bank (Cash)', ada: data.pencairan.length > 0 },
    { label: 'Invoice/Nota', ada: data.jumlahNota > 0 },
  ];
  dokumen.forEach((item) => {
    writeMerged(ws, row, 5, row, 6, item.label, { border: BORDER_BOX, align: ALIGN_LEFT });
    writeCell(ws, row, 7, item.ada, { align: ALIGN_CENTER, border: BORDER_BOX });
    row += 1;
  });

  // ---------- REKAP BARANG ----------
  if (data.rekapBarang.length > 0) {
    row += 1;
    writeMerged(ws, row, 1, row, 4, 'Rekap Barang', { font: FONT_SECTION, border: BORDER_NONE, align: ALIGN_LEFT });
    row += 1;

    writeCell(ws, row, 1, 'No.', { font: FONT_BOLD, fill: FILL_CREAM, align: ALIGN_CENTER });
    writeCell(ws, row, 2, 'Nama Barang', { font: FONT_BOLD, fill: FILL_CREAM, align: ALIGN_CENTER });
    writeCell(ws, row, 3, 'Qty', { font: FONT_BOLD, fill: FILL_CREAM, align: ALIGN_CENTER });
    writeMerged(ws, row, 4, row, 7, 'Total Nominal', { font: FONT_BOLD, fill: FILL_CREAM, align: ALIGN_CENTER });
    row += 1;

    const barisRekapAwal = row;
    data.rekapBarang.forEach((item, index) => {
      writeCell(ws, row, 1, index + 1, { align: ALIGN_CENTER });
      writeCell(ws, row, 2, item.namaItem, {});
      writeCell(ws, row, 3, item.qty, { align: ALIGN_CENTER, numFmt: QTY_FMT });
      writeMerged(ws, row, 4, row, 7, item.nominal, { align: ALIGN_RIGHT, numFmt: RUPIAH });
      row += 1;
    });

    const totalQty = data.rekapBarang.reduce((total, item) => total + item.qty, 0);
    writeMerged(ws, row, 1, row, 2, 'Total', { font: FONT_BOLD, fill: FILL_CREAM, align: ALIGN_LEFT });
    writeCell(ws, row, 3, `${totalQty.toLocaleString('id-ID')} pcs`, {
      font: FONT_BOLD,
      fill: FILL_CREAM,
      align: ALIGN_CENTER,
    });
    writeMerged(
      ws,
      row,
      4,
      row,
      7,
      {
        formula: `SUM(D${barisRekapAwal}:D${row - 1})`,
        result: data.totalRekap,
      },
      { font: FONT_BOLD, fill: FILL_CREAM, align: ALIGN_RIGHT, numFmt: RUPIAH },
    );
    row += 1;
  }

  // ---------- GAMBAR (logo header dari template) ----------
  const media = template.model && Array.isArray(template.model.media) ? template.model.media : [];
  const gambar = source && typeof source.getImages === 'function' ? source.getImages() : [];
  gambar.forEach((image) => {
    const berkas = media[image.imageId];
    if (!berkas || !berkas.buffer) return;
    const imageId = workbook.addImage({
      buffer: berkas.buffer,
      extension: (berkas.extension || 'png').replace('jpeg', 'jpg'),
    });
    const range = image.range || {};
    const anchor = { tl: { col: (range.tl && range.tl.col) || 0, row: (range.tl && range.tl.row) || 0 } };
    if (range.ext && range.ext.width && range.ext.height) {
      anchor.ext = { width: range.ext.width, height: range.ext.height };
    } else if (range.br) {
      anchor.br = { col: range.br.col, row: range.br.row };
    }
    ws.addImage(imageId, anchor);
  });

  // Area cetak mengikuti panjang tabel
  ws.pageSetup.printArea = `A1:G${Math.max(row - 1, 1)}`;

  // Sesuaikan lebar kolom dan tinggi baris dengan isi tulisan
  autoFit(ws);

  return workbook;
}

module.exports = { buildLpjWorkbook };