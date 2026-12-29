import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Ico } from '../icons';
import { Money } from '../Items';
import Barcode from '../Barcode';
import Packshot from '../Packshot';
import { fmtQty, fmtRate, kdvLabel } from '../cart';
import { nameText } from '../facts';

/*
 * Kasa gösterisinin ekranı (3D tarafı kasa.js): yazıcıdan çıkan fiş, okutma ilerlemesi, Siparişi Gönder.
 * Fiş satır satır yazılır (her "bip" bir satır); hepsi okununca ara toplam, indirim, KDV dökümü ve toplam gelir.
 * Tutarlar sepetle aynı hesaptan (cartLines, cartSum); gönderme Sepet paneliyle aynı yoldan (sendOrder.js).
 */

const when = (d) => `${d.toLocaleDateString('tr-TR')} · ${d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;

/** Fiş satırı: ad olduğu gibi; altında miktar × birim fiyat, KDV oranı; sağda eski tutar üstte, yeni altta */
function Line({ l, kdvOn }) {
  const u = String(l.unit || '').toLocaleLowerCase('tr-TR');
  const deal = l.saving > 0.004;
  const pct = deal && l.listTotal > 0 ? Math.round((l.saving / l.listTotal) * 100) : 0;
  const kdv = kdvOn ? kdvLabel(l) : '';
  return (
    <li className="s3k-line">
      <b className="s3k-name">{nameText(l.p.name)}</b>
      <span className="s3k-calc">
        <span>{fmtQty(l.qty)} {u} × <Money n={l.price} sym={l.pr.sembol} /></span>
        {(pct > 0 || kdv) && (
          <span className="s3k-tags">
            {pct > 0 && <em className="s3k-off">%{pct} indirim</em>}
            {kdv && <i>{kdv}</i>}
          </span>
        )}
      </span>
      <span className="s3k-sum">
        {deal && <s><Money n={l.listTotal} sym={l.pr.sembol} /></s>}
        <Money n={l.total} sym={l.pr.sembol} />
      </span>
    </li>
  );
}

export default function CheckoutShow({ kasa, lines, sum, siteName, customer, kdvOn, channels, mobile, onSkip, onSend, onEdit, onClose, onShift }) {
  const paperRef = useRef(null);
  const panelRef = useRef(null);
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const { phase, printed, sent, err } = kasa;
  const done = phase === 'ready' || phase === 'sending' || phase === 'sent';
  const shown = done ? lines : lines.slice(0, printed);
  const busy = phase === 'sending' ? kasa.kanal : null;
  const { wa, mail } = channels;

  // Yeni satır yazıldıkça kâğıt aşağı kayar (yazıcıdan çıkıyormuş gibi)
  useEffect(() => {
    const el = paperRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: mobile ? 'auto' : 'smooth' });
  }, [shown.length, phase, mobile]);

  // Panelin kapladığı yer motora bildirilir: sahnenin ortası kalan alana kayar
  const shift = useEffectEvent((x, y) => onShift(x, y));
  useEffect(() => {
    const el = panelRef.current;
    const root = el?.parentElement;
    if (!el || !root) return undefined;
    const measure = () => {
      const r = root.getBoundingClientRect();
      const p = el.getBoundingClientRect();
      const sheet = p.width > r.width * 0.7; // telefonda alttan açılan kâğıt
      if (sheet) shift(0, Math.max(0, r.bottom - p.top - 6));
      else shift(Math.max(0, r.right - p.left + 12), 0);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(root);
    measure();
    return () => { ro.disconnect(); shift(0, 0); };
  }, []);

  const total = lines.length;
  const pctDone = total ? Math.round((Math.min(printed, total) / total) * 100) : 0;
  const send = (kanal) => onSend(kanal, note);

  return (
    <section className={`s3k${mobile ? ' is-touch' : ''} is-${phase}`} ref={panelRef} aria-label="Kasa fişi">
      <div className="s3k-printer" aria-hidden="true"><i /></div>
      <button type="button" className="s3k-close" onClick={onClose} disabled={phase === 'sending'} aria-label="Kasadan ayrıl" title="Kasadan ayrıl (Esc)"><Ico.x size={16} /></button>

      <div className="s3k-paper" ref={paperRef}>
        <div className="s3k-sheet">
          <header className="s3k-head">
            <b>{siteName || 'Mağaza'}</b>
            <small>Sipariş fişi</small>
            <dl>
              <div><dt>Tarih</dt><dd>{when(kasa.at)}</dd></div>
              {customer?.name && <div><dt>Müşteri</dt><dd>{customer.name}</dd></div>}
            </dl>
          </header>

          <ol className="s3k-lines" aria-live="polite">
            {shown.map(l => <Line key={l.key} l={l} kdvOn={kdvOn} />)}
            {!done && <li className="s3k-wait" aria-hidden="true"><i /><i /><i /></li>}
          </ol>

          {done && (
            <div className="s3k-foot">
              <dl className="s3k-totals">
                {sum.saving > 0.004 && (
                  <>
                    <div><dt>Ara toplam</dt><dd><Money n={sum.listTotal} /></dd></div>
                    <div className="is-save"><dt>İndirim</dt><dd>−<Money n={sum.saving} /></dd></div>
                  </>
                )}
                {sum.hasKdv && (
                  <>
                    <div className="is-kdv"><dt>KDV hariç</dt><dd><Money n={sum.haric} /></dd></div>
                    {sum.kdv.map(k => (
                      <div key={k.rate} className="is-kdv"><dt>KDV %{fmtRate(k.rate)}</dt><dd><Money n={k.amount} /></dd></div>
                    ))}
                  </>
                )}
                <div className="is-total"><dt>Toplam{sum.hasKdv && <small>KDV dahil</small>}</dt><dd><Money n={sum.total} /></dd></div>
              </dl>
              {sent && (
                <div className="s3k-stamp" role="status">
                  <b>Sipariş alındı</b>
                  <span>#{sent.no} · {when(new Date(sent.at))}</span>
                </div>
              )}
              <p className="s3k-thanks">Teşekkür ederiz</p>
              <small className="s3k-legal">{total} kalem · Sipariş özetidir, mali değeri yoktur</small>
              {sent && (
                <div className="s3k-code">
                  <Barcode code={String(sent.no)} unit={2} height={46} label={`Sipariş numarası ${sent.no}`} />
                  <span>{String(sent.no).split('').join(' ')}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="s3k-act">
        {!done ? (
          <div className="s3k-prog">
            <span className="s3k-prog-txt">
              <b>{phase === 'go' ? 'Kasaya geçiliyor' : 'Ürünler okutuluyor'}</b>
              <small>{Math.min(printed, total)} / {total} kalem</small>
            </span>
            <button type="button" className="s3k-skip" onClick={onSkip}>Atla <Ico.chev size={15} /></button>
            <span className="s3k-bar" aria-hidden="true"><i style={{ width: `${pctDone}%` }} /></span>
          </div>
        ) : sent ? (
          <div className="s3k-done">
            <p className="s3k-done-txt">
              <span className="s3k-ok"><Ico.check size={16} /></span>
              <span><b>{sent.kanal === 'whatsapp' ? 'Siparişiniz hazır' : 'Siparişiniz gönderildi'}</b><small>{sent.kanal === 'whatsapp' ? "WhatsApp'ta Gönder'e basmanız yeterli" : `Sipariş no #${sent.no}`}</small></span>
            </p>
            <div className="s3k-send is-two">
              {sent.waUrl && <a className="cp-cta is-soft" href={sent.waUrl} target="_blank" rel="noreferrer"><Ico.whatsapp size={18} /> WhatsApp'ı aç</a>}
              <button type="button" className="cp-cta" onClick={onClose} autoFocus>Alışverişe dön</button>
            </div>
          </div>
        ) : (
          <>
            {noteOpen || note ? (
              <label className="s3k-note">
                <span>Not</span>
                <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} autoFocus={noteOpen && !note} disabled={!!busy} />
              </label>
            ) : null}
            {err && <p className="cp-err"><Ico.alert size={15} /> {err}</p>}
            {!wa && !mail ? (
              <p className="cp-err"><Ico.alert size={15} /> Sipariş kanalı ayarlanmamış. Yöneticinize haber verin.</p>
            ) : (
              <div className={`s3k-send${wa && mail ? ' is-two' : ''}`}>
                {wa && (
                  <button type="button" className="cp-cta is-wa" disabled={!!busy} onClick={() => send('whatsapp')}>
                    {busy === 'whatsapp' ? <span className="cp-spin" /> : <Ico.whatsapp size={19} />}
                    <span>{mail ? 'WhatsApp' : 'Siparişi WhatsApp ile gönder'}</span>
                  </button>
                )}
                {mail && (
                  <button type="button" className={`cp-cta${wa ? ' is-soft' : ''}`} disabled={!!busy} onClick={() => send('eposta')}>
                    {busy === 'eposta' ? <span className="cp-spin" /> : <Ico.mail size={18} />}
                    <span>{wa ? 'E-posta' : 'Siparişi e-posta ile gönder'}</span>
                  </button>
                )}
              </div>
            )}
            <div className="s3k-links">
              {!(noteOpen || note) && <button type="button" onClick={() => setNoteOpen(true)} disabled={!!busy}><Ico.note size={15} /> Not ekle</button>}
              <button type="button" onClick={onEdit} disabled={!!busy}><Ico.basket size={15} /> Sepeti düzenle</button>
              <button type="button" onClick={onClose} disabled={!!busy}>Alışverişe dön</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/**
 * Kasiyerin sözü: başının üstünde (konumu motor her karede verir). Gerçek veriden: indirimdeki bir ürün
 * "Göz at" ile yol tarifine döner.
 */
export function CashierSay({ elRef, say, dv, onGo }) {
  const h = say?.h;
  return (
    <div className={`s3k-say${say ? ' is-on' : ''}${h ? ' has-p' : ''}`} ref={elRef} aria-live="polite">
      {say && (
        <div className="s3k-say-in" key={say.id}>
          <p>{say.segs.map((s, i) => (s.k === 'b' ? <b key={i}>{s.t}</b> : s.k === 'deal' ? <em key={i}>{s.t}</em> : <span key={i}>{s.t}</span>))}</p>
          {h && (
            <div className="s3k-say-p">
              <span className="s3k-say-img"><Packshot src={h.p.image} dv={dv} name={h.name} /></span>
              <span className="s3k-say-txt">
                <b>{h.name}</b>
                <span>
                  {h.old != null && <s><Money n={h.old} sym={h.sym} /></s>}
                  <Money n={h.price} sym={h.sym} className={h.kind === 'indirim' ? 'is-deal' : ''} />
                  {h.pct > 0 && <em>%{h.pct}</em>}
                </span>
              </span>
              <button type="button" className="s3k-say-go" onClick={() => onGo(h.id)}>Göz at</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
