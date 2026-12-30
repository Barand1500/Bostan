import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EXPORT_COLUMNS,
  EXPORT_PRESETS,
  exportProductsToExcel,
} from '../../utils/excelExport';
import { foldTr } from './helpers';
import Layer from './Layer';
import { I } from './icons';

const DEFAULT_CUSTOM_COLS = EXPORT_COLUMNS.filter((c) => c.defaultOn).map((c) => c.key);
const VALID_COL_KEYS = new Set(EXPORT_COLUMNS.map((c) => c.key));
const PREFS_STORAGE_KEY = 'bostan_excel_export_prefs_v1';

function readExportPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeExportPrefs(prefs) {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // localStorage erişilemez/dolu olabilir
  }
}

// Aranabilir çoklu seçim açılır listesi (Marka / Kategori için)
function MultiPick({ label, placeholder, items, selectedIds, onToggle, onClear, disabled }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const wrapRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const t = requestAnimationFrame(() => inputRef.current?.focus());
    const away = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    return () => {
      cancelAnimationFrame(t);
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const s = foldTr(q.trim());
    if (!s) return items;
    return items.filter((it) => foldTr(it.searchText || it.label).includes(s));
  }, [items, q]);

  const count = selectedIds.size;

  return (
    <div className="pr-ex-mp" ref={wrapRef}>
      <button
        type="button"
        className={`pr-ex-mp-btn${count > 0 ? ' is-on' : ''}${open ? ' is-open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        aria-expanded={open}
      >
        <span className="pr-ex-mp-lbl">
          {count === 0 ? label : `${label} (${count})`}
        </span>
        {count > 0 ? (
          <span
            role="button"
            tabIndex={-1}
            className="pr-ex-mp-x"
            aria-label={`${label} seçimini temizle`}
            onClick={(e) => { e.stopPropagation(); onClear(); }}
          >
            <I.x size={12} stroke={2.4} />
          </span>
        ) : (
          <I.chevDown size={15} className="pr-caret" />
        )}
      </button>

      {open && (
        <div className="pr-ex-mp-pop">
          <div className="pr-ex-mp-search">
            <I.search size={14} />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={placeholder}
              aria-label={placeholder}
            />
            {q && (
              <button type="button" className="pr-search-x" style={{ width: 24, height: 24 }} onClick={() => setQ('')} aria-label="Temizle">
                <I.x size={12} />
              </button>
            )}
          </div>
          <div className="pr-ex-mp-list">
            {filtered.length === 0 && <div className="pr-optlist-empty">Sonuç yok</div>}
            {filtered.map((it) => {
              const checked = selectedIds.has(it.id);
              return (
                <button
                  key={it.id}
                  type="button"
                  className={`pr-ex-mp-item${checked ? ' is-on' : ''}`}
                  style={it.level ? { paddingLeft: 12 + it.level * 14 } : undefined}
                  onClick={() => onToggle(it.id)}
                  title={it.title || it.label}
                >
                  <span className={`pr-ex-chk${checked ? ' is-on' : ''}`}>
                    {checked && <I.check size={12} stroke={2.8} />}
                  </span>
                  <span className="pr-ex-mp-name">{it.label}</span>
                  <em>{it.count}</em>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ExcelExportModal({
  allProducts,
  catIndex,
  markalar = [],
  priceLists,
  activeTab,
  activePriceMap,
  onClose,
  notify,
}) {
  const initialPrefs = useMemo(() => readExportPrefs(), []);

  // Mod: 'roundtrip' (Geri Yüklemeye Uygun) | 'custom' (Özel Liste)
  const [mode, setMode] = useState(() => (initialPrefs?.mode === 'custom' ? 'custom' : 'roundtrip'));
  const [selectedList, setSelectedList] = useState(activeTab || 'standart');
  const [fallbackToDefault, setFallbackToDefault] = useState(() => (
    typeof initialPrefs?.fallbackToDefault === 'boolean' ? initialPrefs.fallbackToDefault : true
  ));

  // Özel Liste: görüntüleme filtreleri + bağımsız kalıcı seçim seti (selectedIds)
  const [brandIds, setBrandIds] = useState(() => new Set());
  const [catIds, setCatIds] = useState(() => new Set());
  const [stockFilter, setStockFilter] = useState('all'); // all | in | out
  const [prodQuery, setProdQuery] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [visibleLimit, setVisibleLimit] = useState(100);

  // Özel Liste: Sütunlar ve ek seçenekler (tarayıcıda kalıcı)
  const [selectedCols, setSelectedCols] = useState(() => {
    if (Array.isArray(initialPrefs?.selectedCols)) {
      const valid = initialPrefs.selectedCols.filter((k) => VALID_COL_KEYS.has(k));
      return new Set(valid);
    }
    return new Set(DEFAULT_CUSTOM_COLS);
  });
  const [includeAllVariants, setIncludeAllVariants] = useState(() => (
    typeof initialPrefs?.includeAllVariants === 'boolean' ? initialPrefs.includeAllVariants : true
  ));
  const [skipZeroPrice, setSkipZeroPrice] = useState(() => (
    typeof initialPrefs?.skipZeroPrice === 'boolean' ? initialPrefs.skipZeroPrice : false
  ));

  useEffect(() => {
    writeExportPrefs({
      mode,
      selectedCols: EXPORT_COLUMNS.filter((c) => selectedCols.has(c.key)).map((c) => c.key),
      includeAllVariants,
      skipZeroPrice,
      fallbackToDefault,
    });
  }, [mode, selectedCols, includeAllVariants, skipZeroPrice, fallbackToDefault]);

  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState('');

  // Marka listesi + ürün sayıları
  const brandOptions = useMemo(() => {
    const counts = new Map();
    let unbranded = 0;
    allProducts.forEach((p) => {
      if (p.markaId != null) counts.set(p.markaId, (counts.get(p.markaId) || 0) + 1);
      else unbranded++;
    });
    const list = markalar
      .filter((m) => (counts.get(m.id) || 0) > 0)
      .map((m) => ({
        id: m.id,
        label: m.ad || m.marka_adi || m.name || '',
        count: counts.get(m.id) || 0,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'tr'));
    if (unbranded > 0) {
      list.push({ id: '__none__', label: 'Markasız', count: unbranded });
    }
    return list;
  }, [allProducts, markalar]);

  // Kategori listesi + ürün sayıları (üst kategoriler altları da sayar)
  const catOptions = useMemo(() => {
    const counts = new Map();
    allProducts.forEach((p) => {
      const seen = new Set();
      (p.categoryIds || []).forEach((cid) => {
        let cur = catIndex.byId.get(cid);
        let guard = 0;
        while (cur && !seen.has(cur.id) && guard++ < 9) {
          seen.add(cur.id);
          cur = cur.parentId ? catIndex.byId.get(cur.parentId) : null;
        }
      });
      seen.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
    });
    return catIndex.flat
      .filter((c) => (counts.get(c.id) || 0) > 0)
      .map((c) => ({
        id: c.id,
        label: c.name,
        searchText: c.path,
        title: c.path,
        level: c.level,
        count: counts.get(c.id) || 0,
      }));
  }, [allProducts, catIndex]);

  // Marka + Kategori + Stok filtresine uyan ürünler (arama boşken listelenir)
  const filteredPool = useMemo(() => {
    let expandedCats = null;
    if (catIds.size > 0) {
      expandedCats = new Set();
      catIds.forEach((cid) => {
        catIndex.descendants(cid).forEach((d) => expandedCats.add(d));
      });
    }
    return allProducts.filter((p) => {
      if (stockFilter === 'in' && !p.inStock) return false;
      if (stockFilter === 'out' && p.inStock) return false;
      if (brandIds.size > 0) {
        const key = p.markaId != null ? p.markaId : '__none__';
        if (!brandIds.has(key)) return false;
      }
      if (expandedCats && !(p.categoryIds || []).some((id) => expandedCats.has(id))) {
        return false;
      }
      return true;
    });
  }, [allProducts, brandIds, catIds, stockFilter, catIndex]);

  // Özel Liste'de fiilen seçili olan tüm ürünler (marka/kategori filtresinden bağımsız korunur)
  const customSelectedProducts = useMemo(() => {
    if (selectedIds.size === 0) return [];
    return allProducts.filter((p) => selectedIds.has(p.id));
  }, [allProducts, selectedIds]);

  const queryTrimmed = prodQuery.trim();
  const isGlobalSearching = queryTrimmed.length > 0 && !onlySelected;

  // Listede gösterilen ürünler:
  // - "Seçililer" açıksa: tüm seçili ürünler (+ arama varsa içinde süz)
  // - Arama yazılıysa: GENEL ARAMA (marka/kategori filtresinden bağımsız tüm ürünlerde arar)
  // - Arama boşsa: Marka / Kategori / Stok filtresine uyan ürünler
  const visiblePool = useMemo(() => {
    const s = foldTr(queryTrimmed);
    const matchQuery = (p) => {
      if (!s) return true;
      return foldTr(p.name).includes(s)
        || foldTr(p.stokKodu).includes(s)
        || foldTr(p.barkod).includes(s)
        || (Array.isArray(p.allBarcodes) && p.allBarcodes.some((b) => foldTr(b).includes(s)))
        || foldTr(p.markaAd).includes(s);
    };

    if (onlySelected) {
      return customSelectedProducts.filter(matchQuery);
    }
    if (s) {
      return allProducts.filter(matchQuery);
    }
    if (selectedIds.size > 0 && filteredPool.length < allProducts.length) {
      const inFiltered = new Set(filteredPool.map((p) => p.id));
      const extras = customSelectedProducts.filter((p) => !inFiltered.has(p.id));
      if (extras.length > 0) return [...filteredPool, ...extras];
    }
    return filteredPool;
  }, [allProducts, filteredPool, customSelectedProducts, selectedIds, queryTrimmed, onlySelected]);

  const toggleBrand = (id) => {
    setBrandIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setOnlySelected(false);
    setVisibleLimit(100);
  };

  const toggleCat = (id) => {
    setCatIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setOnlySelected(false);
    setVisibleLimit(100);
  };

  const toggleProduct = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      visiblePool.forEach((p) => next.add(p.id));
      return next;
    });
  };

  const clearVisibleSelection = () => {
    if (onlySelected) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      visiblePool.forEach((p) => next.delete(p.id));
      return next;
    });
  };

  const toggleCol = (key) => {
    setSelectedCols((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const applyPreset = (presetKey) => {
    const preset = EXPORT_PRESETS[presetKey];
    if (preset) setSelectedCols(new Set(preset.keys));
  };

  const targetProducts = mode === 'custom' ? customSelectedProducts : allProducts;
  const isCustomList = selectedList !== 'standart';
  const activeListObj = isCustomList ? priceLists.find((l) => l.id === selectedList) : null;
  const listName = activeListObj ? activeListObj.ad : 'Varsayılan';
  const orderedSelectedCols = EXPORT_COLUMNS.filter((c) => selectedCols.has(c.key)).map((c) => c.key);
  const visibleSelectedCount = useMemo(
    () => visiblePool.reduce((acc, p) => acc + (selectedIds.has(p.id) ? 1 : 0), 0),
    [visiblePool, selectedIds]
  );

  const close = () => { if (!busy) onClose(); };

  const handleExport = async () => {
    if (targetProducts.length === 0) {
      setError('Dışa aktarılacak en az 1 ürün seçmelisiniz.');
      return;
    }
    if (mode === 'custom' && orderedSelectedCols.length === 0) {
      setError('En az 1 sütun seçmelisiniz.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      let customPriceMap = null;
      if (isCustomList) {
        if (selectedList === activeTab && activePriceMap) {
          customPriceMap = activePriceMap;
        } else {
          const res = await fetch(`/api/fiyatlar/liste?fiyat_tanimi_id=${selectedList}`);
          if (!res.ok) throw new Error('Seçili fiyat listesi yüklenemedi.');
          const rows = await res.json();
          customPriceMap = {};
          if (Array.isArray(rows)) {
            rows.forEach((f) => {
              (customPriceMap[f.urun_id] ||= []).push(f);
            });
          }
        }
      }

      const { exportedRows, embeddedImages } = await exportProductsToExcel({
        products: targetProducts,
        catIndex,
        customPriceMap,
        fallbackToDefault,
        mode,
        columnKeys: orderedSelectedCols,
        includeAllVariants,
        skipZeroPrice,
        listName,
        isFiltered: mode === 'custom' && targetProducts.length < allProducts.length,
        onProgress: (p) => {
          if (p.phase === 'images') setProgressText(`Görseller hazırlanıyor… (${p.done}/${p.total})`);
          else if (p.phase === 'build') setProgressText('Excel oluşturuluyor…');
        },
      });

      if (exportedRows === 0) {
        setError('Seçilen filtrelere uygun dışa aktarılacak satır bulunamadı.');
        setBusy(false);
        setProgressText('');
        return;
      }

      notify?.(
        embeddedImages > 0
          ? `${exportedRows} satır (${embeddedImages} görsel) Excel olarak indirildi.`
          : `${exportedRows} satır Excel olarak indirildi.`
      );
      onClose();
    } catch (err) {
      setError(err?.message || 'Excel dosyası oluşturulamadı.');
    } finally {
      setBusy(false);
      setProgressText('');
    }
  };

  const selectedBrandTags = brandOptions.filter((b) => brandIds.has(b.id));
  const selectedCatTags = catOptions.filter((c) => catIds.has(c.id));
  const hasCustomFilters = brandIds.size > 0 || catIds.size > 0 || stockFilter !== 'all';

  return (
    <Layer onClose={close}>
      <div className={`adm-sheet pr-sheet ${mode === 'custom' ? 'is-wide' : 'is-med'}`} role="dialog" aria-modal="true" aria-label="Excel'e Aktar">
        <div className="adm-grip" />
        <div className="adm-sheet-head">
          <span className="pr-sheet-ico"><I.download size={22} /></span>
          <div>
            <h2>Excel&apos;e Aktar</h2>
            <p>Ürün ve fiyat listesini .xlsx olarak indir</p>
          </div>
          <button type="button" className="adm-x" onClick={close} aria-label="Kapat" disabled={busy}><I.x size={18} /></button>
        </div>

        <div className="adm-sheet-body pr-ex-body">
          <div className="pr-ex-sec">
            <span className="pr-ex-lbl">Aktarım Tipi</span>
            <div className="pr-ex-cards">
              <button
                type="button"
                className={`pr-ex-card${mode === 'roundtrip' ? ' is-on' : ''}`}
                onClick={() => { setMode('roundtrip'); setError(''); }}
                disabled={busy}
              >
                <span className="pr-ex-card-top">
                  <b>Geri Yüklemeye Uygun</b>
                  <span className="pr-ex-badge">Önerilen</span>
                </span>
                <small>Tüm ürünler, birimler ve görseller · Excel&apos;den Yükle ile uyumlu</small>
              </button>
              <button
                type="button"
                className={`pr-ex-card${mode === 'custom' ? ' is-on' : ''}`}
                onClick={() => { setMode('custom'); setError(''); }}
                disabled={busy}
              >
                <span className="pr-ex-card-top">
                  <b>Özel Liste</b>
                </span>
                <small>Marka, kategori, tek tek ürün ve sütunları kendin seç</small>
              </button>
            </div>
          </div>

          {mode === 'roundtrip' ? (
            priceLists.length > 0 && (
              <div className="pr-ex-sec">
                <span className="pr-ex-lbl">Fiyat Listesi</span>
                <div className="pr-ex-pills" role="radiogroup" aria-label="Fiyat Listesi">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selectedList === 'standart'}
                    className={`pr-ex-pill${selectedList === 'standart' ? ' is-on' : ''}`}
                    onClick={() => setSelectedList('standart')}
                    disabled={busy}
                  >
                    Varsayılan
                  </button>
                  {priceLists.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      role="radio"
                      aria-checked={selectedList === l.id}
                      className={`pr-ex-pill${selectedList === l.id ? ' is-on' : ''}`}
                      onClick={() => setSelectedList(l.id)}
                      disabled={busy}
                    >
                      {l.ad}
                    </button>
                  ))}
                </div>
                {isCustomList && (
                  <label className="pr-check-opt pr-ex-fallback">
                    <input
                      type="checkbox"
                      checked={fallbackToDefault}
                      onChange={(e) => setFallbackToDefault(e.target.checked)}
                      disabled={busy}
                    />
                    <span className="pr-check" />
                    <em>Özel fiyatı olmayan ürünlerde varsayılan fiyatı kullan</em>
                  </label>
                )}
              </div>
            )
          ) : (
            <div className="pr-ex-builder">
              {/* SOL: Marka / Kategori / Ürün Seçimi */}
              <div className="pr-ex-pane">
                <div className="pr-ex-pane-head">
                  <span className="pr-ex-lbl">Ürünleri Seç</span>
                  <span className="pr-ex-count">
                    <b>{customSelectedProducts.length}</b> seçili · {visiblePool.length} gösteriliyor
                  </span>
                </div>

                <div className="pr-ex-filters">
                  <MultiPick
                    label="Marka"
                    placeholder="Marka ara…"
                    items={brandOptions}
                    selectedIds={brandIds}
                    onToggle={toggleBrand}
                    onClear={() => setBrandIds(new Set())}
                    disabled={busy}
                  />
                  <MultiPick
                    label="Kategori"
                    placeholder="Kategori ara…"
                    items={catOptions}
                    selectedIds={catIds}
                    onToggle={toggleCat}
                    onClear={() => setCatIds(new Set())}
                    disabled={busy}
                  />
                  <div className="pr-seg is-sm pr-ex-stockseg" role="group" aria-label="Stok Durumu">
                    <button type="button" className={stockFilter === 'all' ? 'is-on' : ''} onClick={() => { setStockFilter('all'); setOnlySelected(false); }} disabled={busy}>Tümü</button>
                    <button type="button" className={stockFilter === 'in' ? 'is-on' : ''} onClick={() => { setStockFilter('in'); setOnlySelected(false); }} disabled={busy}>Var</button>
                    <button type="button" className={stockFilter === 'out' ? 'is-on' : ''} onClick={() => { setStockFilter('out'); setOnlySelected(false); }} disabled={busy}>Yok</button>
                  </div>
                </div>

                {hasCustomFilters && (
                  <div className="pr-ex-tags">
                    {selectedBrandTags.map((b) => (
                      <span key={`b-${b.id}`} className="pr-ex-tag">
                        {b.label}
                        <button type="button" onClick={() => toggleBrand(b.id)} aria-label={`${b.label} kaldır`}><I.x size={11} stroke={2.5} /></button>
                      </span>
                    ))}
                    {selectedCatTags.map((c) => (
                      <span key={`c-${c.id}`} className="pr-ex-tag is-cat">
                        {c.label}
                        <button type="button" onClick={() => toggleCat(c.id)} aria-label={`${c.label} kaldır`}><I.x size={11} stroke={2.5} /></button>
                      </span>
                    ))}
                    {(brandIds.size > 0 || catIds.size > 0) && (
                      <button
                        type="button"
                        className="pr-ex-clear"
                        onClick={() => { setBrandIds(new Set()); setCatIds(new Set()); setStockFilter('all'); }}
                      >
                        Filtreleri Temizle
                      </button>
                    )}
                  </div>
                )}

                <div className="pr-ex-prodbar">
                  <div className="pr-ex-prodsearch">
                    <I.search size={15} />
                    <input
                      value={prodQuery}
                      onChange={(e) => { setProdQuery(e.target.value); setVisibleLimit(100); }}
                      placeholder="Tüm ürünlerde ad, marka, kod veya barkod ara…"
                      aria-label="Ürün ara"
                      disabled={busy}
                    />
                    {prodQuery && (
                      <button type="button" className="pr-search-x" style={{ width: 24, height: 24 }} onClick={() => setProdQuery('')} aria-label="Temizle">
                        <I.x size={12} />
                      </button>
                    )}
                  </div>
                  <div className="pr-ex-prodacts">
                    <button type="button" className="pr-ex-mini" onClick={selectAllVisible} disabled={busy || visiblePool.length === 0}>
                      Tümünü Seç
                    </button>
                    <button
                      type="button"
                      className="pr-ex-mini"
                      onClick={clearVisibleSelection}
                      disabled={busy || (onlySelected ? customSelectedProducts.length === 0 : visibleSelectedCount === 0)}
                    >
                      Seçimi Kaldır
                    </button>
                    <button
                      type="button"
                      className={`pr-ex-mini${onlySelected ? ' is-on' : ''}`}
                      onClick={() => { setOnlySelected((v) => !v); setVisibleLimit(100); }}
                      disabled={busy}
                    >
                      Seçililer ({customSelectedProducts.length})
                    </button>
                    {isGlobalSearching && hasCustomFilters && (
                      <span className="pr-ex-searchhint">Tüm ürünlerde aranıyor</span>
                    )}
                  </div>
                </div>

                <div className="pr-ex-prodlist" role="list" aria-label="Aktarılacak ürünler">
                  {visiblePool.length === 0 ? (
                    <div className="pr-ex-empty">
                      {onlySelected
                        ? 'Henüz ürün seçmediniz. Yukarıdan marka/kategori seçip veya arama yaparak ürün ekleyebilirsiniz.'
                        : 'Bu filtrelere uyan ürün bulunamadı.'}
                    </div>
                  ) : (
                    <>
                      {visiblePool.slice(0, visibleLimit).map((p) => {
                        const checked = selectedIds.has(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            role="listitem"
                            className={`pr-ex-prodrow${checked ? ' is-on' : ''}`}
                            onClick={() => toggleProduct(p.id)}
                            disabled={busy}
                          >
                            <span className={`pr-ex-chk${checked ? ' is-on' : ''}`}>
                              {checked && <I.check size={12} stroke={2.8} />}
                            </span>
                            <span className="pr-ex-prodtxt">
                              <b>{p.name}</b>
                              <small>
                                {[p.stokKodu, p.markaAd, p.unit].filter(Boolean).join(' · ') || '—'}
                              </small>
                            </span>
                            <span className={p.inStock ? 'pr-tag is-ok' : 'pr-tag is-bad'}>
                              {p.inStock ? 'Var' : 'Yok'}
                            </span>
                          </button>
                        );
                      })}
                      {visiblePool.length > visibleLimit && (
                        <button
                          type="button"
                          className="pr-ex-more"
                          onClick={() => setVisibleLimit((n) => n + 100)}
                        >
                          Daha Fazla Göster ({visiblePool.length - visibleLimit} ürün daha)
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* SAĞ: Sütunlar, Fiyat Listesi ve Seçenekler */}
              <div className="pr-ex-pane">
                {priceLists.length > 0 && (
                  <div className="pr-ex-sec">
                    <span className="pr-ex-lbl">Fiyat Listesi</span>
                    <div className="pr-ex-pills" role="radiogroup" aria-label="Fiyat Listesi">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={selectedList === 'standart'}
                        className={`pr-ex-pill${selectedList === 'standart' ? ' is-on' : ''}`}
                        onClick={() => setSelectedList('standart')}
                        disabled={busy}
                      >
                        Varsayılan
                      </button>
                      {priceLists.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          role="radio"
                          aria-checked={selectedList === l.id}
                          className={`pr-ex-pill${selectedList === l.id ? ' is-on' : ''}`}
                          onClick={() => setSelectedList(l.id)}
                          disabled={busy}
                        >
                          {l.ad}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pr-ex-sec">
                  <div className="pr-ex-pane-head">
                    <span className="pr-ex-lbl">Excel Sütunları</span>
                    <span className="pr-ex-count"><b>{orderedSelectedCols.length}</b> / {EXPORT_COLUMNS.length}</span>
                  </div>
                  <div className="pr-ex-presets">
                    {Object.entries(EXPORT_PRESETS).map(([key, p]) => (
                      <button
                        key={key}
                        type="button"
                        className="pr-ex-mini"
                        onClick={() => applyPreset(key)}
                        disabled={busy}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="pr-ex-cols">
                    {EXPORT_COLUMNS.map((c) => {
                      const on = selectedCols.has(c.key);
                      return (
                        <button
                          key={c.key}
                          type="button"
                          className={`pr-ex-colchip${on ? ' is-on' : ''}`}
                          onClick={() => toggleCol(c.key)}
                          disabled={busy}
                          aria-pressed={on}
                        >
                          <span className={`pr-ex-chk is-sm${on ? ' is-on' : ''}`}>
                            {on && <I.check size={11} stroke={2.8} />}
                          </span>
                          <span>{c.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pr-ex-sec">
                  <span className="pr-ex-lbl">Seçenekler</span>
                  <div className="pr-ex-optbox">
                    <label className="pr-check-opt">
                      <input
                        type="checkbox"
                        checked={includeAllVariants}
                        onChange={(e) => setIncludeAllVariants(e.target.checked)}
                        disabled={busy}
                      />
                      <span className="pr-check" />
                      <em>Her birim/fiyat ayrı satır olsun (Adet + Koli)</em>
                    </label>
                    <label className="pr-check-opt">
                      <input
                        type="checkbox"
                        checked={skipZeroPrice}
                        onChange={(e) => setSkipZeroPrice(e.target.checked)}
                        disabled={busy}
                      />
                      <span className="pr-check" />
                      <em>Fiyatı 0 olanları hariç tut</em>
                    </label>
                    {isCustomList && (
                      <label className="pr-check-opt">
                        <input
                          type="checkbox"
                          checked={fallbackToDefault}
                          onChange={(e) => setFallbackToDefault(e.target.checked)}
                          disabled={busy}
                        />
                        <span className="pr-check" />
                        <em>Özel fiyatı olmayan ürünlerde varsayılan fiyatı kullan</em>
                      </label>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {error && <div className="adm-note is-err" role="alert"><I.alert size={18} />{error}</div>}

          <div className="adm-row pr-xl-foot">
            <button type="button" className="adm-btn is-ghost" onClick={close} disabled={busy}>Vazgeç</button>
            <button
              type="button"
              className="adm-btn pr-grow pr-ex-dl-btn"
              onClick={handleExport}
              disabled={busy || targetProducts.length === 0 || (mode === 'custom' && orderedSelectedCols.length === 0)}
            >
              <I.download size={17} />
              <span>
                {busy ? (
                  progressText || 'Hazırlanıyor…'
                ) : (
                  <>
                    Excel İndir ({targetProducts.length} Ürün
                    {mode === 'custom' && <span className="pr-ex-dl-cols"> · {orderedSelectedCols.length} Sütun</span>})
                  </>
                )}
              </span>
            </button>
          </div>
        </div>
      </div>
    </Layer>
  );
}
