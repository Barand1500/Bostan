import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { createHelpId, registerSection, unregisterSection } from '../../utils/helpRegistry';
import { I } from './icons';

const TIPS = [
  { ico: 'plus', t: 'Yeni müşteri ekleme', d: 'Sağ üstteki "Yeni müşteri" düğmesine basın. Ad, e-posta ve şifre yeterlidir; telefon, iskonto gibi diğer alanlar "Daha fazla alan" altındadır.' },
  { ico: 'edit', t: 'Bilgi değiştirme', d: 'Bir müşteriye tıklayın, yan pencerede bilgileri görün. "Düzenle" ile ad, iletişim, şifre ve iskonto güncellenir. Kart üzerindeki kalem simgesi doğrudan düzenlemeyi açar.' },
  { ico: 'key', t: 'Giriş bilgileri', d: 'Müşteriler ad veya e-posta ile şifrelerini kullanarak giriş yapar. Şifre, müşteri penceresinde göz simgesiyle görülür; zar simgesi güvenli bir şifre üretir.' },
  { ico: 'percent', t: 'İskonto', d: 'Müşteriye özel indirim oranıdır. 10 yazarsanız %10, 20+20 yazarsanız zincirleme indirim (%36) uygulanır. Fiyat tipi seçilmişse fiyat tipi geçerli olur.' },
  { ico: 'mail', t: 'Şifre sıfırlama', d: 'Müşteri şifresini unutursa giriş ekranından e-posta ile sıfırlayabilir. Bunun için e-posta alanı dolu olmalıdır.' },
  { ico: 'search', t: 'Arama ve filtre', d: 'Arama kutusu ad, e-posta, telefon ve vergi numarasında anında arar. "/" tuşu aramaya odaklanır.' },
];

export function HelpBody() {
  return (
    <div className="cu-help-list">
      {TIPS.map(({ ico, t, d }) => {
        const Icon = I[ico];
        return (
          <div key={t} className="cu-help-item">
            <span className="cu-help-ico"><Icon size={18} /></span>
            <div><b>{t}</b><p>{d}</p></div>
          </div>
        );
      })}
    </div>
  );
}

/** Sayfa yardımı: üst menüdeki yardım düğmesi (openPageHelp), F1 listesi ve sayfa içi düğme. */
export default function HelpSheet() {
  const [open, setOpen] = useState(false);
  const [id] = useState(createHelpId);

  useEffect(() => {
    registerSection(id, 'Müşteri Yönetimi', <HelpBody />);
    return () => unregisterSection(id);
  }, [id]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('pageHelpAvailable', { detail: true }));
    const onOpen = () => setOpen(true);
    window.addEventListener('openPageHelp', onOpen);
    return () => {
      window.dispatchEvent(new CustomEvent('pageHelpAvailable', { detail: false }));
      window.removeEventListener('openPageHelp', onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button type="button" className="cu-iconbtn cu-help-btn" onClick={() => setOpen(true)} title="Nasıl kullanılır? (F1)" aria-label="Nasıl kullanılır">
        <I.help size={20} />
      </button>
      {open && createPortal(
        <div className="adm-layer cu-layer is-center" role="dialog" aria-modal="true" aria-label="Nasıl kullanılır">
          <div className="adm-scrim" onClick={() => setOpen(false)} />
          <div className="adm-sheet cu-help-sheet">
            <span className="adm-grip" />
            <div className="adm-sheet-head">
              <div><h2>Müşteriler nasıl kullanılır?</h2><p>Kısa bir rehber</p></div>
              <button type="button" className="adm-x" onClick={() => setOpen(false)} aria-label="Kapat"><I.x size={18} /></button>
            </div>
            <div className="adm-sheet-body"><HelpBody /></div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
