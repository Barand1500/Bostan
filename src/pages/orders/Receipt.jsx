import { useState } from 'react';
import useCopy from '../customers/useCopy';
import { formatPhone } from '../customers/helpers';
import { avatarTone, fullDate, initials, mailLink, money, nf, summaryText, TEMPLATES, waLink, waNumber } from './helpers';
import { I } from './icons';

// Sipariş numarasından türeyen süs barkodu (yalnızca görsel)
function Barcode({ code }) {
  const digits = String(code).split('').map((c) => (parseInt(c, 10) || 0));
  // her rakam 4 çubuk üretir (1–3 birim kalınlık); başta ve sonda koruma çubukları
  const seq = [1, 1, 1, ...digits.flatMap((d, k) => [0, 1, 2, 3].map((i) => 1 + ((d * 7 + k * 3 + i * 5 + (d >> 1)) % 3))), 1, 1, 1];
  let x = 0;
  const bars = [];
  seq.forEach((w, i) => { if (i % 2 === 0) bars.push(<rect key={i} x={x} y="0" width={w} height="34" />); x += w + (i % 2 === 0 ? 1 : 0.8); });
  return <svg className="or-barcode" viewBox={`0 0 ${x} 34`} preserveAspectRatio="none" aria-hidden="true" fill="currentColor">{bars}</svg>;
}

const qty = (n) => nf(n, n % 1 ? 2 : 0);

