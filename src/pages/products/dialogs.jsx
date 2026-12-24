import { createPortal } from 'react-dom';
import { useState } from 'react';
import Layer from './Layer';
import { I } from './icons';

// Silme / geri alınamaz işlem onayı
export function ConfirmDialog({ title = 'Emin misiniz?', message, detail = 'Bu işlem geri alınamaz.', confirmText = 'Evet, Sil', onConfirm, onCancel }) {
  return (
    <Layer variant="center" onClose={onCancel}>
      <div className="adm-dialog pr-dialog" role="alertdialog" aria-modal="true" aria-label={title}>
        <div className="adm-dialog-ico"><I.trash size={26} /></div>
        <h3>{title}</h3>
        <p>{message}{detail ? <><br /><span className="pr-dialog-sub">{detail}</span></> : null}</p>
        <div className="adm-row">
          <button type="button" className="adm-btn is-ghost" onClick={onCancel}>Vazgeç</button>
          <button type="button" className="adm-btn is-danger" onClick={onConfirm} autoFocus>{confirmText}</button>
        </div>
      </div>
    </Layer>
  );
}

// Yeni fiyat listesi (fiyat tanımı) oluşturma penceresi
export function NewPriceListDialog({ onClose, onCreated }) {
  const [form, setForm] = useState({ ad: '', bas: '', bit: '' });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const save = async (e) => {
    e?.preventDefault();
    if (!form.ad.trim()) { setErr('Fiyat listesi adı zorunludur.'); return; }
    if (form.bas && form.bit && form.bit < form.bas) { setErr('Bitiş tarihi başlangıçtan önce olamaz.'); return; }
    setSaving(true); setErr('');
    try {
      const r = await fetch('/api/fiyat-tanimlari', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ad: form.ad.trim(), baslangic_tarihi: form.bas || null, bitis_tarihi: form.bit || null }) });
      if (r.ok) {
        const fresh = await fetch('/api/fiyat-tanimlari').then((x) => (x.ok ? x.json() : []));
        onCreated(Array.isArray(fresh) ? fresh : []);
      } else {
        const d = await r.json().catch(() => ({}));
        setErr(d.error || 'Kaydedilemedi.');
      }
    } catch { setErr('Kaydedilemedi.'); }
    setSaving(false);
  };

  return (
    <Layer variant="center" onClose={onClose}>
      <form className="adm-sheet pr-sheet is-narrow" onSubmit={save}>
        <div className="adm-sheet-head">
          <div><h2>Yeni Fiyat Listesi</h2><p>Toptan, bayi, kampanya gibi ayrı fiyatlar için</p></div>
          <button type="button" className="adm-x" onClick={onClose} aria-label="Kapat"><I.x size={18} /></button>
        </div>
        <div className="adm-sheet-body">
          <label className="pr-field">
            <span>Liste Adı</span>
            <input autoFocus value={form.ad} onChange={(e) => { setForm((p) => ({ ...p, ad: e.target.value })); setErr(''); }} placeholder="Örn. Toptan, Bayi, Kampanya" />
          </label>
          <div className="pr-grid-2">
            <label className="pr-field"><span>Başlangıç <i>İsteğe Bağlı</i></span><input type="date" value={form.bas} onChange={(e) => setForm((p) => ({ ...p, bas: e.target.value }))} /></label>
            <label className="pr-field"><span>Bitiş <i>İsteğe Bağlı</i></span><input type="date" min={form.bas || undefined} value={form.bit} onChange={(e) => setForm((p) => ({ ...p, bit: e.target.value }))} /></label>
          </div>
          {err && <div className="adm-note is-err"><I.alert size={18} />{err}</div>}
          <div className="adm-row">
            <button type="button" className="adm-btn is-ghost" onClick={onClose}>Vazgeç</button>
            <button type="submit" className="adm-btn" disabled={saving}>{saving ? 'Kaydediliyor…' : 'Oluştur'}</button>
          </div>
        </div>
      </form>
    </Layer>
  );
}

// Görsel büyütme
export function Lightbox({ src, onClose }) {
  return (
    <Layer variant="center" onClose={onClose}>
      <div className="pr-lightbox" role="dialog" aria-modal="true" aria-label="Ürün görseli">
        <img src={src} alt="Ürün görseli" />
        <button type="button" className="adm-x pr-lightbox-x" onClick={onClose} aria-label="Kapat"><I.x size={18} /></button>
      </div>
    </Layer>
  );
}

// Kısa bildirim (kaydedildi / uyarı / hata)
export function Toast({ toast }) {
  if (!toast) return null;
  const isAlert = toast.kind === 'err' || toast.kind === 'warn';
  return createPortal(
    <div key={toast.id} className={`pr-toast${toast.kind === 'err' ? ' is-err' : toast.kind === 'warn' ? ' is-warn' : ''}`} role="status">
      {isAlert ? <I.alert size={18} /> : <I.check size={18} stroke={2.4} />}
      <span>{toast.msg}</span>
    </div>,
    document.body
  );
}
