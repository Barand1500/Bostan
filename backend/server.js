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
const { kdvAl, kalemKdvli, siparisToplamlari, oranYaz } = require('./services/siparisKdv');
const { createCanliMagaza } = require('./services/canliMagaza');
const { calcOrderStockDeductions, validateOrderStock } = require('./services/orderStock');

const JWT_ADMIN_SECRET = process.env.JWT_SECRET || 'bostan_local_admin_secret_fallback';
const ADMIN_COOKIE_NAME = 'bostan_admin_token';
// Müşteri oturum çerezi: şimdilik yalnız 3D mağazada "kim olduğunu" söyler (canlı mağaza); başka uç buna bakmıyor
const MUSTERI_COOKIE_NAME = 'bostan_musteri_token';
const COOKIE_OPTS = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' };

/** Müşteri çerezindeki müşteri numarası (yoksa ya da geçersizse null) */
function musteriKimligi(req) {
  const token = req.cookies?.[MUSTERI_COOKIE_NAME];
  if (!token) return null;
  try {
    const d = jwt.verify(token, JWT_ADMIN_SECRET);
    return d?.role === 'customer' && Number.isInteger(d.id) ? d.id : null;
  } catch {
    return null;
  }
}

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

// İşlem geçmişi (log): isteği yapan kullanıcıyı çerezden okur
function getActor(req) {
  if (!req) return { id: null, name: 'Sistem', role: 'sistem' };
  const adminToken = req.cookies?.[ADMIN_COOKIE_NAME];
  if (adminToken) {
    try {
      const d = jwt.verify(adminToken, JWT_ADMIN_SECRET);
      if (d?.role === 'admin' || d?.role === 'staff') {
        return {
          id: d.id || null,
          name: String(d.ad_soyad || d.kullanici_adi || (d.role === 'admin' ? 'Yönetici' : 'Personel')).slice(0, 150),
          role: d.role,
        };
      }
    } catch { /* geçersiz çerez */ }
  }
  return { id: null, name: 'Sistem', role: 'sistem' };
}

function logIslem(reqOrActor, { modul, islem, hedefId = null, hedefAd = null, ozet, detay = null }) {
  try {
    const actor = reqOrActor && typeof reqOrActor === 'object' && 'cookies' in reqOrActor
      ? getActor(reqOrActor)
      : (reqOrActor || { id: null, name: 'Sistem', role: 'sistem' });
    const text = String(ozet || '').slice(0, 500);
    if (!text || !modul || !islem) return;
    const detayStr = detay != null ? JSON.stringify(detay) : null;
    db.query(
      'INSERT INTO islem_loglari (kullanici_id, kullanici_adi, rol, modul, islem, hedef_id, hedef_ad, ozet, detay) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [actor.id || null, String(actor.name || 'Sistem').slice(0, 150), String(actor.role || 'sistem').slice(0, 30), String(modul).slice(0, 40), String(islem).slice(0, 40), hedefId != null ? Number(hedefId) || null : null, hedefAd ? String(hedefAd).slice(0, 255) : null, text, detayStr],
      (err) => { if (err) console.warn('[LOG] yazma hatası:', err.message); }
    );
  } catch (err) {
    console.warn('[LOG] hata:', err.message);
  }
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

/*
 * Veri sürümü (müşteri ekranının "değişti" tetikleyicisi): yönetici bir şeyi kaydettikçe (ürün, fiyat, özel fiyat listesi,
 * reyon / marka indirimi, indirim sırası, müşteri, kur) sayaç artar. Müşteri ekranı GET /api/veri-surumu'nu yoklar,
 * sürüm değişince fiyatları yeniden çeker. Sipariş, giriş, şifre ve personel işlemleri sayacı artırmaz.
 * Sunucu yeniden başlarsa önek değişir; açık ekranlar bunu da değişiklik sayıp bir kez yeniler.
 */
const VERI_ONEK = Date.now().toString(36);
let veriSayac = 0;
let veriDegisti = new Date().toISOString();
const VERI_SAYMA = /^\/(login|logout|siparis|public\/|verify-|send-reset-code|reset-password|personeller|upload\/|license|canli-magaza)/;
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS' || VERI_SAYMA.test(req.path)) return next();
  res.on('finish', () => {
    if (res.statusCode < 400) { veriSayac++; veriDegisti = new Date().toISOString(); }
  });
  next();
});

// Şema geçişi tamamlanmadan ürün/fiyat/yedek API isteklerini beklet;
// açılışta MySQL henüz hazır değilse (ör. sunucu yeniden başlarken) sonraki istekte otomatik tekrar dener.
let pricingMigrationDone = false;
let pricingMigrationInFlight = null;
let defaultFiyatTanimiId = null;

function getPricingMigrationReady() {
  if (pricingMigrationDone) return Promise.resolve();
  if (!pricingMigrationInFlight) {
    pricingMigrationInFlight = runPricingSchemaMigration()
      .then(() => {
        pricingMigrationDone = true;
        pricingMigrationInFlight = null;
      })
      .catch((err) => {
        pricingMigrationInFlight = null;
        console.error('❌ Fiyat şema geçişi hatası (sonraki istekte tekrar denenecek):', err.message);
        throw err;
      });
  }
  return pricingMigrationInFlight;
}

const ensurePricingMigration = async (_req, res, next) => {
  try {
    await getPricingMigrationReady();
    next();
  } catch (err) {
    res.status(500).json({ error: 'Veritabanı fiyat şeması hazırlanırken hata oluştu: ' + err.message });
  }
};
['/api/birimler', '/api/birim-tanimlari', '/api/urunler', '/api/fiyatlar', '/api/fiyatlar-temizle', '/api/fiyat-tanimlari', '/api/fiyat-gecmisi', '/api/backup', '/api/backup-sql', '/api/restore', '/api/restore-sql', '/api/para-birimleri'].forEach((prefix) => {
  app.use(prefix, ensurePricingMigration);
});

// Uploads klasörleri
const uploadsUrunDir = path.join(__dirname, 'uploads', 'urunler');
const uploadsMarkaDir = path.join(__dirname, 'uploads', 'markalar');
const uploadsKampanyaDir = path.join(__dirname, 'uploads', 'kampanyalar');
if (!fs.existsSync(uploadsUrunDir)) fs.mkdirSync(uploadsUrunDir, { recursive: true });
if (!fs.existsSync(uploadsMarkaDir)) fs.mkdirSync(uploadsMarkaDir, { recursive: true });
if (!fs.existsSync(uploadsKampanyaDir)) fs.mkdirSync(uploadsKampanyaDir, { recursive: true });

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
app.get('/api/veri-surumu', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ v: `${VERI_ONEK}.${veriSayac}`, degisti: veriDegisti });
});

app.post('/api/logout', (req, res) => {
  const actor = getActor(req);
  if (actor.role === 'admin' || actor.role === 'staff') {
    logIslem(actor, {
      modul: 'oturum', islem: 'cikis', hedefId: actor.id, hedefAd: actor.name,
      ozet: `${actor.name} panelden çıkış yaptı`,
    });
  }
  res.clearCookie(ADMIN_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
  });
  res.clearCookie(MUSTERI_COOKIE_NAME, COOKIE_OPTS);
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
  destination: (req, file, cb) => {
    try {
      if (!fs.existsSync(uploadsUrunDir)) fs.mkdirSync(uploadsUrunDir, { recursive: true });
      cb(null, uploadsUrunDir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `urun_${Date.now()}${ext}`);
  }
});
const markaStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      if (!fs.existsSync(uploadsMarkaDir)) fs.mkdirSync(uploadsMarkaDir, { recursive: true });
      cb(null, uploadsMarkaDir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `marka_${Date.now()}${ext}`);
  }
});
const kampanyaStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      if (!fs.existsSync(uploadsKampanyaDir)) fs.mkdirSync(uploadsKampanyaDir, { recursive: true });
      cb(null, uploadsKampanyaDir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `kampanya_${Date.now()}${ext}`);
  }
});
const uploadUrun = multer({ storage: urunStorage, limits: { fileSize: 5 * 1024 * 1024 } });
const uploadMarka = multer({ storage: markaStorage, limits: { fileSize: 5 * 1024 * 1024 } });
const uploadKampanya = multer({ storage: kampanyaStorage, limits: { fileSize: 8 * 1024 * 1024 } });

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

