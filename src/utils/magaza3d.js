/*
 * 3D Mağaza ayarları: admin panelde Ayarlar > 3D Mağaza bölümünden değişir,
 * site_settings.magaza3d_ayarlari (JSON) içinde saklanır. three.js içermez: admin paneli de içe aktarır.
 *
 * Bütün 3D modülleri bu biçimi okur:
 *   acik    : müşteri ekranında 3D Mağaza düğmesi görünsün mü
 *   tip     : STORE_TYPES anahtarı; market (kapalı mağaza) ya da manav (açık hava çarşı sokağı)
 *   tema    : THEMES anahtarı (hazır renk takımı)
 *   renk    : temanın üstüne yazılan ince ayarlar (boş alan = temadaki değer)
 *   reyon   : kök kategori id'leri; sira (reyon sırası), soguk (camlı soğutucu dolap), gizli (3D'de gösterilmez)
 *   goster  : sahne öğeleri açık/kapalı
 *   manav   : yalnız manav tipinde; tente (TENTES: tezgah tentelerinin rengi), saat (SAATLER: gündüz, gün batımı, akşam)
 *   etiket  : raf fiyat etiketi; stil (ETIKET_STILLERI), renk (ETIKET_RENKLERI'nden vurgu ya da null), boyut (ETIKET_BOYUTLARI),
 *             bilgi (ETIKET_BILGI: marka, birim, kod, barkod açık/kapalı). KDV oranı ve eski fiyat her stilde görünür.
 *   duzen   : Mağaza Stüdyosu'nda elle yerleştirilenler (yalnız market). Boş alan = otomatik yerleşim.
 *             reyon: { [reyon anahtarı]: { x, z, r } } (koridorun ortası, ön ucu; m; r: çeyrek tur dönüş, yoksa 0)
 *             ada: { x, z } · sepet / pano (giriş reyon panosu): { x, z, r } ya da null (varsayılan yer)
 *             saksi: null (varsayılanlar) ya da [{ x, z, t (SAKSILAR) }] · afis: null (otomatik) ya da [{ d, u, pid, boyut, cerceve }]
 *             (d: duvar L sol, R sağ, B arka; u: duvar boyunca konum; pid: ürün ya da null = öne çıkanlardan sırayla)
 *   reyonOzel: kök kategori id'sine göre tek reyonun ayarı: { raf (SHELVES), etiket (etiketle aynı biçim) }
 *   markaLogo: logosu yüklenmiş markaların yerleri (yalnız market): uc (raf uçlarındaki mavi pano), tabela (reyon
 *             tabelasının altındaki şerit), giris (kapının iç üstündeki marka şeridi); açık/kapalı
 *   sus     : Bayram ve Yılbaşı süsü (yalnız market): SUSLER anahtarı; aynı anda yalnız biri açık olur.
 *             oto: tarihe göre (Yılbaşı, Ramazan Bayramı, 23 Nisan, 29 Ekim). Eski 'yilbasi' ayarı okunurken buna çevrilir.
 *             Yılbaşında Fırsat Köşesi Noel ağacı olur, kapıda Noel Baba karşılar; bayramlarda bayraklar ve fenerler (bayram.js).
 *   kurye   : Siparişin yolculuğu (yalnız market): KURYELER anahtarı. Kasada sipariş gidince bu araç gelir, kurye kese
 *             kâğıdını alıp götürür (store3d/courier.js). kapali: kurye gelmez, torba alışveriş arabasına geçer.
 */

export const STORE_TYPES = {
  market: { label: 'Market', desc: 'Kapalı mağaza: reyonlar, raflar, soğutucular ve kasa' },
  manav: { label: 'Manav Çarşısı', desc: 'Açık hava: sokağın iki yanında tenteli tezgahlar, kasalarda ürünler' },
};

export const THEMES = {
  ferah: { label: 'Ferah Beyaz', wall: '#f6f7fb', ceiling: '#ffffff', floor: 'karo', floorColor: '#eee6da', shelf: 'beyaz', light: 'gunduz' },
  ahsap: { label: 'Sıcak Ahşap', wall: '#f3ece2', ceiling: '#fbf8f3', floor: 'parke', floorColor: '#c9a27a', shelf: 'ahsap', light: 'sicak' },
  antrasit: { label: 'Modern Antrasit', wall: '#e9ebef', ceiling: '#3a3f4b', floor: 'beton', floorColor: '#cfd2d6', shelf: 'antrasit', light: 'gunduz' },
  yesil: { label: 'Doğal Yeşil', wall: '#e6eee3', ceiling: '#fbfcfa', floor: 'mozaik', floorColor: '#e9e4d8', shelf: 'ahsap', light: 'gunduz' },
};

