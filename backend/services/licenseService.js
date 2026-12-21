'use strict';

const SETTINGS_KEY = 'lisans_ayarlari';
const DEFAULT_API_URL = 'https://lic.guzelteknoloji.com/api/erisim/paket-kontrol';
const MOD_A_TOKEN_TTL_MS = 20 * 60 * 60 * 1000; // 20 saat
const TEMPLATES_TTL_MS = 5 * 60 * 1000; // 5 dakika
const PERSIST_VALID_INTERVAL_MS = 15 * 60 * 1000; // 15 dakika
const REQUEST_TIMEOUT_MS = 10 * 1000; // 10 saniye

const REASON_MESSAGES = {
  OK: 'Lisans aktif ve geçerli.',
  DISABLED: 'Lisans doğrulaması kapalı.',
  PAUSED: 'Lisansınız geçici olarak durdurulmuştur.',
  SUSPENDED: 'Lisansınız geçici olarak askıya alınmıştır.',
  CANCELLED: 'Lisansınız iptal edilmiştir.',
  EXPIRED: 'Lisans süreniz dolmuştur.',
  NOT_STARTED: 'Lisans süreniz henüz başlamamıştır.',
  KEY_MISMATCH: 'Girilen lisans anahtarı eşleşmiyor.',
  NO_ACTIVE_LICENSE: 'Bu alan adı için aktif lisans bulunamadı.',
  NOT_CONFIGURED: 'Lisans anahtarı veya bağlantı bilgileri henüz yapılandırılmamıştır.',
  IP_NOT_ALLOWED: 'Bu IP adresinden erişime izin verilmiyor.',
  SERVER_UNREACHABLE: 'Lisans sunucusuna ulaşılamıyor.',
  SERVICE_DISABLED: 'Lisans servisi geçici olarak devre dışıdır.',
  API_KEY_INVALID: 'Lisans sunucusu API anahtarı geçersiz.',
};

function defaultFeatures() {
  return {
    maxUsers: null,
    minUsers: null,
    demo: {
      active: false,
      days: null,
      remainingDays: null,
    },
    security: {
      enabled: false,
      ipRestriction: false,
      allowedIps: [],
      onlineVerification: false,
      verificationPeriodDays: null,
      macCheck: false,
      maxDevices: null,
    },
  };
}

function normalizeDomain(input) {
  if (!input) return '';
  let s = String(input).trim().toLowerCase();
  if (!s) return '';
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  s = s.split('/')[0].split('?')[0].split('#')[0];
  s = s.split(':')[0];
  s = s.replace(/^www\./i, '');
  return s.trim();
}

function firstOrigin(corsOrigin) {
  if (!corsOrigin) return '';
  return String(corsOrigin).split(',')[0].trim();
}

function normalizeIp(ip) {
  if (!ip) return '';
  let s = String(ip).split(',')[0].trim();
  if (s.startsWith('::ffff:')) s = s.slice(7);
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  return s.trim();
}

function parseAllowedIps(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map(normalizeIp).filter(Boolean);
  }
  return String(raw)
    .split(/[\s,;]+/)
    .map(normalizeIp)
    .filter(Boolean);
}

function getIstanbulTodayStr(nowMs = Date.now()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date(nowMs)); // YYYY-MM-DD
}

function toIstanbulDateStr(val) {
  if (!val) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const d = new Date(trimmed);
    if (isNaN(d.getTime())) return null;
    return getIstanbulTodayStr(d.getTime());
  }
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    return getIstanbulTodayStr(val.getTime());
  }
  if (typeof val === 'number') {
    const d = new Date(val);
    if (isNaN(d.getTime())) return null;
    return getIstanbulTodayStr(d.getTime());
  }
  return null;
}

function diffDaysIstanbul(fromDateStr, toDateStr) {
  if (!fromDateStr || !toDateStr) return null;
  const [fy, fm, fd] = fromDateStr.split('-').map(Number);
  const [ty, tm, td] = toDateStr.split('-').map(Number);
  const fUtc = Date.UTC(fy, fm - 1, fd);
  const tUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((tUtc - fUtc) / (24 * 60 * 60 * 1000));
}

function posIntOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

function nonNegIntOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}

