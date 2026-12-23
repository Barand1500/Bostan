import { useState } from 'react';
import { Ico } from './icons';
import { fold, monogram, nameText } from './facts';
import Scroller from './Scroller';

/*
 * Gezinme: reyon ağacı (klasör ağacı gibi açılıp kapanır), alt reyon "mini rafları", marka kutucukları
 * ve telefonda alt menüden açılan marka seçici.
 * Reyonların resmi yoktur; yüzleri içlerindeki ilk ürünlerin fotoğraflarıdır.
 */

export function CatFace({ src, name, icon, children }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={`cp-face${icon ? ' is-icon' : ''}`} aria-hidden="true">
      {children || (src && !broken
        ? <img src={src} alt="" loading="lazy" decoding="async" draggable="false" onError={() => setBroken(true)} />
        : <b>{monogram(name)}</b>)}
    </span>
  );
}

const kidsOf = (kids, id) => kids.get(id ?? null) || [];

export function ReyonTree({ kids, catCount, catPhotos, activeCatId, activePath, onPick, total, dealCount, dealsOn, onDeals, query, setQuery, hits, onDone }) {
  // Kullanıcının açıp kapattıkları; seçili reyonun üstleri kendiliğinden açık durur
  const [toggled, setToggled] = useState(() => new Map());
  const isOpen = (id) => (toggled.has(id) ? toggled.get(id) : activePath.has(id));
  const setOpen = (id, v) => setToggled(m => new Map(m).set(id, v));
  const pick = (id) => { onPick(id); onDone?.(); };

  const onKey = (e) => {
    const tree = e.currentTarget;
    const btns = [...tree.querySelectorAll('.cp-node-btn')].filter(b => !b.closest('[inert]'));
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    const li = btns[i].closest('[data-cid]');
    const id = li ? Number(li.getAttribute('data-cid')) : null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      btns[Math.max(0, Math.min(btns.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      btns[e.key === 'Home' ? 0 : btns.length - 1]?.focus();
    } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && id != null && li?.hasAttribute('aria-expanded')) {
      e.preventDefault();
      setOpen(id, e.key === 'ArrowRight');
    }
  };

  const node = (c, depth) => {
    const children = kidsOf(kids, c.id).filter(k => catCount.get(k.id));
    const has = children.length > 0;
    const open = has && isOpen(c.id);
    const on = activeCatId === c.id;
    const rendered = has && (open || toggled.has(c.id) || activePath.has(c.id));
    return (
      <li key={c.id} data-cid={c.id} role="treeitem" aria-expanded={has ? open : undefined} aria-selected={on}>
        <div className={`cp-node${on ? ' is-on' : ''}${!on && activePath.has(c.id) ? ' is-path' : ''}`} style={{ '--d': depth }}>
          {has
            ? <button type="button" className={`cp-twist${open ? ' is-open' : ''}`} onClick={() => setOpen(c.id, !open)} tabIndex={-1} aria-label={open ? `${c.name} kapat` : `${c.name} aç`}><Ico.chev size={14} stroke={2.4} /></button>
            : <i className="cp-twist" aria-hidden="true" />}
          <button type="button" className="cp-node-btn" onClick={() => { pick(c.id); if (has) setOpen(c.id, true); }} aria-current={on ? 'true' : undefined}>
            <CatFace src={catPhotos.get(c.id)?.[0]} name={c.name} />
            <span className="cp-node-name" title={c.name}>{nameText(c.name)}</span>
            <em>{catCount.get(c.id)}</em>
          </button>
        </div>
        {has && (
          <div className={`cp-kids${open ? ' is-open' : ''}`} inert={!open}>
            <ul role="group">{rendered && children.map(k => node(k, depth + 1))}</ul>
          </div>
        )}
      </li>
    );
  };

  const roots = kidsOf(kids, null).filter(c => catCount.get(c.id));
  return (
    <nav className="cp-tree" aria-label="Reyonlar">
      {/* Arama kutusu üstte sabit durur; reyon listesi altından kayar */}
      {(catCount.size > 12 || query) && (
        <div className="cp-find-bar">
        <label className="cp-find">
          <Ico.search size={15} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && hits?.length) pick(hits[0].cat.id);
              if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery(''); }
            }}
            placeholder="Reyon ara"
            aria-label="Reyon ara"
            enterKeyHint="search"
          />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Reyon aramasını temizle"><Ico.x size={13} /></button>}
        </label>
        </div>
      )}
      {hits ? (
        <ul className="cp-tree-list">
          {hits.length === 0 && <li className="cp-tree-empty">Reyon bulunamadı</li>}
          {hits.map(h => (
            <li key={h.cat.id}>
              <div className={`cp-node${activeCatId === h.cat.id ? ' is-on' : ''}`} style={{ '--d': 0 }}>
                <i className="cp-twist" aria-hidden="true" />
                <button type="button" className="cp-node-btn" onClick={() => { pick(h.cat.id); setQuery(''); }}>
                  <CatFace src={catPhotos.get(h.cat.id)?.[0]} name={h.cat.name} />
                  <span className="cp-node-name">{h.path.length > 0 && <small>{h.path.join(' › ')}</small>}{nameText(h.cat.name)}</span>
                  <em>{catCount.get(h.cat.id)}</em>
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="cp-tree-list" role="tree" aria-label="Reyon ağacı" onKeyDown={onKey}>
          <li role="treeitem" aria-selected={activeCatId == null && !dealsOn}>
            <div className={`cp-node is-top${activeCatId == null && !dealsOn ? ' is-on' : ''}`} style={{ '--d': 0 }}>
              <i className="cp-twist" aria-hidden="true" />
              <button type="button" className="cp-node-btn" onClick={() => pick(null)}>
                <CatFace icon><Ico.grid size={15} /></CatFace>
                <span className="cp-node-name">Tüm ürünler</span>
                <em>{total}</em>
              </button>
            </div>
          </li>
          {dealCount > 0 && (
            <li role="treeitem" aria-selected={dealsOn}>
              <div className={`cp-node is-top is-deal${dealsOn ? ' is-on' : ''}`} style={{ '--d': 0 }}>
                <i className="cp-twist" aria-hidden="true" />
                <button type="button" className="cp-node-btn" onClick={() => { onDeals(); onDone?.(); }} aria-pressed={dealsOn}>
                  <CatFace icon><Ico.tag size={15} /></CatFace>
                  <span className="cp-node-name">İndirimli ürünler</span>
                  <em>{dealCount}</em>
                </button>
              </div>
            </li>
          )}
          {roots.map(c => node(c, 0))}
        </ul>
      )}
    </nav>
  );
}

/** Alt reyonlar: her biri küçük bir raf; üstünde o reyonun ilk üç ürünü durur */
export function SubShelves({ parent, items, activeCatId, catCount, catPhotos, onPick }) {
  const tile = (c, all) => {
    const on = activeCatId === c.id;
    const photos = (catPhotos.get(c.id) || []).slice(0, 3);
    return (
      <button key={all ? 'all' : c.id} type="button" className={`cp-sub${on ? ' is-on' : ''}${all ? ' is-all' : ''}`} onClick={() => onPick(c.id)} aria-pressed={on} data-glow="">
        <span className="cp-sub-shelf" aria-hidden="true">
          {photos.length > 0
            ? photos.map((src, i) => <img key={src} src={src} alt="" loading="lazy" decoding="async" draggable="false" style={{ '--k': i }} onError={(e) => { e.currentTarget.hidden = true; }} />)
            : <b>{all ? <Ico.grid size={28} stroke={1.6} /> : monogram(c.name)}</b>}
        </span>
        <span className="cp-sub-name">{all ? 'Tümü' : nameText(c.name)}</span>
        <em>{catCount.get(c.id)}</em>
      </button>
    );
  };
  return (
    <Scroller className="cp-subs" label={`${parent.name} alt reyonları`} headClass="cp-mini-head" head={<h3>Alt reyonlar</h3>}>
      {tile(parent, true)}
      {items.map(c => tile(c, false))}
    </Scroller>
  );
}

function BrandMark({ m }) {
  const [broken, setBroken] = useState(false);
  return m.gorsel && !broken
    ? <img src={m.gorsel} alt={m.ad} loading="lazy" decoding="async" draggable="false" onError={() => setBroken(true)} />
    : <b className={String(m.ad || '').length > 12 ? 'is-long' : undefined}>{nameText(m.ad)}</b>;
}

/** Markalar: logo kutucukları; logosu olmayanın adı yazılır. Birden çok marka seçilebilir. */
export function BrandStrip({ list, selected, onToggle, onClear }) {
  return (
    <section className="cp-brands" aria-label="Markalar">
      <Scroller label="Markalar" headClass="cp-mini-head" head={(
        <>
          <h3>Markalar</h3>
          {selected.length > 0 && <button type="button" className="cp-link" onClick={onClear}>Temizle</button>}
        </>
      )}>
        {list.map(m => {
          const on = selected.includes(m.id);
          return (
            <button key={m.id} type="button" className={`cp-brand${on ? ' is-on' : ''}${m.gorsel ? '' : ' is-text'}`} onClick={() => onToggle(m.id)} aria-pressed={on} data-glow="" title={m.ad}>
              <BrandMark m={m} />
              <em>{m.count}</em>
              {on && <i className="cp-brand-check"><Ico.check size={11} /></i>}
            </button>
          );
        })}
      </Scroller>
    </section>
  );
}

/** Telefon: alt menüdeki "Markalar". Dokundukça seçilir (birden çok), ürünler arkada hemen süzülür; altta sayı canlı. */
export function BrandPicker({ list, selected, onToggle, onClear, count, onDone }) {
  const [q, setQ] = useState('');
  const f = fold(q.trim());
  const shown = f ? list.filter(m => fold(m.ad).includes(f)) : list;
  return (
    <div className="cp-bpick">
      {list.length > 12 && (
        <label className="cp-find cp-bpick-find">
          <Ico.search size={15} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Marka ara" aria-label="Marka ara"
            onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.stopPropagation(); setQ(''); } }} />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Aramayı temizle"><Ico.x size={14} /></button>}
        </label>
      )}
      {shown.length > 0 ? (
        <div className="cp-bpick-grid">
          {shown.map(m => {
            const on = selected.includes(m.id);
            return (
              <button key={m.id} type="button" className={`cp-brand${on ? ' is-on' : ''}${m.gorsel ? '' : ' is-text'}`} onClick={() => onToggle(m.id)} aria-pressed={on} title={m.ad}>
                <BrandMark m={m} />
                <em>{m.count}</em>
                {on && <i className="cp-brand-check"><Ico.check size={11} /></i>}
              </button>
            );
          })}
        </div>
      ) : <p className="cp-bpick-empty">{list.length ? 'Bu adla bir marka yok' : 'Bu reyonda marka yok'}</p>}
      <footer className="cp-bpick-foot">
        <button type="button" className="cp-cta is-soft" onClick={onClear} disabled={!selected.length}>Temizle</button>
        <button type="button" className="cp-cta" onClick={onDone}>{count} ürünü göster</button>
      </footer>
    </div>
  );
}
