import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { I } from './icons';

/**
 * Özel açılır menü (tarayıcının native menüsü yerine).
 * Portal ile body'de konumlanır; yer yoksa yukarı açılır. Ok / Enter / Esc / Home / End destekler.
 */
export default function CuSelect({ value, options, onChange, placeholder = 'Seçin', emptyAsPlaceholder = false, className = 'cu-in', ariaLabel, ...rest }) {
  const { onKeyDown: outerKey, ...btnProps } = rest;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState(null);
  const [tick, setTick] = useState(0);
  const btnRef = useRef(null);
  const popRef = useRef(null);
  const uid = useId();

  const selIdx = Math.max(0, options.findIndex(o => String(o.value) === String(value)));
  const current = options.find(o => String(o.value) === String(value));
  const showPlaceholder = !current || current.value === '';

  const openMenu = () => { setActive(selIdx); setOpen(true); };
  const close = useCallback(() => setOpen(false), []);
  const pick = (o) => { close(); if (String(o.value) !== String(value)) onChange(o.value); btnRef.current?.focus(); };

  // konum: tetikleyicinin altı; sığmazsa üstü
  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const h = Math.min(options.length * 40 + 12, 292);
    const below = window.innerHeight - r.bottom;
    const up = below < h + 16 && r.top > below;
    const width = Math.max(r.width, 190);
    const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
    setPos({ left, width, top: up ? undefined : r.bottom + 6, bottom: up ? window.innerHeight - r.top + 6 : undefined, up });
  }, [open, options.length, tick]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (!popRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) close(); };
    const onMove = (e) => { if (!popRef.current?.contains(e.target)) setTick(t => t + 1); };
    const onEsc = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
        btnRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onEsc, true);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onEsc, true);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', close);
    };
  }, [open, close]);

  useEffect(() => {
    if (open) popRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, active, pos]);

  const onKeyDown = (e) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', ' '].includes(e.key)) { e.preventDefault(); openMenu(); }
      else outerKey?.(e);
      return;
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(options.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(0, a - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(options.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick(options[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') close();
  };

  return (
    <div className="cu-sel">
      <button
        ref={btnRef}
        type="button"
        className={`${className} cu-selbtn${showPlaceholder ? ' is-empty' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${uid}-list` : undefined}
        aria-label={ariaLabel}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onKeyDown}
        {...btnProps}
      >
        <span>{!current || (showPlaceholder && emptyAsPlaceholder) ? placeholder : current.label}</span>
      </button>
      <I.down size={15} className={open ? 'is-up' : ''} />
      {open && pos && createPortal(
        <div
          ref={popRef}
          id={`${uid}-list`}
          role="listbox"
          className={`cu-pop${pos.up ? ' is-up' : ''}`}
          style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {options.map((o, i) => (
            <div
              key={String(o.value)}
              role="option"
              aria-selected={String(o.value) === String(value)}
              data-active={i === active}
              className={`cu-opt${String(o.value) === String(value) ? ' is-sel' : ''}${i === active ? ' is-act' : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(o)}
            >
              <span>{o.label}</span>
              {String(o.value) === String(value) && <I.check size={16} />}
            </div>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}
