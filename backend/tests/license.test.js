'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  SETTINGS_KEY,
  createLicenseService,
  normalizeDomain,
  normalizeIp,
  parseFeatures,
  getIstanbulTodayStr,
} = require('../services/licenseService');

function createMockDb(initial = {}) {
  const store = new Map();
  if (initial && Object.keys(initial).length > 0) {
    store.set(SETTINGS_KEY, JSON.stringify(initial));
  }
  return {
    store,
    promise() {
      return {
        async query(sql, params) {
          if (/SELECT\s+`?value`?\s+FROM\s+site_settings/i.test(sql)) {
            const key = params[0];
            const val = store.get(key);
            return [val !== undefined ? [{ value: val }] : []];
          }
          if (/INSERT\s+INTO\s+site_settings/i.test(sql)) {
            const [key, val] = params;
            store.set(key, val);
            return [{ affectedRows: 1 }];
          }
          return [[]];
        },
      };
    },
  };
}

function mockRes(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    async json() {
      return body;
    },
  };
}

function makeBaseLicense(overrides = {}) {
  return {
    lisans_anahtari: 'KEY-1234-ABCD',
    domain: 'b2b.guzelteknoloji.com',
    durum: 'aktif',
    urun_adi: 'Bostan B2B',
    paket_adi: 'Pro',
    baslangic_tarihi: '2026-01-01',
    bitis_tarihi: '2027-12-31',
    suresiz: false,
    kullanici_sayisi: 1,
    ek_kullanici: 0,
    ...overrides,
  };
}

test('normalizeDomain and normalizeIp helpers', () => {
  assert.equal(normalizeDomain('https://WWW.B2B.GuzelTeknoloji.com:8443/path?x=1'), 'b2b.guzelteknoloji.com');
  assert.equal(normalizeDomain('http://localhost:5173/'), 'localhost');
  assert.equal(normalizeIp('::ffff:192.168.1.50'), '192.168.1.50');
  assert.equal(normalizeIp('10.0.0.1, 10.0.0.2'), '10.0.0.1');
});

test('LICENSE_ENABLED defaults based on NODE_ENV and respects explicit override', async () => {
  const devSvc = createLicenseService({ env: { NODE_ENV: 'development' } });
  assert.equal(devSvc.isEnabled(), false);
  const devStatus = await devSvc.getStatus();
  assert.equal(devStatus.enabled, false);
  assert.equal(devStatus.valid, true);
  assert.equal(devStatus.reason, 'DISABLED');

  const prodSvc = createLicenseService({ env: { NODE_ENV: 'production' } });
  assert.equal(prodSvc.isEnabled(), true);

  const prodOff = createLicenseService({ env: { NODE_ENV: 'production', LICENSE_ENABLED: 'false' } });
  assert.equal(prodOff.isEnabled(), false);

  const devOn = createLicenseService({ env: { NODE_ENV: 'development', LICENSE_ENABLED: 'true' } });
  assert.equal(devOn.isEnabled(), true);
});

