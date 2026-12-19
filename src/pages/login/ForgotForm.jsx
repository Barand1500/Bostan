import { useEffect, useRef, useState } from 'react';
import { API_URL } from './helpers';
import { IcoAlert, IcoArrow, IcoBack, IcoCheck, IcoEye, IcoEyeOff, IcoLock, IcoMail } from './icons';

/* Şifremi unuttum: e-posta → 6 haneli kod → yeni şifre. Müşteri hesabı bulunamazsa personel hesabı denenir. */

const CODE_LEN = 6;
const CODE_TTL = 5 * 60; // sn — arka uç kodu 5 dk geçerli tutuyor
const RESEND_WAIT = 60;

function useCountdown() {
  const [end, setEnd] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!end) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [end]);
  const left = end ? Math.max(0, Math.ceil((end - now) / 1000)) : 0;
  return [left, (sec) => { setNow(Date.now()); setEnd(Date.now() + sec * 1000); }];
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const sendErrorText = (status) => ({
  404: 'Bu e-posta adresiyle kayıtlı bir hesap bulamadık.',
  429: 'Bugünlük e-posta gönderim sınırına ulaşıldı. Lütfen yarın tekrar deneyin.',
  503: 'E-posta servisi şu an çalışmıyor. Lütfen yöneticinizle iletişime geçin.',
}[status] || 'Kod gönderilemedi. Biraz sonra tekrar deneyin.');

function CodeBoxes({ value, onChange, disabled }) {
  const refs = useRef([]);
  const chars = Array.from({ length: CODE_LEN }, (_, i) => value[i] || '');
  const setAt = (i, ch) => {
    const arr = chars.slice();
    arr[i] = ch;
    onChange(arr.join('').slice(0, CODE_LEN));
  };
  const onInput = (i, e) => {
    const digits = e.target.value.replace(/\D/g, '');
    if (!digits) { setAt(i, ''); return; }
    if (digits.length > 1) { // yapıştırma / otomatik doldurma
      const merged = (chars.slice(0, i).join('') + digits).slice(0, CODE_LEN);
      onChange(merged);
      refs.current[Math.min(merged.length, CODE_LEN - 1)]?.focus();
      return;
    }
    setAt(i, digits);
    if (i < CODE_LEN - 1) refs.current[i + 1]?.focus();
  };
  const onKey = (i, e) => {
    if (e.key === 'Backspace' && !chars[i] && i > 0) { refs.current[i - 1]?.focus(); setAt(i - 1, ''); e.preventDefault(); }
    if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
    if (e.key === 'ArrowRight' && i < CODE_LEN - 1) refs.current[i + 1]?.focus();
  };
  return (
    <div className="lx-code" role="group" aria-label="6 haneli doğrulama kodu">
      {chars.map((c, i) => (
        <input
          key={i}
          className={c ? 'is-filled' : ''}
          ref={(el) => { refs.current[i] = el; }}
          value={c}
          onChange={(e) => onInput(i, e)}
          onKeyDown={(e) => onKey(i, e)}
          onFocus={(e) => e.target.select()}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={CODE_LEN}
          disabled={disabled}
          aria-label={`${i + 1}. hane`}
          autoFocus={i === 0}
        />
      ))}
    </div>
  );
}

