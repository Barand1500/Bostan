import { normalizeWhatsApp, whatsappText } from './cart';

/*
 * Sipariş gönderme: Sepet paneli ve 3D Mağaza'daki kasa aynı yolu kullanır.
 * Kanallar yöneticinin açtıklarıdır: WhatsApp numarası ve/veya sipariş e-postası (Ayarlar > Sipariş).
 */

const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Açık kanallar: { wa (numara ya da ''), mail (adres ya da '') } */
export function orderChannels(siteSettings) {
  return { wa: normalizeWhatsApp(siteSettings?.siparis_whatsapp), mail: (siteSettings?.siparis_eposta || '').trim() };
}

function payload({ customer, kanal, note, lines }) {
  return {
    musteriId: customer.id,
    kanal,
    notlar: note || undefined,
    kalemler: lines.map(l => ({
      urunId: l.pid, miktar: l.qty, birim: l.unit.toLocaleLowerCase('tr-TR'),
      carpan: Number(l.pr?.carpan) > 0 ? Number(l.pr.carpan) : (Number(l.p?.carpan) > 0 ? Number(l.p.carpan) : 1),
      birimFiyat: Math.round(l.price * 100) / 100, listeFiyat: Math.round(l.listPrice * 100) / 100,
      sembol: l.pr.sembol, kur: l.kur, kdvOran: l.kdvRate, kdvDahil: l.kdvDahil,
    })),
  };
}

/**
 * Siparişi gönderir. Tıklamanın içinde çağrılmalı: WhatsApp sekmesi ilk adımda açılır (açılır pencere engeline takılmasın),
 * adresi sipariş numarası gelince verilir.
 * lines: sepetin geçerli satırları (stokta olmayanlar çıkarılmış). Dönen: { order } ya da { error }
 */
export async function sendOrder({ kanal, customer, siteName, siteSettings, lines, sum, note = '' }) {
  const win = kanal === 'whatsapp' ? window.open('', '_blank') : null;
  const text = note.trim();
  try {
    const res = await post('/api/siparis', payload({ customer, kanal, note: text, lines }));
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      win?.close();
      return { error: data.error || 'Sipariş gönderilemedi. Lütfen tekrar deneyin.' };
    }
    let waUrl = null;
    if (kanal === 'whatsapp') {
      const { wa } = orderChannels(siteSettings);
      const msg = whatsappText({ no: data.no, siteName, customer, lines, sum, note: text });
      waUrl = `https://wa.me/${wa}?text=${encodeURIComponent(msg)}`;
      if (win) win.location.replace(waUrl); else window.location.assign(waUrl);
    }
    return {
      order: {
        no: data.no, at: new Date().toISOString(), kanal, waUrl,
        total: sum.total, saving: sum.saving, count: lines.length,
        items: lines.map(l => ({ pid: l.pid, unitKey: l.unitKey, qty: l.qty })),
      },
    };
  } catch {
    win?.close();
    return { error: 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.' };
  }
}