function tryParseJson(val) {
  if (typeof val !== 'string') return val;
  const trimmed = val.trim();
  if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) return val;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function extractFeatureMapFromSource(src, map) {
  const parsed = tryParseJson(src);
  if (!parsed || typeof parsed !== 'object') return;

  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const key = String(item.kod || item.anahtar || item.slug || item.tip || item.ad || '').trim().toLowerCase();
      if (!key) continue;
      const val = tryParseJson(item.deger !== undefined ? item.deger : item.value);
      if (!map.has(key)) {
        map.set(key, val && typeof val === 'object' ? val : (val !== undefined ? val : {}));
      } else if (val && typeof val === 'object' && typeof map.get(key) === 'object') {
        map.set(key, { ...map.get(key), ...val });
      }
    }
    return;
  }

  for (const [rawKey, rawVal] of Object.entries(parsed)) {
    const key = String(rawKey).trim().toLowerCase();
    if (!key) continue;
    const val = tryParseJson(rawVal);
    const unwrapped = (val && typeof val === 'object' && !Array.isArray(val) && 'deger' in val)
      ? tryParseJson(val.deger)
      : val;
    if (!map.has(key)) {
      map.set(key, unwrapped && typeof unwrapped === 'object' ? unwrapped : (unwrapped !== undefined ? unwrapped : {}));
    } else if (unwrapped && typeof unwrapped === 'object' && typeof map.get(key) === 'object') {
      map.set(key, { ...map.get(key), ...unwrapped });
    }
  }
}

function parseFeatures(lisans, sablonlar = [], nowMs = Date.now()) {
  const features = defaultFeatures();
  if (!lisans || typeof lisans !== 'object') return features;

  const featureMap = new Map();

  // 1) lisans.ozellikler
  if (lisans.ozellikler) {
    extractFeatureMapFromSource(lisans.ozellikler, featureMap);
  }
  // 2) lisans.moduller.sablon_verileri
  const moduller = tryParseJson(lisans.moduller);
  if (moduller && typeof moduller === 'object' && moduller.sablon_verileri) {
    extractFeatureMapFromSource(moduller.sablon_verileri, featureMap);
  }
  // 3) Mod A /api/sablonlar eşleşen şablon
  if (Array.isArray(sablonlar) && sablonlar.length > 0 && lisans.sablon_id != null) {
    const tpl = sablonlar.find((s) => s && String(s.id) === String(lisans.sablon_id));
    if (tpl) {
      if (tpl.ozellikler) extractFeatureMapFromSource(tpl.ozellikler, featureMap);
      if (tpl.sablon_verileri) extractFeatureMapFromSource(tpl.sablon_verileri, featureMap);
      if (tpl.veriler) extractFeatureMapFromSource(tpl.veriler, featureMap);
    }
  }

  // a) kullanici_sayisi
  if (featureMap.has('kullanici_sayisi')) {
    const cfg = featureMap.get('kullanici_sayisi') || {};
    const minUsers = posIntOrNull(cfg.min);
    const tplMax = posIntOrNull(cfg.max);
    const licUsers = posIntOrNull(lisans.kullanici_sayisi) || 0;
    const licExtra = nonNegIntOrNull(lisans.ek_kullanici) || 0;

    let maxUsers = null;
    if (licUsers > 1 || licExtra > 0) {
      const total = licUsers + licExtra;
      maxUsers = tplMax !== null ? Math.min(total, tplMax) : total;
    } else {
      maxUsers = tplMax;
    }
    features.minUsers = minUsers;
    features.maxUsers = maxUsers;
  }

  // b) demo_suresi
  const unlimited = Boolean(lisans.suresiz);
  const lisansTipStr = `${lisans.lisans_tipi || ''} ${lisans.lisans_tipi_adi || ''}`;
  const isDemoType = /demo/i.test(lisansTipStr);
  const hasDemoFeature = featureMap.has('demo_suresi');

  if ((hasDemoFeature && !unlimited) || isDemoType) {
    const cfg = hasDemoFeature ? (featureMap.get('demo_suresi') || {}) : {};
    const todayStr = getIstanbulTodayStr(nowMs);
    const expiresDateStr = toIstanbulDateStr(lisans.bitis_tarihi || lisans.expiresAt);
    features.demo = {
      active: true,
      days: posIntOrNull(cfg.gun),
      remainingDays: expiresDateStr ? Math.max(0, diffDaysIstanbul(todayStr, expiresDateStr)) : null,
    };
  }

  // c) guvenlik
  if (featureMap.has('guvenlik')) {
    const cfg = featureMap.get('guvenlik') || {};
    const rawPeriod = cfg.dogrulama_periyot_gun;
    const hasPeriod = rawPeriod !== null && rawPeriod !== undefined && rawPeriod !== '' && Number.isFinite(Number(rawPeriod)) && Number(rawPeriod) >= 0;
    features.security = {
      enabled: true,
      ipRestriction: Boolean(cfg.ip_kisitlama),
      allowedIps: parseAllowedIps(lisans.ip_adresi),
      onlineVerification: Boolean(cfg.online_dogrulama),
      verificationPeriodDays: hasPeriod ? Number(rawPeriod) : null,
      macCheck: Boolean(cfg.mac_kontrolu),
      maxDevices: posIntOrNull(cfg.max_cihaz),
    };
  }

  return features;
}