export const FLOORS = { karo: 'Karo', parke: 'Ahşap Parke', beton: 'Cilalı Beton', mozaik: 'Mozaik' };
export const SHELVES = { beyaz: 'Beyaz Metal', ahsap: 'Ahşap', antrasit: 'Antrasit' };
export const LIGHTS = { gunduz: 'Gün Işığı', sicak: 'Sıcak Işık', aksam: 'Akşam' };

// Manav Çarşısı: tente renkleri ve günün saati (ışık, gökyüzü, ampuller)
export const TENTES = { klasik: 'Kırmızı Beyaz', yesil: 'Yeşil Beyaz', renkli: 'Rengârenk' };
export const SAATLER = { gunduz: 'Gündüz', gunbatimi: 'Gün Batımı', aksam: 'Akşam' };

// manav: manav tipinde gösterilecek ad ve açıklama (yoksa label/desc)
export const SHOW_FIELDS = [
  { key: 'kasiyer', label: 'Kasiyer', desc: 'Kasada müşteriyi selamlayan, şapkasında mağaza adı yazan görevli', manav: { desc: 'Sokağın sonundaki kasada, tartının başında müşteriyi selamlayan görevli' } },
  { key: 'ledYazi', label: 'LED Kayan Yazı', desc: 'İndirimli ürünler kayan ışıklı yazıyla duyurulur', manav: { label: 'Kara Tahtalar', desc: 'Tezgahların yanında tebeşirle yazılmış indirimler; tıklayınca ürüne götürür' } },
  { key: 'anons', label: 'Mağaza Anonsları', desc: 'Arada bir indirim ve yeni ürün anonsu; ekranın altında yazıyla görünür', manav: { label: 'Pazarcı Anonsları', desc: 'Arada bir indirim ve yeni ürün duyurusu, pazarcı ağzıyla; ekranın altında yazıyla görünür' } },
  { key: 'koli', label: 'Koli Yığınları', desc: 'Rafların üst katında koliler: toptan deposu havası', manav: { label: 'Kasa Yığınları', desc: 'Tezgahların arasında ve kasanın yanında üst üste boş kasalar' } },
  { key: 'afis', label: 'Duvar Afişleri', desc: 'Duvarlarda indirimli ve öne çıkan ürünlerin afişleri', manav: { label: 'Cephe Afişleri', desc: 'Binaların cephelerinde indirimli ve öne çıkan ürünlerin afişleri' } },
  { key: 'musteriler', label: 'Gezen Müşteriler', desc: 'Reyonlarda dolaşıp indirimli ve yeni ürünleri konuşan müşteriler; tıklayınca ürüne götürür' },
  { key: 'canli', label: 'Canlı Mağaza', desc: 'Aynı anda gezen müşterileriniz birbirini görür: başlarının üstünde Müşteriler sayfasındaki adları yazar; el sallayıp hazır mesaj gönderebilirler', manav: { label: 'Canlı Çarşı' } },
];

// Raf fiyat etiketi: biçim, vurgu rengi (indirim turuncusu ve stok kırmızısı ayrılmıştır, burada yoktur), boyut, bilgiler
export const ETIKET_STILLERI = {
  beyaz: { label: 'Beyaz', desc: 'Sade beyaz etiket, ince çerçeve' },
  sari: { label: 'Sarı Market', desc: 'Göze çarpan sarı zemin, koyu yazı' },
  koyu: { label: 'Gece Mavisi', desc: 'Koyu zemin, beyaz yazı' },
  karton: { label: 'Kraft Karton', desc: 'Doğal karton, el yazısı havası' },
};
export const ETIKET_RENKLERI = ['#4f63e0', '#1f2a5c', '#0f766e', '#15803d', '#334155', '#7c5a3a'];
export const ETIKET_BOYUTLARI = { k: 'Küçük', o: 'Orta', b: 'Büyük' };
export const ETIKET_BILGI = [
  { key: 'marka', label: 'Marka', desc: 'Ürünün markası adın üstünde' },
  { key: 'birim', label: 'Birim ve Koli', desc: 'Satış birimi ve koli içi adet' },
  { key: 'kod', label: 'Ürün Kodu', desc: 'Stok kodu' },
  { key: 'barkod', label: 'Barkod', desc: 'Çizgili barkod' },
];
export const DEFAULT_ETIKET = { stil: 'beyaz', renk: null, boyut: 'o', bilgi: { marka: false, birim: true, kod: false, barkod: false } };

