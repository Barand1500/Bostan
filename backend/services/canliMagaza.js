'use strict';
const crypto = require('crypto');

/*
 * Canlı mağaza: 3D mağazada aynı anda gezen müşteriler birbirini görür (konum, bakış, el sallama, hazır mesajlar).
 *
 * Her firma kendi Bostan sunucusunda çalışır: oda bu sunucunun kendisidir, başka firmaya hiçbir şey gitmez.
 * Taşıma: Server-Sent Events (sunucudan tarayıcıya tek akış) ve kısa POST'lar (tarayıcıdan sunucuya).
 * WebSocket gerekmez, nginx'te ayar istemez (X-Accel-Buffering: no yeterli).
 * Kimlik: girişte verilen imzalı müşteri çerezi (kimlik(req)). Görünen ad veritabanından okunur:
 * yönetici panelinde müşteriye verilen ad; tarayıcının söylediği ada bakılmaz.
 * Aynı hesap iki ayrı cihazdan girerse iki kişi görünür; aynı cihazın sekmeleri tek kişidir (cihaz kimliği).
 * Müşteriler arasında dolaşan yalnızca ad, görünüş numarası, konum ve hazır mesaj anahtarıdır; müşteri numarası,
 * e-posta, sepet vb. başka müşteriye hiç gönderilmez.
 * Canlı Pano (yönetici): ayrı akıştan (pano) mağazadakileri ve sepet özetlerini görür. Sepet özeti (ürün numarası,
 * miktar, birim, tutar) YALNIZCA bu akışa gider. Yönetici izlerken mağazada görünmez. Yetki, server.js'teki
 * yönetici ara katmanında denetlenir (requireAdmin).
 * Görevli sohbeti: yönetici Pano'dan bir müşteriye yazar (gorevli); yazı yalnız o müşterinin akışlarına gider, müşteri
 * mağazasında yanına yürüyen bir görevli görür. Müşterinin cevabı (durum.y) yalnız Canlı Panolara gider, başka
 * müşteriye hiç gitmez. Sohbet kişiyle birlikte bellekte durur (sayfa yenilenince geri gelir), kişi çıkınca silinir.
 * Bellekte tutulur: sunucu yeniden başlarsa tarayıcılar kendiliğinden yeniden bağlanır.
 */

const MESAJLAR = ['selam', 'gel', 'bak', 'tamam', 'gorusuruz', 'dans']; // dans: u = dans numarası + 1
const TICK_MS = 100;      // konumlar toplanıp saniyede en çok 10 kez dağıtılır
const PING_MS = 20000;    // nginx ve tarayıcı boşta kalan akışı kesmesin
const VEDA_MS = 4000;     // sayfa yenilenirken "çıktı / girdi" gürültüsü olmasın
const MAX_AKIS = 300;
const MAX_CIHAZ = 6;      // bir hesaptan aynı anda en çok bu kadar kişi
const MESAJ_ARA_MS = 1200;
const SINIR = 2000;       // konum için akla yatkın sınır (metre)
const CIHAZ_RE = /^[a-z0-9]{8,32}$/i;
const MAX_PANO = 20;      // aynı anda en çok bu kadar Canlı Pano
const MAX_SEPET = 200;    // sepet özetinde en çok bu kadar satır
const TUTAR_SINIR = 1e10;
const SOHBET_MAX = 30;    // kişi başına bellekte tutulan son mesaj
const YAZI_MAX = 280;
const YAZI_ARA_MS = 500;  // görevli ve müşteri sohbet mesajları arası en kısa süre
const SOHBET_AD = 'Mağaza Görevlisi';

const yuvarla = (n, k = 100) => Math.round(n * k) / k;
// Sohbet yazısı: denetim karakterleri atılır, boşluklar teke iner; boşsa ya da sınırı aşıyorsa null
const yaziOku = (v) => {
  if (typeof v !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s && s.length <= YAZI_MAX ? s : null;
};
const urunOku = (v) => (Number.isInteger(v) && v > 0 && v < 2 ** 31 ? v : null);
const sayi = (v, lim) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim ? v : null);

/**
 * Sepet özeti: { t: toplam, l: [[ürün no, miktar, birim, tutar], ...] }. Geçersizse null.
 * Birim kısa bir yazıdır ("Koli"); denetim karakterleri atılır. Ürün adları gönderilmez: Pano kendi listesinden bulur.
 */