// Kampanya afişi / görseli yükleme
app.post('/api/upload/kampanya', uploadKampanya.single('gorsel'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Dosya yüklenemedi.' });
  try { fs.chmodSync(req.file.path, 0o644); } catch {}
  res.json({ url: `/uploads/kampanyalar/${req.file.filename}` });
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

// --- CANLI MAĞAZA (3D mağazada aynı anda gezen müşteriler birbirini görür; services/canliMagaza.js) ---
const canliMagaza = createCanliMagaza({
  kimlik: musteriKimligi,
  adOf: (id) => db.promise().query('SELECT ad_soyad FROM musteriler WHERE id = ?', [id]).then(([rows]) => rows[0]?.ad_soyad || null),
});
app.get('/api/canli-magaza/ben', canliMagaza.ben);
app.get('/api/canli-magaza/akis', canliMagaza.akis);
app.post('/api/canli-magaza/durum', canliMagaza.durum);
// Canlı Pano: yönetici mağazadakileri ve sepetlerini izler (Ayarlar > 3D Mağaza > Canlı Pano)
app.get('/api/canli-magaza/izle', requireAdmin, canliMagaza.pano);
app.post('/api/canli-magaza/gorevli', requireAdmin, canliMagaza.gorevli); // Canlı Pano: görevli olarak müşteriye yaz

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
    logIslem(req, { modul: 'ayar', islem: 'lisans', ozet: 'Lisans anahtarı güncellendi ve doğrulandı' });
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
  const { site_adi, logo, favicon, gorsel_kayit_tipi, iskonto_sirasi, varsayilan_urun_resmi, varsayilan_gorsel_tipi, varsayilan_gorsel_url, musteri_gorunum_ayarlari, magaza3d_ayarlari, kampanya_ayarlari, stok_yok_goster, stok_yok_tipi, stok_yok_mesaj, stok_yok_gorsel, stok_yok_konum, stok_yok_metin_kalin, stok_yok_gorsel_boyut, stok_yok_metin_arkaplan, stok_yok_metin_renk, siparis_eposta, siparis_whatsapp, siparis_notu } = req.body;
  const updates = [];
  if (siparis_eposta !== undefined) updates.push(['siparis_eposta', String(siparis_eposta).trim()]);
  if (siparis_whatsapp !== undefined) updates.push(['siparis_whatsapp', String(siparis_whatsapp).trim()]);
  if (siparis_notu !== undefined) updates.push(['siparis_notu', String(siparis_notu).slice(0, 300)]);
  for (const k of ['siparis_stok_dus', 'stok_sifir_pasif']) {
    if (req.body[k] !== undefined) updates.push([k, String(req.body[k]) === '1' ? '1' : '0']);
  }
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
  if (magaza3d_ayarlari !== undefined) updates.push(['magaza3d_ayarlari', typeof magaza3d_ayarlari === 'string' ? magaza3d_ayarlari : JSON.stringify(magaza3d_ayarlari)]);
  if (kampanya_ayarlari !== undefined) updates.push(['kampanya_ayarlari', typeof kampanya_ayarlari === 'string' ? kampanya_ayarlari : JSON.stringify(kampanya_ayarlari)]);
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

  const AYAR_LABELS = {
    site_adi: 'Site Adı',
    logo: 'Logo',
    favicon: 'Favicon',
    gorsel_kayit_tipi: 'Görsel Saklama',
    iskonto_sirasi: 'İndirim Öncelik Sırası',
    varsayilan_urun_resmi: 'Varsayılan Ürün Görseli',
    varsayilan_gorsel_tipi: 'Varsayılan Görsel Tipi',
    kampanya_ayarlari: 'Duyuru ve Kampanya',
    varsayilan_gorsel_url: 'Varsayılan Görsel',
    musteri_gorunum_ayarlari: 'Müşteri Ekranı Görünümü',
    magaza3d_ayarlari: '3D Mağaza Ayarları',
    siparis_eposta: 'Sipariş E-postası',
    siparis_whatsapp: 'WhatsApp Numarası',
    siparis_notu: 'Sepet Notu',
    siparis_stok_dus: 'Siparişten Otomatik Stok Düşümü',
    stok_sifir_pasif: 'Stok 0 Olunca Stokta Yok Yap',
    kart_acik: 'Firma Kartı',
    kart_stok_gizle: 'Firma Kartında Stoksuzları Gizle',
    kart_fiyat_goster: 'Firma Kartında Fiyat Göster',
    kart_site_adresi: 'Firma Kartı Site Adresi',
    kart_tanitim: 'Firma Kartı Tanıtım Yazısı',
    kart_telefon: 'Firma Kartı Telefonu',
    kart_adres: 'Firma Kartı Adresi',
  };
  const BOOL_KEYS = new Set(['siparis_stok_dus', 'stok_sifir_pasif', 'kart_acik', 'kart_stok_gizle', 'kart_fiyat_goster']);
  const HIDDEN_VAL_KEYS = new Set(['logo', 'favicon', 'varsayilan_urun_resmi', 'varsayilan_gorsel_url', 'magaza3d_ayarlari', 'musteri_gorunum_ayarlari', 'kampanya_ayarlari', 'iskonto_sirasi']);
  const fmtBool = (val) => (String(val) === '1' ? 'Açık' : 'Kapalı');

  try {
    const reqKeys = updates.map(([k]) => k);
    const [existingRows] = await db.promise().query('SELECT `key`, `value` FROM site_settings WHERE `key` IN (?)', [reqKeys]);
    const oldMap = Object.fromEntries(existingRows.map(r => [r.key, r.value]));

    const promises = updates.map(([k, v]) => {
      return db.promise().query(
        'INSERT INTO site_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = ?', 
        [k, v, v]
      );
    });
    await Promise.all(promises);

    const degisimler = [];
    for (const [k, v] of updates) {
      const oldVal = oldMap[k];
      if (String(oldVal ?? '') === String(v ?? '')) continue;
      const label = AYAR_LABELS[k] || k;
      if (BOOL_KEYS.has(k)) {
        const defaultOld = k === 'stok_sifir_pasif' ? '1' : '0';
        degisimler.push(`${label}: ${fmtBool(oldVal ?? defaultOld)} → ${fmtBool(v)}`);
      } else if (k === 'gorsel_kayit_tipi') {
        const fmtStore = (s) => (s === 'filesystem' ? 'Dosya Sistemi' : 'Veritabanı');
        degisimler.push(`${label}: ${fmtStore(oldVal)} → ${fmtStore(v)}`);
      } else if (k === 'musteri_gorunum_ayarlari') {
        try {
          const o = oldVal ? JSON.parse(oldVal) : {};
          const n = v ? JSON.parse(v) : {};
          const sub = [];
          if (o.fiyat_gosterim !== n.fiyat_gosterim) sub.push(`Fiyat Gösterimi: ${n.fiyat_gosterim === 'birim' ? 'Adet' : n.fiyat_gosterim}`);
          if (o.stoksuz !== n.stoksuz) sub.push(`Stokta Olmayanlar: ${n.stoksuz === 'gizle' ? 'Gizle' : 'Göster'}`);
          if (o.magaza3d !== n.magaza3d) sub.push(`3D Mağaza: ${n.magaza3d ? 'Açık' : 'Kapalı'}`);
          if (sub.length) degisimler.push(...sub);
          else degisimler.push(`${label} güncellendi`);
        } catch {
          degisimler.push(`${label} güncellendi`);
        }
      } else if (k === 'kampanya_ayarlari') {
        try {
          const o = oldVal ? JSON.parse(oldVal) : {};
          const n = v ? JSON.parse(v) : {};
          const od = o.duyuru || {}; const nd = n.duyuru || {};
          const oh = o.hero || {}; const nh = n.hero || {};
          const sub = [];
          if (!!od.acik !== !!nd.acik) {
            sub.push(`Üst Duyuru Bandı: ${nd.acik ? 'Açık' : 'Kapalı'}`);
          } else if (nd.acik && (od.metin !== nd.metin || od.ton !== nd.ton || od.ozelRenk !== nd.ozelRenk)) {
            const kisa = String(nd.metin || '').trim().slice(0, 40);
            sub.push(kisa ? `Üst Duyuru Bandı güncellendi ("${kisa}")` : 'Üst Duyuru Bandı güncellendi');
          }
          const nCards = Array.isArray(nh.kartlar) ? nh.kartlar : [];
          const oCards = Array.isArray(oh.kartlar) ? oh.kartlar : [];
          if (!!oh.acik !== !!nh.acik) {
            sub.push(`Kampanya Vitrini: ${nh.acik ? 'Açık' : 'Kapalı'}`);
          }
          if (JSON.stringify(oCards) !== JSON.stringify(nCards)) {
            const aktif = nCards.filter((c) => c && c.aktif !== false).length;
            sub.push(`Kampanya kartları güncellendi (${nCards.length} kart · ${aktif} aktif)`);
          }
          if (sub.length) degisimler.push(...sub);
          else degisimler.push('Duyuru ve Kampanya ayarları güncellendi');
        } catch {
          degisimler.push('Duyuru ve Kampanya ayarları güncellendi');
        }
      } else if (HIDDEN_VAL_KEYS.has(k)) {
        degisimler.push(`${label} güncellendi`);
      } else {
        const oldTxt = String(oldVal || '').trim() || 'Boş';
        const newTxt = String(v || '').trim() || 'Boş';
        degisimler.push(`${label}: ${oldTxt.slice(0, 40)} → ${newTxt.slice(0, 40)}`);
      }
    }

    if (degisimler.length > 0) {
      const ozet = degisimler.length === 1
        ? degisimler[0]
        : `Ayarlar güncellendi (${degisimler.length} değişiklik)`;
      logIslem(req, {
        modul: 'ayar',
        islem: 'guncelle',
        ozet,
        detay: degisimler.length > 1 ? { degisimler } : null,
      });
    }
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

function siparisMailHtml({ no, siteAdi, musteri, kalemler, toplam, kazanc, kdvOzet = null, notlar }) {
  const satirlar = kalemler.map(k => `
    <tr>
      <td style="padding:12px 0;border-bottom:1px dashed #e3d5bb">
        <div style="font-weight:700;color:#2b2118;font-size:15px">${esc(k.ad)}</div>
        <div style="color:#8a7a62;font-size:12px">${k.stokKodu ? esc(k.stokKodu) + ' · ' : ''}${tl(k.birimFiyat)} ${esc(k.sembol)} / ${esc(k.birim)}${k.kdvOran != null ? ` · KDV %${oranYaz(k.kdvOran)} ${k.kdvDahil ? 'dahil' : 'hariç'}` : ''}${k.kazanc > 0 ? ' · <span style="color:#3f7a34">size özel</span>' : ''}</div>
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
        ${kdvOzet ? [['KDV hariç', kdvOzet.haric], ...kdvOzet.kdv.map(x => [`KDV %${oranYaz(x.oran)}`, x.tutar])].map(([ad, n]) => `<tr><td style="color:#8a7a62;padding:2px 0;font-size:13px">${ad}</td><td style="text-align:right;color:#8a7a62;font-size:13px">${tl(n)} ₺</td></tr>`).join('') : ''}
        <tr><td style="font-size:18px;font-weight:800;color:#2b2118;padding-top:6px">Toplam${kdvOzet ? ' <span style="font-size:12px;font-weight:600;color:#8a7a62">(KDV dahil)</span>' : ''}</td><td style="text-align:right;font-size:22px;font-weight:800;color:#c8372b;padding-top:6px">${tl(toplam)} ₺</td></tr>
      </table>
      ${notlar ? `<div style="margin:14px 0;padding:12px 14px;border-left:4px solid #c8372b;background:#fbf3e6;border-radius:8px;color:#2b2118"><b>Sipariş notu:</b><br>${esc(notlar).replace(/\n/g, '<br>')}</div>` : ''}
    </div>
    <div style="padding:14px 28px 24px;color:#8a7a62;font-size:12px">Bu e-postayı yanıtlayarak doğrudan müşteriye yazabilirsiniz. Tutarlar müşterinin sipariş anında gördüğü fiyatlardır; döviz kalemleri TL karşılığıyla toplanmıştır.${kdvOzet ? ' KDV hariç fiyatlı kalemlere KDV eklenerek toplanmıştır.' : ''}</div>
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

    // Ürün adları, stok kodları ve mevcut stok bilgileri veritabanından
    const ids = [...new Set(kalemler.map(k => Number(k.urunId)).filter(Boolean))];
    const [uRows] = ids.length ? await db.promise().query('SELECT id, urun_adi, stok_kodu, stok_miktari, stok_durumu FROM urunler WHERE id IN (?)', [ids]) : [[]];
    const urunMap = new Map(uRows.map(u => [u.id, u]));

    const temiz = [];
    for (const k of kalemler) {
      const u = urunMap.get(Number(k.urunId));
      const miktar = Number(k.miktar);
      const carpan = Number(k.carpan) > 0 && Number(k.carpan) <= 1e6 ? Number(k.carpan) : 1;
      const birimFiyat = Number(k.birimFiyat);
      const listeFiyat = Math.max(Number(k.listeFiyat) || birimFiyat, birimFiyat);
      const kur = Number(k.kur) > 0 ? Number(k.kur) : 1;
      if (!u || !(miktar > 0) || miktar > 1e6 || !(birimFiyat >= 0)) continue;
      const kalem = {
        urunId: u.id, ad: u.urun_adi, stokKodu: u.stok_kodu || '', birim: String(k.birim || 'adet').slice(0, 30),
        carpan,
        sembol: String(k.sembol || '₺').slice(0, 6), kur, miktar, birimFiyat, listeFiyat,
        tutar: miktar * birimFiyat, listeTutar: miktar * listeFiyat, kazanc: miktar * (listeFiyat - birimFiyat),
        ...kdvAl(k), // fiyat satırının KDV oranı ve "fiyat KDV dahil mi"
      };
      kalem.kdvliTutar = kalemKdvli(kalem).kdvliTutar;
      temiz.push(kalem);
    }
    if (temiz.length === 0) return res.status(400).json({ error: 'Sepetteki ürünler bulunamadı.' });

    // Zorunlu stok kontrolü: sayısal stok girili ürünlerde mevcut stoktan fazla sipariş engellenir (NULL sınırsız)
    const stokIhlalleri = validateOrderStock(temiz, uRows);
    if (stokIhlalleri.length > 0) {
      const fmtS = (v) => Number(v).toLocaleString('tr-TR', { maximumFractionDigits: 3 });
      const mesajlar = stokIhlalleri.slice(0, 3).map((x) => (
        x.sebep === 'stok_yok'
          ? `${x.ad} (stokta yok)`
          : `${x.ad} (mevcut stok: ${fmtS(x.mevcut)}, istenen: ${fmtS(x.istenen)})`
      ));
      const ek = stokIhlalleri.length > 3 ? ` ve +${stokIhlalleri.length - 3} ürün` : '';
      return res.status(409).json({
        error: `Yetersiz stok: ${mesajlar.join(', ')}${ek}. Lütfen sepet miktarlarını güncelleyin.`,
        yetersizStok: stokIhlalleri,
      });
    }

    // Toplam ve kazanç KDV dahil: KDV hariç fiyatlı kalemlere KDV eklenir (müşteri ekranındaki sepetle aynı hesap)
    const { toplam, kazanc, kdvVar, haric, kdv } = siparisToplamlari(temiz);
    const not = notlar ? String(notlar).slice(0, 1000) : null;

    const [ayar] = await db.promise().query("SELECT `key`, `value` FROM site_settings WHERE `key` IN ('site_adi','siparis_eposta','siparis_whatsapp','siparis_stok_dus','stok_sifir_pasif')");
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
      mailHtml = siparisMailHtml({ no, siteAdi: a.site_adi || 'Bostan', musteri: { ad: m.ad_soyad, telefon: m.telefon, eposta: m.eposta, adres: m.adres }, kalemler: temiz, toplam, kazanc, kdvOzet: kdvVar ? { haric, kdv } : null, notlar: not });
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

    // Ayar açıksa sipariş kalemlerini stok miktarından düş (0'ın altına inmez; 0 olunca otomatik Stokta Yok yapar)
    const stokDusumleri = [];
    if (a.siparis_stok_dus === '1') {
      const plan = calcOrderStockDeductions(temiz, uRows, { zeroToOutOfStock: true });
      for (const item of plan) {
        try {
          await db.promise().query(
            'UPDATE urunler SET stok_miktari = ?, stok_durumu = ? WHERE id = ?',
            [item.yeniStok, item.yeniDurum, item.urunId]
          );
          stokDusumleri.push({
            urun: item.ad,
            dusulen: item.dusulen,
            eski: item.eskiStok,
            yeni: item.yeniStok,
            ...(item.pasifOldu ? { stokYokYapildi: true } : {}),
          });
        } catch (stErr) {
          console.warn('[SİPARİŞ STOK] güncelleme hatası:', stErr.message);
        }
      }
    }

    logIslem({ id: m.id, name: m.ad_soyad || 'Müşteri', role: 'musteri' }, {
      modul: 'siparis',
      islem: 'yeni',
      hedefId: ins.insertId,
      hedefAd: `#${no}`,
      ozet: `Yeni sipariş #${no} — ${m.ad_soyad} (${tl(toplam)} ₺)${stokDusumleri.length ? ` · ${stokDusumleri.length} ürün stoktan düştü` : ''}`,
      detay: { kanal, toplam: Number(toplam.toFixed(2)), kalemSayisi: temiz.length, ...(stokDusumleri.length ? { stokDusumleri } : {}) },
    });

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

// Özet Dashboard: anlık 3D Mağaza canlı ziyaretçi akışı (SSE)
app.get('/api/dashboard/canli-magaza', async (req, res) => {
  const token = req.cookies?.[ADMIN_COOKIE_NAME];
  if (!token) return res.status(401).json({ error: 'Oturum bulunamadı.' });
  let decoded;
  try { decoded = jwt.verify(token, JWT_ADMIN_SECRET); }
  catch { return res.status(401).json({ error: 'Oturum süresi dolmuş.' }); }
  if (decoded?.role !== 'admin') {
    if (decoded?.role !== 'staff') return res.status(403).json({ error: 'Yetkiniz yok.' });
    try {
      const [rows] = await db.promise().query(
        "SELECT 1 FROM personel_yetkileri WHERE personel_id = ? AND sayfa_adi = 'dashboard' LIMIT 1",
        [decoded.id]
      );
      if (!rows.length) return res.status(403).json({ error: 'Yetkiniz yok.' });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
  return canliMagaza.izle(req, res);
});

// Özet Dashboard: kullanıcının sahip olduğu sayfa yetkilerine göre filtrelenmiş özet veriler
app.get('/api/dashboard', async (req, res) => {
  const token = req.cookies?.[ADMIN_COOKIE_NAME];
  if (!token) return res.status(401).json({ error: 'Oturum bulunamadı. Çıkış yapıp yeniden giriş yapın.', code: 'NO_SESSION' });
  let decoded;
  try { decoded = jwt.verify(token, JWT_ADMIN_SECRET); }
  catch { return res.status(401).json({ error: 'Oturum süresi dolmuş. Çıkış yapıp yeniden giriş yapın.', code: 'NO_SESSION' }); }

  const isAdmin = decoded?.role === 'admin';
  let allowedSet = new Set();
  if (isAdmin) {
    allowedSet = new Set(['dashboard', 'products', 'orders', 'customers', 'users', 'settings']);
  } else if (decoded?.role === 'staff') {
    try {
      const [permRows] = await db.promise().query(
        'SELECT sayfa_adi FROM personel_yetkileri WHERE personel_id = ?',
        [decoded.id]
      );
      permRows.forEach((r) => allowedSet.add(r.sayfa_adi));
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!allowedSet.has('dashboard')) {
      return res.status(403).json({ error: 'Özet ekranını görme yetkiniz yok.' });
    }
  } else {
    return res.status(403).json({ error: 'Bu işlem için yetkiniz yok.' });
  }

  const canOrders = isAdmin || allowedSet.has('orders');
  const canProducts = isAdmin || allowedSet.has('products');
  const canCustomers = isAdmin || allowedSet.has('customers');
  const canLogs = isAdmin;

  const period = ['month', '30d', 'all'].includes(req.query.period) ? req.query.period : 'month';

  try {
    let liveVisitors = 0;
    for (const k of canliMagaza.kisiler.values()) {
      if (k.gorunur && k.akislar && k.akislar.size > 0) liveVisitors++;
    }

    const payload = {
      generatedAt: new Date().toISOString(),
      period,
      permissions: { isAdmin, orders: canOrders, products: canProducts, customers: canCustomers, logs: canLogs },
      liveStore: { visitors: liveVisitors },
      orders: null,
      recentLogs: null,
    };

    if (canOrders) {
      const [
        [[summaryRow]],
        [dailyRows],
        [channelRows],
        [recentRows],
      ] = await Promise.all([
        db.promise().query(`
          SELECT
            SUM(DATE(olusturma_tarihi) = CURDATE()) AS today_cnt,
            COALESCE(SUM(CASE WHEN DATE(olusturma_tarihi) = CURDATE() THEN toplam_tl ELSE 0 END), 0) AS today_sum,
            SUM(DATE(olusturma_tarihi) = CURDATE() - INTERVAL 1 DAY) AS yest_cnt,
            COALESCE(SUM(CASE WHEN DATE(olusturma_tarihi) = CURDATE() - INTERVAL 1 DAY THEN toplam_tl ELSE 0 END), 0) AS yest_sum,
            SUM(olusturma_tarihi >= DATE_FORMAT(CURDATE(), '%Y-%m-01')) AS month_cnt,
            COALESCE(SUM(CASE WHEN olusturma_tarihi >= DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN toplam_tl ELSE 0 END), 0) AS month_sum,
            COUNT(DISTINCT CASE WHEN olusturma_tarihi >= DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN musteri_id END) AS month_cust,
            SUM(olusturma_tarihi >= DATE_FORMAT(CURDATE() - INTERVAL 1 MONTH, '%Y-%m-01')
                AND olusturma_tarihi < DATE_FORMAT(CURDATE(), '%Y-%m-01')) AS prev_month_cnt,
            COALESCE(SUM(CASE WHEN olusturma_tarihi >= DATE_FORMAT(CURDATE() - INTERVAL 1 MONTH, '%Y-%m-01')
                AND olusturma_tarihi < DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN toplam_tl ELSE 0 END), 0) AS prev_month_sum
          FROM siparisler
        `),
        db.promise().query(`
          SELECT DATE_FORMAT(olusturma_tarihi, '%Y-%m-%d') AS gun,
                 COUNT(*) AS cnt,
                 COALESCE(SUM(toplam_tl), 0) AS total
          FROM siparisler
          WHERE olusturma_tarihi >= CURDATE() - INTERVAL 13 DAY
          GROUP BY gun
          ORDER BY gun ASC
        `),
        db.promise().query(`
          SELECT kanal, COUNT(*) AS cnt, COALESCE(SUM(toplam_tl), 0) AS total
          FROM siparisler
          WHERE olusturma_tarihi >= CURDATE() - INTERVAL 29 DAY
          GROUP BY kanal
        `),
        db.promise().query(`
          SELECT s.id, s.musteri_id, s.kanal, s.toplam_tl, s.kazanc_tl, s.kalemler, s.olusturma_tarihi,
                 m.ad_soyad
          FROM siparisler s
          LEFT JOIN musteriler m ON m.id = s.musteri_id
          ORDER BY s.id DESC
          LIMIT 8
        `),
      ]);

      const periodWhere = period === 'month'
        ? "s.olusturma_tarihi >= DATE_FORMAT(CURDATE(), '%Y-%m-01')"
        : period === '30d'
          ? 's.olusturma_tarihi >= CURDATE() - INTERVAL 29 DAY'
          : '1=1';

      const [[topCustomerRows], [periodItemRows]] = await Promise.all([
        db.promise().query(`
          SELECT s.musteri_id,
                 COALESCE(m.ad_soyad, CONCAT('Müşteri #', s.musteri_id)) AS ad,
                 COUNT(*) AS cnt,
                 COALESCE(SUM(s.toplam_tl), 0) AS total
          FROM siparisler s
          LEFT JOIN musteriler m ON m.id = s.musteri_id
          WHERE ${periodWhere}
          GROUP BY s.musteri_id, m.ad_soyad
          ORDER BY total DESC, cnt DESC
          LIMIT 8
        `),
        db.promise().query(`
          SELECT s.kalemler
          FROM siparisler s
          WHERE ${periodWhere}
          ORDER BY s.id DESC
          LIMIT 1000
        `),
      ]);

      // Son 14 gün dizisini eksiksiz oluştur
      const dailyMap = new Map(dailyRows.map((r) => [r.gun, { count: Number(r.cnt) || 0, total: Number(r.total) || 0 }]));
      const daily = [];
      const now = new Date();
      for (let i = 13; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const hit = dailyMap.get(key) || { count: 0, total: 0 };
        daily.push({ date: key, count: hit.count, total: Math.round(hit.total * 100) / 100 });
      }

      // Kanal dağılımı (son 30 gün)
      const channels = { whatsapp: { count: 0, total: 0 }, eposta: { count: 0, total: 0 } };
      channelRows.forEach((r) => {
        const k = r.kanal === 'whatsapp' ? 'whatsapp' : 'eposta';
        channels[k].count += Number(r.cnt) || 0;
        channels[k].total = Math.round((channels[k].total + (Number(r.total) || 0)) * 100) / 100;
      });

      // En çok satan ürünler (kalemler JSON'undan)
      const prodMap = new Map();
      periodItemRows.forEach((r) => {
        let items = [];
        try { items = JSON.parse(r.kalemler) || []; } catch { items = []; }
        const seenInOrder = new Set();
        items.forEach((k) => {
          const uid = Number(k.urunId) || 0;
          const key = uid ? `id:${uid}` : `ad:${String(k.ad || '').trim().toLowerCase()}`;
          if (!key || key === 'ad:') return;
          const cur = prodMap.get(key) || { urunId: uid || null, ad: k.ad || `#${uid}`, qty: 0, total: 0, orders: 0 };
          const miktar = Number(k.miktar) || 0;
          const carpan = Number(k.carpan) > 0 ? Number(k.carpan) : 1;
          const kur = Number(k.kur) > 0 ? Number(k.kur) : 1;
          const tutar = (Number(k.tutar) || 0) * kur;
          cur.qty += miktar * carpan;
          cur.total += tutar;
          if (!seenInOrder.has(key)) {
            seenInOrder.add(key);
            cur.orders += 1;
          }
          prodMap.set(key, cur);
        });
      });
      const topProducts = [...prodMap.values()]
        .sort((a, b) => b.total - a.total || b.qty - a.qty)
        .slice(0, 8)
        .map((x) => ({
          urunId: x.urunId,
          ad: x.ad,
          qty: Math.round(x.qty * 100) / 100,
          total: Math.round(x.total * 100) / 100,
          orders: x.orders,
        }));

      payload.orders = {
        today: { count: Number(summaryRow?.today_cnt) || 0, total: Math.round((Number(summaryRow?.today_sum) || 0) * 100) / 100 },
        yesterday: { count: Number(summaryRow?.yest_cnt) || 0, total: Math.round((Number(summaryRow?.yest_sum) || 0) * 100) / 100 },
        thisMonth: {
          count: Number(summaryRow?.month_cnt) || 0,
          total: Math.round((Number(summaryRow?.month_sum) || 0) * 100) / 100,
          activeCustomers: Number(summaryRow?.month_cust) || 0,
        },
        lastMonth: { count: Number(summaryRow?.prev_month_cnt) || 0, total: Math.round((Number(summaryRow?.prev_month_sum) || 0) * 100) / 100 },
        daily,
        channels,
        recent: recentRows.map((r) => {
          let kalemSayisi = 0;
          try { const arr = JSON.parse(r.kalemler); if (Array.isArray(arr)) kalemSayisi = arr.length; } catch { /* */ }
          return {
            id: r.id,
            no: String(r.id).padStart(6, '0'),
            musteriId: r.musteri_id,
            musteriAd: r.ad_soyad || 'Silinmiş müşteri',
            kanal: r.kanal,
            toplam: Number(r.toplam_tl) || 0,
            kazanc: Number(r.kazanc_tl) || 0,
            kalemSayisi,
            tarih: r.olusturma_tarihi,
          };
        }),
        topCustomers: topCustomerRows.map((r) => ({
          musteriId: r.musteri_id,
          ad: r.ad,
          count: Number(r.cnt) || 0,
          total: Math.round((Number(r.total) || 0) * 100) / 100,
        })),
        topProducts,
      };
    }

    if (canLogs) {
      const [logRows] = await db.promise().query(
        'SELECT id, tarih, kullanici_adi, rol, modul, islem, hedef_ad, ozet FROM islem_loglari ORDER BY id DESC LIMIT 8'
      );
      payload.recentLogs = logRows;
    }

    res.json(payload);
  } catch (err) {
    console.error('[DASHBOARD] hata:', err.message);
    res.status(500).json({ error: 'Özet verileri getirilemedi.' });
  }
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
  eski_fiyat DECIMAL(14,6) NOT NULL,
  yeni_fiyat DECIMAL(14,6) NOT NULL,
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

// Startup migration: islem_loglari tablosu yoksa olustur
db.query(`CREATE TABLE IF NOT EXISTS islem_loglari (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tarih TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  kullanici_id INT NULL,
  kullanici_adi VARCHAR(150) NOT NULL DEFAULT 'Sistem',
  rol VARCHAR(30) NOT NULL DEFAULT 'sistem',
  modul VARCHAR(40) NOT NULL,
  islem VARCHAR(40) NOT NULL,
  hedef_id INT NULL,
  hedef_ad VARCHAR(255) NULL,
  ozet VARCHAR(500) NOT NULL,
  detay JSON NULL,
  INDEX idx_tarih (tarih),
  INDEX idx_modul (modul)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`, (err) => {
  if (err) console.warn('islem_loglari tablo olusturma hatasi:', err.message);
  else console.log('✅ Migration: islem_loglari tablosu hazir');
});

// Yönetici işlem geçmişi (yalnızca admin)
app.get('/api/loglar', requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
    const modul = String(req.query.modul || 'all').trim();
    const q = String(req.query.q || '').trim();

    const where = [];
    const params = [];
    if (modul && modul !== 'all') {
      where.push('modul = ?');
      params.push(modul);
    }
    if (q) {
      const like = `%${q}%`;
      where.push('(ozet LIKE ? OR kullanici_adi LIKE ? OR hedef_ad LIKE ?)');
      params.push(like, like, like);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [[countRow]] = await db.promise().query(`SELECT COUNT(*) AS total FROM islem_loglari ${whereSql}`, params);
    const total = Number(countRow?.total || 0);
    const [rows] = await db.promise().query(
      `SELECT id, tarih, kullanici_id, kullanici_adi, rol, modul, islem, hedef_id, hedef_ad, ozet, detay
       FROM islem_loglari ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const items = rows.map(r => {
      let detay = null;
      if (r.detay != null) {
        if (typeof r.detay === 'string') { try { detay = JSON.parse(r.detay); } catch { detay = null; } }
        else detay = r.detay;
      }
      return {
        id: r.id,
        tarih: r.tarih,
        kullaniciId: r.kullanici_id,
        kullaniciAdi: r.kullanici_adi,
        rol: r.rol,
        modul: r.modul,
        islem: r.islem,
        hedefId: r.hedef_id,
        hedefAd: r.hedef_ad,
        ozet: r.ozet,
        detay,
      };
    });
    res.json({ items, total, hasMore: offset + items.length < total });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/loglar', requireAdmin, async (req, res) => {
  try {
    const gun = parseInt(req.query.gun, 10);
    if (Number.isFinite(gun) && gun > 0) {
      const [result] = await db.promise().query('DELETE FROM islem_loglari WHERE tarih < DATE_SUB(NOW(), INTERVAL ? DAY)', [gun]);
      logIslem(req, { modul: 'ayar', islem: 'temizle', ozet: `${gun} günden eski ${result.affectedRows} işlem kaydı temizlendi` });
      return res.json({ success: true, deleted: result.affectedRows });
    }
    const [result] = await db.promise().query('DELETE FROM islem_loglari');
    logIslem(req, { modul: 'ayar', islem: 'temizle', ozet: `Tüm işlem geçmişi temizlendi (${result.affectedRows} kayıt)` });
    return res.json({ success: true, deleted: result.affectedRows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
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

// Startup migrations: urunler ortak alanlari (stok_miktari, aciklama)
[
  ['stok_miktari', 'DECIMAL(12,3) NULL DEFAULT NULL'],
  ['aciklama', 'VARCHAR(500) NULL DEFAULT NULL']
].forEach(([col, def]) => {
  db.query(`ALTER TABLE urunler ADD COLUMN ${col} ${def}`, (err) => {
    if (err && err.code !== 'ER_DUP_FIELDNAME') console.warn(`Migration uyarisi (urunler.${col}):`, err.message);
    else if (!err) console.log(`✅ Migration: urunler.${col} kolonu eklendi`);
  });
});

// Sıralı ve idempotent fiyat/ürün normalizasyon geçişi
const LEGACY_URUNLER_PRICE_COLS = [
  'fiyat', 'birim_id', 'para_birimi_id', 'kdv_orani', 'kdv_dahil',
  'barkod', 'koli_ici_adet', 'adet_gr', 'iskonto_orani', 'iskonto_tipi'
];

const getTableColumnSet = async (pdb, tableName) => {
  const [cols] = await pdb.query(
    'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [tableName]
  );
  return new Set(cols.map((c) => c.COLUMN_NAME));
};

const getDefaultFiyatTanimiId = async (pdb = db.promise()) => {
  if (defaultFiyatTanimiId) return defaultFiyatTanimiId;
  const [rows] = await pdb.query('SELECT id FROM fiyat_tanimlari WHERE varsayilan = 1 ORDER BY id ASC LIMIT 1');
  if (rows.length > 0) {
    defaultFiyatTanimiId = rows[0].id;
    return defaultFiyatTanimiId;
  }
  const [byName] = await pdb.query(
    "SELECT id FROM fiyat_tanimlari WHERE LOWER(TRIM(ad)) IN ('varsayılan', 'varsayilan') ORDER BY id ASC LIMIT 1"
  );
  if (byName.length > 0) {
    await pdb.query('UPDATE fiyat_tanimlari SET varsayilan = 1 WHERE id = ?', [byName[0].id]);
    defaultFiyatTanimiId = byName[0].id;
    return defaultFiyatTanimiId;
  }
  const [ins] = await pdb.query("INSERT INTO fiyat_tanimlari (ad, varsayilan) VALUES ('Varsayılan', 1)");
  defaultFiyatTanimiId = ins.insertId;
  return defaultFiyatTanimiId;
};

const resolveFiyatTanimiId = async (pdb, raw) => {
  if (raw === undefined || raw === null || raw === '' || String(raw).toLowerCase() === 'varsayilan' || String(raw).toLowerCase() === 'standart') {
    return getDefaultFiyatTanimiId(pdb);
  }
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : getDefaultFiyatTanimiId(pdb);
};

const resolveKdvOranId = async (pdb, kdvOrani, kdvOranId) => {
  if (kdvOranId !== undefined && kdvOranId !== null && kdvOranId !== '') {
    const id = parseInt(kdvOranId, 10);
    return Number.isFinite(id) && id > 0 ? id : null;
  }
  if (kdvOrani === undefined) return undefined;
  if (kdvOrani === null || kdvOrani === '') return null;
  const oranVal = parseFloat(kdvOrani);
  if (!Number.isFinite(oranVal) || oranVal < 0) return null;
  const [found] = await pdb.query('SELECT id FROM kdv_oranlari WHERE oran = ? ORDER BY id ASC LIMIT 1', [oranVal]);
  if (found.length > 0) return found[0].id;
  const [ins] = await pdb.query('INSERT INTO kdv_oranlari (oran, dahil) VALUES (?, NULL)', [oranVal]);
  return ins.insertId;
};

const normIskontoStr = (v) => {
  if (v === undefined) return undefined;
  if (v === null || String(v).trim() === '') return null;
  return String(v).trim().slice(0, 100);
};

const normCarpan = (v) => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 1;
};

const PRICE_SELECT_COLS = `
  f.id, f.fiyat_tanimi_id, f.fiyat_adi, f.urun_id, f.birim_id,
  f.carpan, f.fiyat, f.para_birimi_id, f.kdv_oran_id, f.kdv_dahil,
  f.iskonto_tipi, f.iskonto_orani, f.barkod, f.adet_gr,
  f.olusturma_tarihi, f.guncelleme_tarihi,
  b.birim_adi,
  pb.ad AS para_birimi_adi, pb.sembol, pb.kisa_ad, pb.kur, pb.kur_turu,
  k.oran AS kdv_oran,
  ft.ad AS fiyat_tanimi_adi, ft.varsayilan
`;

const fetchJoinedPriceRow = async (pdb, fiyatId) => {
  const [rows] = await pdb.query(
    `SELECT ${PRICE_SELECT_COLS}
     FROM fiyatlar f
     LEFT JOIN birim_tanimlari b ON f.birim_id = b.id
     LEFT JOIN para_birimleri pb ON f.para_birimi_id = pb.id
     LEFT JOIN kdv_oranlari k ON f.kdv_oran_id = k.id
     LEFT JOIN fiyat_tanimlari ft ON f.fiyat_tanimi_id = ft.id
     WHERE f.id = ? LIMIT 1`,
    [fiyatId]
  );
  return rows[0] || null;
};

const enrichProductRows = async (pdb, prodRows, defaultFtId) => {
  if (!Array.isArray(prodRows) || prodRows.length === 0) return [];
  const ftId = defaultFtId || await getDefaultFiyatTanimiId(pdb);
  const ids = prodRows.map((p) => p.id);
  const [priceRows] = await pdb.query(
    `SELECT ${PRICE_SELECT_COLS}
     FROM fiyatlar f
     LEFT JOIN birim_tanimlari b ON f.birim_id = b.id
     LEFT JOIN para_birimleri pb ON f.para_birimi_id = pb.id
     LEFT JOIN kdv_oranlari k ON f.kdv_oran_id = k.id
     LEFT JOIN fiyat_tanimlari ft ON f.fiyat_tanimi_id = ft.id
     WHERE f.fiyat_tanimi_id = ? AND f.urun_id IN (?)
     ORDER BY f.carpan ASC, f.id ASC`,
    [ftId, ids]
  );
  const byProd = new Map();
  for (const r of priceRows) {
    if (!byProd.has(r.urun_id)) byProd.set(r.urun_id, []);
    byProd.get(r.urun_id).push(r);
  }
  return prodRows.map((u) => {
    const fiyatlar = byProd.get(u.id) || [];
    const primary = fiyatlar[0] || null;
    return {
      ...u,
      kategori_ids: u.kategori_ids ? String(u.kategori_ids).split(',').map(Number) : [],
      fiyatlar,
      primary_fiyat_id: primary ? primary.id : null,
      fiyat: primary ? parseFloat(primary.fiyat) : 0,
      carpan: primary ? parseFloat(primary.carpan) : 1,
      birim_id: primary ? primary.birim_id : null,
      birim_adi: primary ? primary.birim_adi : null,
      para_birimi_id: primary ? (primary.para_birimi_id || 1) : 1,
      pb_kisa_ad: primary ? (primary.kisa_ad || 'TRY') : 'TRY',
      pb_sembol: primary ? (primary.sembol || '₺') : '₺',
      pb_kur: primary ? (parseFloat(primary.kur) || 1) : 1,
      pb_kur_turu: primary ? (primary.kur_turu || null) : null,
      kdv_oran_id: primary ? (primary.kdv_oran_id || null) : null,
      kdv_orani: primary && primary.kdv_oran != null ? parseFloat(primary.kdv_oran) : null,
      kdv_dahil: primary ? primary.kdv_dahil : null,
      barkod: primary ? (primary.barkod || null) : null,
      adet_gr: primary && primary.adet_gr != null ? parseFloat(primary.adet_gr) : null,
      iskonto_orani: primary ? (primary.iskonto_orani || null) : null,
      iskonto_tipi: primary ? (primary.iskonto_tipi || null) : null,
    };
  });
};

async function runPricingSchemaMigration() {
  const pdb = db.promise();
  // 0) birimler -> birim_tanimlari tablo yeniden adlandırma
  const [unitTables] = await pdb.query(
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('birimler', 'birim_tanimlari')"
  );
  const unitTableSet = new Set(unitTables.map((t) => t.TABLE_NAME));
  if (unitTableSet.has('birimler') && !unitTableSet.has('birim_tanimlari')) {
    await pdb.query('RENAME TABLE `birimler` TO `birim_tanimlari`');
    console.log('✅ Migration: birimler tablosu birim_tanimlari olarak yeniden adlandırıldı');
  } else if (!unitTableSet.has('birim_tanimlari')) {
    await pdb.query(`CREATE TABLE IF NOT EXISTS birim_tanimlari (
      id INT PRIMARY KEY AUTO_INCREMENT,
      birim_adi VARCHAR(50) NOT NULL UNIQUE
    )`);
    await pdb.query("INSERT IGNORE INTO birim_tanimlari (birim_adi) VALUES ('Adet'), ('Kg'), ('Koli'), ('Paket')");
    console.log('✅ Migration: birim_tanimlari tablosu oluşturuldu');
  }

  // 1) Temel tablolar (sıralı)
  await pdb.query(`CREATE TABLE IF NOT EXISTS para_birimleri (
    id INT PRIMARY KEY AUTO_INCREMENT,
    ad VARCHAR(100) NOT NULL,
    kisa_ad VARCHAR(20) NOT NULL,
    sembol VARCHAR(10) NOT NULL,
    kur_tipi ENUM('manuel','api') NOT NULL DEFAULT 'manuel',
    kur DECIMAL(15,6) NOT NULL DEFAULT 1.000000,
    kur_turu ENUM('doviz_alis','doviz_satis','efektif_alis','efektif_satis') NOT NULL DEFAULT 'doviz_satis',
    son_guncelleme TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`);
  await pdb.query(`INSERT IGNORE INTO para_birimleri (id, ad, kisa_ad, sembol, kur_tipi, kur) VALUES (1, 'Türk Lirası', 'TRY', '₺', 'manuel', 1.000000)`);
  try {
    await pdb.query(`ALTER TABLE para_birimleri ADD COLUMN kur_turu ENUM('doviz_alis','doviz_satis','efektif_alis','efektif_satis') NOT NULL DEFAULT 'doviz_satis'`);
  } catch (err) {
    if (err.code !== 'ER_DUP_FIELDNAME') console.warn('Migration uyarisi (para_birimleri.kur_turu):', err.message);
  }

  await pdb.query(`CREATE TABLE IF NOT EXISTS kdv_oranlari (
    id INT PRIMARY KEY AUTO_INCREMENT,
    oran DECIMAL(5,2) NOT NULL,
    dahil TINYINT(1) NULL DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
  try {
    await pdb.query('ALTER TABLE kdv_oranlari MODIFY COLUMN dahil TINYINT(1) NULL DEFAULT NULL');
  } catch (err) {
    console.warn('Migration uyarisi (kdv_oranlari.dahil NULL):', err.message);
  }

  await pdb.query(`CREATE TABLE IF NOT EXISTS fiyat_tanimlari (
    id INT PRIMARY KEY AUTO_INCREMENT,
    ad VARCHAR(100) NOT NULL,
    varsayilan TINYINT(1) NOT NULL DEFAULT 0,
    baslangic_tarihi DATE NULL,
    bitis_tarihi DATE NULL,
    olusturma_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
  try {
    await pdb.query('ALTER TABLE fiyat_tanimlari ADD COLUMN varsayilan TINYINT(1) NOT NULL DEFAULT 0');
    console.log('✅ Migration: fiyat_tanimlari.varsayilan kolonu eklendi');
  } catch (err) {
    if (err.code !== 'ER_DUP_FIELDNAME') console.warn('Migration (fiyat_tanimlari.varsayilan):', err.message);
  }

  await pdb.query(`CREATE TABLE IF NOT EXISTS fiyatlar (
    id INT PRIMARY KEY AUTO_INCREMENT,
    fiyat_tanimi_id INT NULL DEFAULT NULL,
    fiyat_adi VARCHAR(100) NULL DEFAULT NULL,
    urun_id INT NOT NULL,
    birim_id INT NOT NULL,
    carpan DECIMAL(10,4) NOT NULL DEFAULT 1,
    fiyat DECIMAL(14,6) NOT NULL DEFAULT 0.000000,
    para_birimi_id INT NOT NULL DEFAULT 1,
    kdv_oran_id INT DEFAULT NULL,
    kdv_dahil TINYINT(1) NULL DEFAULT NULL,
    iskonto_tipi ENUM('oran','tutar') DEFAULT NULL,
    iskonto_orani VARCHAR(100) DEFAULT NULL,
    barkod VARCHAR(100) DEFAULT NULL,
    adet_gr DECIMAL(12,4) DEFAULT NULL,
    olusturma_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    guncelleme_tarihi TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (urun_id) REFERENCES urunler(id) ON DELETE CASCADE,
    FOREIGN KEY (birim_id) REFERENCES birim_tanimlari(id) ON DELETE RESTRICT,
    FOREIGN KEY (para_birimi_id) REFERENCES para_birimleri(id) ON DELETE RESTRICT,
    FOREIGN KEY (kdv_oran_id) REFERENCES kdv_oranlari(id) ON DELETE SET NULL
  )`);

  // fiyatlar kolon güncellemeleri
  const fiyatlarAlters = [
    ['kdv_dahil', 'ADD COLUMN kdv_dahil TINYINT(1) NULL DEFAULT NULL'],
    ['fiyat_tanimi_id', 'ADD COLUMN fiyat_tanimi_id INT NULL DEFAULT NULL'],
    ['adet_gr', 'ADD COLUMN adet_gr DECIMAL(12,4) NULL DEFAULT NULL'],
  ];
  for (const [col, sql] of fiyatlarAlters) {
    try {
      await pdb.query(`ALTER TABLE fiyatlar ${sql}`);
      console.log(`✅ Migration: fiyatlar.${col} kolonu eklendi`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') console.warn(`Migration (fiyatlar.${col}):`, err.message);
    }
  }
  try { await pdb.query('ALTER TABLE fiyatlar MODIFY COLUMN fiyat_adi VARCHAR(100) NULL DEFAULT NULL'); } catch {}
  try { await pdb.query('ALTER TABLE fiyatlar MODIFY COLUMN iskonto_orani VARCHAR(100) NULL DEFAULT NULL'); } catch (err) {
    console.warn('Migration (fiyatlar.iskonto_orani VARCHAR):', err.message);
  }
  try { await pdb.query('ALTER TABLE fiyatlar MODIFY COLUMN fiyat DECIMAL(14,6) NOT NULL DEFAULT 0.000000'); } catch (err) {
    console.warn('Migration (fiyatlar.fiyat DECIMAL(14,6)):', err.message);
  }
  try { await pdb.query('ALTER TABLE fiyatlar MODIFY COLUMN adet_gr DECIMAL(12,4) NULL DEFAULT NULL'); } catch (err) {
    console.warn('Migration (fiyatlar.adet_gr DECIMAL(12,4)):', err.message);
  }
  try { await pdb.query('ALTER TABLE fiyat_gecmisi MODIFY COLUMN eski_fiyat DECIMAL(14,6) NOT NULL, MODIFY COLUMN yeni_fiyat DECIMAL(14,6) NOT NULL'); } catch (err) {
    console.warn('Migration (fiyat_gecmisi DECIMAL(14,6)):', err.message);
  }

  // 2) Eski restart'lardan kalan mükerrer fiyat tanımlarını birleştir
  const [existingFt] = await pdb.query('SELECT id, ad, varsayilan FROM fiyat_tanimlari ORDER BY varsayilan DESC, id ASC');
  const keepByName = new Map();
  let mergedCount = 0;
  for (const row of existingFt) {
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
  if (mergedCount > 0) console.log(`✅ Migration: ${mergedCount} mükerrer fiyat tanımı birleştirildi`);

  // 3) fiyat_adi'ndan eksik fiyat_tanimlari oluştur ve backfill et
  await pdb.query(`
    INSERT INTO fiyat_tanimlari (ad)
    SELECT DISTINCT TRIM(f.fiyat_adi)
    FROM fiyatlar f
    WHERE f.fiyat_adi IS NOT NULL AND TRIM(f.fiyat_adi) != ''
      AND NOT EXISTS (
        SELECT 1 FROM fiyat_tanimlari ft WHERE LOWER(TRIM(ft.ad)) = LOWER(TRIM(f.fiyat_adi))
      )
  `);
  await pdb.query(`
    UPDATE fiyatlar f
    JOIN fiyat_tanimlari ft ON LOWER(TRIM(ft.ad)) = LOWER(TRIM(f.fiyat_adi))
    SET f.fiyat_tanimi_id = ft.id
    WHERE f.fiyat_tanimi_id IS NULL
  `);

  // 4) Tek bir Varsayılan fiyat tanımı garanti et
  defaultFiyatTanimiId = null;
  const defFtId = await getDefaultFiyatTanimiId(pdb);
  await pdb.query('UPDATE fiyat_tanimlari SET varsayilan = CASE WHEN id = ? THEN 1 ELSE 0 END', [defFtId]);

  // 5) urunler'deki eski fiyat/birim/ambalaj kolonlarını fiyatlar (Varsayılan) tablosuna taşı ve temizle
  const urunCols = await getTableColumnSet(pdb, 'urunler');
  if (urunCols.has('fiyat')) {
    const [unitRows] = await pdb.query('SELECT id, birim_adi FROM birim_tanimlari ORDER BY id ASC');
    let defaultUnitId = unitRows[0]?.id;
    if (!defaultUnitId) {
      const [uIns] = await pdb.query("INSERT INTO birim_tanimlari (birim_adi) VALUES ('Adet')");
      defaultUnitId = uIns.insertId;
    }
    const unitNameById = new Map(unitRows.map((u) => [u.id, u.birim_adi]));
    if (!unitNameById.has(defaultUnitId)) unitNameById.set(defaultUnitId, 'Adet');
    let koliUnitId = null;
    for (const [uid, uName] of unitNameById.entries()) {
      if (String(uName || '').trim().toLocaleLowerCase('tr-TR') === 'koli') { koliUnitId = uid; break; }
    }
    if (!koliUnitId) {
      try {
        const [kIns] = await pdb.query("INSERT INTO birim_tanimlari (birim_adi) VALUES ('Koli')");
        koliUnitId = kIns.insertId;
      } catch {
        const [kRows] = await pdb.query("SELECT id FROM birim_tanimlari WHERE LOWER(birim_adi) = 'koli' LIMIT 1");
        koliUnitId = kRows[0]?.id || defaultUnitId;
      }
      unitNameById.set(koliUnitId, 'Koli');
    }

    const [kdvRows] = await pdb.query('SELECT id, oran FROM kdv_oranlari ORDER BY id ASC');
    const kdvIdByOran = new Map(kdvRows.map((k) => [parseFloat(k.oran), k.id]));
    if (urunCols.has('kdv_orani')) {
      const [distinctKdv] = await pdb.query('SELECT DISTINCT kdv_orani FROM urunler WHERE kdv_orani IS NOT NULL');
      for (const rk of distinctKdv) {
        const oran = parseFloat(rk.kdv_orani);
        if (Number.isFinite(oran) && !kdvIdByOran.has(oran)) {
          const [ki] = await pdb.query('INSERT INTO kdv_oranlari (oran, dahil) VALUES (?, NULL)', [oran]);
          kdvIdByOran.set(oran, ki.insertId);
        }
      }
    }

    const selectCols = ['u.id', ...LEGACY_URUNLER_PRICE_COLS.filter((c) => urunCols.has(c)).map((c) => `u.\`${c}\``)];
    const [toMigrate] = await pdb.query(
      `SELECT ${selectCols.join(', ')}
       FROM urunler u
       LEFT JOIN fiyatlar f ON f.urun_id = u.id AND f.fiyat_tanimi_id = ?
       WHERE f.id IS NULL`,
      [defFtId]
    );

    let migratedCount = 0;
    for (const u of toMigrate) {
      const rawBirimId = u.birim_id ? Number(u.birim_id) : null;
      let birimId = rawBirimId && unitNameById.has(rawBirimId) ? rawBirimId : defaultUnitId;
      const birimAdi = String(unitNameById.get(birimId) || '').trim().toLocaleLowerCase('tr-TR');
      const koliIci = u.koli_ici_adet != null ? parseFloat(u.koli_ici_adet) : null;
      let carpan = 1;
      if ((birimAdi === 'koli' || birimAdi === 'adet') && Number.isFinite(koliIci) && koliIci > 1) {
        birimId = koliUnitId;
        carpan = koliIci;
      }
      const fiyat = Number.isFinite(parseFloat(u.fiyat)) ? parseFloat(u.fiyat) : 0;
      const paraBirimiId = u.para_birimi_id ? (parseInt(u.para_birimi_id, 10) || 1) : 1;
      const kdvOranId = (u.kdv_orani != null && Number.isFinite(parseFloat(u.kdv_orani)))
        ? (kdvIdByOran.get(parseFloat(u.kdv_orani)) || null)
        : null;
      const kdvDahil = kdvOranId != null ? (u.kdv_dahil != null ? (Number(u.kdv_dahil) ? 1 : 0) : 1) : null;
      const iskontoOrani = normIskontoStr(u.iskonto_orani);
      const iskontoTipi = iskontoOrani ? (u.iskonto_tipi || 'oran') : null;
      const barkod = u.barkod && String(u.barkod).trim() ? String(u.barkod).trim().slice(0, 100) : null;
      const adetGr = (u.adet_gr != null && Number.isFinite(parseFloat(u.adet_gr))) ? parseFloat(u.adet_gr) : null;

      await pdb.query(
        `INSERT INTO fiyatlar (fiyat_tanimi_id, fiyat_adi, urun_id, birim_id, carpan, fiyat, para_birimi_id, kdv_oran_id, kdv_dahil, iskonto_tipi, iskonto_orani, barkod, adet_gr)
         VALUES (?, 'Varsayılan', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [defFtId, u.id, birimId, carpan, fiyat, paraBirimiId, kdvOranId, kdvDahil, iskontoTipi, iskontoOrani, barkod, adetGr]
      );
      migratedCount++;
    }
    if (migratedCount > 0) console.log(`✅ Migration: ${migratedCount} ürün fiyatlar (Varsayılan) tablosuna taşındı`);

    const [[checkRow]] = await pdb.query(
      `SELECT COUNT(*) AS missing
       FROM urunler u
       LEFT JOIN fiyatlar f ON f.urun_id = u.id AND f.fiyat_tanimi_id = ?
       WHERE f.id IS NULL`,
      [defFtId]
    );
    if (Number(checkRow?.missing || 0) === 0) {
      const existingLegacy = LEGACY_URUNLER_PRICE_COLS.filter((c) => urunCols.has(c));
      if (existingLegacy.length > 0) {
        const [fks] = await pdb.query(
          `SELECT DISTINCT CONSTRAINT_NAME
           FROM information_schema.KEY_COLUMN_USAGE
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'urunler'
             AND REFERENCED_TABLE_NAME IS NOT NULL AND COLUMN_NAME IN (?)`,
          [existingLegacy]
        );
        for (const fk of fks) {
          await pdb.query(`ALTER TABLE urunler DROP FOREIGN KEY \`${fk.CONSTRAINT_NAME}\``);
          console.log(`✅ Migration: urunler FK ${fk.CONSTRAINT_NAME} kaldırıldı`);
        }
        for (const col of existingLegacy) {
          await pdb.query(`ALTER TABLE urunler DROP COLUMN \`${col}\``);
          console.log(`✅ Migration: urunler.${col} kolonu kaldırıldı`);
        }
      }
    } else {
      console.warn(`⚠️ Migration: ${checkRow.missing} ürün fiyatlar tablosuna aktarılamadığı için eski kolonlar korundu.`);
    }
  } else {
    // Varsayılan liste yoksa veya fiyatlar boş olan ürün varsa emniyet kontrolü
    const urunColsNow = await getTableColumnSet(pdb, 'urunler');
    const leftover = LEGACY_URUNLER_PRICE_COLS.filter((c) => urunColsNow.has(c));
    if (leftover.length > 0) {
      const [fks] = await pdb.query(
        `SELECT DISTINCT CONSTRAINT_NAME
         FROM information_schema.KEY_COLUMN_USAGE
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'urunler'
           AND REFERENCED_TABLE_NAME IS NOT NULL AND COLUMN_NAME IN (?)`,
        [leftover]
      );
      for (const fk of fks) {
        try { await pdb.query(`ALTER TABLE urunler DROP FOREIGN KEY \`${fk.CONSTRAINT_NAME}\``); } catch {}
      }
      for (const col of leftover) {
        try { await pdb.query(`ALTER TABLE urunler DROP COLUMN \`${col}\``); } catch {}
      }
    }
  }

  backupDefCache.clear();
  console.log('✅ Migration: fiyatlar tek kaynak şeması hazır (Varsayılan ID:', defFtId, ')');
}

// Açılışta başlat; MySQL o anda henüz ayağa kalkmadıysa ilk istekte otomatik tekrar denenecek
getPricingMigrationReady().catch(() => {});

// --- FİYAT TANIMLARI API ---
app.get('/api/fiyat-tanimlari', (req, res) => {
  db.query(
    `SELECT ft.*, COUNT(m.id) AS kullanan_sayi
     FROM fiyat_tanimlari ft
     LEFT JOIN musteriler m ON m.fiyat_tanimlari_id = ft.id
     GROUP BY ft.id ORDER BY ft.varsayilan DESC, ft.ad ASC`,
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
    db.query('INSERT INTO fiyat_tanimlari (ad, varsayilan, baslangic_tarihi, bitis_tarihi) VALUES (?, 0, ?, ?)',
      [trimmed, baslangic_tarihi || null, bitis_tarihi || null],
      (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        logIslem(req, { modul: 'ayar', islem: 'fiyat_tanimi_ekle', hedefId: result.insertId, hedefAd: trimmed, ozet: `Yeni fiyat tanımı eklendi: ${trimmed}` });
        res.json({ id: result.insertId, ad: trimmed, varsayilan: 0, baslangic_tarihi: baslangic_tarihi || null, bitis_tarihi: bitis_tarihi || null });
      }
    );
  });
});

app.put('/api/fiyat-tanimlari/:id', (req, res) => {
  const { ad, baslangic_tarihi, bitis_tarihi } = req.body;
  const trimmed = String(ad || '').trim();
  if (!trimmed) return res.status(400).json({ error: 'Ad zorunludur.' });
  db.query('SELECT id, ad, varsayilan FROM fiyat_tanimlari WHERE id = ? LIMIT 1', [req.params.id], (errCur, curRows) => {
    if (errCur) return res.status(500).json({ error: errCur.message });
    if (!curRows.length) return res.status(404).json({ error: 'Fiyat tanımı bulunamadı.' });
    if (curRows[0].varsayilan === 1 && trimmed.toLocaleLowerCase('tr-TR') !== String(curRows[0].ad).trim().toLocaleLowerCase('tr-TR')) {
      return res.status(400).json({ error: 'Varsayılan fiyat tanımının adı değiştirilemez.' });
    }
    db.query('SELECT id FROM fiyat_tanimlari WHERE LOWER(TRIM(ad)) = LOWER(TRIM(?)) AND id != ? LIMIT 1', [trimmed, req.params.id], (errChk, dupRows) => {
      if (errChk) return res.status(500).json({ error: errChk.message });
      if (dupRows && dupRows.length > 0) {
        return res.status(409).json({ error: 'Bu isimde bir fiyat tanımı zaten mevcut.' });
      }
      db.query('UPDATE fiyat_tanimlari SET ad=?, baslangic_tarihi=?, bitis_tarihi=? WHERE id=?',
        [trimmed, baslangic_tarihi || null, bitis_tarihi || null, req.params.id],
        (err2) => {
          if (err2) return res.status(500).json({ error: err2.message });
          const oldAd = curRows[0].ad;
          logIslem(req, {
            modul: 'ayar', islem: 'fiyat_tanimi_guncelle', hedefId: req.params.id, hedefAd: trimmed,
            ozet: oldAd !== trimmed ? `Fiyat tanımı güncellendi: ${oldAd} → ${trimmed}` : `Fiyat tanımı güncellendi: ${trimmed}`,
          });
          res.json({ success: true });
        }
      );
    });
  });
});

app.delete('/api/fiyat-tanimlari/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) return res.status(400).json({ error: 'Geçersiz fiyat tanımı.' });

  db.query('SELECT id, ad, varsayilan FROM fiyat_tanimlari WHERE id = ?', [id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!rows.length) return res.status(404).json({ error: 'Fiyat tanımı bulunamadı.' });
    if (rows[0].varsayilan === 1) return res.status(400).json({ error: 'Varsayılan fiyat tanımı silinemez.' });
    const silinenAd = rows[0].ad || `#${id}`;

    db.query('DELETE FROM fiyat_gecmisi WHERE fiyat_tanimi_id = ?', [id], (errHist) => {
      if (errHist) return res.status(500).json({ error: errHist.message });

      db.query('DELETE FROM fiyatlar WHERE fiyat_tanimi_id = ?', [id], (errFiyat, fiyatResult) => {
        if (errFiyat) return res.status(500).json({ error: errFiyat.message });

        db.query('UPDATE musteriler SET fiyat_tanimlari_id = NULL WHERE fiyat_tanimlari_id = ?', [id], (errMus, musResult) => {
          if (errMus) return res.status(500).json({ error: errMus.message });

          db.query('DELETE FROM fiyat_tanimlari WHERE id = ?', [id], (errDel) => {
            if (errDel) return res.status(500).json({ error: errDel.message });
            logIslem(req, { modul: 'ayar', islem: 'fiyat_tanimi_sil', hedefId: id, hedefAd: silinenAd, ozet: `Fiyat tanımı silindi: ${silinenAd}` });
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
    logIslem(req, { modul: 'ayar', islem: 'marka_ekle', hedefId: result.insertId, hedefAd: ad.trim(), ozet: `Yeni marka eklendi: ${ad.trim()}` });
    db.query('SELECT * FROM markalar WHERE id = ?', [result.insertId], (err2, rows) => {
      if (err2 || !rows.length) return res.json({ id: result.insertId, ad: ad.trim(), gorsel: gorsel || null, sira: 0 });
      res.json(rows[0]);
    });
  });
});

app.put('/api/markalar/:id', (req, res) => {
  const { ad, gorsel, iskonto_orani, iskonto_tipi, sira } = req.body;
  if (!ad || !ad.trim()) return res.status(400).json({ error: 'Marka adı zorunludur.' });
  db.query('SELECT ad, iskonto_orani, sira FROM markalar WHERE id = ? LIMIT 1', [req.params.id], (_eOld, oldRows) => {
    const oldM = oldRows?.[0];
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
      const diffs = [];
      if (oldM && oldM.ad !== ad.trim()) diffs.push(`Ad: ${oldM.ad} → ${ad.trim()}`);
      if (iskontoO !== undefined && String(oldM?.iskonto_orani ?? '') !== String(iskontoO ?? '')) diffs.push(`İskonto: ${oldM?.iskonto_orani || 'Yok'} → ${iskontoO || 'Yok'}`);
      if (sira !== undefined && Number(oldM?.sira) !== Number(sira)) diffs.push(`Sıra: ${oldM?.sira ?? 0} → ${sira}`);
      logIslem(req, {
        modul: 'ayar', islem: 'marka_guncelle', hedefId: req.params.id, hedefAd: ad.trim(),
        ozet: `Marka güncellendi: ${ad.trim()}${diffs.length ? ` (${diffs.join(' · ')})` : ''}`,
      });
      res.json({ success: true, ad: ad.trim(), gorsel: gorsel || null });
    });
  });
});

app.delete('/api/markalar/:id', (req, res) => {
  const markaId = req.params.id;
  db.query('SELECT ad FROM markalar WHERE id = ? LIMIT 1', [markaId], (_eOld, oldRows) => {
    const ad = oldRows?.[0]?.ad || `#${markaId}`;
    db.query('UPDATE urunler SET marka_id = NULL WHERE marka_id = ?', [markaId], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      db.query('DELETE FROM markalar WHERE id = ?', [markaId], (err2) => {
        if (err2) return res.status(500).json({ error: err2.message });
        logIslem(req, { modul: 'ayar', islem: 'marka_sil', hedefId: markaId, hedefAd: ad, ozet: `Marka silindi: ${ad}` });
        res.json({ success: true });
      });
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
    logIslem(req, { modul: 'ayar', islem: 'kdv_ekle', hedefId: result.insertId, hedefAd: `%${oranVal}`, ozet: `Yeni KDV oranı eklendi: %${oranVal}` });
    res.json({ id: result.insertId, oran: oranVal, dahil: null });
  });
});

app.put('/api/kdv-oranlari/:id', (req, res) => {
  const { oran } = req.body;
  const oranVal = parseFloat(oran);
  if (isNaN(oranVal) || oranVal < 0) return res.status(400).json({ error: 'Geçerli bir oran giriniz.' });
  db.query('SELECT oran FROM kdv_oranlari WHERE id = ? LIMIT 1', [req.params.id], (_eOld, oldRows) => {
    const oldOran = oldRows?.[0]?.oran;
    db.query('UPDATE kdv_oranlari SET oran = ?, dahil = NULL WHERE id = ?', [oranVal, req.params.id], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      logIslem(req, {
        modul: 'ayar', islem: 'kdv_guncelle', hedefId: req.params.id, hedefAd: `%${oranVal}`,
        ozet: oldOran != null ? `KDV oranı güncellendi: %${parseFloat(oldOran)} → %${oranVal}` : `KDV oranı güncellendi: %${oranVal}`,
      });
      res.json({ id: parseInt(req.params.id), oran: oranVal, dahil: null });
    });
  });
});

app.delete('/api/kdv-oranlari/:id', (req, res) => {
  db.query('SELECT oran FROM kdv_oranlari WHERE id = ? LIMIT 1', [req.params.id], (_eOld, oldRows) => {
    const oldOran = oldRows?.[0]?.oran;
    db.query('DELETE FROM kdv_oranlari WHERE id = ?', [req.params.id], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      logIslem(req, { modul: 'ayar', islem: 'kdv_sil', hedefId: req.params.id, ozet: oldOran != null ? `KDV oranı silindi: %${parseFloat(oldOran)}` : `KDV oranı silindi (#${req.params.id})` });
      res.json({ success: true });
    });
  });
});

// --- FIYATLAR API ---
app.get('/api/fiyatlar', async (req, res) => {
  const { urun_id, fiyat_tanimi_id } = req.query;
  if (!urun_id) return res.status(400).json({ error: 'urun_id gerekli' });
  try {
    const pdb = db.promise();
    const conds = ['f.urun_id = ?'];
    const params = [parseInt(urun_id, 10)];
    if (fiyat_tanimi_id !== undefined && fiyat_tanimi_id !== '') {
      conds.push('f.fiyat_tanimi_id = ?');
      params.push(await resolveFiyatTanimiId(pdb, fiyat_tanimi_id));
    }
    const [results] = await pdb.query(
      `SELECT ${PRICE_SELECT_COLS}
       FROM fiyatlar f
       LEFT JOIN birim_tanimlari b ON f.birim_id = b.id
       LEFT JOIN para_birimleri pb ON f.para_birimi_id = pb.id
       LEFT JOIN kdv_oranlari k ON f.kdv_oran_id = k.id
       LEFT JOIN fiyat_tanimlari ft ON f.fiyat_tanimi_id = ft.id
       WHERE ${conds.join(' AND ')}
       ORDER BY ft.varsayilan DESC, f.fiyat_tanimi_id, f.carpan ASC, f.id ASC`,
      params
    );
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/fiyatlar/liste', async (req, res) => {
  const { fiyat_adi, fiyat_tanimi_id } = req.query;
  try {
    const pdb = db.promise();
    let sql = `
      SELECT ${PRICE_SELECT_COLS}, u.urun_adi
      FROM fiyatlar f
      LEFT JOIN urunler u ON f.urun_id = u.id
      LEFT JOIN birim_tanimlari b ON f.birim_id = b.id
      LEFT JOIN para_birimleri pb ON f.para_birimi_id = pb.id
      LEFT JOIN kdv_oranlari k ON f.kdv_oran_id = k.id
      LEFT JOIN fiyat_tanimlari ft ON f.fiyat_tanimi_id = ft.id`;
    const params = [];
    if (fiyat_tanimi_id !== undefined && fiyat_tanimi_id !== '') {
      sql += ' WHERE f.fiyat_tanimi_id = ?';
      params.push(await resolveFiyatTanimiId(pdb, fiyat_tanimi_id));
    } else if (fiyat_adi) {
      sql += ' WHERE LOWER(TRIM(ft.ad)) = LOWER(TRIM(?)) OR f.fiyat_adi = ?';
      params.push(fiyat_adi, fiyat_adi);
    }
    sql += ' ORDER BY u.urun_adi, f.fiyat_tanimi_id, f.carpan ASC, f.id ASC';
    const [results] = await pdb.query(sql, params);
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/fiyatlar/adlar', (req, res) => {
  db.query('SELECT ad FROM fiyat_tanimlari ORDER BY varsayilan DESC, ad ASC', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results.map(r => r.ad));
  });
});

app.post('/api/fiyatlar', async (req, res) => {
  const { fiyat_tanimi_id, fiyat_adi, urun_id, birim_id, carpan, fiyat, para_birimi_id, kdv_oran_id, kdv_orani, kdv_dahil, iskonto_tipi, iskonto_orani, barkod, adet_gr } = req.body || {};
  const urunId = parseInt(urun_id, 10);
  const birimId = parseInt(birim_id, 10);
  if (!urunId || !birimId) return res.status(400).json({ error: 'urun_id ve birim_id zorunlu' });
  const fiyatVal = parseFloat(String(fiyat ?? '').replace(',', '.'));
  if (!Number.isFinite(fiyatVal) || fiyatVal < 0) return res.status(400).json({ error: 'Geçerli bir fiyat girin (0 veya daha büyük).' });
  const rawCarpan = parseFloat(String(carpan ?? 1).replace(',', '.'));
  if (!Number.isFinite(rawCarpan) || rawCarpan <= 0) return res.status(400).json({ error: 'Çarpan 0\'dan büyük olmalıdır.' });

  try {
    const pdb = db.promise();
    let resolvedTanimiId = null;
    let resolvedAdi = fiyat_adi ? String(fiyat_adi).trim() : null;
    if (fiyat_tanimi_id !== undefined && fiyat_tanimi_id !== null && fiyat_tanimi_id !== '') {
      resolvedTanimiId = await resolveFiyatTanimiId(pdb, fiyat_tanimi_id);
      const [ftRows] = await pdb.query('SELECT ad FROM fiyat_tanimlari WHERE id = ?', [resolvedTanimiId]);
      if (!ftRows.length) return res.status(404).json({ error: 'Fiyat tanımı bulunamadı.' });
      resolvedAdi = ftRows[0].ad;
    } else if (resolvedAdi) {
      const [ftRows] = await pdb.query('SELECT id, ad FROM fiyat_tanimlari WHERE LOWER(TRIM(ad)) = LOWER(TRIM(?)) LIMIT 1', [resolvedAdi]);
      if (ftRows.length) {
        resolvedTanimiId = ftRows[0].id;
        resolvedAdi = ftRows[0].ad;
      } else {
        resolvedTanimiId = await getDefaultFiyatTanimiId(pdb);
      }
    } else {
      resolvedTanimiId = await getDefaultFiyatTanimiId(pdb);
      resolvedAdi = 'Varsayılan';
    }

    const [dup] = await pdb.query(
      'SELECT id FROM fiyatlar WHERE fiyat_tanimi_id = ? AND urun_id = ? AND birim_id = ? AND ABS(carpan - ?) < 0.0001 LIMIT 1',
      [resolvedTanimiId, urunId, birimId, rawCarpan]
    );
    if (dup.length > 0) {
      return res.status(409).json({ error: 'Bu ürün için aynı birim ve çarpan zaten eklenmiş.' });
    }

    const resolvedKdvId = await resolveKdvOranId(pdb, kdv_orani, kdv_oran_id);
    const kdvDahilVal = resolvedKdvId ? (kdv_dahil != null ? (Number(kdv_dahil) ? 1 : 0) : 1) : null;
    const iskStr = normIskontoStr(iskonto_orani) ?? null;
    const iskTip = iskStr ? (iskonto_tipi || 'oran') : null;
    const barkodVal = barkod && String(barkod).trim() ? String(barkod).trim().slice(0, 100) : null;
    const adetGrVal = parseOptNum(adet_gr);
    const pbId = parseInt(para_birimi_id, 10) || 1;

    const [result] = await pdb.query(
      `INSERT INTO fiyatlar (fiyat_tanimi_id, fiyat_adi, urun_id, birim_id, carpan, fiyat, para_birimi_id, kdv_oran_id, kdv_dahil, iskonto_tipi, iskonto_orani, barkod, adet_gr)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [resolvedTanimiId, resolvedAdi, urunId, birimId, rawCarpan, fiyatVal, pbId, resolvedKdvId || null, kdvDahilVal, iskTip, iskStr, barkodVal, adetGrVal]
    );
    const row = await fetchJoinedPriceRow(pdb, result.insertId);
    logIslem(req, {
      modul: 'urun', islem: 'fiyat_ekle', hedefId: urunId,
      ozet: `Ürün #${urunId} için yeni birim/fiyat satırı eklendi (${fiyatVal} · ×${rawCarpan})`,
      detay: { fiyatId: result.insertId, fiyat: fiyatVal, carpan: rawCarpan },
    });
    res.json(row || { id: result.insertId, ...req.body });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/fiyatlar/:id', async (req, res) => {
  const fiyatId = parseInt(req.params.id, 10);
  if (!fiyatId) return res.status(400).json({ error: 'Geçersiz fiyat satırı.' });
  const { fiyat_tanimi_id, birim_id, carpan, fiyat, para_birimi_id, kdv_oran_id, kdv_orani, kdv_dahil, iskonto_tipi, iskonto_orani, barkod, adet_gr } = req.body || {};

  try {
    const pdb = db.promise();
    const [rows] = await pdb.query('SELECT * FROM fiyatlar WHERE id = ?', [fiyatId]);
    if (!rows.length) return res.status(404).json({ error: 'Fiyat satırı bulunamadı.' });
    const current = rows[0];

    const resolvedTanimiId = fiyat_tanimi_id !== undefined ? await resolveFiyatTanimiId(pdb, fiyat_tanimi_id) : current.fiyat_tanimi_id;
    const newBirimId = birim_id !== undefined ? (parseInt(birim_id, 10) || current.birim_id) : current.birim_id;
    const newCarpan = carpan !== undefined ? parseFloat(String(carpan).replace(',', '.')) : parseFloat(current.carpan);
    if (!Number.isFinite(newCarpan) || newCarpan <= 0) return res.status(400).json({ error: 'Çarpan 0\'dan büyük olmalıdır.' });
    const newFiyat = fiyat !== undefined ? parseFloat(String(fiyat).replace(',', '.')) : parseFloat(current.fiyat);
    if (!Number.isFinite(newFiyat) || newFiyat < 0) return res.status(400).json({ error: 'Geçerli bir fiyat girin (0 veya daha büyük).' });

    const [dup] = await pdb.query(
      'SELECT id FROM fiyatlar WHERE fiyat_tanimi_id = ? AND urun_id = ? AND birim_id = ? AND ABS(carpan - ?) < 0.0001 AND id != ? LIMIT 1',
      [resolvedTanimiId, current.urun_id, newBirimId, newCarpan, fiyatId]
    );
    if (dup.length > 0) {
      return res.status(409).json({ error: 'Bu ürün için aynı birim ve çarpan zaten eklenmiş.' });
    }

    const pbId = para_birimi_id !== undefined ? (parseInt(para_birimi_id, 10) || 1) : (current.para_birimi_id || 1);
    const resolvedKdvId = (kdv_oran_id !== undefined || kdv_orani !== undefined)
      ? await resolveKdvOranId(pdb, kdv_orani, kdv_oran_id)
      : current.kdv_oran_id;
    const finalKdvId = resolvedKdvId === undefined ? current.kdv_oran_id : resolvedKdvId;
    const kdvDahilVal = finalKdvId
      ? (kdv_dahil !== undefined ? (kdv_dahil != null ? (Number(kdv_dahil) ? 1 : 0) : 1) : (current.kdv_dahil != null ? current.kdv_dahil : 1))
      : null;
    const iskStr = iskonto_orani !== undefined ? normIskontoStr(iskonto_orani) : current.iskonto_orani;
    const iskTip = iskStr ? (iskonto_tipi !== undefined ? (iskonto_tipi || 'oran') : (current.iskonto_tipi || 'oran')) : null;
    const barkodVal = barkod !== undefined ? (barkod && String(barkod).trim() ? String(barkod).trim().slice(0, 100) : null) : current.barkod;
    const adetGrVal = adet_gr !== undefined ? parseOptNum(adet_gr) : current.adet_gr;

    await pdb.query(
      `UPDATE fiyatlar SET fiyat_tanimi_id=?, birim_id=?, carpan=?, fiyat=?, para_birimi_id=?, kdv_oran_id=?, kdv_dahil=?, iskonto_tipi=?, iskonto_orani=?, barkod=?, adet_gr=?
       WHERE id=?`,
      [resolvedTanimiId, newBirimId, newCarpan, newFiyat, pbId, finalKdvId || null, kdvDahilVal, iskTip, iskStr, barkodVal, adetGrVal, fiyatId]
    );

    const oldTotal = parseFloat(current.fiyat) * parseFloat(current.carpan);
    const newTotal = newFiyat * newCarpan;
    if (parseFloat(current.fiyat) !== newFiyat || Math.abs(oldTotal - newTotal) > 0.0001) {
      await pdb.query(
        'INSERT INTO fiyat_gecmisi (urun_id, fiyat_id, fiyat_tanimi_id, eski_fiyat, yeni_fiyat, degisim_tipi) VALUES (?, ?, ?, ?, ?, ?)',
        [current.urun_id, fiyatId, resolvedTanimiId || null, parseFloat(current.fiyat), newFiyat, 'fiyat_satiri']
      );
    }

    const row = await fetchJoinedPriceRow(pdb, fiyatId);
    const fDiffs = [];
    if (parseFloat(current.fiyat) !== newFiyat) fDiffs.push(`Fiyat: ${parseFloat(current.fiyat)} → ${newFiyat}`);
    if (parseFloat(current.carpan) !== newCarpan) fDiffs.push(`Çarpan: ×${parseFloat(current.carpan)} → ×${newCarpan}`);
    if (String(current.iskonto_orani ?? '') !== String(iskStr ?? '')) fDiffs.push(`İskonto: ${current.iskonto_orani || 'Yok'} → ${iskStr || 'Yok'}`);
    if (String(current.barkod ?? '') !== String(barkodVal ?? '')) fDiffs.push(`Barkod: ${current.barkod || 'Yok'} → ${barkodVal || 'Yok'}`);
    if (Number(current.kdv_oran_id || 0) !== Number(finalKdvId || 0) || Number(current.kdv_dahil ?? -1) !== Number(kdvDahilVal ?? -1)) fDiffs.push('KDV güncellendi');
    if (fDiffs.length > 0) {
      logIslem(req, {
        modul: 'urun', islem: 'fiyat_guncelle', hedefId: current.urun_id,
        ozet: `Fiyat satırı güncellendi (Ürün #${current.urun_id}: ${fDiffs.join(' · ')})`,
        detay: { fiyatId, degisimler: fDiffs },
      });
    }
    res.json({ success: true, row });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/fiyatlar/:id', (req, res) => {
  db.query('DELETE FROM fiyatlar WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    logIslem(req, { modul: 'urun', islem: 'fiyat_sil', hedefId: req.params.id, ozet: `Fiyat satırı silindi (#${req.params.id})` });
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
  const urunId = parseInt(req.params.urun_id, 10);
  if (!urunId) return res.status(400).json({ error: 'Geçersiz urun_id.' });
  db.query('DELETE FROM fiyatlar WHERE urun_id = ?', [urunId], (err) => {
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
    LEFT JOIN birim_tanimlari b ON f.birim_id = b.id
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

// --- BIRIM TANIMLARI API (/api/birimler geriye dönük uyumlu) ---
const getBirimlerHandler = (req, res) => {
  db.query('SELECT * FROM birim_tanimlari', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
};
const createBirimHandler = (req, res) => {
  const { birim_adi } = req.body;
  db.query('INSERT INTO birim_tanimlari (birim_adi) VALUES (?)', [birim_adi], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    logIslem(req, { modul: 'ayar', islem: 'birim_ekle', hedefId: result.insertId, hedefAd: birim_adi, ozet: `Yeni birim eklendi: ${birim_adi}` });
    res.json({ id: result.insertId, birim_adi });
  });
};
const updateBirimHandler = (req, res) => {
  const { birim_adi } = req.body;
  db.query('SELECT birim_adi FROM birim_tanimlari WHERE id = ? LIMIT 1', [req.params.id], (_eOld, oldRows) => {
    const oldAd = oldRows?.[0]?.birim_adi;
    db.query('UPDATE birim_tanimlari SET birim_adi = ? WHERE id = ?', [birim_adi, req.params.id], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      logIslem(req, {
        modul: 'ayar', islem: 'birim_guncelle', hedefId: req.params.id, hedefAd: birim_adi,
        ozet: oldAd && oldAd !== birim_adi ? `Birim güncellendi: ${oldAd} → ${birim_adi}` : `Birim güncellendi: ${birim_adi}`,
      });
      res.json({ success: true, birim_adi });
    });
  });
};
const deleteBirimHandler = (req, res) => {
  db.query('SELECT birim_adi FROM birim_tanimlari WHERE id = ? LIMIT 1', [req.params.id], (_eOld, oldRows) => {
    const oldAd = oldRows?.[0]?.birim_adi || `#${req.params.id}`;
    db.query('DELETE FROM birim_tanimlari WHERE id = ?', [req.params.id], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      logIslem(req, { modul: 'ayar', islem: 'birim_sil', hedefId: req.params.id, hedefAd: oldAd, ozet: `Birim silindi: ${oldAd}` });
      res.json({ success: true });
    });
  });
};
app.get('/api/birimler', getBirimlerHandler);
app.get('/api/birim-tanimlari', getBirimlerHandler);
app.post('/api/birimler', createBirimHandler);
app.post('/api/birim-tanimlari', createBirimHandler);
app.put('/api/birimler/:id', updateBirimHandler);
app.put('/api/birim-tanimlari/:id', updateBirimHandler);
app.delete('/api/birimler/:id', deleteBirimHandler);
app.delete('/api/birim-tanimlari/:id', deleteBirimHandler);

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
    logIslem(req, { modul: 'ayar', islem: 'kategori_ekle', hedefId: result.insertId, hedefAd: kategori_adi, ozet: `Yeni kategori eklendi: ${kategori_adi}` });
    db.query('SELECT * FROM kategoriler WHERE id = ?', [result.insertId], (err2, rows) => {
      if (err2 || !rows.length) return res.json({ id: result.insertId, kategori_adi, ust_kategori_id, sira: 0 });
      res.json(rows[0]);
    });
  });
});

app.put('/api/kategoriler/:id', (req, res) => {
  const { kategori_adi, ust_kategori_id, iskonto_orani, iskonto_tipi, sira } = req.body;
  db.query('SELECT kategori_adi, iskonto_orani, sira FROM kategoriler WHERE id = ? LIMIT 1', [req.params.id], (_eOld, oldRows) => {
    const oldK = oldRows?.[0];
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
      const diffs = [];
      if (oldK && oldK.kategori_adi !== kategori_adi) diffs.push(`Ad: ${oldK.kategori_adi} → ${kategori_adi}`);
      if (iskontoO !== undefined && String(oldK?.iskonto_orani ?? '') !== String(iskontoO ?? '')) diffs.push(`İskonto: ${oldK?.iskonto_orani || 'Yok'} → ${iskontoO || 'Yok'}`);
      if (sira !== undefined && Number(oldK?.sira) !== Number(sira)) diffs.push(`Sıra: ${oldK?.sira ?? 0} → ${sira}`);
      logIslem(req, {
        modul: 'ayar', islem: 'kategori_guncelle', hedefId: req.params.id, hedefAd: kategori_adi,
        ozet: `Kategori güncellendi: ${kategori_adi}${diffs.length ? ` (${diffs.join(' · ')})` : ''}`,
      });
      res.json({ success: true });
    });
  });
});

app.delete('/api/kategoriler/:id', (req, res) => {
  db.query('SELECT kategori_adi FROM kategoriler WHERE id = ? LIMIT 1', [req.params.id], (_eOld, oldRows) => {
    const ad = oldRows?.[0]?.kategori_adi || `#${req.params.id}`;
    db.query('DELETE FROM kategoriler WHERE id = ?', [req.params.id], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      logIslem(req, { modul: 'ayar', islem: 'kategori_sil', hedefId: req.params.id, hedefAd: ad, ozet: `Kategori silindi: ${ad}` });
      res.json({ success: true });
    });
  });
});

// --- URUNLER API ---
app.get('/api/urunler', async (req, res) => {
  try {
    const pdb = db.promise();
    const defFtId = await getDefaultFiyatTanimiId(pdb);
    const [results] = await pdb.query(`
      SELECT u.*,
        (SELECT GROUP_CONCAT(kategori_id) FROM urun_kategori_iliskisi WHERE urun_id = u.id) as kategori_ids,
        (SELECT degisim_tarihi FROM fiyat_gecmisi WHERE urun_id = u.id ORDER BY degisim_tarihi DESC LIMIT 1) as son_fiyat_degisimi,
        m.ad as marka_ad, m.gorsel as marka_gorsel
      FROM urunler u
      LEFT JOIN markalar m ON u.marka_id = m.id
    `);
    const enriched = await enrichProductRows(pdb, results, defFtId);
    res.json(enriched);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const parseOptNum = (v) => {
  if (v === undefined || v === null || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? null : n;
};

app.post('/api/urunler', async (req, res) => {
  const {
    urun_adi, fiyat, birim_id, birim_adi, carpan, koli_ici_adet, gorsel_yolu, kategori_ids,
    stok_durumu, para_birimi_id, marka_id, kdv_oran_id, kdv_orani, kdv_dahil, stok_kodu,
    barkod, adet_gr, stok_miktari, aciklama, iskonto_orani, iskonto_tipi
  } = req.body || {};

  if (!urun_adi || !urun_adi.trim()) return res.status(400).json({ error: 'Ürün adı zorunludur.' });
  const price = parseFloat(String(fiyat ?? 0).replace(',', '.'));
  if (!Number.isFinite(price) || price < 0) return res.status(400).json({ error: 'Fiyat geçerli ve sıfır veya pozitif bir sayı olmalıdır.' });

  const stok = stok_durumu !== undefined ? (stok_durumu ? 1 : 0) : 1;
  const pbId = parseInt(para_birimi_id, 10) || 1;
  const markaId = marka_id || null;
  const stokKodu = (stok_kodu && String(stok_kodu).trim()) ? String(stok_kodu).trim() : null;
  const barkodVal = (barkod && String(barkod).trim()) ? String(barkod).trim().slice(0, 100) : null;
  const adetGr = parseOptNum(adet_gr);
  const stokMiktari = parseOptNum(stok_miktari);
  const aciklamaVal = (aciklama && String(aciklama).trim()) ? String(aciklama).trim() : null;
  const iskStr = normIskontoStr(iskonto_orani) ?? null;
  const iskTip = iskStr ? (iskonto_tipi || 'oran') : null;
  const carpanVal = normCarpan(carpan !== undefined && carpan !== null && carpan !== '' ? carpan : (koli_ici_adet && parseFloat(koli_ici_adet) > 1 ? 1 : 1));

  try {
    const pdb = db.promise();
    const defFtId = await getDefaultFiyatTanimiId(pdb);

    let resolvedBirimId = parseInt(birim_id, 10) || null;
    if (birim_adi) {
      const [bres] = await pdb.query('SELECT id FROM birim_tanimlari WHERE LOWER(birim_adi) = LOWER(?) LIMIT 1', [String(birim_adi).trim()]);
      resolvedBirimId = bres.length > 0 ? bres[0].id : null;
    }
    if (!resolvedBirimId) {
      const [firstUnit] = await pdb.query('SELECT id FROM birim_tanimlari ORDER BY id ASC LIMIT 1');
      if (firstUnit.length > 0) resolvedBirimId = firstUnit[0].id;
      else {
        const [uIns] = await pdb.query("INSERT INTO birim_tanimlari (birim_adi) VALUES ('Adet')");
        resolvedBirimId = uIns.insertId;
      }
    }

    const resolvedKdvId = await resolveKdvOranId(pdb, kdv_orani, kdv_oran_id);
    const kdvDahilVal = resolvedKdvId ? (kdv_dahil != null ? (Number(kdv_dahil) ? 1 : 0) : 1) : null;

    const [ins] = await pdb.query(
      'INSERT INTO urunler (urun_adi, gorsel_yolu, stok_durumu, marka_id, stok_kodu, stok_miktari, aciklama) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [urun_adi.trim(), gorsel_yolu || null, stok, markaId, stokKodu, stokMiktari, aciklamaVal]
    );
    const urunId = ins.insertId;

    await pdb.query(
      `INSERT INTO fiyatlar (fiyat_tanimi_id, fiyat_adi, urun_id, birim_id, carpan, fiyat, para_birimi_id, kdv_oran_id, kdv_dahil, iskonto_tipi, iskonto_orani, barkod, adet_gr)
       VALUES (?, 'Varsayılan', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [defFtId, urunId, resolvedBirimId, carpanVal, price, pbId, resolvedKdvId || null, kdvDahilVal, iskTip, iskStr, barkodVal, adetGr]
    );

    if (Array.isArray(kategori_ids) && kategori_ids.length > 0) {
      const values = kategori_ids.map((kid) => [urunId, kid]);
      await pdb.query('INSERT IGNORE INTO urun_kategori_iliskisi (urun_id, kategori_id) VALUES ?', [values]);
    }

    const [createdRows] = await pdb.query(`
      SELECT u.*,
        (SELECT GROUP_CONCAT(kategori_id) FROM urun_kategori_iliskisi WHERE urun_id = u.id) as kategori_ids,
        NULL as son_fiyat_degisimi,
        m.ad as marka_ad, m.gorsel as marka_gorsel
      FROM urunler u
      LEFT JOIN markalar m ON u.marka_id = m.id
      WHERE u.id = ? LIMIT 1`, [urunId]);
    const [enriched] = await enrichProductRows(pdb, createdRows, defFtId);
    logIslem(req, {
      modul: 'urun', islem: 'ekle', hedefId: urunId, hedefAd: urun_adi.trim(),
      ozet: `Yeni ürün eklendi: ${urun_adi.trim()} (${price})`,
      detay: { fiyat: price, stokMiktari, stokDurumu: stok ? 'Var' : 'Yok' },
    });
    res.json(enriched || { id: urunId, urun_adi: urun_adi.trim(), fiyat: price, birim_id: resolvedBirimId, carpan: carpanVal, gorsel_yolu, kategori_ids: kategori_ids || [], stok_durumu: stok, para_birimi_id: pbId, stok_kodu: stokKodu, barkod: barkodVal, adet_gr: adetGr, stok_miktari: stokMiktari, aciklama: aciklamaVal });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Bu stok kodu zaten kullanılıyor.' });
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/urunler/:id', async (req, res) => {
  const urunId = parseInt(req.params.id, 10);
  if (!urunId) return res.status(400).json({ error: 'Geçersiz ürün ID.' });
  const {
    urun_adi, fiyat, birim_id, birim_adi, carpan, primary_fiyat_id, gorsel_yolu, stok_durumu, kategori_ids,
    para_birimi_id, marka_id, kdv_oran_id, kdv_orani, kdv_dahil, stok_kodu, barkod, adet_gr,
    stok_miktari, aciklama, iskonto_orani, iskonto_tipi
  } = req.body || {};

  if (urun_adi !== undefined && !String(urun_adi || '').trim()) {
    return res.status(400).json({ error: 'Ürün adı zorunludur.' });
  }
  if (fiyat !== undefined && fiyat !== null && fiyat !== '') {
    const pv = parseFloat(String(fiyat).replace(',', '.'));
    if (!Number.isFinite(pv) || pv < 0) return res.status(400).json({ error: 'Fiyat geçerli ve sıfır veya pozitif bir sayı olmalıdır.' });
  }

  try {
    const pdb = db.promise();
    const [curRows] = await pdb.query('SELECT * FROM urunler WHERE id = ? LIMIT 1', [urunId]);
    if (!curRows.length) return res.status(404).json({ error: 'Ürün bulunamadı.' });
    const current = curRows[0];

    const numDiff = (a, b) => (a == null ? null : Number(a)) !== (b == null ? null : Number(b));
    const newName = urun_adi !== undefined ? String(urun_adi).trim() : current.urun_adi;
    const newImg = gorsel_yolu !== undefined ? (gorsel_yolu || null) : current.gorsel_yolu;
    const newStok = stok_durumu !== undefined ? (stok_durumu ? 1 : 0) : current.stok_durumu;
    const newMarka = marka_id !== undefined ? (marka_id || null) : current.marka_id;
    const newKod = stok_kodu !== undefined ? (String(stok_kodu || '').trim() || null) : current.stok_kodu;
    const newMiktar = stok_miktari !== undefined ? parseOptNum(stok_miktari) : current.stok_miktari;
    const newAciklama = aciklama !== undefined ? (String(aciklama || '').trim() || null) : current.aciklama;

    const metaChanged =
      current.urun_adi !== newName ||
      String(current.gorsel_yolu || '') !== String(newImg || '') ||
      Number(current.stok_durumu) !== Number(newStok) ||
      numDiff(current.marka_id, newMarka) ||
      String(current.stok_kodu || '') !== String(newKod || '') ||
      numDiff(current.stok_miktari, newMiktar) ||
      String(current.aciklama || '') !== String(newAciklama || '');

    await pdb.query(
      `UPDATE urunler SET urun_adi = ?, gorsel_yolu = ?, stok_durumu = ?, marka_id = ?, stok_kodu = ?, stok_miktari = ?, aciklama = ?${metaChanged ? ', bilgi_guncelleme_tarihi = NOW()' : ''} WHERE id = ?`,
      [newName, newImg, newStok, newMarka, newKod, newMiktar, newAciklama, urunId]
    );

    let catChanged = false;
    if (Array.isArray(kategori_ids)) {
      const [catRows] = await pdb.query('SELECT kategori_id FROM urun_kategori_iliskisi WHERE urun_id = ? ORDER BY kategori_id', [urunId]);
      const mevcutCatIds = catRows.map((r) => r.kategori_id).sort((a, b) => a - b);
      const yeniCatIds = [...kategori_ids].map(Number).sort((a, b) => a - b);
      catChanged = JSON.stringify(mevcutCatIds) !== JSON.stringify(yeniCatIds);
      if (!metaChanged && catChanged) {
        await pdb.query('UPDATE urunler SET bilgi_guncelleme_tarihi = NOW() WHERE id = ?', [urunId]);
      }
      await pdb.query('DELETE FROM urun_kategori_iliskisi WHERE urun_id = ?', [urunId]);
      if (kategori_ids.length > 0) {
        const values = kategori_ids.map((kid) => [urunId, kid]);
        await pdb.query('INSERT IGNORE INTO urun_kategori_iliskisi (urun_id, kategori_id) VALUES ?', [values]);
      }
    }

    // Birincil Varsayılan fiyat satırı alanlarından biri geldiyse güncelle / oluştur
    const hasPriceUpdate = [
      fiyat, birim_id, birim_adi, carpan, para_birimi_id, kdv_oran_id, kdv_orani, kdv_dahil, barkod, adet_gr, iskonto_orani, iskonto_tipi
    ].some((v) => v !== undefined);

    const priceDiffs = [];
    if (hasPriceUpdate) {
      const defFtId = await getDefaultFiyatTanimiId(pdb);
      let targetRow = null;
      if (primary_fiyat_id) {
        const [tRows] = await pdb.query('SELECT * FROM fiyatlar WHERE id = ? AND urun_id = ? LIMIT 1', [parseInt(primary_fiyat_id, 10), urunId]);
        targetRow = tRows[0] || null;
      }
      if (!targetRow) {
        const [tRows] = await pdb.query(
          'SELECT * FROM fiyatlar WHERE urun_id = ? AND fiyat_tanimi_id = ? ORDER BY carpan ASC, id ASC LIMIT 1',
          [urunId, defFtId]
        );
        targetRow = tRows[0] || null;
      }

      let resolvedBirimId = targetRow ? targetRow.birim_id : null;
      if (birim_adi) {
        const [bres] = await pdb.query('SELECT id FROM birim_tanimlari WHERE LOWER(birim_adi) = LOWER(?) LIMIT 1', [String(birim_adi).trim()]);
        if (bres.length > 0) resolvedBirimId = bres[0].id;
      } else if (birim_id !== undefined && birim_id !== null && birim_id !== '') {
        resolvedBirimId = parseInt(birim_id, 10) || resolvedBirimId;
      }
      if (!resolvedBirimId) {
        const [firstUnit] = await pdb.query('SELECT id FROM birim_tanimlari ORDER BY id ASC LIMIT 1');
        resolvedBirimId = firstUnit[0]?.id || 1;
      }

      const newCarpan = carpan !== undefined ? normCarpan(carpan) : (targetRow ? parseFloat(targetRow.carpan) : 1);
      const newFiyat = fiyat !== undefined && fiyat !== null && fiyat !== ''
        ? parseFloat(String(fiyat).replace(',', '.'))
        : (targetRow ? parseFloat(targetRow.fiyat) : 0);
      const newPbId = para_birimi_id !== undefined ? (parseInt(para_birimi_id, 10) || 1) : (targetRow?.para_birimi_id || 1);
      const resolvedKdvId = (kdv_oran_id !== undefined || kdv_orani !== undefined)
        ? await resolveKdvOranId(pdb, kdv_orani, kdv_oran_id)
        : (targetRow ? targetRow.kdv_oran_id : null);
      const finalKdvId = resolvedKdvId === undefined ? (targetRow ? targetRow.kdv_oran_id : null) : resolvedKdvId;
      const newKdvDahil = finalKdvId
        ? (kdv_dahil !== undefined ? (kdv_dahil != null ? (Number(kdv_dahil) ? 1 : 0) : 1) : (targetRow?.kdv_dahil != null ? targetRow.kdv_dahil : 1))
        : null;
      const newBarkod = barkod !== undefined ? (String(barkod || '').trim().slice(0, 100) || null) : (targetRow?.barkod || null);
      const newAdetGr = adet_gr !== undefined ? parseOptNum(adet_gr) : (targetRow ? targetRow.adet_gr : null);
      const newIskStr = iskonto_orani !== undefined ? normIskontoStr(iskonto_orani) : (targetRow?.iskonto_orani || null);
      const newIskTip = newIskStr ? (iskonto_tipi !== undefined ? (iskonto_tipi || 'oran') : (targetRow?.iskonto_tipi || 'oran')) : null;

      if (targetRow) {
        await pdb.query(
          `UPDATE fiyatlar SET birim_id=?, carpan=?, fiyat=?, para_birimi_id=?, kdv_oran_id=?, kdv_dahil=?, iskonto_tipi=?, iskonto_orani=?, barkod=?, adet_gr=?
           WHERE id=?`,
          [resolvedBirimId, newCarpan, newFiyat, newPbId, finalKdvId || null, newKdvDahil, newIskTip, newIskStr, newBarkod, newAdetGr, targetRow.id]
        );
        const oldTotal = parseFloat(targetRow.fiyat) * parseFloat(targetRow.carpan);
        const newTotal = newFiyat * newCarpan;
        if (parseFloat(targetRow.fiyat) !== newFiyat || Math.abs(oldTotal - newTotal) > 0.0001) {
          await pdb.query(
            'INSERT INTO fiyat_gecmisi (urun_id, fiyat_id, fiyat_tanimi_id, eski_fiyat, yeni_fiyat, degisim_tipi) VALUES (?, ?, ?, ?, ?, ?)',
            [urunId, targetRow.id, defFtId, parseFloat(targetRow.fiyat), newFiyat, 'urun_fiyati']
          );
        }
        const priceInfoDiff =
          targetRow.birim_id !== resolvedBirimId ||
          numDiff(targetRow.carpan, newCarpan) ||
          String(targetRow.barkod || '') !== String(newBarkod || '') ||
          numDiff(targetRow.adet_gr, newAdetGr);
        if (!metaChanged && priceInfoDiff) {
          await pdb.query('UPDATE urunler SET bilgi_guncelleme_tarihi = NOW() WHERE id = ?', [urunId]);
        }
        if (parseFloat(targetRow.fiyat) !== newFiyat) priceDiffs.push(`Fiyat: ${parseFloat(targetRow.fiyat)} → ${newFiyat}`);
        if (numDiff(targetRow.carpan, newCarpan)) priceDiffs.push(`Çarpan: ×${parseFloat(targetRow.carpan)} → ×${newCarpan}`);
        if (targetRow.birim_id !== resolvedBirimId) priceDiffs.push('Birim değişti');
        if (String(targetRow.iskonto_orani ?? '') !== String(newIskStr ?? '')) priceDiffs.push(`İskonto: ${targetRow.iskonto_orani || 'Yok'} → ${newIskStr || 'Yok'}`);
        if (String(targetRow.barkod || '') !== String(newBarkod || '')) priceDiffs.push(`Barkod: ${targetRow.barkod || 'Yok'} → ${newBarkod || 'Yok'}`);
        if (numDiff(targetRow.adet_gr, newAdetGr)) priceDiffs.push(`Gramaj: ${targetRow.adet_gr ?? '—'} → ${newAdetGr ?? '—'}`);
        if (Number(targetRow.kdv_oran_id || 0) !== Number(finalKdvId || 0) || Number(targetRow.kdv_dahil ?? -1) !== Number(newKdvDahil ?? -1)) priceDiffs.push('KDV güncellendi');
      } else {
        await pdb.query(
          `INSERT INTO fiyatlar (fiyat_tanimi_id, fiyat_adi, urun_id, birim_id, carpan, fiyat, para_birimi_id, kdv_oran_id, kdv_dahil, iskonto_tipi, iskonto_orani, barkod, adet_gr)
           VALUES (?, 'Varsayılan', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [defFtId, urunId, resolvedBirimId, newCarpan, newFiyat, newPbId, finalKdvId || null, newKdvDahil, newIskTip, newIskStr, newBarkod, newAdetGr]
        );
        priceDiffs.push(`Fiyat: ${newFiyat}`);
      }
    }

    const degisimler = [];
    if (current.urun_adi !== newName) degisimler.push(`Ad: ${current.urun_adi} → ${newName}`);
    if (Number(current.stok_durumu) !== Number(newStok)) degisimler.push(`Stok: ${current.stok_durumu ? 'Var' : 'Yok'} → ${newStok ? 'Var' : 'Yok'}`);
    if (numDiff(current.stok_miktari, newMiktar)) degisimler.push(`Miktar: ${current.stok_miktari ?? '—'} → ${newMiktar ?? '—'}`);
    if (String(current.stok_kodu || '') !== String(newKod || '')) degisimler.push(`Stok Kodu: ${current.stok_kodu || 'Yok'} → ${newKod || 'Yok'}`);
    if (numDiff(current.marka_id, newMarka)) degisimler.push('Marka değişti');
    if (catChanged) degisimler.push('Kategoriler değişti');
    if (String(current.aciklama || '') !== String(newAciklama || '')) degisimler.push('Açıklama güncellendi');
    if (String(current.gorsel_yolu || '') !== String(newImg || '')) degisimler.push('Görsel güncellendi');
    degisimler.push(...priceDiffs);

    if (degisimler.length > 0) {
      logIslem(req, {
        modul: 'urun', islem: 'guncelle', hedefId: urunId, hedefAd: newName,
        ozet: `Ürün güncellendi: ${newName}`,
        detay: { degisimler },
      });
    }

    res.json({ success: true });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Bu stok kodu zaten kullanılıyor.' });
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/urunler/:id', (req, res) => {
  db.query('SELECT urun_adi FROM urunler WHERE id = ? LIMIT 1', [req.params.id], (_e, rows) => {
    const ad = rows?.[0]?.urun_adi || `#${req.params.id}`;
    db.query('DELETE FROM urunler WHERE id = ?', [req.params.id], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      logIslem(req, { modul: 'urun', islem: 'sil', hedefId: req.params.id, hedefAd: ad, ozet: `Ürün silindi: ${ad}` });
      res.json({ success: true });
    });
  });
});

// TOPLU İŞLEMLER (Ürünler sayfası: % zam/indirim, stok var/yok, marka, kategori, sil)
app.post('/api/urunler/toplu-islem', async (req, res) => {
  const { action, ids, payload = {} } = req.body || {};
  const cleanIds = [...new Set((Array.isArray(ids) ? ids : []).map((x) => parseInt(x, 10)).filter((n) => Number.isInteger(n) && n > 0))];
  if (cleanIds.length === 0) {
    return res.status(400).json({ error: 'En az 1 ürün seçmelisiniz.' });
  }
  if (cleanIds.length > 5000) {
    return res.status(400).json({ error: 'Tek seferde en fazla 5.000 ürün işlenebilir.' });
  }

  let conn;
  try {
    conn = await db.promise().getConnection();
    await conn.beginTransaction();

    if (action === 'price') {
      const direction = payload.direction === 'dec' ? 'dec' : 'inc';
      const type = payload.type === 'amount' ? 'amount' : 'percent';
      const value = parseFloat(String(payload.value ?? '').replace(',', '.'));
      const round = payload.round === 'int' ? 'int' : '2dec';
      const listIdRaw = payload.listId;

      if (!Number.isFinite(value) || value <= 0) {
        await conn.rollback();
        return res.status(400).json({ error: 'Geçerli bir pozitif değer girin.' });
      }
      if (direction === 'dec' && type === 'percent' && value >= 100) {
        await conn.rollback();
        return res.status(400).json({ error: 'İndirim oranı %100\'den küçük olmalıdır.' });
      }

      let whereList = '';
      const params = [cleanIds];
      if (listIdRaw === 'all') {
        whereList = '';
      } else if (listIdRaw != null && listIdRaw !== '' && listIdRaw !== 'default' && listIdRaw !== 'standart' && Number.isInteger(Number(listIdRaw))) {
        whereList = ' AND fiyat_tanimi_id = ?';
        params.push(Number(listIdRaw));
      } else if (defaultFiyatTanimiId) {
        whereList = ' AND (fiyat_tanimi_id = ? OR fiyat_tanimi_id IS NULL)';
        params.push(defaultFiyatTanimiId);
      }

      const [rows] = await conn.query(
        `SELECT id, urun_id, fiyat, fiyat_tanimi_id FROM fiyatlar WHERE urun_id IN (?) AND fiyat > 0${whereList}`,
        params
      );

      let updatedRows = 0;
      const touchedProducts = new Set();
      const historyValues = [];

      for (const row of rows) {
        const oldVal = Number(row.fiyat) || 0;
        const delta = type === 'percent' ? oldVal * (value / 100) : value;
        const raw = direction === 'inc' ? oldVal + delta : Math.max(0, oldVal - delta);
        const newVal = round === 'int' ? Math.round(raw) : Math.round(raw * 100) / 100;
        if (Math.abs(newVal - oldVal) < 0.0001) continue;

        await conn.query('UPDATE fiyatlar SET fiyat = ? WHERE id = ?', [newVal, row.id]);
        historyValues.push([row.urun_id, oldVal, newVal, 'fiyat_satiri', row.id, row.fiyat_tanimi_id || null]);
        touchedProducts.add(row.urun_id);
        updatedRows++;
      }

      if (historyValues.length > 0) {
        await conn.query(
          'INSERT INTO fiyat_gecmisi (urun_id, eski_fiyat, yeni_fiyat, degisim_tipi, fiyat_id, fiyat_tanimi_id) VALUES ?',
          [historyValues]
        );
      }

      await conn.commit();
      const sign = direction === 'inc' ? '+' : '-';
      const unitTxt = type === 'percent' ? `%${value}` : `${value} ₺`;
      const actionTxt = direction === 'inc' ? 'zam' : 'indirim';
      const ozet = `${touchedProducts.size} üründe toplu ${sign}${unitTxt} ${actionTxt} (${updatedRows} fiyat satırı)`;
      if (updatedRows > 0) {
        logIslem(req, { modul: 'fiyat', islem: 'toplu_guncelle', ozet, detay: { urunSayisi: touchedProducts.size, satirSayisi: updatedRows, direction, type, value, round } });
      }
      return res.json({ ok: true, affectedProducts: touchedProducts.size, affectedRows: updatedRows, message: ozet });
    }

    if (action === 'stock') {
      const inStock = payload.inStock ? 1 : 0;
      const [r] = await conn.query(
        'UPDATE urunler SET stok_durumu = ?, bilgi_guncelleme_tarihi = NOW() WHERE id IN (?)',
        [inStock, cleanIds]
      );
      await conn.commit();
      const ozet = `${r.affectedRows} ürün toplu olarak "${inStock ? 'Stokta Var' : 'Stokta Yok'}" yapıldı`;
      logIslem(req, { modul: 'stok', islem: 'toplu_durum', ozet, detay: { urunSayisi: r.affectedRows, inStock: !!inStock } });
      return res.json({ ok: true, affectedProducts: r.affectedRows, message: ozet });
    }

    if (action === 'brand') {
      const markaId = payload.markaId ? parseInt(payload.markaId, 10) : null;
      let markaAd = 'Markasız';
      if (markaId) {
        const [mRows] = await conn.query('SELECT ad FROM markalar WHERE id = ? LIMIT 1', [markaId]);
        if (!mRows.length) {
          await conn.rollback();
          return res.status(404).json({ error: 'Seçilen marka bulunamadı.' });
        }
        markaAd = mRows[0].ad;
      }
      const [r] = await conn.query(
        'UPDATE urunler SET marka_id = ?, bilgi_guncelleme_tarihi = NOW() WHERE id IN (?)',
        [markaId, cleanIds]
      );
      await conn.commit();
      const ozet = `${r.affectedRows} ürünün markası "${markaAd}" olarak güncellendi`;
      logIslem(req, { modul: 'urun', islem: 'toplu_marka', ozet, detay: { urunSayisi: r.affectedRows, markaId, markaAd } });
      return res.json({ ok: true, affectedProducts: r.affectedRows, message: ozet });
    }

    if (action === 'category') {
      const mode = payload.mode === 'replace' ? 'replace' : 'add';
      const rawCatIds = [...new Set((Array.isArray(payload.categoryIds) ? payload.categoryIds : []).map((x) => parseInt(x, 10)).filter((n) => Number.isInteger(n) && n > 0))];
      if (mode === 'add' && rawCatIds.length === 0) {
        await conn.rollback();
        return res.status(400).json({ error: 'En az 1 kategori seçmelisiniz.' });
      }

      const [allCats] = await conn.query('SELECT id, ust_kategori_id FROM kategoriler');
      const expanded = new Set();
      rawCatIds.forEach((cid) => {
        getAllAncestorIds(cid, allCats).forEach((anc) => expanded.add(anc));
      });
      const finalCatIds = [...expanded];

      if (mode === 'replace') {
        await conn.query('DELETE FROM urun_kategori_iliskisi WHERE urun_id IN (?)', [cleanIds]);
      }
      if (finalCatIds.length > 0) {
        const pairs = [];
        cleanIds.forEach((uid) => {
          finalCatIds.forEach((cid) => pairs.push([uid, cid]));
        });
        await conn.query('INSERT IGNORE INTO urun_kategori_iliskisi (urun_id, kategori_id) VALUES ?', [pairs]);
      }
      await conn.query('UPDATE urunler SET bilgi_guncelleme_tarihi = NOW() WHERE id IN (?)', [cleanIds]);
      await conn.commit();

      const ozet = mode === 'replace'
        ? `${cleanIds.length} ürünün kategorileri değiştirildi`
        : `${cleanIds.length} ürüne kategori eklendi`;
      logIslem(req, { modul: 'urun', islem: 'toplu_kategori', ozet, detay: { urunSayisi: cleanIds.length, mode, categoryIds: finalCatIds } });
      return res.json({ ok: true, affectedProducts: cleanIds.length, message: ozet });
    }

    if (action === 'delete') {
      const [r] = await conn.query('DELETE FROM urunler WHERE id IN (?)', [cleanIds]);
      await conn.commit();
      const ozet = `${r.affectedRows} ürün toplu olarak silindi`;
      logIslem(req, { modul: 'urun', islem: 'toplu_sil', ozet, detay: { urunSayisi: r.affectedRows } });
      return res.json({ ok: true, affectedProducts: r.affectedRows, message: ozet });
    }

    await conn.rollback();
    return res.status(400).json({ error: 'Geçersiz toplu işlem türü.' });
  } catch (err) {
    if (conn) { try { await conn.rollback(); } catch { /* */ } }
    console.error('[TOPLU İŞLEM] hata:', err.message);
    return res.status(500).json({ error: err.message || 'Toplu işlem başarısız oldu.' });
  } finally {
    if (conn) conn.release();
  }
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
    const defFtId = await getDefaultFiyatTanimiId(pdb);
    const [unitRows] = await pdb.query('SELECT id, birim_adi FROM birim_tanimlari');
    const [brandRows] = await pdb.query('SELECT id, ad FROM markalar');
    const [catRows] = await pdb.query('SELECT id, kategori_adi, ust_kategori_id FROM kategoriler');
    const [kdvRows] = await pdb.query('SELECT id, oran FROM kdv_oranlari');
    const [prodRows] = await pdb.query('SELECT id, urun_adi, stok_kodu, gorsel_yolu FROM urunler');
    const [defaultPriceRows] = await pdb.query(
      'SELECT id, urun_id, birim_id, carpan, fiyat FROM fiyatlar WHERE fiyat_tanimi_id = ? ORDER BY carpan ASC, id ASC',
      [defFtId]
    );

    const unitMap = new Map(unitRows.map(u => [norm(u.birim_adi), u.id]));
    const defaultUnitId = unitRows[0]?.id || 1;
    const brandMap = new Map(brandRows.map(m => [norm(m.ad), m.id]));
    const catMap = new Map(catRows.map(c => [`${c.ust_kategori_id || 0}|${norm(c.kategori_adi)}`, c.id]));
    const kdvMap = new Map(kdvRows.map(k => [parseFloat(k.oran), k.id]));

    const priceByProd = new Map();
    for (const pr of defaultPriceRows) {
      if (!priceByProd.has(pr.urun_id)) priceByProd.set(pr.urun_id, []);
      priceByProd.get(pr.urun_id).push(pr);
    }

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

    let added = 0, updated = 0, skipped = 0, savedImages = 0;
    let createdUnits = 0, createdBrands = 0, createdCategories = 0, createdKdv = 0;
    let imgSeq = 0;

    const saveImportImage = (dataUrl) => {
      if (!dataUrl || typeof dataUrl !== 'string') return null;
      const m = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
      if (!m) return null;
      const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
      const buf = Buffer.from(m[2], 'base64');
      if (!buf.length || buf.length > 5 * 1024 * 1024) return null;
      if (!fs.existsSync(uploadsUrunDir)) fs.mkdirSync(uploadsUrunDir, { recursive: true });
      const filename = `urun_imp_${Date.now()}_${++imgSeq}.${ext}`;
      const filepath = path.join(uploadsUrunDir, filename);
      fs.writeFileSync(filepath, buf);
      try { fs.chmodSync(filepath, 0o644); } catch {}
      savedImages++;
      return `/uploads/urunler/${filename}`;
    };

    const ensureUnit = async (birimAdi) => {
      const clean = String(birimAdi || '').trim();
      if (!clean) return defaultUnitId;
      const key = norm(clean);
      if (unitMap.has(key)) return unitMap.get(key);
      try {
        const [r] = await pdb.query('INSERT INTO birim_tanimlari (birim_adi) VALUES (?)', [clean]);
        unitMap.set(key, r.insertId);
        createdUnits++;
        return r.insertId;
      } catch {
        const [rows] = await pdb.query('SELECT id FROM birim_tanimlari WHERE LOWER(birim_adi) = LOWER(?) LIMIT 1', [clean]);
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

    const ensureKdvId = async (oranVal) => {
      if (oranVal === null || oranVal === undefined || isNaN(oranVal)) return null;
      if (kdvMap.has(oranVal)) return kdvMap.get(oranVal);
      const [r] = await pdb.query('INSERT INTO kdv_oranlari (oran, dahil) VALUES (?, NULL)', [oranVal]);
      kdvMap.set(oranVal, r.insertId);
      createdKdv++;
      return r.insertId;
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
      let stokMiktari = (rawStokMiktari !== null && Number.isFinite(rawStokMiktari) && Math.abs(rawStokMiktari) <= 999999999.999)
        ? rawStokMiktari
        : null;
      const zeroMode = options.zeroStockMode || (options.syncStockStatus === false ? 'keep' : 'out');
      const negMode = options.negStockMode || (options.syncStockStatus === false ? 'keep' : 'out');
      let stokDurumu = item.stok_durumu !== undefined ? (item.stok_durumu ? 1 : 0) : 1;
      if (stokMiktari !== null) {
        if (stokMiktari === 0) {
          if (zeroMode === 'unlimited') { stokMiktari = null; stokDurumu = 1; }
          else if (zeroMode === 'out') { stokMiktari = 0; stokDurumu = 0; }
        } else if (stokMiktari < 0) {
          if (negMode === 'unlimited') { stokMiktari = null; stokDurumu = 1; }
          else if (negMode === 'out') { stokMiktari = 0; stokDurumu = 0; }
        } else {
          stokDurumu = 1;
        }
      }

      const stokKodu = clip(item.stok_kodu, 100);
      const barkodVal = clip(item.barkod, 100);
      const aciklamaVal = clip(item.aciklama, 500);
      const rawKoli = parseOptNum(item.koli_ici_adet);
      const koliIciAdet = (rawKoli !== null && Number.isFinite(rawKoli) && rawKoli > 0 && rawKoli <= 99999999.99) ? rawKoli : null;
      const rawCarpan = parseOptNum(item.carpan);
      const rawAdetGr = parseOptNum(item.adet_gr);
      const adetGr = (rawAdetGr !== null && Number.isFinite(rawAdetGr) && rawAdetGr > 0 && rawAdetGr <= 99999999.99) ? rawAdetGr : null;
      const rawKdv = parseOptNum(item.kdv_orani);
      const kdvOrani = (rawKdv !== null && Number.isFinite(rawKdv) && rawKdv >= 0 && rawKdv <= 100) ? rawKdv : null;
      const kdvOranId = kdvOrani !== null ? await ensureKdvId(kdvOrani) : null;
      const kdvDahil = kdvOranId !== null
        ? (item.kdv_dahil !== undefined && item.kdv_dahil !== null ? (item.kdv_dahil ? 1 : 0) : 1)
        : null;
      const iskontoOrani = clip(item.iskonto_orani, 100);
      const iskontoTipi = iskontoOrani ? (item.iskonto_tipi || 'oran') : null;
      const pbId = parseInt(item.para_birimi_id) || 1;

      let targetBirimName = clip(item.birim_adi, 50);
      const targetBirimNorm = norm(targetBirimName);
      let carpanVal = 1;
      if (rawCarpan !== null && Number.isFinite(rawCarpan) && rawCarpan > 0) {
        carpanVal = rawCarpan;
      } else if (options.useKoliAsCarpan !== false && (targetBirimNorm === 'adet' || targetBirimNorm === 'koli') && koliIciAdet && koliIciAdet > 1) {
        targetBirimName = 'Koli';
        carpanVal = koliIciAdet;
      } else if (targetBirimNorm === 'koli' && koliIciAdet && koliIciAdet > 1) {
        carpanVal = koliIciAdet;
      }

      const birimId = await ensureUnit(targetBirimName);
      const markaId = await ensureBrand(clip(item.marka_adi, 100));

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
        let newGorsel = null;
        if (item.gorsel_data_url && (options.overwriteImages === true || !existing.gorsel_yolu)) {
          newGorsel = saveImportImage(item.gorsel_data_url);
        }
        await pdb.query(
          `UPDATE urunler SET urun_adi=?, stok_durumu=?, marka_id=COALESCE(?, marka_id),
           stok_kodu=COALESCE(?, stok_kodu), stok_miktari=?, aciklama=?,
           gorsel_yolu=COALESCE(?, gorsel_yolu), bilgi_guncelleme_tarihi=NOW()
           WHERE id=?`,
          [urunAdi, stokDurumu, markaId, stokKodu, stokMiktari, aciklamaVal, newGorsel, existing.id]
        );
        if (newGorsel) existing.gorsel_yolu = newGorsel;
        const rowsForProd = priceByProd.get(existing.id) || [];
        const matchRow = rowsForProd.find((r) => Number(r.birim_id) === Number(birimId)) || rowsForProd[0] || null;
        if (matchRow) {
          const oldFiyat = parseFloat(matchRow.fiyat);
          await pdb.query(
            `UPDATE fiyatlar SET birim_id=?, carpan=?, fiyat=?, para_birimi_id=?, kdv_oran_id=?, kdv_dahil=?,
             iskonto_tipi=?, iskonto_orani=?, barkod=?, adet_gr=? WHERE id=?`,
            [birimId, carpanVal, fiyat, pbId, kdvOranId, kdvDahil, iskontoTipi, iskontoOrani, barkodVal, adetGr, matchRow.id]
          );
          if (oldFiyat !== fiyat) {
            await pdb.query(
              'INSERT INTO fiyat_gecmisi (urun_id, fiyat_id, fiyat_tanimi_id, eski_fiyat, yeni_fiyat, degisim_tipi) VALUES (?, ?, ?, ?, ?, ?)',
              [existing.id, matchRow.id, defFtId, oldFiyat, fiyat, 'urun_fiyati']
            );
            matchRow.fiyat = fiyat;
          }
          matchRow.birim_id = birimId;
          matchRow.carpan = carpanVal;
        } else {
          const [fIns] = await pdb.query(
            `INSERT INTO fiyatlar (fiyat_tanimi_id, fiyat_adi, urun_id, birim_id, carpan, fiyat, para_birimi_id, kdv_oran_id, kdv_dahil, iskonto_tipi, iskonto_orani, barkod, adet_gr)
             VALUES (?, 'Varsayılan', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [defFtId, existing.id, birimId, carpanVal, fiyat, pbId, kdvOranId, kdvDahil, iskontoTipi, iskontoOrani, barkodVal, adetGr]
          );
          priceByProd.set(existing.id, [{ id: fIns.insertId, urun_id: existing.id, birim_id: birimId, carpan: carpanVal, fiyat }]);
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
        const newGorsel = item.gorsel_data_url ? saveImportImage(item.gorsel_data_url) : null;
        const [ins] = await pdb.query(
          `INSERT INTO urunler (urun_adi, gorsel_yolu, stok_durumu, marka_id, stok_kodu, stok_miktari, aciklama)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [urunAdi, newGorsel, stokDurumu, markaId, stokKodu, stokMiktari, aciklamaVal]
        );
        const [fIns] = await pdb.query(
          `INSERT INTO fiyatlar (fiyat_tanimi_id, fiyat_adi, urun_id, birim_id, carpan, fiyat, para_birimi_id, kdv_oran_id, kdv_dahil, iskonto_tipi, iskonto_orani, barkod, adet_gr)
           VALUES (?, 'Varsayılan', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [defFtId, ins.insertId, birimId, carpanVal, fiyat, pbId, kdvOranId, kdvDahil, iskontoTipi, iskontoOrani, barkodVal, adetGr]
        );
        const newProd = { id: ins.insertId, urun_adi: urunAdi, stok_kodu: stokKodu, gorsel_yolu: newGorsel };
        if (codeKey) existingByCode.set(codeKey, newProd);
        existingByName.set(nameKey, newProd);
        priceByProd.set(ins.insertId, [{ id: fIns.insertId, urun_id: ins.insertId, birim_id: birimId, carpan: carpanVal, fiyat }]);
        if (leafCatId) {
          await pdb.query('INSERT IGNORE INTO urun_kategori_iliskisi (urun_id, kategori_id) VALUES (?, ?)', [ins.insertId, leafCatId]);
        }
        added++;
      }
    }

    logIslem(req, {
      modul: 'urun', islem: 'toplu_import',
      ozet: `Excel toplu aktarım: ${added} eklendi, ${updated} güncellendi${savedImages ? `, ${savedImages} görsel` : ''}${skipped ? `, ${skipped} atlandı` : ''}`,
      detay: { added, updated, skipped, savedImages },
    });
    res.json({ ok: true, added, updated, skipped, savedImages, createdUnits, createdBrands, createdCategories, createdKdv });
  } catch (err) {
    console.error('Toplu import hatasi:', err);
    res.status(500).json({ error: err.message || 'Toplu aktarım sırasında hata oluştu.' });
  }
});

// Startup migrations: iskonto_orani + iskonto_tipi (urunler artık fiyatlar tablosunda tutuyor)
['kategoriler', 'markalar'].forEach(tbl => {
  db.query(`ALTER TABLE ${tbl} ADD COLUMN iskonto_orani DECIMAL(10,2) NULL DEFAULT NULL`, (e1) => {
    if (e1 && e1.code !== 'ER_DUP_FIELDNAME') console.warn(`Migration uyarisi (${tbl}.iskonto_orani):`, e1.message);
  });
  db.query(`ALTER TABLE ${tbl} ADD COLUMN iskonto_tipi ENUM('oran','tutar') NULL DEFAULT NULL`, (e2) => {
    if (e2 && e2.code !== 'ER_DUP_FIELDNAME') console.warn(`Migration uyarisi (${tbl}.iskonto_tipi):`, e2.message);
  });
});

['kategoriler', 'markalar'].forEach(tbl => {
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

// Müşteri ekranı: hesabın güncel iskonto ve fiyat listesi bilgisi (şifre ve kişisel bilgi dönmez).
// Yönetici iskontoyu sonradan değiştirirse müşteri yeniden giriş yapmadan görür.
app.get('/api/musteri-durum/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Geçersiz müşteri.' });
  db.query('SELECT iskonto_orani, fiyat_tanimlari_id FROM musteriler WHERE id = ?', [id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!rows || rows.length === 0) return res.status(404).json({ error: 'Müşteri bulunamadı.' });
    res.json({ iskonto_orani: rows[0].iskonto_orani || '0', fiyat_tanimlari_id: rows[0].fiyat_tanimlari_id || null });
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
    logIslem(req, {
      modul: 'musteri', islem: 'ekle', hedefId: result.insertId, hedefAd: ad_soyad.trim(),
      ozet: `Yeni müşteri eklendi: ${ad_soyad.trim()}${iskonto && iskonto !== '0' ? ` (İskonto: %${iskonto})` : ''}`,
    });
    res.json({ id: result.insertId, kayit_tarihi: new Date().toISOString(), ...req.body });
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
  const nextFtId = fiyat_tanimlari_id ? parseInt(fiyat_tanimlari_id, 10) : null;
  db.query('SELECT ad_soyad, vkn_tc, telefon, eposta, iskonto_orani, adres, fiyat_tanimlari_id FROM musteriler WHERE id = ? LIMIT 1', [req.params.id], (_eOld, oldRows) => {
    const oldM = oldRows?.[0];
    const onDone = (err) => {
      if (err) return handleDbErr(err, res);
      const degisimler = [];
      if (oldM) {
        if (String(oldM.ad_soyad || '') !== String(ad_soyad || '')) degisimler.push(`Ad: ${oldM.ad_soyad || '—'} → ${ad_soyad || '—'}`);
        if (String(oldM.iskonto_orani || '0') !== String(iskonto_orani || '0')) degisimler.push(`İskonto: %${oldM.iskonto_orani || 0} → %${iskonto_orani || 0}`);
        if (Number(oldM.fiyat_tanimlari_id || 0) !== Number(nextFtId || 0)) degisimler.push('Fiyat tipi değişti');
        if (String(oldM.telefon || '') !== String(telefon || '')) degisimler.push('Telefon güncellendi');
        if (String(oldM.eposta || '') !== String(eposta || '')) degisimler.push('E-posta güncellendi');
        if (String(oldM.vkn_tc || '') !== String(vkn_tc || '')) degisimler.push('TC/VKN güncellendi');
        if (String(oldM.adres || '') !== String(adres || '')) degisimler.push('Adres güncellendi');
      }
      if (sifre) degisimler.push('Şifre güncellendi');
      if (degisimler.length > 0 || !oldM) {
        logIslem(req, {
          modul: 'musteri', islem: 'guncelle', hedefId: req.params.id, hedefAd: ad_soyad,
          ozet: `Müşteri güncellendi: ${ad_soyad || `#${req.params.id}`}`,
          detay: degisimler.length ? { degisimler } : null,
        });
      }
      res.json({ success: true });
    };
    if (sifre) {
      db.query('UPDATE musteriler SET ad_soyad=?, vkn_tc=?, telefon=?, eposta=?, sifre=?, iskonto_orani=?, adres=?, fiyat_tanimlari_id=? WHERE id=?',
        [ad_soyad, vkn_tc, telefon, eposta, sifre, iskonto_orani, adres, nextFtId, req.params.id], onDone);
    } else {
      db.query('UPDATE musteriler SET ad_soyad=?, vkn_tc=?, telefon=?, eposta=?, iskonto_orani=?, adres=?, fiyat_tanimlari_id=? WHERE id=?',
        [ad_soyad, vkn_tc, telefon, eposta, iskonto_orani, adres, nextFtId, req.params.id], onDone);
    }
  });
});

app.delete('/api/musteriler/:id', (req, res) => {
  db.query('SELECT ad_soyad FROM musteriler WHERE id = ? LIMIT 1', [req.params.id], (_e, rows) => {
    const ad = rows?.[0]?.ad_soyad || `#${req.params.id}`;
    db.query('DELETE FROM musteriler WHERE id = ?', [req.params.id], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      logIslem(req, { modul: 'musteri', islem: 'sil', hedefId: req.params.id, hedefAd: ad, ozet: `Müşteri silindi: ${ad}` });
      res.json({ success: true });
    });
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
    logIslem(req, {
      modul: 'kullanici', islem: 'ekle', hedefId: personelId, hedefAd: ad_soyad.trim(),
      ozet: `Yeni kullanıcı eklendi: ${ad_soyad.trim()} (@${kullanici_adi.trim()})`,
      detay: { yetkiler: yetkiler || [] },
    });
    res.json({ id: personelId, ...req.body });
  });
});

app.put('/api/personeller/:id', (req, res) => {
  const { ad_soyad, kullanici_adi, sifre, yetkiler, eposta } = req.body;
  if (!ad_soyad || !ad_soyad.trim()) return res.status(400).json({ error: 'Ad Soyad zorunludur.' });
  if (!kullanici_adi || !kullanici_adi.trim()) return res.status(400).json({ error: 'Kullanıcı adı zorunludur.' });

  const hasEposta = Object.prototype.hasOwnProperty.call(req.body, 'eposta');
  const sets = ['ad_soyad=?', 'kullanici_adi=?'];
  const params = [ad_soyad, kullanici_adi];
  if (sifre) { sets.push('sifre=?'); params.push(sifre); }
  if (hasEposta) { sets.push('eposta=?'); params.push(eposta || null); }
  params.push(req.params.id);
  const sql = `UPDATE personeller SET ${sets.join(', ')} WHERE id=?`;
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
    logIslem(req, {
      modul: 'kullanici', islem: 'guncelle', hedefId: req.params.id, hedefAd: ad_soyad.trim(),
      ozet: `Kullanıcı güncellendi: ${ad_soyad.trim()} (@${kullanici_adi.trim()})${sifre ? ' · Şifre değişti' : ''}${Array.isArray(yetkiler) ? ` · ${yetkiler.length} sayfa yetkisi` : ''}`,
      detay: Array.isArray(yetkiler) ? { yetkiler } : null,
    });
    res.json({ success: true });
  });
});

app.patch('/api/personeller/:id/profil', (req, res) => {
  const { ad_soyad, eposta } = req.body;
  if (!ad_soyad || !ad_soyad.trim()) return res.status(400).json({ error: 'Ad Soyad zorunludur.' });
  db.query('UPDATE personeller SET ad_soyad=?, eposta=? WHERE id=?',
    [ad_soyad.trim(), eposta ? eposta.trim() : null, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    logIslem(req, { modul: 'kullanici', islem: 'profil', hedefId: req.params.id, hedefAd: ad_soyad.trim(), ozet: `Profil bilgileri güncellendi: ${ad_soyad.trim()}` });
    res.json({ success: true });
  });
});

app.post('/api/personeller/:id/sifre-degistir', (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword) return res.status(400).json({ error: 'Yeni şifre zorunludur.' });
  db.query('SELECT id, ad_soyad FROM personeller WHERE id=? AND sifre=?', [req.params.id, currentPassword], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!rows || rows.length === 0) return res.status(400).json({ error: 'Mevcut şifre yanlış.' });
    db.query('UPDATE personeller SET sifre=? WHERE id=?', [newPassword, req.params.id], (err2) => {
      if (err2) return res.status(500).json({ error: err2.message });
      logIslem(req, { modul: 'oturum', islem: 'sifre_degistir', hedefId: req.params.id, hedefAd: rows[0].ad_soyad, ozet: `${rows[0].ad_soyad || 'Kullanıcı'} şifresini değiştirdi` });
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
  db.query('SELECT ad_soyad, kullanici_adi FROM personeller WHERE id = ? LIMIT 1', [req.params.id], (_e, rows) => {
    const ad = rows?.[0]?.ad_soyad || rows?.[0]?.kullanici_adi || `#${req.params.id}`;
    db.query('DELETE FROM personeller WHERE id = ?', [req.params.id], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      logIslem(req, { modul: 'kullanici', islem: 'sil', hedefId: req.params.id, hedefAd: ad, ozet: `Kullanıcı silindi: ${ad}` });
      res.json({ success: true });
    });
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
      res.cookie(MUSTERI_COOKIE_NAME, jwt.sign({ id: cust[0].id, role: 'customer' }, JWT_ADMIN_SECRET, { expiresIn: '30d' }), {
        ...COOKIE_OPTS,
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });
      return res.json({ user: cust[0], role: 'customer' });
    });
  };

  db.query('SELECT * FROM personeller WHERE kullanici_adi = ? AND sifre = ?', [identity, password], (err, staff) => {
    if (err) return res.status(500).json({ error: err.message });
    if (staff && staff.length > 0) {
      res.clearCookie(MUSTERI_COOKIE_NAME, COOKIE_OPTS);
      const pId = staff[0].id;
      const isAdmin = staff[0].kullanici_adi === 'admin';
      const tokenPayload = { id: pId, kullanici_adi: staff[0].kullanici_adi, ad_soyad: staff[0].ad_soyad, role: isAdmin ? 'admin' : 'staff' };
      const token = jwt.sign(tokenPayload, JWT_ADMIN_SECRET, { expiresIn: '7d' });
      res.cookie(ADMIN_COOKIE_NAME, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      logIslem({ id: pId, name: staff[0].ad_soyad || staff[0].kullanici_adi, role: isAdmin ? 'admin' : 'staff' }, {
        modul: 'oturum', islem: 'giris', hedefId: pId, hedefAd: staff[0].kullanici_adi,
        ozet: `${staff[0].ad_soyad || staff[0].kullanici_adi} (@${staff[0].kullanici_adi}) panele giriş yaptı`,
      });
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

app.get('/api/backup', async (req, res) => {
  const pdb = db.promise();
  const keys = ['para_birimleri', 'kategoriler', 'birim_tanimlari', 'markalar', 'kdv_oranlari', 'fiyat_tanimlari', 'urunler', 'fiyatlar', 'fiyat_gecmisi', 'musteriler', 'personeller', 'personel_yetkileri', 'urun_kategori_iliskisi'];
  const result = {};
  for (const key of keys) {
    try {
      const def = await getBackupTableDef(key);
      const [rows] = await pdb.query(def.sql);
      result[key] = rows;
    } catch {
      result[key] = [];
    }
  }
  res.setHeader('Content-Disposition', `attachment; filename="bostan_yedek_${new Date().toISOString().slice(0, 10)}.json"`);
  res.json({ version: 3, createdAt: new Date().toISOString(), data: result });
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
  birim_tanimlari: {
    sql: 'SELECT id, birim_adi FROM birim_tanimlari',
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
    sql: null,
    fields: null
  },
  urunler: {
    sql: null,
    fields: null
  },
  fiyatlar: {
    // sql/fields: getBackupTableDef() ile şemaya göre dinamik çözülür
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
  birim_tanimlari: 'Birim Tanımları',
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

const DYNAMIC_BACKUP_WANT = {
  fiyat_tanimlari: ['id', 'ad', 'varsayilan', 'baslangic_tarihi', 'bitis_tarihi'],
  urunler: ['id', 'urun_adi', 'gorsel_yolu', 'stok_durumu', 'bilgi_guncelleme_tarihi', 'marka_id', 'stok_kodu', 'stok_miktari', 'aciklama'],
  fiyatlar: [
    'id', 'fiyat_tanimi_id', 'fiyat_adi', 'urun_id', 'birim_id', 'carpan', 'fiyat', 'para_birimi_id',
    'kdv_oran_id', 'kdv_dahil', 'iskonto_tipi', 'iskonto_orani', 'barkod', 'adet_gr'
  ],
};

const backupDefCache = new Map();

const getDynamicBackupDef = async (tableName) => {
  if (backupDefCache.has(tableName)) return backupDefCache.get(tableName);
  const colSet = await getTableColumnSet(db.promise(), tableName);
  const wanted = DYNAMIC_BACKUP_WANT[tableName] || [];
  const fields = wanted.filter((f) => colSet.has(f));
  if (!fields.length) throw new Error(`${tableName} tablosunda yedeklenecek kolon bulunamadı`);
  const def = {
    sql: `SELECT ${fields.map((f) => `\`${f}\``).join(', ')} FROM \`${tableName}\``,
    fields,
  };
  backupDefCache.set(tableName, def);
  return def;
};

const getBackupTableDef = async (key) => {
  if (DYNAMIC_BACKUP_WANT[key]) return getDynamicBackupDef(key);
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
  'TRUNCATE TABLE `birim_tanimlari`',
  'TRUNCATE TABLE `fiyat_tanimlari`',
  'TRUNCATE TABLE `kdv_oranlari`',
  'TRUNCATE TABLE `site_settings`',
  'TRUNCATE TABLE `musteriler`',
  'DELETE FROM `para_birimleri` WHERE id != 1',
  "DELETE FROM `personeller` WHERE `kullanici_adi` != 'admin'"
];

const SQL_BACKUP_INSERT_ORDER = [
  'para_birimleri', 'kategoriler', 'birim_tanimlari', 'markalar', 'kdv_oranlari', 'fiyat_tanimlari',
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
        if (DYNAMIC_BACKUP_WANT[key]) fieldOverrides[key] = def.fields;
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
      logIslem(req, { modul: 'ayar', islem: 'yedek_geri_yukle', ozet: `SQL yedeği geri yüklendi (${executed} komut)` });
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

app.post('/api/restore', async (req, res) => {
  const backup = req.body;
  if (!backup || !backup.data) {
    return res.status(400).json({ error: 'Geçersiz yedek dosyası.' });
  }
  const {
    urunler = [], kategoriler = [], musteriler = [], personeller = [],
    personel_yetkileri = [], markalar = [], kdv_oranlari = [], fiyat_tanimlari = [], fiyatlar = []
  } = backup.data;
  const birim_tanimlari = backup.data.birim_tanimlari || backup.data.birimler || [];
  const para_birimleri = backup.data.para_birimleri || [];
  const urun_kategori_iliskisi = backup.data.urun_kategori_iliskisi || backup.data.urun_kategoriler || [];
  const safePersoneller = (personeller || []).filter((p) => p.kullanici_adi !== 'admin');

  const toMysqlDate = (v) => {
    if (!v) return null;
    if (typeof v === 'string' && v.includes('T')) {
      return v.replace('T', ' ').replace(/\.\d+Z$/, '').replace('Z', '');
    }
    return v;
  };

  const pdb = db.promise();
  const insertRows = async (table, rows, fields) => {
    if (!rows || rows.length === 0) return;
    const placeholders = rows.map(() => `(${fields.map(() => '?').join(',')})`).join(',');
    const values = rows.flatMap((r) => fields.map((f) => {
      const v = r[f] !== undefined ? r[f] : null;
      if (f === 'sifre' && (v === null || v === undefined)) return '';
      return toMysqlDate(v);
    }));
    await pdb.query(`INSERT INTO \`${table}\` (${fields.map((f) => `\`${f}\``).join(',')}) VALUES ${placeholders}`, values);
  };

  try {
    const [imgRows] = await pdb.query('SELECT id, gorsel_yolu FROM urunler');
    const existingImages = {};
    imgRows.forEach((r) => { if (r.gorsel_yolu) existingImages[r.id] = r.gorsel_yolu; });
    const urunlerMerged = urunler.map((u) => ((!u.gorsel_yolu && existingImages[u.id]) ? { ...u, gorsel_yolu: existingImages[u.id] } : u));

    await pdb.query('SET FOREIGN_KEY_CHECKS=0');
    try {
      const deletes = [
        'DELETE FROM urun_kategori_iliskisi',
        'DELETE FROM fiyat_gecmisi',
        'DELETE FROM fiyatlar',
        'DELETE FROM personel_yetkileri',
        'DELETE FROM urunler',
        'DELETE FROM markalar',
        'DELETE FROM kategoriler',
        'DELETE FROM birim_tanimlari',
        'DELETE FROM kdv_oranlari',
        'DELETE FROM fiyat_tanimlari',
        'DELETE FROM musteriler',
        'DELETE FROM para_birimleri WHERE id != 1',
        "DELETE FROM personeller WHERE kullanici_adi != 'admin'",
      ];
      for (const sql of deletes) {
        try { await pdb.query(sql); } catch (e) { console.warn('Delete uyarı:', e.message); }
      }

      await insertRows('para_birimleri', para_birimleri, ['id', 'ad', 'kisa_ad', 'sembol', 'kur_tipi', 'kur', 'kur_turu']);
      await insertRows('kategoriler', kategoriler, ['id', 'kategori_adi', 'ust_kategori_id']);
      await insertRows('birim_tanimlari', birim_tanimlari, ['id', 'birim_adi']);
      await insertRows('markalar', markalar, ['id', 'ad', 'gorsel', 'sira', 'iskonto_orani', 'iskonto_tipi']);
      await insertRows('kdv_oranlari', kdv_oranlari, ['id', 'oran', 'dahil']);
      await insertRows('fiyat_tanimlari', fiyat_tanimlari, ['id', 'ad', 'varsayilan', 'baslangic_tarihi', 'bitis_tarihi']);
      await insertRows('urunler', urunlerMerged, ['id', 'urun_adi', 'gorsel_yolu', 'stok_durumu', 'bilgi_guncelleme_tarihi', 'marka_id', 'stok_kodu', 'stok_miktari', 'aciklama']);
      if (fiyatlar.length > 0) {
        await insertRows('fiyatlar', fiyatlar, ['id', 'fiyat_tanimi_id', 'fiyat_adi', 'urun_id', 'birim_id', 'carpan', 'fiyat', 'para_birimi_id', 'kdv_oran_id', 'kdv_dahil', 'iskonto_tipi', 'iskonto_orani', 'barkod', 'adet_gr']);
      }
      await insertRows('musteriler', musteriler, ['id', 'ad_soyad', 'vkn_tc', 'telefon', 'eposta', 'sifre', 'iskonto_orani', 'adres']);
      await insertRows('personeller', safePersoneller, ['id', 'ad_soyad', 'kullanici_adi', 'sifre']);
      await insertRows('personel_yetkileri', personel_yetkileri, ['personel_id', 'sayfa_adi']);
      await insertRows('urun_kategori_iliskisi', urun_kategori_iliskisi, ['urun_id', 'kategori_id']);
      await getDefaultFiyatTanimiId(pdb);
      logIslem(req, { modul: 'ayar', islem: 'yedek_geri_yukle', ozet: 'JSON yedeği geri yüklendi' });
      res.json({ success: true, message: 'Veriler başarıyla geri yüklendi.' });
    } finally {
      await pdb.query('SET FOREIGN_KEY_CHECKS=1');
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== PARA BİRİMİ ====================

// para_birimleri tablosu runPricingSchemaMigration() içinde sıralı oluşturulur.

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
        logIslem(req, { modul: 'ayar', islem: 'para_birimi_ekle', hedefId: result.insertId, hedefAd: kisaAdNorm, ozet: `Yeni para birimi eklendi: ${ad.trim()} (${kisaAdNorm} · Kur: ${kurDegeri})` });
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
  db.query('SELECT ad, kisa_ad, kur FROM para_birimleri WHERE id = ? LIMIT 1', [req.params.id], (_eOld, oldRows) => {
    const oldPb = oldRows?.[0];
    db.query(
      'UPDATE para_birimleri SET ad=?, kisa_ad=?, sembol=?, kur_tipi=?, kur=?, kur_turu=?, son_guncelleme=NOW() WHERE id=?',
      [ad.trim(), kisa_ad.trim().toUpperCase(), sembol.trim(), kur_tipi || 'manuel', kurDegeri, validKurTuru, req.params.id],
      (err) => {
        if (err) return res.status(500).json({ error: err.message });
        const kurTxt = oldPb && parseFloat(oldPb.kur) !== kurDegeri ? ` (Kur: ${parseFloat(oldPb.kur)} → ${kurDegeri})` : '';
        logIslem(req, { modul: 'ayar', islem: 'para_birimi_guncelle', hedefId: req.params.id, hedefAd: kisa_ad.trim().toUpperCase(), ozet: `Para birimi güncellendi: ${ad.trim()}${kurTxt}` });
        db.query('SELECT * FROM para_birimleri WHERE id = ?', [req.params.id], (e, rows) => {
          res.json(rows ? rows[0] : { success: true });
        });
      }
    );
  });
});

app.delete('/api/para-birimleri/:id', (req, res) => {
  if (req.params.id === '1') return res.status(403).json({ error: 'Varsayılan Türk Lirası silinemez.' });
  db.query('SELECT ad, kisa_ad, kur FROM para_birimleri WHERE id = ?', [req.params.id], (err, rows) => {
    if (err || !rows.length) return res.status(404).json({ error: 'Para birimi bulunamadı.' });
    const pb = rows[0];
    const kur = parseFloat(pb.kur) || 1;
    db.query(
      'UPDATE fiyatlar SET fiyat = ROUND(fiyat * ?, 2), para_birimi_id = 1 WHERE para_birimi_id = ?',
      [kur, req.params.id],
      (err2) => {
        if (err2) return res.status(500).json({ error: err2.message });
        db.query('DELETE FROM para_birimleri WHERE id = ?', [req.params.id], (err3) => {
          if (err3) return res.status(500).json({ error: err3.message });
          logIslem(req, { modul: 'ayar', islem: 'para_birimi_sil', hedefId: req.params.id, hedefAd: pb.kisa_ad, ozet: `Para birimi silindi: ${pb.ad} (${pb.kisa_ad})` });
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
        logIslem(req, { modul: 'ayar', islem: 'kur_guncelle', hedefId: req.params.id, hedefAd: pb.kisa_ad, ozet: `TCMB kuru güncellendi: ${pb.kisa_ad} (${parseFloat(pb.kur)} → ${yeniKur})` });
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

    logIslem(req, { modul: 'ayar', islem: 'gorsel_tasi', ozet: `Görseller veritabanına taşındı (${urunSayisi} ürün, ${markaSayisi} marka)` });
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

    logIslem(req, { modul: 'ayar', islem: 'gorsel_tasi', ozet: `Görseller dosya sistemine taşındı (${urunSayisi} ürün, ${markaSayisi} marka)` });
    res.json({ ok: true, urunSayisi, markaSayisi, hata });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.listen(PORT, () => {
  console.log(` Backend sunucusu port ${PORT} uzerinde calisiyor...`);
});