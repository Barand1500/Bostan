/* Müşteriler sayfası yardımcıları: biçimlendirme, iskonto hesabı, avatar rengi */
import { foldTr } from '../../utils/turkishSearch';

export function formatPhoneDynamic(val) {
  let digits = String(val || '').replace(/\D/g, '');
  if (digits.startsWith('0')) {
    if (digits.length > 11) digits = digits.slice(0, 11);
    if (digits.length <= 4) return digits;
    if (digits.length <= 7) return `${digits.slice(0, 4)} ${digits.slice(4)}`;
    if (digits.length <= 9) return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 9)} ${digits.slice(9, 11)}`;
  }
  if (digits.length > 10) digits = digits.slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  if (digits.length <= 8) return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 8)} ${digits.slice(8, 10)}`;
}

export function formatPhone(val) {
  if (!val) return '';
  let cleaned = String(val).replace(/\D/g, '');
  if (cleaned.length === 10 && cleaned.startsWith('5')) cleaned = '0' + cleaned;
  if (cleaned.length >= 11) {
    return cleaned.slice(0, 11).replace(/(\d{4})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4');
  }
  return formatPhoneDynamic(val);
}

export const formatTaxId = (val) => (val ? String(val).replace(/\D/g, '') : '');
export const digitsOnly = (v) => String(v || '').replace(/\s/g, '');
export const trUpper = (v) => String(v || '').toLocaleUpperCase('tr-TR');

/** Zincirleme iskonto: "20+20" → 36, "10" → 10 */
export function parseDiscount(text) {
  const str = String(text || '0').trim();
  if (str.includes('+')) {
    const parts = str.split('+').map(p => parseFloat(p.trim())).filter(n => !isNaN(n) && n >= 0 && n <= 100);
    if (parts.length >= 2) {
      let remaining = 100;
      for (const p of parts) remaining = remaining * (1 - p / 100);
      return Math.round((100 - remaining) * 100) / 100;
    }
  }
  const n = parseFloat(str);
  return !isNaN(n) && n >= 0 ? Math.min(n, 100) : 0;
}

/** "20+20" → { rate: 36, chain: "20+20" } ; "10" → { rate: 10, chain: null } */
export function discountInfo(val) {
  const raw = String(val || '0').trim();
  const rate = parseDiscount(raw);
  return { rate, chain: raw.includes('+') ? raw : null };
}

export function displayDiscount(val) {
  const { rate, chain } = discountInfo(val);
  return chain ? `${chain} (%${rate})` : `%${rate}`;
}

export function initials(name) {
  const words = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0][0] || '?';
  const second = words.length > 1 ? words[1][0] : (words[0][1] || '');
  return trUpper(first + second);
}

/* Sabit, yumuşak avatar tonları (marka rengine bağlı değil) */
const TONES = [
  ['#eceffe', '#3a49b8'],
  ['#fdecf0', '#b02a5b'],
  ['#fff1de', '#a2570b'],
  ['#e6f3fc', '#1a66a3'],
  ['#f2ebfd', '#6a3bb5'],
  ['#e9eef3', '#445064'],
];
export function avatarTone(seed) {
  const s = String(seed ?? '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const [bg, fg] = TONES[h % TONES.length];
  return { '--cu-av-bg': bg, '--cu-av-fg': fg };
}

export function formatDate(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function randomPassword(len = 8) {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint32Array(len);
  (globalThis.crypto || window.crypto).getRandomValues(arr);
  return Array.from(arr, n => chars[n % chars.length]).join('');
}

export const norm = (v) => foldTr(v);

/** Kaydetmeden önce doğrulama; hata varsa mesaj, yoksa boş metin döner. */
export function validateCustomer(v, customers, selfId = null) {
  if (!v.name.trim() || !v.email.trim() || !v.password.trim()) {
    return 'Müşteri adı, e-posta ve şifre zorunludur.';
  }
  if (!/^\S+@\S+$/.test(v.email.trim())) {
    return 'Geçerli bir e-posta adresi girin.';
  }
  const others = customers.filter(c => c.id !== selfId);
  const email = v.email.trim().toLowerCase();
  if (others.some(c => (c.email || '').toLowerCase() === email)) {
    return `Bu e-posta adresi (${v.email.trim()}) zaten başka bir müşteriye kayıtlı.`;
  }
  const phone = digitsOnly(formatPhone(v.phone));
  if (phone && others.some(c => c.phone && digitsOnly(formatPhone(c.phone)) === phone)) {
    return `Bu telefon numarası (${formatPhone(v.phone)}) zaten sistemde kayıtlı.`;
  }
  const taxId = formatTaxId(v.taxId);
  if (taxId && others.some(c => c.taxId === taxId)) {
    return `Bu TC/VKN numarası (${taxId}) zaten sistemde kayıtlı.`;
  }
  return '';
}

/** Yalnızca çakışma denetimi (e-posta / telefon / VKN); çakışma varsa mesaj döner. */
export function dupField(field, raw, customers, selfId = null) {
  const others = customers.filter(c => c.id !== selfId);
  const v = String(raw || '').trim();
  if (!v) return '';
  if (field === 'email' && others.some(c => (c.email || '').toLowerCase() === v.toLowerCase())) {
    return 'Bu e-posta başka bir müşteride kayıtlı.';
  }
  if (field === 'phone') {
    const d = digitsOnly(formatPhone(v));
    if (d && others.some(c => c.phone && digitsOnly(formatPhone(c.phone)) === d)) return 'Bu telefon numarası başka bir müşteride kayıtlı.';
  }
  if (field === 'taxId') {
    const t = formatTaxId(v);
    if (t && others.some(c => c.taxId === t)) return 'Bu TC/VKN başka bir müşteride kayıtlı.';
  }
  return '';
}

/** Tek alan doğrulaması (satır içi düzenleme için). */
export function checkField(field, raw, customers, selfId = null) {
  const v = String(raw || '').trim();
  if (field === 'name' && !v) return 'Müşteri adı boş olamaz.';
  if (field === 'password' && !v) return 'Şifre boş olamaz.';
  if (field === 'email') {
    if (!v) return 'E-posta boş olamaz.';
    if (!/^\S+@\S+$/.test(v)) return 'Geçerli bir e-posta adresi girin.';
  }
  return dupField(field, raw, customers, selfId);
}
