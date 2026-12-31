import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createHelpId, registerSection, unregisterSection } from '../utils/helpRegistry';
import { SettingsCtx, useMedia } from './settings/registry';
import { SECTIONS } from './settings/sections';
import { I } from './settings/icons';
import { Spinner } from './settings/ui';
import SettingsNav from './settings/Nav';
import HelpSheet, { HelpBody } from './settings/help';
import FirmaSection from './settings/FirmaSection';
import MusteriSection from './settings/MusteriSection';
import KampanyaSection from './settings/KampanyaSection';
import Magaza3DSection from './settings/Magaza3DSection';
import SiparisSection from './settings/SiparisSection';
import KartSection from './settings/KartSection';
import ParaBirimiSection from './settings/ParaBirimiSection';
import FiyatSection from './settings/FiyatSection';
import IskontoSection from './settings/IskontoSection';
import KategoriSection from './settings/KategoriSection';
import MarkaSection from './settings/MarkaSection';
import GorselSection from './settings/GorselSection';
import YedekSection from './settings/YedekSection';
import LogSection from './settings/LogSection';
import LisansSection from './settings/LisansSection';
import './settings/settings.css';

function Toast({ t, onDone }) {
  useEffect(() => {
    const timer = setTimeout(() => onDone(t.id), t.ok ? 3200 : 5200);
    return () => clearTimeout(timer);
  }, [t.id, t.ok, onDone]);
  return (
    <div className={`st-toast ${t.ok ? 'is-ok' : 'is-err'}`} role={t.ok ? 'status' : 'alert'}>
      {t.ok ? <I.check size={18} /> : <I.alert size={18} />}<span>{t.text}</span>
    </div>
  );
}

/* Bölüm yalnız kendi durumu değişince çizilir: başka bölüme geçmek, Kaydet çubuğu ya da
   yazarken değişen özet tüm bölümleri (3D önizleme dahil) baştan çizdirmesin */
const PaneHost = memo(function PaneHost({ Pane }) {
  return <Pane />;
});

const PANES = {
  firma: FirmaSection, musteri: MusteriSection, kampanya: KampanyaSection, magaza3d: Magaza3DSection, siparis: SiparisSection, kart: KartSection,
  para: ParaBirimiSection, fiyat: FiyatSection, iskonto: IskontoSection,
  kategori: KategoriSection, marka: MarkaSection,
  gorsel: GorselSection, yedek: YedekSection, log: LogSection, lisans: LisansSection,
};

/**
 * Ayarlar: masaüstünde sol bölüm gezgini + sağda tek bölüm; telefonda liste → ayrıntı.
 * Her bölüm kendi durumunu tutar, sayfa yalnızca "kaydedilmemiş mi" bilgisini toplar ve
 * alttaki yüzen Kaydet çubuğunu gösterir.
 */
