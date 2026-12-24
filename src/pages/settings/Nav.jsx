import { useEffect, useMemo, useRef, useState } from 'react';
import { I } from './icons';
import { fold } from './helpers';
import { FIELD_INDEX, GROUPS } from './sections';

function useSearchHotkey(inputRef) {
  useEffect(() => {
    const onKey = (e) => {
      const el = document.activeElement;
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      if ((e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inputRef]);
}

/** "Ayarlarda ara": bölüm adı, açıklama ve tek tek alanlar arasında arar; seçilene atlar ve vurgular */
function SettingsSearch({ sections, onJump }) {
  const ref = useRef(null);
  const wrapRef = useRef(null);
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState(false);
  const [idx, setIdx] = useState(0);
  useSearchHotkey(ref);

  const results = useMemo(() => {
    const n = fold(q);
    if (!n) return [];
    const byId = new Map(sections.map(s => [s.id, s]));
    const out = [];
    for (const s of sections) {
      const hay = [s.title, s.desc, ...(s.words || [])].map(fold);
      const score = fold(s.title).startsWith(n) ? 0 : fold(s.title).includes(n) ? 1 : hay.some(h => h.includes(n)) ? 2 : -1;
      if (score >= 0) out.push({ key: `s-${s.id}`, section: s.id, label: s.title, sub: s.desc, anchor: null, score, icon: s.icon });
    }
    for (const f of FIELD_INDEX) {
      const s = byId.get(f.section);
      if (s && fold(f.label).includes(n)) out.push({ key: `f-${f.anchor}`, section: f.section, label: f.label, sub: s.title, anchor: f.anchor, score: 1.5, icon: s.icon });
    }
    return out.sort((a, b) => a.score - b.score).slice(0, 8);
  }, [q, sections]);

  const pick = (r) => {
    onJump(r.section, r.anchor);
    setQ(''); setFocus(false); setIdx(0);
    ref.current?.blur();
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx(i => Math.min(results.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(i => Math.max(0, i - 1)); }
    else if (e.key === 'Enter' && results[idx]) { e.preventDefault(); pick(results[idx]); }
    else if (e.key === 'Escape') { setQ(''); ref.current?.blur(); }
  };

  useEffect(() => {
    if (!focus) return undefined;
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setFocus(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [focus]);

  return (
    <div ref={wrapRef} className={`st-search bx-search-notch${focus ? ' is-focus' : ''}`}>
      <span className="bx-fl-lbl">Ara</span>
      <I.search size={19} />
      <input ref={ref} value={q} onChange={e => { setQ(e.target.value); setIdx(0); }} onFocus={() => setFocus(true)}
        onKeyDown={onKeyDown}
        placeholder="Ayarlarda ara…" aria-label="Ayarlarda ara" autoComplete="off" />
      {!q && <kbd>/</kbd>}
      {q && <button type="button" className="st-search-x" onMouseDown={e => e.preventDefault()} onClick={() => { setQ(''); ref.current?.focus(); }} aria-label="Aramayı temizle"><I.x size={16} /></button>}
      {focus && q && (
        <div className="st-search-pop" role="listbox">
          {results.length === 0 ? <p>"{q}" için sonuç yok.</p> : results.map((r, i) => {
            const Ic = I[r.icon];
            return (
              <button key={r.key} type="button" role="option" aria-selected={i === idx} className={i === idx ? 'is-on' : ''}
                onMouseDown={e => e.preventDefault()} onMouseEnter={() => setIdx(i)} onClick={() => pick(r)}>
                <span><Ic size={17} /></span>
                <div><b>{r.label}</b><small>{r.anchor ? `${r.sub} bölümünde` : r.sub}</small></div>
                <I.chev size={15} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Bölüm gezgini: masaüstünde sol sütun, telefonda ana liste ekranı */
export default function SettingsNav({ sections, current, meta, onSelect, onJump }) {
  return (
    <nav className="st-nav" aria-label="Ayar bölümleri">
      <SettingsSearch sections={sections} onJump={onJump} />
      {GROUPS.map(g => {
        const items = sections.filter(s => s.group === g.id);
        if (!items.length) return null;
        return (
          <div key={g.id} className="st-ng">
            <h6>{g.title}</h6>
            <ul>
              {items.map(s => {
                const Ic = I[s.icon];
                const m = meta[s.id];
                return (
                  <li key={s.id}>
                    <button type="button" className={`st-ni${current === s.id ? ' is-on' : ''}`} onClick={() => onSelect(s.id)} aria-current={current === s.id ? 'page' : undefined}>
                      <span className="st-ni-ico"><Ic size={19} /></span>
                      <span className="st-ni-txt"><b>{s.title}</b><small>{m?.summary || s.desc}</small></span>
                      {m?.dirty && <i className="st-dot" title="Kaydedilmemiş değişiklik" />}
                      <I.chev size={16} className="st-ni-go" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