// Mağaza Stüdyosu: eklenebilen saksılar ve afiş seçenekleri
export const SAKSILAR = { bush: 'Yuvarlak Çalı', blade: 'Paşa Kılıcı', agac: 'Küçük Ağaç' };
export const AFIS_BOYUT = { o: 'Normal', b: 'Büyük' };
export const AFIS_CERCEVE = { lacivert: 'Lacivert', ahsap: 'Ahşap', beyaz: 'Beyaz', siyah: 'Siyah' };
export const DUVARLAR = ['L', 'R', 'B'];
export const DEFAULT_DUZEN = { reyon: {}, ada: null, sepet: null, pano: null, saksi: null, afis: null };

// Marka logoları: nerelerde görünsün (Mağaza Stüdyosu > Sahne)
export const MARKA_LOGO = [
  { key: 'uc', label: 'Raf Uçlarında', desc: 'Reyonun başındaki mavi dikey panoda, o raftaki markalar' },
  { key: 'tabela', label: 'Reyon Tabelalarının Altında', desc: 'Asılı tabelanın altında beyaz şerit; reyonun en çok ürünü olan dört markası' },
  { key: 'giris', label: 'Girişin Üstünde', desc: 'Kapının iç üstündeki marka şeridi' },
];
export const DEFAULT_MARKA_LOGO = { uc: true, tabela: false, giris: true };

// Bayram ve Yılbaşı süsü: tek seçim, aynı anda yalnız biri. Otomatikte tarihe göre seçilir.
export const SUSLER = {
  oto: { label: 'Otomatik', desc: 'Tarihe göre kendiliğinden açılır: Yılbaşı (15 Aralık - 7 Ocak), Ramazan Bayramı, 23 Nisan ve 29 Ekim haftası' },
  kapali: { label: 'Kapalı', desc: 'Hiçbir süs görünmez' },
  yilbasi: { label: 'Yılbaşı', desc: 'Noel ağacı, kapıda Noel Baba, kar ve ışıklar' },
  ramazan: { label: 'Ramazan Bayramı', short: 'Ramazan', desc: 'Fenerler, kapının üstünde ay yıldız, kapıda şeker ikramı' },
  nisan23: { label: '23 Nisan', desc: 'Bayrak dizileri, balonlar, kapıda bayrak sallayan çocuk' },
  ekim29: { label: '29 Ekim', desc: 'Cephede dalgalanan bayraklar, bayrak dizileri, kapıda bayrak sallayan esnaf' },
};
export const SUS_TEMA = ['yilbasi', 'ramazan', 'nisan23', 'ekim29'];

// Siparişin yolculuğu: kasada sipariş gidince gelen kurye aracı (tek seçim; araçlar store3d/courierVehicles.js)
export const KURYELER = {
  panelvan: { label: 'Beyaz Panelvan', desc: 'Yanında mağaza yazısı olan beyaz panelvan; geri geri yanaşır, kurye sürgülü yan kapıdan yükler' },
  elektrik: { label: 'Elektrikli Van', desc: 'Mağaza renginde, kısa burunlu elektrikli van; sessizce yanaşır' },
  kamyonet: { label: 'Kapalı Kasa Kamyonet', desc: 'Büyük yük kasalı kamyonet; kurye arkadaki kepengi kaldırıp yükler' },
  motor: { label: 'Kurye Motosikleti', desc: 'Arkasında taşıma kutusu olan motosiklet; kurye üstünde gelir, torbayı kutuya koyup döner gider' },
  kapali: { label: 'Kapalı', desc: 'Kurye gelmez; sipariş gidince kese kâğıdı alışveriş arabasına geçer' },
};

// Ramazan Bayramı'nın ilk günü (Diyanet takvimi; 2028 ve sonrası tahmini, bir gün oynayabilir; pencere bunu karşılar).
// 2032'den sonrası eklenmeli (2033'te bayram Yılbaşı penceresine düşer).
const RAMAZAN = ['2026-03-20', '2027-03-09', '2028-02-26', '2029-02-14', '2030-02-04', '2031-01-24', '2032-01-14'];
const dayNo = (y, m, d) => Math.round(Date.UTC(y, m, d) / 864e5);
const RAMAZAN_D = RAMAZAN.map(s => { const [y, m, d] = s.split('-').map(Number); return dayNo(y, m - 1, d); });

