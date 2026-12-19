import { useMemo, useState } from 'react';
import { I } from './icons';
import { lower } from './helpers';

// Çoklu kategori seçici: seçilenler çip olarak, altında aranabilir ağaç listesi
export default function CategoryPicker({ value, onChange, catIndex, startOpen = false }) {
  const [open, setOpen] = useState(startOpen);
  const [q, setQ] = useState('');

  const list = useMemo(() => {
    const s = lower(q.trim());
    if (!s) return catIndex.flat;
    return catIndex.flat.filter((c) => lower(c.path).includes(s));
  }, [q, catIndex]);

  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <div className="pr-catpick">
      <div className="pr-catpick-sel">
        {value.map((id) => {
          const c = catIndex.byId.get(id);
          return c ? (
            <span key={id} className="pr-chip is-removable" title={catIndex.pathOf(c)}>
              {c.name}
              <button type="button" onClick={() => toggle(id)} aria-label={`${c.name} kategorisini kaldır`}><I.x size={12} stroke={2.4} /></button>
            </span>
          ) : null;
        })}
        <button type="button" className={`pr-chip is-add${open ? ' is-open' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <I.plus size={14} stroke={2.4} /> {value.length ? 'Ekle' : 'Kategori seç'}
        </button>
      </div>
      {open && (
        <div className="pr-catpick-panel">
          <div className="pr-catpick-search">
            <I.search size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kategori ara…" aria-label="Kategori ara" />
          </div>
          <div className="pr-catpick-list" role="listbox" aria-multiselectable="true">
            {list.length === 0 && <div className="pr-catpick-empty">Sonuç yok</div>}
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
          </div>
        </div>
      )}
    </div>
  );
}
