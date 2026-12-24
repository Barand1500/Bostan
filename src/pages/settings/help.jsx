import { I } from './icons';
import { HELP, SECTIONS } from './sections';
import { Sheet } from './ui';

/** Bir ya da birkaç bölümün yardım maddeleri */
export function HelpBody({ ids }) {
  return (
    <div className="st-help">
      {ids.map(id => {
        const sec = SECTIONS.find(s => s.id === id);
        const items = HELP[id] || [];
        return (
          <div key={id} className="st-help-sec">
            {ids.length > 1 && <h4>{sec?.title}</h4>}
            {items.map(({ ico, t, d }) => {
              const Ic = I[ico] || I.info;
              return (
                <div key={t} className="st-help-item">
                  <span><Ic size={18} /></span>
                  <div><b>{t}</b><p>{d}</p></div>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/** Sayfa yardımı (üst menüdeki düğme / F1) ve bölüm yardımı (başlıktaki ? düğmesi) */
export default function HelpSheet({ sectionId, ids, isMobile = false, onClose }) {
  const one = sectionId ? SECTIONS.find(s => s.id === sectionId) : null;
  return (
    <Sheet
      center
      title={one ? one.title : 'Ayarlar Nasıl Kullanılır?'}
      sub={one ? 'Kısa Rehber' : 'Bölüm Bölüm Kısa Bir Rehber'}
      onClose={onClose}
      wide={!one}
      footer={(
        <div className="st-help-bar">
          {!isMobile && <span className="st-help-key"><kbd>F1</kbd> · <kbd>/</kbd> ara · <kbd>Ctrl</kbd>+<kbd>S</kbd> kaydet</span>}
          <button type="button" className="st-btn st-btn-sm" onClick={onClose}>Anladım</button>
        </div>
      )}
    >
      <HelpBody ids={one ? [one.id] : ids} />
    </Sheet>
  );
}
