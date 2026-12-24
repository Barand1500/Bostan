import { useMemo, useState } from 'react';
import { useData } from '../../context/DataContext';
import Layer from './Layer';
import Avatar from './Avatar';
import { I } from './icons';
import { ALL_IDS, PAGES, PRESETS, copyText, genPassword, isSysAdmin, passScore, suggestUsername } from './helpers';

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const canHover = () => typeof window !== 'undefined' && window.matchMedia?.('(hover: hover)').matches;

/**
 * Yeni kullanıcı / düzenleme çekmecesi (masaüstünde sağdan, telefonda alttan açılır).
 * user === null → yeni kullanıcı. Yönetici hesabında yalnızca şifre değiştirilebilir.
 */
export default function UserDrawer({ user, users, onClose, onDelete, onSaved }) {
  const { addUser, updateUser } = useData();
  const isNew = !user;
  const admin = !isNew && isSysAdmin(user);

  const [f, setF] = useState(() => ({
    contact: user?.contact || '',
    username: user?.username || '',
    password: user?.password || '',
    allowedPages: admin ? [...ALL_IDS] : [...(user?.allowedPages || ['products'])],
  }));
  const [userTouched, setUserTouched] = useState(!isNew);
  const [showPass, setShowPass] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const others = useMemo(() => users.filter((u) => u.id !== user?.id), [users, user]);
  const taken = useMemo(() => new Set(others.map((u) => u.username.toLowerCase())), [others]);
  const uname = f.username.trim();
  const unameTaken = !!uname && taken.has(uname.toLowerCase());
  const score = passScore(f.password);

  const set = (k, v) => { setF((p) => ({ ...p, [k]: v })); setError(''); };

  const onName = (v) => {
    setF((p) => ({ ...p, contact: v, username: userTouched ? p.username : suggestUsername(v, taken) }));
    setError('');
  };

  const togglePage = (id) => {
    if (admin) return;
    set('allowedPages', f.allowedPages.includes(id) ? f.allowedPages.filter((x) => x !== id) : [...f.allowedPages, id]);
  };

  const generate = () => {
    set('password', genPassword());
    setShowPass(true);
  };

  const copyCreds = async () => {
    const ok = await copyText(`Kullanıcı adı: ${uname}\nŞifre: ${f.password}`);
    if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1800); }
  };

  const save = async (e) => {
    e?.preventDefault();
    if (saving) return;

    if (isNew) {
      if (!f.contact.trim() || !uname || !f.password) { setError('Ad Soyad, Kullanıcı Adı ve Şifre zorunludur.'); return; }
    } else if (!admin && (!f.contact.trim() || !uname)) {
      setError('Ad Soyad ve Kullanıcı Adı boş bırakılamaz.'); return;
    }
    if (!admin && unameTaken) { setError(`Bu kullanıcı adı (${uname}) zaten kullanılıyor.`); return; }

    setSaving(true);
    if (isNew) {
      const result = await addUser({ contact: f.contact.trim(), username: uname, password: f.password, allowedPages: f.allowedPages });
      setSaving(false);
      if (result?.ok === false) { setError(result.error || 'Kullanıcı eklenemedi.'); return; }
      onSaved(`${f.contact.trim()} eklendi`, uname);
      return;
    }

    // Düzenleme: yalnızca değişen alanlar gönderilir (şifre boşsa değişmez)
    const updates = {};
    if (!admin) {
      if (f.contact.trim() !== (user.contact || '')) updates.contact = f.contact.trim();
      if (uname !== user.username) updates.username = uname;
      if (!sameSet(f.allowedPages, user.allowedPages || [])) updates.allowedPages = f.allowedPages;
    }
    if (f.password && f.password !== (user.password || '')) updates.password = f.password;

    if (Object.keys(updates).length) {
      const res = await updateUser(user.id, updates);
      if (res?.ok === false) {
        setError(res.error || 'Değişiklikler kaydedilemedi.');
        setSaving(false);
        return;
      }
    }
    setSaving(false);
    onSaved(Object.keys(updates).length ? 'Değişiklikler kaydedildi' : '', null);
  };

  const name = f.contact || (isNew ? '' : user.username);

  return (
    <Layer variant="sheet" onClose={onClose}>
      <form className="us-drawer" onSubmit={save} role="dialog" aria-modal="true" aria-label={isNew ? 'Yeni Kullanıcı' : 'Kullanıcıyı Düzenle'}>
        <span className="adm-grip" />
        <header className="us-dh">
          {isNew
            ? <span className="us-dh-ico"><I.plus size={22} stroke={2.2} /></span>
            : <Avatar name={name} username={user.username} admin={admin} size={52} />}
          <div>
            <h2>{isNew ? 'Yeni Kullanıcı' : name}</h2>
            <p>{isNew ? 'Panele giriş yapabilecek bir ekip üyesi ekleyin' : `@${user.username}${admin ? ' · Yönetici' : ''}`}</p>
          </div>
          <button type="button" className="adm-x" onClick={onClose} aria-label="Kapat"><I.x size={18} /></button>
        </header>

        <div className="us-db">
          {admin && (
            <div className="adm-note is-ok"><I.shield size={18} />Yönetici hesabının bilgileri ve yetkileri sabittir; yalnızca şifresi güncellenebilir.</div>
          )}

          <label className="adm-field">
            <span>Ad Soyad</span>
            <input value={f.contact} onChange={(e) => onName(e.target.value)} placeholder="Örn. Ali Yılmaz" readOnly={admin} className={admin ? 'is-ro' : ''} autoFocus={isNew && canHover()} autoComplete="off" />
          </label>

          <label className={`adm-field${unameTaken ? ' has-err' : ''}`}>
            <span>Kullanıcı Adı <i>Giriş yaparken kullanılır</i></span>
            <div className="us-inwrap">
              <em className="us-in-pre">@</em>
              <input
                className={`us-in-u${admin ? ' is-ro' : ''}${unameTaken ? ' is-bad' : ''}`}
                value={f.username}
                onChange={(e) => { setUserTouched(true); set('username', e.target.value.replace(/\s/g, '')); }}
                placeholder="aliyilmaz"
                readOnly={admin}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
              />
              {!admin && uname && (
                <span className={`us-in-st${unameTaken ? ' is-bad' : ' is-ok'}`} title={unameTaken ? 'Kullanımda' : 'Uygun'}>
                  {unameTaken ? <I.alert size={18} /> : <I.check size={18} stroke={2.4} />}
                </span>
              )}
            </div>
            {unameTaken && <small className="us-in-msg">Bu kullanıcı adı başka bir kişide kayıtlı.</small>}
          </label>

          <div className="adm-field">
            <span>Şifre {!isNew && <i>boş bırakırsanız değişmez</i>}</span>
            <div className="us-inwrap">
              <input
                className="us-in-p"
                type={showPass ? 'text' : 'password'}
                value={f.password}
                onChange={(e) => set('password', e.target.value)}
                placeholder={isNew ? 'En az 6 karakter önerilir' : '••••••••'}
                autoComplete="new-password"
                spellCheck={false}
              />
              <button type="button" className="us-in-btn" onClick={() => setShowPass((v) => !v)} title={showPass ? 'Gizle' : 'Göster'} aria-label={showPass ? 'Şifreyi gizle' : 'Şifreyi göster'}>
                {showPass ? <I.eyeOff size={18} /> : <I.eye size={18} />}
              </button>
            </div>
            <div className="us-pw-tools">
              <div className={`us-meter s${score.n}`} aria-hidden={!f.password}>
                <i /><i /><i /><i />
                <b>{score.label}</b>
              </div>
              <div className="us-pw-links">
                <button type="button" className="us-link" onClick={generate}><I.dice size={16} />Şifre Üret</button>
                {uname && f.password && (
                  <button type="button" className={`us-link${copied ? ' is-done' : ''}`} onClick={copyCreds} title="Kullanıcı adı ve şifreyi kopyalar; kişiye iletmek için">
                    {copied ? <I.check size={16} stroke={2.4} /> : <I.copy size={16} />}{copied ? 'Kopyalandı' : 'Bilgileri Kopyala'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {(
            <section className="us-perm-sec">
              <div className="adm-h3"><I.shield size={15} />{admin ? 'Erişim (Sabit)' : 'Erişebileceği Sayfalar'}<b>{f.allowedPages.length} / {PAGES.length}</b></div>
              {!admin && (
                <div className="us-presets" role="group" aria-label="Hazır yetki şablonları">
                  {PRESETS.map((p) => (
                    <button key={p.id} type="button" className={`us-chip${sameSet(f.allowedPages, p.pages) ? ' is-on' : ''}`} onClick={() => set('allowedPages', [...p.pages])}>{p.label}</button>
                  ))}
                </div>
              )}
              <div className="us-pl">
                {PAGES.map((p) => {
                  const Icon = I[p.icon];
                  const on = f.allowedPages.includes(p.id);
                  return (
                    <button key={p.id} type="button" role="switch" aria-checked={on} className={`us-pl-row${on ? ' is-on' : ''}${admin ? ' is-locked' : ''}`} disabled={admin} onClick={() => togglePage(p.id)}>
                      <span className="us-pl-ico"><Icon size={19} /></span>
                      <span className="us-pl-t"><b>{p.label}</b><small>{p.hint}</small></span>
                      <span className="us-sw"><i /></span>
                    </button>
                  );
                })}
              </div>
              {!admin && f.allowedPages.length === 0 && <div className="adm-note is-warn"><I.alert size={18} />Hiçbir sayfa seçilmedi; bu kullanıcı giriş yapsa da hiçbir şeye erişemez.</div>}
            </section>
          )}

        </div>

        <footer className="us-df">
          {error && <div className="adm-note is-err us-df-err" role="alert"><I.alert size={18} />{error}</div>}
          {!isNew && !admin && (
            <button type="button" className="us-ib is-danger us-df-del" onClick={() => onDelete(user)} title="Kullanıcıyı sil" aria-label="Kullanıcıyı sil"><I.trash size={19} /></button>
          )}
          <button type="button" className="adm-btn is-ghost us-df-cancel" onClick={onClose}>Vazgeç</button>
          <button type="submit" className="adm-btn us-df-save" disabled={saving}>{saving ? 'Kaydediliyor…' : isNew ? 'Kullanıcıyı Ekle' : 'Kaydet'}</button>
        </footer>
      </form>
    </Layer>
  );
}
