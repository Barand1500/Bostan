const express = require('express'); 
const mysql = require('mysql2');
const cors = require('cors');
const dotenv = require('dotenv');
const { Resend } = require('resend');
const fs = require('fs');
const path = require('path');
dotenv.config();

// Mail Yapilandirmasi - Resend API
// Not: Gercek gonderim icin .env dosyasina RESEND_API_KEY eklenmelidir.
// Ucretsiz kayit: https://resend.com - Gunluk 100 email ucretsiz
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

let resetCodes = {}; // { email: { code, expires } }

// Gunluk email limiti takibi (Resend ucretsiz: 100/gun)
const EMAIL_COUNT_FILE = path.join(__dirname, 'email-count.json');
const DAILY_EMAIL_LIMIT = 100;

function loadEmailCount() {
  try {
    if (fs.existsSync(EMAIL_COUNT_FILE)) {
      const data = JSON.parse(fs.readFileSync(EMAIL_COUNT_FILE, 'utf8'));
      return data;
    }
  } catch (e) {
    console.error('Email sayaci okuma hatasi:', e);
  }
  return { count: 0, date: new Date().toDateString() };
}

function saveEmailCount(data) {
  try {
    fs.writeFileSync(EMAIL_COUNT_FILE, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('Email sayaci yazma hatasi:', e);
  }
}

let dailyEmailCount = loadEmailCount();

function checkDailyLimit() {
  const today = new Date().toDateString();
  if (dailyEmailCount.date !== today) {
    // Yeni gun, sayaci sifirla
    dailyEmailCount = { count: 0, date: today };
    saveEmailCount(dailyEmailCount);
  }
  if (dailyEmailCount.count >= DAILY_EMAIL_LIMIT) {
    return { allowed: false, remaining: 0 };
  }
  return { allowed: true, remaining: DAILY_EMAIL_LIMIT - dailyEmailCount.count };
}

const multer = require('multer');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const { createLicenseService } = require('./services/licenseService');

const JWT_ADMIN_SECRET = process.env.JWT_SECRET || 'bostan_local_admin_secret_fallback';
const ADMIN_COOKIE_NAME = 'bostan_admin_token';

function createRateLimiter({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || 'unknown';
    const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) {
      return res.status(429).json({ error: 'Çok fazla deneme yaptınız. Lütfen daha sonra tekrar deneyin.' });
    }
    arr.push(now);
    hits.set(key, arr);
    next();
  };
}

function requireAdmin(req, res, next) {
  const token = req.cookies?.[ADMIN_COOKIE_NAME];
  if (!token) return res.status(403).json({ error: 'Bu işlem için yönetici yetkisi gereklidir.' });
  try {
    const decoded = jwt.verify(token, JWT_ADMIN_SECRET);
    if (decoded?.role !== 'admin') {
      return res.status(403).json({ error: 'Bu işlem için yönetici yetkisi gereklidir.' });
    }
    req.adminUser = decoded;
    next();
  } catch {
    return res.status(403).json({ error: 'Oturum geçersiz veya süresi dolmuş. Lütfen tekrar giriş yapın.' });
  }
}

// Sipariş listesi: yönetici ya da "orders" yetkisi olan personel (oturum çerezi gerekir)
function requireOrdersAccess(req, res, next) {
  const token = req.cookies?.[ADMIN_COOKIE_NAME];
  if (!token) return res.status(401).json({ error: 'Oturum bulunamadı. Çıkış yapıp yeniden giriş yapın.', code: 'NO_SESSION' });
  let decoded;
  try { decoded = jwt.verify(token, JWT_ADMIN_SECRET); }
  catch { return res.status(401).json({ error: 'Oturum süresi dolmuş. Çıkış yapıp yeniden giriş yapın.', code: 'NO_SESSION' }); }
  if (decoded?.role === 'admin') return next();
  if (decoded?.role === 'staff') {
    return db.query("SELECT 1 FROM personel_yetkileri WHERE personel_id = ? AND sayfa_adi = 'orders' LIMIT 1", [decoded.id], (err, rows) => {
      if (!err && rows && rows.length > 0) return next();
      return res.status(403).json({ error: 'Siparişleri görme yetkiniz yok.' });
    });
  }
  return res.status(403).json({ error: 'Siparişleri görme yetkiniz yok.' });
}

const app = express();
app.set('trust proxy', 1);
app.use(cors({
  origin: true, // veya spesifik origin: 'http://localhost:5173'
  credentials: true // Cookie göndermek için gerekli
}));
app.use(cookieParser());
app.use(express.json({ limit: '50mb' }));
app.use(express.text({ limit: '50mb', type: 'text/plain' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Uploads klasörleri
const uploadsUrunDir = path.join(__dirname, 'uploads', 'urunler');
const uploadsMarkaDir = path.join(__dirname, 'uploads', 'markalar');
if (!fs.existsSync(uploadsUrunDir)) fs.mkdirSync(uploadsUrunDir, { recursive: true });
if (!fs.existsSync(uploadsMarkaDir)) fs.mkdirSync(uploadsMarkaDir, { recursive: true });

// Statik dosya sunumu (/api/uploads production'da nginx proxy ile backend'e gider)
const uploadsStatic = express.static(path.join(__dirname, 'uploads'));
app.use('/api/uploads', uploadsStatic);
app.use('/uploads', uploadsStatic);

// --- SAĞLIK KONTROLÜ & LİSANS PUBLIC UÇLARI (Middleware öncesi muaf) ---
let licenseService = null;
const refreshLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 20 });
const activateLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 10 });

const healthHandler = (_req, res) => res.json({ ok: true });
app.get('/health', healthHandler);
app.get('/api/health', healthHandler);

app.post('/api/logout', (_req, res) => {
  res.clearCookie(ADMIN_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
  });
  res.json({ ok: true });
});

const publicLicenseGetHandler = async (req, res) => {
  try {
    if (!licenseService) return res.status(503).json({ error: 'Lisans servisi başlatılıyor.' });
    const raw = await licenseService.getStatus({ forceRefresh: false });
    const checked = licenseService.applyIpCheck(raw, req.ip);
    res.json(checked);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
const publicLicenseRefreshHandler = async (req, res) => {
  try {
    if (!licenseService) return res.status(503).json({ error: 'Lisans servisi başlatılıyor.' });
    const raw = await licenseService.getStatus({ forceRefresh: true });
    const checked = licenseService.applyIpCheck(raw, req.ip);
    res.json(checked);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
const publicLicenseActivateHandler = async (req, res) => {
  try {
    if (!licenseService) return res.status(503).json({ error: 'Lisans servisi başlatılıyor.' });
    const result = await licenseService.activateKey(req.body?.expectedKey, req.ip);
    return res.status(result.httpStatus || 200).json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
};

app.get('/api/public/license', publicLicenseGetHandler);
app.get('/public/license', publicLicenseGetHandler);
app.post('/api/public/license/refresh', refreshLimiter, publicLicenseRefreshHandler);
app.post('/public/license/refresh', refreshLimiter, publicLicenseRefreshHandler);
app.post('/api/public/license/activate', activateLimiter, publicLicenseActivateHandler);
app.post('/public/license/activate', activateLimiter, publicLicenseActivateHandler);

// Lisans doğrulama middleware'i (/api/health, /api/uploads, /api/public/license*, /api/logout muaf)
app.use('/api', async (req, res, next) => {
  if (!licenseService) return next();
  try {
    const raw = await licenseService.getStatus({ forceRefresh: false });
    const checked = licenseService.applyIpCheck(raw, req.ip);
    if (checked.enabled && !checked.valid) {
      return res.status(403).json({
        code: 'LICENSE_INVALID',
        message: checked.message,
        details: checked,
      });
    }
    req.licenseStatus = checked;
    next();
  } catch (err) {
    return res.status(403).json({
      code: 'LICENSE_INVALID',
      message: 'Lisans doğrulaması sırasında hata oluştu.',
      details: { enabled: true, valid: false, reason: 'SERVER_UNREACHABLE', message: err.message },
    });
  }
});

/** Veritabanındaki görsel yolunu /uploads/... formatına çevirir */
function normalizeGorselDbPath(gorselYolu) {
  if (!gorselYolu || typeof gorselYolu !== 'string') return null;
  let p = gorselYolu.trim();
  if (p.startsWith('/api/uploads/')) p = p.replace(/^\/api/, '');
  if (p.startsWith('uploads/')) p = `/${p}`;
  return p.startsWith('/uploads/') ? p : null;
}

/** DB yolundan disk üzerindeki tam dosya yolunu üretir */
function gorselPathToFilesystem(gorselYolu) {
  const normalized = normalizeGorselDbPath(gorselYolu);
  if (!normalized) return null;
  return path.join(__dirname, normalized.replace(/^\//, ''));
}

function isValidGorselDataUrl(s) {
  return typeof s === 'string' && /^data:image\/[^;]+;base64,[A-Za-z0-9+/=\s]+$/.test(s.trim());
}

function bufferToDataUrl(buffer, filepath) {
  let ext = path.extname(filepath || '').replace('.', '').toLowerCase() || 'jpeg';
  if (ext === 'jpg') ext = 'jpeg';
  const mime = `image/${ext}`;
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

function findGorselFileInDir(dir, id, prefix) {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir);
  const hit = files.find((f) => f.startsWith(`${prefix}_${id}_`) || f.startsWith(`${prefix}_${id}.`));
  return hit ? path.join(dir, hit) : null;
}

// Multer yapılandırması
const urunStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsUrunDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `urun_${Date.now()}${ext}`);
  }
});
const markaStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsMarkaDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `marka_${Date.now()}${ext}`);
  }
});
const uploadUrun = multer({ storage: urunStorage, limits: { fileSize: 5 * 1024 * 1024 } });
const uploadMarka = multer({ storage: markaStorage, limits: { fileSize: 5 * 1024 * 1024 } });

// Ürün görseli yükleme
app.post('/api/upload/urun', uploadUrun.single('gorsel'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Dosya yüklenemedi.' });
  try { fs.chmodSync(req.file.path, 0o644); } catch {}
  res.json({ url: `/uploads/urunler/${req.file.filename}` });
});

// Marka görseli yükleme
app.post('/api/upload/marka', uploadMarka.single('gorsel'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Dosya yüklenemedi.' });
  try { fs.chmodSync(req.file.path, 0o644); } catch {}
  res.json({ url: `/uploads/markalar/${req.file.filename}` });
});

// Veritabani Baglantisi
const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// Baglantiyi Test Et
db.getConnection((err, connection) => {
  if (err) {
    console.error('❌ Veritabani baglanti hatasi:', err.message);
  } else {
    console.log('✅ MySQL Veritabanina basariyla baglanildi: ' + process.env.DB_NAME);
    connection.release();
  }
});

// DB'yi app.locals'a ata (route'lardan erişim için)
app.locals.db = db;

// Lisans doğrulama servisini başlat (site_settings tablosu kullanılır, yeni migration gerekmez)
licenseService = createLicenseService({ db });

