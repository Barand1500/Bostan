import { useState } from 'react';
import TableRow from './TableRow';
import AddRow from './AddRow';
import { I } from './icons';

const COLS = [
  ['chk', 42], ['img', 76], ['main', null], ['price', '13.5%'], ['unit', '10%'], ['meta', '14%'], ['isk', '10.5%'], ['stock', '11.5%'], ['act', 152],
];
const HEAD = ['', '', 'Ürün', 'Fiyat / KDV', 'Birim / Çarpan', 'Kategori / Marka', 'İskonto / Gramaj', 'Stok', ''];
const NUM_COLS = new Set([3, 6, 7]);

// Masaüstü: Excel benzeri tablo — üstte sürekli görünen ekleme satırı, hücreye tıklayıp yerinde düzenleme
export default function ProductTable({
  rows, totalFiltered = 0, selectedIds, onToggleSelect, onToggleSelectPage, onSelectAllFiltered, onClearSelection,
  flashId, showAdd, defaultListId, paraBirimleri, catIndex, kdvOranlari, units, markalar, settings,
  onUpdate, onToggleStock, onDelete, onZoom, onPickImage, onAdded, onPriceRowsChanged, onAskDelete, notify,
}) {
  const [editingId, setEditingId] = useState(null);
  const pageSelectedCount = rows.reduce((acc, p) => acc + (selectedIds?.has(p.id) ? 1 : 0), 0);
  const allPageSelected = rows.length > 0 && pageSelectedCount === rows.length;
  const somePageSelected = pageSelectedCount > 0 && !allPageSelected;
  const showSelectAllBanner = allPageSelected && totalFiltered > rows.length && (selectedIds?.size || 0) < totalFiltered;

  return (
    <div className="pr-tablewrap">
      {showSelectAllBanner && (
        <div className="pr-selbanner" role="status">
          <span>Bu sayfadaki <b>{rows.length}</b> ürün seçildi.</span>
          <button type="button" onClick={onSelectAllFiltered}>
            Eşleşen tüm <b>{totalFiltered}</b> ürünü seç
          </button>
          <button type="button" className="is-mute" onClick={onClearSelection}>Seçimi temizle</button>
        </div>
      )}
      <table className="pr-table" role="grid">
        <colgroup>{COLS.map(([k, w]) => <col key={k} style={w ? { width: w } : undefined} />)}</colgroup>
        <thead>
          <tr>
            {HEAD.map((h, i) => (
              i === 0 ? (
                <th key={0} scope="col" className="pr-th-chk">
                  <button
                    type="button"
                    className={`pr-chkbtn${allPageSelected ? ' is-on' : ''}${somePageSelected ? ' is-part' : ''}`}
                    onClick={onToggleSelectPage}
                    aria-label={allPageSelected ? 'Sayfadaki seçimi kaldır' : 'Sayfadaki tüm ürünleri seç'}
                    aria-pressed={allPageSelected}
                    disabled={rows.length === 0}
                  >
                    {allPageSelected && <I.check size={13} stroke={3} />}
                    {somePageSelected && <span className="pr-chk-dash" />}
                  </button>
                </th>
              ) : (
                <th key={i} scope="col" className={NUM_COLS.has(i) ? 'is-num' : undefined}>{h}</th>
              )
            ))}
          </tr>
        </thead>
        <tbody>
          {showAdd && <AddRow paraBirimleri={paraBirimleri} catIndex={catIndex} onAdded={onAdded} notify={notify} />}
          {rows.map((p, i) => (
            <TableRow
              key={p.id}
              p={p}
              r={i}
              selected={!!selectedIds?.has(p.id)}
              onToggleSelect={onToggleSelect}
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
