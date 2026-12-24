import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useData } from '../context/DataContext';
import CustomerList from './customers/CustomerList';
import CustomerTable from './customers/CustomerTable';
import CustomerDrawer from './customers/CustomerDrawer';
import HelpSheet from './customers/HelpSheet';
import useCopy from './customers/useCopy';
import { I } from './customers/icons';
import { formatPhone, formatTaxId, norm, parseDiscount, validateCustomer } from './customers/helpers';
import './customers/customers.css';

const PAGE = 24;

function useMedia(query) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

export default function Customers() {
  const { customers, addCustomer, updateCustomer, deleteCustomer, loading } = useData();

  const [fiyatTanimlari, setFiyatTanimlari] = useState([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // all | discount | priced
  const [sort, setSort] = useState('name');     // name | new
  const [highlight, setHighlight] = useState(null); // yeni eklenen satırın e-postası
  const [limit, setLimit] = useState(PAGE);
  const [drawer, setDrawer] = useState(null);   // { mode: 'view' | 'edit' | 'new', id }
  const [confirm, setConfirm] = useState(null); // silinecek müşteri
  const [copied, copy] = useCopy();
  const searchRef = useRef(null);
  const nameRef = useRef(null);
  const mobile = useMedia('(max-width: 860px)');

  useEffect(() => {
    fetch('/api/fiyat-tanimlari').then(r => r.ok ? r.json() : []).then(d => setFiyatTanimlari(Array.isArray(d) ? d.filter(ft => Number(ft.varsayilan) !== 1) : [])).catch(() => {});
  }, []);

  const priceNameOf = useCallback((c) => fiyatTanimlari.find(ft => ft.id === c.fiyatTanimlariId)?.ad || null, [fiyatTanimlari]);

  const counts = useMemo(() => ({
    all: customers.length,
    discount: customers.filter(c => parseDiscount(c.discount) > 0).length,
    priced: customers.filter(c => !!c.fiyatTanimlariId && fiyatTanimlari.some(ft => ft.id === c.fiyatTanimlariId)).length,
  }), [customers, fiyatTanimlari]);

  const filtered = useMemo(() => {
    const q = norm(search).trim();
    const qDigits = q.replace(/\D/g, '');
    let list = customers.filter(c => {
      if (filter === 'discount' && !(parseDiscount(c.discount) > 0)) return false;
      if (filter === 'priced' && !priceNameOf(c)) return false;
      if (!q) return true;
      return norm(c.name).includes(q) || norm(c.email).includes(q) || norm(c.taxId).includes(q)
        || (qDigits.length >= 2 && String(c.phone || '').replace(/\D/g, '').includes(qDigits));
    });
    list = [...list].sort(sort === 'new'
      ? (a, b) => (new Date(b.createdAt || 0) - new Date(a.createdAt || 0)) || (b.id - a.id)
      : (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr'));
    return list;
  }, [customers, search, filter, sort, priceNameOf]);


  // "/" aramaya odaklanır
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const current = drawer?.id != null ? customers.find(c => c.id === drawer.id) : null;

  // Excel satırından ekleme: arama/filtreyi sıfırlar, yeni satırı görünür yapar ve vurgular
  const handleInlineAdd = async (data) => {
    const res = await addCustomer(data);
    if (res?.ok === false) return res;
    setSearch(''); setFilter('all'); setLimit(l => Math.max(l, customers.length + 2));
    setHighlight(data.email.toLowerCase());
    return { ok: true };
  };

  useEffect(() => {
    if (!highlight) return;
    const t1 = setTimeout(() => {
      document.querySelector(`[data-cu-email="${CSS.escape(highlight)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 120);
    const t2 = setTimeout(() => setHighlight(null), 2800);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [highlight]);

  const startNew = () => {
    if (mobile) setDrawer({ mode: 'new', id: null });
    else { nameRef.current?.focus(); nameRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  };

  const handleSave = async (mode, customer, v) => {
    const msg = validateCustomer(v, customers, mode === 'new' ? null : customer.id);
    if (msg) return msg;
    const data = {
      name: v.name.trim(),
      email: v.email.trim(),
      phone: formatPhone(v.phone),
      taxId: formatTaxId(v.taxId),
      discount: v.discount.trim() || '0',
      fiyatTanimlariId: v.fiyatTanimlariId || null,
      address: v.address.trim() || undefined,
    };
    if (mode === 'new') {
      const res = await addCustomer({ ...data, password: v.password });
      if (res?.ok === false) return res.error || 'Müşteri eklenemedi.';
      setDrawer(null);
      return '';
    }
    const updates = { ...data, address: v.address.trim() };
    if (v.passwordChanged) updates.password = v.password;
    const res = await updateCustomer(customer.id, updates);
    if (res && res.ok === false) return res.error || 'Müşteri güncellenemedi.';
    setDrawer({ mode: 'view', id: customer.id });
    return '';
  };

  const doDelete = async () => {
    const c = confirm;
    setConfirm(null);
    if (drawer?.id === c.id) setDrawer(null);
    await deleteCustomer(c.id);
  };

  useEffect(() => {
    if (!confirm) return;
    const onKey = (e) => { if (e.key === 'Escape') setConfirm(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirm]);

  const clearAll = () => { setSearch(''); setFilter('all'); setLimit(PAGE); };
  const shown = filtered.slice(0, limit);
  const chips = [
    ['all', 'Tümü'],
    ['discount', 'İskontolu'],
    ...(counts.priced > 0 || filter === 'priced' ? [['priced', 'Fiyat Tipli']] : []),
  ];

  return (
    <div className="cu-root">
      <header className="cu-head">
        <div className="cu-title">
          <h1>Müşteriler</h1>
          <p>
            {loading ? 'Yükleniyor…' : counts.all === 0 ? 'Henüz kimse yok' : <>{counts.all} müşteri{counts.discount > 0 && <> <i>·</i> {counts.discount} iskontolu</>}</>}
          </p>
        </div>
        <div className="cu-head-act">
          <HelpSheet isMobile={mobile} />
          <button type="button" className="adm-btn cu-new" onClick={startNew}>
            <I.plus size={19} />Yeni Müşteri
          </button>
        </div>
      </header>

      <div className="cu-tools">
        <label className="cu-search bx-search-notch">
          <span className="bx-fl-lbl">Ara</span>
          <I.search size={19} />
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={e => { setSearch(e.target.value); setLimit(PAGE); }}
            placeholder="Ad, e-posta, telefon veya VKN ara"
            aria-label="Müşteri ara"
            autoComplete="off"
          />
          {search
            ? <button type="button" className="cu-clear" onClick={() => { setSearch(''); setLimit(PAGE); searchRef.current?.focus(); }} aria-label="Aramayı temizle"><I.x size={15} /></button>
            : <kbd>/</kbd>}
        </label>
        <div className="cu-chips" role="tablist" aria-label="Filtre">
          {chips.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} className={`cu-chip${filter === k ? ' is-on' : ''}`} onClick={() => { setFilter(k); setLimit(PAGE); }}>
              {label}<b>{counts[k]}</b>
            </button>
          ))}
        </div>
        <button type="button" className="cu-sort" onClick={() => { setSort(s => s === 'name' ? 'new' : 'name'); setLimit(PAGE); }} title="Sıralamayı değiştir">
          <I.sort size={16} />{sort === 'name' ? 'A – Z' : 'En Yeni'}
        </button>
      </div>

      {mobile ? (
        <CustomerList
          items={shown}
          loading={loading}
          noCustomers={counts.all === 0}
          priceNameOf={priceNameOf}
          remaining={Math.max(0, filtered.length - shown.length)}
          onMore={() => setLimit(l => l + PAGE)}
          onNew={startNew}
          onClear={clearAll}
          onOpen={(c) => setDrawer({ mode: 'view', id: c.id })}
        />
      ) : (
        <CustomerTable
          items={filtered}
          customers={customers}
          fiyatTanimlari={fiyatTanimlari}
          loading={loading}
          noCustomers={counts.all === 0}
          nameRef={nameRef}
          highlight={highlight}
          copied={copied}
          onCopy={copy}
          onAdd={handleInlineAdd}
          onUpdate={updateCustomer}
          onDelete={setConfirm}
          onClear={clearAll}
        />
      )}

      {mobile && !drawer && (
        <button type="button" className="cu-fab" onClick={startNew} aria-label="Yeni Müşteri"><I.plus size={26} /></button>
      )}

      {mobile && drawer && (drawer.mode === 'new' || current) && (
        <CustomerDrawer
          mode={drawer.mode}
          customer={current}
          customers={customers}
          priceName={current ? priceNameOf(current) : null}
          fiyatTanimlari={fiyatTanimlari}
          blocked={!!confirm}
          onMode={(m) => setDrawer({ mode: m, id: drawer.id })}
          onClose={() => setDrawer(null)}
          onSave={handleSave}
          onDelete={setConfirm}
        />
      )}

      {confirm && createPortal(
        <div className="adm-layer is-center cu-layer-top" role="alertdialog" aria-modal="true" aria-label="Müşteriyi sil">
          <div className="adm-scrim" onClick={() => setConfirm(null)} />
          <div className="adm-dialog">
            <div className="adm-dialog-ico"><I.trash size={26} /></div>
            <h3>Müşteri silinsin mi?</h3>
            <p><b>{confirm.name}</b> kalıcı olarak silinir ve bir daha giriş yapamaz. Bu işlem geri alınamaz.</p>
            <div className="adm-row">
              <button type="button" className="adm-btn is-ghost" onClick={() => setConfirm(null)}>Vazgeç</button>
              <button type="button" className="adm-btn is-danger" onClick={doDelete}>Sil</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