function pickText(...vals) {
  for (const v of vals) {
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

function buildMetadata(lisans, musteri, fallbackDomain) {
  return {
    companyName: pickText(
      typeof musteri === 'string' ? musteri : null,
      musteri?.firma_adi,
      musteri?.firma,
      musteri?.sirket_adi,
      musteri?.sirket,
      musteri?.unvan,
      musteri?.ad_soyad,
      musteri?.ad,
      musteri?.isim,
      musteri?.name,
      musteri?.companyName,
      lisans?.firma_adi,
      lisans?.firma,
      lisans?.sirket_adi,
      lisans?.musteri_adi,
      lisans?.musteri_unvan,
      lisans?.unvan,
      lisans?.ad_soyad,
      typeof lisans?.musteri === 'string' ? lisans.musteri : null
    ),
    productName: pickText(lisans?.urun_adi),
    packageName: pickText(lisans?.paket_adi),
    domain: lisans?.domain ? normalizeDomain(lisans.domain) : (fallbackDomain || null),
    startsAt: lisans?.baslangic_tarihi || null,
    expiresAt: lisans?.bitis_tarihi || null,
    unlimited: Boolean(lisans?.suresiz),
  };
}

function metadataFromStatus(status) {
  if (!status) return {};
  return {
    companyName: status.companyName || null,
    productName: status.productName || null,
    packageName: status.packageName || null,
    domain: status.domain || null,
    startsAt: status.startsAt || null,
    expiresAt: status.expiresAt || null,
    unlimited: Boolean(status.unlimited),
  };
}

function createUnreachableError(message, code = 'SERVER_UNREACHABLE') {
  const err = new Error(message || REASON_MESSAGES.SERVER_UNREACHABLE);
  err.licenseErrorCode = code;
  return err;
}

function createLicenseService({
  db = null,
  env = process.env,
  fetchImpl = globalThis.fetch,
  nowFn = () => Date.now(),
} = {}) {
  let cachedStatus = null;
  let cachedAtMs = 0;
  let inFlightPromise = null;

  let modAToken = null;
  let modATokenAtMs = 0;

  let templatesCache = null;
  let templatesCacheAtMs = 0;

  let ramLastValidAtMs = 0;
  let ramLastValidStatus = null;
  let lastDbPersistAtMs = 0;

  function isEnabled() {
    const raw = env.LICENSE_ENABLED;
    if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
      const s = String(raw).trim().toLowerCase();
      if (s === 'true' || s === '1') return true;
      if (s === 'false' || s === '0') return false;
    }
    return String(env.NODE_ENV || '').trim().toLowerCase() === 'production';
  }

  function getConfig() {
    const apiUrl = String(env.LICENSE_API_URL || DEFAULT_API_URL).trim() || DEFAULT_API_URL;
    let licBaseUrl = 'https://lic.guzelteknoloji.com';
    try {
      licBaseUrl = new URL(apiUrl).origin;
    } catch {
      // keep default origin
    }
    const apiKey = String(env.LICENSE_API_KEY || '').trim();
    const authEmail = String(env.LICENSE_AUTH_EMAIL || '').trim();
    const authPassword = String(env.LICENSE_AUTH_PASSWORD || '');
    const domain = normalizeDomain(
      env.LICENSE_DOMAIN ||
      env.FRONTEND_URL ||
      firstOrigin(env.CORS_ORIGIN) ||
      env.BOSTAN_DOMAIN ||
      ''
    );
    const productId = String(env.LICENSE_PRODUCT_ID || '').trim();
    const packageId = String(env.LICENSE_PACKAGE_ID || '').trim();
    const envExpectedKey = String(env.LICENSE_EXPECTED_KEY || '').trim();
    const cacheTtlSec = parseInt(env.LICENSE_CACHE_TTL_SECONDS, 10);
    const cacheTtlMs = (Number.isFinite(cacheTtlSec) && cacheTtlSec > 0 ? cacheTtlSec : 60) * 1000;
    const graceRaw = env.LICENSE_GRACE_HOURS;
    const parsedGrace = graceRaw !== undefined && graceRaw !== null && String(graceRaw).trim() !== ''
      ? parseFloat(String(graceRaw))
      : NaN;
    const defaultGraceHours = Number.isFinite(parsedGrace) && parsedGrace >= 0 ? parsedGrace : 24;

    return {
      apiUrl,
      licBaseUrl,
      apiKey,
      authEmail,
      authPassword,
      domain,
      productId,
      packageId,
      envExpectedKey,
      cacheTtlMs,
      defaultGraceHours,
    };
  }

  async function loadPersisted() {
    if (!db) return {};
    try {
      const pdb = typeof db.promise === 'function' ? db.promise() : db;
      const [rows] = await pdb.query(
        'SELECT `value` FROM site_settings WHERE `key` = ? LIMIT 1',
        [SETTINGS_KEY]
      );
      if (!rows || rows.length === 0 || !rows[0].value) return {};
      const parsed = JSON.parse(rows[0].value);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch {
      return {};
    }
  }

  async function savePersisted(patch) {
    if (!db) return;
    try {
      const current = await loadPersisted();
      const merged = { ...current, ...patch };
      const json = JSON.stringify(merged);
      const pdb = typeof db.promise === 'function' ? db.promise() : db;
      await pdb.query(
        'INSERT INTO site_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
        [SETTINGS_KEY, json]
      );
    } catch (err) {
      console.warn('Lisans ayarı DB kayıt hatası:', err.message);
    }
  }

  async function getExpectedKey() {
    const persisted = await loadPersisted();
    if (persisted.expectedKey && String(persisted.expectedKey).trim()) {
      return String(persisted.expectedKey).trim();
    }
    return getConfig().envExpectedKey;
  }

  async function fetchWithTimeout(url, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetchImpl(url, { ...options, signal: controller.signal });
    } catch (err) {
      throw createUnreachableError(err?.message || REASON_MESSAGES.SERVER_UNREACHABLE, 'SERVER_UNREACHABLE');
    } finally {
      clearTimeout(timer);
    }
  }

  function evaluateLicenseRecord(lisans, musteri, expectedKey, cfg, sablonlar, explicitAccessDenied) {
    const nowMs = nowFn();
    const meta = buildMetadata(lisans, musteri, cfg.domain);
    const features = parseFeatures(lisans, sablonlar, nowMs);
    const checkedAt = new Date(nowMs).toISOString();

    if (!lisans) {
      const reason = expectedKey ? 'NO_ACTIVE_LICENSE' : 'NOT_CONFIGURED';
      return {
        enabled: true,
        valid: false,
        reason,
        message: REASON_MESSAGES[reason],
        ...meta,
        checkedAt,
        graceActive: false,
        features,
      };
    }

    const durum = String(lisans.durum || '').trim().toLowerCase();
    const todayStr = getIstanbulTodayStr(nowMs);
    const startsStr = toIstanbulDateStr(lisans.baslangic_tarihi);
    const expiresStr = toIstanbulDateStr(lisans.bitis_tarihi);
    const unlimited = Boolean(lisans.suresiz);

    const makeResult = (valid, reason) => ({
      enabled: true,
      valid,
      reason,
      message: REASON_MESSAGES[reason],
      ...meta,
      checkedAt,
      graceActive: false,
      features,
    });

    if (durum === 'durduruldu') return makeResult(false, 'PAUSED');
    if (durum === 'askida' || durum === 'askıya-alındı' || durum === 'askiya-alindi') return makeResult(false, 'SUSPENDED');
    if (durum === 'iptal' || durum === 'silindi') return makeResult(false, 'CANCELLED');
    if (durum === 'suresi-dolmus' || (!unlimited && expiresStr && expiresStr < todayStr)) {
      return makeResult(false, 'EXPIRED');
    }
    if (startsStr && startsStr > todayStr) {
      return makeResult(false, 'NOT_STARTED');
    }
    if (!expectedKey) {
      return makeResult(false, 'NOT_CONFIGURED');
    }
    if (String(lisans.lisans_anahtari || '').trim() !== String(expectedKey).trim()) {
      return makeResult(false, 'KEY_MISMATCH');
    }
    if (explicitAccessDenied) {
      return makeResult(false, 'NO_ACTIVE_LICENSE');
    }
    return makeResult(true, 'OK');
  }

  async function callModB(cfg, expectedKey) {
    const body = { domain: cfg.domain };
    if (cfg.productId) body.urun_id = isNaN(Number(cfg.productId)) ? cfg.productId : Number(cfg.productId);
    if (cfg.packageId) body.paket_id = isNaN(Number(cfg.packageId)) ? cfg.packageId : Number(cfg.packageId);

    const res = await fetchWithTimeout(cfg.apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey,
      },
      body: JSON.stringify(body),
    });

    if (res.status === 401 || res.status === 403) {
      return {
        enabled: true,
        valid: false,
        reason: 'API_KEY_INVALID',
        message: REASON_MESSAGES.API_KEY_INVALID,
        domain: cfg.domain || null,
        checkedAt: new Date(nowFn()).toISOString(),
        graceActive: false,
        features: defaultFeatures(),
      };
    }

    let data = null;
    try {
      data = await res.json();
    } catch {
      if (res.status >= 500) {
        throw createUnreachableError(`HTTP ${res.status}`, 'SERVER_UNREACHABLE');
      }
      data = {};
    }

    if (res.status === 503) {
      const msg = String(data?.mesaj || data?.message || data?.error || '').toLowerCase();
      if (msg.includes('devre') || msg.includes('disabled') || data?.servis_kapali) {
        return {
          enabled: true,
          valid: false,
          reason: 'SERVICE_DISABLED',
          message: REASON_MESSAGES.SERVICE_DISABLED,
          domain: cfg.domain || null,
          checkedAt: new Date(nowFn()).toISOString(),
          graceActive: false,
          features: defaultFeatures(),
        };
      }
      throw createUnreachableError('HTTP 503', 'SERVER_UNREACHABLE');
    }

    if (res.status >= 500) {
      throw createUnreachableError(`HTTP ${res.status}`, 'SERVER_UNREACHABLE');
    }

    if (data && data.basarili === false) {
      const msg = String(data.mesaj || data.message || data.error || '').toLowerCase();
      if (msg.includes('api key') || msg.includes('api anahtar') || msg.includes('x-api-key')) {
        return {
          enabled: true,
          valid: false,
          reason: 'API_KEY_INVALID',
          message: REASON_MESSAGES.API_KEY_INVALID,
          domain: cfg.domain || null,
          checkedAt: new Date(nowFn()).toISOString(),
          graceActive: false,
          features: defaultFeatures(),
        };
      }
    }

    const veri = data?.veri || {};
    const lisans = veri.lisans || null;
    const musteri = veri.musteri || null;
    const explicitDenied = data?.erisim_var === false;
    return evaluateLicenseRecord(lisans, musteri, expectedKey, cfg, [], explicitDenied);
  }

  async function getModAToken(cfg, forceLogin = false) {
    const nowMs = nowFn();
    if (!forceLogin && modAToken && (nowMs - modATokenAtMs) < MOD_A_TOKEN_TTL_MS) {
      return modAToken;
    }

    const res = await fetchWithTimeout(`${cfg.licBaseUrl}/api/yetki/giris`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eposta: cfg.authEmail,
        sifre: cfg.authPassword,
      }),
    });

    if (res.status === 401 || res.status === 403) {
      const err = new Error(REASON_MESSAGES.API_KEY_INVALID);
      err.licenseAuthInvalid = true;
      throw err;
    }
    if (res.status >= 500) {
      throw createUnreachableError(`HTTP ${res.status}`, 'SERVER_UNREACHABLE');
    }
    const data = await res.json();
    if (!data?.basarili || !data?.token) {
      const err = new Error(REASON_MESSAGES.API_KEY_INVALID);
      err.licenseAuthInvalid = true;
      throw err;
    }
    // JWT token asla slice/truncate edilmez
    modAToken = String(data.token);
    modATokenAtMs = nowMs;
    return modAToken;
  }

  async function fetchModATemplates(cfg, token) {
    const nowMs = nowFn();
    if (templatesCache && (nowMs - templatesCacheAtMs) < TEMPLATES_TTL_MS) {
      return templatesCache;
    }
    try {
      const res = await fetchWithTimeout(`${cfg.licBaseUrl}/api/sablonlar`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return [];
      const data = await res.json();
      const list = Array.isArray(data?.veri) ? data.veri : (Array.isArray(data) ? data : []);
      templatesCache = list;
      templatesCacheAtMs = nowMs;
      return list;
    } catch {
      return [];
    }
  }

  async function callModA(cfg, expectedKey) {
    let token;
    try {
      token = await getModAToken(cfg, false);
    } catch (err) {
      if (err.licenseAuthInvalid) {
        return {
          enabled: true,
          valid: false,
          reason: 'API_KEY_INVALID',
          message: REASON_MESSAGES.API_KEY_INVALID,
          domain: cfg.domain || null,
          checkedAt: new Date(nowFn()).toISOString(),
          graceActive: false,
          features: defaultFeatures(),
        };
      }
      throw err;
    }

    let res = await fetchWithTimeout(`${cfg.licBaseUrl}/api/lisanslar`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.status === 401) {
      // 401 alırsa 1 kez yenile
      try {
        token = await getModAToken(cfg, true);
      } catch (err) {
        if (err.licenseAuthInvalid) {
          return {
            enabled: true,
            valid: false,
            reason: 'API_KEY_INVALID',
            message: REASON_MESSAGES.API_KEY_INVALID,
            domain: cfg.domain || null,
            checkedAt: new Date(nowFn()).toISOString(),
            graceActive: false,
            features: defaultFeatures(),
          };
        }
        throw err;
      }
      res = await fetchWithTimeout(`${cfg.licBaseUrl}/api/lisanslar`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401 || res.status === 403) {
        return {
          enabled: true,
          valid: false,
          reason: 'API_KEY_INVALID',
          message: REASON_MESSAGES.API_KEY_INVALID,
          domain: cfg.domain || null,
          checkedAt: new Date(nowFn()).toISOString(),
          graceActive: false,
          features: defaultFeatures(),
        };
      }
    }

    if (res.status >= 500) {
      throw createUnreachableError(`HTTP ${res.status}`, 'SERVER_UNREACHABLE');
    }

    const data = await res.json();
    const list = Array.isArray(data?.veri) ? data.veri : [];
    const targetDomain = cfg.domain;

    const candidates = list.filter((l) => {
      if (!l || typeof l !== 'object') return false;
      if (targetDomain && normalizeDomain(l.domain) !== targetDomain) return false;
      if (cfg.productId && l.urun_id != null && String(l.urun_id) !== cfg.productId) return false;
      if (cfg.packageId && l.paket_id != null && String(l.paket_id) !== cfg.packageId) return false;
      return true;
    });

    let matched = null;
    if (candidates.length > 0) {
      if (expectedKey) {
        matched = candidates.find((c) => String(c.lisans_anahtari || '').trim() === expectedKey.trim()) || null;
      }
      if (!matched) {
        matched = candidates.find((c) => String(c.durum || '').trim().toLowerCase() === 'aktif') || candidates[0];
      }
    }

    let sablonlar = [];
    if (matched && matched.sablon_id != null) {
      sablonlar = await fetchModATemplates(cfg, token);
    }

    const musteri = matched?.musteri || (matched?.firma_adi ? { firma_adi: matched.firma_adi } : null);
    return evaluateLicenseRecord(matched, musteri, expectedKey, cfg, sablonlar, false);
  }

  async function verifyKeyAgainstLic(expectedKey) {
    const cfg = getConfig();
    if (cfg.apiKey) {
      return callModB(cfg, expectedKey);
    }
    if (cfg.authEmail && cfg.authPassword) {
      return callModA(cfg, expectedKey);
    }
    return {
      enabled: true,
      valid: false,
      reason: 'NOT_CONFIGURED',
      message: REASON_MESSAGES.NOT_CONFIGURED,
      domain: cfg.domain || null,
      checkedAt: new Date(nowFn()).toISOString(),
      graceActive: false,
      features: defaultFeatures(),
    };
  }

  function toSafeStatus(status) {
    if (!status) return null;
    return {
      enabled: Boolean(status.enabled),
      valid: Boolean(status.valid),
      reason: status.reason || 'NOT_CONFIGURED',
      message: status.message || '',
      companyName: status.companyName || null,
      productName: status.productName || null,
      packageName: status.packageName || null,
      domain: status.domain || null,
      startsAt: status.startsAt || null,
      expiresAt: status.expiresAt || null,
      unlimited: Boolean(status.unlimited),
      checkedAt: status.checkedAt || new Date(nowFn()).toISOString(),
      graceActive: Boolean(status.graceActive),
      features: status.features || defaultFeatures(),
    };
  }

  function computeGraceHours(status, defaultGraceHours) {
    const sec = status?.features?.security;
    if (sec && sec.enabled && sec.onlineVerification && sec.verificationPeriodDays !== null && sec.verificationPeriodDays !== undefined) {
      return sec.verificationPeriodDays * 24;
    }
    return defaultGraceHours;
  }

  async function handleUnreachable(cfg) {
    const nowMs = nowFn();
    let lastAt = ramLastValidAtMs;
    let lastStatus = ramLastValidStatus;

    if (!lastAt || !lastStatus) {
      const persisted = await loadPersisted();
      if (persisted.lastValidAtMs && persisted.lastValidStatus) {
        lastAt = Number(persisted.lastValidAtMs) || 0;
        lastStatus = persisted.lastValidStatus;
        ramLastValidAtMs = lastAt;
        ramLastValidStatus = lastStatus;
      }
    }

    const graceHours = computeGraceHours(lastStatus, cfg.defaultGraceHours);
    const graceMs = graceHours * 60 * 60 * 1000;

    if (lastAt > 0 && lastStatus && graceMs > 0 && (nowMs - lastAt) < graceMs) {
      return toSafeStatus({
        ...lastStatus,
        enabled: true,
        valid: true,
        reason: 'OK',
        message: REASON_MESSAGES.OK,
        graceActive: true,
        checkedAt: new Date(nowMs).toISOString(),
      });
    }

    return toSafeStatus({
      enabled: true,
      valid: false,
      reason: 'SERVER_UNREACHABLE',
      message: REASON_MESSAGES.SERVER_UNREACHABLE,
      ...metadataFromStatus(lastStatus),
      domain: lastStatus?.domain || cfg.domain || null,
      checkedAt: new Date(nowMs).toISOString(),
      graceActive: false,
      features: lastStatus?.features || defaultFeatures(),
    });
  }

  async function getStatus({ forceRefresh = false, overrideKey } = {}) {
    const cfg = getConfig();
    const enabled = isEnabled();
    const nowMs = nowFn();

    if (!enabled && overrideKey === undefined) {
      return {
        enabled: false,
        valid: true,
        reason: 'DISABLED',
        message: REASON_MESSAGES.DISABLED,
        companyName: null,
        productName: null,
        packageName: null,
        domain: cfg.domain || null,
        startsAt: null,
        expiresAt: null,
        unlimited: false,
        checkedAt: new Date(nowMs).toISOString(),
        graceActive: false,
        features: defaultFeatures(),
      };
    }

    if (overrideKey !== undefined) {
      try {
        const verified = await verifyKeyAgainstLic(String(overrideKey || '').trim());
        return toSafeStatus(verified);
      } catch (err) {
        return {
          enabled: true,
          valid: false,
          reason: err.licenseErrorCode || 'SERVER_UNREACHABLE',
          message: REASON_MESSAGES[err.licenseErrorCode || 'SERVER_UNREACHABLE'] || REASON_MESSAGES.SERVER_UNREACHABLE,
          domain: cfg.domain || null,
          checkedAt: new Date(nowFn()).toISOString(),
          graceActive: false,
          features: defaultFeatures(),
        };
      }
    }

    if (!forceRefresh && cachedStatus && (nowMs - cachedAtMs) < cfg.cacheTtlMs) {
      return cachedStatus;
    }

    if (inFlightPromise) {
      return inFlightPromise;
    }

    inFlightPromise = (async () => {
      try {
        const expectedKey = await getExpectedKey();
        let status;
        try {
          status = toSafeStatus(await verifyKeyAgainstLic(expectedKey));
        } catch {
          status = await handleUnreachable(cfg);
        }

        const ts = nowFn();
        cachedStatus = status;
        cachedAtMs = ts;

        if (status.valid && !status.graceActive) {
          ramLastValidAtMs = ts;
          ramLastValidStatus = status;
          if ((ts - lastDbPersistAtMs) >= PERSIST_VALID_INTERVAL_MS) {
            lastDbPersistAtMs = ts;
            await savePersisted({ lastValidAtMs: ts, lastValidStatus: status });
          }
        }

        return status;
      } finally {
        inFlightPromise = null;
      }
    })();

    return inFlightPromise;
  }

  function applyIpCheck(status, rawReqIp) {
    if (!status || !status.enabled || !status.valid) return status;
    const sec = status.features?.security;
    if (!sec || !sec.enabled || !sec.ipRestriction) return status;
    if (!Array.isArray(sec.allowedIps) || sec.allowedIps.length === 0) {
      // Fail-safe: ip_adresi boşsa engelleme
      return status;
    }
    const ip = normalizeIp(rawReqIp);
    if (ip === '127.0.0.1' || ip === '::1') return status;
    if (!sec.allowedIps.includes(ip)) {
      return {
        ...status,
        valid: false,
        reason: 'IP_NOT_ALLOWED',
        message: REASON_MESSAGES.IP_NOT_ALLOWED,
      };
    }
    return status;
  }

  async function activateKey(rawKey, rawReqIp) {
    const key = String(rawKey || '').trim();
    if (!key) {
      return { httpStatus: 400, ok: false, code: 'KEY_MISMATCH', message: 'Lisans anahtarı zorunludur.' };
    }

    const current = await getStatus({ forceRefresh: false });
    if (current.enabled && current.valid) {
      return {
        httpStatus: 409,
        ok: false,
        code: 'LICENSE_ALREADY_ACTIVE',
        message: 'Lisans zaten aktif.',
        status: current,
      };
    }

    const verifiedRaw = await getStatus({ overrideKey: key });
    const verified = applyIpCheck(verifiedRaw, rawReqIp);
    if (!verified.valid) {
      return {
        httpStatus: verified.reason === 'IP_NOT_ALLOWED' ? 403 : 400,
        ok: false,
        code: verified.reason,
        message: verified.message,
        status: verified,
      };
    }

    const ts = nowFn();
    const safe = toSafeStatus({ ...verified, enabled: isEnabled() });
    ramLastValidAtMs = ts;
    ramLastValidStatus = safe;
    lastDbPersistAtMs = ts;
    cachedStatus = safe;
    cachedAtMs = ts;
    await savePersisted({ expectedKey: key, lastValidAtMs: ts, lastValidStatus: safe });

    return { httpStatus: 200, ok: true, status: safe };
  }

  async function updateAdminKey(rawKey, rawReqIp) {
    const key = String(rawKey || '').trim();
    if (!key) {
      return { httpStatus: 400, ok: false, code: 'KEY_MISMATCH', message: 'Lisans anahtarı zorunludur.' };
    }

    const verifiedRaw = await getStatus({ overrideKey: key });
    const verified = applyIpCheck(verifiedRaw, rawReqIp);
    if (!verified.valid) {
      return {
        httpStatus: verified.reason === 'IP_NOT_ALLOWED' ? 403 : 400,
        ok: false,
        code: verified.reason,
        message: verified.message,
        status: verified,
      };
    }

    const ts = nowFn();
    const safe = toSafeStatus({ ...verified, enabled: isEnabled() });
    ramLastValidAtMs = ts;
    ramLastValidStatus = safe;
    lastDbPersistAtMs = ts;
    cachedStatus = safe;
    cachedAtMs = ts;
    await savePersisted({ expectedKey: key, lastValidAtMs: ts, lastValidStatus: safe });

    return {
      httpStatus: 200,
      ok: true,
      fields: { expectedKey: key },
      status: safe,
    };
  }

  async function getAdminInfo(rawReqIp) {
    const expectedKey = await getExpectedKey();
    const rawStatus = await getStatus({ forceRefresh: false });
    const status = applyIpCheck(rawStatus, rawReqIp);
    return {
      fields: { expectedKey },
      status,
    };
  }

  function clearCache() {
    cachedStatus = null;
    cachedAtMs = 0;
  }

  return {
    isEnabled,
    getConfig,
    getExpectedKey,
    getStatus,
    applyIpCheck,
    activateKey,
    updateAdminKey,
    getAdminInfo,
    clearCache,
  };
}

module.exports = {
  SETTINGS_KEY,
  REASON_MESSAGES,
  defaultFeatures,
  normalizeDomain,
  normalizeIp,
  parseAllowedIps,
  getIstanbulTodayStr,
  toIstanbulDateStr,
  diffDaysIstanbul,
  parseFeatures,
  createLicenseService,
};
