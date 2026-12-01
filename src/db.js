const mysql = require('mysql2/promise');

// Satu pool koneksi dipakai bersama oleh semua endpoint.
const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'kingkebab',
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true, // kolom DECIMAL (harga) dikirim sebagai angka, bukan teks
});

module.exports = pool;
