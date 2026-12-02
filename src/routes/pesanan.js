const express = require('express');
const pool = require('../db');
const { wajibLogin } = require('../auth');
const { ambilPesanan } = require('../pesananQuery');
const { buatTransaksi } = require('../midtrans');
const bayar = require('../bayar');

const router = express.Router();
router.use(wajibLogin);

const MIN_ANTAR = 30000; // minimal total untuk pesanan antar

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
// POST /api/pesanan
// body: { items: [{idMenu, jumlah}], tipe: "ambil"|"antar", alamat, catatan, metode: "tunai"|"online" }
// Harga dan total dihitung SERVER dari tabel menu (angka dari aplikasi tidak dipercaya).
router.post('/', async (req, res) => {
  const tipe = req.body.tipe;
  const metode = req.body.metode;
  const alamat = String(req.body.alamat || '').trim();
  const catatan = String(req.body.catatan || '').trim().slice(0, 255);

  try {
    if (!['ambil', 'antar'].includes(tipe)) throw gagal(400, 'Jenis pesanan tidak valid.');
    if (!['tunai', 'online'].includes(metode)) throw gagal(400, 'Metode pembayaran tidak valid.');
    if (tipe === 'antar' && !alamat) throw gagal(400, 'Alamat pengantaran wajib diisi.');

    // Gabungkan item yang sama dan validasi jumlah
    const gabung = new Map();
    for (const it of Array.isArray(req.body.items) ? req.body.items : []) {
      const id = parseInt(it.idMenu, 10);
      const jml = parseInt(it.jumlah, 10);
      if (!(id > 0) || !(jml >= 1 && jml <= 99)) throw gagal(400, 'Isi pesanan tidak valid.');
      gabung.set(id, (gabung.get(id) || 0) + jml);
    }
    if (gabung.size === 0) throw gagal(400, 'Keranjang kosong.');

    const conn = await pool.getConnection();
    let idPesanan;
    try {
      await conn.beginTransaction();

      // Kunci baris menu supaya stok tidak bisa dibeli bersamaan oleh dua pesanan
      const [menus] = await conn.query(
        'SELECT id_menu, nama_menu, harga, stok, tersedia FROM menu WHERE id_menu IN (?) FOR UPDATE',
        [[...gabung.keys()]]
      );
      if (menus.length !== gabung.size) throw gagal(400, 'Ada menu yang tidak ditemukan.');

      let total = 0;
      for (const m of menus) {
        const jml = gabung.get(m.id_menu);
        if (m.tersedia !== 1) throw gagal(409, `${m.nama_menu} sedang tidak tersedia.`);
        if (m.stok < jml) throw gagal(409, `Stok ${m.nama_menu} tidak cukup (sisa ${m.stok}).`);
        total += Math.round(m.harga) * jml;
      }
      if (tipe === 'antar' && total < MIN_ANTAR) {
        throw gagal(422, `Minimal pesanan antar Rp ${MIN_ANTAR.toLocaleString('id-ID')}.`);
      }

      // Alamat: pakai ulang kalau sudah pernah disimpan
      let idAlamat = null;
      if (tipe === 'antar') {
        const [ada] = await conn.query(
          'SELECT id_alamat FROM alamat WHERE id_user = ? AND alamat_lengkap = ? LIMIT 1',
          [req.user.idUser, alamat]
        );
        if (ada.length) idAlamat = ada[0].id_alamat;
        else {
          const [a] = await conn.query(
            'INSERT INTO alamat (id_user, label, alamat_lengkap) VALUES (?, ?, ?)',
            [req.user.idUser, 'Alamat pengantaran', alamat]
          );
          idAlamat = a.insertId;
        }
      }

      const online = metode === 'online';
      const [p] = await conn.query(
        'INSERT INTO pesanan (id_user, id_alamat, tipe_pesanan, status, total_harga, catatan) VALUES (?, ?, ?, ?, ?, ?)',
        [req.user.idUser, idAlamat, tipe, 'menunggu', total, catatan || null]
      );
      idPesanan = p.insertId;

      for (const m of menus) {
        const jml = gabung.get(m.id_menu);
        await conn.query(
          'INSERT INTO detail_pesanan (id_pesanan, id_menu, jumlah, harga_satuan) VALUES (?, ?, ?, ?)',
          [idPesanan, m.id_menu, jml, m.harga]
        );
        await conn.query('UPDATE menu SET stok = stok - ? WHERE id_menu = ?', [jml, m.id_menu]);
      }

      if (online) {
        const orderId = `ORD-${idPesanan}-${Date.now()}`;
        const [[u]] = await conn.query('SELECT nama, email FROM users WHERE id_user = ?', [req.user.idUser]);
        let snap;
        try {
          snap = await buatTransaksi({
            orderId,
            total,
            nama: u.nama,
            email: u.email,
            items: menus.map((m) => ({
              id: m.id_menu,
              harga: Math.round(m.harga),
              jumlah: gabung.get(m.id_menu),
              nama: m.nama_menu,
            })),
          });
        } catch (e) {
          throw gagal(502, 'Gagal membuat transaksi Midtrans: ' + e.message);
        }
        await conn.query(
          `INSERT INTO pembayaran
             (id_pesanan, metode, status_bayar, jumlah_bayar, order_id_gateway, snap_token, batas_bayar)
           VALUES (?, 'online', 'menunggu', 0, ?, ?, ?)`,
          [idPesanan, orderId, snap.token, new Date(Date.now() + 24 * 60 * 60 * 1000)]
        );
      } else {
        await conn.query(
          "INSERT INTO pembayaran (id_pesanan, metode, status_bayar) VALUES (?, 'tunai', 'belum_bayar')",
          [idPesanan]
        );
      }

      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }

    const [hasil] = await ambilPesanan('WHERE p.id_pesanan = ?', [idPesanan]);
    res.status(201).json(hasil);
  } catch (err) {
    kesalahan(res, err);
  }
});

