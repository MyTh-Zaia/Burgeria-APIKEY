require('dotenv').config();
const express = require('express');
const cors = require('cors');
const pool = require('./db');
const menuRoutes = require('./routes/menu');
const authRoutes = require('./routes/auth');
const pesananRoutes = require('./routes/pesanan');
const alamatRoutes = require('./routes/alamat');
const adminRoutes = require('./routes/admin');

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET belum diisi di file .env');
  process.exit(1);
}

const app = express();
app.use(cors());
app.use(express.json());

// Cek server dan koneksi database
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'terhubung' });
  } catch (err) {
    res.status(500).json({ status: 'error', database: 'gagal terhubung', detail: err.message });
  }
});

app.use('/api', menuRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/pesanan', pesananRoutes);
app.use('/api/alamat', alamatRoutes);
app.use('/api/admin', adminRoutes);

app.use((req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan' }));

const port = process.env.PORT || 3000;
app.listen(port, '0.0.0.0', () => {
  console.log(`API berjalan di http://localhost:${port}`);
});
