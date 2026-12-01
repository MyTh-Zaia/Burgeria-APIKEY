// Penyimpanan sementara (memori). Sengaja tidak masuk tabel agar ERD tetap 8 tabel.
const crypto = require('crypto');

const BERLAKU_MS = 5 * 60 * 1000;      // kode berlaku 5 menit
const JEDA_KIRIM_MS = 60 * 1000;       // kirim ulang minimal tiap 60 detik
const MAKS_SALAH = 5;                  // salah 5 kali = terkunci

const kodeStore = new Map();           // "tipe:email" -> { kode, exp, gagal, terakhirKirim }
const pendingDaftar = new Map();       // email -> { nama, passwordHash, noHp, exp }
const resetToken = new Map();          // email -> { token, exp }

const kunci = (tipe, email) => `${tipe}:${email}`;

function buatOtp(tipe, email) {
  const k = kunci(tipe, email);
  const lama = kodeStore.get(k);
  if (lama && Date.now() - lama.terakhirKirim < JEDA_KIRIM_MS) {
    const sisa = Math.ceil((JEDA_KIRIM_MS - (Date.now() - lama.terakhirKirim)) / 1000);
    const err = new Error(`Tunggu ${sisa} detik sebelum meminta kode lagi.`);
    err.status = 429;
    throw err;
  }
  const kode = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  kodeStore.set(k, { kode, exp: Date.now() + BERLAKU_MS, gagal: 0, terakhirKirim: Date.now() });
  return kode;
}

// Mengembalikan: 'ok' | 'salah' | 'kedaluwarsa' | 'terkunci'
function cekOtp(tipe, email, kode) {
  const k = kunci(tipe, email);
  const data = kodeStore.get(k);
  if (!data || Date.now() > data.exp) {
    kodeStore.delete(k);
    return 'kedaluwarsa';
  }
  if (data.gagal >= MAKS_SALAH) return 'terkunci';
  const sama =
    kode.length === data.kode.length &&
    crypto.timingSafeEqual(Buffer.from(kode), Buffer.from(data.kode));
  if (!sama) {
    data.gagal += 1;
    return data.gagal >= MAKS_SALAH ? 'terkunci' : 'salah';
  }
  kodeStore.delete(k);
  return 'ok';
}

function simpanPending(email, data) {
  pendingDaftar.set(email, { ...data, exp: Date.now() + 30 * 60 * 1000 });
}
function ambilPending(email) {
  const d = pendingDaftar.get(email);
  if (!d || Date.now() > d.exp) {
    pendingDaftar.delete(email);
    return null;
  }
  return d;
}
function hapusPending(email) {
  pendingDaftar.delete(email);
}

function buatResetToken(email) {
  const token = crypto.randomBytes(24).toString('hex');
  resetToken.set(email, { token, exp: Date.now() + 10 * 60 * 1000 });
  return token;
}
function cekResetToken(email, token) {
  const d = resetToken.get(email);
  if (!d || Date.now() > d.exp) return false;
  return d.token.length === token.length && crypto.timingSafeEqual(Buffer.from(d.token), Buffer.from(token));
}
function hapusResetToken(email) {
  resetToken.delete(email);
}

module.exports = {
  buatOtp, cekOtp, simpanPending, ambilPending, hapusPending,
  buatResetToken, cekResetToken, hapusResetToken,
};
