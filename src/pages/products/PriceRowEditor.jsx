import { useState } from 'react';
import { useData } from '../../context/DataContext';
import { PopCell, SelectDropdown } from './cells';
import { I } from './icons';
import { calcPriceBreakdown, fmtDateTime, fmtMoney, fmtWeight, isDahil, iskontoLabel, sanitizeDecimal, sanitizeIskonto } from './helpers';

export const blankPriceForm = (units) => ({
  birim_id: units[0]?.id || 1,
  carpan: '1',
  fiyat: '',
  para_birimi_id: 1,
  kdv_oran_id: '',
  kdv_dahil: null,
  iskonto_tipi: '',
  iskonto_orani: '',
  barkod: '',
  adet_gr: '',
});

export const formFromPriceRow = (f) => ({
  birim_id: f.birim_id,
  carpan: String(parseFloat(f.carpan) > 0 ? parseFloat(f.carpan) : 1),
  fiyat: String(f.fiyat ?? ''),
  para_birimi_id: f.para_birimi_id || 1,
  kdv_oran_id: f.kdv_oran_id || '',
  kdv_dahil: f.kdv_dahil != null ? Number(f.kdv_dahil) : (f.kdv_oran_id ? 1 : null),
  iskonto_tipi: f.iskonto_tipi || '',
  iskonto_orani: f.iskonto_orani != null ? String(f.iskonto_orani) : '',
  barkod: f.barkod || '',
  adet_gr: f.adet_gr != null ? String(parseFloat(f.adet_gr)) : '',
});

const fmtCarpan = (n) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 4 });

