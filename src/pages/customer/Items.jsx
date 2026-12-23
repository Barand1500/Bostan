import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Ico } from './icons';
import { fmtNum } from './pricing';
import { describeUnits, nameText, pickDefaultUnit, specRows } from './facts';
import Packshot from './Packshot';
import QtyControl from './QtyControl';
import Barcode from './Barcode';

/*
 * Raf ürünü ve liste satırı.
 *   Raf: çerçeveli bir göz; ürün ahşap raf tahtasının üstünde durur, altında raf etiketi asılıdır.
 *   Liste: satır satır; görsel, ad, ürün kodu, barkod, gramaj, koli çarpanı, fiyat ve "Ekle" sütun sütun.
 * Etiket patronun sırasıyla: ad (bölünmeden) → ürün kodu · barkod (tıklayınca kopyalanır) → fiyat
 * (eski üstte, yeni altta; üstte sade adet, altta belirgin koli) → "%1 KDV dahil" → solda gramaj, sağda koli içi.
 * Raf kartı köşedeki düğmeyle döner; arkasında künye (ürün sayfasıyla aynı sıra), barkod çizimi ve miktar vardır.
 */

export function Money({ n, sym = '₺', className }) {
  const s = fmtNum(n);
  const i = s.lastIndexOf(',');
  return <span className={`cp-m${className ? ` ${className}` : ''}`}><b>{s.slice(0, i)}</b><small>{s.slice(i)} {sym}</small></span>;
}

/** İndirim: eksi işareti yok; önündeki ok aşağıdaki yeni fiyatı gösterir ("↘ %5") */
export function Off({ label, className }) {
  if (!label) return null;
  return (
    <em className={`cp-off${className ? ` ${className}` : ''}`} aria-label={`${label} indirim`}>
      <Ico.drop size={12} stroke={2.8} />{label}
    </em>
  );
}

const cap = (s) => { const t = String(s || ''); return t.charAt(0).toLocaleUpperCase('tr-TR') + t.slice(1); };
const unitLabel = (d) => cap(d.priceMain.unit);
const packMark = (d) => (d.pr.carpan > 1 ? `×${String(Math.round(d.pr.carpan * 1000) / 1000).replace('.', ',')}` : '');

/** Fiyat satırları: birden çok birimde satırlar aynı zamanda birim seçicidir */
export function PriceStack({ ds, d, onSel, kdv = true }) {
  const multi = ds.length > 1;
  const lines = multi
    ? ds.map(x => ({ key: x.idx, idx: x.idx, unit: unitLabel(x), mark: packMark(x), pack: x.pr.carpan > 1, n: x.priceMain.n, sym: x.pr.sembol, crossed: x.idx === d.idx ? x.priceMain.crossed : null, strong: x.idx === d.idx }))
    : [{ key: 'main', unit: unitLabel(d), mark: d.priceMain.packed ? packMark(d) : '', pack: !!d.priceMain.packed, n: d.priceMain.n, sym: d.pr.sembol, crossed: d.priceMain.crossed, strong: true }];
  return (
    <div className={`cp-prices${multi ? ' is-multi' : ''}`} role={multi ? 'radiogroup' : undefined} aria-label={multi ? 'Birim seçin' : undefined}>
      {lines.map(l => {
        const row = (
          <>
            {/* Birim etiketi: adet tek parça, koli kutu ikonuyla (patron: "adet sönük kalmış") */}
            <span className="cp-pl-u">{l.pack ? <Ico.box size={13} stroke={2.1} /> : <Ico.piece size={13} stroke={2.1} />}{l.unit}{l.mark && <small>{l.mark}</small>}</span>
            <Money n={l.n} sym={l.sym} />
          </>
        );
        return (
          <div key={l.key} className={`cp-pl${l.strong ? ' is-main' : ''}`}>
            {l.crossed != null && (
              <div className="cp-pl-old">
                <Off label={d.dealLabel} />
                <s><Money n={l.crossed} sym={l.sym} /></s>
              </div>
            )}
            {multi
              ? <button type="button" role="radio" aria-checked={l.strong} className="cp-pl-row" onClick={() => onSel(l.idx)}>{row}</button>
              : <div className="cp-pl-row">{row}</div>}
          </div>
        );
      })}
      {kdv && (d.kdv || d.tl) && (
        <p className="cp-kdv">
          {d.kdv?.short}
          {d.tl ? <span>≈ {fmtNum(d.tl)} ₺</span> : null}
        </p>
      )}
    </div>
  );
}

