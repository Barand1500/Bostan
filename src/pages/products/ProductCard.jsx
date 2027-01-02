import { memo } from 'react';
import Thumb from './Thumb';
import Switch from './Switch';
import { PopCell } from './cells';
import { PriceBreakdownContent } from './PriceRowEditor';
import { I } from './icons';
import { calcStockPackCheck, fmtMoney, fmtWeight, getPackInfo, isDahil, iskontoLabel, leafCategories } from './helpers';

// Telefon: dokununca alttan açılan düzenleme sayfası; stok anahtarı kartın üzerinde
function ProductCard({ p, index, selected = false, onToggleSelect, catById, settings, onOpen, onToggleStock, onZoom }) {
  const cats = leafCategories(p.categoryIds || [], catById);
  const isk = iskontoLabel(p.iskontoOrani, p.iskontoTipi);
  const hasKdv = p.kdvOrani !== null && p.kdvOrani !== undefined;
  const carpan = parseFloat(p.carpan) > 0 ? parseFloat(p.carpan) : 1;
  const isKoliMulti = carpan > 1 && String(p.unit || '').trim().toLocaleLowerCase('tr-TR') === 'koli';
  const displayUnit = isKoliMulti ? 'Adet' : (p.unit || '—');
  const extraUnits = Math.max(0, (p.fiyatlar?.length || 1) - 1);
  const pack = getPackInfo(p.carpan, p.unit, p.fiyatlar);
  const packCheck = pack.carpan > 1 ? calcStockPackCheck(p.stokMiktari, pack.carpan, pack.unit) : null;
  const weightTxt = p.adetGr != null && parseFloat(p.adetGr) > 0 ? fmtWeight(p.adetGr) : '';

  return (
    <div className={`pr-card-row${p.inStock ? '' : ' is-out'}${selected ? ' is-selected' : ''}`} style={{ '--i': Math.min(index, 12) }} onClick={() => onOpen(p)}>
      <button
        type="button"
        className={`pr-chkbtn pr-m-chk${selected ? ' is-on' : ''}`}
        onClick={(e) => { e.stopPropagation(); onToggleSelect?.(p.id); }}
        aria-label={`${p.name} seç`}
        aria-pressed={selected}
      >
        {selected && <I.check size={13} stroke={3} />}
      </button>
      <div className="pr-m-thumb"><Thumb src={p.image} settings={settings} onClick={(e) => { e.stopPropagation(); onZoom(p.image); }} /></div>
      <div className="pr-m-main">
        <button type="button" className="pr-m-name" onClick={() => onOpen(p)}>{p.name}</button>
        {(p.stokKodu || p.markaAd) && (
          <div className="pr-meta">
            {p.stokKodu && <span className="pr-meta-ico"><I.hash size={11} /> {p.stokKodu}</span>}
            {p.markaAd && <span>{p.markaAd}</span>}
          </div>
        )}
        <div className="pr-m-price">
          <b>{fmtMoney(p.price, p.pbSembol)}</b>
          <span>/ {displayUnit}</span>
          {weightTxt && <small className="pr-m-gr">{weightTxt}</small>}
        </div>
      </div>
      <div className="pr-m-stock">
        <div className="pr-m-stocktop" onClick={(e) => e.stopPropagation()}>
          <PopCell
            r={index}
            c={99}
            title="Fiyat Dökümü ve Bilgi"
            width={300}
            maxHeight={520}
            align="right"
            asButton
            display={<I.info size={16} />}
            className="pr-infobtn"
          >
            {() => (
              <PriceBreakdownContent
                unitPrice={p.price}
                carpan={carpan}
                unitLabel={p.unit || 'Koli'}
                iskontoOrani={p.iskontoOrani}
                iskontoTipi={p.iskontoTipi}
                kdvOrani={p.kdvOrani}
                kdvDahil={p.kdvDahil}
                adetGr={p.adetGr}
                sembol={p.pbSembol || '₺'}
                mode="main"
                dates={{ createdAt: p.createdAt, lastInfoChange: p.lastInfoChange, lastPriceChange: p.lastPriceChange }}
              />
            )}
          </PopCell>
          <Switch on={p.inStock} onChange={(v) => onToggleStock(p, v)} label={`${p.name} stok durumu`} showLabel={false} />
        </div>
        {p.stokMiktari != null
          ? <span className={`pr-qty${p.stokMiktari <= 0 ? ' is-zero' : ''}`}>Mik: {p.stokMiktari}</span>
          : p.inStock && <span className="pr-qty">Sınırsız</span>}
        {packCheck && (
          <small className={`pr-qty-pack${packCheck.exact ? '' : ' is-warn'}`} title={packCheck.warning || packCheck.summary}>
            {!packCheck.exact && <I.alert size={11} />}
            {packCheck.summary}
          </small>
        )}
      </div>
      {(cats.length > 0 || hasKdv || isk || extraUnits > 0) && (
        <div className="pr-m-tags">
          {cats.slice(0, 2).map((c) => <span key={c.id} className="pr-chip">{c.name}</span>)}
          {cats.length > 2 && <span className="pr-chip is-more">+{cats.length - 2}</span>}
          {extraUnits > 0 && <span className="pr-pill is-unit">+{extraUnits} Birim</span>}
          {hasKdv && <span className="pr-pill">%{parseFloat(p.kdvOrani)} {isDahil(p.kdvDahil) ? 'Dahil' : 'Hariç'}</span>}
          {isk && <span className="pr-pill is-accent">İskonto {isk.text}</span>}
        </div>
      )}
    </div>
  );
}

export default memo(ProductCard);