// GET /api/pesanan  -> pesanan milik pengguna yang sedang login
router.get('/', async (req, res) => {
  try {
    await bayar.sinkronUser(req.user.idUser);
    res.json(await ambilPesanan('WHERE p.id_user = ?', [req.user.idUser]));
  } catch (err) {
    kesalahan(res, err);
  }
});

// POST /api/pesanan/:id/batal  -> pelanggan hanya boleh saat status "menunggu"
router.post('/:id/batal', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [r] = await conn.query(
        "UPDATE pesanan SET status = 'dibatalkan' WHERE id_pesanan = ? AND id_user = ? AND status = 'menunggu'",
        [id, req.user.idUser]
      );
      if (!r.affectedRows) throw gagal(409, 'Pesanan tidak dapat dibatalkan.');
      // Stok dikembalikan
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

// POST /api/pesanan/:id/review  { rating, komentar }  -> hanya pesanan "selesai", satu kali
router.post('/:id/review', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const rating = parseInt(req.body.rating, 10);
  const komentar = String(req.body.komentar || '').trim().slice(0, 300);
  try {
    if (!(rating >= 1 && rating <= 5)) throw gagal(400, 'Rating harus 1 sampai 5.');

    const [p] = await pool.query('SELECT status FROM pesanan WHERE id_pesanan = ? AND id_user = ?', [id, req.user.idUser]);
    if (!p.length) throw gagal(404, 'Pesanan tidak ditemukan.');
    if (p[0].status !== 'selesai') throw gagal(422, 'Ulasan hanya untuk pesanan yang sudah selesai.');

    try {
      await pool.query(
        'INSERT INTO review (id_pesanan, id_user, rating, komentar) VALUES (?, ?, ?, ?)',
        [id, req.user.idUser, rating, komentar || null]
      );
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') throw gagal(409, 'Pesanan ini sudah diberi ulasan.');
      throw e;
    }
    res.status(201).json({ message: 'Terima kasih atas ulasanmu.' });
  } catch (err) {
    kesalahan(res, err);
  }
});

module.exports = router;
