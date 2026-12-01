// Membuat atau memperbarui akun admin dengan kata sandi yang di-hash (bcrypt).
// Pemakaian:  node scripts/buat-admin.js admin@gmail.com "Admin" admin123
require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('../src/db');

(async () => {
  const [email, nama, password] = process.argv.slice(2);
  if (!email || !nama || !password) {
    console.log('Pemakaian: node scripts/buat-admin.js <email> <nama> <kata_sandi>');
    process.exit(1);
  }
  const hash = await bcrypt.hash(password, 10);
  const [ada] = await pool.query('SELECT id_user FROM users WHERE email = ?', [email.toLowerCase()]);
  if (ada.length) {
    await pool.query("UPDATE users SET nama = ?, password = ?, role = 'admin' WHERE email = ?", [nama, hash, email.toLowerCase()]);
    console.log('Akun admin diperbarui:', email);
  } else {
    await pool.query("INSERT INTO users (nama, email, password, role) VALUES (?, ?, ?, 'admin')", [nama, email.toLowerCase(), hash]);
    console.log('Akun admin dibuat:', email);
  }
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
