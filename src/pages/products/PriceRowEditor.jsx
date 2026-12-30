import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { PopCell, SelectDropdown } from './cells';
import { I } from './icons';
import { applyCarpanToPriceForm, blankPriceForm, calcPriceBreakdown, fmtDateTime, fmtInputNum, fmtMoney, fmtWeight, formFromPriceRow, getBaseUnitDefaults, isDahil, iskontoLabel, priceFormToUnitPayload, sanitizeDecimal, sanitizeIskonto } from './helpers';

const fmtCarpan = (n) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 4 });

export function PriceRowForm({ form, setForm, units, kdvOranlari, paraBirimleri, saving, onSave, onCancel, hideActions = false }) {
  const upd = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const pb = (paraBirimleri || []).find((x) => Number(x.id) === Number(form.para_birimi_id || 1));
  const sembol = pb?.sembol || '₺';
  const iskTip = form.iskonto_tipi || 'oran';
  const selectedUnit = (units || []).find((u) => Number(u.id) === Number(form.birim_id));
  const carpanNum = parseFloat(String(form.carpan ?? '').replace(',', '.'));
  const isMulti = Number.isFinite(carpanNum) && carpanNum > 1;
  const priceLabel = isMulti && selectedUnit?.name ? `${selectedUnit.name} Fiyatı` : 'Birim Fiyatı';
  const totalNum = parseFloat(String(form.fiyat ?? '').replace(',', '.'));
  const priceTitle = isMulti && Number.isFinite(totalNum) ? `Birim Başı: ${fmtMoney(totalNum / carpanNum, sembol)}` : undefined;
  const grNum = parseFloat(String(form.adet_gr ?? '').replace(',', '.'));
  const grTitle = isMulti && Number.isFinite(grNum) && grNum > 0
    ? `Toplam Gramaj (${fmtInputNum(grNum / carpanNum, 2)} gr × ${fmtCarpan(carpanNum)})`
    : undefined;

  return (
    <div
      className="pr-plform"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target?.tagName === 'INPUT') {
          e.preventDefault();
          e.stopPropagation();
          if (!saving) onSave();
        }
      }}
    >
      <label className="pr-field is-barcode"><span>Barkod</span>
        <input value={form.barkod} onChange={(e) => upd('barkod', e.target.value)} placeholder="Barkod" />
      </label>
      <div className="pr-field is-unit"><span>Birim</span>
        <SelectDropdown
          value={form.birim_id}
          onChange={(v) => upd('birim_id', parseInt(v, 10))}
          options={units.map((u) => ({ value: u.id, label: u.name }))}
          minWidth={140}
          ariaLabel="Birim"
        />
      </div>
      <label className="pr-field is-carpan"><span>Çarpan</span>
        <input className="is-num" type="number" min="0.0001" step="any" value={form.carpan} onChange={(e) => setForm((p) => applyCarpanToPriceForm(p, e.target.value))} placeholder="1" />
      </label>
      <div className="pr-field is-price"><span>{priceLabel}</span>
        <div className="pr-igroup" title={priceTitle}>
          <input autoFocus className="is-num" inputMode="decimal" value={form.fiyat} onChange={(e) => setForm((p) => ({ ...p, fiyat: sanitizeDecimal(e.target.value), _priceManual: true }))} placeholder="0,00" aria-label={priceLabel} />
          {paraBirimleri.length > 1 ? (
            <SelectDropdown
              className="is-grp"
              value={form.para_birimi_id}
              onChange={(v) => upd('para_birimi_id', parseInt(v, 10))}
              options={paraBirimleri.map((p) => ({ value: p.id, label: `${p.sembol} ${p.kisa_ad}` }))}
              minWidth={128}
              ariaLabel="Para Birimi"
            />
          ) : (
            <span className="pr-igrp-suf">{sembol}</span>
          )}
        </div>
      </div>
      <div className="pr-field is-kdv"><span>KDV</span>
        <div className="pr-igroup">
          <SelectDropdown
            className="is-grp is-grow"
            value={form.kdv_oran_id}
            onChange={(v) => setForm((p) => ({ ...p, kdv_oran_id: v, kdv_dahil: v ? (p.kdv_dahil ?? 1) : null }))}
            options={[{ value: '', label: 'Yok' }, ...kdvOranlari.map((k) => ({ value: k.id, label: `%${parseFloat(k.oran)}` }))]}
            placeholder="Yok"
            minWidth={110}
            ariaLabel="KDV Oranı"
          />
          <div className={`pr-igrp-seg${!form.kdv_oran_id ? ' is-disabled' : ''}`} role="group" aria-label="KDV Durumu">
            <button type="button" disabled={!form.kdv_oran_id} className={form.kdv_oran_id && Number(form.kdv_dahil) !== 0 ? 'is-on' : ''} onClick={() => upd('kdv_dahil', 1)}>Dahil</button>
            <button type="button" disabled={!form.kdv_oran_id} className={form.kdv_oran_id && Number(form.kdv_dahil) === 0 ? 'is-on' : ''} onClick={() => upd('kdv_dahil', 0)}>Hariç</button>
          </div>
        </div>
      </div>
      <div className="pr-field is-isk"><span>İskonto</span>
        <div className="pr-igroup">
          <input className="is-num" value={form.iskonto_orani} onChange={(e) => upd('iskonto_orani', sanitizeIskonto(e.target.value))} placeholder="0" aria-label="İskonto Değeri" />
          <div className="pr-igrp-seg" role="group" aria-label="İskonto Türü">
            <button type="button" className={iskTip === 'oran' ? 'is-on' : ''} onClick={() => upd('iskonto_tipi', 'oran')}>%</button>
            <button type="button" className={iskTip === 'tutar' ? 'is-on' : ''} onClick={() => upd('iskonto_tipi', 'tutar')}>{sembol}</button>
          </div>
        </div>
      </div>
      <label className="pr-field is-gr"><span>Gramaj (gr)</span>
        <input className="is-num" type="number" min="0" step="0.01" value={form.adet_gr} onChange={(e) => setForm((p) => ({ ...p, adet_gr: e.target.value, _grManual: true }))} placeholder="0" title={grTitle} />
      </label>
      {!hideActions && (
        <div className="pr-plform-act">
          <button type="button" className="adm-btn is-ghost" onClick={onCancel}>Vazgeç</button>
          <button type="button" className="adm-btn" disabled={saving} onClick={onSave}>{saving ? '…' : 'Kaydet'}</button>
        </div>
      )}
    </div>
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
        <div className="pr-pbpop-cap">{mode === 'row' ? (c > 1 ? `${unitLabel} × ${fmtCarpan(c)}` : unitLabel) : 'Ana Birim'}</div>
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
              <dt>KDV Oranı</dt>
              <dd>%{parseFloat(kdvOrani)} {isDahil(kdvDahil) ? 'Dahil' : 'Hariç'}</dd>
            </div>
          )}
          {pb.altPrice != null && (
            <div>
              <dt>KDV {pb.altLabel} Fiyat</dt>
              <dd>{fmtMoney(pb.altPrice, sembol)}</dd>
            </div>
          )}
          {hasGr && (
            <div>
              <dt>{mode === 'row' && c > 1 ? 'Toplam Gramaj' : 'Birim Gramaj'}</dt>
              <dd>{fmtWeight(mode === 'row' ? gr * c : gr)}</dd>
            </div>
          )}
        </dl>
      </div>

      {showMultiSummary && multiPb && (
        <div className="pr-pbpop-sec">
          <div className="pr-pbpop-cap">{unitLabel} × {fmtCarpan(c)}</div>
          <dl className="pr-pbpop-dl">
            <div>
              <dt>Liste Fiyatı</dt>
              <dd>{fmtMoney(total, sembol)}</dd>
            </div>
            {multiPb.hasDiscount && (
              <>
                <div>
                  <dt>İskonto ({isk?.full || isk?.text})</dt>
                  <dd className="is-mute">−{fmtMoney(total - multiPb.net, sembol)}</dd>
                </div>
                <div className="is-hl">
                  <dt>Net Fiyat</dt>
                  <dd>{fmtMoney(multiPb.net, sembol)}</dd>
                </div>
              </>
            )}
            {hasKdv && (
              <div>
                <dt>KDV Oranı</dt>
                <dd>%{parseFloat(kdvOrani)} {isDahil(kdvDahil) ? 'Dahil' : 'Hariç'}</dd>
              </div>
            )}
            {multiPb.altPrice != null && (
              <div>
                <dt>KDV {multiPb.altLabel} Fiyat</dt>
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

export function PriceRowDisplay({ f, onEdit, onRemove, canDelete = true, showInfo = false, rowKey = 0 }) {
  const carpan = parseFloat(f.carpan) > 0 ? parseFloat(f.carpan) : 1;
  const unitPrice = parseFloat(f.fiyat) || 0;
  const total = unitPrice * carpan;
  const sembol = f.sembol || '₺';
  const isk = iskontoLabel(f.iskonto_orani, f.iskonto_tipi);
  const gr = parseFloat(f.adet_gr);
  const hasGr = Number.isFinite(gr) && gr > 0;
  const totalGr = hasGr ? gr * carpan : 0;
  const grTxt = hasGr ? Number(gr).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : '';
  const hasMeta = f.kdv_oran != null || !!isk || hasGr;

  return (
    <div className="pr-plrow">
      <div className="pr-plrow-top">
        <span className="pr-pill is-unit">{f.birim_adi}{carpan !== 1 && <small> ×{fmtCarpan(carpan)}</small>}</span>
        <div className="pr-plprice-grp">
          <b className="pr-plprice">{fmtMoney(total, sembol)}</b>
          {carpan !== 1 && (
            <span className="pr-plunit">{fmtMoney(unitPrice, sembol)} × {fmtCarpan(carpan)}</span>
          )}
        </div>
      </div>
      {hasMeta && (
        <div className="pr-plrow-meta">
          {f.kdv_oran != null && <span className="pr-pill">%{parseFloat(f.kdv_oran)} {isDahil(f.kdv_dahil) ? 'Dahil' : 'Hariç'}</span>}
          {isk && <span className="pr-pill is-accent" title={isk.full || undefined}>İskonto {isk.text}</span>}
          {hasGr && (
            <span className="pr-pill" title={carpan !== 1 ? `${grTxt} gr × ${fmtCarpan(carpan)} = ${totalGr.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} gr` : undefined}>
              {fmtWeight(totalGr)}
            </span>
          )}
        </div>
      )}
      <div className="pr-plrow-foot">
        {f.barkod ? <span className="pr-plrow-bar"><I.barcode size={13} /> {f.barkod}</span> : <span />}
        <span className="pr-plrow-act">
          <button type="button" className="pr-icobtn" title="Düzenle" aria-label="Düzenle" onClick={() => onEdit(f)}><I.pencil size={15} /></button>
          {showInfo && (
            <PopCell r={rowKey} c={200 + (f.id || 0)} title="Fiyat Dökümü" width={290} maxHeight={520} align="right" asButton display={<I.info size={15} />} className="pr-infobtn">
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
          )}
          {canDelete && (
            <button type="button" className="pr-icobtn is-danger" title="Sil" aria-label="Sil" onClick={() => onRemove(f)}><I.trash size={15} /></button>
          )}
        </span>
      </div>
    </div>
  );
}

/**
 * Stok Listesi tablosunda satır açıldığında sütunlara birebir hizalı alt <tr> satırları çizer.
 */
export function TablePriceRows({ urunId, listId, rowIndex = 0, rows = [], product = null, paraBirimleri = [], onChanged, onAskDelete, notify, protectLastRow = false }) {
  const { units, kdvOranlari } = useData();
  const [edit, setEdit] = useState(null); // null | { fiyatId: number|null }
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const base = getBaseUnitDefaults(rows, product);
  const openNew = () => { setEdit({ fiyatId: null }); setForm(blankPriceForm(units, base)); };
  const openEdit = (f) => { setEdit({ fiyatId: f.id }); setForm(formFromPriceRow(f, base)); };
  const cancel = () => { setEdit(null); setForm({}); };

  const save = async () => {
    if (!edit) return;
    const { carpan, totalFiyat, unitFiyat, unitGr } = priceFormToUnitPayload(form);
    if (isNaN(totalFiyat) || totalFiyat < 0) { notify?.('Lütfen geçerli bir fiyat girin (0 veya daha büyük).', 'err'); return; }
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
      fiyat: unitFiyat,
      para_birimi_id: parseInt(form.para_birimi_id, 10) || 1,
      kdv_oran_id: form.kdv_oran_id ? parseInt(form.kdv_oran_id, 10) : null,
      kdv_dahil: form.kdv_oran_id ? (form.kdv_dahil != null && form.kdv_dahil !== '' ? parseInt(form.kdv_dahil, 10) : 1) : null,
      iskonto_tipi: iskStr ? (form.iskonto_tipi || 'oran') : null,
      iskonto_orani: iskStr || null,
      barkod: form.barkod?.trim() || null,
      adet_gr: unitGr,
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
          <td className="pr-td-chk" />
          <td className="pr-exp-indent" />
          <td colSpan={6} className="pr-exp-empty">Henüz fiyat satırı yok.</td>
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
              <td colSpan={9}><PriceRowForm {...formProps} /></td>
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
            <td className="pr-td-chk" />
            <td className="pr-exp-indent" />
            <td>
              {f.barkod
                ? <span className="pr-c-sub"><I.barcode size={12} /> {f.barkod}</span>
                : <span className="pr-exp-lbl">Fiyat Satırı</span>}
            </td>
            <td className="is-num pr-td-stack">
              <div className="pr-exp-price">
                <b>{fmtMoney(total, sembol)}</b>
                {carpan !== 1 && <small>{fmtMoney(unitPrice, sembol)} × {fmtCarpan(carpan)}</small>}
              </div>
              <div className="pr-exp-sub">
                {f.kdv_oran != null
                  ? <span className="pr-pill">%{parseFloat(f.kdv_oran)} {isDahil(f.kdv_dahil) ? 'Dahil' : 'Hariç'}</span>
                  : <span className="pr-dash">—</span>}
              </div>
            </td>
            <td className="pr-td-stack">
              <div className="pr-exp-unit">
                <span className="pr-pill is-unit">{f.birim_adi}</span>
                <span className="pr-exp-mult">× {fmtCarpan(carpan)}</span>
              </div>
            </td>
            <td />
            <td className="is-num pr-td-stack">
              <div className="pr-exp-iskgr">
                {isk
                  ? <span className="pr-pill is-accent" title={isk.full || undefined}>{isk.text}</span>
                  : <span className="pr-dash">—</span>}
                {hasGr
                  ? <small title={carpan !== 1 ? `${Number(gr).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} gr × ${fmtCarpan(carpan)}` : undefined}>{fmtWeight(gr * carpan)}</small>
                  : <small className="pr-dash">—</small>}
              </div>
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
                {rows.length > 1 && (
                  <PopCell r={rowIndex} c={100 + idx} title="Fiyat Dökümü" width={290} maxHeight={520} align="right" asButton display={<I.info size={16} />} className="pr-infobtn">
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
                )}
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
          <td colSpan={9}><PriceRowForm {...formProps} /></td>
        </tr>
      )}
    </>
  );
}

/**
 * Tek bir ürünün belirli bir fiyat listesindeki (ör. Varsayılan) birim + çarpan satırlarını yönetir.
 */
export default function PriceRowEditor({ urunId, listId, rows = [], product = null, paraBirimleri = [], onChanged, onAskDelete, notify, protectLastRow = false, title, hideActions = false, editorRef = null }) {
  const { units, kdvOranlari } = useData();
  const [edit, setEdit] = useState(null); // null | { fiyatId: number|null }
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const base = getBaseUnitDefaults(rows, product);
  const openNew = () => { setEdit({ fiyatId: null }); setForm(blankPriceForm(units, base)); };
  const openEdit = (f) => { setEdit({ fiyatId: f.id }); setForm(formFromPriceRow(f, base)); };
  const cancel = () => { setEdit(null); setForm({}); };

  const save = async (opts = {}) => {
    const { skipNotify = false, skipRefresh = false } = opts;
    if (!edit) return { ok: true, editedPrimary: false };
    const { carpan, totalFiyat, unitFiyat, unitGr } = priceFormToUnitPayload(form);
    if (isNaN(totalFiyat) || totalFiyat < 0) {
      const msg = 'Lütfen geçerli bir fiyat girin (0 veya daha büyük).';
      if (!skipNotify) notify?.(msg, 'err');
      return { ok: false, error: msg };
    }
    if (isNaN(carpan) || carpan <= 0) {
      const msg = 'Çarpan 0\'dan büyük olmalıdır.';
      if (!skipNotify) notify?.(msg, 'err');
      return { ok: false, error: msg };
    }
    const birimId = parseInt(form.birim_id, 10) || units[0]?.id || 1;
    const dup = rows.some((r) => r.id !== edit.fiyatId && Number(r.birim_id) === birimId && Math.abs((parseFloat(r.carpan) || 1) - carpan) < 0.0001);
    if (dup) {
      const msg = 'Bu ürün için aynı birim ve çarpan zaten eklenmiş.';
      if (!skipNotify) notify?.(msg, 'err');
      return { ok: false, error: msg };
    }
    const iskStr = String(form.iskonto_orani ?? '').trim();
    const body = {
      fiyat_tanimi_id: listId,
      urun_id: urunId,
      birim_id: birimId,
      carpan,
      fiyat: unitFiyat,
      para_birimi_id: parseInt(form.para_birimi_id, 10) || 1,
      kdv_oran_id: form.kdv_oran_id ? parseInt(form.kdv_oran_id, 10) : null,
      kdv_dahil: form.kdv_oran_id ? (form.kdv_dahil != null && form.kdv_dahil !== '' ? parseInt(form.kdv_dahil, 10) : 1) : null,
      iskonto_tipi: iskStr ? (form.iskonto_tipi || 'oran') : null,
      iskonto_orani: iskStr || null,
      barkod: form.barkod?.trim() || null,
      adet_gr: unitGr,
    };
    const editedPrimary = edit.fiyatId != null && (edit.fiyatId === product?.primaryFiyatId || edit.fiyatId === rows[0]?.id);
    setSaving(true);
    try {
      const res = await fetch(edit.fiyatId ? `/api/fiyatlar/${edit.fiyatId}` : '/api/fiyatlar', {
        method: edit.fiyatId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        const msg = `Fiyat kaydedilemedi${e.error ? `: ${e.error}` : '.'}`;
        if (!skipNotify) notify?.(msg, 'err');
        setSaving(false);
        return { ok: false, error: msg };
      }
      if (!skipRefresh) await onChanged?.();
      cancel();
      if (!skipNotify) notify?.('Fiyat kaydedildi.');
      setSaving(false);
      return { ok: true, editedPrimary, savedBody: body };
    } catch {
      const msg = 'Fiyat kaydedilemedi. Bağlantıyı kontrol edin.';
      if (!skipNotify) notify?.(msg, 'err');
      setSaving(false);
      return { ok: false, error: msg };
    }
  };

  const editRef = useRef(edit);
  const saveRef = useRef(save);
  const cancelRef = useRef(cancel);
  useEffect(() => {
    editRef.current = edit;
    saveRef.current = save;
    cancelRef.current = cancel;
  });
  useImperativeHandle(editorRef, () => ({
    isOpen: () => !!editRef.current,
    save: (opts) => saveRef.current(opts),
    cancel: () => cancelRef.current(),
  }));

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
  const formProps = { form, setForm, units, kdvOranlari, paraBirimleri, saving, onSave: save, onCancel: cancel, hideActions };

  return (
    <div className="pr-pre">
      <div className="pr-pre-head">
        <span>{title || 'Birim ve Fiyat Satırları'}</span>
        {edit && hideActions ? (
          <button type="button" className="pr-pre-add is-cancel" onClick={cancel} title="Vazgeç" aria-label="Vazgeç">
            <I.x size={16} />
          </button>
        ) : !addingNew && (
          <button type="button" className="pr-pre-add" onClick={openNew}>
            <I.plus size={14} stroke={2.4} /> Ekle
          </button>
        )}
      </div>
      {rows.length === 0 && !addingNew && <div className="pr-pl-none">Henüz fiyat satırı yok.</div>}
      {rows.map((f, idx) => (
        edit?.fiyatId === f.id
          ? <PriceRowForm key={f.id} {...formProps} />
          : <PriceRowDisplay key={f.id} f={f} onEdit={openEdit} onRemove={remove} canDelete={!(protectLastRow && rows.length <= 1)} showInfo={rows.length > 1} rowKey={idx} />
      ))}
      {addingNew && <PriceRowForm {...formProps} />}
    </div>
  );
}
