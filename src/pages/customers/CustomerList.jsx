import Avatar from './Avatar';
import { I } from './icons';
import Empty from './Empty';
import { discountInfo, formatPhone } from './helpers';

function Badges({ c, priceName }) {
  const { rate, chain } = discountInfo(c.discount);
  return (
    <>
      {priceName
        ? <span className="cu-badge is-price" title="Fiyat tipi"><I.tag size={12} />{priceName}</span>
        : rate > 0
          ? <span className="cu-badge is-disc" title={chain ? `${chain} zincirleme iskonto` : 'İskonto'}>%{rate}{chain && <small>{chain}</small>}</span>
          : <span className="cu-badge is-quiet">Liste Fiyatı</span>}
      {priceName && rate > 0 && <span className="cu-badge is-muted" title="Fiyat tipi seçili olduğu için uygulanmaz"><s>%{rate}</s></span>}
    </>
  );
}

const keyOpen = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };

function Card({ c, i, priceName, ...h }) {
  return (
    <article className="cu-card" style={{ '--i': Math.min(i, 14) }} tabIndex={0} role="button" onClick={() => h.onOpen(c)} onKeyDown={keyOpen(() => h.onOpen(c))}>
      <div className="cu-card-top">
        <Avatar c={c} />
        <div className="cu-who">
          <b>{c.name}</b>
          <span>{c.email || 'E-posta yok'}</span>
        </div>
        {c.phone && <a className="cu-iconbtn cu-call" href={`tel:${c.phone.replace(/\s/g, '')}`} onClick={e => e.stopPropagation()} aria-label="Ara"><I.phone size={17} /></a>}
      </div>
      <div className="cu-card-foot">
        <Badges c={c} priceName={priceName} />
        {c.phone && <span className="cu-meta"><I.phone size={13} />{formatPhone(c.phone)}</span>}
      </div>
    </article>
  );
}

function Skeleton() {
  const n = 8;
  return (
    <div className="cu-grid" aria-hidden="true">
      {Array.from({ length: n }, (_, k) => (
        <div key={k} className="cu-card cu-skel" style={{ '--i': k }}>
          <div className="cu-card-top">
            <span className="cu-sk cu-sk-av" />
            <div className="cu-who"><span className="cu-sk cu-sk-l1" /><span className="cu-sk cu-sk-l2" /></div>
          </div>
          <div className="cu-card-foot"><span className="cu-sk cu-sk-pill" /></div>
        </div>
      ))}
    </div>
  );
}

/* Telefon: kart listesi (dokununca alttan sayfa açılır) */
export default function CustomerList({ items, loading, noCustomers, priceNameOf, remaining, onMore, onNew, onClear, ...h }) {
  if (loading) return <Skeleton />;
  if (items.length === 0) return <Empty none={noCustomers} onNew={onNew} onClear={onClear} />;
  return (
    <>
      <div className="cu-grid">
        {items.map((c, i) => <Card key={c.id ?? `${c.email}-${i}`} c={c} i={i} priceName={priceNameOf(c)} {...h} />)}
      </div>
      {remaining > 0 && (
        <button type="button" className="cu-more-btn" onClick={onMore}>Daha fazla göster <small>{remaining} müşteri daha</small></button>
      )}
    </>
  );
}