const adminLicenseGetHandler = async (req, res) => {
  try {
    const info = await licenseService.getAdminInfo(req.ip);
    const [[row]] = await db.promise().query('SELECT COUNT(*) AS cnt FROM personeller');
    res.json({
      fields: info.fields,
      status: info.status,
      usage: { activeStaffCount: Number(row?.cnt || 0) },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
const adminLicensePutHandler = async (req, res) => {
  try {
    const result = await licenseService.updateAdminKey(req.body?.expectedKey, req.ip);
    if (!result.ok) {
      return res.status(result.httpStatus || 400).json(result);
    }
    const [[row]] = await db.promise().query('SELECT COUNT(*) AS cnt FROM personeller');
    res.json({
      ok: true,
      fields: result.fields,
      status: result.status,
      usage: { activeStaffCount: Number(row?.cnt || 0) },
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
};
app.get('/api/license/info', requireAdmin, adminLicenseGetHandler);
app.get('/license/info', requireAdmin, adminLicenseGetHandler);
app.put('/api/license/info', requireAdmin, adminLicensePutHandler);
app.put('/license/info', requireAdmin, adminLicensePutHandler);

// Startup migration: Yeni kolonlari ekle (MySQL uyumlu, kolon varsa sessizce atla)
['bilgi_guncelleme_tarihi'].forEach(col => {
  db.query(`ALTER TABLE urunler ADD COLUMN ${col} TIMESTAMP NULL DEFAULT NULL`, (err) => {
    if (err && err.code !== 'ER_DUP_FIELDNAME') {
      console.warn(`Migration uyarisi (${col}):`, err.message);
    } else if (!err) {
      console.log(`✅ Migration: ${col} kolonu eklendi`);
    }
  });
});

// Startup migration: personeller tablosuna eposta kolonu ekle
db.query('ALTER TABLE personeller ADD COLUMN eposta VARCHAR(255) DEFAULT NULL', (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') {
    console.warn('Migration uyarisi (personeller.eposta):', err.message);
  } else if (!err) {
    console.log('✅ Migration: personeller.eposta kolonu eklendi');
  }
});

// Startup migration: site_settings tablosu oluştur
db.query(`CREATE TABLE IF NOT EXISTS site_settings (
  \`key\` VARCHAR(100) PRIMARY KEY,
  \`value\` MEDIUMTEXT
)`, (err) => {
  if (err) { console.warn('site_settings tablo oluşturma hatası:', err.message); return; }
  // Varsayılan değerleri ekle (INSERT IGNORE: varsa atla)
  const defaults = [
    ['site_adi', 'Bostan Manav'],
    ['logo', ''],
    ['favicon', ''],
    ['gorsel_kayit_tipi', 'veritabani'],
    ['varsayilan_urun_resmi', '🍎'],
    ['stok_yok_goster', '0'],
    ['stok_yok_tipi', 'metin'],
    ['stok_yok_mesaj', 'Stok Yok'],
    ['stok_yok_gorsel', '✕'],
    ['stok_yok_konum', 'ust'],
    ['stok_yok_metin_kalin', 'extra'],
    ['stok_yok_gorsel_boyut', '100'],
    ['stok_yok_metin_arkaplan', '#dc2626'],
    ['stok_yok_metin_renk', '#ffffff'],
    ['musteri_gorunum_ayarlari', JSON.stringify({
      stok_kodu: true,
      barkod: false,
      koli_ici_adet: true,
      adet_gr: true,
      aciklama: true,
      stok_miktari: false,
      kdv: true,
      son_guncelleme: true
    })]
  ];
  defaults.forEach(([k, v]) => {
    db.query('INSERT IGNORE INTO site_settings (`key`, `value`) VALUES (?, ?)', [k, v]);
  });
});

// --- SİTE AYARLARI API ---
app.get('/api/ayarlar', (req, res) => {
  db.query("SELECT `key`, `value` FROM site_settings WHERE `key` != 'lisans_ayarlari'", (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const settings = {};
    rows.forEach(r => { settings[r.key] = r.value; });
    res.json(settings);
  });
});

// Çift yanıt gönderme ve çökme hatası düzeltildi (Promise.all yapısına geçildi)
app.put('/api/ayarlar', async (req, res) => {
  const { site_adi, logo, favicon, gorsel_kayit_tipi, iskonto_sirasi, varsayilan_urun_resmi, varsayilan_gorsel_tipi, varsayilan_gorsel_url, musteri_gorunum_ayarlari, stok_yok_goster, stok_yok_tipi, stok_yok_mesaj, stok_yok_gorsel, stok_yok_konum, stok_yok_metin_kalin, stok_yok_gorsel_boyut, stok_yok_metin_arkaplan, stok_yok_metin_renk, siparis_eposta, siparis_whatsapp, siparis_notu } = req.body;
  const updates = [];
  if (siparis_eposta !== undefined) updates.push(['siparis_eposta', String(siparis_eposta).trim()]);
  if (siparis_whatsapp !== undefined) updates.push(['siparis_whatsapp', String(siparis_whatsapp).trim()]);
  if (siparis_notu !== undefined) updates.push(['siparis_notu', String(siparis_notu).slice(0, 300)]);
  // Firma kartı (herkese açık sayfa + QR)
  const kartMetin = { kart_site_adresi: 200, kart_tanitim: 300, kart_telefon: 40, kart_adres: 240 };
  for (const [k, max] of Object.entries(kartMetin)) {
    if (req.body[k] !== undefined) updates.push([k, String(req.body[k]).trim().slice(0, max)]);
  }
  for (const k of ['kart_acik', 'kart_stok_gizle', 'kart_fiyat_goster']) {
    if (req.body[k] !== undefined) updates.push([k, String(req.body[k]) === '1' ? '1' : '0']);
  }
  if (site_adi !== undefined) updates.push(['site_adi', site_adi]);
  if (logo !== undefined) updates.push(['logo', logo]);
  if (favicon !== undefined) updates.push(['favicon', favicon]);
  if (gorsel_kayit_tipi !== undefined) updates.push(['gorsel_kayit_tipi', gorsel_kayit_tipi]);
  if (iskonto_sirasi !== undefined) updates.push(['iskonto_sirasi', iskonto_sirasi]);
  if (varsayilan_urun_resmi !== undefined) updates.push(['varsayilan_urun_resmi', varsayilan_urun_resmi]);
  if (varsayilan_gorsel_tipi !== undefined) updates.push(['varsayilan_gorsel_tipi', varsayilan_gorsel_tipi]);
  if (varsayilan_gorsel_url !== undefined) updates.push(['varsayilan_gorsel_url', varsayilan_gorsel_url]);
  if (musteri_gorunum_ayarlari !== undefined) updates.push(['musteri_gorunum_ayarlari', typeof musteri_gorunum_ayarlari === 'string' ? musteri_gorunum_ayarlari : JSON.stringify(musteri_gorunum_ayarlari)]);
  if (stok_yok_goster !== undefined) updates.push(['stok_yok_goster', stok_yok_goster]);
  if (stok_yok_tipi !== undefined) updates.push(['stok_yok_tipi', stok_yok_tipi]);
  if (stok_yok_mesaj !== undefined) updates.push(['stok_yok_mesaj', stok_yok_mesaj]);
  if (stok_yok_gorsel !== undefined) updates.push(['stok_yok_gorsel', stok_yok_gorsel]);
  if (stok_yok_konum !== undefined) updates.push(['stok_yok_konum', stok_yok_konum]);
  if (stok_yok_metin_kalin !== undefined) updates.push(['stok_yok_metin_kalin', stok_yok_metin_kalin]);
  if (stok_yok_gorsel_boyut !== undefined) updates.push(['stok_yok_gorsel_boyut', String(stok_yok_gorsel_boyut)]);
  if (stok_yok_metin_arkaplan !== undefined) updates.push(['stok_yok_metin_arkaplan', stok_yok_metin_arkaplan]);
  if (stok_yok_metin_renk !== undefined) updates.push(['stok_yok_metin_renk', stok_yok_metin_renk]);
  
  if (updates.length === 0) return res.json({ success: true });

  try {
    const promises = updates.map(([k, v]) => {
      return db.promise().query(
        'INSERT INTO site_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = ?', 
        [k, v, v]
      );
    });
    await Promise.all(promises);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ===================== SİPARİŞ (müşteri sepeti) =====================
// Müşteri sepetini "Siparişi yolla" ile yöneticinin ayarladığı e-postaya (Resend) ya da
// WhatsApp numarasına (müşterinin WhatsApp'ında hazır mesaj) gönderir. Her sipariş kayıt altına alınır.
db.query(`CREATE TABLE IF NOT EXISTS siparisler (
  id INT AUTO_INCREMENT PRIMARY KEY,
  musteri_id INT NOT NULL,
  kanal ENUM('eposta','whatsapp') NOT NULL,
  toplam_tl DECIMAL(14,2) NOT NULL DEFAULT 0,
  kazanc_tl DECIMAL(14,2) NOT NULL DEFAULT 0,
  kalemler LONGTEXT NOT NULL,
  notlar VARCHAR(1000) NULL,
  olusturma_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX (musteri_id)
)`, (err) => { if (err) console.warn('siparisler tablo oluşturma hatası:', err.message); });

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tl = (n) => Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const miktarYaz = (n) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 3 });

function siparisMailHtml({ no, siteAdi, musteri, kalemler, toplam, kazanc, notlar }) {
  const satirlar = kalemler.map(k => `
    <tr>
      <td style="padding:12px 0;border-bottom:1px dashed #e3d5bb">
        <div style="font-weight:700;color:#2b2118;font-size:15px">${esc(k.ad)}</div>
        <div style="color:#8a7a62;font-size:12px">${k.stokKodu ? esc(k.stokKodu) + ' · ' : ''}${tl(k.birimFiyat)} ${esc(k.sembol)} / ${esc(k.birim)}${k.kazanc > 0 ? ' · <span style="color:#3f7a34">size özel</span>' : ''}</div>
      </td>
      <td style="padding:12px 8px;border-bottom:1px dashed #e3d5bb;text-align:center;white-space:nowrap;font-weight:700;color:#2b2118">${miktarYaz(k.miktar)} ${esc(k.birim)}</td>
      <td style="padding:12px 0;border-bottom:1px dashed #e3d5bb;text-align:right;white-space:nowrap">
        <div style="font-weight:800;color:#2b2118">${tl(k.tutar)} ${esc(k.sembol)}</div>
        ${k.kazanc > 0 ? `<div style="color:#b3a284;font-size:12px;text-decoration:line-through">${tl(k.listeTutar)} ${esc(k.sembol)}</div>` : ''}
      </td>
    </tr>`).join('');
  return `<!doctype html><html><body style="margin:0;background:#efe6d6;padding:24px 12px;font-family:Segoe UI,Arial,sans-serif">
  <div style="max-width:600px;margin:auto;background:#fffdf8;border-radius:18px;overflow:hidden;box-shadow:0 10px 30px rgba(60,35,10,.15)">
    <div style="background:#c9a678;padding:26px 28px">
      <div style="font-size:13px;letter-spacing:3px;color:#5a4529;font-weight:700">${esc(siteAdi).toUpperCase()} · YENİ SİPARİŞ</div>
      <div style="font-size:30px;font-weight:800;color:#2b2118;margin-top:6px">#${no}</div>
      <div style="color:#4c3a22;font-size:14px;margin-top:4px">${new Date().toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' })}</div>
    </div>
    <div style="padding:22px 28px 6px">
      <div style="background:#f6f0e4;border-radius:12px;padding:14px 16px;font-size:14px;color:#2b2118;line-height:1.6">
        <b style="font-size:16px">${esc(musteri.ad)}</b><br>
        ${musteri.telefon ? '📞 ' + esc(musteri.telefon) + '<br>' : ''}${musteri.eposta ? '✉️ ' + esc(musteri.eposta) + '<br>' : ''}${musteri.adres ? '📍 ' + esc(musteri.adres) : ''}
      </div>
      <table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:14px">${satirlar}</table>
      <table style="width:100%;margin:16px 0 8px;font-size:15px">
        ${kazanc > 0 ? `<tr><td style="color:#3f7a34;padding:3px 0">Size özel indirim</td><td style="text-align:right;color:#3f7a34;font-weight:700">−${tl(kazanc)} ₺</td></tr>` : ''}
        <tr><td style="font-size:18px;font-weight:800;color:#2b2118;padding-top:6px">Toplam</td><td style="text-align:right;font-size:22px;font-weight:800;color:#c8372b;padding-top:6px">${tl(toplam)} ₺</td></tr>
      </table>
      ${notlar ? `<div style="margin:14px 0;padding:12px 14px;border-left:4px solid #c8372b;background:#fbf3e6;border-radius:8px;color:#2b2118"><b>Sipariş notu:</b><br>${esc(notlar).replace(/\n/g, '<br>')}</div>` : ''}
    </div>
    <div style="padding:14px 28px 24px;color:#8a7a62;font-size:12px">Bu e-postayı yanıtlayarak doğrudan müşteriye yazabilirsiniz. Tutarlar müşterinin sipariş anında gördüğü fiyatlardır; döviz kalemleri TL karşılığıyla toplanmıştır.</div>
  </div></body></html>`;
}

// Yönetici ekranı için: e-posta servisi çalışıyor mu?
app.get('/api/siparis/durum', (req, res) => {
  res.json({ eposta_servisi: !!resend });
});

app.post('/api/siparis', async (req, res) => {
  try {
    const { musteriId, kanal, kalemler, notlar } = req.body || {};
    if (!['eposta', 'whatsapp'].includes(kanal)) return res.status(400).json({ error: 'Geçersiz gönderim kanalı.' });
    if (!Array.isArray(kalemler) || kalemler.length === 0) return res.status(400).json({ error: 'Sepet boş.' });
    if (kalemler.length > 500) return res.status(400).json({ error: 'Sepette çok fazla kalem var.' });

    const [mRows] = await db.promise().query('SELECT id, ad_soyad, telefon, eposta, adres FROM musteriler WHERE id = ?', [musteriId]);
    if (mRows.length === 0) return res.status(404).json({ error: 'Müşteri bulunamadı.' });
    const m = mRows[0];

    // Ürün adları ve stok kodları veritabanından
    const ids = [...new Set(kalemler.map(k => Number(k.urunId)).filter(Boolean))];
    const [uRows] = ids.length ? await db.promise().query('SELECT id, urun_adi, stok_kodu FROM urunler WHERE id IN (?)', [ids]) : [[]];
    const urunMap = new Map(uRows.map(u => [u.id, u]));

    const temiz = [];
    for (const k of kalemler) {
      const u = urunMap.get(Number(k.urunId));
      const miktar = Number(k.miktar);
      const birimFiyat = Number(k.birimFiyat);
      const listeFiyat = Math.max(Number(k.listeFiyat) || birimFiyat, birimFiyat);
      const kur = Number(k.kur) > 0 ? Number(k.kur) : 1;
      if (!u || !(miktar > 0) || miktar > 1e6 || !(birimFiyat >= 0)) continue;
      temiz.push({
        urunId: u.id, ad: u.urun_adi, stokKodu: u.stok_kodu || '', birim: String(k.birim || 'adet').slice(0, 30),
        sembol: String(k.sembol || '₺').slice(0, 6), kur, miktar, birimFiyat, listeFiyat,
        tutar: miktar * birimFiyat, listeTutar: miktar * listeFiyat, kazanc: miktar * (listeFiyat - birimFiyat),
      });
    }
    if (temiz.length === 0) return res.status(400).json({ error: 'Sepetteki ürünler bulunamadı.' });

    const toplam = temiz.reduce((s, k) => s + k.tutar * k.kur, 0);
    const kazanc = temiz.reduce((s, k) => s + k.kazanc * k.kur, 0);
    const not = notlar ? String(notlar).slice(0, 1000) : null;

    const [ayar] = await db.promise().query("SELECT `key`, `value` FROM site_settings WHERE `key` IN ('site_adi','siparis_eposta','siparis_whatsapp')");
    const a = Object.fromEntries(ayar.map(r => [r.key, r.value]));
    if (kanal === 'eposta' && !a.siparis_eposta) return res.status(400).json({ error: 'Sipariş e-postası ayarlanmamış.' });
    if (kanal === 'whatsapp' && !a.siparis_whatsapp) return res.status(400).json({ error: 'Sipariş WhatsApp numarası ayarlanmamış.' });

    let mailHtml = null;
    if (kanal === 'eposta') {
      if (!resend) return res.status(503).json({ error: 'E-posta servisi şu an çalışmıyor.' });
      if (!checkDailyLimit().allowed) return res.status(429).json({ error: 'Bugünlük e-posta gönderim sınırına ulaşıldı.' });
    }

    const [ins] = await db.promise().query(
      'INSERT INTO siparisler (musteri_id, kanal, toplam_tl, kazanc_tl, kalemler, notlar) VALUES (?, ?, ?, ?, ?, ?)',
      [m.id, kanal, toplam.toFixed(2), kazanc.toFixed(2), JSON.stringify(temiz), not]
    );
    const no = String(ins.insertId).padStart(6, '0');

    if (kanal === 'eposta') {
      const alicilar = a.siparis_eposta.split(/[,;\s]+/).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
      mailHtml = siparisMailHtml({ no, siteAdi: a.site_adi || 'Bostan', musteri: { ad: m.ad_soyad, telefon: m.telefon, eposta: m.eposta, adres: m.adres }, kalemler: temiz, toplam, kazanc, notlar: not });
      try {
        await resend.emails.send({
          from: process.env.MAIL_FROM || 'Bostan Manav <onboarding@resend.dev>',
          to: alicilar,
          ...(m.eposta ? { reply_to: m.eposta } : {}),
          subject: `🧺 Yeni sipariş #${no} — ${m.ad_soyad} · ${tl(toplam)} ₺`,
          html: mailHtml,
        });
        dailyEmailCount.count++;
        saveEmailCount(dailyEmailCount);
      } catch (e) {
        console.error('[SİPARİŞ] e-posta gönderilemedi:', e.message);
        await db.promise().query('DELETE FROM siparisler WHERE id = ?', [ins.insertId]);
        return res.status(502).json({ error: 'Sipariş e-postası gönderilemedi. Lütfen tekrar deneyin.' });
      }
    }

    res.json({ success: true, no, toplam: Number(toplam.toFixed(2)), kazanc: Number(kazanc.toFixed(2)) });
  } catch (err) {
    console.error('[SİPARİŞ] hata:', err.message);
    res.status(500).json({ error: 'Sipariş alınamadı.' });
  }
});

// Yönetici paneli: sipariş listesi (en yeni önce). ?limit=300 (en çok 1000)
app.get('/api/siparisler', requireOrdersAccess, async (req, res) => {
  try {
    const limit = Math.min(1000, Math.max(1, parseInt(req.query.limit, 10) || 300));
    const [rows] = await db.promise().query(
      `SELECT s.id, s.musteri_id, s.kanal, s.toplam_tl, s.kazanc_tl, s.kalemler, s.notlar, s.olusturma_tarihi,
              m.ad_soyad, m.telefon, m.eposta, m.adres
       FROM siparisler s LEFT JOIN musteriler m ON m.id = s.musteri_id
       ORDER BY s.id DESC LIMIT ?`, [limit]);
    res.json(rows.map(r => {
      let kalemler = [];
      try { kalemler = JSON.parse(r.kalemler) || []; } catch { /* bozuk kayıt: boş göster */ }
      return {
        id: r.id, no: String(r.id).padStart(6, '0'), musteriId: r.musteri_id, kanal: r.kanal,
        toplam: Number(r.toplam_tl), kazanc: Number(r.kazanc_tl), notlar: r.notlar || null, tarih: r.olusturma_tarihi,
        kalemler,
        musteri: r.ad_soyad ? { ad: r.ad_soyad, telefon: r.telefon || null, eposta: r.eposta || null, adres: r.adres || null } : null,
      };
    }));
  } catch (err) {
    console.error('[SİPARİŞ LİSTE] hata:', err.message);
    res.status(500).json({ error: 'Siparişler getirilemedi.' });
  }
});

// Menü rozeti için: verilen numaradan sonra kaç yeni sipariş var + en son numara
app.get('/api/siparisler/yeni', requireOrdersAccess, (req, res) => {
  const after = Math.max(0, parseInt(req.query.after, 10) || 0);
  db.query('SELECT COALESCE(MAX(id), 0) AS son, SUM(id > ?) AS yeni FROM siparisler', [after], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ son: Number(rows[0].son) || 0, yeni: Number(rows[0].yeni) || 0 });
  });
});

// Cleanup migration: fiyat_guncelleme_tarihi kolonu artik gerekmiyor, fiyat_gecmisi tablosu kullaniliyor
db.query(`ALTER TABLE urunler DROP COLUMN fiyat_guncelleme_tarihi`, (err) => {
  if (err && err.code !== 'ER_CANT_DROP_FIELD_OR_KEY') {
    // Kolon zaten yoksa veya baska hata — sessizce atla
  } else if (!err) {
    console.log('✅ Migration: fiyat_guncelleme_tarihi kolonu kaldirildi');
  }
});

// --- AUTH ROUTES TEMİZLENDİ ---
// Olmayan routes/auth modül bağımlılığı sunucunun çökmesini önlemek için tamamen kaldırılmıştır.

// === YARDIMCI FONKSİYON: Bir kategorinin tüm üst kategorilerini bul ===
function getAllAncestorIds(categoryId, allCategories) {
  const ancestors = [];
  let currentId = categoryId;
  while (currentId) {
    const cat = allCategories.find(c => c.id === currentId);
    if (!cat) break;
    ancestors.push(currentId);
    currentId = cat.ust_kategori_id;
  }
  return ancestors;
}

// Seçilen kategori ID'lerine üst kategorileri otomatik ekle
function expandCategoryIds(selectedIds, callback) {
  db.query('SELECT id, ust_kategori_id FROM kategoriler', (err, categories) => {
    if (err || !categories) return callback(selectedIds);
    const expanded = new Set();
    selectedIds.forEach(id => {
      getAllAncestorIds(id, categories).forEach(ancestorId => expanded.add(ancestorId));
    });
    callback([...expanded]);
  });
}

// Startup migration: fiyat_gecmisi tablosu yoksa olustur
db.query(`CREATE TABLE IF NOT EXISTS fiyat_gecmisi (
  id INT PRIMARY KEY AUTO_INCREMENT,
  urun_id INT NOT NULL,
  eski_fiyat DECIMAL(10,2) NOT NULL,
  yeni_fiyat DECIMAL(10,2) NOT NULL,
  degisim_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (urun_id) REFERENCES urunler(id) ON DELETE CASCADE
)`, (err) => {
  if (err) console.warn('fiyat_gecmisi tablo olusturma hatasi:', err.message);
  else console.log('✅ Migration: fiyat_gecmisi tablosu hazir');
});

// Migration: fiyat_gecmisi - grafik/istatistik altyapısı için yeni kolonlar
db.query("ALTER TABLE fiyat_gecmisi ADD COLUMN degisim_tipi ENUM('urun_fiyati','fiyat_satiri') NOT NULL DEFAULT 'urun_fiyati'", (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') console.warn('Migration (fiyat_gecmisi.degisim_tipi):', err.message);
  else if (!err) console.log('✅ Migration: fiyat_gecmisi.degisim_tipi kolonu eklendi');
});
db.query('ALTER TABLE fiyat_gecmisi ADD COLUMN fiyat_id INT NULL DEFAULT NULL', (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') console.warn('Migration (fiyat_gecmisi.fiyat_id):', err.message);
  else if (!err) console.log('✅ Migration: fiyat_gecmisi.fiyat_id kolonu eklendi');
});
db.query('ALTER TABLE fiyat_gecmisi ADD COLUMN fiyat_tanimi_id INT NULL DEFAULT NULL', (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') console.warn('Migration (fiyat_gecmisi.fiyat_tanimi_id):', err.message);
  else if (!err) console.log('✅ Migration: fiyat_gecmisi.fiyat_tanimi_id kolonu eklendi');
});

// Startup migration: markalar tablosu
db.query(`CREATE TABLE IF NOT EXISTS markalar (
  id INT PRIMARY KEY AUTO_INCREMENT,
  ad VARCHAR(100) NOT NULL,
  gorsel LONGTEXT DEFAULT NULL,
  sira INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)`, (err) => {
  if (err) console.warn('markalar tablo olusturma hatasi:', err.message);
  else console.log('✅ Migration: markalar tablosu hazir');
});

// Startup migration: markalar.gorsel kolonunu LONGTEXT'e yükselt
db.query("ALTER TABLE markalar MODIFY COLUMN gorsel LONGTEXT DEFAULT NULL", (err) => {
  if (err && err.code !== 'ER_BAD_FIELD_ERROR') { /* zaten dogru tip */ }
  else if (!err) console.log('✅ Migration: markalar.gorsel LONGTEXT yapıldı');
});

// Startup migration: markalar.sira kolonu
db.query('ALTER TABLE markalar ADD COLUMN sira INT DEFAULT 0', (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') {
    console.warn('Migration uyarisi (markalar.sira):', err.message);
  } else if (!err) {
    console.log('✅ Migration: markalar.sira kolonu eklendi');
  }
});

// Startup migration: kategoriler.sira kolonu
db.query('ALTER TABLE kategoriler ADD COLUMN sira INT DEFAULT 0', (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') {
    console.warn('Migration uyarisi (kategoriler.sira):', err.message);
  } else if (!err) {
    console.log('✅ Migration: kategoriler.sira kolonu eklendi');
  }
});

// Startup migration: urunler.marka_id kolonu
db.query('ALTER TABLE urunler ADD COLUMN marka_id INT NULL DEFAULT NULL', (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') {
    console.warn('Migration uyarisi (urunler.marka_id):', err.message);
  } else if (!err) {
    console.log('✅ Migration: urunler.marka_id kolonu eklendi');
  }
});

// Startup migration: urunler.kdv_orani + kdv_dahil
db.query('ALTER TABLE urunler ADD COLUMN kdv_orani DECIMAL(5,2) NULL DEFAULT NULL', (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') console.warn('Migration uyarisi (urunler.kdv_orani):', err.message);
  else if (!err) console.log('✅ Migration: urunler.kdv_orani kolonu eklendi');
});
db.query('ALTER TABLE urunler ADD COLUMN kdv_dahil TINYINT(1) NULL DEFAULT NULL', (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') console.warn('Migration uyarisi (urunler.kdv_dahil):', err.message);
  else if (!err) console.log('✅ Migration: urunler.kdv_dahil kolonu eklendi');
});

// Startup migration: urunler.stok_kodu kolonu
db.query('ALTER TABLE urunler ADD COLUMN stok_kodu VARCHAR(100) NULL UNIQUE', (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') console.warn('Migration uyarisi (urunler.stok_kodu):', err.message);
  else if (!err) console.log('✅ Migration: urunler.stok_kodu kolonu eklendi');
});

// Startup migrations: urunler Excel alanlari (barkod, koli_ici_adet, adet_gr, stok_miktari, aciklama)
[
  ['barkod', 'VARCHAR(100) NULL DEFAULT NULL'],
  ['koli_ici_adet', 'DECIMAL(10,2) NULL DEFAULT NULL'],
  ['adet_gr', 'DECIMAL(10,2) NULL DEFAULT NULL'],
  ['stok_miktari', 'DECIMAL(12,3) NULL DEFAULT NULL'],
  ['aciklama', 'VARCHAR(500) NULL DEFAULT NULL']
].forEach(([col, def]) => {
  db.query(`ALTER TABLE urunler ADD COLUMN ${col} ${def}`, (err) => {
    if (err && err.code !== 'ER_DUP_FIELDNAME') console.warn(`Migration uyarisi (urunler.${col}):`, err.message);
    else if (!err) console.log(`✅ Migration: urunler.${col} kolonu eklendi`);
  });
});

// Startup migration: fiyatlar tablosu
db.query(`CREATE TABLE IF NOT EXISTS fiyatlar (
  id INT PRIMARY KEY AUTO_INCREMENT,
  fiyat_adi VARCHAR(100) NOT NULL,
  urun_id INT NOT NULL,
  birim_id INT NOT NULL,
  carpan DECIMAL(10,4) NOT NULL DEFAULT 1,
  fiyat DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  para_birimi_id INT NOT NULL DEFAULT 1,
  kdv_oran_id INT DEFAULT NULL,
  iskonto_tipi ENUM('oran','tutar') DEFAULT NULL,
  iskonto_orani DECIMAL(10,2) DEFAULT NULL,
  barkod VARCHAR(100) DEFAULT NULL,
  olusturma_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  guncelleme_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (urun_id) REFERENCES urunler(id) ON DELETE CASCADE,
  FOREIGN KEY (birim_id) REFERENCES birimler(id) ON DELETE RESTRICT,
  FOREIGN KEY (para_birimi_id) REFERENCES para_birimleri(id) ON DELETE RESTRICT,
  FOREIGN KEY (kdv_oran_id) REFERENCES kdv_oranlari(id) ON DELETE SET NULL
)`, (err) => {
  if (err) console.warn('fiyatlar tablo olusturma hatasi:', err.message);
  else console.log('✅ Migration: fiyatlar tablosu hazir');
});

// Startup migration: fiyatlar.kdv_dahil kolonu
db.query('ALTER TABLE fiyatlar ADD COLUMN kdv_dahil TINYINT(1) NULL DEFAULT NULL', (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') console.warn('Migration (fiyatlar.kdv_dahil):', err.message);
  else if (!err) console.log('✅ Migration: fiyatlar.kdv_dahil kolonu eklendi');
});

// Migration: fiyatlar.fiyat_tanimi_id
db.query('ALTER TABLE fiyatlar ADD COLUMN fiyat_tanimi_id INT NULL DEFAULT NULL', (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') console.warn('Migration (fiyatlar.fiyat_tanimi_id):', err.message);
  else if (!err) console.log('✅ Migration: fiyatlar.fiyat_tanimi_id kolonu eklendi');
  fiyatlarBackupDefCache = null;
});

// fiyat_adi artık opsiyonel (fiyat_tanimi_id ana bağ)
db.query('ALTER TABLE fiyatlar MODIFY COLUMN fiyat_adi VARCHAR(100) NULL DEFAULT NULL', (err) => {
  if (err) console.warn('Migration (fiyatlar.fiyat_adi NULL):', err.message);
});

// Startup migration: kdv_oranlari.dahil NULL yap
db.query('ALTER TABLE kdv_oranlari MODIFY COLUMN dahil TINYINT(1) NULL DEFAULT NULL', (err) => {
  if (err) console.warn('Migration uyarisi (kdv_oranlari.dahil NULL):', err.message);
  else console.log('✅ Migration: kdv_oranlari.dahil NULL yapıldı');
});

// Startup migration: kdv_oranlari tablosu
db.query(`CREATE TABLE IF NOT EXISTS kdv_oranlari (
  id INT PRIMARY KEY AUTO_INCREMENT,
  oran DECIMAL(5,2) NOT NULL,
  dahil TINYINT(1) NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)`, (err) => {
  if (err) console.warn('kdv_oranlari tablo olusturma hatasi:', err.message);
  else console.log('✅ Migration: kdv_oranlari tablosu hazir');
});

// Startup migration: fiyat_tanimlari tablosu, mükerrer temizliği ve idempotent backfill
(async () => {
  const pdb = db.promise();
  try {
    await pdb.query(`CREATE TABLE IF NOT EXISTS fiyat_tanimlari (
      id INT PRIMARY KEY AUTO_INCREMENT,
      ad VARCHAR(100) NOT NULL,
      baslangic_tarihi DATE NULL,
      bitis_tarihi DATE NULL,
      olusturma_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
    console.log('✅ Migration: fiyat_tanimlari tablosu hazir');

    // 1) Eski restart'lardan kalan mükerrer fiyat tanımlarını güvenle birleştir
    const [existingRows] = await pdb.query('SELECT id, ad FROM fiyat_tanimlari ORDER BY id ASC');
    const keepByName = new Map();
    let mergedCount = 0;
    for (const row of existingRows) {
      const norm = String(row.ad || '').trim().toLocaleLowerCase('tr-TR');
      if (!norm) continue;
      if (!keepByName.has(norm)) {
        keepByName.set(norm, row.id);
        continue;
      }
      const keepId = keepByName.get(norm);
      const dupId = row.id;
      try { await pdb.query('UPDATE musteriler SET fiyat_tanimlari_id = ? WHERE fiyat_tanimlari_id = ?', [keepId, dupId]); } catch {}
      try { await pdb.query('UPDATE fiyatlar SET fiyat_tanimi_id = ? WHERE fiyat_tanimi_id = ?', [keepId, dupId]); } catch {}
      try { await pdb.query('UPDATE fiyat_gecmisi SET fiyat_tanimi_id = ? WHERE fiyat_tanimi_id = ?', [keepId, dupId]); } catch {}
      await pdb.query('DELETE FROM fiyat_tanimlari WHERE id = ?', [dupId]);
      mergedCount++;
    }
    if (mergedCount > 0) {
      console.log(`✅ Migration: ${mergedCount} mükerrer fiyat tanımı birleştirildi`);
    }

    // 2) Sadece fiyat_tanimlari'nda henüz olmayan isimleri ekle (mükerrer oluşturmaz)
    await pdb.query(`
      INSERT INTO fiyat_tanimlari (ad)
      SELECT DISTINCT TRIM(f.fiyat_adi)
      FROM fiyatlar f
      WHERE f.fiyat_adi IS NOT NULL AND TRIM(f.fiyat_adi) != ''
        AND NOT EXISTS (
          SELECT 1 FROM fiyat_tanimlari ft WHERE LOWER(TRIM(ft.ad)) = LOWER(TRIM(f.fiyat_adi))
        )
    `);

    // 3) fiyat_tanimi_id boş olan kayıtları isim eşleşmesiyle bağla
    await pdb.query(`
      UPDATE fiyatlar f
      JOIN fiyat_tanimlari ft ON LOWER(TRIM(ft.ad)) = LOWER(TRIM(f.fiyat_adi))
      SET f.fiyat_tanimi_id = ft.id
      WHERE f.fiyat_tanimi_id IS NULL
    `);
    console.log('✅ Migration: fiyatlar.fiyat_tanimi_id backfill tamamlandi');

    // fiyat_tanimi_id boş ama tek tanım varsa bağla (eski kayıtlar)
    const [cntRows] = await pdb.query('SELECT COUNT(*) AS c FROM fiyat_tanimlari');
    if (cntRows?.[0]?.c && parseInt(cntRows[0].c, 10) === 1) {
      await pdb.query(`
        UPDATE fiyatlar f CROSS JOIN fiyat_tanimlari ft
        SET f.fiyat_tanimi_id = ft.id,
            f.fiyat_adi = COALESCE(NULLIF(TRIM(f.fiyat_adi), ''), ft.ad)
        WHERE f.fiyat_tanimi_id IS NULL
      `);
      console.log('✅ Migration: fiyat_tanimi_id olmayan kayitlar tek tanima baglandi');
    }
  } catch (err) {
    console.warn('fiyat_tanimlari migration uyarisi:', err.message);
  }
})();

// --- FİYAT TANIMLARI API ---
app.get('/api/fiyat-tanimlari', (req, res) => {
  db.query(
    `SELECT ft.*, COUNT(m.id) AS kullanan_sayi
     FROM fiyat_tanimlari ft
     LEFT JOIN musteriler m ON m.fiyat_tanimlari_id = ft.id
     GROUP BY ft.id ORDER BY ft.ad`,
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(results);
    }
  );
});

app.post('/api/fiyat-tanimlari', (req, res) => {
  const { ad, baslangic_tarihi, bitis_tarihi } = req.body;
  const trimmed = String(ad || '').trim();
  if (!trimmed) return res.status(400).json({ error: 'Ad zorunludur.' });
  db.query('SELECT id FROM fiyat_tanimlari WHERE LOWER(TRIM(ad)) = LOWER(TRIM(?)) LIMIT 1', [trimmed], (errChk, dupRows) => {
    if (errChk) return res.status(500).json({ error: errChk.message });
    if (dupRows && dupRows.length > 0) {
      return res.status(409).json({ error: 'Bu isimde bir fiyat tanımı zaten mevcut.' });
    }
    db.query('INSERT INTO fiyat_tanimlari (ad, baslangic_tarihi, bitis_tarihi) VALUES (?, ?, ?)',
      [trimmed, baslangic_tarihi || null, bitis_tarihi || null],
      (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id: result.insertId, ad: trimmed, baslangic_tarihi: baslangic_tarihi || null, bitis_tarihi: bitis_tarihi || null });
      }
    );
  });
});

app.put('/api/fiyat-tanimlari/:id', (req, res) => {
  const { ad, baslangic_tarihi, bitis_tarihi } = req.body;
  const trimmed = String(ad || '').trim();
  if (!trimmed) return res.status(400).json({ error: 'Ad zorunludur.' });
  db.query('SELECT id FROM fiyat_tanimlari WHERE LOWER(TRIM(ad)) = LOWER(TRIM(?)) AND id != ? LIMIT 1', [trimmed, req.params.id], (errChk, dupRows) => {
    if (errChk) return res.status(500).json({ error: errChk.message });
    if (dupRows && dupRows.length > 0) {
      return res.status(409).json({ error: 'Bu isimde bir fiyat tanımı zaten mevcut.' });
    }
    db.query('UPDATE fiyat_tanimlari SET ad=?, baslangic_tarihi=?, bitis_tarihi=? WHERE id=?',
      [trimmed, baslangic_tarihi || null, bitis_tarihi || null, req.params.id],
      (err2) => {
        if (err2) return res.status(500).json({ error: err2.message });
        res.json({ success: true });
      }
    );
  });
});

app.delete('/api/fiyat-tanimlari/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) return res.status(400).json({ error: 'Geçersiz fiyat tanımı.' });

  db.query('SELECT id FROM fiyat_tanimlari WHERE id = ?', [id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!rows.length) return res.status(404).json({ error: 'Fiyat tanımı bulunamadı.' });

    db.query('DELETE FROM fiyat_gecmisi WHERE fiyat_tanimi_id = ?', [id], (errHist) => {
      if (errHist) return res.status(500).json({ error: errHist.message });

      db.query('DELETE FROM fiyatlar WHERE fiyat_tanimi_id = ?', [id], (errFiyat, fiyatResult) => {
        if (errFiyat) return res.status(500).json({ error: errFiyat.message });

        db.query('UPDATE musteriler SET fiyat_tanimlari_id = NULL WHERE fiyat_tanimlari_id = ?', [id], (errMus, musResult) => {
          if (errMus) return res.status(500).json({ error: errMus.message });

          db.query('DELETE FROM fiyat_tanimlari WHERE id = ?', [id], (errDel) => {
            if (errDel) return res.status(500).json({ error: errDel.message });
            res.json({
              success: true,
              silinenFiyatSayisi: fiyatResult.affectedRows || 0,
              guncellenenMusteriSayisi: musResult.affectedRows || 0
            });
          });
        });
      });
    });
  });
});

// --- MARKALAR API ---
app.get('/api/markalar', (req, res) => {
  db.query('SELECT * FROM markalar ORDER BY sira ASC, ad ASC', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

app.post('/api/markalar', (req, res) => {
  const { ad, gorsel } = req.body;
  if (!ad || !ad.trim()) return res.status(400).json({ error: 'Marka adı zorunludur.' });
  db.query('INSERT INTO markalar (ad, gorsel) VALUES (?, ?)', [ad.trim(), gorsel || null], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    db.query('SELECT * FROM markalar WHERE id = ?', [result.insertId], (err2, rows) => {
      if (err2 || !rows.length) return res.json({ id: result.insertId, ad: ad.trim(), gorsel: gorsel || null, sira: 0 });
      res.json(rows[0]);
    });
  });
});

app.put('/api/markalar/:id', (req, res) => {
  const { ad, gorsel, iskonto_orani, iskonto_tipi, sira } = req.body;
  if (!ad || !ad.trim()) return res.status(400).json({ error: 'Marka adı zorunludur.' });
  const iskontoO = iskonto_orani !== undefined ? (iskonto_orani !== null && iskonto_orani !== '' ? String(iskonto_orani).trim() : null) : undefined;
  const iskontoT = iskonto_tipi !== undefined ? (iskonto_tipi || null) : undefined;
  let sql = 'UPDATE markalar SET ad=?, gorsel=?';
  const params = [ad.trim(), gorsel || null];
  if (iskontoO !== undefined) { sql += ', iskonto_orani=?'; params.push(iskontoO); }
  if (iskontoT !== undefined) { sql += ', iskonto_tipi=?'; params.push(iskontoT); }
  if (sira !== undefined) { sql += ', sira=?'; params.push(sira); }
  sql += ' WHERE id=?';
  params.push(req.params.id);
  db.query(sql, params, (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, ad: ad.trim(), gorsel: gorsel || null });
  });
});

app.delete('/api/markalar/:id', (req, res) => {
  const markaId = req.params.id;
  db.query('UPDATE urunler SET marka_id = NULL WHERE marka_id = ?', [markaId], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    db.query('DELETE FROM markalar WHERE id = ?', [markaId], (err2) => {
      if (err2) return res.status(500).json({ error: err2.message });
      res.json({ success: true });
    });
  });
});

// --- KDV ORANLARI API ---
app.get('/api/kdv-oranlari', (req, res) => {
  db.query('SELECT * FROM kdv_oranlari ORDER BY oran, dahil DESC', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

app.post('/api/kdv-oranlari', (req, res) => {
  const { oran } = req.body;
  const oranVal = parseFloat(oran);
  if (isNaN(oranVal) || oranVal < 0) return res.status(400).json({ error: 'Geçerli bir oran giriniz.' });
  db.query('INSERT INTO kdv_oranlari (oran, dahil) VALUES (?, NULL)', [oranVal], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id: result.insertId, oran: oranVal, dahil: null });
  });
});

app.put('/api/kdv-oranlari/:id', (req, res) => {
  const { oran } = req.body;
  const oranVal = parseFloat(oran);
  if (isNaN(oranVal) || oranVal < 0) return res.status(400).json({ error: 'Geçerli bir oran giriniz.' });
  db.query('UPDATE kdv_oranlari SET oran = ?, dahil = NULL WHERE id = ?', [oranVal, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id: parseInt(req.params.id), oran: oranVal, dahil: null });
  });
});

app.delete('/api/kdv-oranlari/:id', (req, res) => {
  db.query('DELETE FROM kdv_oranlari WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// --- FIYATLAR API ---
app.get('/api/fiyatlar', (req, res) => {
  const { urun_id } = req.query;
  if (!urun_id) return res.status(400).json({ error: 'urun_id gerekli' });
  const sql = `
    SELECT f.*,
      b.birim_adi,
      pb.ad AS para_birimi_adi, pb.sembol, pb.kisa_ad,
      k.oran AS kdv_oran,
      ft.ad AS fiyat_tanimi_adi
    FROM fiyatlar f
    LEFT JOIN birimler b ON f.birim_id = b.id
    LEFT JOIN para_birimleri pb ON f.para_birimi_id = pb.id
    LEFT JOIN kdv_oranlari k ON f.kdv_oran_id = k.id
    LEFT JOIN fiyat_tanimlari ft ON f.fiyat_tanimi_id = ft.id
    WHERE f.urun_id = ?
    ORDER BY f.fiyat_tanimi_id, f.carpan
  `;
  db.query(sql, [urun_id], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

app.get('/api/fiyatlar/liste', (req, res) => {
  const { fiyat_adi, fiyat_tanimi_id } = req.query;
  const runQuery = (useNewCol) => {
    let sql = `
      SELECT f.*,
        u.urun_adi,
        b.birim_adi,
        pb.sembol, pb.kisa_ad, pb.kur,
        k.oran AS kdv_oran`;
    if (useNewCol) sql += `, ft.ad AS fiyat_tanimi_adi`;
    sql += `
      FROM fiyatlar f
      LEFT JOIN urunler u ON f.urun_id = u.id
      LEFT JOIN birimler b ON f.birim_id = b.id
      LEFT JOIN para_birimleri pb ON f.para_birimi_id = pb.id
      LEFT JOIN kdv_oranlari k ON f.kdv_oran_id = k.id`;
    if (useNewCol) sql += `
      LEFT JOIN fiyat_tanimlari ft ON f.fiyat_tanimi_id = ft.id`;
    const params = [];
    if (fiyat_tanimi_id) {
      if (useNewCol) {
        sql += ' WHERE f.fiyat_tanimi_id = ?';
        params.push(parseInt(fiyat_tanimi_id, 10));
      } else {
        sql += ' WHERE f.fiyat_adi = ?';
        params.push(req._fiyatAdiForFallback || '');
      }
    } else if (fiyat_adi) {
      sql += ' WHERE f.fiyat_adi = ?';
      params.push(fiyat_adi);
    }
    sql += useNewCol
      ? ' ORDER BY u.urun_adi, f.fiyat_tanimi_id, f.carpan'
      : ' ORDER BY u.urun_adi, f.fiyat_adi, f.carpan';
    db.query(sql, params, (err, results) => {
      if (err && err.code === 'ER_BAD_FIELD_ERROR' && useNewCol) {
        if (fiyat_tanimi_id) {
          db.query('SELECT ad FROM fiyat_tanimlari WHERE id = ?', [parseInt(fiyat_tanimi_id, 10)], (err2, rows) => {
            if (err2) return res.status(500).json({ error: err2.message });
            req._fiyatAdiForFallback = rows?.[0]?.ad || '';
            runQuery(false);
          });
        } else {
          runQuery(false);
        }
        return;
      }
      if (err) return res.status(500).json({ error: err.message });
      res.json(results);
    });
  };
  runQuery(true);
});

app.get('/api/fiyatlar/adlar', (req, res) => {
  db.query('SELECT ad FROM fiyat_tanimlari ORDER BY ad', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results.map(r => r.ad));
  });
});

app.post('/api/fiyatlar', (req, res) => {
  const { fiyat_tanimi_id, fiyat_adi, urun_id, birim_id, carpan, fiyat, para_birimi_id, kdv_oran_id, kdv_dahil, iskonto_tipi, iskonto_orani, barkod } = req.body;
  if (!urun_id || !birim_id) return res.status(400).json({ error: 'urun_id ve birim_id zorunlu' });
  if (!fiyat_tanimi_id && !fiyat_adi) return res.status(400).json({ error: 'fiyat_tanimi_id veya fiyat_adi zorunlu' });

  const doInsert = (resolvedAdi, resolvedTanimiId) => {
    const sqlFull = `INSERT INTO fiyatlar (fiyat_tanimi_id, fiyat_adi, urun_id, birim_id, carpan, fiyat, para_birimi_id, kdv_oran_id, kdv_dahil, iskonto_tipi, iskonto_orani, barkod)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const valsFull = [
      resolvedTanimiId || null, resolvedAdi || null, urun_id, birim_id, parseFloat(carpan) || 1, parseFloat(fiyat) || 0,
      para_birimi_id || 1, kdv_oran_id || null, kdv_dahil != null ? parseInt(kdv_dahil) : null,
      iskonto_tipi || null, iskonto_orani != null ? parseFloat(iskonto_orani) : null, barkod || null
    ];
    db.query(sqlFull, valsFull, (err, result) => {
      if (err && err.code === 'ER_BAD_FIELD_ERROR') {
        const sqlLegacy = `INSERT INTO fiyatlar (fiyat_adi, urun_id, birim_id, carpan, fiyat, para_birimi_id, kdv_oran_id, kdv_dahil, iskonto_tipi, iskonto_orani, barkod)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        const valsLegacy = [
          resolvedAdi || '', urun_id, birim_id, parseFloat(carpan) || 1, parseFloat(fiyat) || 0,
          para_birimi_id || 1, kdv_oran_id || null, kdv_dahil != null ? parseInt(kdv_dahil) : null,
          iskonto_tipi || null, iskonto_orani != null ? parseFloat(iskonto_orani) : null, barkod || null
        ];
        return db.query(sqlLegacy, valsLegacy, (err2, result2) => {
          if (err2) return res.status(500).json({ error: err2.message });
          res.json({ id: result2.insertId, ...req.body });
        });
      }
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: result.insertId, ...req.body });
    });
  };

  if (fiyat_tanimi_id) {
    db.query('SELECT ad FROM fiyat_tanimlari WHERE id = ?', [parseInt(fiyat_tanimi_id)], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      doInsert(rows?.[0]?.ad || fiyat_adi || '', parseInt(fiyat_tanimi_id));
    });
  } else {
    doInsert(fiyat_adi, null);
  }
});

app.put('/api/fiyatlar/:id', (req, res) => {
  const { fiyat_tanimi_id, fiyat_adi, birim_id, carpan, fiyat, para_birimi_id, kdv_oran_id, kdv_dahil, iskonto_tipi, iskonto_orani, barkod } = req.body;
  db.query('SELECT fiyat, urun_id FROM fiyatlar WHERE id = ?', [req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const eskiFiyat = rows?.[0]?.fiyat;
    const urunId = rows?.[0]?.urun_id;

    const doUpdate = (resolvedAdi, resolvedTanimiId) => {
      const yeniFiyat = parseFloat(fiyat) || 0;
      const sqlUpdFull = `UPDATE fiyatlar SET fiyat_tanimi_id=?, birim_id=?, carpan=?, fiyat=?, para_birimi_id=?, kdv_oran_id=?, kdv_dahil=?, iskonto_tipi=?, iskonto_orani=?, barkod=?
               WHERE id=?`;
      const valsUpdFull = [
        resolvedTanimiId || null, birim_id, parseFloat(carpan) || 1, yeniFiyat,
        para_birimi_id || 1, kdv_oran_id || null, kdv_dahil != null ? parseInt(kdv_dahil) : null,
        iskonto_tipi || null, iskonto_orani != null ? parseFloat(iskonto_orani) : null, barkod || null, req.params.id
      ];
      db.query(sqlUpdFull, valsUpdFull, (err2) => {
        if (err2) return res.status(500).json({ error: err2.message });
        if (eskiFiyat !== undefined && parseFloat(eskiFiyat) !== yeniFiyat) {
          db.query('INSERT INTO fiyat_gecmisi (urun_id, fiyat_id, fiyat_tanimi_id, eski_fiyat, yeni_fiyat, degisim_tipi) VALUES (?, ?, ?, ?, ?, ?)',
            [urunId, parseInt(req.params.id), resolvedTanimiId || null, eskiFiyat, yeniFiyat, 'fiyat_satiri'], () => {});
        }
        res.json({ success: true });
      });
    };

    if (fiyat_tanimi_id) {
      db.query('SELECT ad FROM fiyat_tanimlari WHERE id = ?', [parseInt(fiyat_tanimi_id)], (err, rows2) => {
        if (err) return res.status(500).json({ error: err.message });
        doUpdate(rows2?.[0]?.ad || fiyat_adi || '', parseInt(fiyat_tanimi_id));
      });
    } else {
      doUpdate(fiyat_adi || '', null);
    }
  });
});

app.delete('/api/fiyatlar/:id', (req, res) => {
  db.query('DELETE FROM fiyatlar WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

app.delete('/api/fiyatlar-temizle/sifir', (req, res) => {
  db.query('DELETE FROM fiyatlar WHERE fiyat IS NULL OR fiyat <= 0', (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, silinen: result.affectedRows });
  });
});

app.delete('/api/fiyatlar/urun/:urun_id', (req, res) => {
  db.query('DELETE FROM fiyatlar WHERE urun_id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// --- FİYAT GEÇMİŞİ API ---
app.get('/api/fiyat-gecmisi', (req, res) => {
  const { urun_id, fiyat_id, fiyat_tanimi_id, degisim_tipi, baslangic, bitis } = req.query;
  let sql = `
    SELECT fg.*,
      u.urun_adi,
      ft.ad AS fiyat_tanimi_adi,
      b.birim_adi
    FROM fiyat_gecmisi fg
    LEFT JOIN urunler u ON fg.urun_id = u.id
    LEFT JOIN fiyat_tanimlari ft ON fg.fiyat_tanimi_id = ft.id
    LEFT JOIN fiyatlar f ON fg.fiyat_id = f.id
    LEFT JOIN birimler b ON f.birim_id = b.id
  `;
  const conds = [];
  const params = [];
  if (urun_id) { conds.push('fg.urun_id = ?'); params.push(parseInt(urun_id)); }
  if (fiyat_id) { conds.push('fg.fiyat_id = ?'); params.push(parseInt(fiyat_id)); }
  if (fiyat_tanimi_id) { conds.push('fg.fiyat_tanimi_id = ?'); params.push(parseInt(fiyat_tanimi_id)); }
  if (degisim_tipi) { conds.push('fg.degisim_tipi = ?'); params.push(degisim_tipi); }
  if (baslangic) { conds.push('fg.degisim_tarihi >= ?'); params.push(baslangic); }
  if (bitis) { conds.push('fg.degisim_tarihi <= ?'); params.push(bitis); }
  if (conds.length) sql += ' WHERE ' + conds.join(' AND ');
  sql += ' ORDER BY fg.degisim_tarihi DESC';
  db.query(sql, params, (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

// --- BIRIMLER API ---
app.get('/api/birimler', (req, res) => {
  db.query('SELECT * FROM birimler', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

app.post('/api/birimler', (req, res) => {
  const { birim_adi } = req.body;
  db.query('INSERT INTO birimler (birim_adi) VALUES (?)', [birim_adi], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id: result.insertId, birim_adi });
  });
});

app.put('/api/birimler/:id', (req, res) => {
  const { birim_adi } = req.body;
  db.query('UPDATE birimler SET birim_adi = ? WHERE id = ?', [birim_adi, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true, birim_adi });
  });
});

app.delete('/api/birimler/:id', (req, res) => {
  db.query('DELETE FROM birimler WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// --- KATEGORILER API ---
app.get('/api/kategoriler', (req, res) => {
  db.query('SELECT * FROM kategoriler ORDER BY sira ASC, kategori_adi ASC', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

app.post('/api/kategoriler', (req, res) => {
  const { kategori_adi, ust_kategori_id } = req.body;
  db.query('INSERT INTO kategoriler (kategori_adi, ust_kategori_id) VALUES (?, ?)', 
    [kategori_adi, ust_kategori_id || null], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    db.query('SELECT * FROM kategoriler WHERE id = ?', [result.insertId], (err2, rows) => {
      if (err2 || !rows.length) return res.json({ id: result.insertId, kategori_adi, ust_kategori_id, sira: 0 });
      res.json(rows[0]);
    });
  });
});

app.put('/api/kategoriler/:id', (req, res) => {
  const { kategori_adi, ust_kategori_id, iskonto_orani, iskonto_tipi, sira } = req.body;
  const iskontoO = iskonto_orani !== undefined ? (iskonto_orani !== null && iskonto_orani !== '' ? String(iskonto_orani).trim() : null) : undefined;
  const iskontoT = iskonto_tipi !== undefined ? (iskonto_tipi || null) : undefined;
  let sql = 'UPDATE kategoriler SET kategori_adi = ?, ust_kategori_id = ?';
  const params = [kategori_adi, ust_kategori_id ?? null];
  if (iskontoO !== undefined) { sql += ', iskonto_orani = ?'; params.push(iskontoO); }
  if (iskontoT !== undefined) { sql += ', iskonto_tipi = ?'; params.push(iskontoT); }
  if (sira !== undefined) { sql += ', sira = ?'; params.push(sira); }
  sql += ' WHERE id = ?';
  params.push(req.params.id);
  db.query(sql, params, (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

app.delete('/api/kategoriler/:id', (req, res) => {
  db.query('DELETE FROM kategoriler WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// --- URUNLER API ---
app.get('/api/urunler', (req, res) => {
  const sql = `
    SELECT u.*, b.birim_adi, 
    (SELECT GROUP_CONCAT(kategori_id) FROM urun_kategori_iliskisi WHERE urun_id = u.id) as kategori_ids,
    (SELECT degisim_tarihi FROM fiyat_gecmisi WHERE urun_id = u.id ORDER BY degisim_tarihi DESC LIMIT 1) as son_fiyat_degisimi,
    pb.kisa_ad as pb_kisa_ad, pb.sembol as pb_sembol, pb.kur as pb_kur, pb.kur_turu as pb_kur_turu,
    m.ad as marka_ad, m.gorsel as marka_gorsel
    FROM urunler u
    LEFT JOIN birimler b ON u.birim_id = b.id
    LEFT JOIN para_birimleri pb ON u.para_birimi_id = pb.id
    LEFT JOIN markalar m ON u.marka_id = m.id
  `;
  db.query(sql, (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results.map(r => ({
      ...r,
      kategori_ids: r.kategori_ids ? r.kategori_ids.split(',').map(Number) : []
    })));
  });
});

const parseOptNum = (v) => {
  if (v === undefined || v === null || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? null : n;
};

app.post('/api/urunler', (req, res) => {
  const { urun_adi, fiyat, birim_id, birim_adi, gorsel_yolu, kategori_ids, stok_durumu, para_birimi_id, marka_id, kdv_orani, kdv_dahil, stok_kodu, barkod, koli_ici_adet, adet_gr, stok_miktari, aciklama, iskonto_orani, iskonto_tipi } = req.body;

  if (!urun_adi || !urun_adi.trim()) return res.status(400).json({ error: 'Ürün adı zorunludur.' });
  const price = parseFloat(fiyat);
  if (isNaN(price) || price < 0) return res.status(400).json({ error: 'Fiyat geçerli ve sıfır veya pozitif bir sayı olmalıdır.' });
  const stok = stok_durumu !== undefined ? stok_durumu : true;
  const pbId = para_birimi_id || 1;
  const markaId = marka_id || null;
  const kdvOrani = (kdv_orani !== undefined && kdv_orani !== null && kdv_orani !== '') ? parseFloat(kdv_orani) : null;
  const kdvDahil = (kdv_dahil !== undefined && kdv_dahil !== null) ? (kdv_dahil ? 1 : 0) : null;
  const stokKodu = (stok_kodu && String(stok_kodu).trim()) ? String(stok_kodu).trim() : null;
  const barkodVal = (barkod && String(barkod).trim()) ? String(barkod).trim() : null;
  const koliIciAdet = parseOptNum(koli_ici_adet);
  const adetGr = parseOptNum(adet_gr);
  const stokMiktari = parseOptNum(stok_miktari);
  const aciklamaVal = (aciklama && String(aciklama).trim()) ? String(aciklama).trim() : null;
  const iskontoOrani = (iskonto_orani !== undefined && iskonto_orani !== null && iskonto_orani !== '') ? String(iskonto_orani).trim() : null;
  const iskontoTipi = iskonto_tipi || null;

  const insertProduct = (bId) => {
    db.query('INSERT INTO urunler (urun_adi, fiyat, birim_id, gorsel_yolu, stok_durumu, para_birimi_id, marka_id, kdv_orani, kdv_dahil, stok_kodu, barkod, koli_ici_adet, adet_gr, stok_miktari, aciklama, iskonto_orani, iskonto_tipi) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [urun_adi, price, bId, gorsel_yolu, stok, pbId, markaId, kdvOrani, kdvDahil, stokKodu, barkodVal, koliIciAdet, adetGr, stokMiktari, aciklamaVal, iskontoOrani, iskontoTipi], (err, result) => {
      if (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Bu stok kodu zaten kullanılıyor.' });
        return res.status(500).json({ error: err.message });
      }
      const urunId = result.insertId;
      if (Array.isArray(kategori_ids) && kategori_ids.length > 0) {
        const values = kategori_ids.map(kid => [urunId, kid]);
        db.query('INSERT INTO urun_kategori_iliskisi (urun_id, kategori_id) VALUES ?', [values]);
      }
      res.json({ id: urunId, urun_adi, fiyat: price, birim_id: bId, gorsel_yolu, kategori_ids, stok_durumu: stok, para_birimi_id: pbId, stok_kodu: stokKodu, barkod: barkodVal, koli_ici_adet: koliIciAdet, adet_gr: adetGr, stok_miktari: stokMiktari, aciklama: aciklamaVal });
    });
  };

  if (birim_adi) {
    db.query('SELECT id FROM birimler WHERE birim_adi = ?', [birim_adi], (err, bres) => {
      insertProduct(bres.length > 0 ? bres[0].id : 1);
    });
  } else {
    insertProduct(birim_id || 1);
  }
});

app.put('/api/urunler/:id', (req, res) => {
  const { urun_adi, fiyat, birim_id, birim_adi, gorsel_yolu, stok_durumu, kategori_ids, para_birimi_id, marka_id, kdv_orani, kdv_dahil, stok_kodu, barkod, koli_ici_adet, adet_gr, stok_miktari, aciklama } = req.body;
  if (!urun_adi || !urun_adi.trim()) return res.status(400).json({ error: 'Ürün adı zorunludur.' });
  const price = parseFloat(fiyat);
  if (isNaN(price) || price < 0) return res.status(400).json({ error: 'Fiyat geçerli ve sıfır veya pozitif bir sayı olmalıdır.' });
  const pbId = para_birimi_id || 1;
  const markaId = marka_id !== undefined ? (marka_id || null) : undefined;
  const kdvOrani = kdv_orani !== undefined ? ((kdv_orani !== null && kdv_orani !== '') ? parseFloat(kdv_orani) : null) : undefined;
  const kdvDahil = kdv_dahil !== undefined ? (kdv_dahil !== null ? (kdv_dahil ? 1 : 0) : null) : undefined;
  const stokKodu = stok_kodu !== undefined ? ((stok_kodu && String(stok_kodu).trim()) ? String(stok_kodu).trim() : null) : undefined;
  const barkodVal = barkod !== undefined ? ((barkod && String(barkod).trim()) ? String(barkod).trim() : null) : undefined;
  const koliIciAdet = koli_ici_adet !== undefined ? parseOptNum(koli_ici_adet) : undefined;
  const adetGr = adet_gr !== undefined ? parseOptNum(adet_gr) : undefined;
  const stokMiktari = stok_miktari !== undefined ? parseOptNum(stok_miktari) : undefined;
  const aciklamaVal = aciklama !== undefined ? ((aciklama && String(aciklama).trim()) ? String(aciklama).trim() : null) : undefined;

  const updateProd = (bId) => {
    db.query('SELECT fiyat, urun_adi, birim_id, gorsel_yolu, stok_durumu, para_birimi_id, barkod, koli_ici_adet, adet_gr, stok_miktari, aciklama FROM urunler WHERE id = ?', [req.params.id], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      const current = rows[0];
      const eskiFiyat = current ? parseFloat(current.fiyat) : null;

      const fiyatDegisti = eskiFiyat !== null && eskiFiyat !== price;
      const numDiff = (a, b) => (a == null ? null : Number(a)) !== (b == null ? null : Number(b));
      const bilgiDegisti = current && (
        current.urun_adi !== urun_adi ||
        current.birim_id !== bId ||
        String(current.gorsel_yolu || '') !== String(gorsel_yolu || '') ||
        Number(current.stok_durumu) !== Number(stok_durumu ? 1 : 0) ||
        (current.para_birimi_id || 1) !== pbId ||
        (barkodVal !== undefined && String(current.barkod || '') !== String(barkodVal || '')) ||
        (koliIciAdet !== undefined && numDiff(current.koli_ici_adet, koliIciAdet)) ||
        (adetGr !== undefined && numDiff(current.adet_gr, adetGr)) ||
        (stokMiktari !== undefined && numDiff(current.stok_miktari, stokMiktari)) ||
        (aciklamaVal !== undefined && String(current.aciklama || '') !== String(aciklamaVal || ''))
      );

      let updateSql = 'UPDATE urunler SET urun_adi = ?, fiyat = ?, birim_id = ?, gorsel_yolu = ?, stok_durumu = ?, para_birimi_id = ?';
      const updateParams = [urun_adi, price, bId, gorsel_yolu, stok_durumu, pbId];

      if (markaId !== undefined) { updateSql += ', marka_id = ?'; updateParams.push(markaId); }
      if (kdvOrani !== undefined) { updateSql += ', kdv_orani = ?'; updateParams.push(kdvOrani); }
      if (kdvDahil !== undefined) { updateSql += ', kdv_dahil = ?'; updateParams.push(kdvDahil); }
      if (stokKodu !== undefined) { updateSql += ', stok_kodu = ?'; updateParams.push(stokKodu); }
      if (barkodVal !== undefined) { updateSql += ', barkod = ?'; updateParams.push(barkodVal); }
      if (koliIciAdet !== undefined) { updateSql += ', koli_ici_adet = ?'; updateParams.push(koliIciAdet); }
      if (adetGr !== undefined) { updateSql += ', adet_gr = ?'; updateParams.push(adetGr); }
      if (stokMiktari !== undefined) { updateSql += ', stok_miktari = ?'; updateParams.push(stokMiktari); }
      if (aciklamaVal !== undefined) { updateSql += ', aciklama = ?'; updateParams.push(aciklamaVal); }
      const iskontoOrani = req.body.iskonto_orani !== undefined ? (req.body.iskonto_orani !== null && req.body.iskonto_orani !== '' ? String(req.body.iskonto_orani).trim() : null) : undefined;
      const iskontoTipi = req.body.iskonto_tipi !== undefined ? (req.body.iskonto_tipi || null) : undefined;
      if (iskontoOrani !== undefined) { updateSql += ', iskonto_orani = ?'; updateParams.push(iskontoOrani); }
      if (iskontoTipi !== undefined) { updateSql += ', iskonto_tipi = ?'; updateParams.push(iskontoTipi); }
      if (bilgiDegisti) updateSql += ', bilgi_guncelleme_tarihi = NOW()';
      updateSql += ' WHERE id = ?';
      updateParams.push(req.params.id);

      db.query(updateSql, updateParams, (err) => {
        if (err) {
          if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Bu stok kodu zaten kullanılıyor.' });
          return res.status(500).json({ error: err.message });
        }
        
        if (fiyatDegisti) {
          db.query('INSERT INTO fiyat_gecmisi (urun_id, eski_fiyat, yeni_fiyat) VALUES (?, ?, ?)',
            [req.params.id, eskiFiyat, price]);
        }
        
        if (Array.isArray(kategori_ids)) {
          db.query('SELECT kategori_id FROM urun_kategori_iliskisi WHERE urun_id = ? ORDER BY kategori_id', [req.params.id], (err2, catRows) => {
            const mevcutCatIds = catRows ? catRows.map(r => r.kategori_id).sort((a, b) => a - b) : [];
            const yeniCatIds = [...kategori_ids].map(Number).sort((a, b) => a - b);
            if (!bilgiDegisti && JSON.stringify(mevcutCatIds) !== JSON.stringify(yeniCatIds)) {
              db.query('UPDATE urunler SET bilgi_guncelleme_tarihi = NOW() WHERE id = ?', [req.params.id]);
            }
            db.query('DELETE FROM urun_kategori_iliskisi WHERE urun_id = ?', [req.params.id], () => {
              if (kategori_ids.length > 0) {
                const values = kategori_ids.map(kid => [req.params.id, kid]);
                db.query('INSERT INTO urun_kategori_iliskisi (urun_id, kategori_id) VALUES ?', [values]);
              }
            });
            res.json({ success: true });
          });
        } else {
          res.json({ success: true });
        }
      });
    });
  };

  if (birim_adi) {
    db.query('SELECT id FROM birimler WHERE birim_adi = ?', [birim_adi], (err, bres) => {
      updateProd(bres.length > 0 ? bres[0].id : 1);
    });
  } else {
    updateProd(birim_id || 1);
  }
});

app.delete('/api/urunler/:id', (req, res) => {
  db.query('DELETE FROM urunler WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// Toplu Excel Import Endpoint
app.post('/api/urunler/toplu-import', async (req, res) => {
  const { items, options = {} } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Aktarılacak ürün listesi boş.' });
  }

  const pdb = db.promise();
  const norm = (s) => String(s || '').trim().toLocaleLowerCase('tr-TR');
  const normUpper = (s) => String(s || '').trim().toLocaleUpperCase('tr-TR');

  try {
    const [unitRows] = await pdb.query('SELECT id, birim_adi FROM birimler');
    const [brandRows] = await pdb.query('SELECT id, ad FROM markalar');
    const [catRows] = await pdb.query('SELECT id, kategori_adi, ust_kategori_id FROM kategoriler');
    const [kdvRows] = await pdb.query('SELECT id, oran FROM kdv_oranlari');
    const [prodRows] = await pdb.query('SELECT id, urun_adi, stok_kodu, fiyat FROM urunler');

    const unitMap = new Map(unitRows.map(u => [norm(u.birim_adi), u.id]));
    const defaultUnitId = unitRows[0]?.id || 1;
    const brandMap = new Map(brandRows.map(m => [norm(m.ad), m.id]));
    const catMap = new Map(catRows.map(c => [`${c.ust_kategori_id || 0}|${norm(c.kategori_adi)}`, c.id]));
    const kdvSet = new Set(kdvRows.map(k => parseFloat(k.oran)));

    const existingByCode = new Map();
    const existingByName = new Map();
    for (const p of prodRows) {
      if (p.stok_kodu && String(p.stok_kodu).trim()) {
        existingByCode.set(normUpper(p.stok_kodu), p);
      }
      if (p.urun_adi && String(p.urun_adi).trim()) {
        existingByName.set(normUpper(p.urun_adi), p);
      }
    }

    let added = 0, updated = 0, skipped = 0;
    let createdUnits = 0, createdBrands = 0, createdCategories = 0, createdKdv = 0;

    const ensureUnit = async (birimAdi) => {
      const clean = String(birimAdi || '').trim();
      if (!clean) return defaultUnitId;
      const key = norm(clean);
      if (unitMap.has(key)) return unitMap.get(key);
      try {
        const [r] = await pdb.query('INSERT INTO birimler (birim_adi) VALUES (?)', [clean]);
        unitMap.set(key, r.insertId);
        createdUnits++;
        return r.insertId;
      } catch {
        const [rows] = await pdb.query('SELECT id FROM birimler WHERE LOWER(birim_adi) = LOWER(?) LIMIT 1', [clean]);
        const id = rows[0]?.id || defaultUnitId;
        unitMap.set(key, id);
        return id;
      }
    };

    const ensureBrand = async (markaAdi) => {
      const clean = String(markaAdi || '').trim();
      if (!clean) return null;
      const key = norm(clean);
      if (brandMap.has(key)) return brandMap.get(key);
      const [r] = await pdb.query('INSERT INTO markalar (ad) VALUES (?)', [clean]);
      brandMap.set(key, r.insertId);
      createdBrands++;
      return r.insertId;
    };

    const ensureCategory = async (ad, parentId = null) => {
      const clean = String(ad || '').trim();
      if (!clean) return null;
      const key = `${parentId || 0}|${norm(clean)}`;
      if (catMap.has(key)) return catMap.get(key);
      const [r] = await pdb.query('INSERT INTO kategoriler (kategori_adi, ust_kategori_id) VALUES (?, ?)', [clean, parentId]);
      catMap.set(key, r.insertId);
      createdCategories++;
      return r.insertId;
    };

    const ensureKdv = async (oranVal) => {
      if (oranVal === null || oranVal === undefined || isNaN(oranVal)) return;
      if (kdvSet.has(oranVal)) return;
      await pdb.query('INSERT INTO kdv_oranlari (oran, dahil) VALUES (?, NULL)', [oranVal]);
      kdvSet.add(oranVal);
      createdKdv++;
    };

    const clip = (v, n) => {
      const s = String(v ?? '').trim();
      return s ? s.slice(0, n) : null;
    };

    for (const item of items) {
      const urunAdi = clip(item.urun_adi, 255);
      if (!urunAdi) { skipped++; continue; }

      let fiyat = parseFloat(item.fiyat);
      if (!Number.isFinite(fiyat) || fiyat < 0 || fiyat > 99999999.99) fiyat = 0;
      if (options.skipZeroPrice && fiyat <= 0) { skipped++; continue; }

      const rawStokMiktari = parseOptNum(item.stok_miktari);
      const stokMiktari = (rawStokMiktari !== null && Number.isFinite(rawStokMiktari) && Math.abs(rawStokMiktari) <= 999999999.999)
        ? rawStokMiktari
        : null;
      const stokDurumu = (options.syncStockStatus && stokMiktari !== null)
        ? (stokMiktari > 0 ? 1 : 0)
        : (item.stok_durumu !== undefined ? (item.stok_durumu ? 1 : 0) : 1);

      const stokKodu = clip(item.stok_kodu, 100);
      const barkodVal = clip(item.barkod, 100);
      const aciklamaVal = clip(item.aciklama, 500);
      const rawKoli = parseOptNum(item.koli_ici_adet);
      const koliIciAdet = (rawKoli !== null && Number.isFinite(rawKoli) && rawKoli > 0 && rawKoli <= 99999999.99) ? rawKoli : null;
      const rawAdetGr = parseOptNum(item.adet_gr);
      const adetGr = (rawAdetGr !== null && Number.isFinite(rawAdetGr) && rawAdetGr > 0 && rawAdetGr <= 99999999.99) ? rawAdetGr : null;
      const rawKdv = parseOptNum(item.kdv_orani);
      const kdvOrani = (rawKdv !== null && Number.isFinite(rawKdv) && rawKdv >= 0 && rawKdv <= 100) ? rawKdv : null;
      const kdvDahil = kdvOrani !== null
        ? (item.kdv_dahil !== undefined && item.kdv_dahil !== null ? (item.kdv_dahil ? 1 : 0) : 1)
        : null;
      const iskontoOrani = clip(item.iskonto_orani, 100);
      const iskontoTipi = iskontoOrani ? (item.iskonto_tipi || 'oran') : null;
      const pbId = parseInt(item.para_birimi_id) || 1;

      const birimId = await ensureUnit(clip(item.birim_adi, 50));
      const markaId = await ensureBrand(clip(item.marka_adi, 100));
      if (kdvOrani !== null) await ensureKdv(kdvOrani);

      let anaCatId = null;
      let leafCatId = null;
      const anaKatName = clip(item.ana_kategori, 100);
      if (anaKatName) {
        anaCatId = await ensureCategory(anaKatName, null);
        leafCatId = anaCatId;
      }
      const altKatName = clip(item.alt_kategori, 100);
      if (altKatName) {
        leafCatId = await ensureCategory(altKatName, anaCatId);
      }

      const codeKey = stokKodu ? normUpper(stokKodu) : null;
      const nameKey = normUpper(urunAdi);
      let existing = codeKey ? existingByCode.get(codeKey) : null;
      if (!existing) {
        const nameCand = existingByName.get(nameKey);
        if (nameCand && (!codeKey || !nameCand.stok_kodu)) {
          existing = nameCand;
        }
      }

      if (existing) {
        await pdb.query(
          `UPDATE urunler SET urun_adi=?, fiyat=?, birim_id=?, stok_durumu=?, para_birimi_id=?,
           marka_id=COALESCE(?, marka_id), kdv_orani=?, kdv_dahil=?, stok_kodu=COALESCE(?, stok_kodu),
           barkod=?, koli_ici_adet=?, adet_gr=?, stok_miktari=?, aciklama=?,
           iskonto_orani=?, iskonto_tipi=?, bilgi_guncelleme_tarihi=NOW() WHERE id=?`,
          [urunAdi, fiyat, birimId, stokDurumu, pbId, markaId, kdvOrani, kdvDahil, stokKodu,
           barkodVal, koliIciAdet, adetGr, stokMiktari, aciklamaVal, iskontoOrani, iskontoTipi, existing.id]
        );
        if (parseFloat(existing.fiyat) !== fiyat) {
          await pdb.query('INSERT INTO fiyat_gecmisi (urun_id, eski_fiyat, yeni_fiyat) VALUES (?, ?, ?)', [existing.id, existing.fiyat, fiyat]);
          existing.fiyat = fiyat;
        }
        if (stokKodu && !existing.stok_kodu) {
          existing.stok_kodu = stokKodu;
          existingByCode.set(codeKey, existing);
        }
        if (leafCatId) {
          await pdb.query('INSERT IGNORE INTO urun_kategori_iliskisi (urun_id, kategori_id) VALUES (?, ?)', [existing.id, leafCatId]);
        }
        updated++;
      } else {
        const [ins] = await pdb.query(
          `INSERT INTO urunler (urun_adi, fiyat, birim_id, gorsel_yolu, stok_durumu, para_birimi_id, marka_id, kdv_orani, kdv_dahil, stok_kodu, barkod, koli_ici_adet, adet_gr, stok_miktari, aciklama, iskonto_orani, iskonto_tipi)
           VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [urunAdi, fiyat, birimId, stokDurumu, pbId, markaId, kdvOrani, kdvDahil, stokKodu, barkodVal, koliIciAdet, adetGr, stokMiktari, aciklamaVal, iskontoOrani, iskontoTipi]
        );
        const newProd = { id: ins.insertId, urun_adi: urunAdi, stok_kodu: stokKodu, fiyat };
        if (codeKey) existingByCode.set(codeKey, newProd);
        existingByName.set(nameKey, newProd);
        if (leafCatId) {
          await pdb.query('INSERT IGNORE INTO urun_kategori_iliskisi (urun_id, kategori_id) VALUES (?, ?)', [ins.insertId, leafCatId]);
        }
        added++;
      }
    }

    res.json({ ok: true, added, updated, skipped, createdUnits, createdBrands, createdCategories, createdKdv });
  } catch (err) {
    console.error('Toplu import hatasi:', err);
    res.status(500).json({ error: err.message || 'Toplu aktarım sırasında hata oluştu.' });
  }
});

// Startup migrations: iskonto_orani + iskonto_tipi
['urunler', 'kategoriler', 'markalar'].forEach(tbl => {
  db.query(`ALTER TABLE ${tbl} ADD COLUMN iskonto_orani DECIMAL(10,2) NULL DEFAULT NULL`, (e1) => {
    if (e1 && e1.code !== 'ER_DUP_FIELDNAME') console.warn(`Migration uyarisi (${tbl}.iskonto_orani):`, e1.message);
  });
  db.query(`ALTER TABLE ${tbl} ADD COLUMN iskonto_tipi ENUM('oran','tutar') NULL DEFAULT NULL`, (e2) => {
    if (e2 && e2.code !== 'ER_DUP_FIELDNAME') console.warn(`Migration uyarisi (${tbl}.iskonto_tipi):`, e2.message);
  });
});

['urunler', 'kategoriler', 'markalar'].forEach(tbl => {
  db.query(`ALTER TABLE ${tbl} MODIFY COLUMN iskonto_orani VARCHAR(100) DEFAULT NULL`, (e) => {
    if (e && e.code !== 'ER_BAD_FIELD_ERROR') {}
  });
});

// Startup migration: musteriler.fiyat_tanimlari_id
db.query("ALTER TABLE musteriler ADD COLUMN fiyat_tanimlari_id INT NULL DEFAULT NULL", (err) => {
  if (err && err.code !== 'ER_DUP_FIELDNAME') console.warn('Migration uyarisi (musteriler.fiyat_tanimlari_id):', err.message);
  else {
    if (!err) console.log('✅ Migration: musteriler.fiyat_tanimlari_id kolonu eklendi');
    db.query('UPDATE musteriler m JOIN fiyat_tanimlari ft ON ft.ad = m.fiyat_tipi SET m.fiyat_tanimlari_id = ft.id WHERE m.fiyat_tipi IS NOT NULL AND m.fiyat_tanimlari_id IS NULL', (e2) => {
      if (!e2) console.log('✅ Migration: musteriler.fiyat_tanimlari_id backfill tamamlandı');
      db.query('UPDATE musteriler m LEFT JOIN fiyat_tanimlari ft ON m.fiyat_tanimlari_id = ft.id SET m.fiyat_tanimlari_id = NULL WHERE m.fiyat_tanimlari_id IS NOT NULL AND ft.id IS NULL', (e3, result) => {
        if (!e3 && result?.affectedRows > 0) console.log(`✅ Migration: ${result.affectedRows} müşteride geçersiz fiyat tanımı bağlantısı temizlendi`);
      });
      db.query('ALTER TABLE musteriler DROP COLUMN fiyat_tipi', (e4) => {});
    });
  }
});

// --- MUSTERILER API ---
app.get('/api/musteriler', (req, res) => {
  db.query('SELECT * FROM musteriler', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

app.post('/api/musteriler', (req, res) => {
  const { ad_soyad, vkn_tc, telefon, eposta, sifre, iskonto_orani, adres, fiyat_tanimlari_id } = req.body;
  if (!ad_soyad || !ad_soyad.trim()) return res.status(400).json({ error: 'Müşteri adı zorunludur.' });
  const iskonto = iskonto_orani || '0';
  db.query('INSERT INTO musteriler (ad_soyad, vkn_tc, telefon, eposta, sifre, iskonto_orani, adres, fiyat_tanimlari_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [ad_soyad, vkn_tc, telefon, eposta, sifre, iskonto, adres, fiyat_tanimlari_id ? parseInt(fiyat_tanimlari_id) : null], (err, result) => {
    if (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'Bu TC/VKN numarası başka bir müşteriye kayıtlıdır. Lütfen TC/VKN numaranızı kontrol ediniz.' });
      }
      return res.status(500).json({ error: err.message });
    }
    res.json({ id: result.insertId, ...req.body });
  });
});

app.put('/api/musteriler/:id', (req, res) => {
  const { ad_soyad, vkn_tc, telefon, eposta, sifre, iskonto_orani, adres, fiyat_tanimlari_id } = req.body;
  const handleDbErr = (err, res) => {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Bu TC/VKN numarası başka bir müşteriye kayıtlıdır. Lütfen TC/VKN numaranızı kontrol ediniz.' });
    }
    return res.status(500).json({ error: err.message });
  };
  if (sifre) {
    db.query('UPDATE musteriler SET ad_soyad=?, vkn_tc=?, telefon=?, eposta=?, sifre=?, iskonto_orani=?, adres=?, fiyat_tanimlari_id=? WHERE id=?',
      [ad_soyad, vkn_tc, telefon, eposta, sifre, iskonto_orani, adres, fiyat_tanimlari_id ? parseInt(fiyat_tanimlari_id) : null, req.params.id], (err) => {
      if (err) return handleDbErr(err, res);
      res.json({ success: true });
    });
  } else {
    db.query('UPDATE musteriler SET ad_soyad=?, vkn_tc=?, telefon=?, eposta=?, iskonto_orani=?, adres=?, fiyat_tanimlari_id=? WHERE id=?',
      [ad_soyad, vkn_tc, telefon, eposta, iskonto_orani, adres, fiyat_tanimlari_id ? parseInt(fiyat_tanimlari_id) : null, req.params.id], (err) => {
      if (err) return handleDbErr(err, res);
      res.json({ success: true });
    });
  }
});

