import { useState } from 'react';
import TableRow from './TableRow';
import AddRow from './AddRow';

const COLS = [
  ['img', 64], ['main', null], ['price', 128], ['kdv', 104], ['birim', 88], ['pack', 104], ['cats', 148], ['marka', 116], ['isk', 100], ['stock', 124], ['act', 152],
];
const HEAD = ['', 'Ürün', 'Fiyat', 'KDV', 'Birim', 'Çarpan / Gr', 'Kategoriler', 'Marka', 'İskonto', 'Stok', ''];
const NUM_COLS = new Set([2, 5, 8, 9]);

// Masaüstü: Excel benzeri tablo — üstte sürekli görünen ekleme satırı, hücreye tıklayıp yerinde düzenleme
export default function ProductTable({ rows, flashId, showAdd, defaultListId, paraBirimleri, catIndex, kdvOranlari, units, markalar, settings, onUpdate, onToggleStock, onDelete, onZoom, onPickImage, onAdded, onPriceRowsChanged, onAskDelete, notify }) {
  const [editingId, setEditingId] = useState(null);

  return (
    <div className="pr-tablewrap">
      <table className="pr-table" role="grid">
        <colgroup>{COLS.map(([k, w]) => <col key={k} style={w ? { width: w } : undefined} />)}</colgroup>
        <thead>
          <tr>{HEAD.map((h, i) => <th key={i} scope="col" className={NUM_COLS.has(i) ? 'is-num' : undefined}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {showAdd && <AddRow paraBirimleri={paraBirimleri} catIndex={catIndex} onAdded={onAdded} notify={notify} />}
          {rows.map((p, i) => (
            <TableRow
              key={p.id}
              p={p}
              r={i}
              flash={p.id === flashId}
              editing={editingId === p.id}
              onStartEdit={() => setEditingId(p.id)}
              onCancelEdit={() => setEditingId(null)}
              defaultListId={defaultListId}
              paraBirimleri={paraBirimleri}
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
              onPriceRowsChanged={onPriceRowsChanged}
              onAskDelete={onAskDelete}
              notify={notify}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
