import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';

const LicenseContext = createContext(null);

export function LicenseProvider({ children }) {
  const [licenseStatus, setLicenseStatus] = useState(null);
  const [licenseLoading, setLicenseLoading] = useState(true);
  const mountedRef = useRef(true);

  const fetchLicenseStatus = useCallback(async (forceRefresh = false) => {
    try {
      const url = forceRefresh ? '/api/public/license/refresh' : '/api/public/license';
      const opts = forceRefresh ? { method: 'POST' } : { method: 'GET' };
      const res = await fetch(url, opts);
      if (!res.ok) return null;
      const data = await res.json();
      if (mountedRef.current && data && typeof data === 'object') {
        setLicenseStatus(data);
      }
      return data;
    } catch {
      return null;
    } finally {
      if (mountedRef.current) setLicenseLoading(false);
    }
  }, []);

  const refreshLicense = useCallback(async () => {
    return fetchLicenseStatus(true);
  }, [fetchLicenseStatus]);

  const activateLicense = useCallback(async (expectedKey) => {
    try {
      const res = await fetch('/api/public/license/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedKey: String(expectedKey || '').trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && data.status) {
        if (mountedRef.current) setLicenseStatus(data.status);
        return { ok: true, status: data.status };
      }
      if (data.status && mountedRef.current && res.status !== 409) {
        setLicenseStatus(data.status);
      }
      return {
        ok: false,
        code: data.code || 'ACTIVATION_FAILED',
        message: data.message || data.error || 'Lisans anahtarı doğrulanamadı.',
        status: data.status || null,
      };
    } catch {
      return {
        ok: false,
        code: 'SERVER_UNREACHABLE',
        message: 'Sunucuya bağlanılamadı. Lütfen tekrar deneyin.',
      };
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const origFetch = window.fetch.bind(window);

    window.fetch = async (input, init) => {
      const response = await origFetch(input, init);
      try {
        const reqUrl = typeof input === 'string' ? input : (input?.url || '');
        if (
          response.status === 403 &&
          reqUrl.includes('/api/') &&
          !reqUrl.includes('/api/public/license')
        ) {
          const clone = response.clone();
          clone.json().then((body) => {
            if (body && body.code === 'LICENSE_INVALID' && mountedRef.current) {
              if (body.details && typeof body.details === 'object') {
                setLicenseStatus(body.details);
              } else {
                origFetch('/api/public/license')
                  .then((r) => (r.ok ? r.json() : null))
                  .then((d) => { if (d && mountedRef.current) setLicenseStatus(d); })
                  .catch(() => {});
              }
            }
          }).catch(() => {});
        }
      } catch {
        // ignore wrapper errors
      }
      return response;
    };

    let active = true;
    origFetch('/api/public/license')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data === 'object') {
          setLicenseStatus(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLicenseLoading(false);
      });

    return () => {
      active = false;
      mountedRef.current = false;
      window.fetch = origFetch;
    };
  }, []);

  return (
    <LicenseContext.Provider value={{ licenseStatus, licenseLoading, refreshLicense, activateLicense, setLicenseStatus }}>
      {children}
    </LicenseContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useLicense = () => useContext(LicenseContext);
