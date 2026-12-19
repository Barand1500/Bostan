import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cleanByKind, focusCell, moveCell } from './helpers';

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

// Küçük seçenek listesi (ok tuşları + Enter)
export function OptionList({ options, value, onPick, empty = 'Seçenek yok' }) {
  const [active, setActive] = useState(() => Math.max(0, options.findIndex((o) => o.value === value)));
  const ref = useRef(null);

  useEffect(() => { ref.current?.focus(); }, []);
  useEffect(() => { ref.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (options[active]) onPick(options[active].value); }
  };

  return (
    <div className="pr-optlist" ref={ref} tabIndex={0} role="listbox" onKeyDown={onKey}>
      {options.length === 0 && <div className="pr-optlist-empty">{empty}</div>}
      {options.map((o, i) => (
        <button
          key={String(o.value)}
          type="button"
          role="option"
          aria-selected={o.value === value}
          className={`pr-opt${i === active ? ' is-active' : ''}${o.value === value ? ' is-on' : ''}`}
          onMouseEnter={() => setActive(i)}
          onClick={() => onPick(o.value)}
          tabIndex={-1}
        >
          <span>{o.label}</span>
          {o.hint && <small>{o.hint}</small>}
        </button>
      ))}
    </div>
  );
}

/**
 * Seçimli hücre: tıkla / Enter / Boşluk / ↓ → hücrenin altında açılır panel.
 * children: ({ close }) => içerik
 */
export function PopCell({ r, c, display, className = '', title, width = 260, children, asButton = false }) {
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
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - w - 12));
    const below = window.innerHeight - rect.bottom;
    setPos(below < 240 && rect.top > below
      ? { left, width: w, bottom: window.innerHeight - rect.top + 6, maxHeight: Math.min(380, rect.top - 20) }
      : { left, width: w, top: rect.bottom + 6, maxHeight: Math.min(380, below - 20) });
  };

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!popRef.current?.contains(e.target) && !cellRef.current?.contains(e.target)) setPos(null); };
    const shut = () => setPos(null);
    const shutScroll = (e) => { if (!popRef.current?.contains(e.target)) setPos(null); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setPos(null); requestAnimationFrame(() => cellRef.current?.focus()); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc, true);
    window.addEventListener('resize', shut);
    window.addEventListener('scroll', shutScroll, true);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc, true);
      window.removeEventListener('resize', shut);
      window.removeEventListener('scroll', shutScroll, true);
    };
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
