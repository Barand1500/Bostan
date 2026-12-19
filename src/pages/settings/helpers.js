/* Ayarlar sayfası: sabitler ve saf yardımcı işlevler */

export const KUR_TURU_LABEL = {
  doviz_alis: 'Döviz Alış',
  doviz_satis: 'Döviz Satış',
  efektif_alis: 'Efektif Alış',
  efektif_satis: 'Efektif Satış',
};

export const DEFAULT_ISKONTO_SIRASI = ['urun', 'kategori', 'marka', 'musteri'];
export const ISKONTO_LABELS = {
  urun:     { icon: 'package', label: 'Ürün iskontosu',     short: 'Ürün',     desc: 'Ürün kartına doğrudan tanımlanan iskonto' },
  kategori: { icon: 'folder',  label: 'Kategori iskontosu', short: 'Kategori', desc: 'Ürünün ait olduğu kategoriye tanımlanan iskonto' },
  marka:    { icon: 'bookmark', label: 'Marka iskontosu',   short: 'Marka',    desc: 'Ürünün markasına tanımlanan iskonto' },
  musteri:  { icon: 'user',    label: 'Müşteri iskontosu',  short: 'Müşteri',  desc: 'Müşteriye doğrudan tanımlanan kişisel iskonto' },
};

export function parseIskontoSirasi(raw) {
  if (!raw) return DEFAULT_ISKONTO_SIRASI;
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr) && arr.length === 4 && arr.every(k => ISKONTO_LABELS[k])) return arr;
  } catch { /* varsayılana dön */ }
  return DEFAULT_ISKONTO_SIRASI;
}

/* ---------- Metin ---------- */

/** Aramada Türkçe karakterleri ve büyük/küçük harfi yok say */
export function fold(s) {
  return String(s || '')
    .toLocaleLowerCase('tr')
    .replace(/ç/g, 'c').replace(/ş/g, 's').replace(/ğ/g, 'g')
    .replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ı/g, 'i')
    .replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u')
    .trim();
}

export function formatSonGuncelleme(ts) {
  if (!ts) return '—';
  try {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch { return '—'; }
}

export function formatTarih(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatKur(kur) {
  const n = parseFloat(kur);
  if (!isFinite(n)) return '—';
  return n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

/* ---------- Doğrulama ---------- */

export const EPOSTA_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseEpostalar(text) {
  return String(text || '').split(/[,;\s]+/).filter(Boolean);
}

export function sadeceRakam(text) {
  return String(text || '').replace(/\D/g, '');
}

/* ---------- Görsel yükleme ---------- */

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const dataUrlBytes = (url) => {
  const i = url.indexOf(',');
  const b64 = i >= 0 ? url.slice(i + 1) : url;
  return Math.floor(b64.length * 3 / 4);
};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * Seçilen görseli sınır içinde tutar. Dosya zaten küçükse olduğu gibi okunur;
 * büyükse (SVG hariç) otomatik küçültülür, böylece kullanıcı elle boyutlandırmak zorunda kalmaz.
 * Dönüş: { ok:true, dataUrl, shrunk } veya { ok:false, error }
 */
export async function fitImage(file, { maxBytes, label = 'Görsel' }) {
  const kb = Math.round(maxBytes / 1024);
  const original = await readFileAsDataUrl(file);
  if (file.size <= maxBytes) return { ok: true, dataUrl: original, shrunk: false };
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/gif') {
    return { ok: false, error: `${label} dosyası en fazla ${kb} KB olabilir.` };
  }
  try {
    const img = await loadImage(original);
    const tries = [
      [1024, 'image/png'], [768, 'image/png'], [512, 'image/png'], [384, 'image/png'], [256, 'image/png'],
      [1024, 'image/webp', 0.86], [768, 'image/webp', 0.8], [512, 'image/webp', 0.72], [320, 'image/webp', 0.7],
    ];
    for (const [dim, type, q] of tries) {
      const scale = Math.min(1, dim / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      const out = canvas.toDataURL(type, q);
      if (out.startsWith(`data:${type}`) && dataUrlBytes(out) <= maxBytes) return { ok: true, dataUrl: out, shrunk: true };
    }
  } catch { /* küçültülemedi */ }
  return { ok: false, error: `${label} dosyası en fazla ${kb} KB olabilir.` };
}

/* ---------- Kategori ağacı ---------- */

/** Üst kategorisi listede olmayanları kök say; kardeşleri sıraya göre dizer */
export function buildTree(list) {
  const ids = new Set(list.map(k => k.id));
  const byParent = new Map();
  for (const k of list) {
    const key = k.parentId && ids.has(k.parentId) ? k.parentId : null;
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(k);
  }
  for (const arr of byParent.values()) arr.sort((a, b) => (a.sira - b.sira) || a.ad.localeCompare(b.ad, 'tr'));
  const out = [];
  const walk = (parent, depth) => {
    if (depth > 12) return;
    for (const k of byParent.get(parent) || []) {
      const kids = byParent.get(k.id) || [];
      out.push({ ...k, depth, childCount: kids.length });
      walk(k.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function descendantIds(list, id) {
  const out = new Set();
  const walk = (pid) => {
    for (const k of list) {
      if (k.parentId === pid && !out.has(k.id)) { out.add(k.id); walk(k.id); }
    }
  };
  walk(id);
  return out;
}

export function kategoriYolu(list, id) {
  const parts = [];
  let cur = list.find(k => k.id === id);
  let guard = 0;
  while (cur && guard++ < 12) {
    parts.unshift(cur.ad);
    cur = cur.parentId ? list.find(k => k.id === cur.parentId) : null;
  }
  return parts.join(' › ');
}

/** Kaydedilen firma adını ve favicon'u sekmeye uygular */
export function applyBrand(name, favicon) {
  if (favicon) {
    let link = document.querySelector("link[rel~='icon']");
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
    link.href = favicon;
  }
  if (name) document.title = name;
}
