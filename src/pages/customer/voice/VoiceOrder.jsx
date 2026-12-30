/*
 * Sesle sipariş paneli. Müşteri siparişini söyler ("10 koli ayçiçek yağı, 5 adet vişne reçeli"); söylediği cümle
 * büyük yazıyla görünür, tanınan ürün adları cümlenin içinde işaretlenir, altında kalemler fiyatlarıyla oluşur.
 * Müşteri kalemi düzeltir (miktar, birim, "hangisi?") ve tek düğmeyle sepete ekler. Ses tanıması olmayan tarayıcıda
 * aynı panel yazarak çalışır. Fiyat, KDV ve indirim sepetle aynı hesaptan gelir (buildLines).
 */
import { useEffect, useMemo, useState } from 'react';
import { Ico } from '../icons';
import { Money } from '../Items';
import Packshot from '../Packshot';
import QtyControl from '../QtyControl';
import { buildLines, kdvLabel, summarize, unitKeyOf } from '../cart';
import { resolveActivePriceList } from '../pricing';
import { fold, nameText } from '../facts';
import { parseOrder } from './parse';
import { buildIndex, matchItem, resolveQty } from './match';
import useSpeech from './useSpeech';
import '../../../styles/cp-voice.css';

const join = (...parts) => parts.map(s => String(s || '').trim()).filter(Boolean).join(' ');
const low = (s) => String(s || '').toLocaleLowerCase('tr-TR');
const cap = (s) => { const t = String(s || ''); return t.charAt(0).toLocaleUpperCase('tr-TR') + t.slice(1); };
// Ayrıştırıcının sade birim yazımı → okunur hali
const UNIT_TEXT = { cuval: 'çuval', bag: 'bağ', sise: 'şişe', kg: 'kilo', g: 'gram', lt: 'litre', ml: 'ml', duzine: 'düzine' };

/* Katalogdan örnek cümle: müşterinin son siparişindeki ürünler öncelikli */
function exampleOf(products, boost, ozelFiyatlar, hasFiyatTanimi) {
  const pool = products.filter(p => p.inStock !== false && p.name);
  // Ad yazıldığı gibi, ölçüden önceki ilk üç söz ("ABALI MAYONEZ 5 LT PET" → "ABALI MAYONEZ")
  const words = (p) => { const w = p.name.split(/\s+/); const k = w.findIndex(x => /\d/.test(x)); return (k < 0 ? w : w.slice(0, k)).slice(0, 3); };
  const short = (p) => words(p).join(' ');
  const picks = [];
  for (const p of [...pool.filter(p => boost.has(p.id)), ...pool]) {
    const w = words(p);
    // Söylenebilir ad (yalnız harf) ve ikinci örnek başka markadan (ilk sözü farklı)
    if (w.length < 2 || w.some(x => !/^\p{L}+$/u.test(x)) || picks.some(x => x.id === p.id || words(x)[0] === w[0])) continue;
    picks.push(p);
    if (picks.length === 2) break;
  }
  if (picks.length < 2) return '10 koli ayçiçek yağı, 5 adet vişne reçeli';
  return picks.map((p, i) => {
    const { list } = resolveActivePriceList(p, ozelFiyatlar, hasFiyatTanimi);
    const unit = low(list?.[0]?.birim_adi || p.unit || 'adet');
    return `${i ? 5 : 10} ${unit} ${short(p)}`;
  }).join(', ');
}

