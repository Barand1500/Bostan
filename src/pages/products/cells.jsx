import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cleanByKind, focusCell, foldTr, lower, moveCell } from './helpers';
import { I } from './icons';

const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

/**
 * Excel benzeri metin hücresi: tıkla / Enter / F2 / yazmaya başla → düzenle.
 * Enter kaydeder ve aşağı iner, Tab kaydeder ve sağa geçer, Esc vazgeçer, ok tuşları hücreler arası gezinir.
 */
export function TextCell({ r, c, value, display, onCommit, kind = 'text', upper = false, clearable = true, placeholder = '', className = '', empty = '—', title }) {
  const [draft, setDraft] = useState(null);
  const [saved, setSaved] = useState(false);
  const cellRef = useRef(null);
  const inputRef = useRef(null);
  const typedRef = useRef(false);
  const doneRef = useRef(true);
  const savedTimer = useRef(null);
  const editing = draft !== null;

  useEffect(() => () => clearTimeout(savedTimer.current), []);

  useEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (typedRef.current) el.setSelectionRange(el.value.length, el.value.length); else el.select();
  }, [editing]);

  const norm = (v) => (upper ? v.toLocaleUpperCase('tr-TR') : v);

  const start = (initial) => {
    typedRef.current = initial !== undefined;
    doneRef.current = false;
    setDraft(initial !== undefined ? norm(cleanByKind(kind, initial)) : String(value ?? ''));
  };

  const finish = (save) => {
    if (doneRef.current) return;
    doneRef.current = true;
    const v = (draft ?? '').trim();
    setDraft(null);
    if (save && v !== String(value ?? '')) {
      onCommit(v);
      setSaved(true);
      clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setSaved(false), 1100);
    }
  };

  const onInputKey = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true);
      requestAnimationFrame(() => { if (!focusCell(r + 1, c)) cellRef.current?.focus(); });
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finish(false);
      requestAnimationFrame(() => cellRef.current?.focus());
    }
  };

  const onInputChange = (e) => {
    const el = e.target;
    const s = el.selectionStart;
    const n = el.selectionEnd;
    const v = norm(cleanByKind(kind, el.value));
    setDraft(v);
    if (upper) requestAnimationFrame(() => { if (document.activeElement === el) el.setSelectionRange(s, n); });
  };

  const onKey = (e) => {
    if (e.target !== e.currentTarget) return;
    if (ARROWS[e.key]) { e.preventDefault(); moveCell(r, c, ...ARROWS[e.key]); return; }
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); start(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && clearable && value != null && String(value) !== '') { e.preventDefault(); onCommit(''); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); start(e.key); }
  };

  if (editing) {
    return (
      <div className={`pr-cell is-editing ${className}`}>
        <input
          ref={inputRef}
          value={draft}
          placeholder={placeholder}
          inputMode={kind === 'text' ? undefined : 'decimal'}
          onChange={onInputChange}
          onKeyDown={onInputKey}
          onBlur={() => finish(true)}
          aria-label={title}
        />
      </div>
    );
  }

  const isEmpty = value == null || String(value) === '';
  return (
    <div
      ref={cellRef}
      className={`pr-cell${saved ? ' is-saved' : ''}${isEmpty ? ' is-empty' : ''} ${className}`}
      tabIndex={0}
      role="gridcell"
      data-cell={`${r}:${c}`}
      title={title}
      onClick={() => start()}
      onKeyDown={onKey}
    >
      {isEmpty ? (placeholder ? <span className="pr-ph-txt">{placeholder}</span> : empty) : (display ?? String(value))}
    </div>
  );
}

