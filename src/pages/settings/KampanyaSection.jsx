import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import {
  DUYURU_TONLAR,
  HERO_TEMALAR,
  campaignState,
  createBlankCampaign,
  localTodayIso,
  parseKampanya,
} from '../../utils/kampanya';
import { resolveGorselUrl } from '../../utils/gorselUrl';
import { AnnouncementBar, CampaignHero } from '../customer/CampaignBanner';
import { I } from './icons';
import { useNotify, useSection } from './registry';
import { Card, Field, SectionHead, Switch } from './ui';

const STATE_BADGE = {
  aktif: { label: 'Yayında', cls: 'is-ok' },
  planli: { label: 'Planlandı', cls: 'is-info' },
  bitti: { label: 'Süresi Doldu', cls: 'is-warn' },
  pasif: { label: 'Pasif', cls: 'is-mute' },
};

const WD = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];

function toIso(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function fmtShortIso(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
}
function addDaysIso(baseIso, days) {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return toIso(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

const QUICK_COLORS = [
  '#4f63e0', '#2563eb', '#0ea5e9', '#0f766e', '#10b981', '#16a34a',
  '#eab308', '#f59e0b', '#ea580c', '#dc2626', '#db2777', '#7c3aed',
  '#1e293b', '#0f172a',
];

function hexToHsv(hex) {
  const clean = /^#[0-9a-f]{6}$/i.test(hex || '') ? hex.slice(1) : '4f63e0';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return { h: Math.round(h), s: max === 0 ? 0 : d / max, v: max };
}

function hsvToHex(h, s, v) {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r; let g; let b;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return '#' + [r + m, g + m, b + m].map((n) => Math.round(n * 255).toString(16).padStart(2, '0')).join('');
}

/** Tüm tarayıcılarda (Firefox, Chrome, Safari) birebir aynı görünen özel renk seçici */
function ColorWheelPicker({ active, color, onPick, label = 'Özel renk seç' }) {
  const [open, setOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState('');
  const wrapRef = useRef(null);
  const padRef = useRef(null);
  const safeColor = /^#[0-9a-f]{6}$/i.test(color || '') ? color.toLowerCase() : '#4f63e0';
  const hsv = useMemo(() => hexToHsv(safeColor), [safeColor]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  const pickFromPad = (e) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const s = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    onPick(hsvToHex(hsv.h, s, v));
  };

  const onPadDown = (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pickFromPad(e);
  };

  return (
    <div className="st-cw-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`st-colorwheel${active ? ' is-on' : ''}`}
        title={label}
        aria-label={label}
        aria-expanded={open}
        onClick={() => { setHexDraft(safeColor); setOpen((o) => !o); }}
      >
        <span className="st-cw-ring" aria-hidden="true">
          <span className="st-cw-core" style={active ? { background: safeColor } : undefined}>
            {!active && <I.plus size={13} stroke={2.6} />}
          </span>
        </span>
      </button>

      {open && (
        <div className="st-cw-pop" role="dialog" aria-label={label}>
          <div
            ref={padRef}
            className="st-cw-pad"
            style={{ backgroundColor: `hsl(${hsv.h}, 100%, 50%)` }}
            onPointerDown={onPadDown}
            onPointerMove={(e) => { if (e.buttons === 1) pickFromPad(e); }}
          >
            <span
              className="st-cw-thumb"
              style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: safeColor }}
            />
          </div>

          <input
            type="range"
            min="0"
            max="359"
            value={hsv.h}
            className="st-cw-hue"
            aria-label="Renk tonu"
            onChange={(e) => onPick(hsvToHex(Number(e.target.value), Math.max(0.15, hsv.s), Math.max(0.2, hsv.v)))}
          />

          <div className="st-cw-swatches">
            {QUICK_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`st-cw-sw${safeColor === c ? ' is-on' : ''}`}
                style={{ background: c }}
                onClick={() => { onPick(c); setHexDraft(c); }}
                aria-label={c}
              />
            ))}
          </div>

          <div className="st-cw-hexrow">
            <i style={{ background: safeColor }} />
            <input
              value={hexDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setHexDraft(raw);
                if (/^#[0-9a-f]{6}$/i.test(raw.trim())) onPick(raw.trim().toLowerCase());
              }}
              onBlur={() => setHexDraft(safeColor)}
              placeholder="#4f63e0"
              aria-label="Hex renk kodu"
              maxLength={7}
            />
            <button type="button" onClick={() => setOpen(false)}>Tamam</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Tek takvim üzerinden Başlangıç – Bitiş aralığı seçici */
function DateRangeField({ start, end, onChange }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => {
    const ref = start || localTodayIso();
    const [y, m] = ref.split('-').map(Number);
    return { y, m: m - 1 };
  });
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  const cells = useMemo(() => {
    const first = new Date(view.y, view.m, 1);
    const offset = (first.getDay() + 6) % 7; // Pazartesi = 0
    const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
    const out = [];
    for (let i = 0; i < offset; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) out.push({ d, iso: toIso(view.y, view.m, d) });
    return out;
  }, [view]);

  const monthTitle = new Date(view.y, view.m, 1).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  const today = localTodayIso();

  const pickDay = (iso) => {
    if (!start || (start && end)) {
      onChange({ baslangic: iso, bitis: '' });
    } else if (iso < start) {
      onChange({ baslangic: iso, bitis: start });
      setOpen(false);
    } else {
      onChange({ baslangic: start, bitis: iso });
      setOpen(false);
    }
  };

  const shiftMonth = (dir) => {
    setView(({ y, m }) => {
      const dt = new Date(y, m + dir, 1);
      return { y: dt.getFullYear(), m: dt.getMonth() };
    });
  };

  const display = start && end
    ? `${fmtShortIso(start)} – ${fmtShortIso(end)}`
    : start
      ? `${fmtShortIso(start)} → Bitiş seçin`
      : end
        ? `… – ${fmtShortIso(end)}`
        : '';

  return (
    <div className="st-dr-wrap" ref={wrapRef}>
      <span className="st-kmp-lbl">Tarih Aralığı (Opsiyonel)</span>
      <div className={`st-dr-btn${open ? ' is-open' : ''}${display ? ' has-val' : ''}`}>
        <button type="button" className="st-dr-main" onClick={() => setOpen((o) => !o)}>
          <I.calendar size={16} />
          <span>{display || 'Süresiz — tarih aralığı seç'}</span>
        </button>
        {(start || end) && (
          <button
            type="button"
            className="st-dr-clr"
            onClick={() => onChange({ baslangic: '', bitis: '' })}
            title="Tarihi temizle (Süresiz)"
            aria-label="Tarihi temizle"
          >
            <I.x size={14} />
          </button>
        )}
      </div>

      {open && (
        <div className="st-dr-pop" role="dialog" aria-label="Tarih aralığı seç">
          <div className="st-dr-head">
            <button type="button" onClick={() => shiftMonth(-1)} aria-label="Önceki ay"><I.back size={16} /></button>
            <b>{monthTitle}</b>
            <button type="button" onClick={() => shiftMonth(1)} aria-label="Sonraki ay"><I.chev size={16} /></button>
          </div>
          <div className="st-dr-hint">
            {!start || (start && end) ? 'Başlangıç gününü seçin' : 'Bitiş gününü seçin'}
          </div>
          <div className="st-dr-wd">{WD.map((w) => <span key={w}>{w}</span>)}</div>
          <div className="st-dr-grid">
            {cells.map((c, i) => {
              if (!c) return <span key={`e-${i}`} />;
              const isStart = c.iso === start;
              const isEnd = c.iso === end;
              const inRange = start && end && c.iso > start && c.iso < end;
              return (
                <button
                  key={c.iso}
                  type="button"
                  className={`st-dr-day${isStart || isEnd ? ' is-edge' : ''}${inRange ? ' is-mid' : ''}${c.iso === today ? ' is-today' : ''}`}
                  onClick={() => pickDay(c.iso)}
                >
                  {c.d}
                </button>
              );
            })}
          </div>
          <div className="st-dr-quick">
            <button type="button" onClick={() => { onChange({ baslangic: today, bitis: addDaysIso(today, 6) }); setOpen(false); }}>7 Gün</button>
            <button type="button" onClick={() => { onChange({ baslangic: today, bitis: addDaysIso(today, 29) }); setOpen(false); }}>30 Gün</button>
            <button type="button" className="is-mute" onClick={() => { onChange({ baslangic: '', bitis: '' }); setOpen(false); }}>Süresiz</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function KampanyaSection() {
  const { siteSettings, updateSiteSettings, markalar = [], categories = [], products = [] } = useData();
  const notify = useNotify();
  const fileRef = useRef(null);

  const base = useMemo(() => parseKampanya(siteSettings?.kampanya_ayarlari), [siteSettings?.kampanya_ayarlari]);
  const [draft, setDraft] = useState(null);
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const v = draft || base;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(base);

  const update = (fn) => setDraft((prev) => fn(prev || base));
  const setDuyuru = (patch) => update((cur) => ({ ...cur, duyuru: { ...cur.duyuru, ...patch } }));
  const setHero = (patch) => update((cur) => ({ ...cur, hero: { ...cur.hero, ...patch } }));

  const updateCard = (id, patch) => {
    update((cur) => ({
      ...cur,
      hero: {
        ...cur.hero,
        kartlar: cur.hero.kartlar.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      },
    }));
  };

  const addCard = () => {
    const fresh = createBlankCampaign();
    update((cur) => ({
      ...cur,
      hero: { ...cur.hero, acik: true, kartlar: [...cur.hero.kartlar, fresh] },
    }));
    setEditId(fresh.id);
  };

  const removeCard = (id) => {
    update((cur) => ({
      ...cur,
      hero: { ...cur.hero, kartlar: cur.hero.kartlar.filter((c) => c.id !== id) },
    }));
    if (editId === id) setEditId(null);
  };

  const moveCard = (index, dir) => {
    update((cur) => {
      const next = [...cur.hero.kartlar];
      const target = index + dir;
      if (target < 0 || target >= next.length) return cur;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...cur, hero: { ...cur.hero, kartlar: next } };
    });
  };

  const handleUploadImage = async (e, cardId) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const sendTo = async (url) => {
        const fd = new FormData();
        fd.append('gorsel', file);
        return fetch(url, { method: 'POST', body: fd });
      };
      let res = await sendTo('/api/upload/kampanya');
      if (res.status === 404) {
        // Backend yeniden başlatılmadıysa mevcut marka upload ucuna güvenli yedek
        res = await sendTo('/api/upload/marka');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || 'Görsel yüklenemedi.');
      updateCard(cardId, { gorsel: data.url });
      notify({ ok: true, text: 'Kampanya görseli yüklendi.' });
    } catch (err) {
      notify({ ok: false, text: err.message || 'Görsel yüklenemedi.' });
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setSaving(true);
    const res = await updateSiteSettings({ kampanya_ayarlari: JSON.stringify(v) });
    setSaving(false);
    if (res.success) {
      setDraft(null);
      notify({ ok: true, text: 'Duyuru ve kampanya ayarları kaydedildi.' });
    } else {
      notify({ ok: false, text: res.error || 'Kaydedilemedi.' });
    }
  };

  const activeCount = base.hero.acik ? base.hero.kartlar.filter((c) => campaignState(c) === 'aktif').length : 0;
  const summaryParts = [
    base.duyuru.acik && base.duyuru.metin.trim() ? 'Duyuru Açık' : null,
    activeCount > 0 ? `${activeCount} aktif kampanya` : null,
  ].filter(Boolean);

  useSection('kampanya', {
    dirty,
    saving,
    summary: summaryParts.length ? summaryParts.join(' · ') : 'Kapalı',
    onSave: save,
    onDiscard: () => { setDraft(null); setEditId(null); },
  });

  const sortedBrands = useMemo(
    () => [...markalar].sort((a, b) => String(a.ad || '').localeCompare(String(b.ad || ''), 'tr')),
    [markalar]
  );
  const sortedCats = useMemo(
    () => [...categories].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr')),
    [categories]
  );

  const editingCard = v.hero.kartlar.find((c) => c.id === editId) || null;

  const targetLabel = (c) => {
    if (c.hedefTip === 'marka') {
      const m = markalar.find((x) => Number(x.id) === Number(c.hedefId));
      return m ? `Marka: ${m.ad}` : 'Marka seçilmedi';
    }
    if (c.hedefTip === 'kategori') {
      const k = categories.find((x) => Number(x.id) === Number(c.hedefId));
      return k ? `Kategori: ${k.name}` : 'Kategori seçilmedi';
    }
    if (c.hedefTip === 'firsatlar') return 'İndirimli Ürünler';
    return 'Sadece Bilgi';
  };

  return (
    <>
      <SectionHead
        id="kampanya"
        icon="megaphone"
        title="Duyuru ve Kampanya"
        desc="Müşteri ekranının üst duyuru bandını ve markaya özel kampanya vitrinini yönetin."
      />

      <div className="st-stack">
        {/* 1. ÜST DUYURU BANDI */}
        <div id="st-f-kmp-duyuru">
          <Card title="Üst Duyuru Bandı">
            <div className="st-stack">
              <div className="st-swrow">
                <div>
                  <b>Üst duyuru bandını göster</b>
                  <small>Müşteri ekranının en üstünde tek satırlık duyuru şeridi açar.</small>
                </div>
                <Switch checked={v.duyuru.acik} onChange={(val) => setDuyuru({ acik: val })} label="Üst duyuru bandı" />
              </div>

              {v.duyuru.acik && (
                <>
                  <Field label="Duyuru Metni" hint="Kısa ve net bir cümle yazın (ör. Cuma günü teslimatlar 14:00'e kadar).">
                    {(id) => (
                      <input
                        id={id}
                        className="st-input"
                        value={v.duyuru.metin}
                        onChange={(e) => setDuyuru({ metin: e.target.value })}
                        placeholder="Örn. Cuma günü teslimatlar 14:00'e kadar yapılmaktadır."
                        maxLength={280}
                      />
                    )}
                  </Field>

                  <div className="st-two">
                    <div className="st-kmp-row">
                      <span className="st-kmp-lbl">Renk Tonu</span>
                      <div className="st-kmp-pills">
                        {DUYURU_TONLAR.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            className={`st-kmp-pill${v.duyuru.ton === t.id ? ' is-on' : ''}`}
                            onClick={() => setDuyuru({ ton: t.id })}
                          >
                            {t.label}
                          </button>
                        ))}
                        <ColorWheelPicker
                          active={v.duyuru.ton === 'ozel'}
                          color={v.duyuru.ozelRenk}
                          onPick={(hex) => setDuyuru({ ton: 'ozel', ozelRenk: hex })}
                          label="Duyuru için özel renk seç"
                        />
                      </div>
                    </div>

                    <div className="st-swrow">
                      <div>
                        <b>Kapatılabilir olsun</b>
                        <small>Müşteri × ile kapatabilir; metin değişince tekrar görünür.</small>
                      </div>
                      <Switch checked={v.duyuru.kapatilabilir} onChange={(val) => setDuyuru({ kapatilabilir: val })} label="Duyuru kapatılabilir" />
                    </div>
                  </div>

                  {v.duyuru.metin.trim() && (
                    <div className="st-kmp-prevbox">
                      <span className="st-kmp-lbl">Önizleme</span>
                      <AnnouncementBar duyuru={v.duyuru} preview />
                    </div>
                  )}
                </>
              )}
            </div>
          </Card>
        </div>

        {/* 2. KAMPANYA VİTRİNİ (HERO) AYARLARI */}
        <div id="st-f-kmp-hero">
          <Card title="Kampanya Vitrini (Hero)">
            <div className={v.hero.acik ? 'st-two' : 'st-stack'}>
              <div className="st-swrow">
                <div>
                  <b>Kampanya vitrinini göster</b>
                  <small>Müşteri ekranında kampanya hero kartlarını yayınlar.</small>
                </div>
                <Switch checked={v.hero.acik} onChange={(val) => setHero({ acik: val })} label="Kampanya vitrini" />
              </div>

              {v.hero.acik && (
                <div className="st-swrow">
                  <div>
                    <b>Otomatik slayt geçişi</b>
                    <small>2+ aktif kampanya varsa otomatik döner.</small>
                  </div>
                  <div className="st-kmp-slideact">
                    {v.hero.otomatikGecis && (
                      <select
                        className="st-kmp-sec"
                        value={v.hero.gecisSn}
                        onChange={(e) => setHero({ gecisSn: Number(e.target.value) })}
                        aria-label="Slayt geçiş süresi"
                      >
                        {[4, 6, 8, 10, 12].map((sn) => <option key={sn} value={sn}>{sn} sn</option>)}
                      </select>
                    )}
                    <Switch checked={v.hero.otomatikGecis} onChange={(val) => setHero({ otomatikGecis: val })} label="Otomatik geçiş" />
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* 3. KAMPANYA KARTLARI */}
        <div id="st-f-kmp-kartlar">
          <Card title="Kampanya Kartları ve Afişler">
            <div className="st-stack">
              <div className="st-kmp-listhead">
                <p className="st-kmp-hint">
                  İster <b>yazı + marka logosu + ürün önizlemesi</b> ile zengin kart oluşturun, ister kendi hazırladığınız <b>özel afiş görselini</b> yükleyin.
                </p>
                <button type="button" className="st-btn" onClick={addCard}>
                  <I.plus size={17} /> Yeni Kampanya
                </button>
              </div>

              {v.hero.kartlar.length === 0 ? (
                <div className="st-kmp-empty">
                  Henüz kampanya eklenmedi. Yukarıdaki <b>Yeni Kampanya</b> düğmesiyle ilk marka veya fırsat vitrininizi oluşturabilirsiniz.
                </div>
              ) : (
                <div className="st-kmp-list">
                  {v.hero.kartlar.map((c, idx) => {
                    const st = STATE_BADGE[campaignState(c)];
                    const isOpen = editId === c.id;
                    return (
                      <div key={c.id} className={`st-kmp-item${isOpen ? ' is-open' : ''}`}>
                        <div className="st-kmp-item-top">
                          <div className="st-kmp-order">
                            <button type="button" disabled={idx === 0} onClick={() => moveCard(idx, -1)} aria-label="Yukarı taşı"><I.up size={14} /></button>
                            <button type="button" disabled={idx === v.hero.kartlar.length - 1} onClick={() => moveCard(idx, 1)} aria-label="Aşağı taşı"><I.down size={14} /></button>
                          </div>

                          <div className="st-kmp-item-info" onClick={() => setEditId(isOpen ? null : c.id)}>
                            <div className="st-kmp-item-title">
                              <b>{c.baslik.trim() || (c.gorunum === 'afis' ? 'Özel Afiş Kampanyası' : 'Başlıksız Kampanya')}</b>
                              <span className={`st-kmp-badge ${st.cls}`}>{st.label}</span>
                              <span className="st-kmp-badge is-mute">{c.gorunum === 'afis' ? 'Afiş' : 'Kart'}</span>
                            </div>
                            <small>
                              {targetLabel(c)}
                              {(c.baslangic || c.bitis) && ` · ${c.baslangic ? fmtShortIso(c.baslangic) : '…'} → ${c.bitis ? fmtShortIso(c.bitis) : 'Süresiz'}`}
                            </small>
                          </div>

                          <div className="st-kmp-item-act">
                            <Switch checked={c.aktif} onChange={(val) => updateCard(c.id, { aktif: val })} label="Kampanya aktif" />
                            <button type="button" className="st-kmp-ico" onClick={() => setEditId(isOpen ? null : c.id)} title="Düzenle" aria-label="Düzenle">
                              <I.edit size={16} />
                            </button>
                            <button type="button" className="st-kmp-ico is-bad" onClick={() => removeCard(c.id)} title="Sil" aria-label="Sil">
                              <I.trash size={16} />
                            </button>
                          </div>
                        </div>

                        {isOpen && editingCard && (
                          <div className="st-kmp-editor">
                            <div className="st-kmp-prevbox">
                              <span className="st-kmp-lbl">Canlı Önizleme</span>
                              <CampaignHero previewCard={editingCard} products={products} markalar={markalar} />
                            </div>

                            <div className="st-two">
                              <div className="st-kmp-row">
                                <span className="st-kmp-lbl">Görünüm Tipi</span>
                                <div className="st-kmp-pills">
                                  <button
                                    type="button"
                                    className={`st-kmp-pill${editingCard.gorunum === 'kart' ? ' is-on' : ''}`}
                                    onClick={() => updateCard(editingCard.id, { gorunum: 'kart' })}
                                  >
                                    Zengin Kart (Yazı + Ürünler)
                                  </button>
                                  <button
                                    type="button"
                                    className={`st-kmp-pill${editingCard.gorunum === 'afis' ? ' is-on' : ''}`}
                                    onClick={() => updateCard(editingCard.id, { gorunum: 'afis' })}
                                  >
                                    Özel Afiş Görseli
                                  </button>
                                </div>
                              </div>

                              <div className="st-kmp-row">
                                <span className="st-kmp-lbl">Tıklanınca Hedef</span>
                                <div className="st-kmp-pills">
                                  {[
                                    ['marka', 'Marka'],
                                    ['kategori', 'Kategori'],
                                    ['firsatlar', 'İndirimliler'],
                                    ['yok', 'Sadece Bilgi'],
                                  ].map(([k, lbl]) => (
                                    <button
                                      key={k}
                                      type="button"
                                      className={`st-kmp-pill${editingCard.hedefTip === k ? ' is-on' : ''}`}
                                      onClick={() => updateCard(editingCard.id, {
                                      hedefTip: k,
                                      hedefId: null,
                                      ...((k === 'firsatlar' || k === 'yok') && editingCard.kapsam === 'sadece_hedef' ? { kapsam: 'vitrin_ve_hedef' } : {}),
                                    })}
                                    >
                                      {lbl}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>

                            <div className="st-kmp-row">
                              <span className="st-kmp-lbl">Bu Kampanya Nerede Görünsün?</span>
                              <div className="st-kmp-pills">
                                {[
                                  ['vitrin_ve_hedef', 'Ana Vitrin + Kendi Sayfası'],
                                  ...(editingCard.hedefTip === 'marka' || editingCard.hedefTip === 'kategori'
                                    ? [['sadece_hedef', editingCard.hedefTip === 'marka' ? 'Sadece Kendi Markasında' : 'Sadece Kendi Kategorisinde']]
                                    : []),
                                  ['her_yerde', 'Tüm Sekmelerde Göster'],
                                ].map(([k, lbl]) => (
                                  <button
                                    key={k}
                                    type="button"
                                    className={`st-kmp-pill${(editingCard.kapsam || 'vitrin_ve_hedef') === k ? ' is-on' : ''}`}
                                    onClick={() => updateCard(editingCard.id, { kapsam: k })}
                                  >
                                    {lbl}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Hedef Marka/Kategori + Rozet + Buton Yazısı YAN YANA */}
                            <div className={editingCard.hedefTip === 'marka' || editingCard.hedefTip === 'kategori' ? 'st-kmp-row3' : 'st-two'}>
                              {editingCard.hedefTip === 'marka' && (
                                <Field label="Hedef Marka">
                                  {(id) => (
                                    <select
                                      id={id}
                                      className="st-input"
                                      value={editingCard.hedefId || ''}
                                      onChange={(e) => {
                                        const mid = e.target.value ? Number(e.target.value) : null;
                                        const m = sortedBrands.find((x) => Number(x.id) === mid);
                                        const patch = { hedefId: mid };
                                        if (m) {
                                          if (!editingCard.baslik.trim()) patch.baslik = `${m.ad} Ürünlerinde Özel Fırsat`;
                                          if (m.iskontoOrani && (!editingCard.rozet || editingCard.rozet === 'FIRSAT')) {
                                            patch.rozet = m.iskontoTipi === 'tutar' ? `${m.iskontoOrani} ₺ İNDİRİM` : `%${m.iskontoOrani} İNDİRİM`;
                                          }
                                        }
                                        updateCard(editingCard.id, patch);
                                      }}
                                    >
                                      <option value="">Marka seçin…</option>
                                      {sortedBrands.map((m) => (
                                        <option key={m.id} value={m.id}>
                                          {m.ad}{m.iskontoOrani ? ` (${m.iskontoTipi === 'tutar' ? `${m.iskontoOrani}₺` : `%${m.iskontoOrani}`})` : ''}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </Field>
                              )}

                              {editingCard.hedefTip === 'kategori' && (
                                <Field label="Hedef Kategori">
                                  {(id) => (
                                    <select
                                      id={id}
                                      className="st-input"
                                      value={editingCard.hedefId || ''}
                                      onChange={(e) => updateCard(editingCard.id, { hedefId: e.target.value ? Number(e.target.value) : null })}
                                    >
                                      <option value="">Kategori seçin…</option>
                                      {sortedCats.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                                    </select>
                                  )}
                                </Field>
                              )}

                              <Field label="Rozet (Üst Etiket)">
                                {(id) => (
                                  <input
                                    id={id}
                                    className="st-input"
                                    value={editingCard.rozet}
                                    onChange={(e) => updateCard(editingCard.id, { rozet: e.target.value })}
                                    placeholder="Örn. %10 İNDİRİM"
                                  />
                                )}
                              </Field>

                              <Field label="Buton Yazısı">
                                {(id) => (
                                  <input
                                    id={id}
                                    className="st-input"
                                    value={editingCard.butonYazi}
                                    onChange={(e) => updateCard(editingCard.id, { butonYazi: e.target.value })}
                                    placeholder="Örn. Ürünleri Gör"
                                  />
                                )}
                              </Field>
                            </div>

                            {/* Başlık + Alt Açıklama YAN YANA */}
                            <div className="st-two">
                              <Field label="Başlık" hint={editingCard.gorunum === 'afis' ? 'Afişte yazı varsa boş bırakabilirsiniz.' : ''}>
                                {(id) => (
                                  <input
                                    id={id}
                                    className="st-input"
                                    value={editingCard.baslik}
                                    onChange={(e) => updateCard(editingCard.id, { baslik: e.target.value })}
                                    placeholder="Örn. Abalı Ayçiçek Yağlarında Büyük Fırsat"
                                  />
                                )}
                              </Field>
                              <Field label="Alt Açıklama">
                                {(id) => (
                                  <input
                                    id={id}
                                    className="st-input"
                                    value={editingCard.altYazi}
                                    onChange={(e) => updateCard(editingCard.id, { altYazi: e.target.value })}
                                    placeholder="Örn. Seçili toptan alımlarda avantajlı fiyatlar"
                                  />
                                )}
                              </Field>
                            </div>

                            {/* Görsel Yükle + Tek Tarih Aralığı Seçici YAN YANA */}
                            <div className="st-two">
                              <div className="st-kmp-row">
                                <span className="st-kmp-lbl">
                                  {editingCard.gorunum === 'afis' ? 'Afiş Görseli (Tam Arka Plan · 1200×360)' : 'Sağ Özel Görsel (Ürünler yerine)'}
                                </span>
                                <div className="st-kmp-upload">
                                  <input ref={fileRef} type="file" hidden accept="image/*" onChange={(e) => handleUploadImage(e, editingCard.id)} />
                                  <button type="button" className="st-btn is-ghost" disabled={uploading} onClick={() => fileRef.current?.click()}>
                                    <I.upload size={16} /> {uploading ? 'Yükleniyor…' : (editingCard.gorsel ? 'Görseli Değiştir' : 'Görsel Yükle')}
                                  </button>
                                  {editingCard.gorsel && (
                                    <>
                                      <img className="st-kmp-thumb" src={resolveGorselUrl(editingCard.gorsel)} alt="" />
                                      <button type="button" className="st-kmp-ico is-bad" onClick={() => updateCard(editingCard.id, { gorsel: '' })} title="Görseli kaldır" aria-label="Görseli kaldır">
                                        <I.trash size={15} />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>

                              <DateRangeField
                                start={editingCard.baslangic}
                                end={editingCard.bitis}
                                onChange={(patch) => updateCard(editingCard.id, patch)}
                              />
                            </div>

                            {/* Tema Rengi (Gökkuşağı Renk Seçicili) + Ürün Önizlemeleri */}
                            {editingCard.gorunum === 'kart' && (
                              <div className="st-kmp-row">
                                <span className="st-kmp-lbl">Tema Rengi</span>
                                <div className="st-kmp-themes">
                                  {HERO_TEMALAR.map((t) => (
                                    <button
                                      key={t.id}
                                      type="button"
                                      className={`st-kmp-theme${editingCard.tema === t.id ? ' is-on' : ''}`}
                                      onClick={() => updateCard(editingCard.id, { tema: t.id })}
                                      title={t.label}
                                    >
                                      <i style={{ background: t.swatch }} />
                                      <span>{t.label}</span>
                                    </button>
                                  ))}
                                  <ColorWheelPicker
                                    active={editingCard.tema === 'ozel'}
                                    color={editingCard.ozelRenk}
                                    onPick={(hex) => updateCard(editingCard.id, { tema: 'ozel', ozelRenk: hex })}
                                    label="Kart için özel tema rengi seç"
                                  />
                                </div>
                              </div>
                            )}

                            {(editingCard.gorunum === 'afis' || !editingCard.gorsel) && (
                              <div className="st-swrow">
                                <div>
                                  <b>Hedef ürünleri otomatik göster</b>
                                  <small>
                                    {editingCard.gorunum === 'afis'
                                      ? 'Özel afiş arka planının sağ tarafında hedef markanın/kategorinin 3 ürününü gösterir.'
                                      : 'Sağ tarafta seçilen markanın/kategorinin görselli ilk 3 ürününü vitrin olarak gösterir.'}
                                  </small>
                                </div>
                                <Switch checked={editingCard.urunGoster} onChange={(val) => updateCard(editingCard.id, { urunGoster: val })} label="Ürün önizlemeleri" />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
