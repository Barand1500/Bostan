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
      <Tip icon="plus" title="Yeni Ürün Eklemek">Tablonun en üstündeki <strong>indigo tonlu satıra</strong> yazın: ad ve fiyat yeterlidir. Sol kutudan görsel ekleyebilir veya kaldırabilirsiniz. <strong>Enter</strong> ekler, <strong>Tab</strong> sonraki kutuya geçer, <strong>Esc</strong> satırı temizler.</Tip>
      <Tip icon="pencil" title="Ürünü Düzenlemek">Değiştirmek istediğiniz hücreye <strong>tıklayın</strong> (ya da ok tuşlarıyla gidip yazmaya başlayın), <strong>Enter</strong> kaydeder ve bir alt satıra iner, <strong>Esc</strong> vazgeçer. Açıklama ve tüm alanlar için satırın sağındaki <strong>kalem (Düzenle)</strong> simgesine tıklayın.</Tip>
      <Tip icon="filter" title="Arama ve Filtreler">Arama kutusu ürün adı, stok kodu, barkod ve markada Türkçe karakter duyarsız arar (ör. <strong>çağlar</strong> ↔ <strong>caglar</strong>). Sağındaki <strong>Kategori</strong> menüsü ve <strong>Tümü / Stokta Var / Stokta Yok</strong> seçicisiyle listeyi daraltabilirsiniz.</Tip>
      <Tip icon="check" title="Stok Durumu">Satırın sağındaki anahtara tıklayarak ürünü <strong>Var</strong> / <strong>Yok</strong> yapabilirsiniz. Stokta olmayan ürünler müşteri ekranında gizlenir veya soluk görünür.</Tip>
      <Tip icon="sliders" title="Kategori, Birim, Marka, KDV">Üstteki <strong>Düzenle</strong> menüsünden bu tanımları ekleyin, değiştirin ya da silin.</Tip>
      <Tip icon="upload" title="Excel&apos;den Yükleme">Hazır bir fiyat listeniz varsa <strong>Excel&apos;den Yükle</strong> ile topluca aktarın. Aynı stok kodlu ürünler güncellenir, yeniler eklenir.</Tip>
      <Tip icon="layers" title="Çarpan ve Çoklu Birim">Her satırda <strong>Birim Fiyatı</strong> sağa dayalı görünür; <strong>bilgi (i)</strong> simgesiyle <strong>Net</strong>, <strong>KDV Hariç/Dahil</strong> ve <strong>Koli Özeti</strong> dökümünü açabilirsiniz. <strong>Katman</strong> simgesine tıklayınca sütunlara hizalı alt satırlar ve çarpanlı tutarlar açılır.</Tip>
      <Tip icon="layers" title="Fiyat Listeleri">Üstteki sekmelerle <strong>Varsayılan</strong> fiyatlar ile ek fiyat listeleri arasında geçiş yapın; <strong>+</strong> ile yeni liste oluşturun.</Tip>
      <Tip icon="search" title="Klavye Kısayolları"><strong>/</strong> tuşu aramaya, <strong>N</strong> tuşu yeni ürün satırına odaklanır; <strong>F1</strong> bu rehberi açar. Ok tuşlarıyla hücreler ve açılır listeler arasında gezinebilirsiniz.</Tip>
    </div>
  );
}

// Sayfa yardımı (telefon)
export function PageHelpMobile() {
  return (
    <div className="pr-help">
      <Tip icon="plus" title="Yeni Ürün Eklemek">Üstteki <strong>+ Yeni Ürün</strong> düğmesine dokunarak yeni ürün ekleyebilirsiniz.</Tip>
      <Tip icon="pencil" title="Ürünü Düzenlemek">Ürün kartına dokunun, alttan açılan sayfada değiştirip <strong>Kaydet</strong>&apos;e basın. Silmek için aynı sayfadaki çöp kutusunu kullanın. Fiyat dökümü için karttaki <strong>bilgi (i)</strong> simgesine dokunun.</Tip>
      <Tip icon="layers" title="Birim ve Fiyat Satırları">Ürün çekmecesindeki <strong>Birim ve Fiyat Satırları</strong> bölümünden Koli/Paket gibi ek birimleri ve özel fiyatları yönetebilirsiniz.</Tip>
      <Tip icon="layers" title="Fiyat Listeleri">Üstteki sekmelerle <strong>Varsayılan</strong> fiyatlar ile ek fiyat listeleri arasında geçiş yapın; <strong>+</strong> ile yeni liste ekleyin.</Tip>
      <Tip icon="upload" title="Excel&apos;den Yükleme">Üstteki <strong>Excel&apos;den Yükle</strong> düğmesiyle fiyat listenizi toplu olarak aktarabilirsiniz.</Tip>
      <Tip icon="filter" title="Arama ve Filtreler">Arama kutusunun yanındaki <strong>filtre simgesiyle</strong> kategori seçebilir, altındaki <strong>Stok Durumu</strong> seçicisiyle listeyi daraltabilirsiniz.</Tip>
      <Tip icon="check" title="Stok Durumu">Kartın sağındaki anahtara dokunarak ürünü <strong>Var</strong> / <strong>Yok</strong> yapın.</Tip>
      <Tip icon="sliders" title="Kategori, Birim, Marka, KDV">Üstteki <strong>Düzenle</strong> menüsünden yönetin.</Tip>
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
    registerSection(id, 'Stok Listesi', isMobile ? <PageHelpMobile /> : <PageHelp />);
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
      <button type="button" className="adm-help-btn" onClick={() => setOpen(true)} title={isMobile ? 'Nasıl Kullanılır?' : 'Nasıl Kullanılır? (F1)'} aria-label="Nasıl Kullanılır?">
        <I.help size={20} />
      </button>
      {open && createPortal(
        <div className="adm-layer pr-layer is-center" role="dialog" aria-modal="true" aria-label="Stok Listesi nasıl kullanılır?">
          <div className="adm-scrim" onClick={() => setOpen(false)} />
          <div className="adm-sheet pr-help-sheet">
            <span className="adm-grip" />
            <div className="adm-sheet-head">
              <div>
                <h2>Stok Listesi Nasıl Kullanılır?</h2>
                <p>Kısa bir rehber</p>
              </div>
              <button type="button" className="adm-x" onClick={() => setOpen(false)} aria-label="Kapat"><I.x size={18} /></button>
            </div>
            <div className="adm-sheet-body">
              {isMobile ? <PageHelpMobile /> : <PageHelp />}
            </div>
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