// Küçük / aranabilir seçenek listesi (ok tuşları + Enter)
export function OptionList({ options, value, onPick, empty = 'Seçenek yok', searchable = false, searchPlaceholder = 'Ara…', onCreate, createLabel = (n) => `“${n}” ekle` }) {
  const showSearch = searchable || !!onCreate || options.length > 12;
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const filtered = useMemo(() => {
    const s = foldTr(q.trim());
    if (!s) return options;
    return options.filter((o) => foldTr(o.label).includes(s));
  }, [options, q]);
  const [active, setActive] = useState(() => Math.max(0, options.findIndex((o) => o.value === value)));
  const safeActive = filtered.length === 0 ? 0 : Math.min(active, filtered.length - 1);
  const listRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    if (showSearch) searchRef.current?.focus();
    else listRef.current?.focus();
  }, [showSearch]);

  useEffect(() => {
    listRef.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }, [safeActive, filtered.length]);

  // Aranan ad listede yoksa: oradan hızlıca yeni kayıt oluştur
  const typed = q.trim();
  const canCreate = !!onCreate && typed !== '' && !options.some((o) => lower(String(o.label)) === lower(typed));
  const create = async () => {
    if (creating || !canCreate) return;
    setCreating(true);
    try { await onCreate(typed); } finally { setCreating(false); }
  };

  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(Math.max(0, filtered.length - 1), a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[safeActive]) onPick(filtered[safeActive].value);
      else create();
    }
  };

  return (
    <div className="pr-poplist">
      {showSearch && (
        <div className="pr-catpick-search">
          <I.search size={15} />
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => { setQ(e.target.value); setActive(0); }}
            onKeyDown={onKey}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
          />
          {q && (
            <button type="button" className="pr-search-x" style={{ width: 26, height: 26 }} onClick={() => { setQ(''); setActive(0); searchRef.current?.focus(); }} aria-label="Temizle">
              <I.x size={13} />
            </button>
          )}
        </div>
      )}
      <div className="pr-optlist" ref={listRef} tabIndex={showSearch ? -1 : 0} role="listbox" onKeyDown={showSearch ? undefined : onKey}>
        {filtered.length === 0 && !canCreate && <div className="pr-optlist-empty">{empty}</div>}
        {filtered.map((o, i) => {
          const isSel = o.value === value;
          return (
            <button
              key={String(o.value)}
              type="button"
              role="option"
              aria-selected={isSel}
              className={`pr-opt${i === safeActive ? ' is-active' : ''}${isSel ? ' is-on' : ''}`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(o.value)}
              tabIndex={-1}
            >
              <span>{o.label}</span>
              {(o.hint || isSel) && (
                <span className="pr-opt-end">
                  {o.hint && <small>{o.hint}</small>}
                  {isSel && <I.check size={16} className="pr-opt-chk" />}
                </span>
              )}
            </button>
          );
        })}
        {canCreate && (
          <button type="button" className="pr-opt is-create" onMouseDown={(e) => e.preventDefault()} onClick={create} disabled={creating} tabIndex={-1}>
            <span className="pr-opt-plus">{creating ? <i className="pr-spin" /> : <I.plus size={14} stroke={2.6} />}</span>
            <span>{createLabel(typed)}</span>
            <kbd>Enter ↵</kbd>
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Seçimli hücre: tıkla / Enter / Boşluk / ↓ → hücrenin altında açılır panel.
 * children: ({ close }) => içerik
 */
export function PopCell({ r, c, display, className = '', title, width = 260, maxHeight = 320, align = 'left', children, asButton = false }) {
  const [pos, setPos] = useState(null);
  const cellRef = useRef(null);
  const popRef = useRef(null);
  const open = pos !== null;

  const [back, setBack] = useState(0);
  useEffect(() => { if (back > 0) cellRef.current?.focus(); }, [back]);
  const close = (refocus = true) => {
    setPos(null);
    if (refocus) setBack((n) => n + 1);
  };

  const openPop = () => {
    const rect = cellRef.current.getBoundingClientRect();
    const w = Math.min(width, window.innerWidth - 24);
    const rawLeft = align === 'right' ? rect.right - w : rect.left;
    const left = Math.max(12, Math.min(rawLeft, window.innerWidth - w - 12));
    const vh = window.innerWidth <= 860 ? window.innerHeight - 92 : window.innerHeight;
    const below = vh - rect.bottom;
    const openUp = below < 180 && rect.top > below;
    const transformOrigin = `${openUp ? 'bottom' : 'top'} ${align === 'right' ? 'right' : 'left'}`;
    setPos(openUp
      ? { left, width: w, bottom: window.innerHeight - rect.top + 6, maxHeight: Math.min(maxHeight, rect.top - 16), transformOrigin }
      : { left, width: w, top: rect.bottom + 6, maxHeight: Math.min(maxHeight, Math.max(120, below - 12)), transformOrigin });
  };

  useEffect(() => {
    if (!open) return undefined;
    const openW = window.innerWidth;
    const away = (e) => { if (!popRef.current?.contains(e.target) && !cellRef.current?.contains(e.target)) setPos(null); };
    const shut = () => {
      if (window.innerWidth !== openW) setPos(null);
      else if (cellRef.current) openPop();
    };
    const shutScroll = (e) => {
      if (popRef.current?.contains(e.target) || popRef.current?.contains(document.activeElement)) return;
      setPos(null);
    };
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); setPos(null); requestAnimationFrame(() => cellRef.current?.focus()); } };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    window.addEventListener('resize', shut);
    window.addEventListener('scroll', shutScroll, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc, true);
      window.removeEventListener('resize', shut);
      window.removeEventListener('scroll', shutScroll, true);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const onKey = (e) => {
    if (e.target !== e.currentTarget) return;
    if (ARROWS[e.key] && !(e.key === 'ArrowDown' && e.altKey)) { e.preventDefault(); moveCell(r, c, ...ARROWS[e.key]); return; }
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'F2') { e.preventDefault(); openPop(); }
  };

  return (
    <>
      <div
        ref={cellRef}
        className={`pr-cell${asButton ? ' is-pop' : ''}${open ? ' is-open' : ''} ${className}`}
        tabIndex={0}
        role="gridcell"
        aria-haspopup="true"
        aria-expanded={open}
        data-cell={`${r}:${c}`}
        title={title}
        onClick={() => (open ? close(false) : openPop())}
        onKeyDown={onKey}
      >
        {display}
      </div>
      {open && createPortal(
        <div ref={popRef} className="pr-pop" style={pos}>
          {children({ close })}
        </div>,
        document.body
      )}
    </>
  );
}

