const pool = require('./db');
const { ambilStatus, batalkanTransaksi } = require('./midtrans');

// status Midtrans -> nilai status_bayar di tabel pembayaran
const GAGAL = { cancel: 'dibatalkan', deny: 'gagal', failure: 'gagal', expire: 'kedaluwarsa' };

async function sinkron(idPesanan) {
  try {
    const [rows] = await pool.query(
      `SELECT b.order_id_gateway, b.batas_bayar, p.total_harga
       FROM pembayaran b JOIN pesanan p ON p.id_pesanan = b.id_pesanan
       WHERE b.id_pesanan = ? AND b.metode = 'online' AND b.status_bayar = 'menunggu'`,
      [idPesanan]
    );
    if (!rows.length) return;
    const r = rows[0];
    const d = await ambilStatus(r.order_id_gateway);

    let hasil = null;
    if (d.status_code === '404') {
      // belum ada percobaan bayar; kedaluwarsa kalau batas waktu terlewat
      if (r.batas_bayar && new Date(r.batas_bayar) < new Date()) hasil = 'kedaluwarsa';
    } else {
      const ts = d.transaction_status;
      if (ts === 'settlement' || (ts === 'capture' && d.fraud_status === 'accept')) hasil = 'lunas';
      else if (GAGAL[ts]) hasil = GAGAL[ts];
    }
    if (!hasil) return; // masih menunggu

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      if (hasil === 'lunas') {
        await conn.query(
          `UPDATE pembayaran
           SET status_bayar = 'lunas', jumlah_bayar = ?, waktu_bayar = NOW(),
               transaction_id = ?, tipe_pembayaran = ?
           WHERE id_pesanan = ? AND status_bayar = 'menunggu'`,
          [r.total_harga, d.transaction_id || null, d.payment_type || null, idPesanan]
        );
        await conn.query(
          "UPDATE pesanan SET status = 'diproses' WHERE id_pesanan = ? AND status = 'menunggu'",
          [idPesanan]
        );
      } else {
        const [u] = await conn.query(
          "UPDATE pembayaran SET status_bayar = ? WHERE id_pesanan = ? AND status_bayar = 'menunggu'",
          [hasil, idPesanan]
        );
        if (u.affectedRows) {
          const [p] = await conn.query(
            "UPDATE pesanan SET status = 'dibatalkan' WHERE id_pesanan = ? AND status = 'menunggu'",
            [idPesanan]
          );
          if (p.affectedRows) {
            // stok dikembalikan
            await conn.query(
              `UPDATE menu m JOIN detail_pesanan d ON d.id_menu = m.id_menu
               SET m.stok = m.stok + d.jumlah WHERE d.id_pesanan = ?`,
              [idPesanan]
            );
          }
        }
      }
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('Sinkron pembayaran gagal:', err.message);
  }
}

async function sinkronBanyak(idUser) {
  const [rows] = await pool.query(
    `SELECT b.id_pesanan FROM pembayaran b JOIN pesanan p ON p.id_pesanan = b.id_pesanan
     WHERE b.metode = 'online' AND b.status_bayar = 'menunggu' ${idUser ? 'AND p.id_user = ?' : ''}
     LIMIT 20`,
    idUser ? [idUser] : []
  );
  await Promise.all(rows.map((r) => sinkron(r.id_pesanan)));
}

const sinkronUser = (idUser) => sinkronBanyak(idUser);
const sinkronSemua = () => sinkronBanyak(null);

// Setelah pesanan dibatalkan di database, batalkan juga transaksinya di Midtrans
async function batalkanDiMidtrans(idPesanan) {
  try {
    const [rows] = await pool.query(
      `SELECT order_id_gateway FROM pembayaran
       WHERE id_pesanan = ? AND metode = 'online' AND status_bayar = 'dibatalkan'`,
      [idPesanan]
    );
    if (rows.length && rows[0].order_id_gateway) await batalkanTransaksi(rows[0].order_id_gateway);
  } catch (err) {
    console.error('Batal di Midtrans gagal:', err.message);
  }
}

module.exports = { sinkron, sinkronUser, sinkronSemua, batalkanDiMidtrans };