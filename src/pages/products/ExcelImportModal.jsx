import { useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { parseExcelWithImages, downloadSampleTemplate } from '../../utils/excelParser';
import ClampText from '../../components/ClampText';
import Layer from './Layer';
import { I } from './icons';

const MODE_TEXT = { catalog: 'Katalog', full: 'Tam Şablon' };

export default function ExcelImportModal({ onClose }) {
  const { products, units, fetchData } = useData();
  const [step, setStep] = useState('guide'); // guide | preview | done
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [skipZero, setSkipZero] = useState(false);
  const [zeroStockMode, setZeroStockMode] = useState('out'); // 'out' | 'unlimited'
  const [negStockMode, setNegStockMode] = useState('out');   // 'out' | 'unlimited'
  const [useKoliAsCarpan, setUseKoliAsCarpan] = useState(true);
  const [overwriteImages, setOverwriteImages] = useState(false);
  const [progress, setProgress] = useState('');
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef(null);

  const close = () => { if (!loading) onClose(); };

  const readFile = (file) => {
    if (!file) return;
    setError('');
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = await parseExcelWithImages(ev.target.result);
        if (!parsed.items || parsed.items.length === 0) { setError('Dosyada geçerli ürün satırı bulunamadı.'); return; }
        const byCode = new Map();
        const byName = new Map();
        for (const p of products) {
          if (p.stokKodu) byCode.set(p.stokKodu.trim().toLocaleUpperCase('tr-TR'), p);
          if (p.name) byName.set(p.name.trim().toLocaleUpperCase('tr-TR'), p);
        }
        const mapped = parsed.items.map((item) => {
          const codeKey = item.stok_kodu ? item.stok_kodu.trim().toLocaleUpperCase('tr-TR') : null;
          const nameKey = item.urun_adi.trim().toLocaleUpperCase('tr-TR');
          let existing = codeKey ? byCode.get(codeKey) : null;
          if (!existing) {
            const cand = byName.get(nameKey);
            if (cand && (!codeKey || !cand.stokKodu)) existing = cand;
          }
          return { ...item, existing: existing || null };
        });
        setRows(mapped);
        setMeta({
          mode: parsed.mode,
          sheetCount: parsed.sheetCount,
          duplicateCount: parsed.duplicateCount,
          zeroPriceCount: parsed.zeroPriceCount,
          brandsCount: parsed.brands.length,
          categoriesCount: parsed.categories.length,
          unitsCount: parsed.units.length,
          kdvRates: parsed.kdvRates,
          imageCount: parsed.imageCount || 0,
          warnings: parsed.warnings || [],
        });
        setStep('preview');
      } catch (err) {
        setError(err?.message || 'Dosya okunamadı. Lütfen geçerli bir Excel dosyası seçin.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const effectiveRows = skipZero ? rows.filter((r) => (parseFloat(r.fiyat) || 0) > 0) : rows;

  const runImport = async () => {
    setLoading(true);
    setError('');
    const hasImages = effectiveRows.some((r) => r.gorsel_data_url);
    const CHUNK = hasImages ? 10 : 400;
    const totals = { added: 0, updated: 0, skipped: 0, savedImages: 0, createdUnits: 0, createdBrands: 0, createdCategories: 0, createdKdv: 0 };
    try {
      for (let start = 0; start < effectiveRows.length; start += CHUNK) {
        const chunk = effectiveRows.slice(start, start + CHUNK).map((row) => {
          const item = { ...row };
          const rq = item.stok_miktari != null ? Number(item.stok_miktari) : null;
          if (rq !== null && Number.isFinite(rq)) {
            if (rq === 0) {
              if (zeroStockMode === 'unlimited') { item.stok_miktari = null; item.stok_durumu = true; }
              else { item.stok_miktari = 0; item.stok_durumu = false; }
            } else if (rq < 0) {
              if (negStockMode === 'unlimited') { item.stok_miktari = null; item.stok_durumu = true; }
              else { item.stok_miktari = 0; item.stok_durumu = false; }
            } else {
              item.stok_durumu = true;
            }
          }
          if (item.gorsel_data_url && !overwriteImages && row.existing?.image) {
            delete item.gorsel_data_url;
          }
          delete item.existing;
          return item;
        });
        setProgress(`${Math.min(start + chunk.length, effectiveRows.length)} / ${effectiveRows.length}`);
        const res = await fetch('/api/urunler/toplu-import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: chunk, options: { skipZeroPrice: skipZero, zeroStockMode, negStockMode, useKoliAsCarpan, overwriteImages } }),
        });
        const rawText = await res.text();
        let data = null;
        try { data = JSON.parse(rawText); } catch { /* JSON değil */ }
        if (!data) throw new Error('Backend sunucusu güncel değil veya yanıt vermiyor (yeniden başlatma gerekebilir).');
        if (!res.ok) throw new Error(data.error || `Sunucu hatası (${res.status})`);
        Object.keys(totals).forEach((k) => { totals[k] += data[k] || 0; });
      }
      await fetchData();
      setSummary(totals);
      setStep('done');
    } catch (err) {
      setError(err?.message || 'Toplu aktarım başarısız oldu.');
    } finally {
      setLoading(false);
      setProgress('');
    }
  };

  const reset = () => { setStep('guide'); setRows([]); setError(''); };

  let body = null;

  if (step === 'guide') {
    body = (
      <div className="adm-sheet-body">
        <div className="pr-xl-steps">
          <div className="pr-xl-step"><i>1</i>
            <div>
              <b>Dosyanızı seçin</b>
              <p><strong>Çok sayfalı fiyat listesi (.xls)</strong> doğrudan algılanır: marka sayfaları, alt kategoriler, stok kodu, barkod, koli içi adet, gramaj, KDV, iskonto, birim ve stok miktarı otomatik okunur. Tek sayfalı dosyada yalnızca <strong>Ürün adı + Fiyat</strong> sütunları da yeterlidir.</p>
              <button type="button" className="pr-linkbtn" onClick={downloadSampleTemplate}><I.download size={16} /> Örnek Şablonu İndir (.xlsx)</button>
            </div>
          </div>
          <div className="pr-xl-step"><i>2</i>
            <div>
              <b>Önizleyin ve onaylayın</b>
              <p>Eksik marka, kategori, birim ve KDV oranları aktarım sırasında kendiliğinden oluşturulur. Stok kodu aynı olan ürünler güncellenir, yeniler eklenir.</p>
            </div>
          </div>
        </div>

        {error && <div className="adm-note is-err" role="alert"><I.alert size={18} />{error}</div>}

        <input ref={fileRef} type="file" hidden accept=".xlsx,.xls,.csv" onChange={(e) => { readFile(e.target.files[0]); e.target.value = ''; }} />
        <button
          type="button"
          className={`pr-drop${drag ? ' is-over' : ''}`}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); readFile(e.dataTransfer.files[0]); }}
        >
          <span className="pr-drop-ico"><I.file size={28} stroke={1.5} /></span>
          <b>Excel dosyasını seçin ya da buraya bırakın</b>
          <small>.xlsx · .xls · .csv</small>
        </button>
      </div>
    );
  }

  if (step === 'preview') {
    const newCount = effectiveRows.filter((r) => !r.existing).length;
    const updCount = effectiveRows.length - newCount;
    const zeroStockCount = effectiveRows.filter((r) => r.stok_miktari !== null && r.stok_miktari !== undefined && Number(r.stok_miktari) === 0).length;
    const negStockCount = effectiveRows.filter((r) => r.stok_miktari !== null && r.stok_miktari !== undefined && Number(r.stok_miktari) < 0).length;
    const existingUnitSet = new Set((units || []).map((u) => String(u.name || '').trim().toLocaleLowerCase('tr-TR')));
    const newUnits = [...new Set(effectiveRows.map((r) => r.birim_adi).filter(Boolean))].filter((u) => !existingUnitSet.has(u.trim().toLocaleLowerCase('tr-TR')));
    const fmt = (v) => Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺';

    body = (
      <div className="adm-sheet-body">
        <div className="pr-xl-stats">
          <div className="pr-stat"><b>{effectiveRows.length}</b><span>Aktarılacak</span></div>
          <div className="pr-stat is-new"><b>{newCount}</b><span>Yeni Ürün</span></div>
          <div className="pr-stat is-upd"><b>{updCount}</b><span>Güncelleme</span></div>
          {meta && <div className="pr-stat is-info"><b>{meta.sheetCount}</b><span>Sayfa · {MODE_TEXT[meta.mode] || 'Basit'}</span></div>}
        </div>
        {meta && (meta.brandsCount > 0 || meta.categoriesCount > 0 || meta.unitsCount > 0 || meta.duplicateCount > 0 || meta.imageCount > 0) && (
          <p className="pr-xl-line">
            {[meta.brandsCount > 0 && `${meta.brandsCount} marka`, meta.categoriesCount > 0 && `${meta.categoriesCount} kategori`, meta.unitsCount > 0 && `${meta.unitsCount} birim`, meta.imageCount > 0 && `${meta.imageCount} gömülü görsel`, meta.duplicateCount > 0 && `${meta.duplicateCount} mükerrer atlandı`].filter(Boolean).join(' · ')}
          </p>
        )}

        {newUnits.length > 0 && <div className="adm-note is-warn"><I.alert size={18} /><span><b>Yeni birim oluşacak:</b> {newUnits.join(', ')}. Yazım hatası yoksa devam edebilirsiniz.</span></div>}
        {meta?.warnings?.length > 0 && <div className="adm-note is-warn"><I.alert size={18} /><span><b>Otomatik temizlendi:</b> {meta.warnings.join(' • ')}</span></div>}

        <div className="pr-xl-opts">
          <label className="pr-check-opt"><input type="checkbox" checked={skipZero} onChange={(e) => setSkipZero(e.target.checked)} /><span className="pr-check" /> <em>Fiyatı 0 olanları atla{meta?.zeroPriceCount ? ` (${meta.zeroPriceCount})` : ''}</em></label>
          <label className="pr-check-opt"><input type="checkbox" checked={useKoliAsCarpan} onChange={(e) => setUseKoliAsCarpan(e.target.checked)} /><span className="pr-check" /> <em>Adet biriminde koli içi adedi &gt; 1 olanları Koli (çarpanlı) olarak aktar</em></label>
          {meta?.imageCount > 0 && (
            <label className="pr-check-opt"><input type="checkbox" checked={overwriteImages} onChange={(e) => setOverwriteImages(e.target.checked)} /><span className="pr-check" /> <em>Mevcut ürün görsellerinin üzerine yaz (kapalıysa yalnızca görselsiz/yeni ürünlere eklenir)</em></label>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 18px', marginTop: 6, paddingTop: 10, borderTop: '1px solid var(--bx-line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--bx-ink-2)' }}>
                Stoku 0 gelenler{zeroStockCount > 0 ? ` (${zeroStockCount})` : ''}:
              </span>
              <div className="pr-seg" role="group" aria-label="Stoku 0 gelenler" style={{ height: 34, padding: 3, borderRadius: 11 }}>
                <button type="button" style={{ height: 28, padding: '0 11px', fontSize: 12.5, borderRadius: 8 }} className={zeroStockMode === 'out' ? 'is-on' : ''} onClick={() => setZeroStockMode('out')}>Stokta Yok (0)</button>
                <button type="button" style={{ height: 28, padding: '0 11px', fontSize: 12.5, borderRadius: 8 }} className={zeroStockMode === 'unlimited' ? 'is-on' : ''} onClick={() => setZeroStockMode('unlimited')}>Sınırsız (Var)</button>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--bx-ink-2)' }}>
                Stoku eksi (−) gelenler{negStockCount > 0 ? ` (${negStockCount})` : ''}:
              </span>
              <div className="pr-seg" role="group" aria-label="Stoku eksi gelenler" style={{ height: 34, padding: 3, borderRadius: 11 }}>
                <button type="button" style={{ height: 28, padding: '0 11px', fontSize: 12.5, borderRadius: 8 }} className={negStockMode === 'out' ? 'is-on' : ''} onClick={() => setNegStockMode('out')}>Stokta Yok (0)</button>
                <button type="button" style={{ height: 28, padding: '0 11px', fontSize: 12.5, borderRadius: 8 }} className={negStockMode === 'unlimited' ? 'is-on' : ''} onClick={() => setNegStockMode('unlimited')}>Sınırsız (Var)</button>
              </div>
            </div>
          </div>
        </div>

        <div className="pr-xl-table">
          <table>
            <thead>
              <tr><th>#</th><th>Stok Kodu</th><th>Ürün</th><th>Barkod</th><th>Ambalaj</th><th>Birim</th><th className="r">Fiyat</th><th>KDV / İskonto</th><th>Marka / Kategori</th><th>Stok</th><th>Durum</th></tr>
            </thead>
            <tbody>
              {effectiveRows.slice(0, 100).map((r, i) => {
                const rawQty = r.stok_miktari != null ? Number(r.stok_miktari) : null;
                let previewQty = rawQty;
                let stokVar = r.stok_durumu !== false;
                if (rawQty !== null && Number.isFinite(rawQty)) {
                  if (rawQty === 0) {
                    if (zeroStockMode === 'unlimited') { previewQty = null; stokVar = true; }
                    else { previewQty = 0; stokVar = false; }
                  } else if (rawQty < 0) {
                    if (negStockMode === 'unlimited') { previewQty = null; stokVar = true; }
                    else { previewQty = 0; stokVar = false; }
                  } else {
                    stokVar = true;
                  }
                }
                return (
                  <tr key={i}>
                    <td className="mute">{i + 1}</td>
                    <td className="code">{r.stok_kodu || '—'}</td>
                    <td className="nm">
                      <div className="pr-xl-prodcell">
                        {r.gorsel_data_url && <img className="pr-xl-thumb" src={r.gorsel_data_url} alt="" />}
                        <div>
                          <div>{r.urun_adi}</div>
                          {r.aciklama && <ClampText text={r.aciklama} lines={2} style={{ fontSize: 11, color: 'var(--bx-mute)', fontWeight: 400, marginTop: 2, maxWidth: 220, lineHeight: 1.3 }} />}
                        </div>
                      </div>
                    </td>
                    <td className="code">{r.barkod || '—'}</td>
                    <td className="mute nw">{r.koli_ici_adet != null ? `K:${r.koli_ici_adet}` : ''}{r.koli_ici_adet != null && r.adet_gr != null ? ' • ' : ''}{r.adet_gr != null ? `${r.adet_gr}gr` : ''}{r.koli_ici_adet == null && r.adet_gr == null ? '—' : ''}</td>
                    <td>{r.birim_adi}</td>
                    <td className="r nw"><b>{fmt(parseFloat(r.fiyat) || 0)}</b></td>
                    <td className="nw">{r.kdv_orani != null ? `%${r.kdv_orani}` : '—'}{r.iskonto_orani ? ` / %${r.iskonto_orani}` : ''}</td>
                    <td className="mute">{r.marka_adi || '—'}{r.alt_kategori ? ` › ${r.alt_kategori}` : ''}</td>
                    <td className="nw">
                      <span className={stokVar ? 'pr-tag is-ok' : 'pr-tag is-bad'}>{stokVar ? 'Var' : 'Yok'}</span>
                      <span className="mute"> ({previewQty != null ? previewQty : (stokVar ? 'Sınırsız' : '—')})</span>
                    </td>
                    <td className="nw">{r.existing ? <span className="pr-tag is-upd">Güncelle</span> : <span className="pr-tag is-new">Yeni</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {effectiveRows.length > 100 && <p className="pr-xl-line is-center">Önizlemede ilk 100 satır gösteriliyor. Onayladığınızda toplam <b>{effectiveRows.length}</b> ürünün tamamı aktarılır.</p>}

        {error && <div className="adm-note is-err" role="alert"><I.alert size={18} />{error}</div>}

        <div className="adm-row pr-xl-foot">
          <button type="button" className="adm-btn is-ghost" disabled={loading} onClick={reset}><I.chevLeft size={17} /> Geri</button>
          <button type="button" className="adm-btn pr-grow" disabled={loading || effectiveRows.length === 0} onClick={runImport}>
            {loading ? `Aktarılıyor… ${progress}` : `${effectiveRows.length} Ürünü Aktar`}
          </button>
        </div>
      </div>
    );
  }

  if (step === 'done') {
    body = (
      <div className="adm-sheet-body pr-xl-done">
        <div className="pr-done-ico"><I.check size={34} stroke={2.4} /></div>
        <h3>Aktarım Tamamlandı</h3>
        <div className="pr-xl-stats is-center">
          <div className="pr-stat is-new"><b>{summary?.added ?? 0}</b><span>Yeni Eklendi</span></div>
          <div className="pr-stat is-upd"><b>{summary?.updated ?? 0}</b><span>Güncellendi</span></div>
          {summary?.savedImages > 0 && <div className="pr-stat is-info"><b>{summary.savedImages}</b><span>Görsel Kaydedildi</span></div>}
          {summary?.skipped > 0 && <div className="pr-stat is-info"><b>{summary.skipped}</b><span>Atlandı</span></div>}
        </div>
        {(summary?.createdBrands > 0 || summary?.createdCategories > 0 || summary?.createdUnits > 0 || summary?.createdKdv > 0) && (
          <p className="pr-xl-line is-center">Otomatik oluşturulanlar: {summary.createdBrands} marka, {summary.createdCategories} kategori, {summary.createdUnits} birim, {summary.createdKdv} KDV oranı</p>
        )}
        <button type="button" className="adm-btn" onClick={onClose}>Tamam</button>
      </div>
    );
  }

  return (
    <Layer onClose={close}>
      <div className={`adm-sheet pr-sheet ${step === 'preview' ? 'is-wide' : 'is-med'}`} role="dialog" aria-modal="true" aria-label="Excel'den Ürün Yükle">
        <div className="adm-grip" />
        <div className="adm-sheet-head">
          <span className="pr-sheet-ico"><I.upload size={22} /></span>
          <div><h2>Excel&apos;den Ürün Yükle</h2><p>Toplu ekleme ve güncelleme</p></div>
          <button type="button" className="adm-x" onClick={close} aria-label="Kapat" disabled={loading}><I.x size={18} /></button>
        </div>
        {body}
      </div>
    </Layer>
  );
}
