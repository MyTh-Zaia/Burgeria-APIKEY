// Membuat file pratinjau tampilan email, supaya desain bisa dilihat tanpa mengirim email.
// Pemakaian:  node scripts/preview-email.js            (tampilan daftar)
//             node scripts/preview-email.js reset      (tampilan lupa kata sandi)
// Hasilnya file preview-email.html di folder proyek; buka dengan browser (klik dua kali).
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { buatEmail, LOGO_PATH } = require('../src/mailer');

const tujuan = process.argv[2] === 'reset' ? 'reset' : 'daftar';
let logoSrc = null;
if (fs.existsSync(LOGO_PATH)) {
  logoSrc = 'data:image/png;base64,' + fs.readFileSync(LOGO_PATH).toString('base64');
}
const { html } = buatEmail('4827', tujuan, logoSrc);
const out = path.join(__dirname, '..', 'preview-email.html');
fs.writeFileSync(out, html, 'utf8');
console.log('Pratinjau dibuat:', out);
if (!logoSrc) console.log('Catatan: assets/logo.png belum ada, jadi tampil tanpa logo.');
