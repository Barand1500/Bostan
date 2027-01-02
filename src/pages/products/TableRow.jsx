import { memo, useState } from 'react';
import Thumb from './Thumb';
import Switch from './Switch';
import { useData } from '../../context/DataContext';
import { TextCell, PopCell, OptionList } from './cells';
import CatCreateRow from './CatCreateRow';
import { useCatCreate } from './hooks';
import { PriceBreakdownContent, TablePriceRows } from './PriceRowEditor';
import EditRow from './EditRow';
import { I } from './icons';
import { COLS, calcStockPackCheck, foldTr, getPackInfo, isDahil, iskontoLabel, leafCategories, resolveStockQty, sanitizeIskonto } from './helpers';

// Kategori seçim paneli (çoklu, anında kaydeder)
function CatPanel({ ids, catIndex, onChange, close }) {
  const [q, setQ] = useState('');
  const s = foldTr(q.trim());
  const list = s ? catIndex.flat.filter((c) => foldTr(c.path).includes(s)) : catIndex.flat;
  const toggle = (id) => onChange(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  const cc = useCatCreate(q, catIndex.flat, (id) => { if (!ids.includes(id)) onChange([...ids, id]); setQ(''); });
  const onSearchKey = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (list.length === 0) cc.create(); else if (s) toggle(list[0].id);
  };
  return (
    <div className="pr-catpanel">
      <div className="pr-catpick-search"><I.search size={16} /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onSearchKey} placeholder="Kategori ara veya yeni yaz…" aria-label="Kategori ara" /></div>
      <div className="pr-catpick-list">
        {list.length === 0 && !cc.canCreate && <div className="pr-catpick-empty">Sonuç yok</div>}
        {list.map((c) => {
          const on = ids.includes(c.id);
          return (
            <button key={c.id} type="button" className={`pr-catpick-item${on ? ' is-on' : ''}`} style={{ paddingLeft: s ? 12 : 12 + c.level * 18 }} onClick={() => toggle(c.id)}>
              <span className="pr-check">{on && <I.check size={13} stroke={3} />}</span>
              <span className="pr-catpick-name">{s ? c.path : c.name}</span>
            </button>
          );
        })}
        {cc.canCreate && <CatCreateRow {...cc} />}
      </div>
      <div className="pr-pop-foot"><span>{ids.length} seçili</span><button type="button" className="adm-btn pr-btn-sm" onClick={() => close()}>Tamam</button></div>
    </div>
  );
}

// İskonto paneli
function IskPanel({ product, onSave, close }) {
  const [tipi, setTipi] = useState(product.iskontoTipi || 'oran');
  const [val, setVal] = useState(product.iskontoOrani != null ? String(product.iskontoOrani) : '');
  const save = () => { const str = val.trim() || null; onSave(str, str ? tipi : null); close(); };
  return (
    <div className="pr-iskpanel">
      <div className="pr-seg is-fill" role="group" aria-label="İskonto türü">
        <button type="button" className={tipi === 'oran' ? 'is-on' : ''} onClick={() => setTipi('oran')}>% Oran</button>
        <button type="button" className={tipi === 'tutar' ? 'is-on' : ''} onClick={() => setTipi('tutar')}>Tutar</button>
      </div>
      <div className="pr-field">
        <span>{tipi === 'oran' ? 'İskonto Oranı (%)' : 'İskonto Tutarı'}</span>
        <input autoFocus value={val} onChange={(e) => setVal(sanitizeIskonto(e.target.value))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }} placeholder={tipi === 'oran' ? 'Örn. 10 veya 20+10' : 'Örn. 5'} aria-label="İskonto değeri" />
      </div>
      <div className="pr-pop-foot">
        <button type="button" className="pr-linkbtn" onClick={() => { onSave(null, null); close(); }}>Temizle</button>
        <button type="button" className="adm-btn pr-btn-sm" onClick={save}>Kaydet</button>
      </div>
    </div>
  );
}