function sepetOku(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.l) || s.l.length > MAX_SEPET) return null;
  const t = sayi(s.t, TUTAR_SINIR);
  if (t == null || t < 0) return null;
  const l = [];
  for (const row of s.l) {
    if (!Array.isArray(row)) return null;
    const [pid, qty, birim, tutar] = row;
    if (!Number.isInteger(pid) || pid <= 0 || pid >= 2 ** 31) return null;
    if (sayi(qty, 1e6) == null || qty <= 0) return null;
    if (sayi(tutar, TUTAR_SINIR) == null || tutar < 0) return null;
    // eslint-disable-next-line no-control-regex
    const b = typeof birim === 'string' ? birim.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 12) : '';
    l.push([pid, yuvarla(qty, 1000), b, yuvarla(tutar)]);
  }
  // o: müşterinin son gönderdiği siparişin numarası (değişince Pano "Sipariş gönderdi" der)
  const out = { t: yuvarla(t), l };
  if (s.o != null) {
    if (typeof s.o !== 'string' && !Number.isInteger(s.o)) return null;
    // eslint-disable-next-line no-control-regex
    const o = String(s.o).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 32);
    if (o) out.o = o;
  }
  return out;
}

/**
 * Görünüş numarası (0-255): aynı müşteri her girişte aynı kıyafetle görünür. Son 3 bit kişinin rengidir (8 renk):
 * o an mağazada başkasında olan renk verilmez (iki "mor" kişi karışmasın); yer kalmadıysa çakışır.
 */
function gorunusOf(mid, kullanilan) {
  const g = crypto.createHash('sha1').update(`bostan-canli-${mid}`).digest()[0];
  for (let i = 0; i < 8; i++) {
    const c = ((g & 7) + i) & 7;
    if (!kullanilan.has(c)) return (g & ~7) | c;
  }
  return g;
}

/**
 * kimlik(req) → müşteri numarası ya da null; adOf(mid) → Promise<ad | null> (müşteri yoksa null).
 * Dönen: { ben, akis, durum, izle (Dashboard sayacı), pano (Canlı Pano), gorevli (Pano'dan müşteriye yazı) }
 * (Express işleyicileri) ve testler için { kisiler, tick, ping }.
 */
