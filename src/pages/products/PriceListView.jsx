import { useState } from 'react';
import { useData } from '../../context/DataContext';
import Thumb from './Thumb';
import { Skeleton } from './ListStates';
import { SelectDropdown } from './cells';
import { I } from './icons';
import { isDahil, sanitizeDecimal, iskontoLabel } from './helpers';

const blankForm = (units) => ({ birim_id: units[0]?.id || 1, carpan: '1', fiyat: '', para_birimi_id: 1, kdv_oran_id: '', kdv_dahil: null, iskonto_tipi: '', iskonto_orani: '', barkod: '' });

const formFromRow = (f) => ({
  birim_id: f.birim_id,
  carpan: String(f.carpan),
  fiyat: String(f.fiyat),
  para_birimi_id: f.para_birimi_id || 1,
  kdv_oran_id: f.kdv_oran_id || '',
  kdv_dahil: f.kdv_dahil != null ? f.kdv_dahil : (f.kdv_oran_id ? 1 : null),
  iskonto_tipi: f.iskonto_tipi || '',
  iskonto_orani: f.iskonto_orani || '',
  barkod: f.barkod || '',
});

// Fiyat satırı düzenleme formu (yeni satır ya da mevcut satır)
function RowForm({ form, setForm, units, kdvOranlari, paraBirimleri, saving, onSave, onCancel }) {
  const upd = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  return (
    <form className="pr-plform" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
      <div className="pr-field"><span>Birim</span>
        <SelectDropdown
          value={form.birim_id}
          onChange={(v) => upd('birim_id', v)}
          options={units.map((u) => ({ value: u.id, label: u.name }))}
          minWidth={150}
          ariaLabel="Birim"
        />
      </div>
      <label className="pr-field"><span>Çarpan</span>
        <input type="number" min="0" step="0.0001" value={form.carpan} onChange={(e) => upd('carpan', e.target.value)} />
      </label>
      <label className="pr-field"><span>Fiyat</span>
        <input autoFocus inputMode="decimal" value={form.fiyat} onChange={(e) => upd('fiyat', sanitizeDecimal(e.target.value))} placeholder="0,00" />
      </label>
      {paraBirimleri.length > 1 && (
        <div className="pr-field"><span>Para birimi</span>
          <SelectDropdown
            value={form.para_birimi_id}
            onChange={(v) => upd('para_birimi_id', parseInt(v, 10))}
            options={paraBirimleri.map((pb) => ({ value: pb.id, label: `${pb.sembol} ${pb.kisa_ad}` }))}
            minWidth={140}
            ariaLabel="Para birimi"
          />
        </div>
      )}
      <div className="pr-field"><span>KDV</span>
        <SelectDropdown
          value={form.kdv_oran_id}
          onChange={(v) => setForm((p) => ({ ...p, kdv_oran_id: v, kdv_dahil: v ? (p.kdv_dahil ?? 1) : null }))}
          options={[{ value: '', label: 'KDV yok' }, ...kdvOranlari.map((k) => ({ value: k.id, label: `%${parseFloat(k.oran)}` }))]}
          placeholder="KDV yok"
          minWidth={140}
          ariaLabel="KDV"
        />
      </div>
      {form.kdv_oran_id ? (
        <div className="pr-field"><span>KDV durumu</span>
          <div className="pr-seg is-fill">
            <button type="button" className={Number(form.kdv_dahil) !== 0 ? 'is-on' : ''} onClick={() => upd('kdv_dahil', 1)}>Dahil</button>
            <button type="button" className={Number(form.kdv_dahil) === 0 ? 'is-on' : ''} onClick={() => upd('kdv_dahil', 0)}>Hariç</button>
          </div>
        </div>
      ) : null}
      <div className="pr-field"><span>İskonto</span>
        <SelectDropdown
          value={form.iskonto_tipi}
          onChange={(v) => setForm((p) => ({ ...p, iskonto_tipi: v, iskonto_orani: '' }))}
          options={[{ value: '', label: 'Yok' }, { value: 'oran', label: '% Oran' }, { value: 'tutar', label: 'Tutar' }]}
          placeholder="Yok"
          minWidth={140}
          ariaLabel="İskonto türü"
        />
      </div>
      {form.iskonto_tipi ? (
        <label className="pr-field"><span>İskonto değeri</span>
          <input type="number" min="0" step="0.01" value={form.iskonto_orani} onChange={(e) => upd('iskonto_orani', e.target.value)} />
        </label>
      ) : null}
      <label className="pr-field"><span>Barkod</span>
        <input value={form.barkod} onChange={(e) => upd('barkod', e.target.value)} placeholder="Barkod" />
      </label>
      <div className="pr-plform-act">
        <button type="button" className="adm-btn is-ghost" onClick={onCancel}>Vazgeç</button>
        <button type="submit" className="adm-btn" disabled={saving}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</button>
      </div>
    </form>
  );
}