function Tag({ p, d, ds, ctx, onSel, onOpen }) {
  const ids = d.facts.filter(f => f.k === 'kod' || f.k === 'barkod');
  const gr = d.facts.find(f => f.k === 'gr');
  const koli = d.facts.find(f => f.k === 'koli');
  return (
    <div className="cp-tag">
      <h3 className="cp-name"><button type="button" onClick={onOpen}>{nameText(p.name)}</button></h3>
      {ctx.gorunum.aciklama && p.aciklama && <p className="cp-desc">{p.aciklama}</p>}
      {ids.length > 0 && (
        <ul className="cp-ids">
          {ids.map(f => (
            <li key={f.k}>
              <IdChip f={f} hit={ctx.hitQ} icon />
            </li>
          ))}
        </ul>
      )}
      <PriceStack ds={ds} d={d} onSel={onSel} />
      {(gr || koli) && (
        <div className="cp-foot">
          <span>{gr && <><Ico.scale size={13} /> {gr.v}</>}</span>
          <span>{koli && <><Ico.box size={13} /> Koli Çarpanı <b>{koli.n}</b></>}</span>
        </div>
      )}
    </div>
  );
}

/** Stokta yok: ekle düğmesinin yerinde duran kırmızı etiket */
export function OutTag({ className = '' }) {
  return <span className={`cp-out${className ? ` ${className}` : ''}`}><Ico.ban size={13} stroke={2.4} />Stokta Yok</span>;
}

function IdChip({ f, hit, icon = false }) {
  const isHit = hit && f.v.toLocaleLowerCase('tr-TR').includes(hit);
  return (
    <button type="button" data-copy={f.v} className={isHit ? 'is-hit' : ''} title={`${f.label}: kopyalamak için tıklayın`}>
      {icon && (f.k === 'kod' ? <Ico.hash size={12} stroke={2.2} /> : <Ico.barcode size={12} stroke={2.2} />)}
      {f.v}
    </button>
  );
}

function useUnits({ p, ozelList, isCustomList, cartQ, ctx }) {
  const { discount, categories, markalar, order, gorunum } = ctx;
  const ds = useMemo(
    () => describeUnits({ p, ozelList, isCustomList, defaultList: p.fiyatlar, discount, categories, markalar, order, gorunum }),
    [p, ozelList, isCustomList, discount, categories, markalar, order, gorunum],
  );
  // Sepette olan birim seçili başlar; yoksa panel ayarındaki (Adet / Koli) varsayılan birim
  const [userSel, setUserSel] = useState(null);
  const auto = ds.find(x => cartQ?.[x.unitKey] > 0) || pickDefaultUnit(ds, gorunum?.fiyat_gosterim) || ds[0];
  const d = (userSel != null ? ds.find(x => x.idx === userSel) : null) || auto;
  const qty = cartQ?.[d.unitKey] || 0;
  const inCart = !!cartQ && Object.values(cartQ).some(v => v > 0);
  return { ds, d, setSel: setUserSel, qty, inCart };
}

/*
 * Kartın dönüşü, iki adımda: ön yüz yana döner ve görünmez olur, künye öbür yandan dönerek gelir.
 * Her an tek yüz görünür: ters yazı, içinden görünen düğme ya da yarıda takılan kart olmaz.
 * Durduğu yüzü CSS tutar (.is-flipped); hareketi Web Animations çizer. "Hareketi azalt" açıksa anında döner.
 */
