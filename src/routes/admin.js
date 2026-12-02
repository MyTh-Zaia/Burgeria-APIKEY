const express = require('express');
const pool = require('../db');
const { wajibLogin, wajibAdmin } = require('../auth');
const { ambilPesanan } = require('../pesananQuery');
const bayar = require('../bayar');

const router = express.Router();
router.use(wajibLogin, wajibAdmin); // semua endpoint di sini khusus admin

const ALUR = {
  antar: ['menunggu', 'diproses', 'diantar', 'selesai'],
  ambil: ['menunggu', 'diproses', 'siap', 'selesai'],
};

function gagal(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}
function kesalahan(res, err) {
  if (err.status) return res.status(err.status).json({ message: err.message });
  console.error(err);
  res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
}

// GET /api/admin/pesanan  -> semua pesanan dari semua pelanggan
router.get('/pesanan', async (req, res) => {
  try {
    await bayar.sinkronSemua();
    res.json(await ambilPesanan());
  } catch (err) {
    kesalahan(res, err);
  }
});

// POST /api/admin/pesanan/:id/lanjut  -> geser status ke tahap berikutnya sesuai jenis pesanan
router.post('/pesanan/:id/lanjut', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    const [rows] = await pool.query(
      `SELECT p.status, p.tipe_pesanan, b.status_bayar, b.metode
       FROM pesanan p LEFT JOIN pembayaran b ON b.id_pesanan = p.id_pesanan
       WHERE p.id_pesanan = ?`,
      [id]
    );
    if (!rows.length) throw gagal(404, 'Pesanan tidak ditemukan.');

    const { status, tipe_pesanan, status_bayar, metode } = rows[0];
    const alur = ALUR[tipe_pesanan];
    const i = alur.indexOf(status);
    if (i < 0 || i === alur.length - 1) throw gagal(409, 'Status tidak dapat dilanjutkan.');

    const berikut = alur[i + 1];
    if (metode === 'online' && status_bayar !== 'lunas') {
      throw gagal(422, 'Menunggu pembayaran online dari pelanggan.');
    }
    if (berikut === 'selesai' && status_bayar !== 'lunas') {
      throw gagal(422, 'Pembayaran belum lunas. Tandai sudah dibayar dulu.');
    }

    const [r] = await pool.query(
      'UPDATE pesanan SET status = ? WHERE id_pesanan = ? AND status = ?',
      [berikut, id, status]
    );
    if (!r.affectedRows) throw gagal(409, 'Status sudah berubah. Muat ulang.');
    res.json({ message: `Status diubah menjadi ${berikut}.` });
  } catch (err) {
    kesalahan(res, err);
  }
});

// POST /api/admin/pesanan/:id/lunas  -> validasi pembayaran TUNAI (uang sudah diterima)
router.post('/pesanan/:id/lunas', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    const [r] = await pool.query(
      `UPDATE pembayaran b JOIN pesanan p ON p.id_pesanan = b.id_pesanan
       SET b.status_bayar = 'lunas', b.jumlah_bayar = p.total_harga, b.waktu_bayar = NOW()
       WHERE b.id_pesanan = ? AND b.metode = 'tunai' AND b.status_bayar = 'belum_bayar'
         AND p.status IN ('siap', 'diantar')`,
      [id]
    );
    if (!r.affectedRows) {
      throw gagal(409, 'Pembayaran tunai hanya bisa ditandai lunas saat pesanan siap atau diantar.');
    }
    res.json({ message: 'Pembayaran ditandai lunas.' });
  } catch (err) {
    kesalahan(res, err);
  }
});

// POST /api/admin/pesanan/:id/batal  -> admin boleh membatalkan sampai tahap siap atau diantar
router.post('/pesanan/:id/batal', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [r] = await conn.query(
        `UPDATE pesanan SET status = 'dibatalkan'
         WHERE id_pesanan = ? AND status IN ('menunggu', 'diproses', 'siap', 'diantar')`,
        [id]
      );
      if (!r.affectedRows) throw gagal(409, 'Pesanan tidak dapat dibatalkan.');
      await conn.query(
        `UPDATE menu m JOIN detail_pesanan d ON d.id_menu = m.id_menu
         SET m.stok = m.stok + d.jumlah WHERE d.id_pesanan = ?`,
        [id]
      );
      await conn.query(
        "UPDATE pembayaran SET status_bayar = 'dibatalkan' WHERE id_pesanan = ? AND status_bayar IN ('belum_bayar', 'menunggu')",
        [id]
      );
      await conn.commit();
      bayar.batalkanDiMidtrans(id);
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
    res.json({ message: 'Pesanan dibatalkan.' });
  } catch (err) {
    kesalahan(res, err);
  }
});

// PUT /api/admin/menu/:id  { harga?, stok?, tersedia? }  -> ubah sebagian atau semuanya
router.put('/menu/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    const sets = [];
    const params = [];

    if (req.body.harga !== undefined) {
      const h = parseInt(req.body.harga, 10);
      if (!(h >= 0 && h <= 99999999)) throw gagal(400, 'Harga tidak valid.');
      sets.push('harga = ?');
      params.push(h);
    }
    if (req.body.stok !== undefined) {
      const s = parseInt(req.body.stok, 10);
      if (!(s >= 0 && s <= 99999)) throw gagal(400, 'Stok tidak valid.');
      sets.push('stok = ?');
      params.push(s);
    }
    if (req.body.tersedia !== undefined) {
      sets.push('tersedia = ?');
      params.push(req.body.tersedia ? 1 : 0);
    }
    if (!sets.length) throw gagal(400, 'Tidak ada data yang diubah.');

    const [ada] = await pool.query('SELECT 1 FROM menu WHERE id_menu = ?', [id]);
    if (!ada.length) throw gagal(404, 'Menu tidak ditemukan.');

    await pool.query(`UPDATE menu SET ${sets.join(', ')} WHERE id_menu = ?`, [...params, id]);
    res.json({ message: 'Menu diperbarui.' });
  } catch (err) {
    kesalahan(res, err);
  }
});

module.exports = router;