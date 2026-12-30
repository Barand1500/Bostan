import { useEffect, useState } from 'react';
import { useData } from '../../context/DataContext';
import { I } from './icons';
import { EPOSTA_RE, parseEpostalar, sadeceRakam } from './helpers';
import { useSection, useNotify } from './registry';
import { Card, Field, SectionHead, Switch } from './ui';

/** Müşteri sepetindeki "Siparişi yolla" kanalları: e-posta, WhatsApp ve sepet notu */
export default function SiparisSection() {
  const { siteSettings, updateSiteSettings } = useData();
  const notify = useNotify();
  const [mailServisi, setMailServisi] = useState(null);

  useEffect(() => {
    fetch('/api/siparis/durum').then(r => r.json()).then(d => setMailServisi(!!d.eposta_servisi)).catch(() => setMailServisi(null));
  }, []);

  const base = {
    eposta: siteSettings?.siparis_eposta || '',
    whatsapp: siteSettings?.siparis_whatsapp || '',
    not: siteSettings?.siparis_notu || '',
    stokDus: String(siteSettings?.siparis_stok_dus || '0') === '1',
  };
  const [edit, setEdit] = useState({});
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState({});
  const v = { ...base, ...edit };
  const set = (k, val) => setEdit(p => ({ ...p, [k]: val }));
  const touch = (k) => setTouched(p => ({ ...p, [k]: true }));
  const dirty = Object.keys(edit).some(k => edit[k] !== base[k]);

  const mails = parseEpostalar(v.eposta);
  const badMails = mails.filter(m => !EPOSTA_RE.test(m));
  const wa = sadeceRakam(v.whatsapp);
  const mailErr = badMails.length ? `Geçersiz adres: ${badMails.join(', ')}` : '';
  const waErr = v.whatsapp.trim() && wa.length < 10 ? 'Numara en az 10 haneli olmalı (örn. 0532 123 45 67).' : '';

  const save = async () => {
    setTouched({ eposta: true, whatsapp: true });
    if (mailErr) { notify({ ok: false, text: 'E-posta adreslerinden biri geçersiz.' }); return; }
    if (waErr) { notify({ ok: false, text: 'WhatsApp numarası en az 10 haneli olmalı.' }); return; }
    setSaving(true);
    const result = await updateSiteSettings({
      siparis_eposta: mails.join(', '),
      siparis_whatsapp: v.whatsapp.trim(),
      siparis_notu: v.not.trim(),
      siparis_stok_dus: v.stokDus ? '1' : '0',
    });
    setSaving(false);
    if (result.success) { setEdit({}); setTouched({}); notify({ ok: true, text: 'Sipariş ayarları kaydedildi.' }); }
    else notify({ ok: false, text: result.error || 'Kaydedilemedi.' });
  };

  const baseMails = parseEpostalar(base.eposta);
  const kanallar = [
    baseMails.length ? 'E-posta' : null,
    sadeceRakam(base.whatsapp).length >= 10 ? 'WhatsApp' : null,
    base.stokDus ? 'Stok Düşümü Açık' : null,
  ].filter(Boolean);
  useSection('siparis', {
    dirty, saving, summary: kanallar.length ? kanallar.join(' · ') : 'Kanal tanımlı değil',
    onSave: save, onDiscard: () => { setEdit({}); setTouched({}); },
  });

  const showMail = mails.length > 0 && !mailErr;
  const showWa = wa.length >= 10;

  return (
    <>
      <SectionHead id="siparis" icon="cart" title="Sipariş Kanalları" desc="Müşteriler sepetten siparişi hangi yollarla size iletsin?" />
      <div className="st-split">
        <div className="st-stack">
          <Card title="Siparişin Ulaşacağı Yer">
            <div className="st-stack">
              <div className="st-two">
              <Field label="Sipariş E-postası" anchor="st-f-eposta" error={touched.eposta ? mailErr : ''}
                info={mailServisi === false ? { tone: 'warn', text: 'E-posta servisi kapalı (RESEND_API_KEY tanımlı değil); sipariş e-postaları gönderilemez.' } : null}
                hint="Birden fazla adresi virgülle ayırabilirsiniz.">
                {(id) => (
                  <>
                    <div className="st-input-ico"><I.mail size={18} />
                      <input id={id} className="st-input" value={v.eposta} onChange={e => set('eposta', e.target.value)} onBlur={() => touch('eposta')} placeholder="siparis@firma.com, patron@firma.com" inputMode="email" />
                    </div>
                    {mails.length > 0 && (
                      <div className="st-chips">
                        {mails.map((m, idx) => <span key={`${m}-${idx}`} className={EPOSTA_RE.test(m) ? '' : 'is-bad'}>{m}</span>)}
                      </div>
                    )}
                  </>
                )}
              </Field>

              <Field label="WhatsApp Numarası" anchor="st-f-whatsapp" error={touched.whatsapp ? waErr : ''} hint="Boş bırakırsanız WhatsApp seçeneği müşteriye gösterilmez.">
                {(id) => (
                  <div className="st-input-ico"><I.phone size={18} />
                    <input id={id} className="st-input" value={v.whatsapp} onChange={e => set('whatsapp', e.target.value)} onBlur={() => touch('whatsapp')} placeholder="0532 123 45 67" inputMode="tel" />
                  </div>
                )}
              </Field>

              </div>

              <Field label="Sepette Müşteriye Gösterilecek Not" optional anchor="st-f-not" hint={`${v.not.length}/300`}>
                {(id) => <textarea id={id} className="st-input st-area" rows={3} maxLength={300} value={v.not} onChange={e => set('not', e.target.value)} placeholder="Örn. Saat 16:00'ya kadar verilen siparişler aynı gün yola çıkar." />}
              </Field>
            </div>
          </Card>

          <Card title="Otomatik Stok Düşümü" sub="Müşteri ekranından gelen siparişlerde stok miktarı otomatik güncellensin mi?">
            <ul className="st-toggles">
              <li id="st-f-stokdus" className={v.stokDus ? 'is-on' : ''}>
                <button type="button" className="st-toggle-hit" onClick={() => set('stokDus', !v.stokDus)} aria-label="Sipariş Gelince Stoktan Düş" tabIndex={-1} />
                <span className="st-toggle-ico"><I.stock size={19} /></span>
                <div>
                  <b>Sipariş Gelince Stoktan Düş</b>
                  <p>Sipariş edilen ürünlerin miktar × çarpan toplamı stok miktarından otomatik düşülür; 0&apos;ın altına inmez. Stok 0&apos;a ulaşınca ürün otomatik Stokta Yok olur (müşteri ekranında gösterilip gizleneceği Müşteri Ekranı ayarından belirlenir). Stok miktarı girilmemiş ürünlere dokunulmaz.</p>
                </div>
                <Switch checked={v.stokDus} onChange={val => set('stokDus', val)} label="Sipariş Gelince Stoktan Düş" />
              </li>
            </ul>
          </Card>
        </div>

        <aside className="st-pvcol" aria-label="Önizleme">
          <span className="st-bp-cap">Müşteri Sepetinde</span>
          <div className="st-cartpv">
            <div className="st-cartpv-head"><b>Sepetim</b><span>3 ürün</span></div>
            {v.not.trim() && <p className="st-cartpv-note"><I.info size={15} />{v.not.trim()}</p>}
            <div className="st-cartpv-btns">
              {showMail && <span className="is-main"><I.mail size={17} />E-posta ile Gönder</span>}
              {showWa && <span className={showMail ? '' : 'is-main'}><I.wa size={17} />WhatsApp ile Gönder</span>}
              {!showMail && !showWa && <span className="is-none">Henüz kanal tanımlı değil</span>}
            </div>
          </div>
          <p className="st-pv-cap">Her sipariş numaralanır ve kayıt altına alınır. E-postayı yanıtlarsanız cevap müşteriye gider.</p>
        </aside>
      </div>
    </>
  );
}
