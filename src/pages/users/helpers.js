/* Kullanıcılar sayfası yardımcıları: sayfa/yetki listesi, avatar rengi, şifre üretici, kopyalama */

// Yönetim panelindeki sayfalar (id'ler arka uçtaki yetki adlarıyla aynı kalmalı)
export const PAGES = [
  { id: 'dashboard', label: 'Özet', hint: 'Ana ekran özeti ve istatistikler', icon: 'dashboard' },
  { id: 'products', label: 'Ürünler', hint: 'Fiyat listesi, stok ve kategoriler', icon: 'box' },
  { id: 'orders', label: 'Siparişler', hint: 'Gelen siparişleri görme ve müşteriye yazma', icon: 'receipt' },
  { id: 'customers', label: 'Müşteriler', hint: 'Müşteri hesapları ve iskontolar', icon: 'users' },
  { id: 'users', label: 'Kullanıcılar', hint: 'Ekip üyeleri ve yetkileri', icon: 'shield' },
  { id: 'settings', label: 'Ayarlar', hint: 'Site, marka ve genel ayarlar', icon: 'sliders' },
];
export const ALL_IDS = PAGES.map((p) => p.id);

// Tek tıkla uygulanan yetki şablonları
export const PRESETS = [
  { id: 'urun', label: 'Sadece Ürünler', pages: ['products'] },
  { id: 'satis', label: 'Satış Ekibi', pages: ['dashboard', 'products', 'orders', 'customers'] },
  { id: 'tam', label: 'Tam Yetki', pages: ALL_IDS },
];

// Sistem yöneticisi: yetkileri sabit, silinemez (eski kurallarla birebir aynı)
export const isSysAdmin = (u) => u.id === 1 || u.id === '1' || u.id === 'admin' || u.username === 'baran';

export const initialsOf = (s = '') =>
  s.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join('').toLocaleUpperCase('tr-TR') || '?';

// Sabit, yumuşak avatar tonları (logodan bağımsız); kullanıcı adına göre değişmez biçimde seçilir
const TINTS = [
  ['#eceffd', '#4455c4'],
  ['#e6f1fb', '#2b6aa6'],
  ['#f1ebfc', '#7143c9'],
  ['#fcebef', '#b83a56'],
  ['#fcf1e0', '#9c6014'],
  ['#ebeef2', '#475264'],
];
export function tintOf(key = '') {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
/** "Ali Yılmaz" → "aliyilmaz"; kullanılıyorsa sonuna sayı ekler */
export function suggestUsername(name, takenSet) {
  const base = name.trim().toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => TR[c]).replace(/[^a-z0-9]/g, '').slice(0, 24);
  if (!base) return '';
  let out = base;
  for (let i = 2; takenSet.has(out); i++) out = `${base}${i}`;
  return out;
}

// Karışmayan karakterler (0/O, 1/l/I yok); okunaklı "xxxx-xxxx" biçimi
const CH = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function genPassword() {
  const buf = new Uint32Array(8);
  crypto.getRandomValues(buf);
  const s = Array.from(buf, (n) => CH[n % CH.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

/** 0-4 arası basit güç puanı + etiket */
export function passScore(p = '') {
  if (!p) return { n: 0, label: '' };
  let n = 0;
  if (p.length >= 6) n++;
  if (p.length >= 9) n++;
  if ((/[a-z]/.test(p) && /[A-Z]/.test(p)) || /[^a-zA-Z0-9]/.test(p)) n++;
  if (/\d/.test(p) && /[a-zA-Z]/.test(p)) n++;
  return { n, label: ['Çok zayıf', 'Zayıf', 'Orta', 'İyi', 'Güçlü'][n] };
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