/** Tarihe göre süs: arefeden iki gün önce başlar, bayramın ertesi günü biter */
export function susOfDate(date = new Date()) {
  const m = date.getMonth();
  const d = date.getDate();
  if ((m === 11 && d >= 15) || (m === 0 && d <= 7)) return 'yilbasi';
  if (m === 3 && d >= 20 && d <= 24) return 'nisan23';
  if (m === 9 && d >= 26 && d <= 30) return 'ekim29';
  const n = dayNo(date.getFullYear(), m, d);
  if (RAMAZAN_D.some(r => n >= r - 3 && n <= r + 3)) return 'ramazan';
  return null;
}

/** Şu an açık süs (yalnız market): 'yilbasi' | 'ramazan' | 'nisan23' | 'ekim29' | null */
export function activeSus(cfg, date = new Date()) {
  if (!cfg || cfg.tip !== 'market') return null;
  const v = cfg.sus || 'oto';
  if (v === 'kapali') return null;
  if (SUS_TEMA.includes(v)) return v;
  return susOfDate(date);
}

/** Eski 'yilbasi' ayarı (oto / acik / kapali) tek süs seçimine */
const susFromLegacy = (v) => (v === 'acik' ? 'yilbasi' : v === 'kapali' ? 'kapali' : 'oto');

export const DEFAULT_MAGAZA3D = {
  acik: true,
  tip: 'market',
  tema: 'ferah',
  renk: {},
  reyon: { sira: [], soguk: [], gizli: [] },
  goster: { kasiyer: true, ledYazi: true, anons: true, koli: true, afis: true, musteriler: true, canli: true },
  manav: { tente: 'klasik', saat: 'gunduz' },
  etiket: DEFAULT_ETIKET,
  duzen: DEFAULT_DUZEN,
  reyonOzel: {},
  markaLogo: DEFAULT_MARKA_LOGO,
  sus: 'oto',
  kurye: 'panelvan',
};

const HEX = /^#[0-9a-f]{6}$/i;
const ids = (a) => (Array.isArray(a) ? a.filter(x => typeof x === 'number' || (typeof x === 'string' && x)).slice(0, 500) : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
// Koordinat: sonlu sayı, mağaza sınırının çok dışına taşmaz; 1 cm'ye yuvarlanır
const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(lo, Math.min(hi, v)) * 100) / 100 : null);
const pt = (v) => {
  const o = obj(v);
  if (!o) return null;
  const x = num(o.x, -80, 80);
  const z = num(o.z, -160, 20);
  return x == null || z == null ? null : { x, z };
};
const idOk = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length > 0 && v.length < 64);
// Döndürülebilen öğe: nokta ve çeyrek tur (1-3; 0 yazılmaz)
const ptr = (v) => {
  const p = pt(v);
  if (!p) return null;
  const r = v.r;
  return Number.isInteger(r) && r >= 1 && r <= 3 ? { ...p, r } : p;
};

/** Etiket ayarı; partial: reyona özel ayarda yalnız verilen alanlar tutulur */
export function parseEtiket(v, partial = false) {
  const o = obj(v) || {};
  const out = partial ? {} : { ...DEFAULT_ETIKET, bilgi: { ...DEFAULT_ETIKET.bilgi } };
  if (ETIKET_STILLERI[o.stil]) out.stil = o.stil;
  if (o.renk === null && !partial) out.renk = null;
  else if (ETIKET_RENKLERI.includes(String(o.renk || '').toLowerCase())) out.renk = String(o.renk).toLowerCase();
  if (ETIKET_BOYUTLARI[o.boyut]) out.boyut = o.boyut;
  const b = obj(o.bilgi);
  if (b) {
    const bilgi = partial ? {} : out.bilgi;
    ETIKET_BILGI.forEach(({ key }) => { if (typeof b[key] === 'boolean') bilgi[key] = b[key]; });
    if (!partial || Object.keys(bilgi).length) out.bilgi = bilgi;
  }
  return out;
}

/** Bir reyonun etiketi: mağaza geneli + reyona özel ayar */
export function etiketOf(cfg, catId) {
  const base = cfg?.etiket || DEFAULT_ETIKET;
  const own = catId != null ? cfg?.reyonOzel?.[String(catId)]?.etiket : null;
  if (!own) return base;
  return { ...base, ...own, bilgi: { ...base.bilgi, ...(own.bilgi || {}) } };
}

