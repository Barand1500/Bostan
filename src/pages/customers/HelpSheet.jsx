import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { createHelpId, registerSection, unregisterSection } from '../../utils/helpRegistry';
import { I } from './icons';

const TIPS_DESKTOP = [
  { ico: 'plus', t: 'Yeni Müşteri Ekleme', d: 'Tablonun en üstündeki satıra ad, e-posta ve şifre yazıp Enter\'a basın. Adres için sağdaki konum simgesini açabilirsiniz.' },
  { ico: 'edit', t: 'Bilgi Değiştirme', d: 'Değiştirmek istediğiniz hücreye tıklayın; Enter veya dışarı tıklama kaydeder, Esc geri alır. Adres ve kayıt tarihi için satır sağındaki oka tıklayın.' },
  { ico: 'key', t: 'Giriş Bilgileri', d: 'Müşteriler ad veya e-posta ile şifrelerini kullanarak giriş yapar. Göz simgesiyle şifreyi görebilir, zar simgesiyle güvenli şifre üretebilirsiniz.' },
  { ico: 'percent', t: 'İskonto ve Fiyat Tipi', d: '10 yazarsanız %10, 20+20 yazarsanız zincirleme indirim (%36) uygulanır. Fiyat Tipi seçilmişse iskontonun yerine geçer.' },
  { ico: 'mail', t: 'Şifre Sıfırlama', d: 'Müşteri şifresini unutursa giriş ekranından e-posta ile sıfırlayabilir. Bunun için e-posta alanı dolu olmalıdır.' },
  { ico: 'search', t: 'Arama ve Filtre', d: 'Arama kutusu ad, e-posta, telefon ve vergi numarasında anında arar. "/" tuşu aramaya odaklanır.' },
];

const TIPS_MOBILE = [
  { ico: 'plus', t: 'Yeni Müşteri Ekleme', d: 'Sağ alttaki + düğmesine dokunun. Ad, e-posta ve şifre yeterlidir; diğer alanları isteğe bağlı doldurabilirsiniz.' },
  { ico: 'edit', t: 'Bilgi Değiştirme', d: 'Müşteri kartına dokunup açılan pencerede Düzenle\'ye basın. Bilgileri güncelleyip Kaydet ile kaydedin.' },
  { ico: 'key', t: 'Giriş Bilgileri', d: 'Müşteriler ad veya e-posta ve şifreleriyle giriş yapar. Şifre göz simgesiyle görünür, zar simgesiyle üretilir.' },
  { ico: 'percent', t: 'İskonto ve Fiyat Tipi', d: '10 yazarsanız %10, 20+20 yazarsanız zincirleme indirim (%36) uygulanır. Fiyat Tipi seçilmişse iskontonun yerine geçer.' },
  { ico: 'search', t: 'Arama ve Filtre', d: 'Üstteki arama kutusu ad, e-posta, telefon ve VKN\'de arar; altındaki çiplerle listeyi süzebilirsiniz.' },
];

export function HelpBody({ isMobile = false }) {
  const tips = isMobile ? TIPS_MOBILE : TIPS_DESKTOP;
  return (
    <div className="cu-help-list">
      {tips.map(({ ico, t, d }) => {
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
export default function HelpSheet({ isMobile = false }) {
  const [open, setOpen] = useState(false);
  const [id] = useState(createHelpId);

  useEffect(() => {
    registerSection(id, 'Müşteri Yönetimi', <HelpBody isMobile={isMobile} />);
    return () => unregisterSection(id);
  }, [id, isMobile]);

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
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button type="button" className="cu-iconbtn cu-help-btn" onClick={() => setOpen(true)} title={isMobile ? 'Nasıl kullanılır?' : 'Nasıl kullanılır? (F1)'} aria-label="Nasıl kullanılır">
        <I.help size={20} />
      </button>
      {open && createPortal(
        <div className="adm-layer cu-layer is-center" role="dialog" aria-modal="true" aria-label="Müşteriler nasıl kullanılır?">
          <div className="adm-scrim" onClick={() => setOpen(false)} />
          <div className="adm-sheet cu-help-sheet">
            <span className="adm-grip" />
            <div className="adm-sheet-head">
              <div><h2>Müşteriler Nasıl Kullanılır?</h2><p>Kısa bir rehber</p></div>
              <button type="button" className="adm-x" onClick={() => setOpen(false)} aria-label="Kapat"><I.x size={18} /></button>
            </div>
            <div className="adm-sheet-body"><HelpBody isMobile={isMobile} /></div>
            <div className="cu-help-foot">
              {!isMobile && <span className="cu-help-key"><kbd>F1</kbd> ile de açabilirsiniz</span>}
              <button type="button" className="adm-btn cu-help-ok" onClick={() => setOpen(false)}>Anladım</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
