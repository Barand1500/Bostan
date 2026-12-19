import TableRow from './TableRow';
import AddRow from './AddRow';

const COLS = [
  ['img', 64], ['main', null], ['price', 160], ['kdv', 108], ['birim', 88], ['pack', 92], ['cats', 176], ['marka', 120], ['isk', 124], ['stock', 116], ['act', 76],
];
const HEAD = ['', 'Ürün', 'Fiyat', 'KDV', 'Birim', 'Ambalaj', 'Kategoriler', 'Marka', 'İskonto', 'Stok', ''];

// Masaüstü: Excel benzeri tablo — üstte sürekli görünen ekleme satırı, hücreye tıklayıp yerinde düzenleme
export default function ProductTable({ rows, flashId, showAdd, paraBirimleri, catIndex, kdvOranlari, units, markalar, settings, onUpdate, onToggleStock, onDelete, onZoom, onPickImage, onAdded, notify }) {
  return (
    <div className="pr-tablewrap">
      <table className="pr-table" role="grid">
        <colgroup>{COLS.map(([k, w]) => <col key={k} style={w ? { width: w } : undefined} />)}</colgroup>
        <thead>
          <tr>{HEAD.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr>
        </thead>
        <tbody>
          {showAdd && <AddRow paraBirimleri={paraBirimleri} catIndex={catIndex} onAdded={onAdded} notify={notify} />}
          {rows.map((p, i) => (
            <TableRow
              key={p.id}
              p={p}
              r={i}
              flash={p.id === flashId}
              catIndex={catIndex}
              kdvOranlari={kdvOranlari}
              units={units}
              markalar={markalar}
              settings={settings}
              onUpdate={onUpdate}
              onToggleStock={onToggleStock}
              onDelete={onDelete}
              onZoom={onZoom}
              onPickImage={onPickImage}
              notify={notify}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
