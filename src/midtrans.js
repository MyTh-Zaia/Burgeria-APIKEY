// Memakai fetch bawaan Node (butuh Node 18 atau lebih baru)
const SNAP_URL = 'https://app.sandbox.midtrans.com/snap/v1/transactions';
const API_URL = 'https://api.sandbox.midtrans.com/v2';

function header() {
  const key = process.env.MIDTRANS_SERVER_KEY;
  if (!key) throw new Error('MIDTRANS_SERVER_KEY belum diisi di .env');
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: 'Basic ' + Buffer.from(key + ':').toString('base64'),
  };
}

// Minta token halaman pembayaran (Snap). Total harus sama dengan jumlah item_details.
async function buatTransaksi({ orderId, total, nama, email, items }) {
  const res = await fetch(SNAP_URL, {
    method: 'POST',
    headers: header(),
    body: JSON.stringify({
      transaction_details: { order_id: orderId, gross_amount: total },
      customer_details: { first_name: nama, email },
      item_details: items.map((i) => ({
        id: String(i.id),
        price: i.harga,
        quantity: i.jumlah,
        name: String(i.nama).slice(0, 50),
      })),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.error_messages || []).join(', ') || `HTTP ${res.status}`);
  return data; // { token, redirect_url }
}

// Cek status transaksi ke Midtrans
async function ambilStatus(orderId) {
  const res = await fetch(`${API_URL}/${encodeURIComponent(orderId)}/status`, { headers: header() });
  return res.json(); // status_code "404" = belum ada percobaan pembayaran
}

async function batalkanTransaksi(orderId) {
  const res = await fetch(`${API_URL}/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    headers: header(),
  });
  return res.json();
}

module.exports = { buatTransaksi, ambilStatus, batalkanTransaksi };