const PERSP = 'perspective(1000px)';
function useCardTurn(flipped) {
  const ref = useRef(null);
  const prev = useRef(flipped);
  const [rearOn, setRearOn] = useState(flipped);
  if (flipped && !rearOn) setRearOn(true);   // künye ilk dönüşte kurulur, sonra kalır

  useLayoutEffect(() => {
    if (prev.current === flipped) return undefined;
    prev.current = flipped;
    const card = ref.current;
    const front = card?.querySelector(':scope > .cp-front');
    const rear = card?.querySelector(':scope > .cp-rear');
    if (!front || !rear) return undefined;
    // Klavyeyle döndürüldüyse (odak halkası görünüyorsa) odak öbür yüzün düğmesine geçer
    const was = document.activeElement;
    if (was && card.contains(was) && was.matches(':focus-visible')) {
      (flipped ? rear.querySelector('.cp-rear-x') : front.querySelector('.cp-turnbtn'))?.focus({ preventScroll: true });
    }
    if (!card.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const [out, inn] = flipped ? [front, rear] : [rear, front];
    const s = flipped ? 1 : -1;
    card.classList.add('is-turning');
    const a = out.animate([
      { transform: `${PERSP} rotateY(0deg)`, visibility: 'visible' },
      { transform: `${PERSP} rotateY(${90 * s}deg)`, visibility: 'visible' },
    ], { duration: 190, easing: 'cubic-bezier(.55, 0, .9, .45)' });
    const b = inn.animate([
      { transform: `${PERSP} rotateY(${-90 * s}deg)`, visibility: 'visible' },
      { transform: `${PERSP} rotateY(${6 * s}deg)`, visibility: 'visible', offset: 0.7 },
      { transform: `${PERSP} rotateY(0deg)`, visibility: 'visible' },
    ], { duration: 380, delay: 185, fill: 'backwards', easing: 'cubic-bezier(.2, .75, .35, 1)' });
    b.onfinish = () => card.classList.remove('is-turning');
    return () => { a.cancel(); b.cancel(); card.classList.remove('is-turning'); };
  }, [flipped]);

  return { ref, rearOn };
}

function TurnButton({ onClick }) {
  return (
    <button type="button" className="cp-turnbtn" onClick={onClick} aria-label="Künyeyi göster" title="Künye">
      <Ico.turn size={15} stroke={2.1} />
    </button>
  );
}

const KUNYE_ICON = {
  kod: Ico.hash, barkod: Ico.barcode, koli: Ico.box, gr: Ico.scale, kdv: Ico.percent,
  kdvh: Ico.tagOut, kdvd: Ico.tagIn, liste: Ico.tagOut, isk: Ico.sale, iskf: Ico.tagIn, stok: Ico.layers, tarih: Ico.clock,
};
const KUNYE_SHORT = { koli: 'Koli Çarpanı' };

/** Kartın arka yüzü: ad, künye (ikonlu satırlar, patronun sırası), barkod çizimi, altta miktar ve ürün sayfası */
function Rear({ p, d, ctx, qty, flipped, onFlip, out }) {
  const rows = specRows(d);
  const barkod = d.facts.find(f => f.k === 'barkod')?.v;
  const openPage = () => ctx.onOpen(p.id, d.idx, null);
  return (
    <div className="cp-rear" role="group" aria-label={`${p.name} künyesi`} inert={!flipped || undefined}>
      <header className="cp-rear-head">
        <h4 className="cp-rear-name"><button type="button" onClick={openPage} title="Ürün sayfası">{nameText(p.name)}</button></h4>
        <button type="button" className="cp-rear-x" onClick={onFlip} aria-label="Ön yüze dön" title="Ön yüze dön"><Ico.x size={15} stroke={2.3} /></button>
      </header>
      <dl className="cp-kunye">
        {rows.map(r => {
          const Ic = KUNYE_ICON[r.k] || Ico.tag;
          return (
            <div key={r.k} className={[r.strong && 'is-strong', r.deal && 'is-deal', r.final && 'is-final', r.stock && 'is-stock'].filter(Boolean).join(' ') || undefined}>
              <dt><Ic size={14} stroke={1.9} />{KUNYE_SHORT[r.k] || r.short || r.label}</dt>
              <dd>
                {r.copy
                  ? <button type="button" data-copy={r.v} title="Kopyalamak için tıklayın">{r.v}<Ico.copy size={12} /></button>
                  : <>{r.pct && <Off label={r.pct} />}{r.v}{r.per && r.per !== 'adet' && <small> /{r.per}</small>}</>}
              </dd>
            </div>
          );
        })}
      </dl>
      {/* Bilet koçanı: delikli çizginin altında barkod, rakamlarıyla; üstüne gelince okuyucu ışığı geçer */}
      {barkod && (
        <div className="cp-rear-stub">
          <button type="button" className="cp-rear-ean cp-laser" onClick={() => ctx.onZoom?.(barkod, p.name)} aria-label="Barkodu büyüt" title="Barkodu büyüt">
            <Barcode code={barkod} unit={1} height={26} digits />
          </button>
        </div>
      )}
      <footer className="cp-rear-foot">
        {out
          ? <OutTag />
          : <QtyControl qty={qty} unit={d.cartUnit} variant="line" onChange={(n, el) => ctx.onQty(p.id, d.unitKey, n, el)} />}
        <button type="button" className="cp-rear-open" onClick={openPage} aria-label="Ürün sayfası" title="Ürün sayfası"><Ico.open size={17} /></button>
      </footer>
    </div>
  );
}

export const ShelfItem = memo(function ShelfItem({ p, ozelList, isCustomList, cartQ, ctx, index = 0, eager = false, flipped = false }) {
  const { ds, d, setSel, qty, inCart } = useUnits({ p, ozelList, isCustomList, cartQ, ctx });
  const { ref, rearOn } = useCardTurn(flipped);
  const open = (e) => ctx.onOpen(p.id, d.idx, e.currentTarget);
  const flip = ctx.onFlip ? () => ctx.onFlip(p.id) : null;
  const out = p.inStock === false;
  return (
    <article ref={ref} className={`cp-item${inCart && !out ? ' is-in' : ''}${out ? ' is-out' : ''}${flipped ? ' is-flipped' : ''}`} data-pid={p.id} data-glow="" style={{ '--i': index }}>
      <div className="cp-front" inert={flipped || undefined}>
        <div className="cp-bay">
          <button type="button" className="cp-bay-btn" onClick={open} aria-label={`${p.name}: ürün sayfası`}>
            <Packshot src={p.image} dv={ctx.dv} name={p.name} eager={eager} />
          </button>
          {d.dealLabel && !out && <span className="cp-deal">{d.dealLabel}</span>}
          {flip && <TurnButton onClick={flip} />}
        </div>
        <div className="cp-plank" aria-hidden="true" />
        <div className="cp-clip">
          {out
            ? <OutTag />
            : <QtyControl qty={qty} unit={d.cartUnit} variant="dot" onChange={(n, el) => ctx.onQty(p.id, d.unitKey, n, el)} />}
        </div>
        <Tag p={p} d={d} ds={ds} ctx={ctx} onSel={setSel} onOpen={open} />
      </div>
      {flip && rearOn && <Rear p={p} d={d} ctx={ctx} qty={qty} flipped={flipped} onFlip={flip} out={out} />}
    </article>
  );
});

/*
 * Liste görünümü: sütunlar yöneticinin açtığı alanlara göre kurulur (Ayarlar → Müşteri ekranı).
 * Geniş ekranda başlıklı sütunlar; daralınca kod, barkod, gramaj ve koli çarpanı adın altına iner.
 */
const LIST_COLS = [
  { k: 'kod', on: 'stok_kodu', label: 'Ürün Kodu', w: '104px' },
  { k: 'barkod', on: 'barkod', label: 'Barkod', w: '128px' },
  { k: 'gr', on: 'adet_gr', label: 'Gramaj', w: '70px' },
  { k: 'koli', on: 'koli_ici_adet', label: 'Koli Çarpanı', w: '96px' },
];
const listCols = (gorunum) => LIST_COLS.filter(c => gorunum?.[c.on]);

/** Liste çerçevesi: sütun düzeni bir kez kurulur, başlık satırı üstte yapışık durur */
export function ListFrame({ gorunum, children }) {
  const cols = listCols(gorunum);
  const template = ['60px', 'minmax(0, 1fr)', ...cols.map(c => c.w), '172px', '124px'].join(' ');
  return (
    <div className="cp-list" style={{ '--lcols': template }}>
      <div className="cp-lhead" aria-hidden="true">
        <span />
        <span>Ürün</span>
        {cols.map(c => <span key={c.k} className={`is-${c.k}`}>{c.label}</span>)}
        <span className="is-price">Fiyat</span>
        <span className="is-buy">Sepet</span>
      </div>
      {children}
    </div>
  );
}

export const ListRow = memo(function ListRow({ p, ozelList, isCustomList, cartQ, ctx, index = 0, eager = false }) {
  const { ds, d, setSel, qty, inCart } = useUnits({ p, ozelList, isCustomList, cartQ, ctx });
  const open = (e) => ctx.onOpen(p.id, d.idx, e.currentTarget);
  const by = new Map(d.facts.map(f => [f.k, f]));
  const cell = (c) => {
    const f = by.get(c.k);
    let body = '—';
    if (f && (c.k === 'kod' || c.k === 'barkod')) body = <IdChip f={f} hit={ctx.hitQ} icon />;
    else if (f && c.k === 'gr') body = <><Ico.scale size={13} />{f.v}</>;
    else if (f && c.k === 'koli') body = <><Ico.box size={13} /><i>Koli Çarpanı</i> <b>{f.n}</b> adet</>;
    return <span key={c.k} className={`cp-row-c is-${c.k}${f ? '' : ' is-empty'}`}>{body}</span>;
  };
  const out = p.inStock === false;
  return (
    <article className={`cp-row${inCart && !out ? ' is-in' : ''}${out ? ' is-out' : ''}`} data-pid={p.id} style={{ '--i': index }}>
      <button type="button" className="cp-row-img" onClick={open} aria-label={`${p.name}: ürün sayfası`}>
        <Packshot src={p.image} dv={ctx.dv} name={p.name} eager={eager} />
      </button>
      <div className="cp-row-main">
        <h3 className="cp-row-name"><button type="button" onClick={open}>{nameText(p.name)}</button></h3>
        {ctx.gorunum.aciklama && p.aciklama && <p className="cp-row-desc">{p.aciklama}</p>}
      </div>
      <div className="cp-row-meta">{listCols(ctx.gorunum).map(cell)}</div>
      {/* Geniş ekranda iki sütun (fiyat, sepet); telefonda satırın altında tek şerit */}
      <div className="cp-row-bar">
        <div className="cp-row-price"><PriceStack ds={ds} d={d} onSel={setSel} /></div>
        <div className="cp-row-buy">
          {out
            ? <OutTag />
            : <QtyControl qty={qty} unit={d.cartUnit} variant="pill" onChange={(n, el) => ctx.onQty(p.id, d.unitKey, n, el)} />}
        </div>
      </div>
    </article>
  );
});
