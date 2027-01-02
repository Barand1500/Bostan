import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ico } from './icons';
import { fmtNum } from './pricing';
import { buildUnitCarpanMap, maxQtyForUnit } from './cart';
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

const UnitIcon = ({ pack, size = 13 }) => (pack ? <Ico.box size={size} stroke={2.1} /> : <Ico.piece size={size} stroke={2.1} />);

/*
 * Birim seçici (yalnızca birden çok birimi olan üründe): birim etiketi açılır kutudur.
 * Tıklayınca birimler fiyatlarıyla listelenir; seçilen birimin fiyatı etiketin yanına gelir.
 * Liste sayfanın üst katmanında açılır (kartın kenarı kesmez); dışarı dokunma, Esc ya da kaydırma kapatır.
 * Seçim hatırlanmaz: her açılışta panelde seçilen varsayılan birim gelir (patron).
 */
function UnitPicker({ ds, d, onSel, top = false }) {
  const [host, setHost] = useState(null);   // açıkken listenin konduğu .cp-root
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const id = useId();
  const open = !!host;

  const shut = (focusBack) => {
    setHost(null);
    setPos(null);
    if (focusBack) btnRef.current?.focus();
  };
  const toggle = () => {
    if (open) { shut(false); return; }
    setHost(btnRef.current?.closest('.cp-root') || document.body);
  };

  // Konum: etiketin altına, sığmazsa üstüne; ekranın kenarından taşmaz
  useLayoutEffect(() => {
    if (!open || !btnRef.current || !menuRef.current) return;
    const b = btnRef.current.getBoundingClientRect();
    const w = Math.min(Math.max(b.width, 280), window.innerWidth - 16);
    const h = menuRef.current.offsetHeight;
    const left = Math.min(Math.max(8, b.left - 4), window.innerWidth - w - 8);
    const up = b.bottom + 6 + h > window.innerHeight - 12 && b.top - 6 - h > 8;
    setPos({ left, top: up ? b.top - 6 - h : b.bottom + 6, w, up });
  }, [open]);

  // Açılınca seçili birime odaklan
  useEffect(() => {
    if (pos) menuRef.current?.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
  }, [pos]);

  useEffect(() => {
    if (!open) return undefined;
    const inside = (t) => menuRef.current?.contains(t) || btnRef.current?.contains(t);
    const onDown = (e) => { if (!inside(e.target)) { setHost(null); setPos(null); } };
    const onScroll = (e) => { if (!menuRef.current?.contains(e.target)) { setHost(null); setPos(null); } };
    const onResize = () => { setHost(null); setPos(null); };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const onMenuKey = (e) => {
    const opts = [...menuRef.current.querySelectorAll('[role="option"]')];
    const i = opts.indexOf(document.activeElement);
    const go = (n) => { e.preventDefault(); opts[(n + opts.length) % opts.length]?.focus(); };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(opts.length - 1);
    else if (e.key === 'Escape') { e.preventDefault(); shut(true); }
    else if (e.key === 'Tab') shut(false);
  };
  const pick = (e, idx) => {
    e.stopPropagation();
    onSel(idx);
    shut(true);
  };

  return (
    <>
      <button
        ref={btnRef} type="button" className={`cp-pl-u is-pick${top ? ' is-top' : ''}${open ? ' is-open' : ''}`}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
        aria-label={`Birim: ${unitLabel(d)}. Değiştirmek için tıklayın`}
        onClick={toggle}
        onKeyDown={(e) => { if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !open) { e.preventDefault(); toggle(); } }}
      >
        <UnitIcon pack={d.pr.carpan > 1} />
        <span className="cp-pl-un">{unitLabel(d)}{top && d.pr.carpan > 1 && <small>{packMark(d)}</small>}</span>
        <Ico.down size={14} stroke={2.4} className="cp-pl-caret" />
      </button>
      {open && createPortal(
        <div
          ref={menuRef} id={id} role="listbox" aria-label="Birim seçin" onKeyDown={onMenuKey}
          className={`cp-umenu${pos?.up ? ' is-up' : ''}`}
          style={pos ? { left: pos.left, top: pos.top, width: pos.w } : { left: 0, top: 0, visibility: 'hidden' }}
        >
          <p className="cp-umenu-h">Birim seçin</p>
          {ds.map((x) => {
            const on = x.idx === d.idx;
            const unavail = x.unitFitsStock === false;
            return (
              <button key={x.idx} type="button" role="option" aria-selected={on} disabled={unavail} className={`cp-uopt${on ? ' is-on' : ''}${unavail ? ' is-unavail' : ''}`} onClick={(e) => !unavail && pick(e, x.idx)}>
                <span className="cp-uopt-ico"><UnitIcon pack={x.pr.carpan > 1} size={16} /></span>
                <span className="cp-uopt-name">
                  <b>{unitLabel(x)}</b>
                  {x.pr.carpan > 1 && <small>{packMark(x)}</small>}
                  {unavail && <em className="cp-uopt-no">Stok yetersiz</em>}
                </span>
                <Money n={x.priceMain.n} sym={x.pr.sembol} />
                <span className="cp-uopt-tick">{on && <Ico.check size={13} />}</span>
              </button>
            );
          })}
        </div>,
        host,
      )}
    </>
  );
}

/*
 * Fiyat: eski fiyat üstte, yeni fiyat altta.
 * Birim: birden çok birim varsa açılır kutu (UnitPicker), tek birimde yalnızca etiket; ikisi de aynı yerde durur.
 *   stacked (raf kartı): birim en üstte, altında eski ve yeni fiyat; hepsi sola hizalı tek sütun (kart dar, satır kırılmaz).
 *   satır (liste): birim fiyatın solunda, aynı satırda.
 */
export function PriceStack({ ds, d, onSel, kdv = true, stacked = false }) {
  const multi = ds.length > 1;
  const pack = multi ? d.pr.carpan > 1 : !!d.priceMain.packed;
  const mark = pack ? packMark(d) : '';
  const crossed = d.priceMain.crossed;
  const unit = multi
    ? <UnitPicker ds={ds} d={d} onSel={onSel} top={stacked} />
    : <span className={`cp-pl-u${stacked ? ' is-top' : ''}`}><UnitIcon pack={pack} />{unitLabel(d)}{mark && <small>{mark}</small>}</span>;
  return (
    <div className={`cp-prices${multi ? ' is-multi' : ''}${stacked ? ' is-stacked' : ''}`}>
      {stacked && <div className="cp-pl-unit">{unit}</div>}
      <div className="cp-pl is-main">
        {crossed != null && (
          <div className="cp-pl-old">
            <Off label={d.dealLabel} />
            <s><Money n={crossed} sym={d.pr.sembol} /></s>
          </div>
        )}
        <div className="cp-pl-row">
          {!stacked && unit}
          <Money n={d.priceMain.n} sym={d.pr.sembol} />
        </div>
      </div>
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
      <PriceStack ds={ds} d={d} onSel={onSel} stacked />
      {(gr || koli) && (
        <div className="cp-foot">
          <span>{gr && <><Ico.scale size={13} /> {gr.v}</>}</span>
          <span>{koli && <><Ico.box size={13} /> Koli Çarpanı <b>{koli.n}</b></>}</span>
        </div>
      )}
    </div>
  );
}

/** Stokta yok / yetersiz: ekle düğmesinin yerinde duran kırmızı etiket */
export function OutTag({ className = '', label = 'Stokta Yok' }) {
  return <span className={`cp-out${className ? ` ${className}` : ''}`}><Ico.ban size={13} stroke={2.4} />{label}</span>;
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
  // Sepette olan birim seçili başlar; yoksa panel ayarındaki (Adet / Koli) stokun yettiği varsayılan birim
  const [userSel, setUserSel] = useState(null);
  const auto = ds.find(x => cartQ?.[x.unitKey] > 0) || pickDefaultUnit(ds, gorunum?.fiyat_gosterim) || ds[0];
  const picked = userSel != null ? ds.find(x => x.idx === userSel && x.unitFitsStock !== false) : null;
  const d = picked || auto;
  const qty = cartQ?.[d.unitKey] || 0;
  const inCart = !!cartQ && Object.values(cartQ).some(v => v > 0);
  const unitCarpanMap = useMemo(() => buildUnitCarpanMap(p, ozelList), [p, ozelList]);
  const maxQty = maxQtyForUnit({ p, unitKey: d.unitKey, carpan: d.pr.carpan, cartUnits: cartQ, unitCarpanMap });
  return { ds, d, setSel: setUserSel, qty, inCart, maxQty };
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
function Rear({ p, d, ctx, qty, maxQty, flipped, onFlip, out }) {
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
          : d.unitFitsStock === false && qty === 0
            ? <OutTag label="Stok Yetersiz" />
            : <QtyControl qty={qty} max={maxQty} unit={d.cartUnit} variant="line" onChange={(n, el) => ctx.onQty(p.id, d.unitKey, n, el)} />}
        <button type="button" className="cp-rear-open" onClick={openPage} aria-label="Ürün sayfası" title="Ürün sayfası"><Ico.open size={17} /></button>
      </footer>
    </div>
  );
}