app.delete('/api/musteriler/:id', (req, res) => {
  db.query('DELETE FROM musteriler WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// --- PERSONELLER API ---
app.get('/api/personeller', (req, res) => {
  const sql = `
    SELECT p.id, p.ad_soyad, p.kullanici_adi, p.sifre, p.kayit_tarihi,
    (SELECT GROUP_CONCAT(sayfa_adi) FROM personel_yetkileri WHERE personel_id = p.id) as yetkiler
    FROM personeller p
  `;
  db.query(sql, (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results.map(r => ({
      ...r,
      yetkiler: r.yetkiler ? r.yetkiler.split(',') : []
    })));
  });
});

app.post('/api/personeller', async (req, res) => {
  const { ad_soyad, kullanici_adi, sifre, yetkiler } = req.body;
  if (!ad_soyad || !ad_soyad.trim()) return res.status(400).json({ error: 'Ad Soyad zorunludur.' });
  if (!kullanici_adi || !kullanici_adi.trim()) return res.status(400).json({ error: 'Kullanıcı adı zorunludur.' });
  if (!sifre) return res.status(400).json({ error: 'Şifre zorunludur.' });

  // Lisans kullanıcı limiti kontrolü (yalnızca şablonda kullanici_sayisi ekliyse ve maxUsers tanımlıysa)
  try {
    const licStatus = req.licenseStatus || (licenseService ? await licenseService.getStatus({ forceRefresh: false }) : null);
    if (licStatus?.enabled && licStatus.features?.maxUsers != null) {
      const [[row]] = await db.promise().query('SELECT COUNT(*) AS cnt FROM personeller');
      const activeCount = Number(row?.cnt || 0);
      if (activeCount >= licStatus.features.maxUsers) {
        return res.status(403).json({
          code: 'LICENSE_USER_LIMIT_REACHED',
          error: `Lisans paketinizin maksimum kullanıcı sınırına (${licStatus.features.maxUsers}) ulaştınız.`,
          maxUsers: licStatus.features.maxUsers,
          activeStaffCount: activeCount,
        });
      }
    }
  } catch (err) {
    console.warn('Kullanıcı limiti kontrol hatası:', err.message);
  }

  db.query('INSERT INTO personeller (ad_soyad, kullanici_adi, sifre) VALUES (?, ?, ?)',
    [ad_soyad, kullanici_adi, sifre], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    const personelId = result.insertId;
    if (yetkiler && yetkiler.length > 0) {
      const values = yetkiler.map(y => [personelId, y]);
      db.query('INSERT INTO personel_yetkileri (personel_id, sayfa_adi) VALUES ?', [values], (err2) => {
        if (err2) console.error('Yetki ekleme hatasi:', err2);
      });
    }
    res.json({ id: personelId, ...req.body });
  });
});

app.put('/api/personeller/:id', (req, res) => {
  const { ad_soyad, kullanici_adi, sifre, yetkiler, eposta } = req.body;
  if (!ad_soyad || !ad_soyad.trim()) return res.status(400).json({ error: 'Ad Soyad zorunludur.' });
  if (!kullanici_adi || !kullanici_adi.trim()) return res.status(400).json({ error: 'Kullanıcı adı zorunludur.' });

  const sql = sifre
    ? 'UPDATE personeller SET ad_soyad=?, kullanici_adi=?, sifre=?, eposta=? WHERE id=?'
    : 'UPDATE personeller SET ad_soyad=?, kullanici_adi=?, eposta=? WHERE id=?';
  const params = sifre
    ? [ad_soyad, kullanici_adi, sifre, eposta || null, req.params.id]
    : [ad_soyad, kullanici_adi, eposta || null, req.params.id];
  db.query(sql, params, (err) => {
    if (err) return res.status(500).json({ error: err.message });
    if (Array.isArray(yetkiler)) {
      db.query('DELETE FROM personel_yetkileri WHERE personel_id = ?', [req.params.id], () => {
        if (yetkiler.length > 0) {
          const values = yetkiler.map(y => [req.params.id, y]);
          db.query('INSERT INTO personel_yetkileri (personel_id, sayfa_adi) VALUES ?', [values]);
        }
      });
    }
    res.json({ success: true });
  });
});

app.patch('/api/personeller/:id/profil', (req, res) => {
  const { ad_soyad, eposta } = req.body;
  if (!ad_soyad || !ad_soyad.trim()) return res.status(400).json({ error: 'Ad Soyad zorunludur.' });
  db.query('UPDATE personeller SET ad_soyad=?, eposta=? WHERE id=?',
    [ad_soyad.trim(), eposta ? eposta.trim() : null, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

app.post('/api/personeller/:id/sifre-degistir', (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword) return res.status(400).json({ error: 'Yeni şifre zorunludur.' });
  db.query('SELECT id FROM personeller WHERE id=? AND sifre=?', [req.params.id, currentPassword], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!rows || rows.length === 0) return res.status(400).json({ error: 'Mevcut şifre yanlış.' });
    db.query('UPDATE personeller SET sifre=? WHERE id=?', [newPassword, req.params.id], (err2) => {
      if (err2) return res.status(500).json({ error: err2.message });
      res.json({ success: true });
    });
  });
});

app.post('/api/personeller-reset/send-code', (req, res) => {
  const { email } = req.body;
  db.query('SELECT id, ad_soyad FROM personeller WHERE eposta = ?', [email], async (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    if (rows.length === 0) return res.status(404).json({ error: 'Bu e-posta adresiyle kayıtlı personel bulunamadı.' });

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = Date.now() + 5 * 60 * 1000;
    resetCodes[email] = { code, expires };

    const limitCheck = checkDailyLimit();
    if (!limitCheck.allowed) return res.status(429).json({ error: 'Günlük email limitine ulaşıldı.' });
    if (!resend) return res.status(503).json({ error: 'E-posta servisi şu an kullanılamıyor.' });

    try {
      await resend.emails.send({
        from: 'Bostan Manav <onboarding@resend.dev>',
        to: email,
        subject: '🔐 Şifre Sıfırlama Kodunuz',
        html: `<div style="font-family:sans-serif;max-width:480px;margin:auto;padding:32px;background:#f0fdf4;border-radius:16px"><div style="text-align:center;margin-bottom:24px"><div style="font-size:48px">🍉</div><h2 style="color:#0f172a">Bostan Manav</h2></div><p>Merhaba <strong>\${rows[0].ad_soyad}</strong>,</p><p>Şifre sıfırlama kodunuz:</p><div style="text-align:center;padding:24px;background:#fff;border-radius:12px;border:2px dashed #00b894;margin:24px 0"><span style="font-size:36px;font-weight:800;color:#00b894;letter-spacing:8px;font-family:monospace">\${code}</span></div><p style="color:#64748b;font-size:13px">Bu kod 5 dakika geçerlidir. Kimseyle paylaşmayın.</p></div>`
      });
      dailyEmailCount.count++;
      saveEmailCount(dailyEmailCount);
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: 'E-posta gönderilemedi.' });
    }
  });
});

