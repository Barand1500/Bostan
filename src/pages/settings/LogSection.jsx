import { useEffect, useState } from 'react';
import { I } from './icons';
import { useNotify, useSection } from './registry';
import { Card, Confirm, Empty, SectionHead, Spinner } from './ui';

const MODULES = [
  { id: 'all', label: 'Tümü', icon: 'clock' },
  { id: 'urun', label: 'Ürünler', icon: 'package' },
  { id: 'siparis', label: 'Siparişler', icon: 'receipt' },
  { id: 'musteri', label: 'Müşteriler', icon: 'users' },
  { id: 'kullanici', label: 'Kullanıcılar', icon: 'shield' },
  { id: 'ayar', label: 'Ayarlar', icon: 'sliders' },
  { id: 'oturum', label: 'Oturum', icon: 'key' },
];

const MODULE_META = Object.fromEntries(MODULES.map(m => [m.id, m]));

const ROLE_LABEL = {
  admin: 'Yönetici',
  staff: 'Personel',
  musteri: 'Müşteri',
  sistem: 'Sistem',
};

const PAGE_SIZE = 50;

function formatLogTime(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function fmtQty(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return String(n ?? '—');
  return num.toLocaleString('tr-TR', { maximumFractionDigits: 3 });
}

/** İşlem Geçmişi (Log): yalnızca yönetici görebilir */
export default function LogSection() {
  const notify = useNotify();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [modul, setModul] = useState('all');
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const next = q.trim();
    if (next === debouncedQ) return undefined;
    const t = setTimeout(() => { setLoading(true); setDebouncedQ(next); }, 250);
    return () => clearTimeout(t);
  }, [q, debouncedQ]);

  useEffect(() => {
    let alive = true;
    const qs = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: '0',
      modul,
      ...(debouncedQ ? { q: debouncedQ } : {}),
    });
    fetch(`/api/loglar?${qs.toString()}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!alive) return;
        if (!res.ok) {
          setError(data.error || 'İşlem kayıtları yüklenemedi.');
          setItems([]);
          setTotal(0);
          setHasMore(false);
        } else {
          setError('');
          setItems(Array.isArray(data.items) ? data.items : []);
          setTotal(Number(data.total || 0));
          setHasMore(!!data.hasMore);
        }
      })
      .catch(() => { if (alive) setError('Sunucuya bağlanılamadı.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [modul, debouncedQ, reloadTick]);

  const refresh = () => {
    setLoading(true);
    setReloadTick(t => t + 1);
  };

  const loadMore = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const qs = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(items.length),
        modul,
        ...(debouncedQ ? { q: debouncedQ } : {}),
      });
      const res = await fetch(`/api/loglar?${qs.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const list = Array.isArray(data.items) ? data.items : [];
        setItems(prev => [...prev, ...list]);
        setTotal(Number(data.total || 0));
        setHasMore(!!data.hasMore);
      }
    } catch {
      notify({ ok: false, text: 'Daha fazla kayıt yüklenemedi.' });
    }
    setLoadingMore(false);
  };

  useSection('log', {
    dirty: false,
    saving: false,
    summary: total > 0 ? `${total} kayıt` : 'Kayıt yok',
  });

  const handleClearOld = async () => {
    setClearing(true);
    try {
      const res = await fetch('/api/loglar?gun=90', { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify({ ok: true, text: data.deleted > 0 ? `${data.deleted} eski kayıt temizlendi.` : '90 günden eski kayıt bulunamadı.' });
        setConfirmClear(false);
        refresh();
      } else {
        notify({ ok: false, text: data.error || 'Temizlenemedi.' });
      }
    } catch {
      notify({ ok: false, text: 'Sunucu hatası.' });
    }
    setClearing(false);
  };

  return (
    <>
      <SectionHead
        id="log"
        icon="clock"
        title="İşlem Geçmişi"
        desc="Panelde yapılan ürün, sipariş, müşteri, kullanıcı ve ayar değişikliklerinin kaydı."
        actions={(
          <>
            <button type="button" className="st-btn is-ghost is-sm" onClick={() => setConfirmClear(true)} disabled={loading || total === 0}>
              <I.trash size={15} />Eski Kayıtları Temizle
            </button>
            <button type="button" className="st-btn is-soft is-sm" onClick={refresh} disabled={loading}>
              {loading ? <Spinner size={15} /> : <I.refresh size={15} />}Yenile
            </button>
          </>
        )}
      />

      <Card className="st-log-card" id="st-f-loglar">
        <div className="st-log-tools">
          <div className="st-addbar-f is-combo st-log-search">
            <span>Kayıt Ara</span>
            <I.search size={16} className="st-addbar-ico" />
            <input
              type="search"
              className="st-input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Kullanıcı, ürün, müşteri veya işlem ara…"
              aria-label="İşlem kayıtlarında ara"
            />
            {q && (
              <button type="button" className="st-addbar-clr" onClick={() => setQ('')} aria-label="Temizle">
                <I.x size={14} />
              </button>
            )}
          </div>
          <div className="st-log-mods" role="tablist" aria-label="Modül Filtresi">
            {MODULES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={modul === m.id}
                className={`st-log-chip${modul === m.id ? ' is-on' : ''}`}
                onClick={() => { setLoading(true); setModul(m.id); }}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <Empty icon="warn" title="Kayıtlar Alınamadı" text={error}>
            <button type="button" className="st-btn is-soft is-sm" onClick={refresh}>
              <I.refresh size={15} />Tekrar Dene
            </button>
          </Empty>
        ) : loading ? (
          <div className="st-skel"><i /><i /><i /><i /></div>
        ) : items.length === 0 ? (
          <Empty
            icon="clock"
            title={debouncedQ || modul !== 'all' ? 'Eşleşen Kayıt Yok' : 'Henüz İşlem Kaydı Yok'}
            text={debouncedQ || modul !== 'all' ? 'Filtreyi veya arama metnini değiştirip tekrar deneyin.' : 'Panelde ürün, sipariş, müşteri, kullanıcı veya ayar işlemi yapıldığında burada listelenir.'}
          />
        ) : (
          <>
            <div className="st-log-meta">
              <span>Toplam <b>{total}</b> kayıt{items.length < total ? ` · ilk ${items.length} gösteriliyor` : ''}</span>
            </div>
            <ul className="st-log-list">
              {items.map((item) => {
                const meta = MODULE_META[item.modul] || { label: item.modul, icon: 'info' };
                const Ic = I[meta.icon] || I.info;
                const stokList = Array.isArray(item.detay?.stokDusumleri) ? item.detay.stokDusumleri : null;
                const diffList = Array.isArray(item.detay?.degisimler) ? item.detay.degisimler : null;
                return (
                  <li key={item.id} className="st-log-row">
                    <span className={`st-log-ico is-${item.modul}`} aria-hidden="true"><Ic size={17} /></span>
                    <div className="st-log-body">
                      <div className="st-log-top">
                        <b>{item.ozet}</b>
                        <time dateTime={item.tarih}>{formatLogTime(item.tarih)}</time>
                      </div>
                      <div className="st-log-sub">
                        <span className="st-tag">{meta.label}</span>
                        <span className="st-log-who">{item.kullaniciAdi}</span>
                        <span className="st-log-role">{ROLE_LABEL[item.rol] || item.rol}</span>
                      </div>
                      {diffList && diffList.length > 0 && (
                        <div className="st-log-chips">
                          {diffList.map((d, idx) => <span key={idx}>{d}</span>)}
                        </div>
                      )}
                      {stokList && stokList.length > 0 && (
                        <div className="st-log-chips">
                          {stokList.map((s, idx) => (
                            <span key={`${s.urun}-${idx}`}>
                              {s.urun}: {fmtQty(s.eski)} → {fmtQty(s.yeni)} (−{fmtQty(s.dusulen)}){s.stokYokYapildi ? ' · Stokta Yok' : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {hasMore && (
              <div className="st-log-more">
                <button
                  type="button"
                  className="st-btn is-ghost is-sm"
                  disabled={loadingMore}
                  onClick={loadMore}
                >
                  {loadingMore ? <Spinner size={15} /> : null}
                  {loadingMore ? 'Yükleniyor…' : 'Daha Fazla Göster'}
                </button>
              </div>
            )}
          </>
        )}
      </Card>

      {confirmClear && (
        <Confirm
          danger
          title="Eski Kayıtlar Temizlensin mi?"
          text="90 günden daha eski işlem geçmişi kayıtları kalıcı olarak silinecek. Son 90 gün korunur."
          confirmLabel="Evet, Temizle"
          busy={clearing}
          onConfirm={handleClearOld}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </>
  );
}
