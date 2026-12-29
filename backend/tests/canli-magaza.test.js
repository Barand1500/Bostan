import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createCanliMagaza } = require('../services/canliMagaza.js');

/* ---------- Sahte istek, yanıt ve zamanlayıcılar ---------- */
function fakeRes() {
  return {
    code: 200, body: null, writes: [], ended: false,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    set() { return this; },
    end() { this.ended = true; return this; },
    writeHead(c) { this.code = c; },
    write(s) { this.writes.push(s); return true; },
  };
}
function fakeReq({ mid = null, query = {}, body = {} } = {}) {
  const on = {};
  return { mid, query, body, on(ev, fn) { on[ev] = fn; }, close() { on.close?.(); } };
}
/** Akıştaki olaylar: [{ olay, veri }] */
function events(res, name) {
  const out = [];
  for (const w of res.writes) {
    const m = /^event: (\w+)\ndata: (.*)\n\n$/s.exec(w);
    if (m && (!name || m[1] === name)) out.push({ olay: m[1], veri: JSON.parse(m[2]) });
  }
  return out;
}
function setup({ adlar = { 1: 'KULAKSIZLAR GIDA', 2: 'YUNUS DURGUN', 3: 'BARAN' } } = {}) {
  let t = 1000;
  const timeouts = [];
  const zaman = {
    setInterval: () => ({}), clearInterval: () => {},
    setTimeout: (fn) => { const h = { fn, on: true }; timeouts.push(h); return h; },
    clearTimeout: (h) => { if (h) h.on = false; },
  };
  const svc = createCanliMagaza({ kimlik: (req) => req.mid, adOf: async (id) => adlar[id] || null, now: () => t, zaman });
  const join = async (mid, cihaz) => {
    const req = fakeReq({ mid, query: { cihaz } });
    const res = fakeRes();
    await svc.akis(req, res);
    return { req, res };
  };
  const post = (mid, body) => { const res = fakeRes(); svc.durum(fakeReq({ mid, body }), res); return res; };
  const runTimeouts = () => { timeouts.splice(0).forEach(h => h.on && h.fn()); };
  return { svc, join, post, runTimeouts, tick: (ms) => { t += ms; } };
}
const A = 'aaaaaaaa11';
const B = 'bbbbbbbb22';

test('oturum çerezi yoksa hiçbir uç çalışmaz', async () => {
  const { svc } = setup();
  for (const fn of [svc.ben, svc.akis]) {
    const res = fakeRes();
    await fn(fakeReq({ query: { cihaz: A } }), res);
    assert.equal(res.code, 401);
  }
  const res = fakeRes();
  svc.durum(fakeReq({ body: { cihaz: A, k: [0, 0, 0, 0] } }), res);
  assert.equal(res.code, 401);
});

test('silinmiş müşteri ve geçersiz cihaz reddedilir', async () => {
  const { join } = setup();
  assert.equal((await join(9, A)).res.code, 401);
  assert.equal((await join(1, 'kisa')).res.code, 400);
});

test('ben: görünen ad veritabanından gelir', async () => {
  const { svc } = setup();
  const res = fakeRes();
  await svc.ben(fakeReq({ mid: 2 }), res);
  assert.deepEqual(res.body, { ad: 'YUNUS DURGUN' });
});

test('ilk konumla görünür olur, sonradan gelen onu listede görür; müşteri numarası hiç gitmez', async () => {
  const { join, post } = setup();
  const a = await join(1, A);
  const hi = events(a.res, 'merhaba')[0].veri;
  assert.deepEqual(hi.kisiler, []);
  assert.equal(hi.ad, 'KULAKSIZLAR GIDA');
  assert.equal(post(1, { cihaz: A, k: [1.234, -5.678, 3.14159, 0.2] }).code, 204);
  const b = await join(2, B);
  const list = events(b.res, 'merhaba')[0].veri.kisiler;
  assert.equal(list.length, 1);
  assert.equal(list[0].ad, 'KULAKSIZLAR GIDA');
  assert.equal(list[0].x, 1.23);
  assert.equal(list[0].z, -5.68);
  assert.equal(list[0].id, hi.ben);
  const all = a.res.writes.join('') + b.res.writes.join('');
  assert.ok(!/"mid"|eposta|sifre/.test(all));
  // B ilk konumunu verince A "geldi" alır
  post(2, { cihaz: B, k: [0, 0, 0, 0] });
  const geldi = events(a.res, 'geldi').filter(e => e.veri.id !== hi.ben); // kendi gelişini de alır, arayüz ayırır
  assert.equal(geldi.length, 1);
  assert.equal(geldi[0].veri.ad, 'YUNUS DURGUN');
});