app.post('/api/personeller-reset/reset-password', (req, res) => {
  const { email, code, newPassword } = req.body;
  const entry = resetCodes[email];
  if (!entry || entry.code !== code || Date.now() > entry.expires) {
    return res.status(400).json({ error: 'Geçersiz veya süresi dolmuş kod.' });
  }
  db.query('UPDATE personeller SET sifre=? WHERE eposta=?', [newPassword, email], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    delete resetCodes[email];
    res.json({ success: true });
  });
});

app.delete('/api/personeller/:id', (req, res) => {
  if (req.params.id === '1') return res.status(403).json({ error: 'Admin silinemez' });
  db.query('DELETE FROM personeller WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// --- LOGIN (GIRIS) ---
app.post('/api/login', (req, res) => {
  const { identity, password } = req.body;

  const checkCustomer = () => {
    const custSql = 'SELECT * FROM musteriler WHERE (eposta = ? OR telefon = ? OR vkn_tc = ?) AND sifre = ?';
    db.query(custSql, [identity, identity, identity, password], (err2, cust) => {
      if (err2 || !cust || cust.length === 0) return res.status(401).json({ error: 'Bilgiler hatali!' });
      res.clearCookie(ADMIN_COOKIE_NAME, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
      });
      return res.json({ user: cust[0], role: 'customer' });
    });
  };

  db.query('SELECT * FROM personeller WHERE kullanici_adi = ? AND sifre = ?', [identity, password], (err, staff) => {
    if (err) return res.status(500).json({ error: err.message });
    if (staff && staff.length > 0) {
      const pId = staff[0].id;
      const isAdmin = staff[0].kullanici_adi === 'admin';
      if (isAdmin) {
        const token = jwt.sign({ id: pId, kullanici_adi: staff[0].kullanici_adi, role: 'admin' }, JWT_ADMIN_SECRET, { expiresIn: '7d' });
        res.cookie(ADMIN_COOKIE_NAME, token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          maxAge: 7 * 24 * 60 * 60 * 1000,
        });
      } else {
        // Personel: yalnızca sipariş listesi gibi yetkiye bağlı uçlar için oturum çerezi (admin yetkisi vermez)
        const token = jwt.sign({ id: pId, kullanici_adi: staff[0].kullanici_adi, role: 'staff' }, JWT_ADMIN_SECRET, { expiresIn: '7d' });
        res.cookie(ADMIN_COOKIE_NAME, token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          maxAge: 7 * 24 * 60 * 60 * 1000,
        });
      }
      db.query('SELECT sayfa_adi FROM personel_yetkileri WHERE personel_id = ?', [pId], (err3, perms) => {
        const yetkiler = perms ? perms.map(p => p.sayfa_adi) : [];
        return res.json({ user: { ...staff[0], yetkiler }, role: isAdmin ? 'admin' : 'staff' });
      });
      return;
    }
    checkCustomer();
  });
});

