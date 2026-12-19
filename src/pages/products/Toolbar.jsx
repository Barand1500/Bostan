import { useEffect, useRef, useState } from 'react';
import SectionHelpButton from '../../components/SectionHelpButton';
import { I } from './icons';
import { SectionHelp } from './helpContent';

const MANAGE_ITEMS = [
  { type: 'categories', label: 'Kategoriler', hint: 'Grupla ve alt kategori ekle', icon: 'folder' },
  { type: 'units', label: 'Birimler', hint: 'Kg, adet, koli…', icon: 'ruler' },
  { type: 'markalar', label: 'Markalar', hint: 'Marka ve görselleri', icon: 'tag' },
  { type: 'kdv', label: 'KDV oranları', hint: 'Vergi oranları', icon: 'percent' },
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
          <div className="pr-menu-cap">Tanımları yönet</div>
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

export default function Toolbar({
  total, outCount, search, onSearch, searchRef,
  priceLists, activeTab, onTab, onNewList,
  topChips, subChips, catFilter, onCat,
  status, onStatus,
  counts, onAdd, onImport, onManage,
}) {
  return (
    <header className="pr-top">
      <div className="pr-head">
        <div className="pr-title">
          <h1>Stok Listesi</h1>
          <p>
            <b>{total}</b> ürün
            {outCount > 0 && <> · <span className="is-out">{outCount} stokta yok</span></>}
          </p>
          <SectionHelpButton title="Stok Listesi" content={<SectionHelp />} />
        </div>
        <div className="pr-actions">
          <EditMenu counts={counts} onManage={onManage} />
          <button type="button" className="adm-btn is-ghost pr-btn" onClick={onImport}>
            <I.upload size={18} /> <span>Excel&apos;den yükle</span>
          </button>
          <button type="button" className="adm-btn pr-btn pr-btn-main" onClick={onAdd}>
            <I.plus size={19} stroke={2.2} /> <span>Yeni ürün</span>
          </button>
        </div>
      </div>

      <div className="pr-findrow">
        <label className="pr-search">
          <I.search size={21} />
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

        <div className="pr-tabs" role="tablist" aria-label="Fiyat listeleri">
          <button type="button" role="tab" aria-selected={activeTab === 'standart'} className={activeTab === 'standart' ? 'is-on' : ''} onClick={() => onTab('standart')}>Varsayılan</button>
          {priceLists.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} className={activeTab === t.id ? 'is-on' : ''} onClick={() => onTab(t.id)}>{t.ad}</button>
          ))}
          <button type="button" className="pr-tabs-add" onClick={onNewList} title="Yeni fiyat listesi" aria-label="Yeni fiyat listesi"><I.plus size={17} stroke={2.2} /></button>
        </div>
      </div>

      <div className="pr-filters">
        <div className="pr-chips" role="group" aria-label="Kategori filtresi">
          <button type="button" className={`pr-fchip${catFilter == null ? ' is-on' : ''}`} onClick={() => onCat(null)}>Tümü <em>{total}</em></button>
          {topChips.map((c) => (
            <button key={c.id} type="button" className={`pr-fchip${c.active ? ' is-on' : ''}`} onClick={() => onCat(c.active && catFilter === c.id ? null : c.id)}>{c.name} <em>{c.count}</em></button>
          ))}
        </div>
        <div className="pr-seg" role="group" aria-label="Stok durumu">
          <button type="button" className={status === 'all' ? 'is-on' : ''} onClick={() => onStatus('all')}>Tümü</button>
          <button type="button" className={status === 'in' ? 'is-on' : ''} onClick={() => onStatus('in')}>Stokta var</button>
          <button type="button" className={status === 'out' ? 'is-on' : ''} onClick={() => onStatus('out')}>Stokta yok</button>
        </div>
      </div>
      {subChips.length > 0 && (
        <div className="pr-chips is-sub" role="group" aria-label="Alt kategori filtresi">
          {subChips.map((c) => (
            <button key={c.id} type="button" className={`pr-fchip is-small${c.active ? ' is-on' : ''}`} onClick={() => onCat(c.active ? c.parentId : c.id)}>{c.name} <em>{c.count}</em></button>
          ))}
        </div>
      )}
    </header>
  );
}
