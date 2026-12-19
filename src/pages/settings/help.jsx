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
export default function HelpSheet({ sectionId, ids, onClose }) {
  const one = sectionId ? SECTIONS.find(s => s.id === sectionId) : null;
  return (
    <Sheet title={one ? one.title : 'Ayarlar nasıl kullanılır?'} sub={one ? 'Kısa rehber' : 'Bölüm bölüm kısa bir rehber'} onClose={onClose} wide={!one}>
      <HelpBody ids={one ? [one.id] : ids} />
      <p className="st-hint st-help-foot"><I.search size={15} />İpucu: <kbd>/</kbd> tuşuyla ayarlarda arama yapabilir, <kbd>Ctrl</kbd>+<kbd>S</kbd> ile kaydedebilirsiniz.</p>
    </Sheet>
  );
}
