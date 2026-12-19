// Giriş ekranı yardımcıları

export const API_URL = '/api';

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const isDesktop = () =>
  typeof window !== 'undefined' && window.matchMedia('(min-width: 861px)').matches;

export const hasFinePointer = () =>
  typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;

/** Yazılan değerin ne olduğunu tahmin eder; alanın yanında küçük bir etiket olarak gösterilir. */
export function detectIdentity(value) {
  const v = value.trim();
  if (!v) return null;
  if (v.includes('@')) return 'E-posta';
  const digits = v.replace(/[\s()+-]/g, '');
  if (/^\d+$/.test(digits)) {
    if (digits.length === 10 && digits.startsWith('5')) return 'Telefon';
    if (digits.length === 11 && digits.startsWith('05')) return 'Telefon';
    if (digits.length === 10) return 'Vergi no';
    if (digits.length === 11) return 'TC kimlik';
    return 'Numara';
  }
  return 'Kullanıcı adı';
}

const fmtPrice = (n) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const priceText = (p) =>
  p.pbSembol && p.pbSembol !== '₺' ? `${p.pbSembol}${fmtPrice(p.price)}` : `${fmtPrice(p.price)} ₺`;

export const firstName = (full) => (full || '').trim().split(/\s+/)[0] || '';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
