import { useState } from 'react';
import { useData } from '../../context/DataContext';
import { I } from './icons';
import { applyBrand } from './helpers';
import { useSection, useNotify } from './registry';
import { Card, Confirm, Field, ImageDrop, SectionHead } from './ui';

const VARSAYILAN_SECENEKLER = [
  { value: 'elma', label: 'Elma', icon: 'apple' },
  { value: 'kutu', label: 'Paket', icon: 'package' },
  { value: 'ozel', label: 'Özel Resim', icon: 'image' },
];

/** Firma kimliği: ad, logo, favicon ve resmi olmayan ürünlerde gösterilecek varsayılan görsel */
export default function FirmaSection() {
  const { siteSettings, updateSiteSettings } = useData();
  const notify = useNotify();

  const base = {
    site_adi: siteSettings.site_adi || 'Bostan Manav',
    logo: siteSettings.logo || '',
    favicon: siteSettings.favicon || '',
    tip: siteSettings.varsayilan_gorsel_tipi || 'elma',
    url: siteSettings.varsayilan_gorsel_url || '',
  };
  const [edit, setEdit] = useState({});
  const [saving, setSaving] = useState(false);
  const [resetAsk, setResetAsk] = useState(false);
  const v = { ...base, ...edit };
  const set = (k, val) => setEdit(p => ({ ...p, [k]: val }));
  const dirty = Object.keys(edit).some(k => edit[k] !== base[k]);
  const nameErr = v.site_adi.trim() ? '' : 'Site adı boş bırakılamaz.';

  const save = async () => {
    if (nameErr) { notify({ ok: false, text: nameErr }); document.getElementById('st-f-siteadi')?.querySelector('input')?.focus(); return; }
    setSaving(true);
    const result = await updateSiteSettings({
      site_adi: v.site_adi.trim(), logo: v.logo, favicon: v.favicon,
      varsayilan_gorsel_tipi: v.tip, varsayilan_gorsel_url: v.tip === 'ozel' ? v.url : '',
    });
    setSaving(false);
    if (result.success) {
      setEdit({});
      applyBrand(v.site_adi.trim(), v.favicon);
      notify({ ok: true, text: 'Firma bilgileri kaydedildi.' });
    } else {
      notify({ ok: false, text: result.error || 'Ayarlar kaydedilemedi.' });
    }
  };

  const reset = async () => {
    setResetAsk(false);
    setSaving(true);
    const result = await updateSiteSettings({ site_adi: 'Bostan Manav', logo: '', favicon: '' });
    setSaving(false);
    if (result.success) {
      setEdit({});
      document.title = 'Bostan Manav';
      notify({ ok: true, text: 'Site adı, logo ve favicon varsayılana döndü.' });
    } else {
      notify({ ok: false, text: result.error || 'Sıfırlama başarısız.' });
    }
  };

  useSection('firma', { dirty, saving, summary: base.site_adi, onSave: save, onDiscard: () => setEdit({}) });

  const name = v.site_adi.trim() || 'Firma adı';
  const initial = name.charAt(0).toLocaleUpperCase('tr');

  return (
    <>
      <SectionHead id="firma" icon="store" title="Firma ve Marka" desc="Müşterilerin ve ekibin her yerde göreceği kimlik." />

      <Card className="st-brandcard">
        <div className="st-bp" aria-label="Önizleme">
          <div className="st-bp-col">
            <span className="st-bp-cap">Üst Menüde</span>
            <div className="st-bp-island">
              <span className="st-bp-logo">{v.logo ? <img src={v.logo} alt="" /> : initial}</span>
              <b>{name}</b>
              <span className="st-bp-pills"><i /><i /><i /></span>
            </div>
          </div>
          <div className="st-bp-col">
            <span className="st-bp-cap">Tarayıcı Sekmesinde</span>
            <div className="st-bp-tab">
              <span className="st-bp-fav">{v.favicon ? <img src={v.favicon} alt="" /> : <I.globe size={14} />}</span>
              <span>{name}</span>
              <I.x size={13} />
            </div>
          </div>
        </div>

        <div className="st-stack">
          <Field label="Site Adı" anchor="st-f-siteadi" error={nameErr} hint="Yükleme ekranında, üst menüde ve tarayıcı başlığında görünür.">
            {(id) => <input id={id} className="st-input" value={v.site_adi} onChange={e => set('site_adi', e.target.value)} placeholder="Bostan Manav" />}
          </Field>

          <div className="st-two">
            <Field label="Logo" anchor="st-f-logo">
              {() => <ImageDrop value={v.logo} onChange={val => set('logo', val)} maxBytes={500 * 1024} label="Logo" icon="image" hint="PNG, JPG veya SVG · en fazla 500 KB" />}
            </Field>
            <Field label="Favicon" anchor="st-f-favicon">
              {() => <ImageDrop value={v.favicon} onChange={val => set('favicon', val)} maxBytes={200 * 1024} accept="image/*,.ico" label="Favicon" icon="globe" hint="PNG veya ICO · ideal 32×32 px" />}
            </Field>
          </div>
        </div>
      </Card>

      <Card title="Varsayılan Ürün Görseli" sub="Resmi olmayan ürünlerde bu görsel gösterilir." className="st-defimg" >
        <div id="st-f-varsayilan" className="st-opts">
          {VARSAYILAN_SECENEKLER.map(o => {
            const Ic = I[o.icon];
            return (
              <button key={o.value} type="button" className={`st-opt${v.tip === o.value ? ' is-on' : ''}`} onClick={() => { set('tip', o.value); if (o.value !== 'ozel') set('url', ''); }} aria-pressed={v.tip === o.value}>
                <span className="st-opt-ico">{o.value === 'ozel' && v.url ? <img src={v.url} alt="" /> : <Ic size={26} />}</span>
                <b>{o.label}</b>
                {v.tip === o.value && <i className="st-opt-check"><I.check size={14} /></i>}
              </button>
            );
          })}
        </div>
        {v.tip === 'ozel' && (
          <div className="st-defimg-drop">
            <ImageDrop value={v.url} onChange={val => set('url', val)} maxBytes={500 * 1024} label="Görsel" icon="image" compact hint="PNG, JPG veya SVG · en fazla 500 KB" />
          </div>
        )}
      </Card>

      <Card title="Tehlikeli Bölge" tone="danger" className="st-danger" >
        <div className="st-danger-row" id="st-f-sifirla">
          <div>
            <b>Kimliği Varsayılana Sıfırla</b>
            <p>Site adı, logo ve favicon ilk haline döner. Bu işlem geri alınamaz.</p>
          </div>
          <button type="button" className="st-btn is-danger-soft" onClick={() => setResetAsk(true)} disabled={saving}>
            <I.refresh size={17} />Sıfırla
          </button>
        </div>
      </Card>

      {resetAsk && (
        <Confirm danger icon="refresh" title="Varsayılana sıfırlansın mı?"
          text="Site adı, logo ve favicon varsayılan değerlere döner. Bu işlem geri alınamaz."
          confirmLabel="Evet, Sıfırla" onConfirm={reset} onCancel={() => setResetAsk(false)} />
      )}
    </>
  );
}