// Varsayılan dışındaki fiyat listeleri: ürün başına birim/fiyat satırları
export default function PriceListView({ products, listId, listName, state, paraBirimleri, settings, onAskDelete, notify, onZoom }) {
  const { units, kdvOranlari } = useData();
  const { map, loading, refresh } = state;
  // { urunId, fiyatId: number|null (null = yeni satır) }
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const openNew = (urunId) => { setEdit({ urunId, fiyatId: null }); setForm(blankForm(units)); };
  const openEdit = (f) => { setEdit({ urunId: f.urun_id, fiyatId: f.id }); setForm(formFromRow(f)); };
  const cancel = () => { setEdit(null); setForm({}); };

  const save = async () => {
    if (!edit) return;
    const fiyat = parseFloat(form.fiyat);
    if (isNaN(fiyat) || fiyat < 0) { notify('Lütfen geçerli bir fiyat girin (0 veya daha büyük).', 'err'); return; }
    const birimId = parseInt(form.birim_id) || units[0]?.id || 1;
    if (!edit.fiyatId && (map[edit.urunId] || []).some((r) => r.birim_id === birimId)) {
      notify('Bu ürün için bu birim zaten eklenmiş. Lütfen farklı bir birim seçin.', 'err');
      return;
    }
    const body = {
      fiyat_tanimi_id: listId,
      urun_id: edit.urunId,
      birim_id: birimId,
      carpan: parseFloat(form.carpan) || 1,
      fiyat,
      para_birimi_id: parseInt(form.para_birimi_id) || 1,
      kdv_oran_id: form.kdv_oran_id ? parseInt(form.kdv_oran_id) : null,
      kdv_dahil: form.kdv_oran_id ? (form.kdv_dahil != null && form.kdv_dahil !== '' ? parseInt(form.kdv_dahil) : null) : null,
      iskonto_tipi: form.iskonto_tipi || null,
      iskonto_orani: form.iskonto_orani ? parseFloat(form.iskonto_orani) : null,
      barkod: form.barkod?.trim() || null,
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
      <div className="pr-pl-note"><I.layers size={17} /> <span><b>{listName}</b> fiyat listesini düzenliyorsunuz. Burada eklediğiniz fiyatlar yalnızca bu listeye uygulanır.</span></div>
      {products.map((p, idx) => {
        const rows = map[p.id] || [];
        const addingNew = edit?.urunId === p.id && edit.fiyatId == null;
        return (
          <section key={p.id} className="pr-plcard" style={{ '--i': Math.min(idx, 10) }}>
            <header className="pr-plhead">
              <Thumb src={p.image} settings={settings} size="sm" onClick={() => onZoom(p.image)} />
              <div className="pr-plhead-txt">
                <b>{p.name}</b>
                <span>{[p.stokKodu, p.markaAd].filter(Boolean).join(' · ') || 'Fiyat listesi satırları'}</span>
              </div>
              {!addingNew && (
                <button type="button" className="adm-btn is-ghost pr-btn-sm" onClick={() => openNew(p.id)}><I.plus size={16} stroke={2.2} /> Fiyat ekle</button>
              )}
            </header>

            {rows.length === 0 && !addingNew && <div className="pr-pl-none">Bu listede henüz fiyat yok.</div>}

            {rows.map((f) => {
              if (edit?.fiyatId === f.id) return <RowForm key={f.id} {...formProps} />;
              const isk = iskontoLabel(f.iskonto_orani, f.iskonto_tipi);
              return (
                <div key={f.id} className="pr-plrow">
                  <span className="pr-pill is-unit">{f.birim_adi}</span>
                  <b className="pr-plprice">{Number(f.fiyat * f.carpan).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {f.sembol || '₺'}</b>
                  {parseFloat(f.carpan) !== 1 && <span className="pr-pack">× {parseFloat(f.carpan)}</span>}
                  {f.kdv_oran != null && <span className="pr-pill">KDV %{parseFloat(f.kdv_oran)} {isDahil(f.kdv_dahil) ? 'dahil' : 'hariç'}</span>}
                  {isk && <span className="pr-pill is-accent" title={isk.full || undefined}>İskonto {isk.text}</span>}
                  {f.barkod && <span className="pr-pack"><I.barcode size={13} /> {f.barkod}</span>}
                  <span className="pr-plrow-act">
                    <button type="button" className="pr-icobtn" title="Düzenle" aria-label="Düzenle" onClick={() => openEdit(f)}><I.pencil size={16} /></button>
                    <button type="button" className="pr-icobtn is-danger" title="Sil" aria-label="Sil" onClick={() => remove(f)}><I.trash size={16} /></button>
                  </span>
                </div>
              );
            })}

            {addingNew && <RowForm {...formProps} />}
          </section>
        );
      })}
    </div>
  );
}
