import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useData } from '../context/DataContext';
import { foldTr } from '../utils/turkishSearch';
import HelpSheet from './users/HelpSheet';
import UserRow from './users/UserRow';
import UsersTable from './users/UsersTable';
import UserDrawer from './users/UserDrawer';
import DeleteDialog from './users/DeleteDialog';
import Snack from './users/Snack';
import { I } from './users/icons';
import { PAGES, isSysAdmin } from './users/helpers';
import './users/users.css';

const PAGE_SIZE = 30;
const MQ = '(max-width: 860px)';
const subscribeMq = (cb) => { const m = window.matchMedia(MQ); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };
const useMobile = () => useSyncExternalStore(subscribeMq, () => window.matchMedia(MQ).matches, () => false);
const FILTERS = [
  { id: 'all', label: 'Tümü' },
  { id: 'admin', label: 'Yönetici' },
  { id: 'staff', label: 'Personel' },
  { id: 'none', label: 'Yetkisiz' },
];

const matchesFilter = (u, f) => {
  if (f === 'admin') return isSysAdmin(u);
  if (f === 'staff') return !isSysAdmin(u);
  if (f === 'none') return !isSysAdmin(u) && (u.allowedPages || []).length === 0;
  return true;
};

export default function Users() {
  const { users, updateUser, deleteUser } = useData();
  const mobile = useMobile();

  const [search, setSearchRaw] = useState('');
  const [filter, setFilterRaw] = useState('all');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [drawer, setDrawer] = useState(null); // null | 'new' | kullanıcı id'si
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(() => new Set());
  const [snack, setSnack] = useState(null);
  const [fresh, setFresh] = useState('');
  const searchRef = useRef(null);
  // Arama veya süzgeç değişince listeye baştan başla
  const setSearch = (v) => { setSearchRaw(v); setLimit(PAGE_SIZE); };
  const setFilter = (v) => { setFilterRaw(v); setLimit(PAGE_SIZE); };
  const updateRef = useRef(updateUser);
  useEffect(() => { updateRef.current = updateUser; });

  const counts = useMemo(() => {
    const c = { all: users.length, admin: 0, staff: 0, none: 0 };
    users.forEach((u) => {
      if (isSysAdmin(u)) c.admin++;
      else { c.staff++; if ((u.allowedPages || []).length === 0) c.none++; }
    });
    return c;
  }, [users]);

  const q = foldTr(search.trim());
  const list = useMemo(
    () => users.filter((u) => matchesFilter(u, filter) && (!q || foldTr(u.contact || '').includes(q) || foldTr(u.username || '').includes(q))),
    [users, filter, q]
  );
  const visible = list.slice(0, limit);

  // "/" tuşu aramaya odaklanır
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Yeni eklenen satırı görünür kıl ve kısa süre vurgula
  useEffect(() => {
    if (!fresh) return undefined;
    const t1 = setTimeout(() => document.querySelector(`[data-user="${CSS.escape(fresh)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
    const t2 = setTimeout(() => setFresh(''), 3200);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [fresh]);

  const clearSnack = useCallback(() => setSnack(null), []);
  const say = (msg, undo, tone) => setSnack({ k: Date.now(), msg, undo, tone });

  const withBusy = async (id, fn) => {
    setBusy((s) => new Set(s).add(id));
    try { await fn(); } finally { setBusy((s) => { const n = new Set(s); n.delete(id); return n; }); }
  };

  // Tek tıkla yetki aç/kapat — "Geri al" ile döndürülebilir
  const togglePage = (u, pageId) => {
    if (isSysAdmin(u) || busy.has(u.id)) return; // yönetici yetkileri değiştirilemez
    const prev = u.allowedPages || [];
    const had = prev.includes(pageId);
    const next = had ? prev.filter((p) => p !== pageId) : [...prev, pageId];
    const label = PAGES.find((p) => p.id === pageId)?.label;
    withBusy(u.id, async () => {
      const res = await updateRef.current(u.id, { allowedPages: next });
      if (res?.ok === false) { say(res.error || 'Yetki güncellenemedi.', null, 'err'); return; }
      say(`${u.contact || u.username}: ${label} erişimi ${had ? 'kapatıldı' : 'açıldı'}`, () => withBusy(u.id, () => updateRef.current(u.id, { allowedPages: prev })));
    });
  };

  // Satır içi hücre kaydı: hata metni döndürür, başarıda boş döner
  const saveField = async (u, field, raw, fromBlur) => {
    const label = u.contact || u.username;
    let err = '';
    let v = raw;
    if (field === 'contact') {
      v = raw.trim();
      if (!v) err = 'Ad Soyad boş bırakılamaz.';
      else if (v === (u.contact || '')) return '';
    } else if (field === 'username') {
      v = raw.trim().replace(/\s/g, '');
      if (!v) err = 'Kullanıcı adı boş bırakılamaz.';
      else if (v === u.username) return '';
      else if (users.some((o) => o.id !== u.id && o.username.toLowerCase() === v.toLowerCase())) err = 'Bu kullanıcı adı başka bir kişide kayıtlı.';
    } else if (field === 'password') {
      if (!raw || raw === (u.password || '')) return '';
    }
    if (err) { if (fromBlur) say(err, null, 'err'); return err; }
    const key = { contact: 'contact', username: 'username', password: 'password' }[field];
    const res = await updateRef.current(u.id, { [key]: v });
    if (res?.ok === false) {
      const msg = res.error || 'Kaydedilemedi.';
      if (fromBlur) say(msg, null, 'err');
      return msg;
    }
    say(`${label}: ${{ contact: 'ad', username: 'kullanıcı adı', password: 'şifre' }[field]} güncellendi`);
    return '';
  };

  const onAdded = (name, username) => {
    say(`${name} eklendi`);
    setSearch('');
    setFilter('all');
    setLimit((l) => Math.max(l, users.length + 1));
    setFresh(username);
  };

  const current = drawer !== null && drawer !== 'new' ? users.find((u) => u.id === drawer) : null;
  const drawerOpen = drawer === 'new' || !!current;

  const onSaved = (msg, newUsername) => {
    setDrawer(null);
    if (msg) say(msg);
    if (newUsername) {
      setSearch(''); setFilter('all');
      setLimit((l) => Math.max(l, users.length + 1));
      setFresh(newUsername);
    }
  };

  const confirmDelete = async () => {
    const u = del;
    setDel(null);
    const res = await deleteUser(u.id);
    if (res?.ok === false) { say(res.error || 'Kullanıcı silinemedi.', null, 'err'); return; }
    setDrawer(null);
    say(`${u.contact || u.username} silindi`);
  };

  const filtered = q || filter !== 'all';

  return (
    <div className="us-page">
      <header className="us-head">
        <div className="us-head-t">
          <h1>Kullanıcılar</h1>
          <p>Panele girebilen ekip arkadaşlarınız ve erişebildikleri sayfalar</p>
        </div>
        <div className="us-head-a">
          <HelpSheet isMobile={mobile} />
        </div>
      </header>

      <div className="us-tools">
        <label className="us-search bx-search-notch">
          <span className="bx-fl-lbl">Ara</span>
          <I.search size={20} />
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { setSearch(''); e.currentTarget.blur(); } }}
            placeholder="Ad veya kullanıcı adı ara…"
            aria-label="Kullanıcı ara"
            autoComplete="off"
          />
          {search ? (
            <button type="button" className="us-search-x" onClick={() => { setSearch(''); searchRef.current?.focus(); }} aria-label="Aramayı temizle"><I.x size={16} /></button>
          ) : <kbd>/</kbd>}
        </label>
        <div className="us-seg" role="tablist" aria-label="Süz">
          {FILTERS.filter((f) => f.id !== 'none' || counts.none > 0 || filter === 'none').map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={filter === f.id ? 'is-on' : ''} onClick={() => setFilter(f.id)}>
              {f.label}<b>{counts[f.id]}</b>
            </button>
          ))}
        </div>
      </div>

      {visible.length > 0 || !mobile ? (
        <>
          {mobile ? (
            <div className="us-list">
              {visible.map((u, i) => (
                <UserRow
                  key={u.id}
                  user={u}
                  index={i}
                  isNew={fresh === u.username}
                  busy={busy.has(u.id)}
                  onToggle={togglePage}
                  onEdit={(x) => setDrawer(x.id)}
                  onDelete={setDel}
                />
              ))}
            </div>
          ) : (
            <UsersTable
              users={visible}
              allUsers={users}
              busy={busy}
              fresh={fresh}
              onSave={saveField}
              onToggle={togglePage}
              onDelete={setDel}
              onAdded={onAdded}
              onCopied={(n) => say(`${n}: giriş bilgileri kopyalandı`)}
            />
          )}
          {!mobile && visible.length === 0 && filtered && (
            <div className="us-empty is-inline">
              <h3>Eşleşen Kullanıcı Yok</h3>
              <p>{q ? <>“{search.trim()}” için sonuç bulunamadı.</> : 'Bu süzgece uyan kimse yok.'}</p>
              <button type="button" className="adm-btn is-ghost" onClick={() => { setSearch(''); setFilter('all'); }}>Süzgeçleri Temizle</button>
            </div>
          )}
          {list.length > visible.length && (
            <button type="button" className="us-more" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
              Daha Fazla Göster <b>{list.length - visible.length} kişi daha</b>
            </button>
          )}
        </>
      ) : filtered ? (
        <div className="us-empty">
          <span className="us-empty-art"><I.search size={30} /></span>
          <h3>Eşleşen Kullanıcı Yok</h3>
          <p>{q ? <>“{search.trim()}” için sonuç bulunamadı.</> : 'Bu süzgece uyan kimse yok.'}</p>
          <button type="button" className="adm-btn is-ghost" onClick={() => { setSearch(''); setFilter('all'); }}>Süzgeçleri Temizle</button>
        </div>
      ) : (
        <div className="us-empty">
          <span className="us-empty-art"><I.users size={32} /></span>
          <h3>Henüz Kullanıcı Yok</h3>
          <p>Ekip arkadaşlarınızı ekleyin; her biri yalnızca izin verdiğiniz sayfaları görsün.</p>
          <button type="button" className="adm-btn" onClick={() => setDrawer('new')}><I.plus size={19} stroke={2.3} />İlk Kullanıcıyı Ekle</button>
        </div>
      )}

      {mobile && !drawerOpen && (
        <button type="button" className="us-fab" onClick={() => setDrawer('new')} aria-label="Yeni Kullanıcı"><I.plus size={26} /></button>
      )}
      {drawerOpen && mobile && (
        <UserDrawer
          key={drawer}
          user={current}
          users={users}
          onClose={() => setDrawer(null)}
          onDelete={setDel}
          onSaved={onSaved}
        />
      )}
      {del && <DeleteDialog user={del} onCancel={() => setDel(null)} onConfirm={confirmDelete} />}
      {snack && <Snack key={snack.k} tone={snack.tone} msg={snack.msg} actionLabel={snack.undo ? 'Geri Al' : ''} onAction={snack.undo} onDone={clearSnack} />}
    </div>
  );
}
