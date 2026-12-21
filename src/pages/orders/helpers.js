/* Siparişler sayfası yardımcıları: para/tarih biçimi, gün gruplama, müşteriye yazma bağlantıları */
export { initials, avatarTone } from '../customers/helpers';

export const nf = (n, d = 2) => Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const money = (n) => `${nf(n)} ₺`;
// Büyük sayıları kısa yaz (kutucuklarda): 1.250.000 → 1,3 Mn
export const short = (n) => {
  const v = Number(n || 0);
  if (v >= 1e6) return `${nf(v / 1e6, 1)} Mn`;
  return nf(v, 0);
};

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
export const timeOf = (d) => { const x = new Date(d); return `${pad(x.getHours())}:${pad(x.getMinutes())}`; };
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
export const fullDate = (d) => { const x = new Date(d); return `${x.getDate()} ${MONTHS[x.getMonth()]} ${x.getFullYear()}, ${timeOf(x)}`; };
export const shortDay = (d) => { const x = new Date(d); return `${x.getDate()} ${MONTHS[x.getMonth()].slice(0, 3)}`; };

export function dayLabel(key) {
  const [y, m, d] = key.split('-').map(Number);
  const x = new Date(y, m - 1, d);
  const t = new Date();
  const diff = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - x) / 86400000);
  if (diff === 0) return 'Bugün';
  if (diff === 1) return 'Dün';
  return `${d} ${MONTHS[m - 1]} ${DAYS[x.getDay()]}`;
}

export function ago(d) {
  const s = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 1000));
  if (s < 60) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
  return `${Math.floor(s / 86400)} gün önce`;
}

export const norm = (s) => String(s || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');

/** Gün gün gruplar (liste zaten en yeni önce); her grup için adet ve ciro hesaplar */
export function groupByDay(orders) {
  const map = new Map();
  for (const o of orders) {
    const k = dayKey(o.tarih);
    if (!map.has(k)) map.set(k, { key: k, label: dayLabel(k), items: [], total: 0 });
    const g = map.get(k);
    g.items.push(o);
    g.total += o.toplam;
  }
  return [...map.values()];
}

/** Son n günün (bugün dahil) sipariş sayısı ve cirosu */
export function lastDays(orders, n = 14) {
  const out = [];
  const t = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(t.getFullYear(), t.getMonth(), t.getDate() - i);
    out.push({ key: dayKey(x), date: x, count: 0, total: 0, today: i === 0 });
  }
  const idx = new Map(out.map((d, i) => [d.key, i]));
  for (const o of orders) {
    const i = idx.get(dayKey(o.tarih));
    if (i != null) { out[i].count += 1; out[i].total += o.toplam; }
  }
  return out;
}

export const itemCount = (o) => o.kalemler.length;

// ---------- Müşteriye yazma ----------
/** 0532 123 45 67 → 905321234567 (WhatsApp biçimi) */
export function waNumber(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = `9${d}`;
  else if (d.length === 10) d = `90${d}`;
  return d;
}
export const waLink = (tel, text) => `https://wa.me/${waNumber(tel)}?text=${encodeURIComponent(text)}`;
export const mailLink = (to, subject, body) => `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
export const firstName = (ad) => String(ad || '').trim().split(/\s+/)[0] || '';

/** Hazır mesajlar: tek tıkla metne dolar, istenirse düzenlenir */
export const TEMPLATES = [
  { id: 'aldik', label: 'Aldık', text: (o) => `Merhaba ${firstName(o.musteri?.ad)}, #${o.no} numaralı siparişinizi aldık, teşekkür ederiz.` },
  { id: 'hazir', label: 'Hazırlanıyor', text: (o) => `Merhaba ${firstName(o.musteri?.ad)}, #${o.no} numaralı siparişiniz hazırlanıyor. Hazır olunca haber vereceğiz.` },
  { id: 'yolda', label: 'Yola çıktı', text: (o) => `Merhaba ${firstName(o.musteri?.ad)}, #${o.no} numaralı siparişiniz yola çıktı.` },
  { id: 'eksik', label: 'Eksik ürün var', text: (o) => `Merhaba ${firstName(o.musteri?.ad)}, #${o.no} numaralı siparişinizdeki bazı ürünler şu an stokta yok. Size alternatif önerebilir miyiz?` },
  { id: 'teslim', label: 'Teslim edildi', text: (o) => `Merhaba ${firstName(o.musteri?.ad)}, #${o.no} numaralı siparişiniz teslim edildi. Bizi tercih ettiğiniz için teşekkürler.` },
];

/** Panoya kopyalanacak sipariş özeti */
export function summaryText(o, siteName = '') {
  const lines = o.kalemler.map((k) => `• ${k.ad} — ${nf(k.miktar, k.miktar % 1 ? 2 : 0)} ${k.birim} × ${nf(k.birimFiyat)} ${k.sembol} = ${nf(k.tutar)} ${k.sembol}`);
  return [
    `${siteName ? `${siteName} · ` : ''}Sipariş #${o.no} · ${fullDate(o.tarih)}`,
    `Müşteri: ${o.musteri?.ad || '—'}${o.musteri?.telefon ? ` · ${o.musteri.telefon}` : ''}`,
    '',
    ...lines,
    '',
    `Toplam: ${money(o.toplam)}`,
    ...(o.notlar ? ['', `Not: ${o.notlar}`] : []),
  ].join('\n');
}