export default function ForgotForm({ initialEmail, onBack, onDone }) {
  const [step, setStep] = useState('email'); // email → code → pass → done
  const [email, setEmail] = useState(initialEmail);
  const [kind, setKind] = useState('customer'); // müşteri mi personel mi
  const [code, setCode] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ttl, startTtl] = useCountdown();
  const [wait, startWait] = useCountdown();

  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  const sendCode = async () => {
    setError('');
    const mail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(mail)) { setError('Geçerli bir e-posta adresi yazın.'); return; }
    setBusy(true);
    try {
      // Önce müşteri hesabı, bulunamazsa personel hesabı
      let res = await post(`${API_URL}/send-reset-code`, { email: mail });
      let k = 'customer';
      if (res.status === 404) { res = await post(`${API_URL}/personeller-reset/send-code`, { email: mail }); k = 'staff'; }
      if (!res.ok) { setError(sendErrorText(res.status)); return; }
      setKind(k);
      setCode('');
      setStep('code');
      startTtl(CODE_TTL);
      startWait(RESEND_WAIT);
    } catch {
      setError('Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setError('');
    if (code.length !== CODE_LEN) { setError('Kodun 6 hanesini de girin.'); return; }
    if (ttl === 0) { setError('Kodun süresi doldu. Yeni kod isteyin.'); return; }
    if (kind === 'staff') { setStep('pass'); return; } // personel kodu son adımda doğrulanır
    setBusy(true);
    try {
      const res = await post(`${API_URL}/verify-reset-code`, { email: email.trim(), code });
      if (res.ok) setStep('pass');
      else setError('Kod hatalı ya da süresi dolmuş.');
    } catch {
      setError('Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.');
    } finally {
      setBusy(false);
    }
  };

  const savePass = async () => {
    setError('');
    if (pass.length < 6) { setError('Yeni şifre en az 6 karakter olmalı.'); return; }
    if (pass !== pass2) { setError('İki şifre birbiriyle aynı değil.'); return; }
    setBusy(true);
    try {
      const url = kind === 'staff' ? `${API_URL}/personeller-reset/reset-password` : `${API_URL}/reset-password`;
      const res = await post(url, { email: email.trim(), code, newPassword: pass });
      if (res.ok) { setStep('done'); return; }
      if (res.status === 400) { setStep('code'); setError('Kod hatalı ya da süresi dolmuş. Kontrol edip tekrar deneyin.'); return; }
      setError('Şifre güncellenemedi. Biraz sonra tekrar deneyin.');
    } catch {
      setError('Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.');
    } finally {
      setBusy(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (busy) return;
    if (step === 'email') sendCode();
    else if (step === 'code') verify();
    else if (step === 'pass') savePass();
    else onDone(email.trim());
  };

  const stepNo = { email: 1, code: 2, pass: 3, done: 3 }[step];

  return (
    <form className={`lx-form lx-forgot lx-swap${error ? ' has-error' : ''}`} onSubmit={submit} noValidate>
      <div className="lx-top">
        <button type="button" className="lx-back" onClick={onBack}><IcoBack size={16} /> Girişe dön</button>
        <span className="lx-steps" role="img" aria-label={`Adım ${stepNo} / 3`}>
          {[1, 2, 3].map((n) => <i key={n} className={n <= stepNo ? 'is-on' : ''} />)}
        </span>
      </div>

      {step === 'email' && (
        <div className="lx-step" key="email">
          <h1 className="lx-h">Şifrenizi mi unuttunuz?</h1>
          <p className="lx-p">Hesabınızdaki e-posta adresini yazın, size 6 haneli bir kod gönderelim.</p>
          <label className="lx-field">
            <span className="lx-label"><b>E-posta adresiniz</b></span>
            <span className="lx-input">
              <IcoMail size={19} />
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ornek@eposta.com" autoComplete="email" autoCapitalize="none" spellCheck={false} autoFocus />
            </span>
          </label>
        </div>
      )}

      {step === 'code' && (
        <div className="lx-step" key="code">
          <h1 className="lx-h">Kodu yazın</h1>
          <p className="lx-p lx-sent"><IcoMail size={16} /> <span><b>{email.trim()}</b> adresine gönderdik.</span></p>
          <CodeBoxes value={code} onChange={setCode} disabled={busy} />
          <div className="lx-code-meta">
            <span className={ttl < 60 ? 'is-low' : ''}>{ttl > 0 ? `Kod ${mmss(ttl)} geçerli` : 'Kodun süresi doldu'}</span>
            <button type="button" className="lx-inline" disabled={wait > 0 || busy} onClick={sendCode}>
              {wait > 0 ? `Tekrar gönder (${mmss(wait)})` : 'Kodu tekrar gönder'}
            </button>
          </div>
          <button type="button" className="lx-inline lx-change" onClick={() => { setStep('email'); setError(''); }}>E-postayı değiştir</button>
        </div>
      )}

      {step === 'pass' && (
        <div className="lx-step" key="pass">
          <h1 className="lx-h">Yeni şifrenizi belirleyin</h1>
          <label className="lx-field">
            <span className="lx-label"><b>Yeni şifre</b></span>
            <span className="lx-input">
              <IcoLock size={19} />
              <input type={show ? 'text' : 'password'} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" autoFocus />
              <button type="button" className="lx-toggle" tabIndex={-1} onClick={() => setShow((v) => !v)} aria-label={show ? 'Şifreyi gizle' : 'Şifreyi göster'} aria-pressed={show}>
                {show ? <IcoEyeOff size={19} /> : <IcoEye size={19} />}
              </button>
            </span>
          </label>
          <label className="lx-field">
            <span className="lx-label"><b>Yeni şifre (tekrar)</b></span>
            <span className="lx-input">
              <IcoLock size={19} />
              <input type={show ? 'text' : 'password'} value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" />
            </span>
          </label>
          <ul className="lx-rules">
            <li className={pass.length >= 6 ? 'is-ok' : ''}><span><IcoCheck size={12} stroke={3.4} /></span> En az 6 karakter</li>
            <li className={pass && pass === pass2 ? 'is-ok' : ''}><span><IcoCheck size={12} stroke={3.4} /></span> İki şifre aynı</li>
          </ul>
        </div>
      )}

      {step === 'done' && (
        <div className="lx-step lx-done" key="done">
          <span className="lx-done-badge">
            <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </span>
          <h1 className="lx-h">Şifreniz yenilendi</h1>
          <p className="lx-p">Artık yeni şifrenizle giriş yapabilirsiniz.</p>
        </div>
      )}

      {error && <p className="lx-error" role="alert"><IcoAlert size={18} /> <span>{error}</span></p>}

      <button className="lx-btn" type="submit" disabled={busy}>
        <span>{busy ? 'Bir saniye…' : { email: 'Kod gönder', code: 'Doğrula', pass: 'Şifremi yenile', done: 'Giriş yap' }[step]}</span>
        <i className="lx-btn-arrow">{busy ? <b className="lx-dots"><u /><u /><u /></b> : <IcoArrow size={20} stroke={2.4} />}</i>
      </button>
    </form>
  );
}
