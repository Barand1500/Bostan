import { useRef, useState } from 'react';

/** Tıklayınca yerinde düzenlenen hücre içeriği (Excel gibi): Enter kaydeder, Esc vazgeçer, Tab sonraki hücreye geçer. */
function EditInput({ value, placeholder, noSpaces, onSubmit, onCancel, label }) {
  const [draft, setDraft] = useState(value);
  const [err, setErr] = useState('');
  const done = useRef(false);

  const submit = async (dir) => {
    if (done.current) return;
    done.current = true;
    const e = await onSubmit(draft, dir);
    if (e) { done.current = false; setErr(e); }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submit(0); }
    else if (e.key === 'Escape') { e.stopPropagation(); done.current = true; onCancel(); }
    else if (e.key === 'Tab') { e.preventDefault(); submit(e.shiftKey ? -1 : 1); }
  };

  return (
    <span className={`us-ei${err ? ' is-err' : ''}`}>
      <input
        autoFocus
        value={draft}
        placeholder={placeholder}
        aria-label={label}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="none"
        onFocus={(e) => e.target.select()}
        onChange={(e) => { setDraft(noSpaces ? e.target.value.replace(/\s/g, '') : e.target.value); setErr(''); }}
        onKeyDown={onKeyDown}
        onBlur={() => { if (!done.current) { done.current = true; onSubmit(draft, 0, true); } }}
      />
      {err && <em className="us-ei-msg" role="alert">{err}</em>}
    </span>
  );
}

export default function EditCell({ editing, disabled, display, value, label, placeholder, noSpaces, onStart, onSubmit, onCancel, title }) {
  if (editing) {
    return <EditInput value={value} label={label} placeholder={placeholder} noSpaces={noSpaces} onSubmit={onSubmit} onCancel={onCancel} />;
  }
  return (
    <button type="button" className="us-cb" disabled={disabled} onClick={onStart} title={disabled ? undefined : title || 'Düzenlemek için tıklayın'} aria-label={`${label}: düzenle`}>
      {display}
    </button>
  );
}
