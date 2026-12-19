// Test müşterisi oluşturur (müşteri ekranını denemek için).
// Çalıştırma:  cd backend && node seed-test-musteri.js
// Giriş:       test@musteri.com  (ya da 05321234567)  /  Sifre: 123456
// Tekrar çalıştırmak güvenlidir; aynı müşteri güncellenir.

const mysql = require('mysql2/promise');
require('dotenv').config();

const MUSTERI = {
  ad_soyad: 'Ayşe Yılmaz',
  eposta: 'test@musteri.com',
  telefon: '05321234567',
  sifre: '123456',
  iskonto_orani: 10,
  adres: 'Çankaya / Ankara',
};

(async () => {
  let conn;
  try {
    conn = await mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASS,
      database: process.env.DB_NAME,
    });
    await conn.query(
      `INSERT INTO musteriler (ad_soyad, eposta, telefon, sifre, iskonto_orani, adres)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE ad_soyad = VALUES(ad_soyad), sifre = VALUES(sifre), iskonto_orani = VALUES(iskonto_orani), adres = VALUES(adres)`,
      [MUSTERI.ad_soyad, MUSTERI.eposta, MUSTERI.telefon, MUSTERI.sifre, MUSTERI.iskonto_orani, MUSTERI.adres],
    );
    console.log('✅ Test müşterisi hazır');
    console.log(`   Kullanıcı : ${MUSTERI.eposta}  (veya ${MUSTERI.telefon})`);
    console.log(`   Şifre     : ${MUSTERI.sifre}`);
    console.log(`   İskonto   : %${MUSTERI.iskonto_orani}`);
  } catch (err) {
    console.error('❌ Hata:', err.message);
    process.exitCode = 1;
  } finally {
    if (conn) await conn.end();
  }
})();
