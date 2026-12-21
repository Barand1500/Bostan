import { memo, useState } from 'react';
import ClampText from '../../components/ClampText';
import Thumb from './Thumb';
import Switch from './Switch';
import { useData } from '../../context/DataContext';
import { TextCell, PopCell, OptionList } from './cells';
import CatCreateRow from './CatCreateRow';
import { useCatCreate } from './hooks';
import PriceRowEditor from './PriceRowEditor';
import { I } from './icons';
import { COLS, calcPriceBreakdown, fmtDateTime, fmtMoney, isDahil, iskontoLabel, leafCategories, lower, sanitizeIskonto } from './helpers';

// Kategori seçim paneli (çoklu, anında kaydeder)
function CatPanel({ ids, catIndex, onChange, close }) {
  const [q, setQ] = useState('');
  const s = lower(q.trim());
  const list = s ? catIndex.flat.filter((c) => lower(c.path).includes(s)) : catIndex.flat;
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
      <input autoFocus value={val} onChange={(e) => setVal(sanitizeIskonto(e.target.value))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }} placeholder={tipi === 'oran' ? 'Örn. 10 veya 20+10' : 'Örn. 5'} aria-label="İskonto değeri" />
      <div className="pr-pop-foot">
        <button type="button" className="pr-linkbtn" onClick={() => { onSave(null, null); close(); }}>Temizle</button>
        <button type="button" className="adm-btn pr-btn-sm" onClick={save}>Kaydet</button>
      </div>
    </div>
  );
}