// Stok paneli (koli / adet bazlı giriş + tam bölünmeme uyarısı)
function StockPanel({ qty, pack, onSave, notify, close }) {
  const [mode, setMode] = useState('adet');
  const [val, setVal] = useState(qty != null ? String(qty) : '');

  const switchMode = (next) => {
    if (next === mode) return;
    const cur = parseFloat(String(val).replace(',', '.'));
    if (Number.isFinite(cur)) {
      const converted = next === 'koli' ? cur / pack.carpan : cur * pack.carpan;
      setVal(String(Math.round(converted * 10000) / 10000));
    }
    setMode(next);
  };

  const effectiveQty = resolveStockQty(val, mode, pack.carpan);
  const check = calcStockPackCheck(effectiveQty, pack.carpan, pack.unit);

  const save = () => {
    onSave(effectiveQty);
    if (check && !check.exact) notify?.(`Stok güncellendi. ${check.warning}`, 'warn');
    close();
  };

  return (
    <div className="pr-stockpanel">
      <div className="pr-seg is-fill" role="group" aria-label="Giriş Birimi">
        <button type="button" className={mode === 'adet' ? 'is-on' : ''} onClick={() => switchMode('adet')}>Adet</button>
        <button type="button" className={mode === 'koli' ? 'is-on' : ''} onClick={() => switchMode('koli')}>{pack.unit} (×{pack.carpan})</button>
      </div>
      <div className="pr-field">
        <span>Miktar ({mode === 'koli' ? pack.unit : 'Adet'})</span>
        <input
          autoFocus
          type="number"
          step="any"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }}
          placeholder="0"
          aria-label="Stok Miktarı"
        />
      </div>
      {mode === 'koli' && effectiveQty != null && (
        <div className="pr-stock-info">
          {Number(String(val).replace(',', '.')).toLocaleString('tr-TR', { maximumFractionDigits: 4 })} {pack.unit} × {pack.carpan} = <b>{effectiveQty.toLocaleString('tr-TR')} Adet</b>
        </div>
      )}
      {check && !check.exact && (
        <div className="pr-stock-warn" role="status">
          <I.alert size={15} />
          <span>{check.warning} Yine de kaydedebilirsiniz.</span>
        </div>
      )}
      {mode === 'adet' && check && check.exact && (
        <div className="pr-stock-info">Tam bölünüyor: <b>{check.summary}</b></div>
      )}
      <div className="pr-pop-foot">
        <button type="button" className="pr-linkbtn" onClick={() => { onSave(null); close(); }}>Temizle</button>
        <button type="button" className="adm-btn pr-btn-sm" onClick={save}>Kaydet</button>
      </div>
    </div>
  );
}

