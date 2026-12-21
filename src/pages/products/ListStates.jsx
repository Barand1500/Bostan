import { I } from './icons';

export function Skeleton({ rows = 6 }) {
  return (
    <div className="pr-skel" aria-busy="true" aria-label="Yükleniyor">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="pr-skel-row" style={{ '--i': i }}>
          <i className="pr-sk pr-sk-thumb" />
          <div className="pr-sk-col"><i className="pr-sk pr-sk-l1" /><i className="pr-sk pr-sk-l2" /></div>
          <i className="pr-sk pr-sk-pill" />
          <i className="pr-sk pr-sk-price" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ kind, onAdd, onImport, onClear }) {
  if (kind === 'none') {
    return (
      <div className="pr-empty">
        <div className="pr-empty-art" aria-hidden="true">
          <span className="a"><I.box size={34} stroke={1.5} /></span>
          <span className="b" /><span className="c" />
        </div>
        <h3>Henüz Ürün Yok</h3>
        <p>İlk ürününüzü ekleyin ya da elinizdeki Excel listesini topluca yükleyin.</p>
        <div className="pr-empty-act">
          <button type="button" className="adm-btn" onClick={onAdd}><I.plus size={18} /> Yeni Ürün</button>
          <button type="button" className="adm-btn is-ghost" onClick={onImport}><I.upload size={18} /> Excel&apos;den Yükle</button>
        </div>
      </div>
    );
  }
  return (
    <div className="pr-empty is-small">
      <div className="pr-empty-art" aria-hidden="true">
        <span className="a"><I.search size={32} stroke={1.5} /></span>
        <span className="b" /><span className="c" />
      </div>
      <h3>Eşleşen Ürün Bulunamadı</h3>
      <p>Arama ya da filtreleri değiştirip tekrar deneyin.</p>
      <div className="pr-empty-act">
        <button type="button" className="adm-btn is-ghost" onClick={onClear}>Filtreleri Temizle</button>
      </div>
    </div>
  );
}