/* Söylenen cümle parçalara bölünür: ürün adı (işaretli), miktar ve birim (kalın), henüz kesinleşmemiş kısım (soluk) */
function pieces(text, items, statusOf, midFrom) {
  const cut = new Set([0, text.length]);
  if (midFrom != null) cut.add(midFrom);
  items.forEach(it => [it.start, it.pStart, it.pEnd, it.end].forEach(n => { if (n >= 0 && n <= text.length) cut.add(n); }));
  const pts = [...cut].sort((a, b) => a - b);
  const out = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k];
    const b = pts[k + 1];
    const i = items.findIndex(it => a >= it.pStart && b <= it.pEnd);
    let cls = i >= 0 ? `vo-m is-${statusOf(i)}` : items.some(it => a >= it.start && b <= it.end) ? 'vo-q' : '';
    if (midFrom != null && a >= midFrom) cls = join(cls, 'is-mid');
    const prev = out[out.length - 1];
    if (prev && prev.cls === cls && prev.i === i) prev.t += text.slice(a, b);
    else out.push({ t: text.slice(a, b), cls, i });
  }
  return out;
}

function MicButton({ state, big = false, onClick }) {
  const on = state !== 'idle';
  return (
    <button
      type="button"
      className={`vo-mic${big ? ' is-big' : ''}${on ? ' is-on' : ''}${state === 'hearing' ? ' is-hearing' : ''}`}
      onClick={onClick}
      aria-pressed={on}
      aria-label={on ? 'Dinlemeyi durdur' : 'Konuşmaya başla'}
      title={on ? 'Dinlemeyi durdur' : 'Konuşmaya başla'}
    >
      <span className="vo-rings" aria-hidden="true"><i /><i /><i /></span>
      {on
        ? <span className="vo-bars" aria-hidden="true"><i /><i /><i /><i /><i /></span>
        : <Ico.mic size={big ? 32 : 22} stroke={big ? 1.9 : 2} />}
    </button>
  );
}

