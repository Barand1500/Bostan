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

/* ---------- Canlı Pano (yönetici izleme akışı) ---------- */
const watch = (svc) => { const req = fakeReq(); const res = fakeRes(); svc.pano(req, res); return { req, res }; };
const SEPET = { t: 1250.5, l: [[12, 10, 'Koli', 1000], [7, 2.5, 'Kg', 250.5]] };

test('pano: mağazadakileri sepetleriyle görür; sepet başka müşteriye hiç gitmez', async () => {
  const { svc, join, post } = setup();
  const a = await join(1, A);
  const b = await join(2, B);
  post(1, { cihaz: A, k: [1, -2, 0, 0], s: SEPET });
  post(2, { cihaz: B, k: [0, -4, 0, 0] });
  const w = watch(svc);
  const hello = events(w.res, 'merhaba')[0].veri;
  assert.equal(hello.kisiler.length, 2);
  const ka = hello.kisiler.find(k => k.ad === 'KULAKSIZLAR GIDA');
  assert.equal(ka.mid, 1);
  assert.deepEqual(ka.s, SEPET);
  // Sepet değişince yalnız pano duyar
  assert.equal(post(2, { cihaz: B, s: { t: 40, l: [[3, 1, 'Adet', 40]] } }).code, 204);
  assert.equal(events(w.res, 'sepet').length, 1);
  assert.deepEqual(events(w.res, 'sepet')[0].veri.s.l, [[3, 1, 'Adet', 40]]);
  for (const r of [a.res, b.res]) {
    assert.equal(events(r, 'sepet').length, 0);
    assert.ok(!r.writes.some(x => x.includes('"s":') || x.includes('"mid"')));
  }
});

test('pano: geliş, konum ve gidiş olaylarını alır; kapanınca listeden düşer', async () => {
  const { svc, join, post, runTimeouts } = setup();
  const w = watch(svc);
  assert.equal(svc.panolar.size, 1);
  const a = await join(3, A);
  post(3, { cihaz: A, k: [2, -3, 1, 0], s: SEPET });
  const geldi = events(w.res, 'geldi');
  assert.equal(geldi.length, 1);
  assert.equal(geldi[0].veri.ad, 'BARAN');
  assert.equal(typeof geldi[0].veri.t, 'number');
  post(3, { cihaz: A, k: [3, -3, 1, 0] });
  svc.tick();
  assert.equal(events(w.res, 'k').length, 1);
  a.req.close();
  runTimeouts();
  assert.equal(events(w.res, 'gitti').length, 1);
  w.req.close();
  assert.equal(svc.panolar.size, 0);
});

test('pano: sepet özeti denetlenir (kötü satır, fazla satır, eksi tutar reddedilir)', async () => {
  const { join, post } = setup();
  await join(1, A);
  const kotu = [
    { t: 10, l: [['12', 1, 'Koli', 10]] },
    { t: 10, l: [[12, 0, 'Koli', 10]] },
    { t: -1, l: [] },
    { t: 10, l: [[12, 1, 'Koli', -5]] },
    { t: 10, l: Array.from({ length: 201 }, (_, i) => [i + 1, 1, 'Adet', 1]) },
    { t: 10 },
    { t: 10, l: [], o: { no: 1 } },
    'sepet',
  ];
  for (const s of kotu) assert.equal(post(1, { cihaz: A, s }).code, 400, JSON.stringify(s).slice(0, 60));
  assert.equal(post(1, { cihaz: A, s: { t: 5, l: [[1, 1, 'Ko\u0007li çok uzun birim adı', 5]] } }).code, 204);
  assert.equal(post(1, { cihaz: A, s: { t: 0, l: [], o: 'SP-2026-0042' } }).code, 204);
  assert.equal(post(1, { cihaz: A, s: { t: 0, l: [], o: 42 } }).code, 204);
});

test('Dashboard sayacı ile Canlı Pano karışmaz: sayaç yalnız sayıyı, pano olayları ve sepetleri alır', async () => {
  const { svc, join, post, runTimeouts } = setup();
  const sayac = { req: fakeReq(), res: fakeRes() };
  svc.izle(sayac.req, sayac.res);
  const w = watch(svc);
  const a = await join(1, A);
  post(1, { cihaz: A, k: [1, -2, 0, 0], s: SEPET });
  const sayilar = sayac.res.writes.filter(x => x.includes('data: {"visitors"')).map(x => JSON.parse(/data: (.*)\n\n$/s.exec(x)[1]).visitors);
  assert.deepEqual(sayilar, [0, 1]);
  assert.ok(!sayac.res.writes.some(x => x.startsWith('event:')), 'sayaca adlandırılmış olay gitmemeli');
  assert.equal(events(w.res, 'geldi').length, 1);
  assert.equal(events(w.res, 'sepet').length, 1);
  assert.ok(!w.res.writes.some(x => x.includes('"visitors"')), 'panoya sayaç satırı gitmemeli');
  a.req.close();
  runTimeouts();
  assert.ok(sayac.res.writes.at(-1).includes('"visitors":0'));
  sayac.req.close();
  assert.equal(svc.izleyiciler.size, 0);
  assert.equal(svc.panolar.size, 1);
});

