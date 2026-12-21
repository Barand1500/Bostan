import { useMemo, useState } from 'react';
import CatCreateRow from './CatCreateRow';
import { useCatCreate } from './hooks';
import { I } from './icons';
import { foldTr } from './helpers';

// Çoklu kategori seçici: seçilenler çip olarak, altında aranabilir ağaç listesi
export default function CategoryPicker({ value, onChange, catIndex, startOpen = false }) {
  const [open, setOpen] = useState(startOpen);
  const [q, setQ] = useState('');

  const list = useMemo(() => {
    const s = foldTr(q.trim());
    if (!s) return catIndex.flat;
    return catIndex.flat.filter((c) => foldTr(c.path).includes(s));
  }, [q, catIndex]);

  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const cc = useCatCreate(q, catIndex.flat, (id) => { onChange(value.includes(id) ? value : [...value, id]); setQ(''); });
  const onSearchKey = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (list.length === 0) cc.create(); else if (q.trim()) toggle(list[0].id);
  };

  return (
    <div className="pr-catpick">
      <div className={`pr-catpick-sel${startOpen && value.length === 0 ? ' is-none' : ''}`}>
        {value.map((id) => {
          const c = catIndex.byId.get(id);
          return c ? (
            <span key={id} className="pr-chip is-removable" title={catIndex.pathOf(c)}>
              {c.name}
              <button type="button" onClick={() => toggle(id)} aria-label={`${c.name} kategorisini kaldır`}><I.x size={12} stroke={2.4} /></button>
            </span>
          ) : null;
        })}
        {!startOpen && (
          <button type="button" className={`pr-chip is-add${open ? ' is-open' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <I.plus size={14} stroke={2.4} /> {value.length ? 'Ekle' : 'Kategori Seç'}
          </button>
        )}
      </div>
      {open && (
        <div className="pr-catpick-panel">
          <div className="pr-catpick-search">
            <I.search size={16} />
            <input autoFocus={startOpen} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onSearchKey} placeholder="Kategori ara veya yeni yaz…" aria-label="Kategori ara" />
          </div>
          <div className="pr-catpick-list" role="listbox" aria-multiselectable="true">
            {list.length === 0 && !cc.canCreate && <div className="pr-catpick-empty">Sonuç yok</div>}
            {list.map((c) => {
              const on = value.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  className={`pr-catpick-item${on ? ' is-on' : ''}`}
                  style={{ paddingLeft: q ? 12 : 12 + c.level * 18 }}
                  onClick={() => toggle(c.id)}
                >
                  <span className="pr-check">{on && <I.check size={13} stroke={3} />}</span>
                  <span className="pr-catpick-name">{q ? c.path : c.name}</span>
                </button>
              );
            })}
            {cc.canCreate && <CatCreateRow {...cc} />}
          </div>
        </div>
      )}
    </div>
  );
}
