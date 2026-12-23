import { useState } from 'react';
import { useData } from '../../context/DataContext';
import { DEFAULT_MUSTERI_GORUNUM, MUSTERI_GORUNUM_FIELDS, parseMusteriGorunum } from '../../utils/musteriGorunum';
import { I } from './icons';
import { useSection, useNotify } from './registry';
import { Card, SectionHead, Switch } from './ui';

import { ShelfItem } from '../customer/Items';
import ProductPage from '../customer/ProductPage';
import { defaultVisual } from '../customer/facts';
import { foldUnitKey, isBaseUnitMode } from '../customer/pricing';
import '../../styles/cp-base.css';
import '../../styles/cp-catalog.css';
import '../../styles/cp-product.css';
import '../../styles/cp-cart.css';

const ALAN = {
  stok_kodu: 'hash', barkod: 'barcode', koli_ici_adet: 'package', adet_gr: 'scale',
  aciklama: 'text', stok_miktari: 'stock', kdv: 'receipt', son_guncelleme: 'clock',
};

const example = {
  id: 'preview', name: 'Örnek ürün 500 GR', stokKodu: 'ÜR-1042', barkod: '8681771000370',
  unit: 'Koli', price: 7.6, carpan: 20, adetGr: 500, stokMiktari: 240,
  kdvOrani: 10, kdvDahil: true, aciklama: 'Kısa ürün açıklaması', categoryIds: [],
};

const WEIGHT_UNITS = new Set(['kg', 'gr', 'gram', 'lt', 'litre', 'ml']);
const unitIcon = (name) => {
  const k = foldUnitKey(name);
  if (k === 'adet') return I.tag;
  if (WEIGHT_UNITS.has(k)) return I.scale;
  return I.package;
};
const unitModeKey = (mode) => (isBaseUnitMode(mode) ? 'adet' : foldUnitKey(mode));

function CardPreview({ settings, values }) {
  const [open, setOpen] = useState(false);
  const [cart, setCart] = useState({});
  const [flipped, setFlipped] = useState(false);
  const [nowIso] = useState(() => new Date().toISOString());
  const sample = (() => {
    const mode = values?.fiyat_gosterim;
    if (isBaseUnitMode(mode) || foldUnitKey(mode) === 'koli') {
      return { ...example, unit: 'Koli', carpan: 20, lastPriceChange: nowIso };
    }
    const carpan = WEIGHT_UNITS.has(foldUnitKey(mode)) ? 1 : 6;
    return { ...example, unit: mode, carpan, lastPriceChange: nowIso };
  })();
  const ctx = {
    discount: 10, categories: [], markalar: [], order: undefined, gorunum: values, dv: defaultVisual(settings),
    hitQ: '',
    onQty: (_, key, qty) => setCart(qty ? { [key]: qty } : {}),
    onOpen: () => { setFlipped(false); setOpen(true); },
    onFlip: () => setFlipped(v => !v),
  };
  return (
    <div className="cp-root cp-preview"
      onClick={e => {
        const copy = e.target.closest('[data-copy]');
        if (copy) navigator.clipboard?.writeText(copy.dataset.copy).catch(() => {});
      }}>
      <div className="cp-shelf">
        <ShelfItem p={sample} ozelList={null} isCustomList={false} cartQ={cart} ctx={ctx} eager flipped={flipped} />
      </div>
      {open && (
        <div className="cp-preview-detail">
          <button type="button" className="cp-preview-close" onClick={() => setOpen(false)} aria-label="Ürün sayfasını kapat">×</button>
          <ProductPage inline p={sample} ozelList={null} isCustomList={false} cartQ={cart} ctx={ctx} onZoom={() => {}} />
        </div>
      )}
    </div>
  );
}