export default function VoiceOrder({ products, productById, priceCtx, boost, kdvOn = true, dv, onAdd, onSearch }) {
  const [text, setText] = useState('');
  const [live, setLive] = useState(null); // dinlerken: { fin, mid }
  const [over, setOver] = useState({});   // kalem anahtarı → müşterinin düzeltmesi { pid, qty, unitKey, off }
  const [hot, setHot] = useState(-1);     // üstüne gelinen kalem (cümledeki karşılığı vurgulanır)
  const speech = useSpeech((fin, mid, ended) => {
    if (ended) { setText(t => join(t, fin)); setLive(null); return; }
    setLive({ fin, mid });
  });
  const [editing, setEditing] = useState(!speech.supported);
  const listening = speech.state !== 'idle';

  // Panel açılınca hemen dinlemeye başlar (mikrofon düğmesine basıp gelindi)
  const { start, stop } = speech;
  useEffect(() => { if (speech.supported) start(); }, [speech.supported, start]);

  const { ozelFiyatlar, hasFiyatTanimi, markalar } = priceCtx;
  const index = useMemo(() => {
    const brandById = new Map((markalar || []).map(m => [m.id, m.ad]));
    return buildIndex(products, p => brandById.get(p.markaId));
  }, [products, markalar]);
  const example = useMemo(() => exampleOf(products, boost, ozelFiyatlar, hasFiyatTanimi), [products, boost, ozelFiyatlar, hasFiyatTanimi]);

  const full = live ? join(text, live.fin, live.mid) : text;
  const midFrom = live?.mid ? full.length - live.mid.length : null;
  const items = useMemo(() => parseOrder(full), [full]);

  const rows = useMemo(() => items.map((it, i) => {
    const phrase = full.slice(it.pStart, it.pEnd);
    const key = `${i}|${fold(phrase)}`;
    const m = matchItem(it, index, boost);
    const o = over[key] || {};
    const p = (o.pid != null && productById.get(o.pid)) || m.pick;
    if (!p) return { key, i, phrase, m, p: null, status: 'none' };
    const { list } = resolveActivePriceList(p, ozelFiyatlar, hasFiyatTanimi);
    const r = resolveQty(it, p, list);
    const row = (o.unitKey != null && list?.find(f => unitKeyOf(f) === o.unitKey)) || r.row;
    const unitKey = unitKeyOf(row);
    const qty = o.qty ?? r.qty;
    const line = buildLines({ cart: { [p.id]: { [unitKey]: qty } }, productById, ...priceCtx })[0];
    const out = p.inStock === false;
    const status = o.off ? 'off' : out ? 'out' : m.status === 'choose' && o.pid == null ? 'choose' : 'ok';
    return { key, i, phrase, it, m, p, list, unitKey, qty, line, out, off: !!o.off, miss: o.unitKey == null && r.miss, status };
  }), [items, full, index, boost, over, productById, ozelFiyatlar, hasFiyatTanimi, priceCtx]);

  const addable = rows.filter(r => r.p && !r.off && !r.out && r.qty > 0);
  const sum = summarize(addable.map(r => r.line));
  const parts = pieces(full, items, (i) => rows[i]?.status || 'none', midFrom);
  const set = (key, patch) => setOver(o => ({ ...o, [key]: { ...o[key], ...patch } }));

  const toggle = () => {
    if (listening) { stop(); return; }
    setEditing(false);
    start();
  };
  const clear = () => { stop(); setText(''); setLive(null); setOver({}); };
  const edit = () => { stop(); setEditing(true); };
  const add = () => {
    stop();
    onAdd(addable.map(r => ({ pid: r.p.id, unitKey: r.unitKey, qty: r.qty, unit: r.line.unit, name: r.p.name })));
  };

  const hasText = !!full.trim();
  const hero = !hasText && !editing;

  return (
    <div className={`vo${listening ? ' is-listening' : ''}`}>
      {hero ? (
        <div className="vo-hero">
          <MicButton state={speech.state} big onClick={toggle} />
          <h3>{listening ? 'Dinliyorum' : 'Siparişinizi söyleyin'}</h3>
          <p className="vo-lead">Ürünleri miktarıyla, art arda söyleyin. Ürün adı, marka ve ölçü yeter.</p>
          <p className="vo-example">
            Örneğin <button type="button" onClick={() => { stop(); setText(example); }}>“{example}”</button>
          </p>
          {speech.error && <p className="vo-err" role="alert"><Ico.alert size={15} /> {speech.error}</p>}
          <button type="button" className="vo-ghost" onClick={edit}><Ico.pen size={15} /> Yazarak girin</button>
          <p className="vo-privacy">Sesiniz tarayıcınızın ses tanıma hizmetinde yazıya çevrilir; kaydedilmez.</p>
        </div>
      ) : (
        <section className="vo-said" aria-live="polite">
          <div className="vo-said-head">
            <span className="vo-label">
              {listening ? <><i className="vo-dot" aria-hidden="true" /> Dinliyorum</> : editing ? 'Siparişinizi yazın' : 'Söylediğiniz'}
            </span>
            {hasText && !editing && (
              <span className="vo-tools">
                <button type="button" onClick={edit}><Ico.pen size={14} /> Düzenle</button>
                <button type="button" onClick={clear}><Ico.x size={14} /> Temizle</button>
              </span>
            )}
          </div>
          {editing ? (
            <>
              <textarea
                className="vo-input"
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={3}
                placeholder={`Örneğin: ${example}`}
                aria-label="Sipariş"
                autoFocus
              />
              {!speech.supported && <p className="vo-hint">Bu tarayıcı sesli girişi desteklemiyor; siparişi yazarak verebilirsiniz. Kalemleri virgülle ayırın.</p>}
            </>
          ) : (
            <p className={`vo-text${listening ? ' is-live' : ''}`} onClick={() => { if (!listening) setEditing(true); }}>
              {parts.map((s, k) => (s.cls
                ? <span key={k} className={`${s.cls}${s.i >= 0 && s.i === hot ? ' is-hot' : ''}`}>{s.t}</span>
                : s.t))}
            </p>
          )}
          {speech.error && <p className="vo-err" role="alert"><Ico.alert size={15} /> {speech.error}</p>}
        </section>
      )}

      {rows.length > 0 && (
        <ol className="vo-list">
          {rows.map((r, n) => {
            if (!r.p) {
              return (
                <li key={r.key} className="vo-row is-none" style={{ '--i': n }} onMouseEnter={() => setHot(r.i)} onMouseLeave={() => setHot(-1)}>
                  <span className="vo-n">{n + 1}</span>
                  <div className="vo-none"><b>“{r.phrase}”</b><small>Katalogda bulunamadı</small></div>
                  <button type="button" className="vo-link" onClick={() => onSearch(r.phrase)}>Katalogda ara</button>
                </li>
              );
            }
            if (r.off) {
              return (
                <li key={r.key} className="vo-row is-off" style={{ '--i': n }}>
                  <span className="vo-n">{n + 1}</span>
                  <span className="vo-offtext">{nameText(r.p.name)} çıkarıldı</span>
                  <button type="button" className="vo-link" onClick={() => set(r.key, { off: false, qty: undefined })}>Geri al</button>
                </li>
              );
            }
            const u = low(r.line.unit);
            const said = r.it.unit && UNIT_TEXT[r.it.unit] ? UNIT_TEXT[r.it.unit] : r.it.unit;
            return (
              <li key={r.key} className={`vo-row${r.out ? ' is-out' : ''}`} style={{ '--i': n }} onMouseEnter={() => setHot(r.i)} onMouseLeave={() => setHot(-1)}>
                <span className="vo-n">{n + 1}</span>
                <span className="cp-line-img vo-img"><Packshot src={r.p.image} dv={dv} name={r.p.name} /></span>
                <div className="vo-main">
                  <b className="vo-name">{nameText(r.p.name)}</b>
                  <span className="vo-unit">{cap(u)} · <Money n={r.line.price} sym={r.line.pr.sembol} />{kdvOn && kdvLabel(r.line) && <small> · {kdvLabel(r.line)}</small>}</span>
                  {r.out && <span className="vo-out">Stokta yok · sepete eklenmez</span>}
                  {r.miss && said && <span className="vo-note"><Ico.alert size={14} /> Bu üründe “{said}” yok; {u} olarak eklenir</span>}
                  {r.m.status === 'choose' && r.m.options.length > 1 && (
                    <div className="vo-pick" role="group" aria-label="Hangi ürün?">
                      <span>Hangisi?</span>
                      <div className="vo-pick-row">
                        {r.m.options.map(o => (
                          <button key={o.p.id} type="button" aria-pressed={o.p.id === r.p.id} onClick={() => set(r.key, { pid: o.p.id, unitKey: undefined })} title={o.p.name}>
                            {nameText(o.p.name)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {!r.out && (
                    <div className="vo-ctl">
                      <QtyControl qty={r.qty} unit={u} variant="line" onChange={(q) => set(r.key, q > 0 ? { qty: q, off: false } : { off: true })} />
                      {r.list?.length > 1 && (
                        <span className="vo-units" role="group" aria-label="Birim">
                          {r.list.map(f => (
                            <button key={unitKeyOf(f)} type="button" aria-pressed={unitKeyOf(f) === r.unitKey} onClick={() => set(r.key, { unitKey: unitKeyOf(f) })}>
                              {cap(low(f.birim_adi || r.p.unit))}
                            </button>
                          ))}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {!r.out && (
                  <div className="vo-sum">
                    {r.line.saving > 0.004 && <s><Money n={r.line.listTotal} sym={r.line.pr.sembol} /></s>}
                    <Money n={r.line.total} sym={r.line.pr.sembol} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {!hero && (
        <footer className="vo-foot">
          {speech.supported && <MicButton state={speech.state} onClick={toggle} />}
          <button type="button" className="cp-cta vo-add" disabled={!addable.length} onClick={add}>
            <span>{addable.length ? `Sepete ekle · ${addable.length} kalem` : 'Sepete ekle'}</span>
            {addable.length > 0 && <Money n={sum.total} />}
          </button>
        </footer>
      )}
    </div>
  );
}