test('konumlar toplanıp tikte tek olayla dağıtılır (son konum)', async () => {
  const { svc, join, post } = setup();
  const a = await join(1, A);
  const b = await join(2, B);
  post(1, { cihaz: A, k: [0, 0, 0, 0] });
  post(2, { cihaz: B, k: [0, 0, 0, 0] });
  svc.tick();
  const before = events(b.res, 'k').length;
  post(1, { cihaz: A, k: [1, 1, 0, 0] });
  post(1, { cihaz: A, k: [2, 3, 1, 0.1] });
  svc.tick();
  const ks = events(b.res, 'k');
  assert.equal(ks.length, before + 1);
  const idA = events(a.res, 'merhaba')[0].veri.ben;
  assert.deepEqual(ks.at(-1).veri, [[idA, 2, 3, 1, 0.1]]);
  svc.tick();
  assert.equal(events(b.res, 'k').length, before + 1); // değişiklik yoksa olay yok
});

test('geçersiz konum ve akışsız gönderim reddedilir', async () => {
  const { join, post } = setup();
  await join(1, A);
  assert.equal(post(1, { cihaz: A, k: [NaN, 0, 0, 0] }).code, 400);
  assert.equal(post(1, { cihaz: A, k: [99999, 0, 0, 0] }).code, 400);
  assert.equal(post(1, { cihaz: A, k: 'x' }).code, 400);
  assert.equal(post(2, { cihaz: B, k: [0, 0, 0, 0] }).code, 409);
});

test('mesaj: yalnız hazır anahtarlar, arka arkaya sınır, hedef ve ürün', async () => {
  const { join, post, tick } = setup();
  const a = await join(1, A);
  const b = await join(2, B);
  post(1, { cihaz: A, k: [0, 0, 0, 0] });
  post(2, { cihaz: B, k: [0, 0, 0, 0] });
  const idB = events(b.res, 'merhaba')[0].veri.ben;
  assert.equal(post(1, { cihaz: A, m: 'naber <script>' }).code, 400);
  assert.equal(post(1, { cihaz: A, m: 'selam', h: idB }).code, 204);
  assert.equal(post(1, { cihaz: A, m: 'tamam' }).code, 429);
  tick(1300);
  assert.equal(post(1, { cihaz: A, m: 'bak', u: 42, h: 'ffffffffffff' }).code, 204);
  const s = events(b.res, 'soz');
  assert.equal(s.length, 2);
  assert.equal(s[0].veri.m, 'selam');
  assert.equal(s[0].veri.h, idB);
  assert.equal(s[1].veri.u, 42);
  assert.equal(s[1].veri.h, undefined); // olmayan kişi hedef olamaz
  assert.equal(events(a.res, 'soz').length, 2); // gönderen de alır (arayüz kendini ayırır)
  tick(1300);
  assert.equal(post(1, { cihaz: A, m: 'dans', u: 3 }).code, 204);
  const d = events(b.res, 'soz')[2];
  assert.equal(d.veri.m, 'dans');
  assert.equal(d.veri.u, 3);
});

test('çıkış: kısa bekleme sonunda "gitti"; o arada yeniden bağlanırsa gitmez', async () => {
  const { join, post, runTimeouts } = setup();
  const a = await join(1, A);
  const b = await join(2, B);
  post(1, { cihaz: A, k: [0, 0, 0, 0] });
  a.req.close();
  const a2 = await join(1, A); // sayfa yenilendi
  runTimeouts();
  assert.equal(events(b.res, 'gitti').length, 0);
  assert.equal(events(a2.res, 'merhaba')[0].veri.ben, events(a.res, 'merhaba')[0].veri.ben); // aynı kişi
  a2.req.close();
  runTimeouts();
  const g = events(b.res, 'gitti');
  assert.equal(g.length, 1);
  assert.equal(g[0].veri.id, events(a.res, 'merhaba')[0].veri.ben);
});

test('aynı anda mağazadakilerin rengi farklı (8 kişiye kadar)', async () => {
  const adlar = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, `MÜŞTERİ ${i + 1}`]));
  const { join } = setup({ adlar });
  const renk = [];
  for (let i = 1; i <= 8; i++) renk.push(events((await join(i, `cihaz000${i}`)).res, 'merhaba')[0].veri.g & 7);
  assert.equal(new Set(renk).size, 8);
});

test('aynı cihazın sekmeleri tek kişi; aynı hesap başka cihazda ayrı kişi', async () => {
  const { svc, join, post, runTimeouts } = setup();
  const t1 = await join(1, A);
  const t2 = await join(1, A);
  assert.equal(events(t1.res, 'merhaba')[0].veri.ben, events(t2.res, 'merhaba')[0].veri.ben);
  const other = await join(1, B);
  assert.notEqual(events(other.res, 'merhaba')[0].veri.ben, events(t1.res, 'merhaba')[0].veri.ben);
  assert.equal(svc.kisiler.size, 2);
  post(1, { cihaz: A, k: [0, 0, 0, 0] });
  t1.req.close();
  runTimeouts();
  assert.equal(svc.kisiler.size, 2); // ikinci sekme açık
  t2.req.close();
  runTimeouts();
  assert.equal(svc.kisiler.size, 1);
  assert.equal(events(other.res, 'gitti').length, 1);
});
