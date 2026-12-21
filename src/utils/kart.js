/* Firma kartı: herkese açık sayfa adresi ve ayar okuma yardımcıları */

export const KART_YOLU = '/kart';

/**
 * Yazılan site adresini düzenler: https:// ekler, sondaki / ve /kart'ı atar.
 * Geçersizse null, boşsa '' döner.
 */
export function normalizeSiteAdresi(raw) {
  let v = String(raw || '').trim();
  if (!v) return '';
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  try {
    const u = new URL(v);
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    const path = u.pathname.replace(/\/+$/, '').replace(/\/kart$/i, '');
    return `${u.origin}${path}`;
  } catch {
    return null;
  }
}

/** QR'a yazılacak tam bağlantı (adres geçersiz/boşsa '') */
export function kartLink(raw) {
  const base = normalizeSiteAdresi(raw);
  return base ? `${base}${KART_YOLU}` : '';
}

/** Kayıtlı ayarlardan kart ayarları (eksikse varsayılanlarla) */
export function kartAyarlari(s) {
  const x = s || {};
  return {
    acik: x.kart_acik === '1',
    adres: x.kart_site_adresi || '',
    tanitim: x.kart_tanitim || '',
    telefon: x.kart_telefon || '',
    konum: x.kart_adres || '',
    stokGizle: x.kart_stok_gizle === '1',
    fiyatGoster: x.kart_fiyat_goster !== '0',
  };
}