function createCanliMagaza({ kimlik, adOf, now = Date.now, zaman = { setInterval, clearInterval, setTimeout, clearTimeout } }) {
  const kisiler = new Map(); // `${mid}.${cihaz}` → kişi
  const izleyiciler = new Set(); // dashboard canlı sayaç SSE istemcileri
  const panolar = new Set(); // Canlı Pano akışları (yönetici)
  let akisSayisi = 0;
  let tickT = null;
  let pingT = null;

  const ozet = (k) => ({ id: k.id, ad: k.ad, g: k.g, x: k.x, z: k.z, r: k.r, p: k.p });
  // Sohbet: { ad: görevlinin adı, acik, l: [{ k: 'g' (görevli) | 'm' (müşteri), m?: yazı, u?: ürün, t }] }
  const sohbetOzet = (k) => (k.sohbet ? { ad: k.sohbet.ad, acik: k.sohbet.acik, l: k.sohbet.l } : null);
  // Panoya giden: müşteri numarası (yönetici zaten bilir), geliş zamanı, sepet özeti ve görevli sohbeti de
  const panoOzet = (k) => ({ ...ozet(k), mid: k.mid, t: k.geldiT, s: k.sepet, c: sohbetOzet(k) });
  const sohbeteYaz = (k, satir) => {
    k.sohbet.l.push(satir);
    if (k.sohbet.l.length > SOHBET_MAX) k.sohbet.l.splice(0, k.sohbet.l.length - SOHBET_MAX);
  };
  const kisiyeYaz = (k, olay, veri) => { for (const res of k.akislar) yaz(res, olay, veri); };
  const panolaraYaz = (olay, veri) => { for (const res of panolar) yaz(res, olay, veri); };

  function canliDurum() {
    const names = [];
    for (const k of kisiler.values()) {
      if (k.gorunur && k.akislar && k.akislar.size > 0) names.push(k.ad);
    }
    return { visitors: names.length, names };
  }

  function izleyicilereBildir() {
    if (!izleyiciler.size) return;
    const satir = `data: ${JSON.stringify(canliDurum())}\n\n`;
    for (const res of izleyiciler) {
      try { res.write(satir); } catch { /* kapanmış akış */ }
    }
  }

  function yaz(res, olay, veri) {
    try { res.write(`event: ${olay}\ndata: ${JSON.stringify(veri)}\n\n`); } catch { /* kapanmış akış: close ile düşer */ }
  }

  /** Müşterilere veri, Canlı Panolara panoVeri gider (verilmezse aynısı). Müşteriler: musteri = false ile atlanır. */
  function yayinla(olay, veri, panoVeri = veri, musteri = true) {
    if (musteri) {
      const satir = `event: ${olay}\ndata: ${JSON.stringify(veri)}\n\n`;
      for (const k of kisiler.values()) {
        for (const res of k.akislar) { try { res.write(satir); } catch { /* yok say */ } }
      }
    }
    if (panoVeri == null || !panolar.size) return;
    const pSatir = `event: ${olay}\ndata: ${JSON.stringify(panoVeri)}\n\n`;
    for (const res of panolar) { try { res.write(pSatir); } catch { /* yok say */ } }
  }

  function tick() {
    const liste = [];
    for (const k of kisiler.values()) {
      if (!k.kirli) continue;
      k.kirli = false;
      liste.push([k.id, k.x, k.z, k.r, k.p]);
    }
    if (liste.length) yayinla('k', liste);
  }

  function ping() {
    for (const k of kisiler.values()) {
      for (const res of k.akislar) { try { res.write(': \n\n'); } catch { /* yok say */ } }
    }
    for (const res of izleyiciler) {
      try { res.write(': \n\n'); } catch { /* yok say */ }
    }
    for (const res of panolar) { try { res.write(': \n\n'); } catch { /* yok say */ } }
  }

  function baslat() {
    if (!tickT) tickT = zaman.setInterval(tick, TICK_MS);
    if (!pingT) pingT = zaman.setInterval(ping, PING_MS);
  }

  function durdur() {
    if (kisiler.size) return;
    if (tickT) { zaman.clearInterval(tickT); tickT = null; }
    if (!izleyiciler.size && !panolar.size && pingT) { zaman.clearInterval(pingT); pingT = null; }
  }

  function cik(anahtar) {
    const k = kisiler.get(anahtar);
    if (!k || k.akislar.size) return;
    kisiler.delete(anahtar);
    if (k.gorunur) {
      yayinla('gitti', { id: k.id });
      izleyicilereBildir();
    }
    durdur();
  }

  /** GET /api/dashboard/canli-magaza: yönetici paneli için anlık 3D mağaza ziyaretçi sayısı (SSE) */
  function izle(req, res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    req.socket?.setTimeout?.(0);
    req.socket?.setNoDelay?.(true);
    izleyiciler.add(res);
    if (!pingT) pingT = zaman.setInterval(ping, PING_MS);
    res.write(`retry: 3000\ndata: ${JSON.stringify(canliDurum())}\n\n`);
    req.on('close', () => {
      izleyiciler.delete(res);
      durdur();
    });
  }

  /** GET .../ben: oturum var mı, görünen ad ne (arayüz bağlanmadan önce yoklar) */
  async function ben(req, res) {
    const mid = kimlik(req);
    if (!mid) return res.status(401).json({ code: 'NO_SESSION', error: 'Oturum bulunamadı. Çıkış yapıp yeniden giriş yapın.' });
    try {
      const ad = await adOf(mid);
      if (!ad) return res.status(401).json({ code: 'NO_SESSION', error: 'Oturum bulunamadı. Çıkış yapıp yeniden giriş yapın.' });
      res.set('Cache-Control', 'no-store');
      return res.json({ ad: String(ad).trim().slice(0, 80) });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  /** GET .../akis?cihaz=...: olay akışı (merhaba, geldi, k, soz, gitti) */
  async function akis(req, res) {
    const mid = kimlik(req);
    if (!mid) return res.status(401).json({ code: 'NO_SESSION' });
    const cihaz = String(req.query?.cihaz || '');
    if (!CIHAZ_RE.test(cihaz)) return res.status(400).json({ error: 'Geçersiz cihaz.' });
    if (akisSayisi >= MAX_AKIS) return res.status(503).json({ error: 'Mağaza şu an çok kalabalık.' });
    let ad;
    try { ad = await adOf(mid); } catch (e) { return res.status(500).json({ error: e.message }); }
    if (!ad) return res.status(401).json({ code: 'NO_SESSION' });

    const anahtar = `${mid}.${cihaz.toLowerCase()}`;
    let k = kisiler.get(anahtar);
    if (!k) {
      let ayni = 0;
      for (const o of kisiler.values()) if (o.mid === mid) ayni++;
      if (ayni >= MAX_CIHAZ) return res.status(429).json({ error: 'Bu hesapla çok fazla cihazdan girildi.' });
      const renkler = new Set([...kisiler.values()].map(o => o.g & 7));
      k = { id: crypto.randomBytes(6).toString('hex'), mid, g: gorunusOf(mid, renkler), ad: '', akislar: new Set(), x: 0, z: 0, r: 0, p: 0, gorunur: false, kirli: false, sonMesaj: -Infinity, veda: null, geldiT: 0, sepet: null, sohbet: null, sonYazi: -Infinity, sonGorevli: -Infinity };
      kisiler.set(anahtar, k);
    }
    if (k.veda) { zaman.clearTimeout(k.veda); k.veda = null; }
    k.ad = String(ad).trim().slice(0, 80);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    req.socket?.setTimeout?.(0);
    req.socket?.setNoDelay?.(true);
    k.akislar.add(res);
    akisSayisi++;
    res.write('retry: 3000\n\n');
    const digerleri = [];
    for (const o of kisiler.values()) if (o !== k && o.gorunur) digerleri.push(ozet(o));
    yaz(res, 'merhaba', { ben: k.id, ad: k.ad, g: k.g, kisiler: digerleri, sohbet: sohbetOzet(k) });
    baslat();

    req.on('close', () => {
      if (!k.akislar.delete(res)) return;
      akisSayisi--;
      if (!k.akislar.size && !k.veda) k.veda = zaman.setTimeout(() => { k.veda = null; cik(anahtar); }, VEDA_MS);
    });
    return undefined;
  }

  /**
   * GET /api/canli-magaza/izle: Canlı Pano akışı (yalnızca yönetici; yetkiyi çağıran ara katman denetler).
   * Dashboard sayacından (izle) ayrıdır: adlandırılmış olaylar ve sepet özetleri yalnız buraya gider.
   * merhaba { kisiler: [özet + mid, t, s] }, sonra geldi / k / soz / gitti / sepet.
   * ?yokla=1: akış açmadan yalnız yetki yoklanır (204); Pano kopunca "yetki mi gitti, sunucu mu kapandı" ayırır.
   */
  function pano(req, res) {
    if (req.query?.yokla) return res.status(204).end();
    if (panolar.size >= MAX_PANO) return res.status(503).json({ error: 'Çok fazla açık Canlı Pano var.' });
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    req.socket?.setTimeout?.(0);
    req.socket?.setNoDelay?.(true);
    panolar.add(res);
    res.write('retry: 3000\n\n');
    const liste = [];
    for (const k of kisiler.values()) if (k.gorunur) liste.push(panoOzet(k));
    yaz(res, 'merhaba', { kisiler: liste, saat: now() });
    if (!pingT) pingT = zaman.setInterval(ping, PING_MS);
    req.on('close', () => {
      if (!panolar.delete(res)) return;
      durdur();
    });
    return undefined;
  }

  /**
   * POST /api/canli-magaza/gorevli { id: kişi, m?: yazı, u?: ürün no, son?: true } (yalnızca yönetici; yetkiyi çağıran
   * ara katman denetler, adı req.adminUser'dan okunur). Yazı yalnız o kişinin akışlarına ve Canlı Panolara gider.
   * son: sohbet biter (görevli müşterinin yanından ayrılır).
   */
  function gorevli(req, res) {
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const id = typeof b.id === 'string' && /^[a-f0-9]{12}$/.test(b.id) ? b.id : null;
    let k = null;
    if (id) for (const o of kisiler.values()) if (o.id === id && o.gorunur && o.akislar.size) { k = o; break; }
    if (!k) return res.status(404).json({ code: 'GONE', error: 'Müşteri mağazadan çıkmış.' });
    const t = now();
    if (b.son === true) {
      if (k.sohbet?.acik) {
        k.sohbet.acik = false;
        kisiyeYaz(k, 'gorevli', { ad: k.sohbet.ad, son: true, t });
        panolaraYaz('gorevli', { id: k.id, ad: k.sohbet.ad, son: true, t });
      }
      return res.status(204).end();
    }
    const m = b.m == null ? null : yaziOku(b.m);
    const u = b.u == null ? null : urunOku(b.u);
    if ((b.m != null && !m) || (b.u != null && !u) || (!m && !u)) return res.status(400).json({ error: 'Mesaj boş ya da çok uzun.' });
    if (t - k.sonGorevli < YAZI_ARA_MS) return res.status(429).json({ error: 'Biraz bekleyin.' });
    k.sonGorevli = t;
    const ad = (typeof req.adminUser?.ad_soyad === 'string' && req.adminUser.ad_soyad.trim().slice(0, 40)) || SOHBET_AD;
    if (!k.sohbet) k.sohbet = { ad, acik: true, l: [] };
    k.sohbet.ad = ad;
    k.sohbet.acik = true;
    const satir = { k: 'g', t, ...(m ? { m } : {}), ...(u ? { u } : {}) };
    sohbeteYaz(k, satir);
    kisiyeYaz(k, 'gorevli', { ad, ...satir });
    panolaraYaz('gorevli', { id: k.id, ad, ...satir });
    return res.status(204).end();
  }

  /** POST .../durum { cihaz, k?: [x, z, yön, bakış], m?: mesaj, h?: hedef kişi, u?: ürün, s?: sepet özeti, y?: görevliye cevap, yk?: sohbeti kapat } */
  function durum(req, res) {
    const mid = kimlik(req);
    if (!mid) return res.status(401).json({ code: 'NO_SESSION' });
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const cihaz = String(b.cihaz || '');
    const k = CIHAZ_RE.test(cihaz) ? kisiler.get(`${mid}.${cihaz.toLowerCase()}`) : null;
    if (!k || !k.akislar.size) return res.status(409).json({ code: 'NO_STREAM' });

    if (b.k != null) {
      const [x, z, r, p] = Array.isArray(b.k) ? b.k : [];
      if (sayi(x, SINIR) == null || sayi(z, SINIR) == null || sayi(r, 1e4) == null || sayi(p, 4) == null) {
        return res.status(400).json({ error: 'Geçersiz konum.' });
      }
      k.x = yuvarla(x);
      k.z = yuvarla(z);
      k.r = yuvarla(r, 1000);
      k.p = yuvarla(p, 1000);
      if (!k.gorunur) { k.gorunur = true; k.kirli = false; k.geldiT = now(); yayinla('geldi', ozet(k), panoOzet(k)); izleyicilereBildir(); } else k.kirli = true;
    }

    if (b.s != null) {
      const s = sepetOku(b.s);
      if (!s) return res.status(400).json({ error: 'Geçersiz sepet.' });
      k.sepet = s;
      // Yalnızca panoya: başka müşteri sepeti hiç görmez
      if (k.gorunur) yayinla('sepet', null, { id: k.id, s }, false);
    }

    if (b.m != null) {
      if (!MESAJLAR.includes(b.m)) return res.status(400).json({ error: 'Geçersiz mesaj.' });
      const t = now();
      if (t - k.sonMesaj < MESAJ_ARA_MS) return res.status(429).json({ error: 'Biraz bekleyin.' });
      k.sonMesaj = t;
      const soz = { id: k.id, m: b.m };
      if (typeof b.h === 'string' && /^[a-f0-9]{12}$/.test(b.h) && b.h !== k.id) {
        for (const o of kisiler.values()) if (o.id === b.h) { soz.h = b.h; break; }
      }
      if (Number.isInteger(b.u) && b.u > 0 && b.u < 2 ** 31) soz.u = b.u;
      yayinla('soz', soz);
    }

    // Görevliye cevap: yalnız açık bir sohbette, yalnız Canlı Panolara (başka müşteri görmez)
    if (b.y != null || b.yk === true) {
      if (!k.sohbet?.acik) return res.status(409).json({ code: 'NO_CHAT', error: 'Görevli ayrıldı.' });
      const y = b.y == null ? null : yaziOku(b.y);
      if (b.y != null && !y) return res.status(400).json({ error: 'Mesaj boş ya da çok uzun.' });
      const t = now();
      if (y) {
        if (t - k.sonYazi < YAZI_ARA_MS) return res.status(429).json({ error: 'Biraz bekleyin.' });
        k.sonYazi = t;
        sohbeteYaz(k, { k: 'm', m: y, t });
        panolaraYaz('yanit', { id: k.id, m: y, t });
      }
      if (b.yk === true) {
        k.sohbet.acik = false;
        kisiyeYaz(k, 'gorevli', { ad: k.sohbet.ad, son: true, t }); // öbür sekmeleri de kapansın
        panolaraYaz('yanit', { id: k.id, son: true, t });
      }
    }
    return res.status(204).end();
  }

  return { ben, akis, durum, izle, pano, gorevli, kisiler, izleyiciler, panolar, tick, ping, MESAJLAR };
}

module.exports = { createCanliMagaza, MESAJLAR };