// --- SIFRE DOGRULAMA ---
app.post('/api/verify-password', (req, res) => {
  const { userId, password, role } = req.body;
  if (!['staff', 'customer'].includes(role)) return res.status(400).json({ valid: false });
  const table = role === 'staff' ? 'personeller' : 'musteriler';
  db.query(`SELECT id FROM \${table} WHERE id = ? AND sifre = ?`, [userId, password], (err, rows) => {
    if (err || !rows || rows.length === 0) return res.json({ valid: false });
    res.json({ valid: true });
  });
});

// --- SIFRE SIFIRLAMA (FORGOT PASSWORD) ---
app.post('/api/send-reset-code', (req, res) => {
  const { email } = req.body;
  db.query('SELECT id, ad_soyad FROM musteriler WHERE eposta = ?', [email], async (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    if (rows.length === 0) return res.status(404).json({ error: 'Bu e-posta adresiyle kayitli musteri bulunamadi.' });

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = Date.now() + 5 * 60 * 1000;

    resetCodes[email] = { code, expires };

    const limitCheck = checkDailyLimit();
    if (!limitCheck.allowed) {
      return res.status(429).json({ 
        error: 'Gunluk email limitine ulasildi. Lutfen yarın tekrar deneyin.', 
        limitReached: true,
        retryAfter: 'Yarin'
      });
    }

    if (!resend) {
      console.error('[MAIL] RESEND_API_KEY bulunamadı. Lütfen .env dosyasını kontrol edin ve PM2\'yi yeniden başlatın: pm2 restart manav-backend');
      return res.status(503).json({ error: 'E-posta servisi şu an kullanılamıyor. Lütfen yöneticinizle iletişime geçin.' });
    }

    try {
      await resend.emails.send({
        from: 'Bostan Manav <onboarding@resend.dev>',
        to: email,
        subject: '🔐 Şifre Sıfırlama Kodunuz',
        text: `Merhaba \${rows[0].ad_soyad},\\n\\nŞifre sıfırlama kodunuz: \${code}\\nBu kod 5 dakika süreyle geçerlidir.\\n\\nİyi günler dileriz.`,
        html: `
          <!DOCTYPE html>
          <html lang="tr">
          <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Şifre Sıfırlama - Bostan Manav</title>
          </head>
          <body style="margin: 0; padding: 0; background-color: #f0fdf4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" style="padding: 40px 20px;">
                  <table role="presentation" width="480" cellpadding="0" cellspacing="0" border="0" style="max-width: 480px; width: 100%; background: #ffffff; border-radius: 24px; overflow: hidden; box-shadow: 0 10px 40px rgba(0,0,0,0.1);">
                    <tr>
                      <td style="background: linear-gradient(135deg, #00b894 0%, #00d2ab 100%); padding: 40px; text-align: center;">
                        <div style="font-size: 56px; margin-bottom: 12px;">🍉</div>
                        <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 800;">Bostan Manav</h1>
                        <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.9); font-size: 15px;">Şifre Sıfırlama İşlemi</p>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding: 40px 32px;">
                        <p style="margin: 0 0 20px 0; color: #1e293b; font-size: 16px; line-height: 1.6;">
                          Merhaba <strong style="color: #00b894;">\${rows[0].ad_soyad}</strong>,
                        </p>
                        <p style="margin: 0 0 24px 0; color: #64748b; font-size: 15px; line-height: 1.6;">
                          Şifrenizi sıfırlamak için aşağıdaki 6 haneli doğrulama kodunu kullanabilirsiniz:
                        </p>
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 32px 0;">
                          <tr>
                            <td align="center">
                              <div style="background: #f0fdf4; border: 2px dashed #00b894; border-radius: 16px; padding: 28px 36px; display: inline-block;">
                                <p style="margin: 0 0 8px 0; color: #94a3b8; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">Doğrulama Kodunuz</p>
                                <div style="font-size: 40px; font-weight: 800; color: #00b894; letter-spacing: 10px; text-align: center; font-family: 'Courier New', monospace;">
                                  \${code}
                                </div>
                              </div>
                            </td>
                          </tr>
                        </table>
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 24px 0;">
                          <tr>
                            <td align="center">
                              <div style="background: #fef3c7; border-left: 4px solid #f59e0b; border-radius: 8px; padding: 14px 20px; display: inline-block;">
                                <span style="color: #92400e; font-size: 14px; font-weight: 600;">
                                  ⏱️ Bu kod <strong>5 dakika</strong> süreyle geçerlidir
                                </span>
                              </div>
                            </td>
                          </tr>
                        </table>
                        <p style="margin: 24px 0 0 0; color: #94a3b8; font-size: 13px; line-height: 1.6; text-transform: none; text-align: center;">
                          Bu kodu kimseyle paylaşmayın. E-postanızda kodu kopyalayıp şifre sıfırlama ekranına yapıştırabilirsiniz.
                        </p>
                      </td>
                    </tr>
                    <tr>
                      <td style="background: #f8fafc; padding: 28px; text-align: center; border-top: 1px solid #e2e8f0;">
                        <p style="margin: 0 0 12px 0; color: #64748b; font-size: 13px;">
                          <strong>Bu talebi siz yapmadınız mı?</strong><br>
                          <span style="color: #94a3b8;">Hesabınızın güvenliği için bizimle iletişime geçin.</span>
                        </p>
                        <p style="margin: 16px 0 0 0; padding-top: 16px; border-top: 1px solid #e2e8f0; color: #cbd5e1; font-size: 12px;">
                          © 2024 Bostan Manav
                        </p>
                      </td>
                    </tr>
                  </table>
                  <p style="margin: 20px 0 0 0; color: #94a3b8; font-size: 12px;">
                    Bu e-posta otomatik olarak gönderilmiştir.
                  </p>
                </td>
              </tr>
            </table>
          </body>
          </html>
        `
      });
      dailyEmailCount.count++;
      saveEmailCount(dailyEmailCount);
      res.json({ success: true, message: 'Kod e-posta adresinize gonderildi.', remaining: limitCheck.remaining - 1 });
    } catch (error) {
      console.error('Mail gonderme hatasi:', error);
      res.status(500).json({ error: 'E-posta gonderilemedi. Lütfen daha sonra tekrar deneyin.' });
    }
  });
});

