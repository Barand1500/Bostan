import { Ico } from './icons';

export function VitrinBanner({ products, deals, onDeals, onNewest }) {
  const offers = !!deals?.size;
  const photos = [];
  for (const p of products) {
    if (p.image && (!offers || deals.has(p.id)) && !photos.includes(p.image)) photos.push(p.image);
    if (photos.length === 3) break;
  }
  return (
    <section className="cp-showcase">
      <div>
        <small>{offers ? 'Size özel fiyatlar' : 'Ürün kataloğu'}</small>
        <h2>{offers ? `${deals.size} üründe avantajlı fiyat` : 'Mağazaya yeni gelenler'}</h2>
        <button type="button" onClick={offers ? onDeals : onNewest}>
          {offers ? 'Fırsatları gör' : 'En yenileri göster'} <Ico.chev size={16} />
        </button>
      </div>
      <div className="cp-display" aria-hidden="true">
        <Ico.basket size={86} />
        {photos.map(src => <img key={src} src={src} alt="" onError={e => { e.currentTarget.hidden = true; }} />)}
      </div>
    </section>
  );
}