test('Mod B: OK status and full reason mapping preserving metadata', async () => {
  const baseEnv = {
    LICENSE_ENABLED: 'true',
    LICENSE_API_KEY: 'test-api-key',
    LICENSE_DOMAIN: 'https://www.b2b.guzelteknoloji.com/',
    LICENSE_EXPECTED_KEY: 'KEY-1234-ABCD',
  };
  const musteri = { firma_adi: 'Guzel Test AS' };

  const scenarios = [
    { name: 'OK', lisans: makeBaseLicense(), erisim_var: true, valid: true, reason: 'OK' },
    { name: 'PAUSED', lisans: makeBaseLicense({ durum: 'durduruldu' }), erisim_var: false, valid: false, reason: 'PAUSED' },
    { name: 'SUSPENDED', lisans: makeBaseLicense({ durum: 'askida' }), erisim_var: false, valid: false, reason: 'SUSPENDED' },
    { name: 'CANCELLED (iptal)', lisans: makeBaseLicense({ durum: 'iptal' }), erisim_var: false, valid: false, reason: 'CANCELLED' },
    { name: 'CANCELLED (silindi)', lisans: makeBaseLicense({ durum: 'silindi' }), erisim_var: false, valid: false, reason: 'CANCELLED' },
    { name: 'EXPIRED (status)', lisans: makeBaseLicense({ durum: 'suresi-dolmus' }), erisim_var: false, valid: false, reason: 'EXPIRED' },
    { name: 'EXPIRED (date)', lisans: makeBaseLicense({ bitis_tarihi: '2026-06-01', suresiz: false }), erisim_var: true, valid: false, reason: 'EXPIRED' },
    { name: 'NOT_STARTED', lisans: makeBaseLicense({ baslangic_tarihi: '2026-12-30' }), erisim_var: true, valid: false, reason: 'NOT_STARTED' },
    { name: 'KEY_MISMATCH', lisans: makeBaseLicense({ lisans_anahtari: 'WRONG-KEY' }), erisim_var: true, valid: false, reason: 'KEY_MISMATCH' },
    { name: 'NO_ACTIVE_LICENSE', lisans: null, erisim_var: false, valid: false, reason: 'NO_ACTIVE_LICENSE' },
  ];

  for (const s of scenarios) {
    const svc = createLicenseService({
      db: createMockDb(),
      env: baseEnv,
      nowFn: () => Date.parse('2026-12-19T08:00:00Z'),
      fetchImpl: async () => mockRes(200, {
        basarili: true,
        erisim_var: s.erisim_var,
        veri: { musteri: s.lisans ? musteri : null, lisans: s.lisans },
      }),
    });
    const res = await svc.getStatus();
    assert.equal(res.valid, s.valid, s.name);
    assert.equal(res.reason, s.reason, s.name);
    if (s.lisans) {
      assert.equal(res.companyName, 'Guzel Test AS', s.name);
      assert.equal(res.productName, 'Bostan B2B', s.name);
      assert.equal(res.packageName, 'Pro', s.name);
      assert.equal(res.domain, 'b2b.guzelteknoloji.com', s.name);
    }
  }

  // API_KEY_INVALID on HTTP 401
  const badKeySvc = createLicenseService({
    db: createMockDb(),
    env: baseEnv,
    fetchImpl: async () => mockRes(401, { basarili: false, mesaj: 'Gecersiz API key' }),
  });
  const badRes = await badKeySvc.getStatus();
  assert.equal(badRes.valid, false);
  assert.equal(badRes.reason, 'API_KEY_INVALID');
});

