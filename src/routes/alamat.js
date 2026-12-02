const express = require('express');
const pool = require('../db');
const { wajibLogin } = require('../auth');

const router = express.Router();
router.use(wajibLogin);

const dto = (r) => ({
  idAlamat: r.id_alamat,
  label: r.label,
  alamatLengkap: r.alamat_lengkap,
  catatan: r.catatan || null,
});

// GET /api/alamat  -> alamat milik pengguna, yang terbaru di atas
router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM alamat WHERE id_user = ? ORDER BY id_alamat DESC',
      [req.user.idUser]
    );
    res.json(rows.map(dto));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
});

// POST /api/alamat -> simpan atau perbarui alamat pengguna
router.post('/', async (req, res) => {
  try {
    const alamat = String(req.body.alamat || '').trim();
    const label = String(req.body.label || '').trim().slice(0, 50) || 'Alamat pengantaran';

    if (!alamat) {
      return res.status(400).json({ message: 'Alamat wajib diisi.' });
    }

    if (alamat.length > 500) {
      return res.status(400).json({ message: 'Alamat terlalu panjang.' });
    }

    // Periksa apakah pengguna sudah memiliki alamat
    const [ada] = await pool.query(
      'SELECT * FROM alamat WHERE id_user = ? LIMIT 1',
      [req.user.idUser]
    );

    let idAlamat;

    if (ada.length > 0) {
      // Jika sudah ada, perbarui alamat lama
      idAlamat = ada[0].id_alamat;

      await pool.query(
        'UPDATE alamat SET label = ?, alamat_lengkap = ? WHERE id_alamat = ?',
        [label, alamat, idAlamat]
      );
    } else {
      // Jika belum ada, buat alamat baru
      const [hasil] = await pool.query(
        'INSERT INTO alamat (id_user, label, alamat_lengkap) VALUES (?, ?, ?)',
        [req.user.idUser, label, alamat]
      );

      idAlamat = hasil.insertId;
    }

    const [baru] = await pool.query(
      'SELECT * FROM alamat WHERE id_alamat = ?',
      [idAlamat]
    );

    res.json(dto(baru[0]));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
});

module.exports = router;