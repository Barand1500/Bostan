// Müşteri ekranı tek tasarımdır; eski kayıtlardaki "tasarim" alanı okunmaz, ilk kayıtta düşer.
export const DEFAULT_MUSTERI_GORUNUM = {
  stok_kodu: true,
  barkod: false,
  koli_ici_adet: true,
  adet_gr: true,
  aciklama: true,
  stok_miktari: false,
  kdv: true,
  son_guncelleme: true,
  fiyat_gosterim: 'birim', // 'birim' (Adet fiyatı, sepette çarpanlı) veya dinamik birim adı ('Koli', 'Paket', 'Poşet'...)
  stoksuz: 'goster',        // 'goster' (soluk, "Stokta Yok" etiketiyle, en sonda) | 'gizle' (hiç görünmez)
  magaza3d: true,           // müşteri ekranında "3D Mağaza" düğmesi; kapalıyken hiç görünmez
};

export const MUSTERI_GORUNUM_FIELDS = [
  { key: 'stok_kodu', icon: '🔢', label: 'Ürün Kodu', desc: 'Ürün kartında ve listede ürün kodunu göster' },
  { key: 'barkod', icon: '📊', label: 'Barkod', desc: 'Ürün kartında ve listede barkod numarasını göster' },
  { key: 'koli_ici_adet', icon: '📦', label: 'Koli İçi Adet', desc: 'Ürün künyesinde koli içi adedi göster' },
  { key: 'adet_gr', icon: '⚖️', label: 'Adet Gramaj (Gr)', desc: 'Ürün gramaj/ağırlık bilgisini göster' },
  { key: 'aciklama', icon: '📝', label: 'Ürün Açıklaması', desc: 'Varsa ürünün kısa açıklamasını adının altında göster' },
  { key: 'stok_miktari', icon: '📈', label: 'Stok/Envanter', desc: 'Pozitif stok miktarını sayısal olarak göster' },
  { key: 'kdv', icon: '🧾', label: 'KDV Oranı & Durumu', desc: 'KDV yüzdesi ve Dahil/Hariç bilgisini göster' },
  { key: 'son_guncelleme', icon: '🕐', label: 'Son Güncelleme Tarihi', desc: 'Kart altında ve listede son güncelleme tarihini göster' },
];

export function parseMusteriGorunum(raw) {
  if (!raw) return { ...DEFAULT_MUSTERI_GORUNUM };
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const merged = { ...DEFAULT_MUSTERI_GORUNUM };
      for (const key of Object.keys(DEFAULT_MUSTERI_GORUNUM)) {
        if (key === 'fiyat_gosterim') {
          if (typeof parsed.fiyat_gosterim === 'string' && parsed.fiyat_gosterim.trim()) {
            merged.fiyat_gosterim = parsed.fiyat_gosterim.trim();
          }
        } else if (key === 'stoksuz') {
          if (parsed.stoksuz === 'goster' || parsed.stoksuz === 'gizle') merged.stoksuz = parsed.stoksuz;
        } else if (typeof parsed[key] === 'boolean') {
          merged[key] = parsed[key];
        }
      }
      return merged;
    }
  } catch { /* varsayılana dön */ }
  return { ...DEFAULT_MUSTERI_GORUNUM };
}
