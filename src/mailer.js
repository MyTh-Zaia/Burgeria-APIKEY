const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');

const APP_NAME = process.env.APP_NAME || 'Stand Burger';
const LOGO_PATH = path.join(__dirname, '..', 'assets', 'logo.png');
const ADA_LOGO = fs.existsSync(LOGO_PATH);

const MERAH = '#EF2A39';
const TEKS = '#32343E';
const ABU = '#6B6B6B';

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let transporter = null;
if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
  transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      // App Password Gmail; spasi di dalamnya dibuang supaya aman kalau tersalin dengan spasi
      pass: process.env.EMAIL_PASS.replace(/\s+/g, ''),
    },
  });
}
console.log(
  transporter
    ? `Email OTP aktif (pengirim: ${process.env.EMAIL_USER}), logo: ${ADA_LOGO ? 'ada' : 'tidak ada (letakkan assets/logo.png)'}`
    : 'Email OTP: MODE UJI (kode hanya tampil di terminal)'
);

// Isi email. logoSrc: "cid:logo" untuk email sungguhan, data URI untuk pratinjau, atau null.
function buatEmail(kode, tujuan, logoSrc) {
  const reset = tujuan === 'reset';
  const subject = `Kode ${reset ? 'atur ulang kata sandi' : 'verifikasi'} ${APP_NAME}: ${kode}`;
  const judul = reset ? 'Atur ulang kata sandi' : 'Verifikasi emailmu';
  const penjelasan = reset
    ? 'Kami menerima permintaan untuk mengatur ulang kata sandi akunmu. Masukkan kode berikut di aplikasi untuk melanjutkan.'
    : 'Terima kasih sudah mendaftar. Masukkan kode berikut di aplikasi untuk memverifikasi emailmu.';

  const kotakKode = kode
    .split('')
    .map(
      (d) =>
        `<td width="56" height="64" align="center" valign="middle" ` +
        `style="width:56px;height:64px;background:#F0F5FA;border-radius:12px;` +
        `font-family:Arial,Helvetica,sans-serif;font-size:32px;font-weight:bold;color:${MERAH};">${d}</td>`
    )
    .join('<td width="10" style="width:10px;font-size:0;line-height:0;">&nbsp;</td>');

  const logo = logoSrc
    ? `<img src="${logoSrc}" width="72" alt="${esc(APP_NAME)}" style="display:block;margin:0 auto 10px;border:0;width:72px;height:auto;">`
    : '';

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F3F4F6;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Kode ${reset ? 'atur ulang kata sandi' : 'verifikasi'} kamu: ${kode}. Berlaku 5 menit.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F3F4F6;">
<tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;background:#FFFFFF;border-radius:20px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;">

    <tr><td align="center" style="background:${MERAH};padding:30px 24px;">
      ${logo}
      <div style="font-size:22px;font-weight:bold;color:#FFFFFF;letter-spacing:0.3px;">${esc(APP_NAME)}</div>
    </td></tr>

    <tr><td style="padding:32px 28px 4px;">
      <h1 style="margin:0 0 10px;font-size:21px;line-height:28px;color:${TEKS};">${judul}</h1>
      <p style="margin:0;font-size:14px;line-height:22px;color:${ABU};">${penjelasan}</p>
    </td></tr>

    <tr><td align="center" style="padding:24px 28px 8px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${kotakKode}</tr></table>
    </td></tr>

    <tr><td align="center" style="padding:8px 28px 24px;">
      <p style="margin:0;font-size:13px;color:${ABU};">Kode berlaku selama <b style="color:${TEKS};">5 menit</b></p>
    </td></tr>

    <tr><td style="padding:0 28px 28px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr><td style="background:#FFF4F4;border-left:4px solid ${MERAH};border-radius:8px;padding:12px 14px;font-size:12px;line-height:18px;color:${TEKS};">
          <b>Jaga kerahasiaan kode ini.</b> Jangan berikan kepada siapa pun, termasuk pihak yang mengaku dari ${esc(APP_NAME)}.
        </td></tr>
      </table>
    </td></tr>

    <tr><td align="center" style="background:#F8F8F8;padding:18px 28px;font-size:11px;line-height:17px;color:#8A8A8A;">
      Email ini dikirim otomatis, mohon tidak membalasnya.<br>
      Jika kamu tidak merasa memintanya, abaikan saja. Akunmu tetap aman.
    </td></tr>

  </table>
</td></tr>
</table>
</body>
</html>`;

  const text =
    `${APP_NAME}\n\n${judul}\n\n${penjelasan}\n\nKode kamu: ${kode}\nBerlaku selama 5 menit.\n\n` +
    `Jaga kerahasiaan kode ini dan jangan berikan kepada siapa pun.\n` +
    `Jika kamu tidak merasa memintanya, abaikan email ini. Akunmu tetap aman.`;

  return { subject, html, text };
}

async function kirimOtp(email, kode, tujuan) {
  if (!transporter) {
    // Mode uji: tidak ada email sungguhan, kode dicetak di terminal.
    console.log(`[MODE UJI] Kode OTP (${tujuan}) untuk ${email}: ${kode}`);
    return;
  }

  const { subject, html, text } = buatEmail(kode, tujuan, ADA_LOGO ? 'cid:logo' : null);
  await transporter.sendMail({
    from: `"${APP_NAME}" <${process.env.EMAIL_USER}>`,
    to: email,
    subject,
    text,
    html,
    attachments: ADA_LOGO ? [{ filename: 'logo.png', path: LOGO_PATH, cid: 'logo' }] : [],
  });
}

module.exports = { kirimOtp, buatEmail, LOGO_PATH };