/** Fiş kağıdı: ekranda ve yazdırmada aynı */
export function Paper({ o, siteName, logo, imgOf, isNew }) {
  const m = o.musteri;
  const name = m?.ad || 'Silinmiş müşteri';
  const foreign = o.kalemler.some((k) => k.kur && k.kur !== 1);
  return (
    <article className="or-paper">
      {isNew && <span className="or-sticker">YENİ</span>}
      <header className="or-p-head">
        <span className="or-p-logo">{logo ? <img src={logo} alt="" /> : (siteName || 'B').charAt(0)}</span>
        <div>
          <b>{siteName || 'Sipariş'}</b>
          <small>Sipariş Fişi</small>
        </div>
        <span className="or-p-no">#{o.no}</span>
      </header>
      <p className="or-p-when"><I.clock size={14} />{fullDate(o.tarih)}<i>·</i>{o.kanal === 'whatsapp' ? 'WhatsApp ile geldi' : 'E-posta ile geldi'}</p>

      <section className="or-p-cust">
        <span className="or-av is-lg" style={avatarTone(o.musteriId ?? name)}>{initials(name)}</span>
        <div>
          <h3>{name}</h3>
          {m?.telefon && <p><I.phone size={14} />{formatPhone(m.telefon)}</p>}
          {m?.eposta && <p><I.mail size={14} />{m.eposta}</p>}
          {m?.adres && <p><I.pin size={14} />{m.adres}</p>}
        </div>
      </section>

      <ul className="or-p-items">
        {o.kalemler.map((k, i) => {
          const src = imgOf(k.urunId);
          const disc = k.listeFiyat > k.birimFiyat + 0.004;
          return (
            <li key={`${k.urunId}-${i}`}>
              <span className="or-p-img">{src ? <img src={src} alt="" loading="lazy" /> : <b>{String(k.ad || '?').charAt(0).toLocaleUpperCase('tr-TR')}</b>}</span>
              <div className="or-p-it">
                <b>{k.ad}</b>
                <small>
                  {qty(k.miktar)} {k.birim} × {disc && <s>{nf(k.listeFiyat)}</s>} {nf(k.birimFiyat)} {k.sembol}
                  {k.stokKodu && <> <i>·</i> <span className="or-nowrap">{k.stokKodu}</span></>}
                </small>
              </div>
              <span className="or-p-line">{nf(k.tutar)} {k.sembol}</span>
            </li>
          );
        })}
      </ul>

      <dl className="or-p-sum">
        {o.kazanc > 0.004 && (
          <>
            <div><dt>Liste Fiyatıyla</dt><dd>{money(o.toplam + o.kazanc)}</dd></div>
            <div className="is-save"><dt>İskonto</dt><dd>−{money(o.kazanc)}</dd></div>
          </>
        )}
        <div className="is-total"><dt>Toplam</dt><dd>{money(o.toplam)}</dd></div>
      </dl>
      {foreign && <p className="or-p-fx">Dövizli kalemler sipariş anındaki kurla ₺'ye çevrildi.</p>}

      {o.notlar && (
        <blockquote className="or-p-note"><I.note size={15} /><span>{o.notlar}</span></blockquote>
      )}

      <footer className="or-p-foot">
        <Barcode code={o.no} />
        <small>{o.no}</small>
      </footer>
    </article>
  );
}

/** Müşteriye yaz: hazır mesaj seç → düzenle → WhatsApp ya da e-posta uygulamasında aç */
function Composer({ o, siteName }) {
  const [tpl, setTpl] = useState(TEMPLATES[0].id);
  const [text, setText] = useState(() => TEMPLATES[0].text(o));
  const tel = o.musteri?.telefon;
  const mail = o.musteri?.eposta;
  const canWa = !!waNumber(tel);
  const pick = (t) => { setTpl(t.id); setText(t.text(o)); };
  const subject = `${siteName ? `${siteName} · ` : ''}Siparişiniz #${o.no}`;
  return (
    <section className="or-compose" aria-label="Müşteriye mesaj yaz">
      <h4><I.send size={16} />Müşteriye Yaz</h4>
      <div className="or-chips" role="group" aria-label="Hazır mesajlar">
        {TEMPLATES.map((t) => (
          <button key={t.id} type="button" className={`or-chip${tpl === t.id ? ' is-on' : ''}`} onClick={() => pick(t)} aria-pressed={tpl === t.id}>{t.label}</button>
        ))}
      </div>
      <label className="bx-fl or-compose-f">
        <span className="bx-fl-lbl">Mesaj Metni</span>
        <textarea value={text} onChange={(e) => { setText(e.target.value); setTpl(null); }} rows={3} aria-label="Mesaj Metni" />
      </label>
      <div className="or-send">
        {canWa
          ? <a className="or-btn is-main" href={waLink(tel, text)} target="_blank" rel="noopener noreferrer"><I.wa size={18} />WhatsApp&apos;ta Aç</a>
          : <button type="button" className="or-btn is-main" disabled title="Müşterinin telefonu kayıtlı değil"><I.wa size={18} />WhatsApp&apos;ta Aç</button>}
        {mail
          ? <a className="or-btn" href={mailLink(mail, subject, text)}><I.mail size={18} />E-posta</a>
          : <button type="button" className="or-btn" disabled title="Müşterinin e-postası kayıtlı değil"><I.mail size={18} />E-posta</button>}
        {tel && <a className="or-btn is-icon" href={`tel:${String(tel).replace(/\s/g, '')}`} aria-label="Ara" title="Ara"><I.phone size={18} /></a>}
      </div>
      {!canWa && !mail && <p className="or-compose-hint">Bu müşterinin telefonu ve e-postası yok. Müşteriler sayfasından ekleyebilirsin.</p>}
    </section>
  );
}

export default function Receipt({ o, siteName, logo, imgOf, isNew, onPrint }) {
  const [copied, copy] = useCopy();
  return (
    <div className="or-receipt">
      <div className="or-paper-wrap" key={`paper-${o.id}`}>
        <Paper o={o} siteName={siteName} logo={logo} imgOf={imgOf} isNew={isNew} />
      </div>
      <div className="or-tools">
        <button type="button" className="or-btn is-ghost" onClick={onPrint}><I.print size={17} />Yazdır</button>
        <button type="button" className="or-btn is-ghost" onClick={() => copy('sum', summaryText(o, siteName))}>
          {copied === 'sum' ? <><I.check size={17} />Kopyalandı</> : <><I.copy size={17} />Özeti Kopyala</>}
        </button>
      </div>
      <Composer key={`compose-${o.id}`} o={o} siteName={siteName} />
    </div>
  );
}
