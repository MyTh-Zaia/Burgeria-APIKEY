const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const otp = require('../otp');
const { kirimOtp } = require('../mailer');
const { buatToken, wajibLogin } = require('../auth');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const rapikan = (e) => String(e || '').trim().toLowerCase();

function dataUser(u) {
  return { idUser: u.id_user, nama: u.nama, email: u.email, noHp: u.no_hp || '', role: u.role };
}
function kesalahan(res, err) {
  if (err.status) return res.status(err.status).json({ message: err.message });
  console.error(err);
  res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
}

// POST /api/auth/register  -> simpan sementara + kirim OTP (belum masuk tabel users)
router.post('/register', async (req, res) => {
  try {
    const nama = String(req.body.nama || '').trim();
    const email = rapikan(req.body.email);
    const password = String(req.body.password || '');
    const noHp = String(req.body.noHp || '').replace(/\D/g, '').slice(0, 20);

    if (!nama || nama.length > 100) return res.status(400).json({ message: 'Nama wajib diisi (maks. 100 karakter).' });
    if (!EMAIL_RE.test(email) || email.length > 100) return res.status(400).json({ message: 'Format email tidak valid.' });
    if (password.length < 6) return res.status(400).json({ message: 'Kata sandi minimal 6 karakter.' });

    const [ada] = await pool.query('SELECT 1 FROM users WHERE email = ?', [email]);
    if (ada.length) return res.status(409).json({ message: 'Email sudah terdaftar.' });

    otp.simpanPending(email, { nama, passwordHash: await bcrypt.hash(password, 10), noHp: noHp || null });
    const kode = otp.buatOtp('daftar', email);
    await kirimOtp(email, kode, 'daftar');

    res.json({ message: 'Kode verifikasi dikirim ke email.' });
  } catch (err) {
    kesalahan(res, err);
  }
});

// POST /api/auth/verify-otp  { email, kode, tipe: "daftar" | "reset" }
router.post('/verify-otp', async (req, res) => {
  try {
    const email = rapikan(req.body.email);
    const kode = String(req.body.kode || '');
    const tipe = req.body.tipe;
    if (!['daftar', 'reset'].includes(tipe)) return res.status(400).json({ message: 'Tipe tidak valid.' });
    if (!/^\d{4}$/.test(kode)) return res.status(400).json({ message: 'Kode harus 4 digit angka.' });

    const hasil = otp.cekOtp(tipe, email, kode);
    if (hasil === 'kedaluwarsa') return res.status(422).json({ message: 'Kode kedaluwarsa. Kirim ulang kode.' });
    if (hasil === 'terkunci') return res.status(429).json({ message: 'Terlalu banyak percobaan. Kirim ulang kode.' });
    if (hasil === 'salah') return res.status(422).json({ message: 'Kode salah.' });

    if (tipe === 'daftar') {
      const p = otp.ambilPending(email);
      if (!p) return res.status(422).json({ message: 'Data pendaftaran kedaluwarsa. Silakan daftar ulang.' });
      try {
        await pool.query(
          'INSERT INTO users (nama, email, password, no_hp) VALUES (?, ?, ?, ?)',
          [p.nama, email, p.passwordHash, p.noHp]
        );
      } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'Email sudah terdaftar.' });
        throw e;
      }
      otp.hapusPending(email);
      return res.json({ message: 'Akun berhasil dibuat. Silakan masuk.' });
    }

    // tipe reset: beri token sementara untuk langkah ganti kata sandi
    res.json({ message: 'Kode benar.', resetToken: otp.buatResetToken(email) });
  } catch (err) {
    kesalahan(res, err);
  }
});

// POST /api/auth/resend-otp  { email, tipe }
router.post('/resend-otp', async (req, res) => {
  try {
    const email = rapikan(req.body.email);
    const tipe = req.body.tipe;
    if (!['daftar', 'reset'].includes(tipe)) return res.status(400).json({ message: 'Tipe tidak valid.' });

    let boleh;
    if (tipe === 'daftar') boleh = !!otp.ambilPending(email);
    else boleh = (await pool.query('SELECT 1 FROM users WHERE email = ?', [email]))[0].length > 0;

    if (boleh) {
      const kode = otp.buatOtp(tipe, email); // bisa melempar 429 (jeda 60 detik)
      await kirimOtp(email, kode, tipe);
    }
    res.json({ message: 'Jika data valid, kode baru telah dikirim.' });
  } catch (err) {
    kesalahan(res, err);
  }
});

// POST /api/auth/login  { email, password }
router.post('/login', async (req, res) => {
  try {
    const email = rapikan(req.body.email);
    const password = String(req.body.password || '');
    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    const user = rows[0];

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: 'Email atau kata sandi salah.' });
    }
    res.json({ message: 'Berhasil masuk.', token: buatToken(user), user: dataUser(user) });
  } catch (err) {
    kesalahan(res, err);
  }
});

// POST /api/auth/forgot-password  { email }
router.post('/forgot-password', async (req, res) => {
  try {
    const email = rapikan(req.body.email);
    if (!EMAIL_RE.test(email)) return res.status(400).json({ message: 'Format email tidak valid.' });

    const [rows] = await pool.query('SELECT 1 FROM users WHERE email = ?', [email]);
    if (rows.length) {
      const kode = otp.buatOtp('reset', email);
      await kirimOtp(email, kode, 'reset');
    }
    // Jawaban sama walau email tidak terdaftar (tidak membocorkan data pengguna)
    res.json({ message: 'Jika email terdaftar, kode telah dikirim.' });
  } catch (err) {
    kesalahan(res, err);
  }
});

// POST /api/auth/reset-password  { email, resetToken, password }
router.post('/reset-password', async (req, res) => {
  try {
    const email = rapikan(req.body.email);
    const token = String(req.body.resetToken || '');
    const password = String(req.body.password || '');
    if (password.length < 6) return res.status(400).json({ message: 'Kata sandi minimal 6 karakter.' });
    if (!otp.cekResetToken(email, token)) return res.status(422).json({ message: 'Sesi reset tidak valid atau kedaluwarsa.' });

    const [hasil] = await pool.query('UPDATE users SET password = ? WHERE email = ?', [await bcrypt.hash(password, 10), email]);
    if (!hasil.affectedRows) return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
    otp.hapusResetToken(email);
    res.json({ message: 'Kata sandi berhasil diubah.' });
  } catch (err) {
    kesalahan(res, err);
  }
});

// GET /api/auth/me  (butuh token) - untuk memeriksa sesi login
router.get('/me', wajibLogin, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM users WHERE id_user = ?', [req.user.idUser]);
    if (!rows.length) return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
    res.json(dataUser(rows[0]));
  } catch (err) {
    kesalahan(res, err);
  }
});

module.exports = router;
