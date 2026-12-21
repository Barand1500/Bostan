import { useState } from 'react';
import { useData } from '../../context/DataContext';
import Thumb from './Thumb';
import { Skeleton } from './ListStates';
import { PriceRowForm, PriceRowDisplay, blankPriceForm, formFromPriceRow } from './PriceRowEditor';
import { I } from './icons';
import { fmtMoney } from './helpers';

// Varsayılan dışındaki fiyat listeleri: ürün başına birim/çarpan/fiyat satırları
export default function PriceListView({ products, listId, listName, state, paraBirimleri, settings, onAskDelete, notify, onZoom }) {
  const { units, kdvOranlari } = useData();
  const { map, loading, refresh } = state;
  // { urunId, fiyatId: number|null (null = yeni satır) }
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const openNew = (urunId) => { setEdit({ urunId, fiyatId: null }); setForm(blankPriceForm(units)); };
  const openEdit = (f) => { setEdit({ urunId: f.urun_id, fiyatId: f.id }); setForm(formFromPriceRow(f)); };
  const cancel = () => { setEdit(null); setForm({}); };

  const save = async () => {
    if (!edit) return;
    const fiyat = parseFloat(String(form.fiyat).replace(',', '.'));
    if (isNaN(fiyat) || fiyat < 0) { notify('Lütfen geçerli bir birim fiyatı girin (0 veya daha büyük).', 'err'); return; }
    const carpan = parseFloat(String(form.carpan).replace(',', '.'));
    if (isNaN(carpan) || carpan <= 0) { notify('Çarpan 0\'dan büyük olmalıdır.', 'err'); return; }
    const birimId = parseInt(form.birim_id, 10) || units[0]?.id || 1;
    const existing = map[edit.urunId] || [];
    if (existing.some((r) => r.id !== edit.fiyatId && Number(r.birim_id) === birimId && Math.abs((parseFloat(r.carpan) || 1) - carpan) < 0.0001)) {
      notify('Bu ürün için aynı birim ve çarpan zaten eklenmiş.', 'err');
      return;
    }
    const iskStr = String(form.iskonto_orani ?? '').trim();
    const body = {
      fiyat_tanimi_id: listId,
      urun_id: edit.urunId,
      birim_id: birimId,
      carpan,
      fiyat,
      para_birimi_id: parseInt(form.para_birimi_id, 10) || 1,
      kdv_oran_id: form.kdv_oran_id ? parseInt(form.kdv_oran_id, 10) : null,
      kdv_dahil: form.kdv_oran_id ? (form.kdv_dahil != null && form.kdv_dahil !== '' ? parseInt(form.kdv_dahil, 10) : 1) : null,
      iskonto_tipi: iskStr && form.iskonto_tipi ? form.iskonto_tipi : null,
      iskonto_orani: iskStr && form.iskonto_tipi ? iskStr : null,
      barkod: form.barkod?.trim() || null,
      adet_gr: form.adet_gr !== '' && form.adet_gr != null ? parseFloat(String(form.adet_gr).replace(',', '.')) : null,
    };
    setSaving(true);
    try {
      const res = await fetch(edit.fiyatId ? `/api/fiyatlar/${edit.fiyatId}` : '/api/fiyatlar', {
        method: edit.fiyatId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        notify(`Fiyat kaydedilemedi${e.error ? `: ${e.error}` : '.'}`, 'err');
      } else {
        await refresh();
        cancel();
        notify('Fiyat kaydedildi.');
      }
    } catch { notify('Fiyat kaydedilemedi. Bağlantıyı kontrol edin.', 'err'); }
    setSaving(false);
  };

  const remove = (f) => onAskDelete('Bu fiyat satırını silmek istiyor musunuz?', async () => {
    const res = await fetch(`/api/fiyatlar/${f.id}`, { method: 'DELETE' });
    if (res.ok) await refresh(); else notify('Silme işlemi başarısız oldu.', 'err');
  });

  if (loading) return <Skeleton rows={5} />;

  const formProps = { form, setForm, units, kdvOranlari, paraBirimleri, saving, onSave: save, onCancel: cancel };

  return (
    <div className="pr-pl">
      <div className="pr-pl-note"><I.layers size={17} /> <span><b>{listName}</b> fiyat listesini düzenliyorsunuz. Birim fiyatını girin; çarpan girildiğinde müşteri çarpanlı tutarı görür.</span></div>
      {products.map((p, idx) => {
        const rows = map[p.id] || [];
        const addingNew = edit?.urunId === p.id && edit.fiyatId == null;
        const defTotal = (parseFloat(p.price) || 0) * (parseFloat(p.carpan) > 0 ? parseFloat(p.carpan) : 1);
        const defLabel = p.unit ? `Varsayılan: ${fmtMoney(defTotal, p.pbSembol)} / ${p.unit}${p.carpan > 1 ? ` (×${p.carpan})` : ''}` : '';
        return (
          <section key={p.id} className="pr-plcard" style={{ '--i': Math.min(idx, 10) }}>
            <header className="pr-plhead">
              <Thumb src={p.image} settings={settings} size="sm" onClick={() => onZoom(p.image)} />
              <div className="pr-plhead-txt">
                <b>{p.name}</b>
                <span>{[p.stokKodu, p.markaAd, defLabel].filter(Boolean).join(' · ') || 'Fiyat listesi satırları'}</span>
              </div>
              {!addingNew && (
                <button type="button" className="adm-btn is-ghost pr-btn-sm" onClick={() => openNew(p.id)}><I.plus size={16} stroke={2.2} /> Fiyat Ekle</button>
              )}
            </header>

            {rows.length === 0 && !addingNew && <div className="pr-pl-none">Bu listede özel fiyat yok (müşteri Varsayılan fiyatı görür).</div>}

            {rows.map((f) => (
              edit?.fiyatId === f.id
                ? <PriceRowForm key={f.id} {...formProps} />
                : <PriceRowDisplay key={f.id} f={f} onEdit={openEdit} onRemove={remove} />
            ))}

            {addingNew && <PriceRowForm {...formProps} />}
          </section>
        );
      })}
    </div>
  );
}