app.post('/api/verify-reset-code', (req, res) => {
  const { email, code } = req.body;
  const entry = resetCodes[email];

  if (!entry) return res.status(400).json({ valid: false, error: 'Kod bulunamadi veya suresi dolmus.' });
  if (Date.now() > entry.expires) {
    delete resetCodes[email];
    return res.status(400).json({ valid: false, error: 'Kodun suresi dolmus.' });
  }
  if (entry.code !== code) return res.status(400).json({ valid: false, error: 'Hatali kod.' });

  res.json({ valid: true });
});

app.post('/api/reset-password', (req, res) => {
  const { email, code, newPassword } = req.body;
  const entry = resetCodes[email];

  if (!entry || entry.code !== code || Date.now() > entry.expires) {
    return res.status(400).json({ error: 'Gecersiz veya suresi dolmus kod.' });
  }

  db.query('UPDATE musteriler SET sifre = ? WHERE eposta = ?', [newPassword, email], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    delete resetCodes[email];
    res.json({ success: true, message: 'Sifreniz basariyla guncellendi.' });
  });
});

// ==================== VERİ YEDEKLEMe & GERİ YÜKLEME ====================

app.get('/api/backup', (req, res) => {
  const queries = {
    para_birimleri: 'SELECT id, ad, kisa_ad, sembol, kur_tipi, kur, kur_turu FROM para_birimleri WHERE id != 1',
    urunler: 'SELECT id, urun_adi, fiyat, birim_id, gorsel_yolu, stok_durumu, bilgi_guncelleme_tarihi, para_birimi_id, marka_id, kdv_orani, kdv_dahil, stok_kodu, barkod, koli_ici_adet, adet_gr, stok_miktari, aciklama, iskonto_orani, iskonto_tipi FROM urunler',
    kategoriler: 'SELECT * FROM kategoriler',
    birimler: 'SELECT * FROM birimler',
    musteriler: 'SELECT id, ad_soyad, vkn_tc, telefon, eposta, sifre, iskonto_orani, adres FROM musteriler',
    personeller: 'SELECT id, ad_soyad, kullanici_adi, sifre FROM personeller',
    personel_yetkileri: 'SELECT personel_id, sayfa_adi FROM personel_yetkileri',
    urun_kategori_iliskisi: 'SELECT urun_id, kategori_id FROM urun_kategori_iliskisi',
  };
  const result = {};
  const keys = Object.keys(queries);
  let done = 0;
  keys.forEach(key => {
    db.query(queries[key], (err, rows) => {
      if (err) { result[key] = []; } else { result[key] = rows; }
      done++;
      if (done === keys.length) {
        res.setHeader('Content-Disposition', `attachment; filename="bostan_yedek_\${new Date().toISOString().slice(0,10)}.json"`);
        res.json({ version: 2, createdAt: new Date().toISOString(), data: result });
      }
    });
  });
});

const escapeSqlValue = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return 'NULL';
    return "'" + v.toISOString().replace('T', ' ').replace(/\.\d+Z$/, '') + "'";
  }
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? '1' : '0';
  return "'" + String(v)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\0/g, '\\0') + "'";
};

