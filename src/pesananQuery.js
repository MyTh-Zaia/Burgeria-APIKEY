const pool = require('./db');

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const dua = (n) => String(n).padStart(2, '0');

function formatWaktu(d) {
  if (!d) return null;
  const t = new Date(d);
  return `${dua(t.getDate())} ${BULAN[t.getMonth()]} ${t.getFullYear()}, ${dua(t.getHours())}:${dua(t.getMinutes())}`;
}

// Mengambil pesanan beserta isi, pembayaran, dan ulasan.
// Nama field mengikuti data class Pesanan di aplikasi (camelCase).
async function ambilPesanan(whereSql = '', params = []) {
  const [rows] = await pool.query(
    `SELECT p.id_pesanan, p.tipe_pesanan, p.status, p.total_harga, p.catatan, p.waktu_pesan,
            a.alamat_lengkap, u.nama, u.email,
            b.metode, b.status_bayar, b.waktu_bayar, b.order_id_gateway, b.tipe_pembayaran, b.snap_token,
            r.rating, r.komentar
     FROM pesanan p
     JOIN users u ON u.id_user = p.id_user
     LEFT JOIN alamat a ON a.id_alamat = p.id_alamat
     LEFT JOIN pembayaran b ON b.id_pesanan = p.id_pesanan
     LEFT JOIN review r ON r.id_pesanan = p.id_pesanan
     ${whereSql}
     ORDER BY p.id_pesanan DESC`,
    params
  );
  if (!rows.length) return [];

  const [items] = await pool.query(
    `SELECT d.id_pesanan, m.nama_menu, d.jumlah, d.harga_satuan
     FROM detail_pesanan d JOIN menu m ON m.id_menu = d.id_menu
     WHERE d.id_pesanan IN (?) ORDER BY d.id_detail`,
    [rows.map((r) => r.id_pesanan)]
  );

  return rows.map((r) => ({
    idPesanan: r.id_pesanan,
    tipe: r.tipe_pesanan,
    alamat: r.alamat_lengkap || null,
    status: r.status,
    totalHarga: Math.round(r.total_harga),
    catatan: r.catatan || '',
    waktu: formatWaktu(r.waktu_pesan),
    items: items
      .filter((i) => i.id_pesanan === r.id_pesanan)
      .map((i) => ({ namaMenu: i.nama_menu, jumlah: i.jumlah, hargaSatuan: Math.round(i.harga_satuan) })),
    metode: r.metode || 'tunai',
    tipePembayaran: r.tipe_pembayaran || null,
    statusBayar: r.status_bayar || 'belum_bayar',
    orderIdGateway: r.order_id_gateway || null,
    rating: r.rating ?? null,
    komentar: r.komentar ?? null,
    emailPemesan: r.email,
    namaPemesan: r.nama,
    waktuBayar: formatWaktu(r.waktu_bayar),
    redirectUrl:
      r.status_bayar === 'menunggu' && r.snap_token
        ? 'https://app.sandbox.midtrans.com/snap/v4/redirection/' + r.snap_token
        : null,
  }));
}

module.exports = { ambilPesanan, formatWaktu };
