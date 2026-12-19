import { useState, useEffect, useCallback } from 'react';
import { useLicense } from '../context/LicenseContext';

function formatDateTimeTr(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });
}

function formatDateTr(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });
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

export default function LicenseSettingsTab() {
  const { setLicenseStatus } = useLicense();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [info, setInfo] = useState(null);
  const [expectedKey, setExpectedKey] = useState('');
  const [toast, setToast] = useState(null); // { ok, text }

  const showToast = useCallback((ok, text) => {
    setToast({ ok, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadInfo = useCallback(async () => {
    try {
      const res = await fetch('/api/license/info', { credentials: 'include' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(false, data.error || 'Lisans bilgileri alınamadı.');
        return;
      }
      setInfo(data);
      setExpectedKey(data.fields?.expectedKey || '');
      if (data.status && setLicenseStatus) setLicenseStatus(data.status);
    } catch {
      showToast(false, 'Sunucuya bağlanılamadı.');
    } finally {
      setLoading(false);
    }
  }, [setLicenseStatus, showToast]);

  useEffect(() => {
    let active = true;
    fetch('/api/license/info', { credentials: 'include' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok) {
          showToast(false, data.error || 'Lisans bilgileri alınamadı.');
          return;
        }
        setInfo(data);
        setExpectedKey(data.fields?.expectedKey || '');
        if (data.status && setLicenseStatus) setLicenseStatus(data.status);
      })
      .catch(() => {
        if (active) showToast(false, 'Sunucuya bağlanılamadı.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [setLicenseStatus, showToast]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await fetch('/api/public/license/refresh', { method: 'POST' });
      await loadInfo();
      showToast(true, 'Lisans durumu güncellendi.');
    } catch {
      showToast(false, 'Durum yenilenemedi.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const trimmed = expectedKey.trim();
    if (!trimmed) {
      showToast(false, 'Lisans anahtarı boş olamaz.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/license/info', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ expectedKey: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(false, data.message || data.error || 'Lisans anahtarı doğrulanamadı.');
        return;
      }
      setInfo({ fields: data.fields, status: data.status, usage: data.usage });
      setExpectedKey(data.fields?.expectedKey || trimmed);
      if (data.status && setLicenseStatus) setLicenseStatus(data.status);
      showToast(true, 'Lisans anahtarı doğrulandı ve kaydedildi.');
    } catch {
      showToast(false, 'Sunucuya bağlanılamadı.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="card settings-card" style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
        Lisans bilgileri yükleniyor...
      </div>
    );
  }

  const status = info?.status || null;
  const activeStaffCount = info?.usage?.activeStaffCount ?? 0;
  const features = status?.features || {};
  const maxUsers = features.maxUsers;
  const demo = features.demo;
  const security = features.security;

  const badge = !status?.enabled
    ? { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1', text: 'Kapalı' }
    : status.valid
      ? { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', text: status.graceActive ? 'Çalışıyor (Tolerans)' : 'Çalışıyor' }
      : { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca', text: 'Geçersiz' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {toast && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 10001,
            padding: '12px 18px',
            borderRadius: '12px',
            fontWeight: 600,
            fontSize: '13px',
            boxShadow: '0 10px 25px rgba(0,0,0,0.15)',
            background: toast.ok ? '#ecfdf5' : '#fef2f2',
            color: toast.ok ? '#065f46' : '#991b1b',
            border: `1px solid ${toast.ok ? '#6ee7b7' : '#fca5a5'}`,
          }}
        >
          {toast.ok ? '✅ ' : '⚠️ '}{toast.text}
        </div>
      )}

      <div className="card settings-card" style={{ padding: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', borderBottom: '1px solid #f1f5f9', paddingBottom: '16px', marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <h2 className="toolbar-title" style={{ margin: 0 }}>🔐 Lisans Bilgileri</h2>
            <span style={{ padding: '4px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 700, background: badge.bg, color: badge.color, border: `1px solid ${badge.border}` }}>
              {badge.text}
            </span>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#fff', color: '#334155', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}
          >
            {refreshing ? 'Kontrol ediliyor...' : '↻ Durumu Yenile'}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px', marginBottom: '18px' }}>
          {[
            ['Firma', status?.companyName || '—'],
            ['Ürün / Paket', [status?.productName, status?.packageName].filter(Boolean).join(' / ') || '—'],
            ['Lisanslı Alan Adı', status?.domain || '—'],
            ['Başlangıç', formatDateTr(status?.startsAt)],
            ['Kalan Süre / Bitiş', getRemainingText(status)],
            ['Son Kontrol', formatDateTimeTr(status?.checkedAt)],
          ].map(([label, value]) => (
            <div key={label} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '4px' }}>{label}</div>
              <div style={{ fontSize: '14px', fontWeight: 600, color: '#0f172a', wordBreak: 'break-word' }}>{value}</div>
            </div>
          ))}
        </div>

        {status?.message && (
          <div style={{ fontSize: '13px', color: '#475569', background: '#f8fafc', borderRadius: '8px', padding: '10px 12px', border: '1px solid #e2e8f0' }}>
            <strong>Durum Mesajı:</strong> {status.message}
          </div>
        )}
      </div>

      {/* Şablonda aktif olan opsiyonel özellikler */}
      {(maxUsers != null || demo?.active || security?.enabled) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
          {maxUsers != null && (
            <div className="card settings-card" style={{ padding: '20px' }}>
              <div style={{ fontWeight: 700, fontSize: '14px', color: '#0f172a', marginBottom: '8px' }}>👥 Kullanıcı Limiti</div>
              <div style={{ fontSize: '22px', fontWeight: 800, color: activeStaffCount >= maxUsers ? '#dc2626' : '#059669' }}>
                {activeStaffCount} / {maxUsers}
              </div>
              <div style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>Aktif panel personeli / paket limiti</div>
              <div style={{ height: '8px', borderRadius: '999px', background: '#e2e8f0', marginTop: '10px', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${Math.min(100, Math.round((activeStaffCount / Math.max(1, maxUsers)) * 100))}%`, background: activeStaffCount >= maxUsers ? '#dc2626' : '#059669' }} />
              </div>
            </div>
          )}

          {demo?.active && (
            <div className="card settings-card" style={{ padding: '20px' }}>
              <div style={{ fontWeight: 700, fontSize: '14px', color: '#92400e', marginBottom: '8px' }}>⏳ Lisans Türü (Demo)</div>
              <div style={{ fontSize: '18px', fontWeight: 800, color: '#b45309' }}>
                {demo.remainingDays != null ? `${demo.remainingDays} gün kaldı` : 'Aktif Demo'}
              </div>
              {demo.days != null && (
                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>Tanımlı demo süresi: {demo.days} gün</div>
              )}
            </div>
          )}

          {security?.enabled && (
            <div className="card settings-card" style={{ padding: '20px' }}>
              <div style={{ fontWeight: 700, fontSize: '14px', color: '#0f172a', marginBottom: '10px' }}>🛡️ Güvenlik Politikası</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', color: '#334155' }}>
                <div><strong>IP Kısıtlama:</strong> {security.ipRestriction ? 'Açık' : 'Kapalı'}</div>
                {security.ipRestriction && security.allowedIps?.length > 0 && (
                  <div><strong>İzinli IP:</strong> {security.allowedIps.join(', ')}</div>
                )}
                <div><strong>Çevrimdışı Tolerans:</strong> {security.onlineVerification && security.verificationPeriodDays != null ? `${security.verificationPeriodDays} gün` : 'Varsayılan (24 saat)'}</div>
                {security.maxDevices != null && <div><strong>Maks. Cihaz:</strong> {security.maxDevices}</div>}
                {security.macCheck && <div><strong>MAC Kontrolü:</strong> Açık</div>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Lisans Anahtarı Güncelleme */}
      <div className="card settings-card" style={{ padding: '24px' }}>
        <h3 style={{ margin: '0 0 6px', fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>🔑 Lisans Anahtarı</h3>
        <p style={{ margin: '0 0 14px', fontSize: '13px', color: '#64748b' }}>
          Yeni lisans anahtarınız kaydedilmeden önce lisans sunucusundan doğrulanır; geçersiz anahtar kaydedilmez.
        </p>
        <form onSubmit={handleSave} style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            value={expectedKey}
            onChange={(e) => setExpectedKey(e.target.value)}
            placeholder="XXXX-XXXX-XXXX-XXXX"
            autoComplete="off"
            style={{ flex: '1 1 280px', padding: '11px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '14px' }}
          />
          <button
            type="submit"
            disabled={saving}
            style={{ padding: '11px 20px', borderRadius: '10px', border: 'none', background: '#059669', color: '#fff', fontWeight: 700, fontSize: '14px', cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1 }}
          >
            {saving ? 'Doğrulanıyor...' : 'Kaydet ve Doğrula'}
          </button>
        </form>
      </div>
    </div>
  );
}
