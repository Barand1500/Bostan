import { useState } from 'react';
import { useData } from '../../context/DataContext';
import { DEFAULT_MUSTERI_GORUNUM, MUSTERI_GORUNUM_FIELDS, parseMusteriGorunum } from '../../utils/musteriGorunum';
import { I } from './icons';
import { useSection, useNotify } from './registry';
import { Card, SectionHead, Switch } from './ui';

import ProductCard from '../customer/ProductCard';
import { Barcode } from '../customer/Kunye';

const ALAN = {
  stok_kodu: 'hash', barkod: 'barcode', koli_ici_adet: 'package', adet_gr: 'scale',
  aciklama: 'text', stok_miktari: 'stock', kdv: 'receipt', son_guncelleme: 'clock',
};

const example = {
  id: 'preview', name: 'Örnek ürün 500 GR', stokKodu: 'ÜR-1042', barkod: '8681771000370',
  unit: 'Koli', price: 7.6, carpan: 20, adetGr: 500, stokMiktari: 240,
  kdvOrani: 10, kdvDahil: true, aciklama: 'Kısa ürün açıklaması', categoryIds: [],
};

function CardPreview({ settings, values }) {
  const [flipped, flip] = useState(false);
  const [cart, setCart] = useState({});
  const [zoom, setZoom] = useState(null);
  const [sample] = useState(() => ({ ...example, lastPriceChange: new Date().toISOString() }));
  return (
    <div className="cp-root cp-v cp-preview" data-design={values.tasarim}
      onClick={e => {
        const copy = e.target.closest('[data-copy]');
        if (copy) navigator.clipboard?.writeText(copy.dataset.copy).catch(() => {});
      }}>
      <ProductCard p={sample} view="grid" index={0} discount={10} categories={[]} markalar={[]}
        siteSettings={settings} gorunum={values} flipped={flipped} cartQ={cart}
        onQty={(_, key, qty) => setCart(qty ? { [key]: qty } : {})}
        onDetail={id => { flip(id != null); setZoom(null); }} onZoom={setZoom} />
      {zoom && <button type="button" className="cp-preview-code" onClick={() => setZoom(null)} aria-label="Barkodu kapat">
        <Barcode code={zoom} />
      </button>}
    </div>
  );
}

/** Müşteri ekranında ürün kartında hangi bilgilerin gösterileceği: anında canlı önizleme */
export default function MusteriSection() {
  const { siteSettings, updateSiteSettings } = useData();
  const notify = useNotify();
  const base = parseMusteriGorunum(siteSettings?.musteri_gorunum_ayarlari);
  const [edit, setEdit] = useState(null); // null = değişiklik yok
  const [saving, setSaving] = useState(false);
  const v = edit || base;
  const dirty = !!edit && (
    edit.tasarim !== base.tasarim ||
    MUSTERI_GORUNUM_FIELDS.some(f => !!edit[f.key] !== !!base[f.key]) ||
    (edit.fiyat_gosterim || 'birim') !== (base.fiyat_gosterim || 'birim')
  );
  const openCount = MUSTERI_GORUNUM_FIELDS.filter(f => v[f.key]).length;
  const priceMode = v.fiyat_gosterim === 'koli' ? 'koli' : 'birim';

  const toggle = (key) => setEdit(prev => ({ ...(prev || base), [key]: !(prev || base)[key] }));
  const setPriceMode = (mode) => setEdit(prev => ({ ...(prev || base), fiyat_gosterim: mode }));
  const allOn = () => {
    const all = { ...v };
    MUSTERI_GORUNUM_FIELDS.forEach(f => { all[f.key] = true; });
    setEdit(all);
  };
  const defaults = () => setEdit({ ...DEFAULT_MUSTERI_GORUNUM, tasarim: v.tasarim });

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
      <SectionHead id="musteri" icon="layout" title="Müşteri ekranı" desc="Mağazanızın tasarımını ve ürün kartlarında gösterilecek bilgileri seçin." />
      <div className="st-split">
        <div className="st-stack" style={{ minWidth: 0 }}>
          <Card title="Mağaza tasarımı" sub="Kaydettiğiniz tasarım tüm müşterileriniz için geçerli olur.">
            <div className="st-designs">
              {[
                ['mevcut', 'Mevcut', 'Sade ürün ızgarası'],
                ['vitrin', 'Vitrin', 'Öne çıkan ürünler ve kartlar'],
              ].map(([id, name, desc]) => (
                <label key={id} className={v.tasarim === id ? 'is-selected' : ''}>
                  <span aria-hidden="true" className={`st-mini st-mini-${id}`}>
                    <i /><i /><i /><i /><i /><i />
                  </span>
                  <input type="radio" name="tasarim" checked={v.tasarim === id} disabled={saving}
                    onChange={() => setEdit({ ...v, tasarim: id })} />
                  <b>{name}</b><small>{desc}</small>
                </label>
              ))}
            </div>
          </Card>
          <Card title="Fiyat gösterim şekli" sub="Müşteri ürün kartında hangi fiyatın büyük yazılacağını seçin. Sepet her zaman koli/çarpanlı tutarı hesaplar.">
            <div className="st-opts is-wide" role="radiogroup" aria-label="Fiyat gösterim şekli">
              <button
                type="button"
                role="radio"
                aria-checked={priceMode === 'birim'}
                className={`st-opt is-row${priceMode === 'birim' ? ' is-on' : ''}`}
                onClick={() => setPriceMode('birim')}
              >
                <span className="st-opt-ico"><I.tag size={22} /></span>
                <span className="st-opt-txt">
                  <b>Adet (Birim) fiyatı</b>
                  <small>Kartta tekli fiyat (ör. 7,60 ₺ / adet) görünür; sepette koli tutarı hesaplanır.</small>
                </span>
                {priceMode === 'birim' && <i className="st-opt-check"><I.check size={14} /></i>}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={priceMode === 'koli'}
                className={`st-opt is-row${priceMode === 'koli' ? ' is-on' : ''}`}
                onClick={() => setPriceMode('koli')}
              >
                <span className="st-opt-ico"><I.package size={22} /></span>
                <span className="st-opt-txt">
                  <b>Koli (Çarpanlı) fiyatı</b>
                  <small>Kartta doğrudan çarpılmış koli fiyatı (ör. 152,00 ₺ / koli) görünür.</small>
                </span>
                {priceMode === 'koli' && <i className="st-opt-check"><I.check size={14} /></i>}
              </button>
            </div>
          </Card>

          <Card title="Gösterilecek bilgiler" sub="İsim, fiyat, birim ve görsel her zaman görünür."
          right={(
            <div className="st-tools">
              <button type="button" className="st-btn is-soft is-sm" onClick={allOn}><I.check size={16} />Tümünü aç</button>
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
          <span className="st-bp-cap">Müşteri ürün kartı · {openCount} bilgi açık</span>
          <CardPreview settings={siteSettings} values={v} />
          <small>Görsele dokunarak kartı çevirin. Buradaki miktar değişiklikleri örnektir.</small>
        </aside>
      </div>
    </>
  );
}
