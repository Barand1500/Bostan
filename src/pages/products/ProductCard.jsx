import { memo } from 'react';
import Thumb from './Thumb';
import Switch from './Switch';
import { I } from './icons';
import { calcPriceBreakdown, fmtMoney, isDahil, iskontoLabel, leafCategories } from './helpers';

// Telefon: dokununca alttan açılan düzenleme sayfası; stok anahtarı kartın üzerinde
function ProductCard({ p, index, catById, settings, onOpen, onToggleStock, onZoom }) {
  const cats = leafCategories(p.categoryIds || [], catById);
  const isk = iskontoLabel(p.iskontoOrani, p.iskontoTipi);
  const hasKdv = p.kdvOrani !== null && p.kdvOrani !== undefined;
  const carpan = parseFloat(p.carpan) > 0 ? parseFloat(p.carpan) : 1;
  const isKoliMulti = carpan > 1 && String(p.unit || '').trim().toLocaleLowerCase('tr-TR') === 'koli';
  const totalPrice = (parseFloat(p.price) || 0) * carpan;
  const extraUnits = Math.max(0, (p.fiyatlar?.length || 1) - 1);
  const pb = calcPriceBreakdown(p.price, p.iskontoOrani, p.iskontoTipi, p.kdvOrani, p.kdvDahil);

  return (
    <div className={`pr-card-row${p.inStock ? '' : ' is-out'}`} style={{ '--i': Math.min(index, 12) }} onClick={() => onOpen(p)}>
      <div className="pr-m-thumb"><Thumb src={p.image} settings={settings} onClick={(e) => { e.stopPropagation(); onZoom(p.image); }} /></div>
      <div className="pr-m-main">
        <button type="button" className="pr-m-name" onClick={() => onOpen(p)}>{p.name}</button>
        {(p.stokKodu || p.markaAd) && (
          <div className="pr-meta">
            {p.stokKodu && <span className="pr-meta-ico"><I.hash size={11} /> {p.stokKodu}</span>}
            {p.markaAd && <span>{p.markaAd}</span>}
          </div>
        )}
        <div className="pr-m-price"><b>{fmtMoney(p.price, p.pbSembol)}</b><span>/ {isKoliMulti ? 'Adet' : (p.unit || '—')}</span></div>
        {(carpan !== 1 || pb.hasDiscount || pb.altPrice != null) && (
          <div className="pr-m-subprice">
            {carpan !== 1 && <span>{p.unit || 'Koli'} ×{carpan} = {fmtMoney(totalPrice, p.pbSembol)}</span>}
            {pb.hasDiscount && <span className="is-net">Net {fmtMoney(pb.net, p.pbSembol)}</span>}
            {pb.altPrice != null && <span>{pb.altLabel} {fmtMoney(pb.altPrice, p.pbSembol)}</span>}
          </div>
        )}
      </div>
      <div className="pr-m-stock">
        <Switch on={p.inStock} onChange={(v) => onToggleStock(p, v)} label={`${p.name} stok durumu`} showLabel={false} />
        {p.stokMiktari != null && <span className={`pr-qty${p.stokMiktari <= 0 ? ' is-zero' : ''}`}>{p.stokMiktari}</span>}
      </div>
      {(cats.length > 0 || hasKdv || isk || extraUnits > 0) && (
        <div className="pr-m-tags">
          {cats.slice(0, 2).map((c) => <span key={c.id} className="pr-chip">{c.name}</span>)}
          {cats.length > 2 && <span className="pr-chip is-more">+{cats.length - 2}</span>}
          {extraUnits > 0 && <span className="pr-pill is-unit">+{extraUnits} birim</span>}
          {hasKdv && <span className="pr-pill">KDV %{parseFloat(p.kdvOrani)} {isDahil(p.kdvDahil) ? 'Dahil' : 'Hariç'}</span>}
          {isk && <span className="pr-pill is-accent">İskonto {isk.text}</span>}
        </div>
      )}
    </div>
  );
}

export default memo(ProductCard);