function TableRow({ p, r, flash, defaultListId, paraBirimleri, catIndex, kdvOranlari, units, markalar, settings, onUpdate, onToggleStock, onDelete, onZoom, onPickImage, onPriceRowsChanged, onAskDelete, notify }) {
  const [expanded, setExpanded] = useState(false);
  const cats = leafCategories(p.categoryIds || [], catIndex.byId);
  const isk = iskontoLabel(p.iskontoOrani, p.iskontoTipi);
  const hasKdv = p.kdvOrani !== null && p.kdvOrani !== undefined;
  const hasImg = !!p.image && !/^\s*$/.test(p.image);
  const carpan = parseFloat(p.carpan) > 0 ? parseFloat(p.carpan) : 1;
  const isKoliMulti = carpan > 1 && String(p.unit || '').trim().toLocaleLowerCase('tr-TR') === 'koli';
  const extraUnitsCount = Math.max(0, (p.fiyatlar?.length || 1) - 1);
  // Ana satırda her zaman birim (adet) fiyatı ve iskontolu/KDV kırılımı gösterilir
  const pb = calcPriceBreakdown(p.price, p.iskontoOrani, p.iskontoTipi, p.kdvOrani, p.kdvDahil);

  const { addMarka } = useData();
  const up = (patch) => onUpdate(p, patch);

  const kdvOptions = [{ value: '', label: 'KDV yok' }, ...kdvOranlari.map((k) => ({ value: String(parseFloat(k.oran)), label: `%${parseFloat(k.oran)}`, raw: k.oran }))];
  const kdvCurrent = hasKdv ? String(parseFloat(p.kdvOrani)) : '';

  return (
    <>
    <tr className={`pr-tr${p.inStock ? '' : ' is-out'}${flash ? ' is-flash' : ''}${expanded ? ' is-expanded' : ''}`}>
      <td className="pr-td-img">
        <div className="pr-imgcell">
          <Thumb src={p.image} settings={settings} onClick={() => onZoom(p.image)} />
          <button type="button" className="pr-imgbtn is-cam" title="Görsel yükle / değiştir" aria-label="Görsel yükle veya değiştir" onClick={() => onPickImage(p.id)}><I.camera size={13} /></button>
          {hasImg && <button type="button" className="pr-imgbtn is-x" title="Görseli kaldır" aria-label="Görseli kaldır" onClick={() => up({ image: '' })}><I.x size={11} stroke={3} /></button>}
        </div>
      </td>

      <td className="pr-td-main">
        <TextCell r={r} c={COLS.name} value={p.name} upper clearable={false} className="pr-c-name" title="Ürün adı" onCommit={(v) => { if (v) up({ name: v }); }} />
        <div className="pr-subcells">
          <TextCell r={r} c={COLS.kod} value={p.stokKodu} placeholder="+ stok kodu" className="pr-c-sub is-code" title="Stok kodu" onCommit={async (v) => {
            const res = await onUpdate(p, { stok_kodu: v || null });
            if (res?.status === 409) notify('Bu stok kodu zaten kullanılıyor.', 'err');
          }} />
          <TextCell r={r} c={COLS.barkod} value={p.barkod} placeholder="+ barkod" display={<><I.barcode size={12} /> {p.barkod}</>} className="pr-c-sub" title="Barkod" onCommit={(v) => up({ barkod: v || null })} />
          <TextCell r={r} c={COLS.aciklama} value={p.aciklama} placeholder="+ açıklama" className="pr-c-desc" title="Açıklama" display={<ClampText text={p.aciklama} lines={1} className="pr-desc" />} onCommit={(v) => up({ aciklama: v || null })} />
        </div>
      </td>

      <td>
        <TextCell
          r={r}
          c={COLS.price}
          value={p.price}
          kind="decimal"
          clearable={false}
          className="pr-c-price"
          title="Birim fiyatı düzenle"
          display={<><b>{Number(p.price).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b> <em>{p.pbSembol || '₺'}</em></>}
          onCommit={(v) => { const n = parseFloat(v); if (!isNaN(n)) up({ price: n }); }}
        />
        {(pb.hasDiscount || pb.altPrice != null) && (
          <div className="pr-price-sub">
            {pb.hasDiscount && <span className="is-net" title="İskontolu birim net fiyat">Net {fmtMoney(pb.net, p.pbSembol)}</span>}
            {pb.altPrice != null && <span title={pb.altLabel === 'Hariç' ? 'KDV hariç birim fiyat' : 'KDV dahil birim fiyat'}>{pb.altLabel} {fmtMoney(pb.altPrice, p.pbSembol)}</span>}
          </div>
        )}
      </td>

      <td>
        <PopCell r={r} c={COLS.kdv} title="KDV" width={220} display={hasKdv ? <span className="pr-pill">%{parseFloat(p.kdvOrani)} {isDahil(p.kdvDahil) ? 'dahil' : 'hariç'}</span> : <span className="pr-dash">—</span>}>
          {({ close }) => (
            <div className="pr-poplist">
              <OptionList options={kdvOptions} value={kdvCurrent} onPick={(v) => {
                const item = kdvOptions.find((o) => o.value === v);
                up({ kdv_orani: v === '' ? null : item.raw, kdv_dahil: v === '' ? null : (hasKdv ? (isDahil(p.kdvDahil) ? 1 : 0) : 1) });
                close();
              }} />
              {hasKdv && (
                <div className="pr-pop-foot is-seg">
                  <div className="pr-seg is-fill" role="group" aria-label="KDV durumu">
                    <button type="button" className={isDahil(p.kdvDahil) ? 'is-on' : ''} onClick={() => up({ kdv_dahil: 1 })}>Dahil</button>
                    <button type="button" className={!isDahil(p.kdvDahil) ? 'is-on' : ''} onClick={() => up({ kdv_dahil: 0 })}>Hariç</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </PopCell>
      </td>

      <td>
        <PopCell r={r} c={COLS.birim} title="Birim" width={200} display={<span className="pr-pill is-unit">{isKoliMulti ? 'Adet' : (p.unit || '—')}</span>}>
          {({ close }) => (
            <OptionList options={units.map((u) => ({ value: u.id, label: u.name }))} value={p.birimId} onPick={(v) => { up({ birim_id: v }); close(); }} />
          )}
        </PopCell>
        {(isKoliMulti || extraUnitsCount > 0) && (
          <button type="button" className="pr-unitmore" onClick={() => setExpanded((e) => !e)} title="Çarpılmış koli / birim detaylarını aç">
            {isKoliMulti ? `Koli ×${carpan}${extraUnitsCount > 0 ? ` +${extraUnitsCount}` : ''}` : `+${extraUnitsCount} birim`}
          </button>
        )}
      </td>

      <td className="pr-td-pack">
        <TextCell r={r} c={COLS.koli} value={carpan} kind="qty" className="pr-c-pack" title="Çarpan" display={`× ${carpan}`} empty="× 1" onCommit={(v) => { const n = parseFloat(v); up({ carpan: Number.isFinite(n) && n > 0 ? n : 1 }); }} />
        <TextCell r={r} c={COLS.gr} value={p.adetGr} kind="qty" className="pr-c-pack" title="Gramaj" display={`${p.adetGr} gr`} empty="Gr —" onCommit={(v) => up({ adet_gr: v === '' ? null : parseFloat(v) })} />
      </td>

      <td>
        <PopCell r={r} c={COLS.cats} title="Kategoriler" width={320} className="pr-c-cats" display={cats.length === 0 ? <span className="pr-dash">—</span> : (
          <span className="pr-cats">
            {cats.slice(0, 2).map((c) => <span key={c.id} className="pr-chip" title={catIndex.pathOf(c)}>{c.name}</span>)}
            {cats.length > 2 && <span className="pr-chip is-more" title={cats.slice(2).map((c) => c.name).join(', ')}>+{cats.length - 2}</span>}
          </span>
        )}>
          {({ close }) => <CatPanel ids={p.categoryIds || []} catIndex={catIndex} close={close} onChange={(ids) => up({ categoryIds: ids })} />}
        </PopCell>
      </td>

      <td>
        <PopCell r={r} c={COLS.marka} title="Marka" width={240} display={p.markaAd ? <span className="pr-brand">{p.markaAd}</span> : p.markaGorsel ? <img className="pr-brandimg" src={p.markaGorsel} alt="" /> : <span className="pr-dash">—</span>}>
          {({ close }) => (
            <OptionList
              searchable
              searchPlaceholder="Marka ara veya yeni yaz…"
              options={[{ value: '', label: 'Marka yok' }, ...markalar.map((m) => ({ value: m.id, label: m.ad }))]}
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

      <td>
        <PopCell r={r} c={COLS.isk} title="İskonto" width={260} display={isk ? <span className="pr-pill is-accent" title={isk.full || undefined}>{isk.text}</span> : <span className="pr-dash">—</span>}>
          {({ close }) => <IskPanel product={p} close={close} onSave={(str, tip) => up({ iskonto_orani: str, iskonto_tipi: tip })} />}
        </PopCell>
      </td>

      <td className="pr-td-stock">
        <Switch on={p.inStock} onChange={(v) => onToggleStock(p, v)} label={`${p.name} stok durumu`} />
        <TextCell r={r} c={COLS.miktar} value={p.stokMiktari} kind="qty" className={`pr-c-qty${p.stokMiktari != null && p.stokMiktari <= 0 ? ' is-zero' : ''}`} title="Stok miktarı" display={`Mik: ${p.stokMiktari}`} empty="Mik —" onCommit={(v) => up({ stok_miktari: v === '' ? null : parseFloat(v) })} />
      </td>

      <td className="pr-td-act">
        <div className={`pr-rowact${expanded ? ' is-open' : ''}`}>
          <button type="button" className={`pr-icobtn${expanded ? ' is-active' : ''}`} title="Birim ve fiyat satırları (Adet / Koli)" aria-label="Birim ve fiyat satırları" aria-expanded={expanded} onClick={() => setExpanded((e) => !e)}><I.layers size={17} /></button>
          <PopCell r={r} c={99} title="Bilgi" width={270} asButton display={<I.info size={17} />} className="pr-infobtn">
            {() => (
              <dl className="pr-dates is-pop">
                <div><dt>Eklenme</dt><dd>{fmtDateTime(p.createdAt) || '—'}</dd></div>
                <div><dt>Bilgi güncelleme</dt><dd>{fmtDateTime(p.lastInfoChange) || 'Değişmedi'}</dd></div>
                <div><dt>Fiyat güncelleme</dt><dd>{fmtDateTime(p.lastPriceChange) || 'Değişmedi'}</dd></div>
              </dl>
            )}
          </PopCell>
          <button type="button" className="pr-icobtn is-danger" title="Sil" aria-label="Ürünü sil" onClick={() => onDelete(p)}><I.trash size={17} /></button>
        </div>
      </td>
    </tr>
    {expanded && (
      <tr className="pr-exprow">
        <td colSpan={11}>
          <PriceRowEditor
            urunId={p.id}
            listId={defaultListId}
            rows={p.fiyatlar || []}
            paraBirimleri={paraBirimleri}
            onChanged={onPriceRowsChanged}
            onAskDelete={onAskDelete}
            notify={notify}
            protectLastRow
            title="Varsayılan birim ve fiyat satırları (tek satırda seçici çıkmaz, 2+ satırda müşteride seçici açılır)"
          />
        </td>
      </tr>
    )}
    </>
  );
}

export default memo(TableRow);