/* ---------- Görevli sohbeti ---------- */
const gorevli = (svc, body, adminUser = { ad_soyad: 'Ayşe Kaya', role: 'admin' }) => {
  const res = fakeRes();
  svc.gorevli({ ...fakeReq({ body }), adminUser }, res);
  return res;
};

test('görevli: yazı yalnız o müşteriye ve panoya gider; cevap yalnız panoya', async () => {
  const { svc, join, post, tick } = setup();
  const a = await join(1, A);
  const b = await join(2, B);
  post(1, { cihaz: A, k: [1, -2, 0, 0] });
  post(2, { cihaz: B, k: [0, -4, 0, 0] });
  const w = watch(svc);
  const ida = events(a.res, 'merhaba')[0].veri.ben;

  assert.equal(gorevli(svc, { id: ida, m: '  Hoş geldiniz,\n yardımcı olayım mı?  ', u: 12 }).code, 204);
  const ga = events(a.res, 'gorevli');
  assert.equal(ga.length, 1);
  assert.equal(ga[0].veri.ad, 'Ayşe Kaya');
  assert.equal(ga[0].veri.m, 'Hoş geldiniz, yardımcı olayım mı?');
  assert.equal(ga[0].veri.u, 12);
  assert.equal(events(b.res, 'gorevli').length, 0, 'başka müşteri görevli yazısını görmemeli');
  assert.equal(events(w.res, 'gorevli')[0].veri.id, ida);

  // Cevap: yalnız pano; öbür müşteri hiçbir şey almaz
  const bOnce = b.res.writes.length;
  assert.equal(post(1, { cihaz: A, y: 'Evet, bal arıyorum' }).code, 204);
  assert.deepEqual(events(w.res, 'yanit').map(e => e.veri.m), ['Evet, bal arıyorum']);
  assert.equal(b.res.writes.length, bOnce);
  assert.ok(!a.res.writes.some(x => x.includes('Evet, bal')), 'kendi cevabı akışına geri dönmez');

  // Arka arkaya sınır; sayfa yenilenince sohbet geri gelir
  assert.equal(post(1, { cihaz: A, y: 'bir daha' }).code, 429);
  tick(600);
  const a2 = await join(1, A);
  const s = events(a2.res, 'merhaba')[0].veri.sohbet;
  assert.equal(s.acik, true);
  assert.deepEqual(s.l.map(x => x.k), ['g', 'm']);
  // Pano merhabasında da sohbet var
  const w2 = watch(svc);
  assert.equal(events(w2.res, 'merhaba')[0].veri.kisiler.find(k => k.id === ida).c.l.length, 2);
});

test('görevli: kapanış, geçersiz yazı, çıkmış müşteri ve ad yedeği', async () => {
  const { svc, join, post, tick } = setup();
  const a = await join(1, A);
  post(1, { cihaz: A, k: [1, -2, 0, 0] });
  const w = watch(svc);
  const ida = events(a.res, 'merhaba')[0].veri.ben;

  // Sohbet açılmadan cevap verilemez
  assert.equal(post(1, { cihaz: A, y: 'merhaba' }).code, 409);
  for (const body of [{ id: ida }, { id: ida, m: '   ' }, { id: ida, m: 'x'.repeat(281) }, { id: ida, u: -3 }, { id: ida, m: 5 }]) {
    assert.equal(gorevli(svc, body).code, 400, JSON.stringify(body).slice(0, 40));
  }
  assert.equal(gorevli(svc, { id: 'ffffffffffff', m: 'selam' }).code, 404);
  assert.equal(gorevli(svc, { id: ida, m: 'Selam' }, { role: 'admin' }).code, 204);
  assert.equal(events(a.res, 'gorevli')[0].veri.ad, 'Mağaza Görevlisi');
  assert.equal(gorevli(svc, { id: ida, m: 'Hemen ardından' }).code, 429);

  // Müşteri kapatır: pano duyar, sonra cevap reddedilir
  tick(600);
  assert.equal(post(1, { cihaz: A, y: 'Teşekkürler', yk: true }).code, 204);
  assert.deepEqual(events(w.res, 'yanit').map(e => [e.veri.m, !!e.veri.son]), [['Teşekkürler', false], [undefined, true]]);
  assert.equal(events(a.res, 'gorevli').at(-1).veri.son, true);
  tick(600);
  assert.equal(post(1, { cihaz: A, y: 'bir şey daha' }).code, 409);

  // Yönetici yeniden yazınca açılır, "son" ile kapatır
  assert.equal(gorevli(svc, { id: ida, m: 'Başka bir şey lazım olursa buradayım' }).code, 204);
  assert.equal(gorevli(svc, { id: ida, son: true }).code, 204);
  assert.equal(events(a.res, 'gorevli').at(-1).veri.son, true);
  assert.equal(events(w.res, 'gorevli').at(-1).veri.son, true);
});
