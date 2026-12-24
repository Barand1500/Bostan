import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { I } from './icons';
import { useSettingsCtx } from './registry';
import { buildTree, fold, kategoriYolu, fitImage } from './helpers';

/* ---------- Bölüm başlığı ve kart ---------- */

export function SectionHead({ id, icon, title, desc, actions }) {
  const { openHelp } = useSettingsCtx();
  const Icon = I[icon];
  return (
    <header className="st-head">
      <span className="st-head-ico"><Icon size={24} /></span>
      <div className="st-head-txt">
        <h2>{title}</h2>
        {desc && <p>{desc}</p>}
      </div>
      <div className="st-head-act">
        {actions}
        <button type="button" className="adm-help-btn" onClick={() => openHelp(id)} title="Nasıl Kullanılır?" aria-label="Nasıl Kullanılır?">
          <I.help size={20} />
        </button>
      </div>
    </header>
  );
}

export function Card({ title, sub, right, className = '', children, tone, info }) {
  return (
    <section className={`st-card${tone ? ` is-${tone}` : ''}${info?.text ? ' has-info' : ''} ${className}`}>
      {info?.text && <InfoDot className="st-card-info" text={info.text} tone={info.tone} />}
      {(title || right) && (
        <div className="st-card-head">
          <div>
            {title && <h3>{title}</h3>}
            {sub && <p>{sub}</p>}
          </div>
          {right && <div className="st-card-right">{right}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/* ---------- Form parçaları ---------- */

export function Field({ label, hint, error, info, optional, anchor, className = '', children }) {
  const id = useId();
  const dot = error ? { text: error, tone: 'bad' } : info;
  return (
    <div className={`st-field${error ? ' has-err' : ''} ${className}`} id={anchor}>
      {dot?.text && <InfoDot className="st-field-info" text={dot.text} tone={dot.tone} />}
      {label && <label htmlFor={id} className="st-label">{label}{optional && <i>{optional === true ? 'isteğe bağlı' : optional}</i>}</label>}
      {typeof children === 'function' ? children(id) : children}
      {hint && <p className="st-hint">{hint}</p>}
    </div>
  );
}

export function Switch({ checked, onChange, label, id }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} id={id}
      className={`st-switch${checked ? ' is-on' : ''}`} onClick={() => onChange(!checked)}>
      <i />
    </button>
  );
}

export function Segmented({ value, onChange, options, className = '' }) {
  return (
    <div className={`st-seg ${className}`} role="radiogroup">
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value}
          className={value === o.value ? 'is-on' : ''} onClick={() => onChange(o.value)}>
          {o.icon && (() => { const Ic = I[o.icon]; return <Ic size={17} />; })()}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Spinner({ size = 18 }) {
  return <i className="st-spin" style={{ width: size, height: size }} aria-hidden="true" />;
}

export function Empty({ icon = 'info', title, text, children }) {
  const Ic = I[icon];
  return (
    <div className="st-empty">
      <span><Ic size={26} /></span>
      <b>{title}</b>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

/* ---------- Pencere ve onay ---------- */

export function Sheet({ title, sub, onClose, children, footer, footerClass = 'st-sheet-foot', wide, center }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return createPortal(
    <div className={`adm-layer${center ? ' is-center' : ''} st-layer`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="adm-scrim" onClick={onClose} />
      <div className={`adm-sheet st-sheet${wide ? ' is-wide' : ''}`}>
        <span className="adm-grip" />
        <div className="adm-sheet-head">
          <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
          <button type="button" className="adm-x" onClick={onClose} aria-label="Kapat"><I.x size={18} /></button>
        </div>
        <div className="adm-sheet-body">{children}</div>
        {footer && <div className={footerClass}>{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function Confirm({ title, text, confirmLabel = 'Onayla', cancelLabel = 'Vazgeç', danger, icon, onConfirm, onCancel, busy, children }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [onCancel]);
  const Ic = I[icon || (danger ? 'warn' : 'info')];
  return createPortal(
    <div className="adm-layer is-center st-layer" role="alertdialog" aria-modal="true" aria-label={title}>
      <div className="adm-scrim" onClick={onCancel} />
      <div className={`adm-dialog st-dialog${danger ? '' : ' is-accent'}`}>
        <div className="adm-dialog-ico"><Ic size={26} /></div>
        <h3>{title}</h3>
        {text && <p>{text}</p>}
        {children}
        <div className="adm-row st-dialog-btns">
          <button type="button" className="st-btn is-ghost" onClick={onCancel}>{cancelLabel}</button>
          <button type="button" className={`st-btn${danger ? ' is-danger' : ''}`} onClick={onConfirm} disabled={busy} autoFocus>
            {busy && <Spinner size={16} />}{confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ---------- Görsel yükleme (sürükle-bırak + otomatik küçültme) ---------- */

export function ImageDrop({ value, onChange, maxBytes, label, icon = 'image', accept = 'image/*', shape = 'square', compact, anchor, hint, note: externalNote }) {
  const ref = useRef(null);
  const [over, setOver] = useState(false);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);

  const take = async (file) => {
    if (!file) return;
    setBusy(true); setNote(null);
    try {
      const r = await fitImage(file, { maxBytes, label });
      if (!r.ok) { setNote({ ok: false, text: r.error }); return; }
      onChange(r.dataUrl, file);
      if (r.shrunk) setNote({ ok: true, text: 'Görsel otomatik olarak küçültüldü.' });
    } catch {
      setNote({ ok: false, text: 'Dosya okunamadı.' });
    } finally { setBusy(false); }
  };

  const Ic = I[icon];
  return (
    <div className={`st-drop${compact ? ' is-compact' : ''}${over ? ' is-over' : ''}`} id={anchor}
      onDragOver={e => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}>
      {(note || externalNote) && <InfoDot className="st-drop-info" tone={(note || externalNote).ok ? 'info' : 'bad'} text={(note || externalNote).text} />}
      <input ref={ref} type="file" accept={accept} hidden onChange={e => { take(e.target.files[0]); e.target.value = ''; }} />
      <button type="button" className={`st-drop-tile is-${shape}${value ? ' has-img' : ''}`} onClick={() => ref.current?.click()} aria-label={`${label} seç`}>
        {value
          ? <img src={value} alt={label} />
          : <span><Ic size={compact ? 22 : 28} /></span>}
        {busy && <em><Spinner /></em>}
      </button>
      <div className="st-drop-body">
        <b>{value ? `${label} yüklendi` : `${label} ekle`}</b>
        <p>{hint || 'Sürükleyip bırakın ya da seçin'}</p>
        <div className="st-drop-act">
          <button type="button" className="st-btn is-soft is-sm" onClick={() => ref.current?.click()}>
            <I.upload size={16} />{value ? 'Değiştir' : 'Dosya seç'}
          </button>
          {value && (
            <button type="button" className="st-btn is-ghost is-sm" onClick={() => { onChange(''); setNote(null); }}>
              Kaldır
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Açılır katman altyapısı (portal; yer yoksa yukarı açılır) ---------- */

function calcPos(el, est = 320, minW = 0) {
  const r = el.getBoundingClientRect();
  const vh = window.innerHeight;
  const below = vh - r.bottom - 14;
  const above = r.top - 14;
  const up = below < Math.min(est, 260) && above > below;
  const avail = up ? above : below;
  const width = Math.min(Math.max(r.width, minW), window.innerWidth - 16);
  const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
  return {
    left, width, up,
    maxH: Math.max(150, Math.min(est, avail)),
    top: up ? undefined : r.bottom + 6,
    bottom: up ? vh - r.top + 6 : undefined,
  };
}

function usePop(est, minW) {
  const [pos, setPos] = useState(null); // null: kapalı
  const btnRef = useRef(null);
  const popRef = useRef(null);
  const open = pos !== null;
  const show = () => { if (btnRef.current) setPos(calcPos(btnRef.current, est, minW)); };
  const hide = () => setPos(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (btnRef.current?.contains(e.target) || popRef.current?.contains(e.target)) return;
      setPos(null);
    };
    const onMove = (e) => {
      if (e.target && popRef.current?.contains(e.target)) return;
      if (btnRef.current) setPos(calcPos(btnRef.current, est, minW));
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('click', onDown, true);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('click', onDown, true);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open, est, minW]);

  return { pos, btnRef, popRef, show, hide };
}

function Pop({ pos, popRef, children, className = '', label }) {
  return createPortal(
    <div ref={popRef} className={`st-pop${pos.up ? ' is-up' : ''} ${className}`} role="listbox" aria-label={label}
      style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxH }}>
      {children}
    </div>,
    document.body,
  );
}

/* ---------- Kırmızı "i" rozeti: hata/uyarı/bilgi balonu ---------- */

export function InfoDot({ text, tone = 'bad', className = '' }) {
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const id = useId();
  const shown = pos !== null;

  useEffect(() => {
    if (!shown) return undefined;
    const off = () => setPos(null);
    const onKey = (e) => { if (e.key === 'Escape') setPos(null); };
    window.addEventListener('scroll', off, true);
    window.addEventListener('resize', off);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', off, true);
      window.removeEventListener('resize', off);
      window.removeEventListener('keydown', onKey);
    };
  }, [shown]);

  if (!text) return null;
  const show = () => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const up = r.top > 110;
    setPos({
      right: Math.max(8, window.innerWidth - r.right - 6),
      maxW: Math.min(300, r.right + 6 - 8, window.innerWidth - 16),
      up,
      top: up ? undefined : r.bottom + 9,
      bottom: up ? window.innerHeight - r.top + 9 : undefined,
    });
  };
  return (
    <>
      <button ref={ref} type="button" className={`st-info is-${tone} ${className}`} aria-label={text} aria-describedby={shown ? id : undefined}
        onMouseEnter={show} onMouseLeave={() => setPos(null)} onFocus={show} onBlur={() => setPos(null)}
        onClick={() => (shown ? setPos(null) : show())}>
        <span aria-hidden="true">i</span>
      </button>
      {shown && createPortal(
        <div id={id} role="tooltip" className={`st-tip is-${tone}${pos.up ? ' is-up' : ''}`}
          style={{ right: pos.right, maxWidth: pos.maxW, top: pos.top, bottom: pos.bottom }}>
          {text}
        </div>,
        document.body,
      )}
    </>
  );
}

/* ---------- Özel açılır menü (native select yerine) ---------- */

export function Select({ value, onChange, options, disabled, ariaLabel, className = '', placeholder = 'Seçin', onKeyDown, innerRef, id }) {
  const { pos, btnRef, popRef, show, hide } = usePop(options.length * 42 + 14, 168);
  const [hi, setHi] = useState(0);
  const open = pos !== null;
  const cur = options.find(o => o.value === value);

  const openMenu = () => { setHi(Math.max(0, options.findIndex(o => o.value === value))); show(); };
  const pick = (o) => { onChange(o.value); hide(); btnRef.current?.focus(); };
  const key = (e) => {
    if (open) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(options.length - 1, h + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(0, h - 1)); }
      else if (e.key === 'Home') { e.preventDefault(); setHi(0); }
      else if (e.key === 'End') { e.preventDefault(); setHi(options.length - 1); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick(options[hi]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(); }
      else if (e.key === 'Tab') hide();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === ' ') {
      e.preventDefault(); openMenu();
    } else onKeyDown?.(e);
  };

  return (
    <>
      <button type="button" id={id} ref={el => { btnRef.current = el; innerRef?.(el); }} disabled={disabled}
        className={`st-input st-sel ${className}${open ? ' is-open' : ''}`} aria-haspopup="listbox" aria-expanded={open} aria-label={ariaLabel}
        onClick={() => (open ? hide() : openMenu())} onKeyDown={key}>
        <span className={cur ? '' : 'is-ph'}>{cur ? (cur.short || cur.label) : placeholder}</span>
        <I.down size={16} />
      </button>
      {open && (
        <Pop pos={pos} popRef={popRef} label={ariaLabel}>
          <div className="st-pop-list">
            {options.map((o, i) => (
              <button key={String(o.value)} type="button" role="option" aria-selected={o.value === value}
                ref={el => { if (el && i === hi) el.scrollIntoView({ block: 'nearest' }); }}
                className={`st-pop-opt${o.value === value ? ' is-on' : ''}${i === hi ? ' is-hi' : ''}`}
                onMouseEnter={() => setHi(i)} onMouseDown={e => e.preventDefault()} onClick={() => pick(o)}>
                <span>{o.label}</span>{o.value === value && <I.check size={16} />}
              </button>
            ))}
          </div>
        </Pop>
      )}
    </>
  );
}

/* ---------- Üst kategori seçici (aranabilir, portal ile açılır) ---------- */

export function ParentPicker({ items, value, onChange, excludeIds, emptyLabel = 'Ana kategori (üst kategori yok)', compact, ariaLabel = 'Üst kategori' }) {
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const { pos, btnRef, popRef, show, hide } = usePop(360, 270);
  const open = pos !== null;

  const pool = items.filter(k => !excludeIds || !excludeIds.has(k.id));
  const tree = buildTree(pool);
  const needle = fold(q);
  const rows = needle ? tree.filter(k => fold(k.ad).includes(needle)) : tree;
  const opts = [{ id: null }, ...rows];

  const openMenu = () => { setQ(''); setHi(Math.max(0, opts.findIndex(o => o.id === (value || null)))); show(); };
  const pick = (id) => { onChange(id); hide(); setQ(''); btnRef.current?.focus(); };
  const key = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(opts.length - 1, h + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(0, h - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (opts[hi]) pick(opts[hi].id); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(); btnRef.current?.focus(); }
    else if (e.key === 'Tab') hide();
  };
  // Alt kategori çizgisi: bu seviyedeki bağlantı satırın altında da sürüyor mu?
  const goes = (i, l) => {
    for (let j = i + 1; j < rows.length; j++) {
      if (rows[j].depth < l) return false;
      if (rows[j].depth === l) return true;
    }
    return false;
  };

  return (
    <div className={`st-picker${open ? ' is-open' : ''}${compact ? ' is-compact' : ''}`}>
      <button type="button" ref={btnRef} className="st-picker-btn" onClick={() => (open ? hide() : openMenu())} onKeyDown={e => { if (!open && (e.key === 'ArrowDown' || e.key === ' ')) { e.preventDefault(); openMenu(); } }}
        aria-haspopup="listbox" aria-expanded={open} aria-label={ariaLabel}>
        <I.folder size={18} />
        <span className={value ? '' : 'is-ph'}>{value ? kategoriYolu(items, value) : emptyLabel}</span>
        <I.down size={16} />
      </button>
      {open && (
        <Pop pos={pos} popRef={popRef} className="st-pop-tree" label={ariaLabel}>
          <label className="st-picker-search"><I.search size={16} /><input autoFocus value={q} onChange={e => { setQ(e.target.value); setHi(0); }} onKeyDown={key} placeholder="Kategori ara…" aria-label="Kategori ara" /></label>
          <div className="st-pop-list">
            <button type="button" role="option" aria-selected={!value} className={`st-pop-opt${!value ? ' is-on' : ''}${hi === 0 ? ' is-hi' : ''}`}
              ref={el => { if (el && hi === 0) el.scrollIntoView({ block: 'nearest' }); }}
              onMouseEnter={() => setHi(0)} onMouseDown={e => e.preventDefault()} onClick={() => pick(null)}>
              <I.layout size={16} /><span>Ana kategori</span>{!value && <I.check size={16} />}
            </button>
            {rows.length === 0 && <p className="st-picker-none">Sonuç bulunamadı</p>}
            {rows.map((k, i) => {
              const d = needle ? 0 : k.depth;
              return (
                <button key={k.id} type="button" role="option" aria-selected={value === k.id}
                  ref={el => { if (el && hi === i + 1) el.scrollIntoView({ block: 'nearest' }); }}
                  className={`st-pop-opt${value === k.id ? ' is-on' : ''}${hi === i + 1 ? ' is-hi' : ''}`} style={{ paddingLeft: `${12 + d * 18}px` }}
                  onMouseEnter={() => setHi(i + 1)} onMouseDown={e => e.preventDefault()} onClick={() => pick(k.id)}>
                  {Array.from({ length: d }, (_, n) => n + 1).map(l => {
                    const x = 12 + (l - 1) * 18 + 8;
                    const more = goes(i, l);
                    if (l < d && !more) return null;
                    return <i key={l} className={`st-pg${l === d && !more ? ' is-end' : ''}`} style={{ left: x }} />;
                  })}
                  {d > 0 && <i className="st-pg-h" style={{ left: 12 + (d - 1) * 18 + 8 }} />}
                  <I.folder size={16} />
                  <span>{needle ? kategoriYolu(items, k.id) : k.ad}</span>{value === k.id && <I.check size={16} />}
                </button>
              );
            })}
          </div>
        </Pop>
      )}
    </div>
  );
}

/* ---------- Logo yükleme alanı (sürükle-bırak, canlı önizleme) ---------- */

export function LogoDrop({ value, onChange, maxBytes = 500 * 1024, label = 'Logo', onNote, size = 'lg', hint = 'PNG, JPG veya SVG · en fazla 500 KB' }) {
  const ref = useRef(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const take = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const r = await fitImage(file, { maxBytes, label });
      if (!r.ok) { onNote?.({ ok: false, text: r.error }); return; }
      onChange(r.dataUrl, file);
      if (r.shrunk) onNote?.({ ok: true, text: 'Görsel otomatik olarak küçültüldü.' });
    } catch { onNote?.({ ok: false, text: 'Dosya okunamadı.' }); }
    finally { setBusy(false); }
  };
  const pick = () => ref.current?.click();
  const drag = {
    onDragOver: e => { e.preventDefault(); setOver(true); },
    onDragLeave: () => setOver(false),
    onDrop: e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); },
  };
  const lg = size === 'lg';
  return (
    <div className={`st-ld is-${size}`}>
      <input ref={ref} type="file" accept="image/*" hidden onChange={e => { take(e.target.files[0]); e.target.value = ''; }} />
      <button type="button" className={`st-ld-zone${value ? ' has-img' : ''}${over ? ' is-over' : ''}`} onClick={pick} aria-label={`${label} ${value ? 'değiştir' : 'yükle'}`} {...drag}>
        {value ? (
          <>
            <img src={value} alt="" />
            {!lg && <span className="st-ld-hover"><I.edit size={16} /></span>}
          </>
        ) : lg ? (
          <>
            <span className="st-ld-ico"><I.upload size={22} /></span>
            <b>{label} yükle</b>
            <small>{hint}</small>
          </>
        ) : <I.upload size={20} />}
        {busy && <em><Spinner /></em>}
      </button>
      {lg && value && (
        <div className="st-ld-side">
          <b>{label} hazır</b>
          <p>{hint}</p>
          <div className="st-ld-act">
            <button type="button" className="st-btn is-soft is-sm" onClick={pick}><I.upload size={16} />Değiştir</button>
            <button type="button" className="st-btn is-ghost is-sm" onClick={() => onChange('', null)}>Kaldır</button>
          </div>
        </div>
      )}
      {!lg && value && <button type="button" className="st-ld-x" onClick={() => onChange('', null)} aria-label={`${label} kaldır`}><I.x size={12} /></button>}
    </div>
  );
}
