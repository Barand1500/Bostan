import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { createHelpId, registerSection, unregisterSection } from '../../utils/helpRegistry';
import { I } from './icons';

const TIPS_DESKTOP = [
  { ico: 'bag', t: 'Sipariş Listesi ve Fiş', d: 'Soldaki listeden bir siparişe tıkladığınızda sağda kâğıt fiş önizlemesi açılır. Ok tuşlarıyla siparişler arasında hızlıca geçebilirsiniz.' },
  { ico: 'clock', t: 'Dönem ve Gün Süzgeci', d: 'Üstten Bugün, 7 Gün, 30 Gün veya Tümü seçebilir; 14 günlük çubuklara tıklayarak tek bir güne filtreleyebilirsiniz.' },
  { ico: 'search', t: 'Arama ve Kısayol', d: 'Arama kutusu müşteri adı, telefon, sipariş no ve ürün adında Türkçe duyarsız arar. "/" tuşu aramaya odaklanır.' },
  { ico: 'send', t: 'Müşteriye Mesaj', d: 'Fişin altındaki hazır şablonlardan birini seçip tek tıkla WhatsApp veya E-posta ile müşteriye dönüş yapabilirsiniz.' },
  { ico: 'print', t: 'Yazdırma', d: 'Yazdır düğmesi yalnızca seçili sipariş fişini sade bir çıktı olarak yazdırır.' },
];

const TIPS_MOBILE = [
  { ico: 'bag', t: 'Sipariş Fişini Açmak', d: 'Bir sipariş kartına dokunarak alttan açılan pencerede kalemleri, tutarı ve notları inceleyin.' },
  { ico: 'clock', t: 'Dönem ve Gün Süzgeci', d: 'Üstteki dönem seçiciden Bugün, 7 Gün, 30 Gün veya Tümü seçebilir; grafik çubuğuna dokunarak o günün siparişlerini süzebilirsiniz.' },
  { ico: 'search', t: 'Arama', d: 'Arama kutusu müşteri adı, telefon, sipariş no ve ürün adında anında arar.' },
  { ico: 'send', t: 'Müşteriye Mesaj ve Yazdırma', d: 'Açılan fişin altındaki düğmelerle müşteriye WhatsApp, E-posta veya telefonla ulaşabilir ya da fişi yazdırabilirsiniz.' },
];

export function HelpBody({ isMobile = false }) {
  const tips = isMobile ? TIPS_MOBILE : TIPS_DESKTOP;
  return (
    <div className="or-help-list">
      {tips.map(({ ico, t, d }) => {
        const Icon = I[ico] || I.info;
        return (
          <div key={t} className="or-help-item">
            <span className="or-help-ico"><Icon size={18} /></span>
            <div><b>{t}</b><p>{d}</p></div>
          </div>
        );
      })}
    </div>
  );
}

/** Siparişler yardım penceresi: sayfa içi `?` düğmesi, üst menü ve F1 ile açılır. */
export default function HelpSheet({ isMobile = false }) {
  const [open, setOpen] = useState(false);
  const [id] = useState(createHelpId);

  useEffect(() => {
    registerSection(id, 'Siparişler', <HelpBody isMobile={isMobile} />);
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
      <button
        type="button"
        className="adm-help-btn"
        onClick={() => setOpen(true)}
        title={isMobile ? 'Nasıl Kullanılır?' : 'Nasıl Kullanılır? (F1)'}
        aria-label="Nasıl Kullanılır?"
      >
        <I.help size={20} />
      </button>
      {open && createPortal(
        <div className="adm-layer or-layer is-center" role="dialog" aria-modal="true" aria-label="Siparişler nasıl kullanılır?">
          <div className="adm-scrim" onClick={() => setOpen(false)} />
          <div className="adm-sheet or-help-sheet">
            <span className="adm-grip" />
            <div className="adm-sheet-head">
              <div><h2>Siparişler Nasıl Kullanılır?</h2><p>Kısa bir rehber</p></div>
              <button type="button" className="adm-x" onClick={() => setOpen(false)} aria-label="Kapat"><I.x size={18} /></button>
            </div>
            <div className="adm-sheet-body"><HelpBody isMobile={isMobile} /></div>
            <div className="adm-help-foot">
              {!isMobile && <span className="adm-help-key"><kbd>F1</kbd> ile de açabilirsiniz</span>}
              <button type="button" className="adm-btn adm-help-ok" onClick={() => setOpen(false)}>Anladım</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