export default function Settings({ session } = {}) {
  const isAdmin = session?.role === 'admin';
  const sections = SECTIONS.filter(s => !s.adminOnly || isAdmin);
  const isMobile = useMedia('(max-width: 860px)');

  const [active, setActive] = useState(null);
  const [visited, setVisited] = useState(() => new Set());
  const [meta, setMeta] = useState({});
  const [toasts, setToasts] = useState([]);
  const [help, setHelp] = useState(null); // { section: id | null }
  const handlers = useRef({});

  const current = sections.some(s => s.id === active) ? active : (isMobile ? null : sections[0].id);
  const currentSec = sections.find(s => s.id === current);

  const setMetaFor = useCallback((id, m) => {
    setMeta(prev => {
      const p = prev[id];
      if (p && p.dirty === m.dirty && p.saving === m.saving && p.summary === m.summary) return prev;
      return { ...prev, [id]: m };
    });
  }, []);

  const notify = useCallback(({ ok, text }) => {
    const id = Math.random().toString(36).slice(2);
    setToasts(t => [...t.slice(-2), { id, ok, text }]);
  }, []);
  const dismissToast = useCallback((id) => setToasts(t => t.filter(x => x.id !== id)), []);
  const setHandlers = useCallback((id, h) => { handlers.current[id] = h; }, []);

  const openHelp = useCallback((id) => setHelp({ section: id || null }), [setHelp]);

  const select = (id) => {
    setActive(id);
    const sec = SECTIONS.find(s => s.id === id);
    if (sec?.lazy) setVisited(v => (v.has(id) ? v : new Set(v).add(id)));
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const jump = (id, anchor) => {
    select(id);
    if (!anchor) return;
    setTimeout(() => {
      const el = document.getElementById(anchor);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('st-flash');
      void el.offsetWidth;
      el.classList.add('st-flash');
      setTimeout(() => el.classList.remove('st-flash'), 2200);
    }, 180);
  };

  /* Sayfa yardımı: üst menüdeki düğme ve F1 listesi */
  const helpIds = sections.map(s => s.id);
  const helpKey = helpIds.join(',');
  useEffect(() => {
    const ids = helpKey.split(',');
    const keys = ids.map(id => {
      const key = createHelpId();
      registerSection(key, SECTIONS.find(s => s.id === id).title, <HelpBody ids={[id]} />);
      return key;
    });
    return () => keys.forEach(unregisterSection);
  }, [helpKey]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('pageHelpAvailable', { detail: true }));
    const onOpen = () => setHelp({ section: null });
    window.addEventListener('openPageHelp', onOpen);
    return () => {
      window.dispatchEvent(new CustomEvent('pageHelpAvailable', { detail: false }));
      window.removeEventListener('openPageHelp', onOpen);
    };
  }, []);

  const bar = current ? meta[current] : null;
  const anyDirty = Object.values(meta).some(m => m.dirty);
  const save = () => handlers.current[current]?.onSave?.();
  const discard = () => handlers.current[current]?.onDiscard?.();

  // Ctrl+S: açık bölümü kaydet
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (bar?.dirty && !bar.saving) saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bar?.dirty, bar?.saving]);

  // Sekmeyi kapatırken kaydedilmemiş değişiklik uyarısı
  useEffect(() => {
    if (!anyDirty) return undefined;
    const onUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [anyDirty]);

  const ctx = useMemo(() => ({ setMeta: setMetaFor, setHandlers, notify, openHelp }), [setMetaFor, setHandlers, notify, openHelp]);
  const view = isMobile ? (current ? 'detail' : 'list') : 'split';

  return (
    <SettingsCtx.Provider value={ctx}>
      <div className="st-page" data-view={view}>
        <header className="st-top">
          <div>
            <h1>Ayarlar</h1>
            <p>Mağazanızı ve sisteminizi buradan yönetin.</p>
          </div>
          <button type="button" className="adm-help-btn st-top-help" onClick={() => openHelp(null)} title={isMobile ? 'Nasıl Kullanılır?' : 'Nasıl Kullanılır? (F1)'} aria-label="Nasıl Kullanılır?">
            <I.help size={20} />
          </button>
        </header>

        <div className="st-wrap">
          <aside className="st-side">
            <SettingsNav sections={sections} current={current} meta={meta} onSelect={select} onJump={jump} />
          </aside>

          <main className="st-main">
            <button type="button" className="st-back" onClick={() => setActive(null)}>
              <I.back size={20} /><span>Ayarlar</span>
              {currentSec && <b>{currentSec.title}</b>}
            </button>
            {sections.map(s => {
              const Pane = PANES[s.id];
              if (s.lazy && !visited.has(s.id)) return null;
              return (
                <div key={s.id} className={`st-pane${current === s.id ? ' is-on' : ''}`} hidden={current !== s.id} data-section={s.id}>
                  <PaneHost Pane={Pane} />
                </div>
              );
            })}
          </main>
        </div>

        {bar?.dirty && (
          <div className="st-savebar" role="region" aria-label="Kaydedilmemiş değişiklikler">
            <span className="st-savebar-dot" aria-hidden="true" />
            <div className="st-savebar-txt">
              <b>Kaydedilmemiş değişiklik</b>
              <small>{currentSec?.title}</small>
            </div>
            <button type="button" className="st-btn is-ghost" onClick={discard} disabled={bar.saving}>Vazgeç</button>
            <button type="button" className="st-btn" onClick={save} disabled={bar.saving}>
              {bar.saving ? <Spinner size={16} /> : <I.check size={17} />}Kaydet
            </button>
          </div>
        )}

        <div className="st-toasts" aria-live="polite">
          {toasts.map(t => <Toast key={t.id} t={t} onDone={dismissToast} />)}
        </div>

        {help && <HelpSheet sectionId={help.section} ids={helpIds} isMobile={isMobile} onClose={() => setHelp(null)} />}
      </div>
    </SettingsCtx.Provider>
  );
}
