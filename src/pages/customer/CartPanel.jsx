import { useEffect, useRef, useState } from 'react';
import { Ico } from './icons';
import { fmtNum } from './pricing';
import { defaultVisual } from './facts';
import { normalizeWhatsApp, whatsappText } from './cart';
import QtyControl from './QtyControl';

const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// Resmi olmayan üründe yöneticinin seçtiği varsayılan görsel (özel resim / paket / elma)
function Thumb({ p, dv }) {
  const [stage, setStage] = useState(0); // 0: ürünün görseli → 1: varsayılan görsel → 2: çizim işareti
  const own = stage === 0 && !!p.image;
  const src = own ? p.image : (stage < 2 && dv.url) || '';
  if (src) return <img key={own ? 'own' : 'def'} src={src} alt="" loading="lazy" decoding="async" onError={() => setStage(own && dv.url ? 1 : 2)} />;
  const Glyph = dv.kind === 'elma' ? Ico.apple : Ico.box;
  return <span className="cp-ph cp-ph-glyph"><Glyph size={26} stroke={1.5} /></span>;
}

function Money({ n, sym = '₺', className }) {
  const s = fmtNum(n);
  const i = s.lastIndexOf(',');
  return <span className={className}>{s.slice(0, i)}<small>{s.slice(i)} {sym}</small></span>;
}

/*
 * Sepet: kazanç kartı + satırlar + size özel öneriler + not → "Siparişi yolla"
 * → kanal seçimi (WhatsApp / e-posta, yöneticinin ayarladıkları) → "Sipariş yolda" damgası.
 */
function SuggestionStrip({ children }) {
  const rail = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  function move(direction) {
    const row = rail.current;
    const step = row.children[1].offsetLeft - row.children[0].offsetLeft;
    row.scrollBy({ left: direction * step });
  }

  useEffect(() => {
    const row = rail.current;
    const update = () => setEdges({
      start: row.scrollLeft <= 1,
      end: row.scrollLeft + row.clientWidth >= row.scrollWidth - 1,
    });
    const wheel = e => {
      if (e.ctrlKey || e.shiftKey || e.deltaX || !e.deltaY || !e.cancelable) return;
      const remaining = row.scrollWidth - row.clientWidth - row.scrollLeft;
      if (e.deltaY > 0 ? remaining <= 1 : row.scrollLeft <= 1) return;
      e.preventDefault();
      move(Math.sign(e.deltaY));
    };
    const observer = new ResizeObserver(update);
    observer.observe(row);
    row.addEventListener('scroll', update);
    row.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer.disconnect();
      row.removeEventListener('scroll', update);
      row.removeEventListener('wheel', wheel);
    };
  }, [children.length]);

  return (
    <section className="cp-sugg">
      <div className="cp-sugg-head">
        <h3>Bunlar da size özel fiyatlı</h3>
        {!(edges.start && edges.end) && <>
          <button type="button" disabled={edges.start} onClick={() => move(-1)} aria-label="Önceki öneri"><Ico.chev size={16} /></button>
          <button type="button" disabled={edges.end} onClick={() => move(1)} aria-label="Sonraki öneri"><Ico.chev size={16} /></button>
        </>}
      </div>
      <div className="cp-sugg-row" ref={rail}>{children}</div>
    </section>
  );
}

