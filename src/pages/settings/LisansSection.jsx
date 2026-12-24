import { useCallback, useEffect, useState } from 'react';
import { useLicense } from '../../context/LicenseContext';
import { I } from './icons';
import { useSection, useNotify } from './registry';
import { Card, SectionHead, Spinner } from './ui';

const TZ = 'Europe/Istanbul';

function formatDateTimeTr(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleString('tr-TR', { timeZone: TZ });
}

function formatDateTr(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('tr-TR', { timeZone: TZ });
}

function getRemainingText(status) {
  if (!status) return '—';
  if (status.unlimited) return 'Süresiz';
  if (!status.expiresAt) return '—';
  const exp = new Date(status.expiresAt);
  if (isNaN(exp.getTime())) return String(status.expiresAt);
  const diff = Math.ceil((exp.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
  const dateStr = formatDateTr(status.expiresAt);
  if (diff < 0) return `Süresi doldu (${dateStr})`;
  if (diff === 0) return `Son gün (${dateStr})`;
  return `${diff} gün kaldı (${dateStr})`;
}

/** Lisans durumu ve anahtarı (yalnızca yönetici). Doğrulama mantığı LicenseSettingsTab ile aynıdır. */
export default function LisansSection() {
  const { setLicenseStatus } = useLicense();
  const notify = useNotify();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [info, setInfo] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [expectedKey, setExpectedKey] = useState('');

  const apply = useCallback((data) => {
    setInfo(data);
    setExpectedKey(data.fields?.expectedKey || '');
    if (data.status && setLicenseStatus) setLicenseStatus(data.status);
  }, [setLicenseStatus]);

  const loadInfo = useCallback(async () => {
    setLoadErr('');
    try {
      const res = await fetch('/api/license/info', { credentials: 'include' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setLoadErr(data.error || 'Lisans bilgileri alınamadı.'); return false; }
      apply(data);
      return true;
    } catch {
      setLoadErr('Sunucuya bağlanılamadı.');
      return false;
    } finally {
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => {
    let live = true;
    fetch('/api/license/info', { credentials: 'include' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!live) return;
        if (!res.ok) setLoadErr(data.error || 'Lisans bilgileri alınamadı.');
        else apply(data);
      })
      .catch(() => { if (live) setLoadErr('Sunucuya bağlanılamadı.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [apply]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const r = await fetch('/api/public/license/refresh', { method: 'POST' });
      const ok = await loadInfo();
      if (r.ok && ok) notify({ ok: true, text: 'Lisans durumu güncellendi.' });
      else notify({ ok: false, text: 'Lisans durumu yenilenemedi.' });
    } catch {
      notify({ ok: false, text: 'Durum yenilenemedi.' });
    } finally {
      setRefreshing(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const trimmed = expectedKey.trim();
    if (!trimmed) { notify({ ok: false, text: 'Lisans anahtarı boş olamaz.' }); return; }
    setSaving(true);
    try {
      const res = await fetch('/api/license/info', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ expectedKey: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) { notify({ ok: false, text: data.message || data.error || 'Lisans anahtarı doğrulanamadı.' }); return; }
      setInfo({ fields: data.fields, status: data.status, usage: data.usage });
      setExpectedKey(data.fields?.expectedKey || trimmed);
      if (data.status && setLicenseStatus) setLicenseStatus(data.status);
      notify({ ok: true, text: 'Lisans anahtarı doğrulandı ve kaydedildi.' });
    } catch {
      notify({ ok: false, text: 'Sunucuya bağlanılamadı.' });
    } finally {
      setSaving(false);
    }
  };

  const status = info?.status || null;
  const activeStaffCount = info?.usage?.activeStaffCount ?? 0;
  const features = status?.features || {};
  const maxUsers = features.maxUsers;
  const demo = features.demo;
  const security = features.security;

  const badge = !status?.enabled
    ? { tone: 'mute', text: 'Kapalı' }
    : status.valid
      ? { tone: 'ok', text: status.graceActive ? 'Çalışıyor (tolerans)' : 'Çalışıyor' }
      : { tone: 'bad', text: 'Geçersiz' };

  useSection('lisans', { summary: loading ? '' : (status ? badge.text : 'Durum alınamadı') });

  const rows = [
    ['Firma', status?.companyName || '—'],
    ['Ürün / Paket', [status?.productName, status?.packageName].filter(Boolean).join(' / ') || '—'],
    ['Lisanslı Alan Adı', status?.domain || '—'],
    ['Başlangıç', formatDateTr(status?.startsAt)],
    ['Kalan Süre / Bitiş', getRemainingText(status)],
    ['Son Kontrol', formatDateTimeTr(status?.checkedAt)],
  ];
  const doluluk = maxUsers ? Math.min(100, Math.round((activeStaffCount / Math.max(1, maxUsers)) * 100)) : 0;

  return (
    <>
      <SectionHead id="lisans" icon="shield" title="Lisans" desc="Ürün lisansınızın durumu ve anahtarı."
        actions={(
          <button type="button" className="st-btn is-ghost is-sm" onClick={handleRefresh} disabled={refreshing || loading}>
            {refreshing ? <Spinner size={16} /> : <I.refresh size={16} />}Durumu Yenile
          </button>
        )} />

      {loading ? <div className="st-skel is-grid"><i /><i /><i /></div> : (
        <>
          {status && (
            <Card title="Lisans Bilgileri" right={<span className={`st-badge is-${badge.tone}`}>{badge.text}</span>} className="st-lic">
              <dl className="st-kv">
                {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
              {status.message && <p className="st-lic-msg"><b>Durum Mesajı</b>{status.message}</p>}
            </Card>
          )}

          {status && (maxUsers != null || demo?.active || security?.enabled) && (
            <div className="st-lic-feats">
              {maxUsers != null && (
                <Card title="Kullanıcı limiti" sub="Aktif panel personeli / paket limiti">
                  <div className="st-meter">
                    <b className={activeStaffCount >= maxUsers ? 'is-bad' : ''}>{activeStaffCount}<small> / {maxUsers}</small></b>
                    <div className="st-meter-bar"><i className={activeStaffCount >= maxUsers ? 'is-bad' : ''} style={{ width: `${doluluk}%` }} /></div>
                  </div>
                </Card>
              )}
              {demo?.active && (
                <Card title="Lisans türü: demo">
                  <div className="st-meter"><b>{demo.remainingDays != null ? `${demo.remainingDays} gün kaldı` : 'Aktif demo'}</b></div>
                  {demo.days != null && <p className="st-hint">Tanımlı demo süresi: {demo.days} gün</p>}
                </Card>
              )}
              {security?.enabled && (
                <Card title="Güvenlik Politikası">
                  <ul className="st-sec">
                    <li><span>IP kısıtlama</span><b>{security.ipRestriction ? 'Açık' : 'Kapalı'}</b></li>
                    {security.ipRestriction && security.allowedIps?.length > 0 && <li><span>İzinli IP</span><b>{security.allowedIps.join(', ')}</b></li>}
                    <li><span>Çevrimdışı tolerans</span><b>{security.onlineVerification && security.verificationPeriodDays != null ? `${security.verificationPeriodDays} gün` : 'Varsayılan (24 saat)'}</b></li>
                    {security.maxDevices != null && <li><span>Maks. cihaz</span><b>{security.maxDevices}</b></li>}
                    {security.macCheck && <li><span>MAC kontrolü</span><b>Açık</b></li>}
                  </ul>
                </Card>
              )}
            </div>
          )}

          <Card info={loadErr ? { tone: 'bad', text: loadErr } : null} title="Lisans Anahtarı" sub="Yeni anahtar kaydedilmeden önce lisans sunucusundan doğrulanır; geçersiz anahtar kaydedilmez.">
            <form className="st-keyform" onSubmit={handleSave} id="st-f-lisansanahtar">
              <label className="bx-fl st-keyform-f">
                <span className="bx-fl-lbl">Lisans Anahtarı</span>
                <input className="st-input is-key" value={expectedKey} onChange={e => setExpectedKey(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="off" aria-label="Lisans Anahtarı" />
              </label>
              <button type="submit" className="st-btn" disabled={saving}>{saving && <Spinner size={16} />}Kaydet ve Doğrula</button>
            </form>
          </Card>
        </>
      )}
    </>
  );
}
