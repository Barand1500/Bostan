import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { createHelpId, registerSection, unregisterSection } from '../../utils/helpRegistry';
import { I } from './icons';

function Tip({ icon, title, children }) {
  const Ico = I[icon];
  return (
    <div className="pr-help-tip">
      <span className="pr-help-ico"><Ico size={19} /></span>
      <div><b>{title}</b><p>{children}</p></div>
    </div>
  );
}

// Sayfa yardımı (masaüstü)
export function PageHelp() {
  return (
    <div className="pr-help">
      <Tip icon="plus" title="Yeni ürün eklemek">Tablonun en üstündeki <strong>indigo tonlu satıra</strong> yazın: ad ve fiyat yeterlidir. Sol kutudan görsel ekleyebilir veya kaldırabilirsiniz. <strong>Enter</strong> ekler, <strong>Tab</strong> sonraki kutuya geçer, <strong>Esc</strong> satırı temizler.</Tip>
      <Tip icon="pencil" title="Ürünü değiştirmek">Değiştirmek istediğiniz hücreye <strong>tıklayın</strong> (ya da ok tuşlarıyla gidip yazmaya başlayın), <strong>Enter</strong> kaydeder ve bir alt satıra iner, <strong>Esc</strong> vazgeçer. KDV, birim, kategori, marka ve iskonto alanları aşağı açılan, kaydırılabilir özel listeler kullanır.</Tip>
      <Tip icon="filter" title="Arama ve filtreler">Arama kutusu ürün adı, stok kodu, barkod ve markada anında arar. Hemen sağındaki <strong>Kategori</strong> menüsünden (arayarak) ve <strong>Tümü / Stokta var / Stokta yok</strong> seçicisinden listeyi daraltabilirsiniz.</Tip>
      <Tip icon="check" title="Stok durumu">Satırın sağındaki anahtara tıklayarak ürünü <strong>Var</strong> / <strong>Yok</strong> yapabilirsiniz. Stokta olmayan ürünler müşteri ekranında gizlenir veya soluk görünür.</Tip>
      <Tip icon="sliders" title="Kategori, birim, marka, KDV">Üstteki <strong>Düzenle</strong> menüsünden bu tanımları ekleyin, değiştirin ya da silin.</Tip>
      <Tip icon="upload" title="Excel&apos;den yükleme">Hazır bir fiyat listeniz varsa <strong>Excel&apos;den yükle</strong> ile topluca aktarın. Aynı stok kodlu ürünler güncellenir, yeniler eklenir.</Tip>
      <Tip icon="layers" title="Çarpan ve çoklu birim">Her satırda <strong>Birim fiyatı</strong> girilir; <strong>Çarpan</strong> (ör. Koli için 20) girildiğinde sistem müşteriye <strong>birim × çarpan</strong> tutarını gösterir. Satırın sağındaki katman simgesiyle bir ürüne birden fazla birim (Adet + Koli) ekleyebilirsiniz; tek satır varsa müşteride seçici çıkmaz.</Tip>
      <Tip icon="layers" title="Fiyat listeleri">Üstteki sekmelerle <strong>Varsayılan</strong> fiyatlar ile ek fiyat listeleri arasında geçiş yapın; <strong>+</strong> ile yeni liste oluşturun.</Tip>
      <Tip icon="search" title="Klavye kısayolları"><strong>/</strong> tuşu aramaya, <strong>N</strong> tuşu yeni ürün satırına odaklanır; <strong>F1</strong> bu rehberi açar. Ok tuşlarıyla hücreler ve açılır listeler arasında gezinebilirsiniz.</Tip>
    </div>
  );
}

// Sayfa yardımı (telefon)
export function PageHelpMobile() {
  return (
    <div className="pr-help">
      <Tip icon="plus" title="Yeni ürün">Sağ alttaki <strong>+</strong> düğmesine dokunun, formu doldurup <strong>Kaydet</strong>&apos;e basın.</Tip>
      <Tip icon="pencil" title="Ürünü düzenlemek">Ürün kartına dokunun, alttan açılan sayfada değiştirip <strong>Kaydet</strong>&apos;e basın. Silmek için aynı sayfadaki çöp kutusunu kullanın.</Tip>
      <Tip icon="filter" title="Arama ve filtreler">Üstteki arama kutusunun altındaki <strong>Kategori</strong> ve <strong>Stok durumu</strong> filtrelerini kullanın.</Tip>
      <Tip icon="check" title="Stok durumu">Kartın sağındaki anahtara dokunarak ürünü <strong>Var</strong> / <strong>Yok</strong> yapın.</Tip>
      <Tip icon="sliders" title="Kategori, birim, marka, KDV">Üstteki <strong>Düzenle</strong> menüsünden yönetin.</Tip>
    </div>
  );
}

// Bölüm yardımı (F1 listesi)
export function SectionHelp() {
  return <PageHelp />;
}

/** Tasarım 3.0 yardım penceresi: sayfa içi `?` düğmesi, üst menüdeki yardım ikonu ve F1 ile açılır. */
export default function HelpSheet({ isMobile = false }) {
  const [open, setOpen] = useState(false);
  const [id] = useState(createHelpId);

  useEffect(() => {
    registerSection(id, 'Stok Listesi', <SectionHelp />);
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
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button type="button" className="pr-help-btn" onClick={() => setOpen(true)} title="Nasıl kullanılır? (F1)" aria-label="Nasıl kullanılır">
        ?
      </button>
      {open && createPortal(
        <div className="adm-layer pr-layer is-center" role="dialog" aria-modal="true" aria-label="Stok Listesi nasıl kullanılır?">
          <div className="adm-scrim" onClick={() => setOpen(false)} />
          <div className="adm-sheet pr-help-sheet">
            <span className="adm-grip" />
            <div className="adm-sheet-head">
              <div>
                <h2>Stok Listesi nasıl kullanılır?</h2>
                <p>Kısa bir rehber</p>
              </div>
              <button type="button" className="adm-x" onClick={() => setOpen(false)} aria-label="Kapat"><I.x size={18} /></button>
            </div>
            <div className="adm-sheet-body">
              {isMobile ? <PageHelpMobile /> : <PageHelp />}
            </div>
            <div className="pr-help-foot">
              <span className="pr-help-key"><kbd>F1</kbd> ile de açabilirsiniz</span>
              <button type="button" className="adm-btn pr-btn-sm" onClick={() => setOpen(false)}>Anladım</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