/** Müşteri ekranında ürün kartında hangi bilgilerin gösterileceği: anında canlı önizleme */
export default function MusteriSection() {
  const { siteSettings, updateSiteSettings, units } = useData();
  const notify = useNotify();
  const base = parseMusteriGorunum(siteSettings?.musteri_gorunum_ayarlari);
  const [edit, setEdit] = useState(null); // null = değişiklik yok
  const [saving, setSaving] = useState(false);
  const v = edit || base;
  const dirty = !!edit && (
    MUSTERI_GORUNUM_FIELDS.some(f => !!edit[f.key] !== !!base[f.key]) ||
    unitModeKey(edit.fiyat_gosterim) !== unitModeKey(base.fiyat_gosterim) ||
    (edit.stoksuz || 'goster') !== (base.stoksuz || 'goster')
  );
  const openCount = MUSTERI_GORUNUM_FIELDS.filter(f => v[f.key]).length;
  const unitOptions = Array.isArray(units) && units.length > 0
    ? units
    : [{ id: 'adet', name: 'Adet' }, { id: 'koli', name: 'Koli' }];
  const activeUnitKey = unitModeKey(v.fiyat_gosterim);
  const matchedUnit = unitOptions.find(u => foldUnitKey(u.name) === activeUnitKey);
  const selectedUnitName = matchedUnit?.name || (isBaseUnitMode(v.fiyat_gosterim) ? 'Adet' : v.fiyat_gosterim);

  const toggle = (key) => setEdit(prev => ({ ...(prev || base), [key]: !(prev || base)[key] }));
  const setPriceMode = (mode) => setEdit(prev => ({ ...(prev || base), fiyat_gosterim: mode }));
  const outMode = v.stoksuz === 'gizle' ? 'gizle' : 'goster';
  const setOutMode = (mode) => setEdit(prev => ({ ...(prev || base), stoksuz: mode }));
  const allOn = () => {
    const all = { ...v };
    MUSTERI_GORUNUM_FIELDS.forEach(f => { all[f.key] = true; });
    setEdit(all);
  };
  const defaults = () => setEdit({ ...DEFAULT_MUSTERI_GORUNUM });

  const save = async () => {
    setSaving(true);
    const result = await updateSiteSettings({ musteri_gorunum_ayarlari: JSON.stringify(v) });
    setSaving(false);
    if (result.success) { setEdit(null); notify({ ok: true, text: 'Müşteri ekranı görünümü kaydedildi.' }); }
    else notify({ ok: false, text: result.error || 'Ayarlar kaydedilemedi.' });
  };

  useSection('musteri', {
    dirty, saving,
    summary: `${MUSTERI_GORUNUM_FIELDS.filter(f => base[f.key]).length} / ${MUSTERI_GORUNUM_FIELDS.length} bilgi açık`,
    onSave: save, onDiscard: () => setEdit(null),
  });

  return (
    <>
      <SectionHead id="musteri" icon="layout" title="Müşteri Ekranı" desc="Müşteri ürün kartlarında gösterilecek bilgileri seçin." />
      <div className="st-split">
        <div className="st-stack" style={{ minWidth: 0 }}>
          <Card title="Fiyat Gösterim Şekli" sub="Müşteri ürün kartında varsayılan olarak hangi birimin fiyatının öne çıkacağını seçin. Sepet her zaman seçili paketin tutarını hesaplar.">
            <div className="st-unit-opts" role="radiogroup" aria-label="Fiyat Gösterim Şekli">
              {unitOptions.map((u) => {
                const key = foldUnitKey(u.name);
                const on = activeUnitKey === key;
                const Ic = unitIcon(u.name);
                const nextMode = key === 'adet' ? 'birim' : u.name;
                return (
                  <button
                    key={u.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className={`st-unit-opt${on ? ' is-on' : ''}`}
                    onClick={() => setPriceMode(nextMode)}
                  >
                    <span className="st-opt-ico"><Ic size={18} /></span>
                    <b>{u.name}</b>
                    {on && <i className="st-opt-check"><I.check size={13} /></i>}
                  </button>
                );
              })}
            </div>
            <p className="st-unit-hint">
              {isBaseUnitMode(v.fiyat_gosterim)
                ? 'Kartta tekli Adet fiyatı (ör. 7,60 ₺ / adet) büyük görünür; çok birimli ürünlerde Adet seçili açılır, sepette seçili paketin tutarı hesaplanır.'
                : `Kartta ${selectedUnitName} fiyatı büyük görünür; bu birimi olmayan ürünlerde otomatik olarak Adet (veya ürünün varsayılan birimi) gösterilir.`}
            </p>
          </Card>

          <Card title="Stokta Olmayan Ürünler" sub="Ürünler sayfasında Stokta Yok yapılan ürünler müşteri ekranında nasıl görünsün?">
            <div className="st-opts is-wide" role="radiogroup" aria-label="Stokta Olmayan Ürünler">
              <button
                type="button"
                role="radio"
                aria-checked={outMode === 'goster'}
                className={`st-opt is-row${outMode === 'goster' ? ' is-on' : ''}`}
                onClick={() => setOutMode('goster')}
              >
                <span className="st-opt-ico"><I.box size={22} /></span>
                <span className="st-opt-txt">
                  <b>Göster</b>
                  <small>Soluk görünür, "Stokta Yok" etiketi taşır ve reyonun en sonunda durur; sepete eklenemez.</small>
                </span>
                {outMode === 'goster' && <i className="st-opt-check"><I.check size={14} /></i>}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={outMode === 'gizle'}
                className={`st-opt is-row${outMode === 'gizle' ? ' is-on' : ''}`}
                onClick={() => setOutMode('gizle')}
              >
                <span className="st-opt-ico"><I.lock size={22} /></span>
                <span className="st-opt-txt">
                  <b>Gizle</b>
                  <small>Stoğa girene kadar müşteri ekranında hiç görünmez.</small>
                </span>
                {outMode === 'gizle' && <i className="st-opt-check"><I.check size={14} /></i>}
              </button>
            </div>
          </Card>

          <Card title="Gösterilecek Bilgiler" sub="İsim, fiyat, birim ve görsel her zaman görünür."
          right={(
            <div className="st-tools">
              <button type="button" className="st-btn is-soft is-sm" onClick={allOn}><I.check size={16} />Tümünü Aç</button>
              <button type="button" className="st-btn is-ghost is-sm" onClick={defaults}><I.refresh size={16} />Varsayılan</button>
            </div>
          )}>
          <ul className="st-toggles">
            {MUSTERI_GORUNUM_FIELDS.map(f => {
              const Ic = I[ALAN[f.key] || 'info'];
              return (
                <li key={f.key} id={`st-f-gor-${f.key}`} className={v[f.key] ? 'is-on' : ''}>
                  <button type="button" className="st-toggle-hit" onClick={() => toggle(f.key)} aria-label={f.label} tabIndex={-1} />
                  <span className="st-toggle-ico"><Ic size={19} /></span>
                  <div><b>{f.label}</b><p>{f.desc}</p></div>
                  <Switch checked={!!v[f.key]} onChange={() => toggle(f.key)} label={f.label} />
                </li>
              );
            })}
          </ul>
        </Card>
        </div>

        <aside className="st-pvcol" aria-label="Önizleme">
          <span className="st-bp-cap">Müşteri Ürün Kartı · {openCount} Bilgi Açık</span>
          <CardPreview settings={siteSettings} values={v} />
          <small>Görsele dokunarak ürün sayfasını açın. Buradaki miktar değişiklikleri örnektir.</small>
        </aside>
      </div>
    </>
  );
}