const SQL_BACKUP_TABLES = {
  para_birimleri: {
    sql: 'SELECT id, ad, kisa_ad, sembol, kur_tipi, kur, kur_turu FROM para_birimleri WHERE id != 1',
    fields: ['id', 'ad', 'kisa_ad', 'sembol', 'kur_tipi', 'kur', 'kur_turu']
  },
  kategoriler: {
    sql: 'SELECT id, kategori_adi, ust_kategori_id, sira, iskonto_orani, iskonto_tipi FROM kategoriler',
    fields: ['id', 'kategori_adi', 'ust_kategori_id', 'sira', 'iskonto_orani', 'iskonto_tipi']
  },
  birimler: {
    sql: 'SELECT id, birim_adi FROM birimler',
    fields: ['id', 'birim_adi']
  },
  markalar: {
    sql: 'SELECT id, ad, gorsel, sira, iskonto_orani, iskonto_tipi FROM markalar',
    fields: ['id', 'ad', 'gorsel', 'sira', 'iskonto_orani', 'iskonto_tipi']
  },
  kdv_oranlari: {
    sql: 'SELECT id, oran, dahil FROM kdv_oranlari',
    fields: ['id', 'oran', 'dahil']
  },
  fiyat_tanimlari: {
    sql: 'SELECT id, ad, baslangic_tarihi, bitis_tarihi FROM fiyat_tanimlari',
    fields: ['id', 'ad', 'baslangic_tarihi', 'bitis_tarihi']
  },
  urunler: {
    sql: `SELECT id, urun_adi, fiyat, birim_id, gorsel_yolu, stok_durumu, bilgi_guncelleme_tarihi,
      para_birimi_id, marka_id, kdv_orani, kdv_dahil, stok_kodu, barkod, koli_ici_adet, adet_gr, stok_miktari, aciklama, iskonto_orani, iskonto_tipi FROM urunler`,
    fields: ['id', 'urun_adi', 'fiyat', 'birim_id', 'gorsel_yolu', 'stok_durumu', 'bilgi_guncelleme_tarihi',
      'para_birimi_id', 'marka_id', 'kdv_orani', 'kdv_dahil', 'stok_kodu', 'barkod', 'koli_ici_adet', 'adet_gr', 'stok_miktari', 'aciklama', 'iskonto_orani', 'iskonto_tipi']
  },
  fiyatlar: {
    // sql/fields: getFiyatlarBackupDef() ile şemaya göre çözülür (fiyat_tanimi_id eski DB'de olmayabilir)
    sql: null,
    fields: null
  },
  fiyat_gecmisi: {
    sql: 'SELECT id, urun_id, eski_fiyat, yeni_fiyat, degisim_tarihi, degisim_tipi, fiyat_id, fiyat_tanimi_id FROM fiyat_gecmisi',
    fields: ['id', 'urun_id', 'eski_fiyat', 'yeni_fiyat', 'degisim_tarihi', 'degisim_tipi', 'fiyat_id', 'fiyat_tanimi_id']
  },
  musteriler: {
    sql: 'SELECT id, ad_soyad, vkn_tc, telefon, eposta, sifre, iskonto_orani, adres, fiyat_tanimlari_id FROM musteriler',
    fields: ['id', 'ad_soyad', 'vkn_tc', 'telefon', 'eposta', 'sifre', 'iskonto_orani', 'adres', 'fiyat_tanimlari_id']
  },
  personeller: {
    sql: "SELECT id, ad_soyad, kullanici_adi, sifre FROM personeller WHERE kullanici_adi != 'admin'",
    fields: ['id', 'ad_soyad', 'kullanici_adi', 'sifre']
  },
  personel_yetkileri: {
    sql: 'SELECT personel_id, sayfa_adi FROM personel_yetkileri',
    fields: ['personel_id', 'sayfa_adi']
  },
  urun_kategori_iliskisi: {
    sql: 'SELECT urun_id, kategori_id FROM urun_kategori_iliskisi',
    fields: ['urun_id', 'kategori_id']
  },
  site_settings: {
    sql: 'SELECT `key`, `value` FROM site_settings',
    fields: ['key', 'value']
  }
};

const SQL_BACKUP_TABLE_LABELS = {
  para_birimleri: 'Para Birimleri',
  kategoriler: 'Kategoriler',
  birimler: 'Birimler',
  markalar: 'Markalar',
  kdv_oranlari: 'KDV Oranları',
  fiyat_tanimlari: 'Fiyat Tanımları',
  urunler: 'Ürünler',
  fiyatlar: 'Fiyatlar',
  fiyat_gecmisi: 'Fiyat Geçmişi',
  musteriler: 'Müşteriler',
  personeller: 'Personel',
  personel_yetkileri: 'Personel Yetkileri',
  urun_kategori_iliskisi: 'Ürün-Kategori İlişkisi',
  site_settings: 'Site Ayarları',
};

const FIYATLAR_BACKUP_WANT = [
  'id', 'fiyat_tanimi_id', 'fiyat_adi', 'urun_id', 'birim_id', 'carpan', 'fiyat', 'para_birimi_id',
  'kdv_oran_id', 'kdv_dahil', 'iskonto_tipi', 'iskonto_orani', 'barkod'
];

let fiyatlarBackupDefCache = null;

const getFiyatlarBackupDef = async () => {
  if (fiyatlarBackupDefCache) return fiyatlarBackupDefCache;
  const [cols] = await db.promise().query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fiyatlar'`
  );
  const colSet = new Set(cols.map(c => c.COLUMN_NAME));
  const fields = FIYATLAR_BACKUP_WANT.filter(f => colSet.has(f));
  if (!fields.length) throw new Error('fiyatlar tablosunda yedeklenecek kolon bulunamadı');
  fiyatlarBackupDefCache = {
    sql: `SELECT ${fields.join(', ')} FROM fiyatlar`,
    fields
  };
  return fiyatlarBackupDefCache;
};

const getBackupTableDef = async (key) => {
  if (key === 'fiyatlar') return getFiyatlarBackupDef();
  return SQL_BACKUP_TABLES[key];
};

const SQL_BACKUP_CLEAR = [
  'TRUNCATE TABLE `urun_kategori_iliskisi`',
  'TRUNCATE TABLE `personel_yetkileri`',
  'TRUNCATE TABLE `fiyat_gecmisi`',
  'TRUNCATE TABLE `fiyatlar`',
  'TRUNCATE TABLE `urunler`',
  'TRUNCATE TABLE `markalar`',
  'TRUNCATE TABLE `kategoriler`',
  'TRUNCATE TABLE `birimler`',
  'TRUNCATE TABLE `fiyat_tanimlari`',
  'TRUNCATE TABLE `kdv_oranlari`',
  'TRUNCATE TABLE `site_settings`',
  'TRUNCATE TABLE `musteriler`',
  'DELETE FROM `para_birimleri` WHERE id != 1',
  "DELETE FROM `personeller` WHERE `kullanici_adi` != 'admin'"
];

const SQL_BACKUP_INSERT_ORDER = [
  'para_birimleri', 'kategoriler', 'birimler', 'markalar', 'kdv_oranlari', 'fiyat_tanimlari',
  'urunler', 'fiyatlar', 'fiyat_gecmisi', 'musteriler', 'personeller',
  'personel_yetkileri', 'urun_kategori_iliskisi', 'site_settings'
];

const buildSqlBackupContent = (results, fieldOverrides = {}) => {
  const now = new Date();
  const lines = [
    '-- Bostan Manav SQL Yedeği',
    `-- Oluşturulma: ${now.toISOString()}`,
    '-- Sürüm: 4',
    '-- Bu dosya otomatik oluşturulmuştur.',
    '',
    'SET FOREIGN_KEY_CHECKS = 0;',
    '',
    '-- Mevcut verileri temizle'
  ];
  SQL_BACKUP_CLEAR.forEach(stmt => lines.push(`${stmt};`));
  lines.push('');

  SQL_BACKUP_INSERT_ORDER.forEach(tbl => {
    const rows = results[tbl] || [];
    const fields = fieldOverrides[tbl] || SQL_BACKUP_TABLES[tbl].fields;
    if (!fields?.length) return;
    lines.push(`-- ${tbl}`);
    if (rows.length === 0) {
      lines.push('-- (boş tablo)', '');
      return;
    }
    const fieldList = fields.map(f => `\`${f}\``).join(', ');
    const CHUNK = 50;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      const vals = chunk.map(row => `(${fields.map(f => escapeSqlValue(row[f])).join(', ')})`).join(',\n  ');
      lines.push(`INSERT INTO \`${tbl}\` (${fieldList}) VALUES`);
      lines.push(`  ${vals};`);
    }
    lines.push('');
  });

  lines.push('SET FOREIGN_KEY_CHECKS = 1;');
  return lines.join('\n');
};

const parseSqlBackupStatements = (body) => {
  const statements = [];
  let current = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      current += ch;
      escaped = true;
      continue;
    }
    if (ch === "'") {
      inString = !inString;
      current += ch;
      continue;
    }
    if (ch === ';' && !inString) {
      const stmt = current.split('\n').filter(line => !line.trim().startsWith('--')).join('\n').trim();
      if (stmt) statements.push(stmt);
      current = '';
      continue;
    }
    current += ch;
  }
  const tail = current.split('\n').filter(line => !line.trim().startsWith('--')).join('\n').trim();
  if (tail) statements.push(tail);
  return statements;
};

