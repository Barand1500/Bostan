import { useEffect, useRef, useState } from 'react';
import { Ico } from './icons';
import { fmtNum } from './pricing';
import { fmtQty, fmtRate, kdvLabel, normalizeWhatsApp, whatsappText } from './cart';
import { nameText } from './facts';
import { Money } from './Items';
import Packshot from './Packshot';
import QtyControl from './QtyControl';

/*
 * Sepet. Geniş ekranda sağda açık durur (alışverişe devam edilirken dolduğu görülür),
 * telefonda alttan açılır ve aşağı çekilince kapanır.
 * Satır: çerçeveli resim, ad, "Koli · 315,84 ₺", "1 koli = 12 adet", miktar, sağda eski tutar üstte / yeni altta.
 * Gönder: yöneticinin açtığı kanallar (WhatsApp / e-posta) doğrudan düğme; ara adım yok.
 */
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const cap = (s) => { const t = String(s || ''); return t.charAt(0).toLocaleUpperCase('tr-TR') + t.slice(1); };

export default function CartPanel({ dock, customer, siteName, siteSettings, dv, kdvOn = true, lines, sum, onQty, onRemove, onClose, onSent, lastOrder, onReorder }) {
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState('');
  const [closing, setClosing] = useState(false);
  const panelRef = useRef(null);
  const drag = useRef(null);

  const wa = normalizeWhatsApp(siteSettings?.siparis_whatsapp);
  const mail = (siteSettings?.siparis_eposta || '').trim();
  const okLines = lines.filter(l => !l.missing);
  const gone = lines.filter(l => l.missing);
  // Siparişe girmeyenler: stokta olmayanlar ve satıştan kaldırılmış (silinmiş) ürünler
  const goneOut = gone.filter(l => l.p).length;
  const goneDel = gone.length - goneOut;
  const goneText = [goneOut ? `${goneOut} ürün stokta yok` : '', goneDel ? `${goneDel} ürün artık satışta değil` : ''].filter(Boolean).join(', ');

  const close = () => {
    if (dock) { onClose(); return; }
    setClosing(true);
    setTimeout(onClose, 260);
  };

  useEffect(() => {
    if (dock) return undefined;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') { setClosing(true); setTimeout(onClose, 260); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dock, onClose]);

  const payload = (kanal) => ({
    musteriId: customer.id,
    kanal,
    notlar: note.trim() || undefined,
    kalemler: okLines.map(l => ({
      urunId: l.pid, miktar: l.qty, birim: l.unit.toLocaleLowerCase('tr-TR'),
      birimFiyat: Math.round(l.price * 100) / 100, listeFiyat: Math.round(l.listPrice * 100) / 100,
      sembol: l.pr.sembol, kur: l.kur, kdvOran: l.kdvRate, kdvDahil: l.kdvDahil,
    })),
  });

  const send = async (kanal) => {
    if (!okLines.length || busy) return;
    setErr('');
    setBusy(kanal);
    // WhatsApp sekmesi tıklamanın içinde açılır (açılır pencere engeline takılmasın), adresi sonra verilir
    const win = kanal === 'whatsapp' ? window.open('', '_blank') : null;
    try {
      const res = await post('/api/siparis', payload(kanal));
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        win?.close();
        setErr(data.error || 'Sipariş gönderilemedi. Lütfen tekrar deneyin.');
        return;
      }
      let waUrl = null;
      if (kanal === 'whatsapp') {
        const text = whatsappText({ no: data.no, siteName, customer, lines: okLines, sum, note: note.trim() });
        waUrl = `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;
        if (win) win.location.replace(waUrl); else window.location.assign(waUrl);
      }
      onSent({
        no: data.no, at: new Date().toISOString(), kanal, waUrl,
        total: sum.total, saving: sum.saving, count: okLines.length,
        items: okLines.map(l => ({ pid: l.pid, unitKey: l.unitKey, qty: l.qty })),
      });
    } catch {
      win?.close();
      setErr('Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.');
    } finally {
      setBusy(null);
    }
  };

  // Telefonda tutamaktan aşağı çekince kapanır
  const onDown = (e) => {
    if (dock || e.button !== 0 || e.target.closest('button')) return;
    const sheet = panelRef.current;
    if (!sheet) return;
    drag.current = { y0: e.clientY, t0: e.timeStamp, dy: 0 };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    sheet.style.transition = 'none';
  };
  const onMove = (e) => {
    const g = drag.current;
    if (!g) return;
    g.dy = Math.max(0, e.clientY - g.y0);
    panelRef.current.style.transform = `translateY(${g.dy}px)`;
  };
  const onUp = (e) => {
    const g = drag.current;
    drag.current = null;
    const sheet = panelRef.current;
    if (!g || !sheet) return;
    sheet.style.transition = '';
    const v = g.dy / Math.max(1, e.timeStamp - g.t0);
    if (g.dy > sheet.offsetHeight * 0.3 || v > 0.6) { sheet.style.transform = 'translateY(100%)'; setTimeout(onClose, 220); }
    else sheet.style.transform = '';
  };

  const empty = lines.length === 0;
  const reorderable = lastOrder && Array.isArray(lastOrder.items) && lastOrder.items.length > 0;

  const panel = (
    <aside className={`cp-cart${dock ? ' is-dock' : ' is-sheet'}${closing ? ' is-closing' : ''}`} ref={panelRef} tabIndex={-1} aria-label="Sepet">
      <header className="cp-cart-head" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        {!dock && <span className="cp-handle" aria-hidden="true" />}
        <h2><Ico.basket size={20} /> Sepet {okLines.length > 0 && <em>{okLines.length}</em>}</h2>
        <button type="button" className="cp-icon" onClick={close} aria-label="Sepeti kapat">{dock ? <Ico.x size={18} /> : <Ico.down size={20} />}</button>
      </header>

      {empty ? (
        <div className="cp-cart-empty">
          <span className="cp-empty-ico"><Ico.basket size={30} stroke={1.6} /></span>
          <p>Sepetiniz boş</p>
          {reorderable && (
            <button type="button" className="cp-reorder" onClick={onReorder}>
              <Ico.refresh size={16} />
              <span><b>Son siparişi tekrarla</b><small>#{lastOrder.no} · {lastOrder.items.length} kalem</small></span>
            </button>
          )}
        </div>
      ) : (
        <div className="cp-cart-body">
          <ul className="cp-lines">
            {okLines.map(l => {
              const u = String(l.unit || '').toLocaleLowerCase('tr-TR');
              // Alt satır: koli içi ve kartla aynı KDV etiketi ("%20 KDV hariç")
              const pack = [l.pr.carpan > 1 ? `1 ${u} = ${fmtQty(l.pr.carpan)} adet` : '', kdvOn ? kdvLabel(l) : ''].filter(Boolean).join(' · ');
              return (
                <li key={l.key} className="cp-line">
                  <span className="cp-line-img"><Packshot src={l.p.image} dv={dv} name={l.p.name} /></span>
                  <div className="cp-line-main">
                    <b className="cp-line-name">{nameText(l.p.name)}</b>
                    <span className="cp-line-unit">{cap(u)} · <Money n={l.price} sym={l.pr.sembol} /></span>
                    {pack && <span className="cp-line-pack">{pack}</span>}
                    <QtyControl qty={l.qty} unit={u} variant="line" onChange={(n, el) => onQty(l.pid, l.unitKey, n, el)} />
                  </div>
                  <div className="cp-line-sum">
                    {l.saving > 0.004 && <s><Money n={l.listTotal} sym={l.pr.sembol} /></s>}
                    <Money n={l.total} sym={l.pr.sembol} />
                  </div>
                </li>
              );
            })}
          </ul>

          {gone.length > 0 && (
            <div className="cp-gone">
              <p><Ico.alert size={15} /> {goneText}; siparişe eklenmez</p>
              <button type="button" className="cp-link" onClick={() => gone.forEach(l => onRemove(l.pid, l.unitKey))}>Kaldır</button>
            </div>
          )}

          {noteOpen || note ? (
            <label className="cp-note">
              <span>Not</span>
              <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} autoFocus={noteOpen && !note} />
            </label>
          ) : (
            <button type="button" className="cp-note-add" onClick={() => setNoteOpen(true)}><Ico.note size={16} /> Not ekle</button>
          )}
          {siteSettings?.siparis_notu && <p className="cp-cart-info"><Ico.alert size={14} /> {siteSettings.siparis_notu}</p>}
        </div>
      )}

      {!empty && (
        <footer className="cp-cart-foot">
          <dl className="cp-sum">
            {sum.saving > 0.004 && (
              <>
                <div><dt>Ara toplam</dt><dd><Money n={sum.listTotal} /></dd></div>
                <div className="is-save"><dt>İndirim</dt><dd>−<Money n={sum.saving} /></dd></div>
              </>
            )}
            {/* KDV dökümü: Ayarlar'da KDV gösterimi kapalı olsa da görünür (kartta KDV hariç fiyatı gören müşteri farkı anlasın) */}
            {sum.hasKdv && (
              <>
                <div className="is-kdv is-first"><dt>KDV hariç</dt><dd><Money n={sum.haric} /></dd></div>
                {sum.kdv.map(k => (
                  <div key={k.rate} className="is-kdv"><dt>KDV %{fmtRate(k.rate)}</dt><dd><Money n={k.amount} /></dd></div>
                ))}
              </>
            )}
            <div className="is-total"><dt>Toplam{sum.hasKdv && <small>KDV dahil</small>}</dt><dd><Money n={sum.total} /></dd></div>
          </dl>
          {err && <p className="cp-err"><Ico.alert size={15} /> {err}</p>}
          {!wa && !mail ? (
            <p className="cp-err"><Ico.alert size={15} /> Sipariş kanalı ayarlanmamış. Yöneticinize haber verin.</p>
          ) : (
            <div className={`cp-send${wa && mail ? ' is-two' : ''}`}>
              {wa && (
                <button type="button" className="cp-cta is-wa" disabled={!!busy || !okLines.length} onClick={() => send('whatsapp')}>
                  {busy === 'whatsapp' ? <span className="cp-spin" /> : <Ico.whatsapp size={19} />}
                  <span>{mail ? 'WhatsApp' : `WhatsApp ile gönder · ${fmtNum(sum.total)} ₺`}</span>
                </button>
              )}
              {mail && (
                <button type="button" className={`cp-cta${wa ? ' is-soft' : ''}`} disabled={!!busy || !okLines.length} onClick={() => send('eposta')}>
                  {busy === 'eposta' ? <span className="cp-spin" /> : <Ico.mail size={18} />}
                  <span>{wa ? 'E-posta' : `E-posta ile gönder · ${fmtNum(sum.total)} ₺`}</span>
                </button>
              )}
            </div>
          )}
        </footer>
      )}
    </aside>
  );

  if (dock) return panel;
  return (
    <div className={`cp-layer cp-layer-cart${closing ? ' is-closing' : ''}`} role="dialog" aria-modal="true" aria-label="Sepet">
      <div className="cp-scrim" onClick={close} />
      {panel}
    </div>
  );
}