export function PriceRowForm({ form, setForm, units, kdvOranlari, paraBirimleri, saving, onSave, onCancel }) {
  const upd = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const fiyatNum = parseFloat(String(form.fiyat).replace(',', '.'));
  const carpanNum = parseFloat(String(form.carpan).replace(',', '.'));
  const validFiyat = Number.isFinite(fiyatNum) && fiyatNum >= 0;
  const validCarpan = Number.isFinite(carpanNum) && carpanNum > 0 ? carpanNum : 1;
  const total = validFiyat ? fiyatNum * validCarpan : 0;
  const pb = (paraBirimleri || []).find((x) => Number(x.id) === Number(form.para_birimi_id || 1));
  const sembol = pb?.sembol || '₺';
  const kdvRow = form.kdv_oran_id ? kdvOranlari.find((k) => Number(k.id) === Number(form.kdv_oran_id)) : null;
  const breakdown = validFiyat
    ? calcPriceBreakdown(total, form.iskonto_tipi ? form.iskonto_orani : null, form.iskonto_tipi || 'oran', kdvRow?.oran ?? null, form.kdv_dahil)
    : null;

  return (
    <form className="pr-plform" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
      <div className="pr-field"><span>Birim</span>
        <SelectDropdown
          value={form.birim_id}
          onChange={(v) => upd('birim_id', parseInt(v, 10))}
          options={units.map((u) => ({ value: u.id, label: u.name }))}
          minWidth={150}
          ariaLabel="Birim"
        />
      </div>
      <label className="pr-field"><span>Çarpan</span>
        <input type="number" min="0.0001" step="any" value={form.carpan} onChange={(e) => upd('carpan', e.target.value)} placeholder="1" />
      </label>
      <label className="pr-field"><span>Birim Fiyatı</span>
        <input autoFocus inputMode="decimal" value={form.fiyat} onChange={(e) => upd('fiyat', sanitizeDecimal(e.target.value))} placeholder="0,00" />
      </label>
      {paraBirimleri.length > 1 && (
        <div className="pr-field"><span>Para Birimi</span>
          <SelectDropdown
            value={form.para_birimi_id}
            onChange={(v) => upd('para_birimi_id', parseInt(v, 10))}
            options={paraBirimleri.map((p) => ({ value: p.id, label: `${p.sembol} ${p.kisa_ad}` }))}
            minWidth={140}
            ariaLabel="Para Birimi"
          />
        </div>
      )}
      <div className="pr-field"><span>KDV</span>
        <SelectDropdown
          value={form.kdv_oran_id}
          onChange={(v) => setForm((p) => ({ ...p, kdv_oran_id: v, kdv_dahil: v ? (p.kdv_dahil ?? 1) : null }))}
          options={[{ value: '', label: 'KDV Yok' }, ...kdvOranlari.map((k) => ({ value: k.id, label: `%${parseFloat(k.oran)}` }))]}
          placeholder="KDV Yok"
          minWidth={140}
          ariaLabel="KDV"
        />
      </div>
      {form.kdv_oran_id ? (
        <div className="pr-field"><span>KDV Durumu</span>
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
          ariaLabel="İskonto Türü"
        />
      </div>
      {form.iskonto_tipi ? (
        <label className="pr-field"><span>İskonto Değeri</span>
          <input value={form.iskonto_orani} onChange={(e) => upd('iskonto_orani', sanitizeIskonto(e.target.value))} placeholder={form.iskonto_tipi === 'oran' ? 'Örn. 10 veya 20+10' : 'Örn. 5'} />
        </label>
      ) : null}
      <label className="pr-field"><span>Barkod</span>
        <input value={form.barkod} onChange={(e) => upd('barkod', e.target.value)} placeholder="Barkod" />
      </label>
      <label className="pr-field"><span>Gramaj (gr)</span>
        <input type="number" min="0" step="0.01" value={form.adet_gr} onChange={(e) => upd('adet_gr', e.target.value)} placeholder="İsteğe bağlı" />
      </label>

      {validFiyat && (() => {
        const adetGrNum = parseFloat(String(form.adet_gr).replace(',', '.'));
        const hasGr = Number.isFinite(adetGrNum) && adetGrNum > 0;
        return (
          <div className="pr-plpreview">
            <span>Birim: <b>{fmtMoney(fiyatNum, sembol)}</b></span>
            {validCarpan !== 1 && (
              <span className="is-main">Çarpanlı (×{fmtCarpan(validCarpan)}): <b>{fmtMoney(total, sembol)}</b></span>
            )}
            {hasGr && validCarpan !== 1 && (
              <span>Toplam Gramaj: <b>{fmtWeight(adetGrNum * validCarpan)}</b> ({adetGrNum} gr × {fmtCarpan(validCarpan)})</span>
            )}
            {breakdown?.hasDiscount && (
              <span className="is-net">Net: <b>{fmtMoney(breakdown.net, sembol)}</b></span>
            )}
            {breakdown?.altPrice != null && (
              <span>KDV {breakdown.altLabel}: <b>{fmtMoney(breakdown.altPrice, sembol)}</b></span>
            )}
          </div>
        );
      })()}

      <div className="pr-plform-act">
        <button type="button" className="adm-btn is-ghost" onClick={onCancel}>Vazgeç</button>
        <button type="submit" className="adm-btn" disabled={saving}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</button>
      </div>
    </form>
  );
}

/** Net, KDV Hariç/Dahil ve Koli özeti dökümü (tablo satırı ve varyant satırı bilgi balonu) */
export function PriceBreakdownContent({
  unitPrice,
  carpan = 1,
  unitLabel = 'Koli',
  iskontoOrani,
  iskontoTipi,
  kdvOrani,
  kdvDahil,
  adetGr,
  sembol = '₺',
  mode = 'main',
  dates = null,
}) {
  const c = parseFloat(carpan) > 0 ? parseFloat(carpan) : 1;
  const u = parseFloat(unitPrice) || 0;
  const total = u * c;
  const baseAmt = mode === 'row' ? total : u;
  const pb = calcPriceBreakdown(baseAmt, iskontoOrani, iskontoTipi, kdvOrani, kdvDahil);
  const multiPb = c > 1 ? calcPriceBreakdown(total, iskontoOrani, iskontoTipi, kdvOrani, kdvDahil) : null;
  const isk = iskontoLabel(iskontoOrani, iskontoTipi);
  const hasKdv = kdvOrani !== null && kdvOrani !== undefined && kdvOrani !== '' && !isNaN(parseFloat(kdvOrani));
  const gr = parseFloat(adetGr);
  const hasGr = Number.isFinite(gr) && gr > 0;
  const showMultiSummary = mode === 'main' && c > 1;

  return (
    <div className="pr-pbpop">
      <div className="pr-pbpop-sec">
        <div className="pr-pbpop-cap">{mode === 'row' ? 'Fiyat Dökümü' : 'Birim Fiyat Dökümü'}</div>
        <dl className="pr-pbpop-dl">
          <div>
            <dt>Liste Fiyatı</dt>
            <dd>{fmtMoney(baseAmt, sembol)}</dd>
          </div>
          {mode === 'row' && c > 1 && (
            <div>
              <dt>Hesaplama</dt>
              <dd>{fmtMoney(u, sembol)} × {fmtCarpan(c)}</dd>
            </div>
          )}
          {pb.hasDiscount && (
            <>
              <div>
                <dt>İskonto ({isk?.full || isk?.text})</dt>
                <dd className="is-mute">−{fmtMoney(baseAmt - pb.net, sembol)}</dd>
              </div>
              <div className="is-hl">
                <dt>Net Fiyat</dt>
                <dd>{fmtMoney(pb.net, sembol)}</dd>
              </div>
            </>
          )}
          {hasKdv && (
            <div>
              <dt>KDV</dt>
              <dd>%{parseFloat(kdvOrani)} {isDahil(kdvDahil) ? 'Dahil' : 'Hariç'}</dd>
            </div>
          )}
          {pb.altPrice != null && (
            <div>
              <dt>KDV {pb.altLabel} Fiyat</dt>
              <dd>{fmtMoney(pb.altPrice, sembol)}</dd>
            </div>
          )}
        </dl>
      </div>

      {showMultiSummary && multiPb && (
        <div className="pr-pbpop-sec">
          <div className="pr-pbpop-cap">Koli Özeti ({unitLabel} × {fmtCarpan(c)})</div>
          <dl className="pr-pbpop-dl">
            <div>
              <dt>Çarpanlı Liste</dt>
              <dd>{fmtMoney(total, sembol)}</dd>
            </div>
            {multiPb.hasDiscount && (
              <div className="is-hl">
                <dt>Çarpanlı Net</dt>
                <dd>{fmtMoney(multiPb.net, sembol)}</dd>
              </div>
            )}
            {multiPb.altPrice != null && (
              <div>
                <dt>Çarpanlı KDV {multiPb.altLabel}</dt>
                <dd>{fmtMoney(multiPb.altPrice, sembol)}</dd>
              </div>
            )}
            {hasGr && (
              <div>
                <dt>Toplam Gramaj</dt>
                <dd>{fmtWeight(gr * c)}</dd>
              </div>
            )}
          </dl>
        </div>
      )}

      {dates && (
        <div className="pr-pbpop-sec">
          <div className="pr-pbpop-cap">Kayıt Bilgisi</div>
          <dl className="pr-pbpop-dl is-meta">
            <div><dt>Eklenme</dt><dd>{fmtDateTime(dates.createdAt) || '—'}</dd></div>
            <div><dt>Bilgi Güncelleme</dt><dd>{fmtDateTime(dates.lastInfoChange) || 'Değişmedi'}</dd></div>
            <div><dt>Fiyat Güncelleme</dt><dd>{fmtDateTime(dates.lastPriceChange) || 'Değişmedi'}</dd></div>
          </dl>
        </div>
      )}
    </div>
  );
}

export function PriceRowDisplay({ f, onEdit, onRemove, canDelete = true }) {
  const carpan = parseFloat(f.carpan) > 0 ? parseFloat(f.carpan) : 1;
  const unitPrice = parseFloat(f.fiyat) || 0;
  const total = unitPrice * carpan;
  const sembol = f.sembol || '₺';
  const isk = iskontoLabel(f.iskonto_orani, f.iskonto_tipi);
  const pb = calcPriceBreakdown(total, f.iskonto_orani, f.iskonto_tipi, f.kdv_oran, f.kdv_dahil);

  return (
    <div className="pr-plrow">
      <span className="pr-pill is-unit">{f.birim_adi}</span>
      <div className="pr-plprice-grp">
        <b className="pr-plprice">{fmtMoney(total, sembol)}</b>
        {carpan !== 1 && (
          <span className="pr-plunit">{fmtMoney(unitPrice, sembol)} × {fmtCarpan(carpan)}</span>
        )}
      </div>
      {(pb.hasDiscount || pb.altPrice != null) && (
        <div className="pr-plsub">
          {pb.hasDiscount && <span className="is-net">Net {fmtMoney(pb.net, sembol)}</span>}
          {pb.altPrice != null && <span>{pb.altLabel} {fmtMoney(pb.altPrice, sembol)}</span>}
        </div>
      )}
      {f.kdv_oran != null && <span className="pr-pill">KDV %{parseFloat(f.kdv_oran)} {isDahil(f.kdv_dahil) ? 'Dahil' : 'Hariç'}</span>}
      {isk && <span className="pr-pill is-accent" title={isk.full || undefined}>İskonto {isk.text}</span>}
      {f.adet_gr != null && parseFloat(f.adet_gr) > 0 && (() => {
        const gr = parseFloat(f.adet_gr);
        const totalGr = gr * carpan;
        return carpan !== 1 ? (
          <span className="pr-pack" title={`${gr} gr × ${fmtCarpan(carpan)} = ${totalGr.toLocaleString('tr-TR')} gr`}>
            {fmtWeight(totalGr)} ({gr} gr × {fmtCarpan(carpan)})
          </span>
        ) : (
          <span className="pr-pack">{fmtWeight(gr)}</span>
        );
      })()}
      {f.barkod && <span className="pr-pack"><I.barcode size={13} /> {f.barkod}</span>}
      <span className="pr-plrow-act">
        <button type="button" className="pr-icobtn" title="Düzenle" aria-label="Düzenle" onClick={() => onEdit(f)}><I.pencil size={16} /></button>
        {canDelete && (
          <button type="button" className="pr-icobtn is-danger" title="Sil" aria-label="Sil" onClick={() => onRemove(f)}><I.trash size={16} /></button>
        )}
      </span>
    </div>
  );
}

/**
 * Stok Listesi tablosunda satır açıldığında sütunlara birebir hizalı alt <tr> satırları çizer.
 */
export function TablePriceRows({ urunId, listId, rowIndex = 0, rows = [], paraBirimleri = [], onChanged, onAskDelete, notify, protectLastRow = false }) {
  const { units, kdvOranlari } = useData();
  const [edit, setEdit] = useState(null); // null | { fiyatId: number|null }
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const openNew = () => { setEdit({ fiyatId: null }); setForm(blankPriceForm(units)); };
  const openEdit = (f) => { setEdit({ fiyatId: f.id }); setForm(formFromPriceRow(f)); };
  const cancel = () => { setEdit(null); setForm({}); };

  const save = async () => {
    if (!edit) return;
    const fiyat = parseFloat(String(form.fiyat).replace(',', '.'));
    if (isNaN(fiyat) || fiyat < 0) { notify?.('Lütfen geçerli bir birim fiyatı girin (0 veya daha büyük).', 'err'); return; }
    const carpan = parseFloat(String(form.carpan).replace(',', '.'));
    if (isNaN(carpan) || carpan <= 0) { notify?.('Çarpan 0\'dan büyük olmalıdır.', 'err'); return; }
    const birimId = parseInt(form.birim_id, 10) || units[0]?.id || 1;
    const dup = rows.some((r) => r.id !== edit.fiyatId && Number(r.birim_id) === birimId && Math.abs((parseFloat(r.carpan) || 1) - carpan) < 0.0001);
    if (dup) {
      notify?.('Bu ürün için aynı birim ve çarpan zaten eklenmiş.', 'err');
      return;
    }
    const iskStr = String(form.iskonto_orani ?? '').trim();
    const body = {
      fiyat_tanimi_id: listId,
      urun_id: urunId,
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
        notify?.(`Fiyat kaydedilemedi${e.error ? `: ${e.error}` : '.'}`, 'err');
      } else {
        await onChanged?.();
        cancel();
        notify?.('Fiyat kaydedildi.');
      }
    } catch {
      notify?.('Fiyat kaydedilemedi. Bağlantıyı kontrol edin.', 'err');
    }
    setSaving(false);
  };

  const remove = (f) => {
    const run = async () => {
      const res = await fetch(`/api/fiyatlar/${f.id}`, { method: 'DELETE' });
      if (res.ok) {
        await onChanged?.();
        notify?.('Fiyat satırı silindi.');
      } else {
        notify?.('Silme işlemi başarısız oldu.', 'err');
      }
    };
    if (onAskDelete) onAskDelete('Bu fiyat satırını silmek istiyor musunuz?', run);
    else run();
  };

  const addingNew = edit && edit.fiyatId == null;
  const formProps = { form, setForm, units, kdvOranlari, paraBirimleri, saving, onSave: save, onCancel: cancel };

  return (
    <>
      {rows.length === 0 && !addingNew && (
        <tr className="pr-exp-row">
          <td className="pr-exp-indent" />
          <td colSpan={9} className="pr-exp-empty">Henüz fiyat satırı yok.</td>
          <td className="pr-td-act">
            <div className="pr-rowact is-sub">
              <button type="button" className="pr-icobtn is-add" title="Birim / Fiyat Ekle" aria-label="Birim / Fiyat Ekle" onClick={openNew}>
                <I.plus size={16} stroke={2.4} />
              </button>
            </div>
          </td>
        </tr>
      )}
      {rows.map((f, idx) => {
        if (edit?.fiyatId === f.id) {
          return (
            <tr key={f.id} className="pr-exp-form">
              <td colSpan={11}><PriceRowForm {...formProps} /></td>
            </tr>
          );
        }
        const carpan = parseFloat(f.carpan) > 0 ? parseFloat(f.carpan) : 1;
        const unitPrice = parseFloat(f.fiyat) || 0;
        const total = unitPrice * carpan;
        const sembol = f.sembol || '₺';
        const isk = iskontoLabel(f.iskonto_orani, f.iskonto_tipi);
        const gr = parseFloat(f.adet_gr);
        const hasGr = Number.isFinite(gr) && gr > 0;
        const canDelete = !(protectLastRow && rows.length <= 1);
        return (
          <tr key={f.id} className="pr-exp-row">
            <td className="pr-exp-indent" />
            <td>
              {f.barkod
                ? <span className="pr-c-sub"><I.barcode size={12} /> {f.barkod}</span>
                : <span className="pr-exp-lbl">Fiyat Satırı</span>}
            </td>
            <td className="is-num">
              <div className="pr-exp-price">
                <b>{fmtMoney(total, sembol)}</b>
                {carpan !== 1 && <small>{fmtMoney(unitPrice, sembol)} × {fmtCarpan(carpan)}</small>}
              </div>
            </td>
            <td>
              {f.kdv_oran != null
                ? <span className="pr-pill">%{parseFloat(f.kdv_oran)} {isDahil(f.kdv_dahil) ? 'Dahil' : 'Hariç'}</span>
                : <span className="pr-dash">—</span>}
            </td>
            <td>
              <span className="pr-pill is-unit">{f.birim_adi}</span>
            </td>
            <td className="pr-td-pack is-num">
              <div className="pr-exp-pack">
                <span>× {fmtCarpan(carpan)}</span>
                {hasGr && (
                  <small title={carpan !== 1 ? `${gr} gr × ${fmtCarpan(carpan)}` : undefined}>
                    {fmtWeight(gr * carpan)}
                  </small>
                )}
              </div>
            </td>
            <td />
            <td />
            <td className="is-num">
              {isk
                ? <span className="pr-pill is-accent" title={isk.full || undefined}>{isk.text}</span>
                : <span className="pr-dash">—</span>}
            </td>
            <td />
            <td className="pr-td-act">
              <div className="pr-rowact is-sub">
                {idx === rows.length - 1 && !addingNew && (
                  <button type="button" className="pr-icobtn is-add" title="Birim / Fiyat Ekle" aria-label="Birim / Fiyat Ekle" onClick={openNew}>
                    <I.plus size={16} stroke={2.4} />
                  </button>
                )}
                <button type="button" className="pr-icobtn" title="Düzenle" aria-label="Düzenle" onClick={() => openEdit(f)}><I.pencil size={16} /></button>
                <PopCell r={rowIndex} c={100 + idx} title="Fiyat Dökümü" width={290} asButton display={<I.info size={16} />} className="pr-infobtn">
                  {() => (
                    <PriceBreakdownContent
                      unitPrice={unitPrice}
                      carpan={carpan}
                      unitLabel={f.birim_adi}
                      iskontoOrani={f.iskonto_orani}
                      iskontoTipi={f.iskonto_tipi}
                      kdvOrani={f.kdv_oran}
                      kdvDahil={f.kdv_dahil}
                      adetGr={f.adet_gr}
                      sembol={sembol}
                      mode="row"
                    />
                  )}
                </PopCell>
                {canDelete && (
                  <button type="button" className="pr-icobtn is-danger" title="Sil" aria-label="Sil" onClick={() => remove(f)}><I.trash size={16} /></button>
                )}
              </div>
            </td>
          </tr>
        );
      })}
      {addingNew && (
        <tr className="pr-exp-form">
          <td colSpan={11}><PriceRowForm {...formProps} /></td>
        </tr>
      )}
    </>
  );
}

/**
 * Tek bir ürünün belirli bir fiyat listesindeki (ör. Varsayılan) birim + çarpan satırlarını yönetir.
 */
export default function PriceRowEditor({ urunId, listId, rows = [], paraBirimleri = [], onChanged, onAskDelete, notify, protectLastRow = false, title }) {
  const { units, kdvOranlari } = useData();
  const [edit, setEdit] = useState(null); // null | { fiyatId: number|null }
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const openNew = () => { setEdit({ fiyatId: null }); setForm(blankPriceForm(units)); };
  const openEdit = (f) => { setEdit({ fiyatId: f.id }); setForm(formFromPriceRow(f)); };
  const cancel = () => { setEdit(null); setForm({}); };

  const save = async () => {
    if (!edit) return;
    const fiyat = parseFloat(String(form.fiyat).replace(',', '.'));
    if (isNaN(fiyat) || fiyat < 0) { notify?.('Lütfen geçerli bir birim fiyatı girin (0 veya daha büyük).', 'err'); return; }
    const carpan = parseFloat(String(form.carpan).replace(',', '.'));
    if (isNaN(carpan) || carpan <= 0) { notify?.('Çarpan 0\'dan büyük olmalıdır.', 'err'); return; }
    const birimId = parseInt(form.birim_id, 10) || units[0]?.id || 1;
    const dup = rows.some((r) => r.id !== edit.fiyatId && Number(r.birim_id) === birimId && Math.abs((parseFloat(r.carpan) || 1) - carpan) < 0.0001);
    if (dup) {
      notify?.('Bu ürün için aynı birim ve çarpan zaten eklenmiş.', 'err');
      return;
    }
    const iskStr = String(form.iskonto_orani ?? '').trim();
    const body = {
      fiyat_tanimi_id: listId,
      urun_id: urunId,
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
        notify?.(`Fiyat kaydedilemedi${e.error ? `: ${e.error}` : '.'}`, 'err');
      } else {
        await onChanged?.();
        cancel();
        notify?.('Fiyat kaydedildi.');
      }
    } catch {
      notify?.('Fiyat kaydedilemedi. Bağlantıyı kontrol edin.', 'err');
    }
    setSaving(false);
  };

  const remove = (f) => {
    const run = async () => {
      const res = await fetch(`/api/fiyatlar/${f.id}`, { method: 'DELETE' });
      if (res.ok) {
        await onChanged?.();
        notify?.('Fiyat satırı silindi.');
      } else {
        notify?.('Silme işlemi başarısız oldu.', 'err');
      }
    };
    if (onAskDelete) onAskDelete('Bu fiyat satırını silmek istiyor musunuz?', run);
    else run();
  };

  const addingNew = edit && edit.fiyatId == null;
  const formProps = { form, setForm, units, kdvOranlari, paraBirimleri, saving, onSave: save, onCancel: cancel };

  return (
    <div className="pr-pre">
      <div className="pr-pre-head">
        <span>{title || 'Birim ve Fiyat Satırları'}</span>
        {!addingNew && (
          <button type="button" className="adm-btn is-ghost pr-btn-sm" onClick={openNew}>
            <I.plus size={15} stroke={2.2} /> Birim / Fiyat Ekle
          </button>
        )}
      </div>
      {rows.length === 0 && !addingNew && <div className="pr-pl-none">Henüz fiyat satırı yok.</div>}
      {rows.map((f) => (
        edit?.fiyatId === f.id
          ? <PriceRowForm key={f.id} {...formProps} />
          : <PriceRowDisplay key={f.id} f={f} onEdit={openEdit} onRemove={remove} canDelete={!(protectLastRow && rows.length <= 1)} />
      ))}
      {addingNew && <PriceRowForm {...formProps} />}
    </div>
  );
}
