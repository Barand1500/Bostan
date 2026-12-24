import { useMemo, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import PermSwitch from './PermSwitch';
import { I } from './icons';
import { PAGES, genPassword, suggestUsername } from './helpers';

const empty = () => ({ contact: '', username: '', password: '', allowedPages: ['products'] });

/** Tablonun en üstünde her zaman görünen satır içi ekleme satırı (Excel gibi): Enter ekler, Tab ilerler, Esc temizler. */
export default function AddRow({ users, onAdded }) {
  const { addUser } = useData();
  const [f, setF] = useState(empty);
  const [touched, setTouched] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const nameRef = useRef(null);

  const taken = useMemo(() => new Set(users.map((u) => u.username.toLowerCase())), [users]);
  const uname = f.username.trim();
  const unameTaken = !!uname && taken.has(uname.toLowerCase());
  const dirty = !!(f.contact || f.username || f.password);

  const set = (k, v) => { setF((p) => ({ ...p, [k]: v })); setError(''); };
  const reset = () => { setF(empty()); setTouched(false); setShow(false); setError(''); nameRef.current?.focus(); };

  const submit = async () => {
    if (saving) return;
    if (!f.contact.trim() || !uname || !f.password) { setError('Ad Soyad, Kullanıcı Adı ve Şifre zorunludur.'); return; }
    if (unameTaken) { setError(`Bu kullanıcı adı (${uname}) zaten kullanılıyor.`); return; }
    setSaving(true);
    const result = await addUser({ contact: f.contact.trim(), username: uname, password: f.password, allowedPages: f.allowedPages });
    setSaving(false);
    if (result?.ok === false) { setError(result.error || 'Kullanıcı eklenemedi.'); return; }
    onAdded(f.contact.trim(), uname);
    setF(empty()); setTouched(false); setShow(false); setError('');
    nameRef.current?.focus();
  };

  const onKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === 'Escape' && dirty) { e.stopPropagation(); reset(); }
  };

  const togglePage = (id) => set('allowedPages', f.allowedPages.includes(id) ? f.allowedPages.filter((x) => x !== id) : [...f.allowedPages, id]);

  return (
    <>
      <tr className="us-add" onKeyDown={onKey}>
        <td className="us-c-name"><div className="us-cp">
          <span className="us-add-ico" aria-hidden="true"><I.plus size={18} stroke={2.4} /></span>
          <input ref={nameRef} value={f.contact} placeholder="Yeni Kullanıcı: Ad Soyad" aria-label="Yeni Kullanıcı Ad Soyad" autoComplete="off"
            onChange={(e) => { const v = e.target.value; setF((p) => ({ ...p, contact: v, username: touched ? p.username : suggestUsername(v, taken) })); setError(''); }} />
        </div></td>
        <td className="us-c-user"><div className="us-cp">
          <input className={unameTaken ? 'is-bad' : ''} value={f.username} placeholder="Kullanıcı Adı" aria-label="Yeni Kullanıcı Adı" autoComplete="off" autoCapitalize="none" spellCheck={false}
            onChange={(e) => { setTouched(true); set('username', e.target.value.replace(/\s/g, '')); }} />
          {unameTaken && <span className="us-add-st" title="Bu kullanıcı adı kullanımda"><I.alert size={16} /></span>}
        </div></td>
        <td className="us-c-pass"><div className="us-cp">
          <input type={show ? 'text' : 'password'} value={f.password} placeholder="Şifre" aria-label="Yeni Kullanıcı Şifresi" autoComplete="new-password" spellCheck={false}
            onChange={(e) => set('password', e.target.value)} />
          <span className="us-add-tools">
            <button type="button" tabIndex={-1} className="us-mini" onClick={() => setShow((v) => !v)} title={show ? 'Gizle' : 'Göster'} aria-label="Şifreyi göster/gizle">{show ? <I.eyeOff size={16} /> : <I.eye size={16} />}</button>
            <button type="button" tabIndex={-1} className="us-mini" onClick={() => { set('password', genPassword()); setShow(true); }} title="Güçlü şifre üret" aria-label="Güçlü şifre üret"><I.dice size={16} /></button>
          </span>
        </div></td>
        {PAGES.map((p) => (
          <td key={p.id} className="us-c-perm">
            <PermSwitch page={p} name="Yeni kullanıcı" on={f.allowedPages.includes(p.id)} onToggle={() => togglePage(p.id)} />
          </td>
        ))}
        <td className="us-c-act">
          <button type="button" className="us-addbtn" onClick={submit} disabled={saving} title="Ekle (Enter)" aria-label="Kullanıcıyı ekle">
            <I.check size={18} stroke={2.6} /><span>Ekle</span>
          </button>
        </td>
      </tr>
      {error && (
        <tr className="us-add-err"><td colSpan={PAGES.length + 4}><div className="adm-note is-err" role="alert"><I.alert size={18} />{error}</div></td></tr>
      )}
    </>
  );
}