function TableRow({ p, r, selected = false, onToggleSelect, flash, editing, onStartEdit, onCancelEdit, defaultListId, paraBirimleri, catIndex, kdvOranlari, units, markalar, settings, onUpdate, onToggleStock, onDelete, onZoom, onPickImage, onPriceRowsChanged, onAskDelete, notify }) {
  const [expanded, setExpanded] = useState(false);
  const { addMarka } = useData();

  if (editing) {
    return (
      <>
        <EditRow
          p={p}
          r={r}
          paraBirimleri={paraBirimleri}
          catIndex={catIndex}
          onSave={onUpdate}
          onCancel={onCancelEdit}
          notify={notify}
        />
        {expanded && (
          <TablePriceRows
            urunId={p.id}
            listId={defaultListId}
            rowIndex={r}
            rows={p.fiyatlar || []}
            product={p}
            paraBirimleri={paraBirimleri}
            onChanged={onPriceRowsChanged}
            onAskDelete={onAskDelete}
            notify={notify}
            protectLastRow
          />
        )}
      </>
    );
  }
  const cats = leafCategories(p.categoryIds || [], catIndex.byId);
  const isk = iskontoLabel(p.iskontoOrani, p.iskontoTipi);
  const hasKdv = p.kdvOrani !== null && p.kdvOrani !== undefined;
  const hasImg = !!p.image && !/^\s*$/.test(p.image);
  const carpan = parseFloat(p.carpan) > 0 ? parseFloat(p.carpan) : 1;
  const isKoliMulti = carpan > 1 && String(p.unit || '').trim().toLocaleLowerCase('tr-TR') === 'koli';
  const displayUnit = isKoliMulti ? 'Adet' : (p.unit || '—');
  const isAdetDisplay = String(displayUnit).trim().toLocaleLowerCase('tr-TR') === 'adet';
  const displayCarpan = isAdetDisplay ? 1 : carpan;
  const extraUnitsCount = Math.max(0, (p.fiyatlar?.length || 1) - 1);
  const pack = getPackInfo(p.carpan, p.unit, p.fiyatlar);
  const hasPack = pack.carpan > 1;
  const packCheck = hasPack ? calcStockPackCheck(p.stokMiktari, pack.carpan, pack.unit) : null;

  const up = (patch) => onUpdate(p, patch);

  const kdvOptions = [{ value: '', label: 'KDV Yok' }, ...kdvOranlari.map((k) => ({ value: String(parseFloat(k.oran)), label: `%${parseFloat(k.oran)}`, raw: k.oran }))];
  const kdvCurrent = hasKdv ? String(parseFloat(p.kdvOrani)) : '';

  return (
    <>
    <tr className={`pr-tr${p.inStock ? '' : ' is-out'}${flash ? ' is-flash' : ''}${expanded ? ' is-expanded' : ''}${selected ? ' is-selected' : ''}`}>
      <td className="pr-td-chk">
        <button
          type="button"
          className={`pr-chkbtn${selected ? ' is-on' : ''}`}
          onClick={() => onToggleSelect?.(p.id)}
          aria-label={`${p.name} seç`}
          aria-pressed={selected}
        >
          {selected && <I.check size={13} stroke={3} />}
        </button>
      </td>
      <td className="pr-td-img">
        <div className="pr-imgcell">
          <Thumb src={p.image} settings={settings} onClick={() => onZoom(p.image)} />
          <button type="button" className="pr-imgbtn is-cam" title="Görsel Yükle / Değiştir" aria-label="Görsel Yükle veya Değiştir" onClick={() => onPickImage(p.id)}><I.camera size={13} /></button>
          {hasImg && <button type="button" className="pr-imgbtn is-x" title="Görseli Kaldır" aria-label="Görseli Kaldır" onClick={() => up({ image: '' })}><I.x size={11} stroke={3} /></button>}
        </div>
      </td>

      <td className="pr-td-main">
        <TextCell r={r} c={COLS.name} value={p.name} upper clearable={false} className="pr-c-name" title="Ürün Adı" onCommit={(v) => { if (v) up({ name: v }); }} />
        <div className="pr-subcells">
          <TextCell r={r} c={COLS.kod} value={p.stokKodu} placeholder="+ Stok Kodu" display={<><I.hash size={12} /> {p.stokKodu}</>} className="pr-c-sub is-code" title="Stok Kodu" onCommit={async (v) => {
            const res = await onUpdate(p, { stok_kodu: v || null });
            if (res?.status === 409) notify('Bu stok kodu zaten kullanılıyor.', 'err');
          }} />
          <TextCell r={r} c={COLS.barkod} value={p.barkod} placeholder="+ Barkod" display={<><I.barcode size={12} /> {p.barkod}</>} className="pr-c-sub" title="Barkod" onCommit={(v) => up({ barkod: v || null })} />
        </div>
      </td>

      <td className="pr-td-num pr-td-stack">
        <TextCell
          r={r}
          c={COLS.price}
          value={p.price}
          kind="decimal"
          clearable={false}
          className="pr-c-price"
          title="Birim Fiyatını Düzenle"
          display={<><b>{Number(p.price).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b> <em>{p.pbSembol || '₺'}</em></>}
          onCommit={(v) => { const n = parseFloat(v); if (!isNaN(n)) up({ price: n }); }}
        />
        <PopCell r={r} c={COLS.kdv} title="KDV" width={220} className="pr-c-stack-sub" display={hasKdv ? <span className="pr-pill">%{parseFloat(p.kdvOrani)} {isDahil(p.kdvDahil) ? 'Dahil' : 'Hariç'}</span> : <span className="pr-dash">—</span>}>
          {({ close }) => (
            <div className="pr-poplist">
              <OptionList options={kdvOptions} value={kdvCurrent} onPick={(v) => {
                const item = kdvOptions.find((o) => o.value === v);
                up({ kdv_orani: v === '' ? null : item.raw, kdv_dahil: v === '' ? null : (hasKdv ? (isDahil(p.kdvDahil) ? 1 : 0) : 1) });
                close();
              }} />
              {hasKdv && (
                <div className="pr-pop-foot is-seg">
                  <div className="pr-seg is-fill" role="group" aria-label="KDV Durumu">
                    <button type="button" className={isDahil(p.kdvDahil) ? 'is-on' : ''} onClick={() => up({ kdv_dahil: 1 })}>Dahil</button>
                    <button type="button" className={!isDahil(p.kdvDahil) ? 'is-on' : ''} onClick={() => up({ kdv_dahil: 0 })}>Hariç</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </PopCell>
      </td>

      <td className="pr-td-stack">
        <PopCell r={r} c={COLS.birim} title="Birim" width={200} display={<span className="pr-pill is-unit">{displayUnit}</span>}>
          {({ close }) => (
            <OptionList options={units.map((u) => ({ value: u.id, label: u.name }))} value={p.birimId} onPick={(v) => { up({ birim_id: v }); close(); }} />
          )}
        </PopCell>
        <TextCell r={r} c={COLS.koli} value={displayCarpan} kind="qty" className="pr-c-pack" title="Çarpan" display={`× ${displayCarpan}`} empty="× 1" onCommit={(v) => { const n = parseFloat(v); up({ carpan: Number.isFinite(n) && n > 0 ? n : 1 }); }} />
      </td>

      <td className="pr-td-stack">
        <PopCell r={r} c={COLS.cats} title="Kategoriler" width={320} className="pr-c-cats" display={cats.length === 0 ? <span className="pr-dash">—</span> : (
          <span className="pr-cats">
            {cats.slice(0, 2).map((c) => <span key={c.id} className="pr-chip" title={catIndex.pathOf(c)}>{c.name}</span>)}
            {cats.length > 2 && <span className="pr-chip is-more" title={cats.slice(2).map((c) => c.name).join(', ')}>+{cats.length - 2}</span>}
          </span>
        )}>
          {({ close }) => <CatPanel ids={p.categoryIds || []} catIndex={catIndex} close={close} onChange={(ids) => up({ categoryIds: ids })} />}
        </PopCell>
        <PopCell r={r} c={COLS.marka} title="Marka" width={240} className="pr-c-stack-sub" display={p.markaAd ? <span className="pr-brand">{p.markaAd}</span> : p.markaGorsel ? <img className="pr-brandimg" src={p.markaGorsel} alt="" /> : <span className="pr-dash">—</span>}>
          {({ close }) => (
            <OptionList
              searchable
              searchPlaceholder="Marka ara veya yeni yaz…"
              options={[{ value: '', label: 'Marka Yok' }, ...markalar.map((m) => ({ value: m.id, label: m.ad }))]}
              value={p.markaId || ''}
              onPick={(v) => { up({ marka_id: v === '' ? null : v }); close(); }}
              onCreate={async (name) => {
                const r = await addMarka(name);
                if (r?.ok) { up({ marka_id: r.id }); close(); } else notify('Marka eklenemedi.', 'err');
              }}
            />
          )}
        </PopCell>
      </td>

      <td className="pr-td-num pr-td-stack">
        <PopCell r={r} c={COLS.isk} title="İskonto" width={260} display={isk ? <span className="pr-pill is-accent" title={isk.full || undefined}>{isk.text}</span> : <span className="pr-dash">—</span>}>
          {({ close }) => <IskPanel product={p} close={close} onSave={(str, tip) => up({ iskonto_orani: str, iskonto_tipi: tip })} />}
        </PopCell>
        <TextCell r={r} c={COLS.gr} value={p.adetGr} kind="qty" className="pr-c-pack" title="Gramaj" display={`${p.adetGr} gr`} empty="Gr —" onCommit={(v) => { if (v === '') { up({ adet_gr: null }); return; } const n = parseFloat(v); up({ adet_gr: Number.isFinite(n) && n >= 0 ? n : null }); }} />
      </td>

      <td className="pr-td-stock is-num">
        <Switch on={p.inStock} onChange={(v) => onToggleStock(p, v)} label={`${p.name} stok durumu`} />
        {hasPack ? (
          <PopCell
            r={r}
            c={COLS.miktar}
            title="Stok Miktarı (Adet / Koli)"
            width={276}
            maxHeight={400}
            className={`pr-c-qty${p.stokMiktari != null && p.stokMiktari <= 0 ? ' is-zero' : ''}`}
            display={
              <div className="pr-stock-cell">
                <span>{p.stokMiktari != null ? `Mik: ${p.stokMiktari}` : (p.inStock ? 'Sınırsız' : 'Mik —')}</span>
                {packCheck && (
                  <small className={`pr-qty-pack${packCheck.exact ? '' : ' is-warn'}`} title={packCheck.warning || packCheck.summary}>
                    {!packCheck.exact && <I.alert size={11} />}
                    {packCheck.summary}
                  </small>
                )}
              </div>
            }
          >
            {({ close }) => <StockPanel qty={p.stokMiktari} pack={pack} notify={notify} close={close} onSave={(qty) => up(qty === null && p.stokMiktari != null ? { stok_miktari: null, inStock: true } : { stok_miktari: qty })} />}
          </PopCell>
        ) : (
          <TextCell r={r} c={COLS.miktar} value={p.stokMiktari} kind="qty" className={`pr-c-qty${p.stokMiktari != null && p.stokMiktari <= 0 ? ' is-zero' : ''}`} title="Stok Miktarı" display={`Mik: ${p.stokMiktari}`} empty={p.inStock ? 'Sınırsız' : 'Mik —'} onCommit={(v) => { const qty = v === '' ? null : parseFloat(v); up(qty === null && p.stokMiktari != null ? { stok_miktari: null, inStock: true } : { stok_miktari: qty }); }} />
        )}
      </td>

      <td className="pr-td-act">
        <div className={`pr-rowact${expanded ? ' is-open' : ''}`}>
          <button type="button" className="pr-icobtn" title="Ürünü Düzenle" aria-label="Ürünü Düzenle" onClick={onStartEdit}><I.pencil size={16} /></button>
          <button type="button" className={`pr-icobtn${expanded ? ' is-active' : ''}`} title="Birim ve Fiyat Satırları" aria-label="Birim ve Fiyat Satırları" aria-expanded={expanded} onClick={() => setExpanded((e) => !e)}>
            <I.layers size={16} />
            {extraUnitsCount > 0 && <em className="pr-icobadge">{extraUnitsCount + 1}</em>}
          </button>
          <PopCell r={r} c={99} title="Fiyat Dökümü ve Bilgi" width={310} maxHeight={560} align="right" asButton display={<I.info size={16} />} className="pr-infobtn">
            {() => (
              <PriceBreakdownContent
                unitPrice={p.price}
                carpan={carpan}
                unitLabel={p.unit || 'Koli'}
                iskontoOrani={p.iskontoOrani}
                iskontoTipi={p.iskontoTipi}
                kdvOrani={p.kdvOrani}
                kdvDahil={p.kdvDahil}
                adetGr={p.adetGr}
                sembol={p.pbSembol || '₺'}
                mode="main"
                dates={{ createdAt: p.createdAt, lastInfoChange: p.lastInfoChange, lastPriceChange: p.lastPriceChange }}
              />
            )}
          </PopCell>
          <button type="button" className="pr-icobtn is-danger" title="Ürünü Sil" aria-label="Ürünü Sil" onClick={() => onDelete(p)}><I.trash size={16} /></button>
        </div>
      </td>
    </tr>
    {expanded && (
      <TablePriceRows
        urunId={p.id}
        listId={defaultListId}
        rowIndex={r}
        rows={p.fiyatlar || []}
        product={p}
        paraBirimleri={paraBirimleri}
        onChanged={onPriceRowsChanged}
        onAskDelete={onAskDelete}
        notify={notify}
        protectLastRow
      />
    )}
    </>
  );
}

export default memo(TableRow);
