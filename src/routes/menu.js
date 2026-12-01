const express = require('express');
const pool = require('../db');

const router = express.Router();

// GET /api/kategori
// Setara dengan: SELECT * FROM kategori
router.get('/kategori', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id_kategori AS idKategori, nama_kategori AS namaKategori FROM kategori ORDER BY id_kategori'
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Gagal mengambil kategori' });
  }
});

// GET /api/menu?kategori=1&q=beef
// Daftar menu + rating rata-rata dari tabel review.
// Nama field mengikuti data class Menu di aplikasi (camelCase).
router.get('/menu', async (req, res) => {
  try {
    const kategori = parseInt(req.query.kategori, 10);
    const q = (req.query.q || '').trim();

    const where = [];
    const params = [];
    if (!Number.isNaN(kategori) && kategori > 0) {
      where.push('m.id_kategori = ?');
      params.push(kategori);
    }
    if (q) {
      where.push('m.nama_menu LIKE ?');
      params.push(`%${q}%`);
    }

    const sql = `
      SELECT m.id_menu      AS idMenu,
             m.id_kategori  AS idKategori,
             k.nama_kategori AS namaKategori,
             m.nama_menu    AS namaMenu,
             m.deskripsi,
             m.harga,
             m.foto,
             m.stok,
             m.tersedia,
             ROUND(IFNULL(AVG(r.rating), 0), 1) AS rating
      FROM menu m
      JOIN kategori k ON k.id_kategori = m.id_kategori
      LEFT JOIN detail_pesanan d ON d.id_menu = m.id_menu
      LEFT JOIN review r ON r.id_pesanan = d.id_pesanan
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      GROUP BY m.id_menu, k.nama_kategori
      ORDER BY m.id_menu`;

    const [rows] = await pool.query(sql, params);

    res.json(
      rows.map((m) => ({
        ...m,
        harga: Math.round(m.harga),
        rating: Number(m.rating),
        tersedia: m.tersedia === 1, // TINYINT(1) -> true/false
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Gagal mengambil menu' });
  }
});

module.exports = router;