export default function CartPanel({ customer, siteName, siteSettings, lines, sum, suggestions, onQty, onClose, onSent, onBrowse, notify }) {
  const dv = defaultVisual(siteSettings);
  const [closing, setClosing] = useState(false);
  const [step, setStep] = useState('cart'); // cart → send → done
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null); // { no, total, saving, kanal, waUrl }
  const panelRef = useRef(null);

  const wa = normalizeWhatsApp(siteSettings?.siparis_whatsapp);
  const mail = (siteSettings?.siparis_eposta || '').trim();
  const hasChannel = !!(wa || mail);
  const okLines = lines.filter(l => !l.missing);
  const gone = lines.filter(l => l.missing);

  const close = () => { setClosing(true); setTimeout(onClose, 240); };
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { setClosing(true); setTimeout(onClose, 240); } };
    document.addEventListener('keydown', onKey);
    panelRef.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const payload = (kanal) => ({
    musteriId: customer.id,
    kanal,
    notlar: note.trim() || undefined,
    kalemler: okLines.map(l => ({
      urunId: l.pid, miktar: l.qty, birim: l.unit.toLocaleLowerCase('tr-TR'),
      birimFiyat: Math.round(l.price * 100) / 100, listeFiyat: Math.round(l.listPrice * 100) / 100,
      sembol: l.pr.sembol, kur: l.kur,
    })),
  });

  const send = async (kanal) => {
    setErr('');
    setBusy(kanal);
    // WhatsApp sekmesini tıklamanın içinde aç (açılır pencere engeline takılmasın), adresi sonra ver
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
      setDone({ no: data.no, total: sum.total, saving: sum.saving, kanal, waUrl, count: okLines.length });
      setStep('done');
      onSent();
    } catch {
      win?.close();
      setErr('Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.');
    } finally {
      setBusy(null);
    }
  };

  const goSend = () => {
    setErr('');
    if (!hasChannel) { notify('err', 'Sipariş kanalı henüz ayarlanmamış. Lütfen yöneticinize haber verin.'); return; }
    setStep('send');
  };

  /* ---------- Öneri şeridi ---------- */
  const strip = suggestions.length > 0 && (
    <SuggestionStrip>
        {suggestions.map(s => (
          <div key={s.p.id} className="cp-sugg-card">
            <div className="cp-sugg-img"><Thumb p={s.p} dv={dv} />{s.pr.badgeLabel && <em>{s.pr.badgeLabel}</em>}</div>
            <b>{s.p.name}</b>
            <span className="cp-sugg-price"><Money n={s.pr.finalPrice} sym={s.pr.sembol} /> <i>/ {s.unit.toLocaleLowerCase('tr-TR')}</i></span>
            <button type="button" onClick={(e) => onQty(s.p.id, s.unitKey, 1, e.currentTarget)} aria-label={`${s.p.name} sepete ekle`}><Ico.plus size={16} stroke={2.4} /></button>
          </div>
        ))}
    </SuggestionStrip>
  );

  let body;
  let foot = null;

  if (step === 'done' && done) {
    body = (
      <div className="cp-done">
        <div className="cp-done-stamp"><Ico.check size={44} stroke={2.6} /></div>
        <span className="cp-done-no">Sipariş yolda · #{done.no}</span>
        <h3>Teşekkürler{customer.name ? `, ${customer.name.split(' ')[0]}` : ''}!</h3>
        {done.kanal === 'eposta'
          ? <p>{done.count} kalemlik siparişiniz yöneticinin e-postasına ulaştı. En kısa sürede sizinle iletişime geçilecek.</p>
          : <p>WhatsApp'ta mesajınız hazır. <b>Gönder</b>'e basmanız yeterli; sipariş numaranız mesajda yazıyor.</p>}
        <div className="cp-done-sum">
          <span>Toplam</span><Money className="cp-done-total" n={done.total} />
          {done.saving > 0.004 && <span className="cp-done-save">Bu siparişte <b>{fmtNum(done.saving)} ₺</b> kazandınız</span>}
        </div>
        {done.waUrl && <a className="cp-link cp-center" href={done.waUrl} target="_blank" rel="noreferrer">WhatsApp açılmadıysa buraya dokunun</a>}
      </div>
    );
    foot = <button type="button" className="cp-btn cp-btn-red cp-btn-wide" onClick={() => { onBrowse(); close(); }}>Alışverişe devam et</button>;
  } else if (step === 'send') {
    body = (
      <div className="cp-send">
        <button type="button" className="cp-link cp-send-back" onClick={() => setStep('cart')}><Ico.chev size={14} className="cp-flip" /> sepete dön</button>
        <h3>Siparişiniz nasıl gitsin?</h3>
        <p className="cp-send-sum">{okLines.length} kalem · <b>{fmtNum(sum.total)} ₺</b>{sum.saving > 0.004 && <> · <span>{fmtNum(sum.saving)} ₺ kazanç</span></>}</p>
        {wa && (
          <button type="button" className="cp-channel is-wa" disabled={!!busy} onClick={() => send('whatsapp')}>
            <span className="cp-channel-ico"><Ico.whatsapp size={26} /></span>
            <span className="cp-channel-txt"><b>WhatsApp ile yolla</b><small>Sipariş listesi hazır mesaj olarak açılır, siz sadece Gönder'e basarsınız.</small></span>
            {busy === 'whatsapp' ? <span className="cp-spin" /> : <Ico.chev />}
          </button>
        )}
        {mail && (
          <button type="button" className="cp-channel is-mail" disabled={!!busy} onClick={() => send('eposta')}>
            <span className="cp-channel-ico"><Ico.mail size={24} /></span>
            <span className="cp-channel-txt"><b>E-postayla yolla</b><small>Sipariş doğrudan yöneticinin e-postasına gider, başka bir şey yapmanız gerekmez.</small></span>
            {busy === 'eposta' ? <span className="cp-spin" /> : <Ico.chev />}
          </button>
        )}
        {err && <p className="cp-err"><Ico.alert /> {err}</p>}
        {note.trim() && <p className="cp-send-note"><b>Notunuz:</b> {note.trim()}</p>}
      </div>
    );
  } else if (okLines.length === 0) {
    body = (
      <>
        <div className="cp-cart-empty">
          <div className="cp-empty-bag"><Ico.basket size={40} stroke={1.6} /></div>
          <h3>Sepetiniz boş</h3>
          <p>Ürünlerdeki <b>Sepete ekle</b> düğmesiyle başlayın.</p>
          <button type="button" className="cp-btn cp-btn-red" onClick={() => { onBrowse(); close(); }}>Ürünlere göz at</button>
        </div>
        {strip}
      </>
    );
  } else {
    body = (
      <>
        {sum.saving > 0.004 ? (
          <div className="cp-gain">
            <span className="cp-hand">bu sepette</span>
            <div className="cp-gain-num"><Money n={sum.saving} className="cp-gain-money" /> <span className="cp-gain-label">kazanıyorsunuz</span></div>
            <small>Liste fiyatı <s>{fmtNum(sum.listTotal)} ₺</s> yerine size özel <b>{fmtNum(sum.total)} ₺</b></small>
          </div>
        ) : suggestions.length > 0 && (
          <div className="cp-gain is-hint">
            <span className="cp-hand">ipucu</span>
            <div className="cp-gain-hint">Size özel fiyatlı <b>{suggestions.length} ürün</b> var, aşağıdan tek dokunuşla ekleyebilirsiniz.</div>
          </div>
        )}

        <ul className="cp-lines">
          {okLines.map((l, i) => (
            <li key={l.key} className={`cp-line${l.saving > 0 ? ' has-deal' : ''}`} style={{ '--i': Math.min(i, 10) }}>
              <div className="cp-line-img"><Thumb p={l.p} dv={dv} /></div>
              <div className="cp-line-main">
                <b>{l.p.name}</b>
                <span className="cp-line-unit">
                  {fmtNum(l.price)} {l.pr.sembol} / {l.unit.toLocaleLowerCase('tr-TR')}
                  {l.pr.carpan > 1 && ` (×${parseFloat(l.pr.carpan)} · ${fmtNum(l.pr.finalUnitPrice)} ${l.pr.sembol}/birim)`}
                  {l.saving > 0 && <em> · size özel</em>}
                </span>
                <QtyControl qty={l.qty} unit={l.unit} onChange={(n, el) => onQty(l.pid, l.unitKey, n, el)} compact />
              </div>
              <div className="cp-line-total">
                <Money key={l.total} n={l.total} sym={l.pr.sembol} className="cp-line-sum" />
                {l.saving > 0 && <s>{fmtNum(l.listTotal)} {l.pr.sembol}</s>}
              </div>
            </li>
          ))}
        </ul>
        {gone.length > 0 && <p className="cp-cart-gone"><Ico.alert size={16} /> {gone.length} ürün artık satışta değil, siparişe eklenmeyecek.</p>}

        {strip}

        <label className="cp-in cp-note">
          <span>Sipariş notu <i>(isteğe bağlı)</i></span>
          <textarea rows={2} value={note} onChange={e => setNote(e.target.value.slice(0, 500))} placeholder="Teslim saati, kasa tercihi, adres tarifi…" />
        </label>
        {siteSettings?.siparis_notu && <p className="cp-cart-info"><Ico.alert size={15} /> {siteSettings.siparis_notu}</p>}

        <div className="cp-totals">
          {sum.saving > 0.004 && <div><span>Liste fiyatıyla</span><s>{fmtNum(sum.listTotal)} ₺</s></div>}
          {sum.saving > 0.004 && <div className="is-save"><span>Size özel indirim</span><b>−{fmtNum(sum.saving)} ₺</b></div>}
          <div className="is-total"><span>Toplam</span><Money key={sum.total} n={sum.total} className="cp-totals-num" /></div>
          {sum.hasForeign && <p className="cp-totals-fx">Döviz fiyatlı ürünler güncel kurla TL'ye çevrildi.</p>}
        </div>
      </>
    );
    foot = (
      <button type="button" className="cp-btn cp-btn-red cp-btn-wide cp-sendbtn" onClick={goSend} disabled={!hasChannel}>
        <Ico.send size={18} /> {hasChannel ? <>Siparişi yolla <em>{fmtNum(sum.total)} ₺</em></> : 'Sipariş kanalı ayarlanmamış'}
      </button>
    );
  }

  return (
    <div className={`cp-layer${closing ? ' is-closing' : ''}`} role="dialog" aria-modal="true" aria-label="Sepetim">
      <div className="cp-scrim" onClick={close} />
      <aside className="cp-drawer cp-cart" ref={panelRef} tabIndex={-1}>
        <span className="cp-sheet-handle" aria-hidden="true" />
        <div className="cp-acc-top">
          <h2>{step === 'done' ? 'Sipariş' : 'Sepetim'}{step === 'cart' && okLines.length > 0 && <em className="cp-cart-count">{okLines.length} kalem</em>}</h2>
          <button type="button" className="cp-icon-btn" onClick={close} aria-label="Kapat"><Ico.x /></button>
        </div>
        <div className="cp-drawer-body">{body}</div>
        {foot && <footer className="cp-drawer-foot">{foot}</footer>}
      </aside>
    </div>
  );
}

