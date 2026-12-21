import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useData } from '../../context/DataContext';
import QrCode from '../../components/QrCode';
import { qrPng } from '../../utils/qr';
import { kartAyarlari, kartLink, normalizeSiteAdresi } from '../../utils/kart';
import { I } from './icons';
import { sadeceRakam } from './helpers';
import { useSection, useNotify } from './registry';
import { Card, Field, SectionHead, Switch } from './ui';
import './kart.css';

/** Firma kartı: herkese açık fiyat listesi sayfası + QR kod (adres buradan girilir) */
export default function KartSection() {
  const { siteSettings, updateSiteSettings } = useData();
  const notify = useNotify();
  const base = kartAyarlari(siteSettings);
  const [edit, setEdit] = useState({});
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState({});
  const [printing, setPrinting] = useState(false);
  const v = { ...base, ...edit };
  const set = (k, val) => setEdit(p => ({ ...p, [k]: val }));
  const dirty = Object.keys(edit).some(k => edit[k] !== base[k]);

  const adres = normalizeSiteAdresi(v.adres);
  const adresErr = adres === null ? 'Adres bu biçimde olmalı: siparis.firma.com ya da https://siparis.firma.com' : '';
  const tel = sadeceRakam(v.telefon);
  const telErr = v.telefon.trim() && tel.length < 10 ? 'Numara en az 10 haneli olmalı (örn. 0532 123 45 67).' : '';
  const link = adres ? kartLink(adres) : '';
  const savedLink = kartLink(base.adres);
  const yayinda = base.acik && !!savedLink;

  const save = async () => {
    setTouched({ adres: true, telefon: true });
    if (adresErr) { notify({ ok: false, text: 'Site adresi geçersiz.' }); return; }
    if (telErr) { notify({ ok: false, text: 'Telefon numarası en az 10 haneli olmalı.' }); return; }
    setSaving(true);
    const result = await updateSiteSettings({
      kart_acik: v.acik ? '1' : '0',
      kart_site_adresi: adres || '',
      kart_tanitim: v.tanitim.trim(),
      kart_telefon: v.telefon.trim(),
      kart_adres: v.konum.trim(),
      kart_stok_gizle: v.stokGizle ? '1' : '0',
      kart_fiyat_goster: v.fiyatGoster ? '1' : '0',
    });
    setSaving(false);
    if (result.success) { setEdit({}); setTouched({}); notify({ ok: true, text: 'Firma kartı ayarları kaydedildi.' }); }
    else notify({ ok: false, text: result.error || 'Kaydedilemedi.' });
  };

  useSection('kart', {
    dirty, saving,
    summary: yayinda ? 'Yayında' : (base.acik ? 'Adres girilmeli' : 'Kapalı'),
    onSave: save, onDiscard: () => { setEdit({}); setTouched({}); },
  });

  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); notify({ ok: true, text: 'Bağlantı kopyalandı.' }); }
    catch { notify({ ok: false, text: 'Kopyalanamadı; bağlantıyı elle seçip kopyalayın.' }); }
  };

  const download = async () => {
    const blob = await qrPng(link);
    if (!blob) { notify({ ok: false, text: 'QR kod üretilemedi.' }); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'firma-karti-qr.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  useEffect(() => {
    if (!printing) return undefined;
    document.body.classList.add('kt-printing');
    const done = () => { document.body.classList.remove('kt-printing'); setPrinting(false); };
    window.addEventListener('afterprint', done, { once: true });
    const t = setTimeout(() => window.print(), 80);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', done); document.body.classList.remove('kt-printing'); };
  }, [printing]);

  const ad = siteSettings?.site_adi || 'Firma';
  const logo = siteSettings?.logo;

  return (
    <>
      <SectionHead id="kart" icon="qr" title="Firma Kartı ve QR" desc="Giriş istemeyen herkese açık sayfa: firma bilgileriniz ve güncel fiyat listesi." />
      <div className="st-split">
        <div className="st-stack">
          <Card title="Yayın">
            <ul className="st-toggles">
              <li id="st-f-kartacik" className={v.acik ? 'is-on' : ''}>
                <button type="button" className="st-toggle-hit" onClick={() => set('acik', !v.acik)} aria-label="Sayfa Herkese Açık" tabIndex={-1} />
                <span className="st-toggle-ico"><I.globe size={19} /></span>
                <div><b>Sayfa Herkese Açık</b><p>Açıkken bağlantıyı ve QR kodu okutan herkes fiyat listesini görür. Kapatınca bağlantı hemen çalışmaz olur.</p></div>
                <Switch checked={v.acik} onChange={(x) => set('acik', x)} label="Sayfa Herkese Açık" />
              </li>
            </ul>
          </Card>

          <Card title="Adres" sub="QR kod, müşterilerin siteye girdiği bu adrese göre üretilir.">
            <Field label="Site Adresi" anchor="st-f-kartadres" error={touched.adres ? adresErr : ''}
              hint={adres ? undefined : 'Örn. siparis.firma.com'}>
              {(id) => (
                <>
                  <div className="st-input-ico"><I.globe size={18} />
                    <input id={id} className="st-input" value={v.adres} onChange={e => set('adres', e.target.value)} onBlur={() => setTouched(p => ({ ...p, adres: true }))} placeholder="siparis.firma.com" inputMode="url" autoCapitalize="off" spellCheck={false} />
                  </div>
                  {link && <p className="kt-linkline"><I.link size={15} /><span>{link}</span></p>}
                </>
              )}
            </Field>
            <p className="kt-warn"><I.info size={15} />Basılı QR&apos;lar bu adrese gider. Adres sonradan değişirse QR&apos;ı yeniden basmanız gerekir.</p>
          </Card>

          <Card title="Sayfada Görünenler">
            <div className="st-stack">
              <Field label="Kısa Tanıtım" optional anchor="st-f-karttanitim" hint={`${v.tanitim.length}/300`}>
                {(id) => <textarea id={id} className="st-input st-area" rows={3} maxLength={300} value={v.tanitim} onChange={e => set('tanitim', e.target.value)} placeholder="Örn. 1998'den beri taze ürünü kapınıza getiriyoruz." />}
              </Field>
              <div className="st-two">
                <Field label="Telefon" optional error={touched.telefon ? telErr : ''}>
                  {(id) => (
                    <div className="st-input-ico"><I.phone size={18} />
                      <input id={id} className="st-input" value={v.telefon} onChange={e => set('telefon', e.target.value)} onBlur={() => setTouched(p => ({ ...p, telefon: true }))} placeholder="0212 123 45 67" inputMode="tel" />
                    </div>
                  )}
                </Field>
                <Field label="Adres" optional>
                  {(id) => (
                    <div className="st-input-ico"><I.pin size={18} />
                      <input id={id} className="st-input" value={v.konum} onChange={e => set('konum', e.target.value)} maxLength={240} placeholder="Mahalle, sokak, ilçe / il" />
                    </div>
                  )}
                </Field>
              </div>
              <ul className="st-toggles">
                <li className={v.fiyatGoster ? 'is-on' : ''}>
                  <button type="button" className="st-toggle-hit" onClick={() => set('fiyatGoster', !v.fiyatGoster)} aria-label="Fiyatları Göster" tabIndex={-1} />
                  <span className="st-toggle-ico"><I.tag size={19} /></span>
                  <div><b>Fiyatları Göster</b><p>Kapatırsanız sayfa fiyatsız bir katalog olur.</p></div>
                  <Switch checked={v.fiyatGoster} onChange={(x) => set('fiyatGoster', x)} label="Fiyatları Göster" />
                </li>
                <li className={v.stokGizle ? 'is-on' : ''}>
                  <button type="button" className="st-toggle-hit" onClick={() => set('stokGizle', !v.stokGizle)} aria-label="Stokta Olmayanları Gizle" tabIndex={-1} />
                  <span className="st-toggle-ico"><I.box size={19} /></span>
                  <div><b>Stokta Olmayanları Gizle</b><p>Kapalıyken "Stokta Yok" etiketiyle listelenir.</p></div>
                  <Switch checked={v.stokGizle} onChange={(x) => set('stokGizle', x)} label="Stokta Olmayanları Gizle" />
                </li>
              </ul>
            </div>
          </Card>
        </div>

        <aside className="st-pvcol" aria-label="QR kod" id="st-f-kartqr">
          <span className="st-bp-cap">QR kod</span>
          <div className="kt-qrcard">
            <span className={`kt-state${yayinda ? ' is-on' : ''}`}>{yayinda ? 'Yayında' : (base.acik ? 'Adres Bekleniyor' : 'Kapalı')}</span>
            {link ? (
              <div className="kt-qr"><QrCode text={link} quiet={1} label="Firma kartı QR kodu" /></div>
            ) : (
              <div className="kt-qr is-empty"><I.qr size={44} /><span>Site adresini girince QR burada görünür</span></div>
            )}
            <b className="kt-name">{ad}</b>
            <p className="kt-url">{link || 'Adres girilmedi'}</p>
            <div className="kt-acts">
              <button type="button" className="st-btn is-soft is-sm" onClick={copy} disabled={!link}><I.copy size={16} />Kopyala</button>
              <a className={`st-btn is-soft is-sm${yayinda ? '' : ' is-off'}`} href={yayinda ? savedLink : undefined} target="_blank" rel="noreferrer" aria-disabled={!yayinda}><I.ext size={16} />Aç</a>
              <button type="button" className="st-btn is-ghost is-sm" onClick={download} disabled={!link}><I.download size={16} />PNG İndir</button>
              <button type="button" className="st-btn is-ghost is-sm" onClick={() => setPrinting(true)} disabled={!link}><I.printer size={16} />Kartı Yazdır</button>
            </div>
          </div>
          <p className="st-pv-cap">Değişiklikler Kaydet&apos;e basınca yayına girer. &quot;Aç&quot; kayıtlı adresi açar.</p>
        </aside>
      </div>

      {printing && createPortal(
        <div className="kt-print-root">
          <div className="kt-sheet">
            {logo && <img className="kt-sheet-logo" src={logo} alt="" />}
            <h1>{ad}</h1>
            <p className="kt-sheet-lead">Güncel fiyat listemiz için okutun</p>
            <div className="kt-sheet-qr"><QrCode text={link} quiet={2} /></div>
            <p className="kt-sheet-url">{link.replace(/^https?:\/\//, '')}</p>
            {v.telefon.trim() && <p className="kt-sheet-tel">{v.telefon.trim()}</p>}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