function parseDuzen(v) {
  const o = obj(v) || {};
  const out = { reyon: {}, ada: pt(o.ada), sepet: ptr(o.sepet), pano: ptr(o.pano), saksi: null, afis: null };
  const r = obj(o.reyon);
  if (r) Object.keys(r).slice(0, 500).forEach(k => { const p = ptr(r[k]); if (p && k.length < 64) out.reyon[k] = p; });
  if (Array.isArray(o.saksi)) {
    out.saksi = o.saksi.slice(0, 80).map(s => { const p = pt(s); return p ? { ...p, t: SAKSILAR[s.t] ? s.t : 'bush' } : null; }).filter(Boolean);
  }
  if (Array.isArray(o.afis)) {
    out.afis = o.afis.slice(0, 60).map(a => {
      const x = obj(a);
      if (!x || !DUVARLAR.includes(x.d)) return null;
      const u = num(x.u, -160, 80);
      if (u == null) return null;
      return { d: x.d, u, pid: idOk(x.pid) ? x.pid : null, boyut: AFIS_BOYUT[x.boyut] ? x.boyut : 'o', cerceve: AFIS_CERCEVE[x.cerceve] ? x.cerceve : 'lacivert' };
    }).filter(Boolean);
  }
  return out;
}

function parseReyonOzel(v) {
  const o = obj(v) || {};
  const out = {};
  Object.keys(o).slice(0, 500).forEach(k => {
    const x = obj(o[k]);
    if (!x || k.length > 63) return;
    const r = {};
    if (SHELVES[x.raf]) r.raf = x.raf;
    if (obj(x.etiket)) {
      const e = parseEtiket(x.etiket, true);
      if (Object.keys(e).length) r.etiket = e;
    }
    if (Object.keys(r).length) out[k] = r;
  });
  return out;
}

/** Kaydedilmiş değeri doğrular; eksik/bozuk alanlar varsayılana döner. legacyOn: eski Müşteri Ekranı anahtarı */
export function parseMagaza3d(raw, legacyOn) {
  const out = {
    ...DEFAULT_MAGAZA3D,
    acik: legacyOn === false ? false : DEFAULT_MAGAZA3D.acik,
    renk: {},
    reyon: { sira: [], soguk: [], gizli: [] },
    goster: { ...DEFAULT_MAGAZA3D.goster },
    manav: { ...DEFAULT_MAGAZA3D.manav },
    etiket: parseEtiket(null),
    duzen: parseDuzen(null),
    reyonOzel: {},
    markaLogo: { ...DEFAULT_MARKA_LOGO },
  };
  let v;
  try { v = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { v = null; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  if (typeof v.acik === 'boolean') out.acik = v.acik;
  if (STORE_TYPES[v.tip]) out.tip = v.tip;
  if (THEMES[v.tema]) out.tema = v.tema;
  const r = v.renk && typeof v.renk === 'object' ? v.renk : {};
  for (const k of ['wall', 'ceiling', 'floorColor']) if (HEX.test(r[k] || '')) out.renk[k] = r[k].toLowerCase();
  if (FLOORS[r.floor]) out.renk.floor = r.floor;
  if (SHELVES[r.shelf]) out.renk.shelf = r.shelf;
  if (LIGHTS[r.light]) out.renk.light = r.light;
  const ry = v.reyon && typeof v.reyon === 'object' ? v.reyon : {};
  out.reyon = { sira: ids(ry.sira), soguk: ids(ry.soguk), gizli: ids(ry.gizli) };
  const g = v.goster && typeof v.goster === 'object' ? v.goster : {};
  for (const k of Object.keys(out.goster)) if (typeof g[k] === 'boolean') out.goster[k] = g[k];
  const mv = v.manav && typeof v.manav === 'object' ? v.manav : {};
  if (TENTES[mv.tente]) out.manav.tente = mv.tente;
  if (SAATLER[mv.saat]) out.manav.saat = mv.saat;
  out.etiket = parseEtiket(v.etiket);
  out.duzen = parseDuzen(v.duzen);
  out.reyonOzel = parseReyonOzel(v.reyonOzel);
  const ml = obj(v.markaLogo) || {};
  MARKA_LOGO.forEach(({ key }) => { if (typeof ml[key] === 'boolean') out.markaLogo[key] = ml[key]; });
  out.sus = SUSLER[v.sus] ? v.sus : susFromLegacy(v.yilbasi);
  if (KURYELER[v.kurye]) out.kurye = v.kurye;
  return out;
}

/** Sahnede kullanılacak son renkler: tema + ince ayar */
export function resolveTheme(cfg = DEFAULT_MAGAZA3D) {
  const t = THEMES[cfg.tema] || THEMES.ferah;
  const r = cfg.renk || {};
  return {
    wall: r.wall || t.wall,
    ceiling: r.ceiling || t.ceiling,
    floor: r.floor || t.floor,
    floorColor: r.floorColor || t.floorColor,
    shelf: r.shelf || t.shelf,
    light: r.light || t.light,
  };
}
