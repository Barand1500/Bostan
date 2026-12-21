import { useState } from 'react';
import { useData } from '../../context/DataContext';
import { DEFAULT_MUSTERI_GORUNUM, MUSTERI_GORUNUM_FIELDS, parseMusteriGorunum } from '../../utils/musteriGorunum';
import { I } from './icons';
import { useSection, useNotify } from './registry';
import { Card, SectionHead, Switch } from './ui';

/* Alanların simgeleri ve önizlemede nasıl görüneceği (örnek veri sektöre özel değildir) */
const ALAN = {
  stok_kodu:      { icon: 'hash',    preview: () => <span className="st-pv-meta"><I.hash size={13} />ÜR-1042</span> },
  barkod:         { icon: 'barcode', preview: () => <span className="st-pv-meta"><I.barcode size={13} />869 0000 12345</span> },
  koli_ici_adet:  { icon: 'package', preview: () => <span className="st-pv-chip">Koli içi 12</span> },
  adet_gr:        { icon: 'scale',   preview: () => <span className="st-pv-chip">500 gr</span> },
  aciklama:       { icon: 'text',    preview: () => <span className="st-pv-desc">Kısa ürün açıklaması bu satırda görünür.</span> },
  stok_miktari:   { icon: 'stock',   preview: () => <span className="st-pv-meta"><I.stock size={13} />240 adet stokta</span> },
  kdv:            { icon: 'receipt', preview: () => <span className="st-pv-meta"><I.receipt size={13} />KDV %10 · Dahil · Hariç 113,64 ₺</span> },
  son_guncelleme: { icon: 'clock',   preview: () => <span className="st-pv-meta"><I.clock size={13} />{new Date().toLocaleDateString('tr-TR')}</span> },
};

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
                ['raf', 'Raf', 'Yatay gezilen reyonlar'],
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
              const Ic = I[ALAN[f.key]?.icon || 'info'];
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
          <div className="st-pv">
            <div className="st-pv-img"><I.package size={34} /></div>
            <div className="st-pv-body">
              <b className="st-pv-name">Örnek ürün</b>
              {MUSTERI_GORUNUM_FIELDS.map(f => (
                <div key={f.key} className={`st-pv-row${v[f.key] ? '' : ' is-off'}`}>
                  <div>{ALAN[f.key]?.preview()}</div>
                </div>
              ))}
              {priceMode === 'koli' ? (
                <div className="st-pv-price" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
                  <div><b>152,00 ₺</b> <span>/ koli</span></div>
                  <small style={{ fontSize: 11.5, opacity: 0.7 }}>×20 · 7,60 ₺ / birim</small>
                </div>
              ) : (
                <div className="st-pv-price" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
                  <div><b>7,60 ₺</b> <span>/ adet</span></div>
                  <small style={{ fontSize: 11.5, opacity: 0.7 }}>Koli (×20) · 152,00 ₺</small>
                </div>
              )}
            </div>
            <span className="st-pv-add"><I.plus size={18} /></span>
          </div>
        </aside>
      </div>
    </>
  );
}