/** Form içi (örn. ProductDrawer, AddRow, ManageModal, PriceListView) aşağı doğru açılan, sabit yükseklikli, kaydırılabilir ve aranabilir seçim kutusu */
export function SelectDropdown({
  value,
  options,
  onChange,
  placeholder = 'Seç…',
  searchable = false,
  searchPlaceholder = 'Ara…',
  empty = 'Sonuç yok',
  ariaLabel,
  className = '',
  minWidth = 170,
  disabled = false,
  onCreate,
  createLabel,
  ...btnProps
}) {
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const popRef = useRef(null);
  const open = pos !== null;

  const selected = options.find((o) => String(o.value) === String(value));

  const openPop = () => {
    if (disabled) return;
    const rect = btnRef.current.getBoundingClientRect();
    const w = Math.min(Math.max(rect.width, minWidth), window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - w - 12));
    const vh = window.innerWidth <= 860 ? window.innerHeight - 92 : window.innerHeight;
    const below = vh - rect.bottom;
    setPos(below < 180 && rect.top > below
      ? { left, width: w, bottom: window.innerHeight - rect.top + 6, maxHeight: Math.min(300, rect.top - 16) }
      : { left, width: w, top: rect.bottom + 6, maxHeight: Math.min(300, Math.max(120, below - 12)) });
  };

  useEffect(() => {
    if (!open) return undefined;
    const openW = window.innerWidth;
    const away = (e) => { if (!popRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setPos(null); };
    const shut = () => {
      if (window.innerWidth !== openW) setPos(null);
      else if (btnRef.current) openPop();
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
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc, true);
      window.removeEventListener('resize', shut);
      window.removeEventListener('scroll', shutScroll, true);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const onKeyDown = (e) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === ' ')) {
      e.preventDefault();
      openPop();
    }
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        className={`pr-selbtn${className ? ` ${className}` : ''}${open ? ' is-open' : ''}${!selected || value === '' ? ' is-empty' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => (open ? setPos(null) : openPop())}
        onKeyDown={onKeyDown}
        {...btnProps}
      >
        <span>{selected ? selected.label : placeholder}</span>
        <I.chevDown size={15} className="pr-caret" />
      </button>
      {open && createPortal(
        <div ref={popRef} className="pr-pop" style={pos} onMouseDown={(e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); }}>
          <OptionList
            options={options}
            value={selected ? selected.value : value}
            empty={empty}
            searchable={searchable}
            searchPlaceholder={searchPlaceholder}
            onCreate={onCreate ? async (name) => { const v = await onCreate(name); if (v != null) { onChange(v); setPos(null); requestAnimationFrame(() => btnRef.current?.focus()); } } : undefined}
            createLabel={createLabel}
            onPick={(v) => { onChange(v); setPos(null); requestAnimationFrame(() => btnRef.current?.focus()); }}
          />
        </div>,
        document.body
      )}
    </>
  );
}
