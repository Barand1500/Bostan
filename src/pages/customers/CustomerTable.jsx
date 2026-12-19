import { useRef } from 'react';
import AddRow from './AddRow';
import DataRow from './DataRow';
import Empty from './Empty';

const HEAD = ['Müşteri', 'E-posta', 'Telefon', 'TC / VKN', 'Şifre', 'İskonto %', 'Fiyat tipi', ''];

function SkeletonRows() {
  return (
    <div aria-hidden="true">
      {Array.from({ length: 7 }, (_, k) => (
        <div key={k} className="cu-tr cu-skelrow" style={{ '--i': k }}>
          {HEAD.map((_, i) => <div key={i} className="cu-td"><span className="cu-sk cu-sk-cell" style={{ width: `${55 + ((k * 7 + i * 13) % 35)}%` }} /></div>)}
        </div>
      ))}
    </div>
  );
}

/** Masaüstü: Excel gibi tablo. Üstte sabit ekleme satırı, hücreler satır içi düzenlenir. */
export default function CustomerTable({ items, customers, fiyatTanimlari, loading, noCustomers, nameRef, highlight, copied, onCopy, onAdd, onUpdate, onDelete, onClear }) {
  const tableRef = useRef(null);
  return (
    <div className="cu-table-card">
      <div className="cu-table" ref={tableRef} role="table" aria-label="Müşteri tablosu">
        <div className="cu-thead">
          <div className="cu-tr cu-head-row" role="row">
            {HEAD.map((h, i) => <div key={i} className="cu-th" role="columnheader">{h}</div>)}
          </div>
          <AddRow customers={customers} fiyatTanimlari={fiyatTanimlari} onAdd={onAdd} nameRef={nameRef} />
        </div>
        {loading ? <SkeletonRows /> : items.length === 0 ? (
          noCustomers
            ? <div className="cu-empty-in"><Empty none inline onNew={() => nameRef.current?.focus()} /></div>
            : <div className="cu-empty-in"><Empty onClear={onClear} /></div>
        ) : items.map((c, i) => (
          <DataRow
            key={c.id ?? `${c.email}-${i}`}
            c={c} r={i}
            fiyatTanimlari={fiyatTanimlari}
            customers={customers}
            onUpdate={onUpdate}
            onDelete={onDelete}
            highlighted={highlight && (c.email || '').toLowerCase() === highlight}
            copied={copied}
            onCopy={onCopy}
          />
        ))}
      </div>
    </div>
  );
}
