import { useEffect, useState } from 'react';
import { useData } from '../../context/DataContext';
import { A } from './icons';

/*
 * Profilim: iki sekme — Bilgilerim / Şifre (mevcut şifre ile ya da e-posta kodu ile).
 * Davranış eski Navbar'daki profil penceresiyle aynı; yalnızca görünüm yenilendi.
 */
const initialsOf = (s = '') => s.trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toLocaleUpperCase('tr-TR') || '?';

function Note({ n }) {
  if (!n) return null;
  return <p className={`adm-note ${n.ok ? 'is-ok' : 'is-err'}`} role="status">{n.ok ? <A.check size={16} stroke={2.6} /> : <A.alert size={16} />} {n.text}</p>;
}

function PassField({ label, value, onChange }) {
  const [show, setShow] = useState(false);
  return (
    <label className="adm-field">
      <span>{label}</span>
      <div className="adm-field-pw">
        <input type={show ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)} placeholder="••••••" autoComplete="off" />
        <button type="button" onClick={() => setShow(v => !v)} aria-label={show ? 'Gizle' : 'Göster'}>{show ? <A.eyeOff size={18} /> : <A.eye size={18} />}</button>
      </div>
    </label>
  );
}

export default function ProfileModal({ session, initialTab = 'info', onClose, onSessionUpdate }) {
  const { updateUserState } = useData();
  const [tab, setTab] = useState(initialTab);
  const [info, setInfo] = useState({ ad_soyad: session?.contact || '', eposta: session?.eposta || '' });
  const [infoBusy, setInfoBusy] = useState(false);
  const [infoMsg, setInfoMsg] = useState(null);
  const [pass, setPass] = useState({ current: '', new1: '', new2: '' });
  const [passBusy, setPassBusy] = useState(false);
  const [passMsg, setPassMsg] = useState(null);
  // E-posta ile sıfırlama: 0 = form, 1 = kod, 2 = yeni şifre
  const [step, setStep] = useState(0);
  const [resetEmail, setResetEmail] = useState(session?.eposta || '');
  const [code, setCode] = useState('');
  const [newPass, setNewPass] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const switchTab = (t) => { setTab(t); setInfoMsg(null); setPassMsg(null); setStep(0); setResetMsg(''); };

  const post = async (url, body, method = 'POST') => {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await r.json().catch(() => ({}));
    return { ok: r.ok, json };
  };

  const saveInfo = async () => {
    if (!info.ad_soyad.trim()) return setInfoMsg({ ok: false, text: 'Ad Soyad boş bırakılamaz.' });
    setInfoBusy(true); setInfoMsg(null);
    try {
      const { ok, json } = await post(`/api/personeller/${session.id}/profil`, { ad_soyad: info.ad_soyad, eposta: info.eposta }, 'PATCH');
      if (!ok) setInfoMsg({ ok: false, text: json.error || 'Kayıt başarısız.' });
      else {
        setInfoMsg({ ok: true, text: 'Bilgiler güncellendi.' });
        onSessionUpdate?.(prev => ({ ...prev, contact: info.ad_soyad, eposta: info.eposta }));
      }
    } catch { setInfoMsg({ ok: false, text: 'Sunucuya bağlanılamadı.' }); }
    setInfoBusy(false);
  };

  const changePass = async () => {
    if (!pass.current) return setPassMsg({ ok: false, text: 'Mevcut şifreyi girin.' });
    if (!pass.new1.trim()) return setPassMsg({ ok: false, text: 'Yeni şifre boş bırakılamaz.' });
    if (pass.new1 !== pass.new2) return setPassMsg({ ok: false, text: 'Yeni şifreler eşleşmiyor.' });
    setPassBusy(true); setPassMsg(null);
    try {
      const { ok, json } = await post(`/api/personeller/${session.id}/sifre-degistir`, { currentPassword: pass.current, newPassword: pass.new1 });
      if (!ok) setPassMsg({ ok: false, text: json.error || 'Şifre değiştirilemedi.' });
      else {
        setPassMsg({ ok: true, text: 'Şifre başarıyla değiştirildi.' });
        updateUserState?.(session.id, { password: pass.new1 });
        setPass({ current: '', new1: '', new2: '' });
      }
    } catch { setPassMsg({ ok: false, text: 'Sunucuya bağlanılamadı.' }); }
    setPassBusy(false);
  };

  const sendCode = async () => {
    if (!resetEmail.trim()) return setResetMsg('E-posta adresi girin.');
    setResetBusy(true); setResetMsg('');
    try {
      const { ok, json } = await post('/api/personeller-reset/send-code', { email: resetEmail });
      if (!ok) setResetMsg(json.error || 'Kod gönderilemedi.'); else setStep(1);
    } catch { setResetMsg('Sunucuya bağlanılamadı.'); }
    setResetBusy(false);
  };

  const verifyCode = async () => {
    if (!code.trim()) return setResetMsg('Kodu girin.');
    setResetBusy(true); setResetMsg('');
    try {
      const { ok, json } = await post('/api/verify-reset-code', { email: resetEmail, code });
      if (!ok || !json.valid) setResetMsg(json.error || 'Hatalı kod.'); else setStep(2);
    } catch { setResetMsg('Sunucuya bağlanılamadı.'); }
    setResetBusy(false);
  };

  const resetPass = async () => {
    if (!newPass.trim()) return setResetMsg('Yeni şifre boş bırakılamaz.');
    setResetBusy(true); setResetMsg('');
    try {
      const { ok, json } = await post('/api/personeller-reset/reset-password', { email: resetEmail, code, newPassword: newPass });
      if (!ok) setResetMsg(json.error || 'Sıfırlama başarısız.');
      else { setResetMsg(''); setPassMsg({ ok: true, text: 'Şifre e-posta ile sıfırlandı. Lütfen tekrar giriş yapın.' }); setStep(0); }
    } catch { setResetMsg('Sunucuya bağlanılamadı.'); }
    setResetBusy(false);
  };

  const name = session?.contact || session?.username || '';
  const hasMail = !!(session?.eposta || info.eposta);

  return (
    <div className="adm-layer" role="dialog" aria-modal="true" aria-label="Profilim">
      <div className="adm-scrim" onClick={onClose} />
      <div className="adm-sheet">
        <i className="adm-grip" />
        <header className="adm-sheet-head">
          <span className="adm-av adm-av-lg">{initialsOf(name)}</span>
          <div>
            <h2>{name}</h2>
            <p>@{session?.username} · {session?.role === 'admin' ? 'Yönetici' : 'Personel'}</p>
          </div>
          <button type="button" className="adm-x" onClick={onClose} aria-label="Kapat"><A.x size={18} /></button>
        </header>

        <div className="adm-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'info'} className={tab === 'info' ? 'is-on' : ''} onClick={() => switchTab('info')}><A.user size={17} /> Bilgilerim</button>
          <button type="button" role="tab" aria-selected={tab === 'pass'} className={tab === 'pass' ? 'is-on' : ''} onClick={() => switchTab('pass')}><A.key size={17} /> Şifre</button>
        </div>

        <div
          className="adm-sheet-body"
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.target?.tagName !== 'INPUT') return;
            e.preventDefault();
            if (tab === 'info') { if (!infoBusy) saveInfo(); }
            else if (step === 0 && e.target.closest('.adm-reset')) { if (!resetBusy) sendCode(); }
            else if (step === 1 && e.target.closest('.adm-reset')) { if (!resetBusy) verifyCode(); }
            else if (step === 2 && e.target.closest('.adm-reset')) { if (!resetBusy) resetPass(); }
            else if (!passBusy) changePass();
          }}
        >
          {tab === 'info' && (
            <>
              <label className="adm-field"><span>Ad Soyad</span>
                <input value={info.ad_soyad} onChange={e => setInfo(p => ({ ...p, ad_soyad: e.target.value }))} placeholder="Ad Soyad" />
              </label>
              <label className="adm-field"><span>Kullanıcı Adı <i>Değiştirilemez</i></span>
                <input value={session?.username || ''} readOnly className="is-ro" />
              </label>
              <label className="adm-field"><span>E-posta <i>İsteğe Bağlı</i></span>
                <input type="email" value={info.eposta} onChange={e => setInfo(p => ({ ...p, eposta: e.target.value }))} placeholder="ornek@eposta.com" />
              </label>
              <Note n={infoMsg} />
              <button type="button" className="adm-btn" onClick={saveInfo} disabled={infoBusy}>{infoBusy ? 'Kaydediliyor…' : 'Kaydet'}</button>
            </>
          )}

          {tab === 'pass' && (
            <>
              <h3 className="adm-h3">Mevcut Şifre ile Değiştir</h3>
              <PassField label="Mevcut Şifre" value={pass.current} onChange={v => setPass(p => ({ ...p, current: v }))} />
              <PassField label="Yeni Şifre" value={pass.new1} onChange={v => setPass(p => ({ ...p, new1: v }))} />
              <PassField label="Yeni Şifre (Tekrar)" value={pass.new2} onChange={v => setPass(p => ({ ...p, new2: v }))} />
              <Note n={passMsg} />
              <button type="button" className="adm-btn" onClick={changePass} disabled={passBusy}>{passBusy ? 'Değiştiriliyor…' : 'Şifreyi Değiştir'}</button>

              {hasMail && (
                <div className="adm-reset">
                  <h3 className="adm-h3"><A.mail size={16} /> Şifremi Unuttum</h3>
                  {step === 0 && (
                    <>
                      <label className="adm-field"><span>E-posta</span>
                        <input type="email" value={resetEmail} onChange={e => setResetEmail(e.target.value)} placeholder="e-posta adresiniz" />
                      </label>
                      {resetMsg && <p className="adm-note is-err"><A.alert size={16} /> {resetMsg}</p>}
                      <button type="button" className="adm-btn is-ghost" onClick={sendCode} disabled={resetBusy}>{resetBusy ? 'Gönderiliyor…' : 'Kod Gönder'}</button>
                    </>
                  )}
                  {step === 1 && (
                    <>
                      <p className="adm-hint"><b>{resetEmail}</b> adresine 6 haneli kod gönderildi.</p>
                      <label className="adm-field"><span>Doğrulama Kodu</span>
                        <input className="adm-code" value={code} onChange={e => setCode(e.target.value)} placeholder="······" maxLength={6} inputMode="numeric" />
                      </label>
                      {resetMsg && <p className="adm-note is-err"><A.alert size={16} /> {resetMsg}</p>}
                      <div className="adm-row">
                        <button type="button" className="adm-btn is-ghost" onClick={() => { setStep(0); setResetMsg(''); }}>Geri</button>
                        <button type="button" className="adm-btn" onClick={verifyCode} disabled={resetBusy}>{resetBusy ? '…' : 'Kodu Doğrula'}</button>
                      </div>
                    </>
                  )}
                  {step === 2 && (
                    <>
                      <PassField label="Yeni Şifre" value={newPass} onChange={setNewPass} />
                      {resetMsg && <p className="adm-note is-err"><A.alert size={16} /> {resetMsg}</p>}
                      <button type="button" className="adm-btn" onClick={resetPass} disabled={resetBusy}>{resetBusy ? 'Sıfırlanıyor…' : 'Şifreyi Sıfırla'}</button>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
