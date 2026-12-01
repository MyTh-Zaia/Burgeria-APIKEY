// Template HTML email OTP. Edit desain di file ini; preview.js akan auto-reload.

function buatHtml({ appName, kode, tujuan, logoSrc }) {
  const judul = tujuan === 'reset' ? 'atur ulang kata sandi' : 'verifikasi akun';
  const heading = tujuan === 'reset' ? 'Reset Password' : 'Verifikasi Akun';

  return `
    <div style="background:#f4f4f4;padding:30px 12px;font-family:Arial,sans-serif;">
      <div style="max-width:460px;margin:auto;background:#ffffff;border-radius:14px;overflow:hidden;">

<div style="padding:40px 28px 0;text-align:center;">
  <img src="${logoSrc}" width="460" alt="${appName}"
    style="display:block;margin:0 auto;width:460px;max-width:80%;height:auto;border:0;">
</div>

        <div style="padding:30px 25px;text-align:center;">
          <h2 style="color:#222;margin-top:0;">${heading}</h2>

          <p style="color:#666;line-height:1.6;">
            Gunakan kode berikut untuk ${judul} akun ${appName} kamu.
          </p>

          <div style="background:#fff3e8;border:1px dashed #f28a36;
            border-radius:10px;padding:20px;margin:25px 0;">
            <div style="font-size:32px;font-weight:bold;letter-spacing:9px;
              color:#e66b20;">${kode}</div>
          </div>

          <p style="color:#555;font-size:13px;">
            Kode berlaku selama <b>5 menit</b>.
          </p>

          <p style="color:#888;font-size:12px;line-height:1.6;">
            Jangan bagikan kode ini kepada siapa pun.
            Jika kamu tidak merasa meminta kode ini, abaikan email ini.
          </p>
        </div>

        <div style="background:#171717;padding:18px;text-align:center;">
          <p style="color:#aaa;font-size:11px;margin:0;">
            © ${new Date().getFullYear()} ${appName}. All rights reserved.
          </p>
        </div>

      </div>
    </div>
  `;
}

module.exports = { buatHtml };