test('Mod A: preserves full JWT without truncation, caches 20h, retries once on 401, templates 5m cache + silent fallback', async () => {
  const fullJwt = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${'a'.repeat(180)}.${'b'.repeat(45)}`;
  assert.ok(fullJwt.length > 240);

  let loginCalls = 0;
  let licenseCalls = 0;
  let templateCalls = 0;
  let seenAuthHeader = null;
  let force401Once = true;
  let failTemplates = false;

  const svc = createLicenseService({
    db: createMockDb(),
    env: {
      LICENSE_ENABLED: 'true',
      LICENSE_AUTH_EMAIL: 'bot@example.com',
      LICENSE_AUTH_PASSWORD: 'secret',
      LICENSE_DOMAIN: 'b2b.guzelteknoloji.com',
      LICENSE_EXPECTED_KEY: 'KEY-1234-ABCD',
      LICENSE_CACHE_TTL_SECONDS: '1',
    },
    fetchImpl: async (url, opts) => {
      if (url.endsWith('/api/yetki/giris')) {
        loginCalls++;
        return mockRes(200, { basarili: true, token: fullJwt });
      }
      if (url.endsWith('/api/lisanslar')) {
        licenseCalls++;
        seenAuthHeader = opts.headers.Authorization;
        if (force401Once && licenseCalls === 2) {
          force401Once = false;
          return mockRes(401, { basarili: false });
        }
        return mockRes(200, {
          basarili: true,
          veri: [makeBaseLicense({ sablon_id: 9 })],
        });
      }
      if (url.endsWith('/api/sablonlar')) {
        templateCalls++;
        if (failTemplates) return mockRes(500, { error: 'boom' });
        return mockRes(200, {
          basarili: true,
          veri: [{ id: 9, ozellikler: [{ kod: 'kullanici_sayisi', deger: { min: 1, max: 5 } }] }],
        });
      }
      throw new Error('Unexpected URL: ' + url);
    },
  });

  const r1 = await svc.getStatus();
  assert.equal(r1.valid, true);
  assert.equal(seenAuthHeader, `Bearer ${fullJwt}`);
  assert.equal(r1.features.maxUsers, 5);
  assert.equal(loginCalls, 1);
  assert.equal(templateCalls, 1);

  // Force refresh hits 401 once, refreshes token once, reuses cached templates
  const r2 = await svc.getStatus({ forceRefresh: true });
  assert.equal(r2.valid, true);
  assert.equal(loginCalls, 2);
  assert.equal(licenseCalls, 3);
  assert.equal(templateCalls, 1); // templates cached for 5 min

  // New instance with failing /api/sablonlar silently returns empty features
  failTemplates = true;
  const svc2 = createLicenseService({
    db: createMockDb(),
    env: {
      LICENSE_ENABLED: 'true',
      LICENSE_AUTH_EMAIL: 'bot@example.com',
      LICENSE_AUTH_PASSWORD: 'secret',
      LICENSE_DOMAIN: 'b2b.guzelteknoloji.com',
      LICENSE_EXPECTED_KEY: 'KEY-1234-ABCD',
    },
    fetchImpl: async (url) => {
      if (url.endsWith('/api/yetki/giris')) return mockRes(200, { basarili: true, token: fullJwt });
      if (url.endsWith('/api/lisanslar')) return mockRes(200, { basarili: true, veri: [makeBaseLicense({ sablon_id: 9 })] });
      if (url.endsWith('/api/sablonlar')) return mockRes(500, {});
      throw new Error('Unexpected URL: ' + url);
    },
  });
  const r3 = await svc2.getStatus();
  assert.equal(r3.valid, true);
  assert.equal(r3.features.maxUsers, null);
});

test('Template features absent: kullanici_sayisi:1 MUST NOT impose 1-user limit', () => {
  const f = parseFeatures(makeBaseLicense({ kullanici_sayisi: 1, ek_kullanici: 0 }), [], Date.parse('2026-12-19T08:00:00Z'));
  assert.equal(f.maxUsers, null);
  assert.equal(f.minUsers, null);
  assert.equal(f.demo.active, false);
  assert.equal(f.security.enabled, false);
});

test('Template features: kullanici_sayisi, demo_suresi, and guvenlik IP/tolerance rules', async () => {
  const nowMs = Date.parse('2026-12-19T08:00:00Z');
  const today = getIstanbulTodayStr(nowMs);
  assert.equal(today, '2026-12-19');

  // 1) kullanici_sayisi with tplMax cap
  const f1 = parseFeatures(
    makeBaseLicense({
      kullanici_sayisi: 3,
      ek_kullanici: 4,
      moduller: { sablon_verileri: { kullanici_sayisi: { min: 1, max: 5 } } },
    }),
    [],
    nowMs
  );
  assert.equal(f1.minUsers, 1);
  assert.equal(f1.maxUsers, 5); // capped at tplMax=5

  // kullanici_sayisi with default 1 falls back to deger.max
  const f2 = parseFeatures(
    makeBaseLicense({
      kullanici_sayisi: 1,
      ek_kullanici: 0,
      ozellikler: [{ kod: 'kullanici_sayisi', deger: { min: 1, max: 10 } }],
    }),
    [],
    nowMs
  );
  assert.equal(f2.maxUsers, 10);

  // 2) demo_suresi
  const fDemo = parseFeatures(
    makeBaseLicense({
      bitis_tarihi: '2026-12-29',
      suresiz: false,
      ozellikler: [{ kod: 'demo_suresi', deger: { gun: 14 } }],
    }),
    [],
    nowMs
  );
  assert.equal(fDemo.demo.active, true);
  assert.equal(fDemo.demo.days, 14);
  assert.equal(fDemo.demo.remainingDays, 10);

  // lisans_tipi contains demo
  const fDemoType = parseFeatures(
    makeBaseLicense({ lisans_tipi: 'demo', bitis_tarihi: '2026-12-22', suresiz: false }),
    [],
    nowMs
  );
  assert.equal(fDemoType.demo.active, true);
  assert.equal(fDemoType.demo.remainingDays, 3);

  // 3) guvenlik IP restriction + ::ffff: + localhost bypass + empty ip fail-safe
  const ipSvc = createLicenseService({
    db: createMockDb(),
    env: {
      LICENSE_ENABLED: 'true',
      LICENSE_API_KEY: 'k',
      LICENSE_DOMAIN: 'b2b.guzelteknoloji.com',
      LICENSE_EXPECTED_KEY: 'KEY-1234-ABCD',
    },
    nowFn: () => nowMs,
    fetchImpl: async () => mockRes(200, {
      basarili: true,
      erisim_var: true,
      veri: {
        musteri: { firma_adi: 'Test' },
        lisans: makeBaseLicense({
          ip_adresi: '1.2.3.4, 5.6.7.8',
          ozellikler: [{ kod: 'guvenlik', deger: { ip_kisitlama: true, online_dogrulama: true, dogrulama_periyot_gun: 0, mac_kontrolu: true, max_cihaz: 3 } }],
        }),
      },
    }),
  });
  const baseStatus = await ipSvc.getStatus();
  assert.equal(baseStatus.valid, true);
  assert.equal(baseStatus.features.security.enabled, true);
  assert.equal(baseStatus.features.security.maxDevices, 3);
  assert.equal(ipSvc.applyIpCheck(baseStatus, '::ffff:1.2.3.4').valid, true);
  assert.equal(ipSvc.applyIpCheck(baseStatus, '127.0.0.1').valid, true);
  assert.equal(ipSvc.applyIpCheck(baseStatus, '::1').valid, true);
  const blocked = ipSvc.applyIpCheck(baseStatus, '9.9.9.9');
  assert.equal(blocked.valid, false);
  assert.equal(blocked.reason, 'IP_NOT_ALLOWED');

  // Empty ip_adresi fail-safe (does not block)
  const emptyIpStatus = {
    ...baseStatus,
    features: {
      ...baseStatus.features,
      security: { ...baseStatus.features.security, allowedIps: [] },
    },
  };
  assert.equal(ipSvc.applyIpCheck(emptyIpStatus, '9.9.9.9').valid, true);
});

test('Cache TTL + in-flight deduplication', async () => {
  let calls = 0;
  let nowMs = Date.parse('2026-12-19T08:00:00Z');
  const svc = createLicenseService({
    db: createMockDb(),
    env: {
      LICENSE_ENABLED: 'true',
      LICENSE_API_KEY: 'k',
      LICENSE_DOMAIN: 'b2b.guzelteknoloji.com',
      LICENSE_EXPECTED_KEY: 'KEY-1234-ABCD',
      LICENSE_CACHE_TTL_SECONDS: '60',
    },
    nowFn: () => nowMs,
    fetchImpl: async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 25));
      return mockRes(200, { basarili: true, erisim_var: true, veri: { lisans: makeBaseLicense() } });
    },
  });

  const [a, b, c] = await Promise.all([svc.getStatus(), svc.getStatus(), svc.getStatus()]);
  assert.equal(calls, 1);
  assert.equal(a.valid && b.valid && c.valid, true);

  // Within TTL: still 1 call
  nowMs += 30_000;
  await svc.getStatus();
  assert.equal(calls, 1);

  // After TTL: 2nd call
  nowMs += 35_000;
  await svc.getStatus();
  assert.equal(calls, 2);
});

test('24h grace period survives restart, respects dynamic dogrulama_periyot_gun, NEVER applies to PAUSED/EXPIRED', async () => {
  let nowMs = Date.parse('2026-12-19T08:00:00Z');
  const db = createMockDb();
  let mode = 'ok';

  const makeSvc = () => createLicenseService({
    db,
    env: {
      LICENSE_ENABLED: 'true',
      LICENSE_API_KEY: 'k',
      LICENSE_DOMAIN: 'b2b.guzelteknoloji.com',
      LICENSE_EXPECTED_KEY: 'KEY-1234-ABCD',
      LICENSE_CACHE_TTL_SECONDS: '1',
      LICENSE_GRACE_HOURS: '24',
    },
    nowFn: () => nowMs,
    fetchImpl: async () => {
      if (mode === 'down') throw new Error('ECONNREFUSED');
      if (mode === 'paused') {
        return mockRes(200, { basarili: true, erisim_var: false, veri: { lisans: makeBaseLicense({ durum: 'durduruldu' }) } });
      }
      return mockRes(200, { basarili: true, erisim_var: true, veri: { lisans: makeBaseLicense() } });
    },
  });

  // First valid check persists to DB
  const s1 = makeSvc();
  const r1 = await s1.getStatus();
  assert.equal(r1.valid, true);
  assert.equal(r1.graceActive, false);

  // Simulate restart + server down within 24h -> graceActive = true
  mode = 'down';
  nowMs += 12 * 3600 * 1000;
  const s2 = makeSvc();
  const r2 = await s2.getStatus();
  assert.equal(r2.valid, true);
  assert.equal(r2.graceActive, true);

  // After 25h -> SERVER_UNREACHABLE
  nowMs += 13 * 3600 * 1000;
  const s3 = makeSvc();
  const r3 = await s3.getStatus();
  assert.equal(r3.valid, false);
  assert.equal(r3.reason, 'SERVER_UNREACHABLE');

  // Explicit PAUSED must NOT use grace even immediately after OK
  nowMs = Date.parse('2026-12-19T08:00:00Z');
  mode = 'ok';
  const s4 = makeSvc();
  assert.equal((await s4.getStatus()).valid, true);
  mode = 'paused';
  const rPaused = await s4.getStatus({ forceRefresh: true });
  assert.equal(rPaused.valid, false);
  assert.equal(rPaused.reason, 'PAUSED');
  assert.equal(rPaused.graceActive, false);

  // Dynamic tolerance: dogrulama_periyot_gun = 0 disables offline grace immediately
  const zeroGraceDb = createMockDb();
  let zeroMode = 'ok';
  const zeroSvc = createLicenseService({
    db: zeroGraceDb,
    env: {
      LICENSE_ENABLED: 'true',
      LICENSE_API_KEY: 'k',
      LICENSE_DOMAIN: 'b2b.guzelteknoloji.com',
      LICENSE_EXPECTED_KEY: 'KEY-1234-ABCD',
      LICENSE_GRACE_HOURS: '24',
    },
    nowFn: () => nowMs,
    fetchImpl: async () => {
      if (zeroMode === 'down') throw new Error('ECONNREFUSED');
      return mockRes(200, {
        basarili: true,
        erisim_var: true,
        veri: {
          lisans: makeBaseLicense({
            ozellikler: [{ kod: 'guvenlik', deger: { online_dogrulama: true, dogrulama_periyot_gun: 0 } }],
          }),
        },
      });
    },
  });
  assert.equal((await zeroSvc.getStatus()).valid, true);
  zeroMode = 'down';
  const rZero = await zeroSvc.getStatus({ forceRefresh: true });
  assert.equal(rZero.valid, false);
  assert.equal(rZero.reason, 'SERVER_UNREACHABLE');
});

test('Activation: rejects bad key, saves valid key, returns 409 when already active', async () => {
  const db = createMockDb();
  const svc = createLicenseService({
    db,
    env: {
      LICENSE_ENABLED: 'true',
      LICENSE_API_KEY: 'k',
      LICENSE_DOMAIN: 'b2b.guzelteknoloji.com',
    },
    fetchImpl: async () => mockRes(200, {
      basarili: true,
      erisim_var: true,
      veri: { lisans: makeBaseLicense({ lisans_anahtari: 'VALID-KEY-999' }) },
    }),
  });

  // Initially NOT_CONFIGURED
  const initial = await svc.getStatus();
  assert.equal(initial.valid, false);
  assert.equal(initial.reason, 'NOT_CONFIGURED');

  // Wrong key -> rejected & not persisted
  const badAct = await svc.activateKey('WRONG-KEY', '127.0.0.1');
  assert.equal(badAct.ok, false);
  assert.equal(badAct.code, 'KEY_MISMATCH');
  assert.equal(db.store.has(SETTINGS_KEY), false);

  // Valid key -> saved & unlocked
  const goodAct = await svc.activateKey('VALID-KEY-999', '127.0.0.1');
  assert.equal(goodAct.ok, true);
  assert.equal(goodAct.status.valid, true);
  assert.equal(JSON.parse(db.store.get(SETTINGS_KEY)).expectedKey, 'VALID-KEY-999');

  // Already active -> 409 LICENSE_ALREADY_ACTIVE
  const dupAct = await svc.activateKey('VALID-KEY-999', '127.0.0.1');
  assert.equal(dupAct.ok, false);
  assert.equal(dupAct.httpStatus, 409);
  assert.equal(dupAct.code, 'LICENSE_ALREADY_ACTIVE');
});

test('Mod B: extracts companyName from alternate musteri/lisans fields', async () => {
  const cases = [
    { veri: { musteri: { ad: 'Güzel Teknoloji' }, lisans: makeBaseLicense() }, expected: 'Güzel Teknoloji' },
    { veri: { musteri: { firma: 'Bostan Gıda' }, lisans: makeBaseLicense() }, expected: 'Bostan Gıda' },
    { veri: { musteri: { isim: 'Kulaksızlar' }, lisans: makeBaseLicense() }, expected: 'Kulaksızlar' },
    { veri: { musteri: 'Düz String Firma', lisans: makeBaseLicense() }, expected: 'Düz String Firma' },
    { veri: { musteri: {}, lisans: makeBaseLicense({ musteri_unvan: 'Örnek A.Ş.' }) }, expected: 'Örnek A.Ş.' },
  ];

  for (const c of cases) {
    const svc = createLicenseService({
      db: createMockDb(),
      env: {
        LICENSE_ENABLED: 'true',
        LICENSE_API_KEY: 'k',
        LICENSE_DOMAIN: 'b2b.guzelteknoloji.com',
        LICENSE_EXPECTED_KEY: 'KEY-1234-ABCD',
      },
      fetchImpl: async () => mockRes(200, { basarili: true, erisim_var: true, veri: c.veri }),
    });
    const status = await svc.getStatus({ forceRefresh: true });
    assert.equal(status.companyName, c.expected);
  }
});
