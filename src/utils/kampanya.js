/*
 * Duyuru Bandı ve Markaya Özel Kampanya Hero ayarları
 * site_settings.kampanya_ayarlari anahtarında JSON olarak saklanır.
 */

export const DUYURU_TONLAR = [
  { id: 'mavi', label: 'Mavi' },
  { id: 'yesil', label: 'Yeşil' },
  { id: 'turuncu', label: 'Turuncu' },
  { id: 'koyu', label: 'Koyu' },
];

export const HERO_TEMALAR = [
  { id: 'indigo', label: 'İndigo', swatch: 'linear-gradient(135deg, #3b4fe0, #6366f1)' },
  { id: 'zumrut', label: 'Zümrüt', swatch: 'linear-gradient(135deg, #0f766e, #10b981)' },
  { id: 'amber', label: 'Amber', swatch: 'linear-gradient(135deg, #b45309, #f59e0b)' },
  { id: 'mercan', label: 'Mercan', swatch: 'linear-gradient(135deg, #be123c, #f43f5e)' },
  { id: 'gece', label: 'Gece', swatch: 'linear-gradient(135deg, #111827, #334155)' },
];

export const DEFAULT_KAMPANYA = {
  duyuru: {
    acik: false,
    metin: '',
    ton: 'mavi',
    ozelRenk: '#4f63e0',
    kapatilabilir: true,
  },
  hero: {
    acik: false,
    akilliGizle: true,
    otomatikGecis: true,
    gecisSn: 6,
    kartlar: [],
  },
};

const HEX_RE = /^#[0-9a-f]{6}$/i;
export const cleanHex = (v, fallback = '#4f63e0') => (HEX_RE.test(String(v || '').trim()) ? String(v).trim().toLowerCase() : fallback);

export function hexToRgb(hex) {
  const h = cleanHex(hex).slice(1);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function isLightHex(hex) {
  const [r, g, b] = hexToRgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 > 175;
}

export function shiftHex(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return '#' + [clamp(r + amount), clamp(g + amount), clamp(b + amount)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function createBlankCampaign() {
  return {
    id: `kmp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    aktif: true,
    hedefTip: 'marka', // 'marka' | 'kategori' | 'firsatlar' | 'yok'
    hedefId: null,
    kapsam: 'vitrin_ve_hedef', // 'vitrin_ve_hedef' | 'sadece_hedef' | 'her_yerde'
    gorunum: 'kart',   // 'kart' | 'afis'
    rozet: 'FIRSAT',
    baslik: '',
    altYazi: '',
    butonYazi: 'Ürünleri Gör',
    tema: 'indigo',
    ozelRenk: '#4f63e0',
    gorsel: '',
    urunGoster: true,
    baslangic: '',
    bitis: '',
  };
}

export function normalizeCampaignCard(c, fallbackKapsam = 'vitrin_ve_hedef') {
  if (!c || typeof c !== 'object') return null;
  const hedefTip = ['marka', 'kategori', 'firsatlar', 'yok'].includes(c.hedefTip) ? c.hedefTip : 'marka';
  const hedefId = (hedefTip === 'marka' || hedefTip === 'kategori') && c.hedefId != null && c.hedefId !== ''
    ? Number(c.hedefId) || null
    : null;
  const kapsam = ['vitrin_ve_hedef', 'sadece_hedef', 'her_yerde'].includes(c.kapsam) ? c.kapsam : fallbackKapsam;
  return {
    id: String(c.id || `kmp_${Math.random().toString(36).slice(2, 8)}`),
    aktif: c.aktif !== false,
    hedefTip,
    hedefId,
    kapsam,
    gorunum: c.gorunum === 'afis' ? 'afis' : 'kart',
    rozet: String(c.rozet || '').slice(0, 48),
    baslik: String(c.baslik || '').slice(0, 140),
    altYazi: String(c.altYazi || '').slice(0, 240),
    butonYazi: String(c.butonYazi || '').slice(0, 40),
    tema: c.tema === 'ozel' ? 'ozel' : (HERO_TEMALAR.some((t) => t.id === c.tema) ? c.tema : 'indigo'),
    ozelRenk: cleanHex(c.ozelRenk, '#4f63e0'),
    gorsel: String(c.gorsel || '').trim(),
    urunGoster: c.urunGoster !== false,
    baslangic: /^\d{4}-\d{2}-\d{2}$/.test(String(c.baslangic || '')) ? String(c.baslangic) : '',
    bitis: /^\d{4}-\d{2}-\d{2}$/.test(String(c.bitis || '')) ? String(c.bitis) : '',
  };
}

export function parseKampanya(raw) {
  let obj = raw;
  if (typeof raw === 'string' && raw.trim()) {
    try { obj = JSON.parse(raw); } catch { obj = null; }
  }
  if (!obj || typeof obj !== 'object') {
    return {
      duyuru: { ...DEFAULT_KAMPANYA.duyuru },
      hero: { ...DEFAULT_KAMPANYA.hero, kartlar: [] },
    };
  }
  const d = obj.duyuru && typeof obj.duyuru === 'object' ? obj.duyuru : {};
  const h = obj.hero && typeof obj.hero === 'object' ? obj.hero : {};
  const fallbackKapsam = h.akilliGizle === false ? 'her_yerde' : 'vitrin_ve_hedef';
  const kartlar = Array.isArray(h.kartlar)
    ? h.kartlar.map((c) => normalizeCampaignCard(c, fallbackKapsam)).filter(Boolean)
    : [];
  const gecisSn = Math.min(15, Math.max(3, parseInt(h.gecisSn, 10) || 6));

  return {
    duyuru: {
      acik: !!d.acik,
      metin: String(d.metin || '').slice(0, 280),
      ton: d.ton === 'ozel' ? 'ozel' : (DUYURU_TONLAR.some((t) => t.id === d.ton) ? d.ton : 'mavi'),
      ozelRenk: cleanHex(d.ozelRenk, '#4f63e0'),
      kapatilabilir: d.kapatilabilir !== false,
    },
    hero: {
      acik: !!h.acik,
      akilliGizle: h.akilliGizle !== false,
      otomatikGecis: h.otomatikGecis !== false,
      gecisSn,
      kartlar,
    },
  };
}

/** Yerel YYYY-MM-DD tarihi */
export function localTodayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 'pasif' | 'planli' | 'bitti' | 'aktif' */
export function campaignState(card, today = localTodayIso()) {
  if (!card?.aktif) return 'pasif';
  if (card.baslangic && today < card.baslangic) return 'planli';
  if (card.bitis && today > card.bitis) return 'bitti';
  return 'aktif';
}

export function isCampaignVisible(card, today = localTodayIso()) {
  if (campaignState(card, today) !== 'aktif') return false;
  if (card.gorunum === 'afis') return !!(card.gorsel || card.baslik.trim());
  return !!(card.baslik.trim() || card.altYazi.trim() || card.gorsel);
}

export function formatEndDateTr(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (isNaN(dt)) return '';
  return `${dt.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}'a kadar`;
}

/** Duyuru metni için kısa anahtar (metin değişince kapatılan duyuru yeniden açılır) */
export function duyuruKey(metin) {
  let h = 0;
  const s = String(metin || '');
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return `cp_duyuru_off_${(h >>> 0).toString(36)}`;
}
