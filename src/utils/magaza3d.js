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
];

export const DEFAULT_MAGAZA3D = {
  acik: true,
  tip: 'market',
  tema: 'ferah',
  renk: {},
  reyon: { sira: [], soguk: [], gizli: [] },
  goster: { kasiyer: true, ledYazi: true, anons: true, koli: true, afis: true, musteriler: true },
  manav: { tente: 'klasik', saat: 'gunduz' },
};

const HEX = /^#[0-9a-f]{6}$/i;
const ids = (a) => (Array.isArray(a) ? a.filter(x => typeof x === 'number' || (typeof x === 'string' && x)).slice(0, 500) : []);

/** Kaydedilmiş değeri doğrular; eksik/bozuk alanlar varsayılana döner. legacyOn: eski Müşteri Ekranı anahtarı */
export function parseMagaza3d(raw, legacyOn) {
  const out = {
    ...DEFAULT_MAGAZA3D,
    acik: legacyOn === false ? false : DEFAULT_MAGAZA3D.acik,
    renk: {},
    reyon: { sira: [], soguk: [], gizli: [] },
    goster: { ...DEFAULT_MAGAZA3D.goster },
    manav: { ...DEFAULT_MAGAZA3D.manav },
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
