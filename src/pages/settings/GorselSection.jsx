import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useData } from '../../context/DataContext';
import { I } from './icons';
import { useSection, useNotify } from './registry';
import { Card, SectionHead, Spinner } from './ui';

const duzelt = (d) => ({ urunDb: Number(d?.urunDb) || 0, urunDosya: Number(d?.urunDosya) || 0, markaDb: Number(d?.markaDb) || 0, markaDosya: Number(d?.markaDosya) || 0 });

const SECENEKLER = [
  { value: 'veritabani', icon: 'database', label: 'Veritabanı', desc: 'Görseller veritabanında tutulur. Kurulum gerektirmez, taşınması kolaydır.' },
  { value: 'dosya', icon: 'folder', label: 'Dosya Sistemi', desc: 'Görseller sunucu klasöründe durur. Veritabanı küçük kalır, sayfalar daha hızlı açılır.' },
];

/** Ürün ve marka görsellerinin nerede saklanacağı; yöntem değişirken mevcut görselleri taşıma */
export default function GorselSection() {
  const { siteSettings, updateSiteSettings, fetchData } = useData();
  const notify = useNotify();
  const [tipLocal, setTipLocal] = useState(null);
  const [durum, setDurum] = useState(null);
  const [hedef, setHedef] = useState(null);
  const [busy, setBusy] = useState(false);
  const tip = tipLocal ?? siteSettings?.gorsel_kayit_tipi ?? 'veritabani';

  const refreshDurum = () =>
    fetch('/api/gorsel-durum').then(r => r.json()).then(d => setDurum(duzelt(d)))
      .catch(() => setDurum({ urunDb: 0, urunDosya: 0, markaDb: 0, markaDosya: 0 }));

  useEffect(() => {
    // Sayfa yenilenince doğru değeri doğrudan sunucudan oku
    fetch('/api/ayarlar').then(r => r.json()).then(d => { if (d.gorsel_kayit_tipi) setTipLocal(d.gorsel_kayit_tipi); }).catch(() => {});
    fetch('/api/gorsel-durum').then(r => r.json()).then(d => setDurum(duzelt(d)))
      .catch(() => setDurum({ urunDb: 0, urunDosya: 0, markaDb: 0, markaDosya: 0 }));
  }, []);

  useSection('gorsel', { summary: SECENEKLER.find(s => s.value === tip)?.label || '' });

  useEffect(() => {
    if (!hedef) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') setHedef(null); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [hedef]);

  const kaydetTercih = async (h) => {
    const res = await updateSiteSettings({ gorsel_kayit_tipi: h });
    if (res?.success === false) return false;
    setTipLocal(h);
    return true;
  };

  // tasi=false: yalnızca tercihi kaydet; tasi=true: mevcut görselleri de taşı
  const onayla = async (tasi) => {
    const h = hedef;
    setHedef(null);
    if (!tasi) {
      const ok = await kaydetTercih(h);
      if (ok) notify({ ok: true, text: 'Saklama yöntemi kaydedildi.' });
      else notify({ ok: false, text: 'Saklama yöntemi kaydedilemedi.' });
      return;
    }
    setBusy(true);
    try {
      const endpoint = h === 'dosya' ? '/api/migrate-gorsel' : '/api/migrate-gorsel-geri';
      const r = await fetch(endpoint, { method: 'POST' });
      const data = await r.json().catch(() => ({}));
      const saved = await kaydetTercih(h);
      await refreshDurum();
      if (r.ok && data.ok) {
        await fetchData();
        notify({ ok: true, text: `Taşındı: ${data.urunSayisi} ürün, ${data.markaSayisi} marka.${data.hata > 0 ? ` (${data.hata} hata)` : ''}` });
      } else {
        notify({ ok: false, text: data.error || (saved ? 'Geçiş sırasında bir hata oluştu. Tercih yine de kaydedildi.' : 'Geçiş ve tercih kaydı başarısız oldu.') });
      }
    } catch {
      const saved = await kaydetTercih(h);
      await refreshDurum();
      notify({ ok: false, text: saved ? 'Sunucu yanıt vermedi; görseller taşınmamış olabilir. Tercih kaydedildi.' : 'Sunucu yanıt vermedi; işlem başarısız.' });
    }
    setBusy(false);
  };

  const db = durum ? durum.urunDb + durum.markaDb : null;
  const dosya = durum ? durum.urunDosya + durum.markaDosya : null;
  const toplam = (db || 0) + (dosya || 0);
  const tasinacak = hedef && durum ? (hedef === 'dosya' ? db : dosya) : 0;
  const hedefAd = hedef === 'dosya' ? 'Dosya Sistemi' : 'Veritabanı';

  return (
    <>
      <SectionHead id="gorsel" icon="image" title="Görsel Saklama" desc="Ürün ve marka görsellerinin nerede tutulacağını seçin." />

      <Card title="Şu An Nerede?">
        <div className="st-stor">
          <div className="st-stor-bar" aria-hidden="true">
            <i className="is-db" style={{ width: toplam ? `${(db / toplam) * 100}%` : '50%' }} />
            <i className="is-file" style={{ width: toplam ? `${(dosya / toplam) * 100}%` : '50%' }} />
          </div>
          <div className="st-stats">
            <div><span><i className="is-db" />Veritabanında</span><b>{db ?? '—'}</b><small>{durum ? `${durum.urunDb} ürün · ${durum.markaDb} marka` : 'Yükleniyor…'}</small></div>
            <div><span><i className="is-file" />Dosyada</span><b>{dosya ?? '—'}</b><small>{durum ? `${durum.urunDosya} ürün · ${durum.markaDosya} marka` : 'Yükleniyor…'}</small></div>
          </div>
        </div>
      </Card>

      <Card info={busy ? { tone: 'warn', text: 'Görseller taşınıyor; lütfen sayfadan ayrılmayın. İşlem bitince bildirim göreceksiniz.' } : null} title="Saklama Yöntemi" sub="Yöntemi değiştirirken mevcut görselleri taşımayı seçebilirsiniz.">
        <div className="st-opts is-wide" id="st-f-saklama">
          {SECENEKLER.map(o => {
            const Ic = I[o.icon];
            const on = tip === o.value;
            return (
              <button key={o.value} type="button" className={`st-opt is-row${on ? ' is-on' : ''}`} aria-pressed={on} disabled={busy}
                onClick={() => { if (!on) setHedef(o.value); }}>
                <span className="st-opt-ico"><Ic size={24} /></span>
                <span className="st-opt-txt"><b>{o.label}{on && <em>Aktif</em>}</b><small>{o.desc}</small></span>
                {on && <i className="st-opt-check"><I.check size={14} /></i>}
              </button>
            );
          })}
        </div>
      </Card>

      {hedef && createPortal(
        <div className="adm-layer is-center st-layer" role="dialog" aria-modal="true" aria-label={`${hedefAd} yöntemine geç`}>
          <div className="adm-scrim" onClick={() => setHedef(null)} />
          <div className="adm-dialog st-dialog is-accent">
            <div className="adm-dialog-ico"><I.refresh size={26} /></div>
            <h3>{hedefAd} yöntemine geç</h3>
            <p>Nasıl geçmek istersiniz?</p>
          {durum && (
            <p className="st-hint">
              {hedef === 'dosya'
                ? <><b>{durum.urunDb} ürün</b> ve <b>{durum.markaDb} marka</b> görseli veritabanında</>
                : <><b>{durum.urunDosya} ürün</b> ve <b>{durum.markaDosya} marka</b> görseli dosyada</>}
              {tasinacak === 0 && ' (taşınacak görsel yok)'}.
            </p>
          )}
          <div className="st-stack is-tight st-dialog-stack">
            {tasinacak > 0 && (
              <button type="button" className="st-btn is-block" onClick={() => onayla(true)}>
                <I.refresh size={17} />{tasinacak} Görseli Taşı ve Kaydet
              </button>
            )}
            <button type="button" className={`st-btn is-block ${tasinacak > 0 ? 'is-soft' : ''}`} onClick={() => onayla(false)}>
              {busy ? <Spinner size={16} /> : <I.check size={17} />}{tasinacak > 0 ? 'Yalnızca Tercihi Kaydet (Taşıma)' : 'Tercihi Kaydet'}
            </button>
            <button type="button" className="st-btn is-ghost is-block" onClick={() => setHedef(null)}>Vazgeç</button>
          </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