app.get('/api/backup-sql/test', async (req, res) => {
  try {
    const tables = [];
    const missingTables = [];
    const errors = [];
    let toplamKayit = 0;

    for (const key of Object.keys(SQL_BACKUP_TABLES)) {
      const label = SQL_BACKUP_TABLE_LABELS[key] || key;
      try {
        const [[existsRow]] = await db.promise().query(
          'SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?',
          [key]
        );
        if (!existsRow.c) {
          missingTables.push(key);
          tables.push({ key, label, count: 0, status: 'missing' });
          continue;
        }
        const def = await getBackupTableDef(key);
        const [rows] = await db.promise().query(def.sql);
        const count = rows.length;
        toplamKayit += count;
        tables.push({ key, label, count, status: 'ok' });
      } catch (e) {
        errors.push({ key, message: e.message });
        tables.push({ key, label, count: null, status: 'error', error: e.message });
      }
    }

    const countGorsel = async (sql) => {
      const [[row]] = await db.promise().query(sql);
      return row.c || 0;
    };

    const urunGorselToplam = await countGorsel("SELECT COUNT(*) AS c FROM urunler WHERE gorsel_yolu IS NOT NULL AND gorsel_yolu != ''");
    const urunGorselDb = await countGorsel("SELECT COUNT(*) AS c FROM urunler WHERE gorsel_yolu REGEXP '^data:image/[^;]+;base64,'");
    const urunGorselDosya = await countGorsel("SELECT COUNT(*) AS c FROM urunler WHERE gorsel_yolu LIKE '/uploads/%' OR gorsel_yolu LIKE '/api/uploads/%'");
    const markaGorselToplam = await countGorsel("SELECT COUNT(*) AS c FROM markalar WHERE gorsel IS NOT NULL AND gorsel != ''");
    const markaGorselDb = await countGorsel("SELECT COUNT(*) AS c FROM markalar WHERE gorsel REGEXP '^data:image/[^;]+;base64,'");
    const markaGorselDosya = await countGorsel("SELECT COUNT(*) AS c FROM markalar WHERE gorsel LIKE '/uploads/%' OR gorsel LIKE '/api/uploads/%'");

    let urunDosyaEksik = 0;
    let markaDosyaEksik = 0;
    const [urunDosyaRows] = await db.promise().query("SELECT gorsel_yolu FROM urunler WHERE gorsel_yolu LIKE '/uploads/%' OR gorsel_yolu LIKE '/api/uploads/%'");
    for (const row of urunDosyaRows) {
      const fp = gorselPathToFilesystem(row.gorsel_yolu);
      if (!fp || !fs.existsSync(fp)) urunDosyaEksik++;
    }
    const [markaDosyaRows] = await db.promise().query("SELECT gorsel FROM markalar WHERE gorsel LIKE '/uploads/%' OR gorsel LIKE '/api/uploads/%'");
    for (const row of markaDosyaRows) {
      const fp = gorselPathToFilesystem(row.gorsel);
      if (!fp || !fs.existsSync(fp)) markaDosyaEksik++;
    }

    const [siteRows] = await db.promise().query("SELECT `key`, `value` FROM site_settings WHERE `key` IN ('logo', 'favicon', 'varsayilan_urun_resmi')");
    const siteGorseller = { logo: false, favicon: false, varsayilan_urun_resmi: false };
    siteRows.forEach(r => {
      if (r.value && String(r.value).trim()) siteGorseller[r.key] = true;
    });

    const uyari = [];
    if (missingTables.length) uyari.push(`${missingTables.length} tablo veritabanında bulunamadı.`);
    if (errors.length) uyari.push(`${errors.length} tablo okunurken hata oluştu.`);
    if (urunDosyaEksik) uyari.push(`${urunDosyaEksik} ürün görseli dosya sisteminde eksik.`);
    if (markaDosyaEksik) uyari.push(`${markaDosyaEksik} marka logosu dosya sisteminde eksik.`);

    const ok = missingTables.length === 0 && errors.length === 0 && urunDosyaEksik === 0 && markaDosyaEksik === 0;

    res.json({
      ok,
      testedAt: new Date().toISOString(),
      backupVersion: 4,
      tables,
      missingTables,
      ozet: {
        tabloSayisi: tables.filter(t => t.status === 'ok').length,
        toplamKayit,
        yedeklenecekTablo: Object.keys(SQL_BACKUP_TABLES).length,
      },
      gorseller: {
        urunToplam: urunGorselToplam,
        urunVeritabani: urunGorselDb,
        urunDosya: urunGorselDosya,
        urunDosyaEksik,
        markaToplam: markaGorselToplam,
        markaVeritabani: markaGorselDb,
        markaDosya: markaGorselDosya,
        markaDosyaEksik,
        siteAyarGorselleri: siteGorseller,
        toplamGorselKayit: urunGorselToplam + markaGorselToplam + Object.values(siteGorseller).filter(Boolean).length,
      },
      uyari,
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('/api/backup-sql', async (req, res) => {
  try {
    const results = {};
    const fieldOverrides = {};
    const keys = Object.keys(SQL_BACKUP_TABLES);
    for (const key of keys) {
      try {
        const def = await getBackupTableDef(key);
        const [rows] = await db.promise().query(def.sql);
        results[key] = rows;
        if (key === 'fiyatlar') fieldOverrides.fiyatlar = def.fields;
      } catch (err) {
        console.error(`[SQL Backup] ${key} okunamadı:`, err.message);
        results[key] = [];
      }
    }
    const out = buildSqlBackupContent(results, fieldOverrides);
    const dateStr = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="bostan_yedek_${dateStr}.sql"`);
    res.send(out);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/restore-sql', (req, res) => {
  const body = typeof req.body === 'string' ? req.body : '';
  if (!body || !body.includes('-- Bostan Manav SQL Yedeği')) {
    return res.status(400).json({ success: false, error: 'Geçersiz SQL dosyası. Yalnızca bu sistemden alınan .sql yedekleri yüklenebilir.' });
  }

  const statements = parseSqlBackupStatements(body);
  if (statements.length === 0) {
    return res.status(400).json({ success: false, error: 'SQL dosyasında geçerli komut bulunamadı.' });
  }

  const allStatements = [
    'SET FOREIGN_KEY_CHECKS=0',
    ...statements.filter(s => !/^SET FOREIGN_KEY_CHECKS/i.test(s.trim())),
    'SET FOREIGN_KEY_CHECKS=1'
  ];

  let idx = 0;
  let executed = 0;
  const runNext = () => {
    if (idx >= allStatements.length) {
      console.log(`[SQL Restore] Tamamlandı: ${executed}/${allStatements.length} komut çalıştırıldı.`);
      return res.json({ success: true, executed });
    }
    const stmt = allStatements[idx++];
    db.query(stmt, (err) => {
      if (err) {
        const preview = stmt.replace(/\n/g, ' ').slice(0, 150);
        console.error(`SQL restore hatası: ${preview} — ${err.message}`);
        const up = stmt.trim().toUpperCase();
        if (up.startsWith('INSERT') || up.startsWith('TRUNCATE') || up.startsWith('DELETE') || up.startsWith('UPDATE')) {
          db.query('SET FOREIGN_KEY_CHECKS=1', () => {});
          return res.status(500).json({
            success: false,
            error: `Komut ${idx}/${allStatements.length} başarısız: ${err.message}`,
            failedStatement: stmt.slice(0, 200)
          });
        }
      } else {
        executed++;
      }
      runNext();
    });
  };
  runNext();
});

app.post('/api/restore', (req, res) => {
  const backup = req.body;
  if (!backup || !backup.data) {
    return res.status(400).json({ error: 'Geçersiz yedek dosyası.' });
  }
  const { urunler, kategoriler, birimler, musteriler, personeller, personel_yetkileri } = backup.data;
  const para_birimleri = backup.data.para_birimleri || [];
  const urun_kategori_iliskisi = backup.data.urun_kategori_iliskisi || backup.data.urun_kategoriler || [];

  const safePersoneller = (personeller || []).filter(p => p.kullanici_adi !== 'admin');

  const toMysqlDate = (v) => {
    if (!v) return null;
    if (typeof v === 'string' && v.includes('T')) {
      return v.replace('T', ' ').replace(/\\.\\d+Z$/, '').replace('Z', '');
    }
    return v;
  };

  const insertRows = (table, rows, fields, cb) => {
    if (!rows || rows.length === 0) return cb(null);
    const placeholders = rows.map(() => `(\${fields.map(() => '?').join(',')})`).join(',');
    const values = rows.flatMap(r => fields.map(f => {
      const v = r[f] !== undefined ? r[f] : null;
      if (f === 'sifre' && (v === null || v === undefined)) return '';
      return toMysqlDate(v);
    }));
    db.query(`INSERT INTO \${table} (\${fields.join(',')}) VALUES \${placeholders}`, values, cb);
  };

  db.query('SELECT id, gorsel_yolu FROM urunler', (imgErr, imgRows) => {
    const existingImages = {};
    if (!imgErr && imgRows) {
      imgRows.forEach(r => { if (r.gorsel_yolu) existingImages[r.id] = r.gorsel_yolu; });
    }
    const urunlerMerged = (urunler || []).map(u => (
      (!u.gorsel_yolu && existingImages[u.id]) ? { ...u, gorsel_yolu: existingImages[u.id] } : u
    ));

    db.query('SET FOREIGN_KEY_CHECKS=0', (err) => {
      if (err) return res.status(500).json({ error: err.message });
      const deletes = [
        'DELETE FROM urun_kategori_iliskisi',
        'DELETE FROM fiyat_gecmisi',
        'DELETE FROM personel_yetkileri',
        'DELETE FROM urunler',
        'DELETE FROM kategoriler',
        'DELETE FROM birimler',
        'DELETE FROM musteriler',
        'DELETE FROM para_birimleri WHERE id != 1',
        'DELETE FROM personeller WHERE kullanici_adi != "admin"',
      ];
      let di = 0;
      const runDeletes = () => {
        if (di >= deletes.length) return runInserts();
        db.query(deletes[di++], (e) => { if (e) console.warn('Delete uyarı:', e.message); runDeletes(); });
      };
      const runInserts = () => {
        insertRows('para_birimleri', para_birimleri, ['id','ad','kisa_ad','sembol','kur_tipi','kur','kur_turu'], err => {
          if (err) return finish(err);
          insertRows('kategoriler', kategoriler, ['id','kategori_adi','ust_kategori_id'], err => {
            if (err) return finish(err);
            insertRows('birimler', birimler, ['id','birim_adi'], err => {
              if (err) return finish(err);
              insertRows('urunler', urunlerMerged, ['id','urun_adi','fiyat','birim_id','gorsel_yolu','stok_durumu','bilgi_guncelleme_tarihi','para_birimi_id'], err => {
                if (err) return finish(err);
                insertRows('musteriler', musteriler, ['id','ad_soyad','vkn_tc','telefon','eposta','sifre','iskonto_orani','adres'], err => {
                  if (err) return finish(err);
                  insertRows('personeller', safePersoneller, ['id','ad_soyad','kullanici_adi','sifre'], err => {
                    if (err) return finish(err);
                    insertRows('personel_yetkileri', personel_yetkileri || [], ['personel_id','sayfa_adi'], err => {
                      if (err) return finish(err);
                      insertRows('urun_kategori_iliskisi', urun_kategori_iliskisi || [], ['urun_id','kategori_id'], err => {
                        finish(err);
                      });
                    });
                  });
                });
              });
            });
          });
        });
      };
      const finish = (err) => {
        db.query('SET FOREIGN_KEY_CHECKS=1', () => {
          if (err) return res.status(500).json({ error: err.message });
          res.json({ success: true, message: 'Veriler başarıyla geri yüklendi.' });
        });
      };
      runDeletes();
    });
  });
});

// ==================== PARA BİRİMİ ====================

db.query(`CREATE TABLE IF NOT EXISTS para_birimleri (
  id INT PRIMARY KEY AUTO_INCREMENT,
  ad VARCHAR(100) NOT NULL,
  kisa_ad VARCHAR(20) NOT NULL,
  sembol VARCHAR(10) NOT NULL,
  kur_tipi ENUM('manuel','api') NOT NULL DEFAULT 'manuel',
  kur DECIMAL(15,6) NOT NULL DEFAULT 1.000000,
  son_guncelleme TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)`, (err) => {
  if (err) { console.warn('para_birimleri tablo olusturma hatasi:', err.message); return; }
  db.query(`INSERT IGNORE INTO para_birimleri (id, ad, kisa_ad, sembol, kur_tipi, kur) VALUES (1, 'Türk Lirası', 'TRY', '₺', 'manuel', 1.000000)`, (e) => {
    if (!e) console.log('✅ Migration: para_birimleri tablosu ve varsayılan TRY hazır');
    db.query(`ALTER TABLE urunler ADD COLUMN para_birimi_id INT NULL DEFAULT 1`, (e2) => {
      if (e2 && e2.code !== 'ER_DUP_FIELDNAME') console.warn('Migration uyarisi (urunler.para_birimi_id):', e2.message);
    });
    db.query(`ALTER TABLE para_birimleri ADD COLUMN kur_turu ENUM('doviz_alis','doviz_satis','efektif_alis','efektif_satis') NOT NULL DEFAULT 'doviz_satis'`, (e3) => {
      if (e3 && e3.code !== 'ER_DUP_FIELDNAME') console.warn('Migration uyarisi (para_birimleri.kur_turu):', e3.message);
    });
  });
});

const https = require('https');
const http = require('http');
function tcmbKurlariCek(callback) {
  const url = 'https://www.tcmb.gov.tr/kurlar/today.xml';
  https.get(url, (res) => {
    let data = '';
    res.on('data', chunk => { data += chunk; });
    res.on('end', () => {
      try {
        const kurlar = {};
        const blocks = data.matchAll(/<Currency[^>]*CurrencyCode="([^"]+)"[^>]*>([\s\S]*?)<\/Currency>/g);
        const getVal = (block, tag) => {
          const m = block.match(new RegExp(`<${tag}>\\s*([\\d,.]+)\\s*</${tag}>`));
          if (!m) return null;
          const v = parseFloat(m[1].replace(',', '.'));
          return (!isNaN(v) && v > 0) ? v : null;
        };
        for (const m of blocks) {
          const kod = m[1];
          const block = m[2];
          const entry = {
            doviz_alis: getVal(block, 'ForexBuying'),
            doviz_satis: getVal(block, 'ForexSelling'),
            efektif_alis: getVal(block, 'BanknoteBuying'),
            efektif_satis: getVal(block, 'BanknoteSelling')
          };
          if (entry.doviz_satis || entry.efektif_satis) kurlar[kod] = entry;
        }
        callback(null, kurlar);
      } catch (e) {
        callback(e, null);
      }
    });
  }).on('error', (e) => callback(e, null));
}

app.get('/api/tcmb-kur', (req, res) => {
  tcmbKurlariCek((err, kurlar) => {
    if (err || !kurlar) return res.status(500).json({ error: 'TCMB kurları çekilemedi.' });
    res.json(kurlar);
  });
});

app.get('/api/para-birimleri', (req, res) => {
  db.query('SELECT * FROM para_birimleri ORDER BY id', (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/para-birimleri', (req, res) => {
  const { ad, kisa_ad, sembol, kur_tipi, kur, kur_turu } = req.body;
  if (!ad || !kisa_ad || !sembol) return res.status(400).json({ error: 'Ad, kısa ad ve sembol zorunludur.' });
  const kurDegeri = parseFloat(kur) || 1;
  const validKurTuru = ['doviz_alis','doviz_satis','efektif_alis','efektif_satis'].includes(kur_turu) ? kur_turu : 'doviz_satis';
  const kisaAdNorm = kisa_ad.trim().toUpperCase();
  db.query('SELECT id FROM para_birimleri WHERE kisa_ad = ?', [kisaAdNorm], (checkErr, checkRows) => {
    if (checkErr) return res.status(500).json({ error: checkErr.message });
    if (checkRows && checkRows.length > 0) return res.status(400).json({ error: `"\${kisaAdNorm}" zaten ekli. Aynı döviz kodu birden fazla eklenemez.` });
    db.query(
      'INSERT INTO para_birimleri (ad, kisa_ad, sembol, kur_tipi, kur, kur_turu) VALUES (?, ?, ?, ?, ?, ?)',
      [ad.trim(), kisaAdNorm, sembol.trim(), kur_tipi || 'manuel', kurDegeri, validKurTuru],
      (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        db.query('SELECT * FROM para_birimleri WHERE id = ?', [result.insertId], (e, rows) => {
          res.json(rows ? rows[0] : { id: result.insertId });
        });
      }
    );
  });
});

app.put('/api/para-birimleri/:id', (req, res) => {
  const { ad, kisa_ad, sembol, kur_tipi, kur, kur_turu } = req.body;
  if (!ad || !kisa_ad || !sembol) return res.status(400).json({ error: 'Ad, kısa ad ve sembol zorunludur.' });
  const kurDegeri = parseFloat(kur) || 1;
  const validKurTuru = ['doviz_alis','doviz_satis','efektif_alis','efektif_satis'].includes(kur_turu) ? kur_turu : 'doviz_satis';
  db.query(
    'UPDATE para_birimleri SET ad=?, kisa_ad=?, sembol=?, kur_tipi=?, kur=?, kur_turu=?, son_guncelleme=NOW() WHERE id=?',
    [ad.trim(), kisa_ad.trim().toUpperCase(), sembol.trim(), kur_tipi || 'manuel', kurDegeri, validKurTuru, req.params.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message });
      db.query('SELECT * FROM para_birimleri WHERE id = ?', [req.params.id], (e, rows) => {
        res.json(rows ? rows[0] : { success: true });
      });
    }
  );
});

app.delete('/api/para-birimleri/:id', (req, res) => {
  if (req.params.id === '1') return res.status(403).json({ error: 'Varsayılan Türk Lirası silinemez.' });
  db.query('SELECT kur FROM para_birimleri WHERE id = ?', [req.params.id], (err, rows) => {
    if (err || !rows.length) return res.status(404).json({ error: 'Para birimi bulunamadı.' });
    const kur = parseFloat(rows[0].kur) || 1;
    db.query(
      'UPDATE urunler SET fiyat = ROUND(fiyat * ?, 2), para_birimi_id = 1 WHERE para_birimi_id = ?',
      [kur, req.params.id],
      (err2) => {
        if (err2) return res.status(500).json({ error: err2.message });
        db.query('DELETE FROM para_birimleri WHERE id = ?', [req.params.id], (err3) => {
          if (err3) return res.status(500).json({ error: err3.message });
          res.json({ success: true });
        });
      }
    );
  });
});

app.put('/api/para-birimleri/:id/guncelle-api', (req, res) => {
  db.query('SELECT * FROM para_birimleri WHERE id = ?', [req.params.id], (err, rows) => {
    if (err || !rows.length) return res.status(404).json({ error: 'Para birimi bulunamadı.' });
    const pb = rows[0];
    if (pb.kur_tipi !== 'api') return res.status(400).json({ error: 'Bu para birimi manuel kur kullanıyor.' });
    tcmbKurlariCek((tcmbErr, kurlar) => {
      if (tcmbErr || !kurlar) return res.status(500).json({ error: 'TCMB kurları çekilemedi.' });
      const kurEntry = kurlar[pb.kisa_ad];
      const kurTuru = pb.kur_turu || 'doviz_satis';
      const yeniKur = kurEntry ? kurEntry[kurTuru] : null;
      if (!yeniKur) return res.status(404).json({ error: `${pb.kisa_ad} için TCMB ${kurTuru} kuru bulunamadı.` });
      db.query('UPDATE para_birimleri SET kur=?, son_guncelleme=NOW() WHERE id=?', [yeniKur, req.params.id], (e) => {
        if (e) return res.status(500).json({ error: e.message });
        db.query('SELECT * FROM para_birimleri WHERE id = ?', [req.params.id], (e2, r2) => {
          res.json(r2 ? r2[0] : { success: true });
        });
      });
    });
  });
});

const PORT = process.env.PORT || 5000;

app.get('/api/gorsel-durum', async (req, res) => {
  try {
    const [[{ urunDb }]] = await db.promise().query("SELECT COUNT(*) as urunDb FROM urunler WHERE gorsel_yolu REGEXP '^data:image/[^;]+;base64,'");
    const [[{ urunDosya }]] = await db.promise().query("SELECT COUNT(*) as urunDosya FROM urunler WHERE gorsel_yolu LIKE '/uploads/%' OR gorsel_yolu LIKE '/api/uploads/%'");
    const [[{ markaDb }]] = await db.promise().query("SELECT COUNT(*) as markaDb FROM markalar WHERE gorsel REGEXP '^data:image/[^;]+;base64,'");
    const [[{ markaDosya }]] = await db.promise().query("SELECT COUNT(*) as markaDosya FROM markalar WHERE gorsel LIKE '/uploads/%' OR gorsel LIKE '/api/uploads/%'");
    res.json({ urunDb, urunDosya, markaDb, markaDosya });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** Dosya → veritabanı (base64) */
app.post('/api/migrate-gorsel-geri', async (req, res) => {
  let urunSayisi = 0, markaSayisi = 0, hata = 0;
  try {
    const [urunler] = await db.promise().query(
      "SELECT id, gorsel_yolu FROM urunler WHERE gorsel_yolu LIKE '/uploads/%' OR gorsel_yolu LIKE '/api/uploads/%'"
    );
    for (const urun of urunler) {
      try {
        const filepath = gorselPathToFilesystem(urun.gorsel_yolu);
        if (!filepath || !fs.existsSync(filepath)) { hata++; continue; }
        const base64 = bufferToDataUrl(fs.readFileSync(filepath), filepath);
        await db.promise().query("UPDATE urunler SET gorsel_yolu = ? WHERE id = ?", [base64, urun.id]);
        urunSayisi++;
      } catch (e) { hata++; }
    }

    // Önceki hatalı migrasyondan kalan bozuk kayıtları diskten onar
    const [bozukUrunler] = await db.promise().query(
      "SELECT id, gorsel_yolu FROM urunler WHERE gorsel_yolu IS NOT NULL AND gorsel_yolu != '' AND gorsel_yolu NOT REGEXP '^data:image/[^;]+;base64,' AND gorsel_yolu NOT LIKE '/uploads/%' AND gorsel_yolu NOT LIKE '/api/uploads/%'"
    );
    for (const urun of bozukUrunler) {
      try {
        const filepath = findGorselFileInDir(uploadsUrunDir, urun.id, 'urun');
        if (!filepath || !fs.existsSync(filepath)) { hata++; continue; }
        const base64 = bufferToDataUrl(fs.readFileSync(filepath), filepath);
        await db.promise().query("UPDATE urunler SET gorsel_yolu = ? WHERE id = ?", [base64, urun.id]);
        urunSayisi++;
      } catch (e) { hata++; }
    }

    const [markalar] = await db.promise().query(
      "SELECT id, gorsel FROM markalar WHERE gorsel LIKE '/uploads/%' OR gorsel LIKE '/api/uploads/%'"
    );
    for (const marka of markalar) {
      try {
        const filepath = gorselPathToFilesystem(marka.gorsel);
        if (!filepath || !fs.existsSync(filepath)) { hata++; continue; }
        const base64 = bufferToDataUrl(fs.readFileSync(filepath), filepath);
        await db.promise().query("UPDATE markalar SET gorsel = ? WHERE id = ?", [base64, marka.id]);
        markaSayisi++;
      } catch (e) { hata++; }
    }

    const [bozukMarkalar] = await db.promise().query(
      "SELECT id, gorsel FROM markalar WHERE gorsel IS NOT NULL AND gorsel != '' AND gorsel NOT REGEXP '^data:image/[^;]+;base64,' AND gorsel NOT LIKE '/uploads/%' AND gorsel NOT LIKE '/api/uploads/%'"
    );
    for (const marka of bozukMarkalar) {
      try {
        const filepath = findGorselFileInDir(uploadsMarkaDir, marka.id, 'marka');
        if (!filepath || !fs.existsSync(filepath)) { hata++; continue; }
        const base64 = bufferToDataUrl(fs.readFileSync(filepath), filepath);
        await db.promise().query("UPDATE markalar SET gorsel = ? WHERE id = ?", [base64, marka.id]);
        markaSayisi++;
      } catch (e) { hata++; }
    }

    res.json({ ok: true, urunSayisi, markaSayisi, hata });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

/** Veritabanı (base64) → dosya */
app.post('/api/migrate-gorsel', async (req, res) => {
  let urunSayisi = 0, markaSayisi = 0, hata = 0;
  try {
    const [urunler] = await db.promise().query(
      "SELECT id, gorsel_yolu FROM urunler WHERE gorsel_yolu REGEXP '^data:image/[^;]+;base64,'"
    );
    for (const urun of urunler) {
      try {
        const match = urun.gorsel_yolu.trim().match(/^data:([^;]+);base64,(.+)$/s);
        if (!match || !match[1].startsWith('image/')) { hata++; continue; }
        const mime = match[1];
        const ext = mime.split('/')[1]?.replace('jpeg', 'jpg').replace('svg+xml', 'svg') || 'jpg';
        const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
        if (!buffer.length) { hata++; continue; }
        const filename = `urun_${urun.id}_migrated.${ext}`;
        const filepath = path.join(uploadsUrunDir, filename);
        fs.writeFileSync(filepath, buffer);
        try { fs.chmodSync(filepath, 0o644); } catch {}
        await db.promise().query("UPDATE urunler SET gorsel_yolu = ? WHERE id = ?", [`/uploads/urunler/${filename}`, urun.id]);
        urunSayisi++;
      } catch (e) { hata++; }
    }

    // Bozuk DB kayıtlarını uploads klasöründeki dosyayla eşleştir
    const [bozukUrunler] = await db.promise().query(
      "SELECT id, gorsel_yolu FROM urunler WHERE gorsel_yolu IS NOT NULL AND gorsel_yolu != '' AND gorsel_yolu NOT REGEXP '^data:image/[^;]+;base64,' AND gorsel_yolu NOT LIKE '/uploads/%' AND gorsel_yolu NOT LIKE '/api/uploads/%'"
    );
    for (const urun of bozukUrunler) {
      try {
        const filepath = findGorselFileInDir(uploadsUrunDir, urun.id, 'urun');
        if (!filepath) { hata++; continue; }
        const rel = `/uploads/urunler/${path.basename(filepath)}`;
        await db.promise().query("UPDATE urunler SET gorsel_yolu = ? WHERE id = ?", [rel, urun.id]);
        urunSayisi++;
      } catch (e) { hata++; }
    }

    // /api/uploads/ yollarını normalize et
    const [apiPathUrunler] = await db.promise().query(
      "SELECT id, gorsel_yolu FROM urunler WHERE gorsel_yolu LIKE '/api/uploads/%'"
    );
    for (const urun of apiPathUrunler) {
      const normalized = normalizeGorselDbPath(urun.gorsel_yolu);
      if (normalized) {
        await db.promise().query("UPDATE urunler SET gorsel_yolu = ? WHERE id = ?", [normalized, urun.id]);
      }
    }

    const [markalar] = await db.promise().query(
      "SELECT id, gorsel FROM markalar WHERE gorsel REGEXP '^data:image/[^;]+;base64,'"
    );
    for (const marka of markalar) {
      try {
        const match = marka.gorsel.trim().match(/^data:([^;]+);base64,(.+)$/s);
        if (!match || !match[1].startsWith('image/')) { hata++; continue; }
        const mime = match[1];
        const ext = mime.split('/')[1]?.replace('jpeg', 'jpg').replace('svg+xml', 'svg') || 'jpg';
        const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
        if (!buffer.length) { hata++; continue; }
        const filename = `marka_${marka.id}_migrated.${ext}`;
        const filepath = path.join(uploadsMarkaDir, filename);
        fs.writeFileSync(filepath, buffer);
        try { fs.chmodSync(filepath, 0o644); } catch {}
        await db.promise().query("UPDATE markalar SET gorsel = ? WHERE id = ?", [`/uploads/markalar/${filename}`, marka.id]);
        markaSayisi++;
      } catch (e) { hata++; }
    }

    const [bozukMarkalar] = await db.promise().query(
      "SELECT id, gorsel FROM markalar WHERE gorsel IS NOT NULL AND gorsel != '' AND gorsel NOT REGEXP '^data:image/[^;]+;base64,' AND gorsel NOT LIKE '/uploads/%' AND gorsel NOT LIKE '/api/uploads/%'"
    );
    for (const marka of bozukMarkalar) {
      try {
        const filepath = findGorselFileInDir(uploadsMarkaDir, marka.id, 'marka');
        if (!filepath) { hata++; continue; }
        const rel = `/uploads/markalar/${path.basename(filepath)}`;
        await db.promise().query("UPDATE markalar SET gorsel = ? WHERE id = ?", [rel, marka.id]);
        markaSayisi++;
      } catch (e) { hata++; }
    }

    const [apiPathMarkalar] = await db.promise().query(
      "SELECT id, gorsel FROM markalar WHERE gorsel LIKE '/api/uploads/%'"
    );
    for (const marka of apiPathMarkalar) {
      const normalized = normalizeGorselDbPath(marka.gorsel);
      if (normalized) {
        await db.promise().query("UPDATE markalar SET gorsel = ? WHERE id = ?", [normalized, marka.id]);
      }
    }

    res.json({ ok: true, urunSayisi, markaSayisi, hata });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.listen(PORT, () => {
  console.log(` Backend sunucusu port ${PORT} uzerinde calisiyor...`);
});