export const ShelfItem = memo(function ShelfItem({ p, ozelList, isCustomList, cartQ, ctx, index = 0, eager = false, flipped = false }) {
  const { ds, d, setSel, qty, inCart, maxQty } = useUnits({ p, ozelList, isCustomList, cartQ, ctx });
  const { ref, rearOn } = useCardTurn(flipped);
  const open = (e) => ctx.onOpen(p.id, d.idx, e.currentTarget);
  const flip = ctx.onFlip ? () => ctx.onFlip(p.id) : null;
  const out = p.inStock === false;
  const noUnitStock = !out && d.unitFitsStock === false && qty === 0;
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
            : noUnitStock
              ? <OutTag label="Stok Yetersiz" />
              : <QtyControl qty={qty} max={maxQty} unit={d.cartUnit} variant="dot" onChange={(n, el) => ctx.onQty(p.id, d.unitKey, n, el)} />}
        </div>
        <Tag p={p} d={d} ds={ds} ctx={ctx} onSel={setSel} onOpen={open} />
      </div>
      {flip && rearOn && <Rear p={p} d={d} ctx={ctx} qty={qty} maxQty={maxQty} flipped={flipped} onFlip={flip} out={out} />}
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
  const template = ['60px', 'minmax(0, 1fr)', ...cols.map(c => c.w), '216px', '124px'].join(' ');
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
  const { ds, d, setSel, qty, inCart, maxQty } = useUnits({ p, ozelList, isCustomList, cartQ, ctx });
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
  const noUnitStock = !out && d.unitFitsStock === false && qty === 0;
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
            : noUnitStock
              ? <OutTag label="Stok Yetersiz" />
              : <QtyControl qty={qty} max={maxQty} unit={d.cartUnit} variant="pill" onChange={(n, el) => ctx.onQty(p.id, d.unitKey, n, el)} />}
        </div>
      </div>
    </article>
  );
});
