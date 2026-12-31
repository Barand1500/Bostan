import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { I } from './icons';
import HelpSheet from './helpContent';
import { foldTr } from './helpers';

const MANAGE_ITEMS = [
  { type: 'categories', label: 'Kategoriler', hint: 'Grupla ve alt kategori ekle', icon: 'folder' },
  { type: 'units', label: 'Birim Tanımları', hint: 'Kg, adet, koli…', icon: 'ruler' },
  { type: 'markalar', label: 'Markalar', hint: 'Marka ve görselleri', icon: 'tag' },
  { type: 'kdv', label: 'KDV Oranları', hint: 'Vergi oranları', icon: 'percent' },
];

function EditMenu({ counts, onManage }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div className="pr-menu" ref={ref}>
      <button type="button" className={`adm-btn is-ghost pr-btn${open ? ' is-open' : ''}`} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <I.sliders size={18} /> <span>Düzenle</span> <I.chevDown size={16} className="pr-caret" />
      </button>
      {open && (
        <div className="pr-menu-pop" role="menu">
          <div className="pr-menu-cap">Tanımları Yönet</div>
          {MANAGE_ITEMS.map((m) => {
            const Ico = I[m.icon];
            return (
              <button key={m.type} type="button" role="menuitem" className="pr-menu-item" onClick={() => { setOpen(false); onManage(m.type); }}>
                <span className="pr-menu-ico"><Ico size={19} /></span>
                <span className="pr-menu-txt"><b>{m.label}</b><small>{m.hint}</small></span>
                <em>{counts[m.type]}</em>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CategoryFilter({ total, catIndex, catCounts, catFilter, onCat }) {
  const [pos, setPos] = useState(null);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const btnRef = useRef(null);
  const popRef = useRef(null);
  const searchRef = useRef(null);
  const listRef = useRef(null);
  const open = pos !== null;

  const activeCat = catFilter != null ? catIndex.byId.get(catFilter) : null;
  const activeCount = activeCat ? (catCounts.get(activeCat.id) || 0) : total;

  const list = useMemo(() => {
    const base = catIndex.flat.filter((c) => (catCounts.get(c.id) || 0) > 0);
    const s = foldTr(q.trim());
    if (!s) return base;
    return base.filter((c) => foldTr(c.path).includes(s));
  }, [catIndex, catCounts, q]);

  const rows = useMemo(() => {
    if (q.trim()) return list.map((c) => ({ id: c.id, label: c.path, count: catCounts.get(c.id) || 0, level: 0, title: c.path }));
    return [
      { id: null, label: 'Tüm Kategoriler', count: total, level: 0, title: 'Tüm Kategoriler' },
      ...list.map((c) => ({ id: c.id, label: c.name, count: catCounts.get(c.id) || 0, level: c.level, title: c.path })),
    ];
  }, [list, q, catCounts, total]);

  const safeActive = rows.length === 0 ? 0 : Math.min(active, rows.length - 1);

  const openPop = () => {
    const rect = btnRef.current.getBoundingClientRect();
    const w = Math.min(300, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - w - 12));
    const below = window.innerHeight - rect.bottom;
    setQ('');
    const idx = catFilter == null ? 0 : Math.max(0, list.findIndex((c) => c.id === catFilter) + 1);
    setActive(idx);
    setPos(below < 200 && rect.top > below
      ? { left, width: w, bottom: window.innerHeight - rect.top + 6, maxHeight: Math.min(340, rect.top - 16) }
      : { left, width: w, top: rect.bottom + 6, maxHeight: Math.min(340, Math.max(180, below - 16)) });
  };

  useEffect(() => {
    if (!open) return undefined;
    const openW = window.innerWidth;
    const t = requestAnimationFrame(() => searchRef.current?.focus());
    const away = (e) => { if (!popRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setPos(null); };
    const shut = () => {
      if (window.innerWidth !== openW) setPos(null);
      else if (btnRef.current) {
        const rect = btnRef.current.getBoundingClientRect();
        const w = Math.min(300, window.innerWidth - 24);
        const left = Math.max(12, Math.min(rect.left, window.innerWidth - w - 12));
        const below = window.innerHeight - rect.bottom;
        setPos(below < 200 && rect.top > below
          ? { left, width: w, bottom: window.innerHeight - rect.top + 6, maxHeight: Math.min(340, rect.top - 16) }
          : { left, width: w, top: rect.bottom + 6, maxHeight: Math.min(340, Math.max(180, below - 16)) });
      }
    };
    const shutScroll = (e) => {
      if (popRef.current?.contains(e.target) || popRef.current?.contains(document.activeElement)) return;
      setPos(null);
    };
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); setPos(null); requestAnimationFrame(() => btnRef.current?.focus()); } };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    window.addEventListener('resize', shut);
    window.addEventListener('scroll', shutScroll, true);
    return () => {
      cancelAnimationFrame(t);
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc, true);
      window.removeEventListener('resize', shut);
      window.removeEventListener('scroll', shutScroll, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }, [open, safeActive, rows.length]);

  const pick = (id) => {
    onCat(id);
    setPos(null);
    requestAnimationFrame(() => btnRef.current?.focus());
  };

  const onSearchKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(Math.max(0, rows.length - 1), a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (rows[safeActive]) pick(rows[safeActive].id); }
  };

  return (
    <div className="pr-catfilter">
      <button
        ref={btnRef}
        type="button"
        className={`pr-catbtn${activeCat ? ' is-on' : ''}${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={activeCat ? `Kategori: ${activeCat.name}` : 'Kategori Filtrele'}
        aria-label={activeCat ? `Kategori filtresi: ${activeCat.name}` : 'Kategori Filtrele'}
        onClick={() => (open ? setPos(null) : openPop())}
      >
        <I.filter size={16} />
        <span className="pr-catbtn-lbl">{activeCat ? activeCat.name : 'Kategori'}</span>
        <em>{activeCount}</em>
        {activeCat ? (
          <span
            role="button"
            tabIndex={-1}
            className="pr-catbtn-x"
            aria-label="Kategori filtresini temizle"
            onClick={(e) => { e.stopPropagation(); onCat(null); setPos(null); }}
          >
            <I.x size={13} stroke={2.4} />
          </span>
        ) : (
          <I.chevDown size={15} className="pr-caret" />
        )}
      </button>
      {open && createPortal(
        <div ref={popRef} className="pr-pop" style={pos}>
          <div className="pr-catpick-search">
            <I.search size={15} />
            <input ref={searchRef} value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onSearchKey} placeholder="Kategori ara…" aria-label="Kategori ara" />
            {q && (
              <button type="button" className="pr-search-x" style={{ width: 26, height: 26 }} onClick={() => { setQ(''); setActive(0); searchRef.current?.focus(); }} aria-label="Temizle">
                <I.x size={13} />
              </button>
            )}
          </div>
          <div ref={listRef} className="pr-optlist pr-catfilter-list" role="listbox" aria-label="Kategori filtresi">
            {rows.length === 0 && <div className="pr-optlist-empty">Sonuç yok</div>}
            {rows.map((row, i) => {
              const on = row.id == null ? catFilter == null : catFilter === row.id;
              return (
                <button
                  key={row.id == null ? '__all__' : row.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  className={`pr-opt pr-catfilter-item${i === safeActive ? ' is-active' : ''}${on ? ' is-on' : ''}`}
                  style={{ paddingLeft: 12 + row.level * 16 }}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(row.id)}
                  title={row.title}
                >
                  <span>{row.label}</span>
                  <span className="pr-opt-end">
                    <small>{row.count}</small>
                    {on && <I.check size={15} className="pr-opt-chk" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function BrandFilter({ total, markalar, brandCounts, brandFilter, onBrand }) {
  const [pos, setPos] = useState(null);
  const [q, setQ] = useState('');
  const btnRef = useRef(null);
  const popRef = useRef(null);
  const searchRef = useRef(null);
  const open = pos !== null;

  const activeBrand = brandFilter === '__none__'
    ? { id: '__none__', ad: 'Markasız' }
    : (brandFilter != null ? markalar.find((m) => m.id === brandFilter) : null);

  const rows = useMemo(() => {
    const base = markalar
      .filter((m) => (brandCounts.get(m.id) || 0) > 0)
      .map((m) => ({ id: m.id, label: m.ad || m.name || '', count: brandCounts.get(m.id) || 0 }))
      .sort((a, b) => a.label.localeCompare(b.label, 'tr'));
    const unbranded = brandCounts.get('__none__') || 0;
    if (unbranded > 0) base.push({ id: '__none__', label: 'Markasız', count: unbranded });
    const s = foldTr(q.trim());
    const filtered = s ? base.filter((b) => foldTr(b.label).includes(s)) : base;
    return s ? filtered : [{ id: null, label: 'Tüm Markalar', count: total }, ...filtered];
  }, [markalar, brandCounts, q, total]);

  const openPop = () => {
    const rect = btnRef.current.getBoundingClientRect();
    const w = Math.min(270, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - w - 12));
    const below = window.innerHeight - rect.bottom;
    setQ('');
    setPos(below < 200 && rect.top > below
      ? { left, width: w, bottom: window.innerHeight - rect.top + 6, maxHeight: Math.min(340, rect.top - 16) }
      : { left, width: w, top: rect.bottom + 6, maxHeight: Math.min(340, Math.max(180, below - 16)) });
  };

  useEffect(() => {
    if (!open) return undefined;
    const t = requestAnimationFrame(() => searchRef.current?.focus());
    const away = (e) => { if (!popRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setPos(null); };
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); setPos(null); } };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    return () => {
      cancelAnimationFrame(t);
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);

  if (!markalar.length) return null;

  return (
    <div className="pr-catfilter">
      <button
        ref={btnRef}
        type="button"
        className={`pr-catbtn${activeBrand ? ' is-on' : ''}${open ? ' is-open' : ''}`}
        onClick={() => (open ? setPos(null) : openPop())}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={activeBrand ? activeBrand.ad : 'Markaya göre süz'}
      >
        <I.tag size={16} />
        <span className="pr-catbtn-lbl">{activeBrand ? activeBrand.ad : 'Marka'}</span>
        {activeBrand ? (
          <span
            role="button"
            tabIndex={-1}
            className="pr-catbtn-x"
            aria-label="Marka filtresini temizle"
            onClick={(e) => { e.stopPropagation(); onBrand(null); setPos(null); }}
          >
            <I.x size={13} stroke={2.4} />
          </span>
        ) : (
          <I.chevDown size={15} className="pr-caret" />
        )}
      </button>
      {open && createPortal(
        <div ref={popRef} className="pr-pop" style={pos}>
          <div className="pr-catpick-search">
            <I.search size={15} />
            <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Marka ara…" aria-label="Marka ara" />
            {q && (
              <button type="button" className="pr-search-x" style={{ width: 26, height: 26 }} onClick={() => setQ('')} aria-label="Temizle">
                <I.x size={13} />
              </button>
            )}
          </div>
          <div className="pr-optlist pr-catfilter-list" role="listbox" aria-label="Marka filtresi">
            {rows.length === 0 && <div className="pr-optlist-empty">Sonuç yok</div>}
            {rows.map((row) => {
              const on = row.id == null ? brandFilter == null : brandFilter === row.id;
              return (
                <button
                  key={row.id == null ? '__all__' : row.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  className={`pr-opt pr-catfilter-item${on ? ' is-on' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => { onBrand(row.id); setPos(null); }}
                >
                  <span>{row.label}</span>
                  <span className="pr-opt-end">
                    <small>{row.count}</small>
                    {on && <I.check size={15} className="pr-opt-chk" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

export default function Toolbar({
  isMobile = false,
  total, outCount, search, onSearch, searchRef,
  priceLists, activeTab, onTab, onNewList,
  catIndex, catCounts, catFilter, onCat,
  markalar = [], brandCounts, brandFilter, onBrand,
  status, onStatus,
  counts, onAdd, onImport, onExport, onManage,
}) {
  const activeCat = catFilter != null ? catIndex.byId.get(catFilter) : null;
  const activeBrand = brandFilter === '__none__'
    ? { ad: 'Markasız' }
    : (brandFilter != null ? markalar.find((m) => m.id === brandFilter) : null);
  return (
    <header className="pr-top">
      <div className="pr-head">
        <div className="pr-title">
          <h1>Stok Listesi</h1>
          <p>
            <b>{total}</b> ürün
            {outCount > 0 && <> · <span className="is-out">{outCount} stokta yok</span></>}
          </p>
        </div>
        <div className="pr-actions">
          {isMobile && onAdd && (
            <button type="button" className="adm-btn pr-btn pr-btn-madd" onClick={onAdd}>
              <I.plus size={16} stroke={2.4} /> <span>Yeni Ürün</span>
            </button>
          )}
          <EditMenu counts={counts} onManage={onManage} />
          <button type="button" className="adm-btn is-ghost pr-btn pr-btn-excel" onClick={onImport} title="Excel'den Yükle">
            <I.upload size={17} /> <span>Excel&apos;den Yükle</span>
          </button>
          <button type="button" className="adm-btn is-ghost pr-btn pr-btn-excel" onClick={onExport} title="Excel'e Aktar">
            <I.download size={17} /> <span>Excel&apos;e Aktar</span>
          </button>
        </div>
        <HelpSheet isMobile={isMobile} />
      </div>

      <div className="pr-findrow">
        <div className="pr-searchrow">
          <label className="pr-search bx-search-notch">
            <span className="bx-fl-lbl">Ara</span>
            <I.search size={19} />
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Ürün, kod, barkod veya marka ara…"
              aria-label="Ürün ara"
            />
            {search ? (
              <button type="button" className="pr-search-x" onClick={() => { onSearch(''); searchRef.current?.focus(); }} aria-label="Aramayı temizle"><I.x size={16} /></button>
            ) : <kbd aria-hidden="true">/</kbd>}
          </label>

          <CategoryFilter total={total} catIndex={catIndex} catCounts={catCounts} catFilter={catFilter} onCat={onCat} />
          {brandCounts && onBrand && (
            <BrandFilter total={total} markalar={markalar} brandCounts={brandCounts} brandFilter={brandFilter} onBrand={onBrand} />
          )}
        </div>

        {(activeCat || activeBrand) && (
          <div className="pr-m-activecat">
            {activeCat && (
              <span className="pr-chip is-removable">
                {activeCat.name}
                <button type="button" onClick={() => onCat(null)} aria-label="Kategori filtresini temizle"><I.x size={12} stroke={2.4} /></button>
              </span>
            )}
            {activeBrand && onBrand && (
              <span className="pr-chip is-removable">
                {activeBrand.ad}
                <button type="button" onClick={() => onBrand(null)} aria-label="Marka filtresini temizle"><I.x size={12} stroke={2.4} /></button>
              </span>
            )}
          </div>
        )}

        <div className="pr-seg" role="group" aria-label="Stok Durumu">
          <button type="button" className={status === 'all' ? 'is-on' : ''} onClick={() => onStatus('all')}>Tümü</button>
          <button type="button" className={status === 'in' ? 'is-on' : ''} onClick={() => onStatus('in')}>Stokta Var</button>
          <button type="button" className={status === 'out' ? 'is-on' : ''} onClick={() => onStatus('out')}>Stokta Yok</button>
        </div>

        {status === 'zero' && (
          <span className="pr-chip is-removable" style={{ height: 36, padding: '0 8px 0 13px', fontSize: 13 }}>
            Fiyatsız ürünler
            <button type="button" onClick={() => onStatus('all')} aria-label="Fiyatsız filtresini temizle"><I.x size={13} stroke={2.4} /></button>
          </span>
        )}

        <div className="pr-tabs" role="tablist" aria-label="Fiyat Listeleri">
          <button type="button" role="tab" aria-selected={activeTab === 'standart'} className={activeTab === 'standart' ? 'is-on' : ''} onClick={() => onTab('standart')}>Varsayılan</button>
          {priceLists.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} className={activeTab === t.id ? 'is-on' : ''} onClick={() => onTab(t.id)}>{t.ad}</button>
          ))}
          <button type="button" className="pr-tabs-add" onClick={onNewList} title="Yeni Fiyat Listesi" aria-label="Yeni Fiyat Listesi"><I.plus size={17} stroke={2.2} /></button>
        </div>
      </div>
    </header>
  );
}
