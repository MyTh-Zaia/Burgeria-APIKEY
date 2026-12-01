// Live preview desain email OTP, tanpa kirim email.
// Jalankan:  node preview.js   lalu buka http://localhost:3000
//   http://localhost:3000/?tujuan=reset      -> versi reset password
//   http://localhost:3000/?kode=123456       -> ganti kode contoh
// Simpan emailTemplate.js (atau ganti logo.png) -> browser reload otomatis.

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const APP_NAME = process.env.APP_NAME || 'Burgeria';
const TEMPLATE = path.join(__dirname, 'emailTemplate.js');
const LOGO = path.join(__dirname, '../assets/logo.png');

function versi() {
  return [TEMPLATE, LOGO]
    .map((f) => {
      try { return fs.statSync(f).mtimeMs; } catch { return 0; }
    })
    .join('-');
}

const reloadScript = `
<script>
  let v = null;
  setInterval(async () => {
    try {
      const t = await (await fetch('/__v')).text();
      if (v !== null && t !== v) location.reload();
      v = t;
    } catch (e) {}
  }, 600);
</script>`;

http
  .createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);

    if (url.pathname === '/__v') {
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      return res.end(versi());
    }

    if (url.pathname === '/logo.png') {
      return fs.readFile(LOGO, (err, data) => {
        if (err) {
          res.writeHead(404);
          return res.end('logo.png tidak ketemu di ' + LOGO);
        }
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
        res.end(data);
      });
    }

    if (url.pathname === '/') {
      // Baca template segar setiap request supaya edit langsung kelihatan.
      delete require.cache[require.resolve('./emailTemplate')];
      const { buatHtml } = require('./emailTemplate');

      const html = buatHtml({
        appName: APP_NAME,
        kode: url.searchParams.get('kode') || '9516',
        tujuan: url.searchParams.get('tujuan') === 'reset' ? 'reset' : 'verifikasi',
        logoSrc: '/logo.png',
      });

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(
        `<!doctype html><html><head><meta charset="utf-8">` +
          `<meta name="viewport" content="width=device-width,initial-scale=1">` +
          `<title>Preview email</title></head>` +
          `<body style="margin:0;background:#e9e9e9;">${html}${reloadScript}</body></html>`
      );
    }

    res.writeHead(404);
    res.end('Not found');
  })
  .listen(PORT, () => console.log(`Preview jalan di http://localhost:${PORT}`));
