import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { makeAnnouncement, newAnnounceMemory } from './announce';

/*
 * Mağaza anonsu: arada bir ekranın altında beyaz bir kart. Önce yumuşak bir "ding-dong", sonra yazı harf harf
 * belirir (ses açıksa birkaç harfte bir kısık tık). Tıklayınca yazı tamamlanır, bir daha tıklayınca kapanır.
 * Panel, arama, harita, uyarı açıkken ya da ürün eldeyken beklenir; o an çıkarsa anons yarıda kapanır.
 * Cümleler yalnızca gerçek veriden (announce.js). Hareket azaltılmışsa yazı bir anda görünür.
 */

const FIRST = 25000;            // girişten sonra ilk anons
const GAP = [70000, 110000];    // anonslar arası
const RETRY = 30000;            // yarıda kalan anonstan sonra
const QUIET = 2500;             // bir şey kapandıktan sonra beklenen sessizlik
const HOLD = 4000;              // yazı bitince ekranda kalma (yazısız açılışta okuma süresi kadar)
const CHAR = 32;                // harf başına ms

const holdFor = (ann, reduced) => (reduced ? Math.max(HOLD, ann.text.length * 60) : HOLD);
const pauseAfter = (ch) => (/[.!?]/.test(ch) ? 320 : /[,:;]/.test(ch) ? 170 : CHAR);

const Speaker = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" fill="currentColor" fillOpacity=".18" />
    <path className="w1" d="M15.5 9a4 4 0 0 1 0 6" />
    <path className="w2" d="M18 6.5a7.5 7.5 0 0 1 0 11" />
  </svg>
);

const Pin = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" />
  </svg>
);

export default function Announcer({ enabled, busy, highlights, layout, siteName, cartCount, sound, reduced, onShow }) {
  const [ann, setAnn] = useState(null); // { id, kind, pid, segs, text }
  const [phase, setPhase] = useState('gong'); // gong → type → done → out
  const [shown, setShown] = useState(0);
  const [hold, setHold] = useState(false); // fare kartın üstündeyken kapanmaz
  const mem = useRef(null);
  const clock = useRef({ next: 0, quiet: 0, cut: false });

  const start = useEffectEvent((force) => {
    if (!mem.current) mem.current = newAnnounceMemory();
    const a = makeAnnouncement({ highlights, layout, siteName, cartCount }, mem.current, force);
    if (!a) { clock.current.next = Date.now() + RETRY; return null; }
    clock.current.cut = false;
    setAnn({ ...a, id: Date.now() });
    setHold(false);
    setShown(reduced ? a.text.length : 0);
    setPhase(reduced ? 'done' : 'gong');
    return a.text;
  });

  // Zamanlayıcı: sırası gelince, ortalık sakinse anons başlar; bir şey açılırsa anons yarıda kapanır
  const tick = useEffectEvent(() => {
    const c = clock.current;
    const now = Date.now();
    if (busy || document.hidden) {
      c.quiet = now;
      if (ann && phase !== 'out') { c.cut = true; setPhase('out'); }
      return;
    }
    if (ann || now < c.next || now - c.quiet < QUIET) return;
    start();
  });
  useEffect(() => {
    if (!enabled) return undefined;
    clock.current.next = Date.now() + FIRST;
    const t = setInterval(() => tick(), 400);
    // Yalnız geliştirmede: tarayıcı testleri anonsu beklemeden tetikler (tür verilebilir: 'indirim', 'genel' ...)
    if (import.meta.env.DEV) window.__s3announce = (kind) => start(kind);
    return () => {
      clearInterval(t);
      if (import.meta.env.DEV) delete window.__s3announce;
    };
  }, [enabled]);

  // Akış: gong → harf harf yazı → bekle → kaybol
  useEffect(() => {
    if (!ann) return undefined;
    let t;
    if (phase === 'gong') {
      t = setTimeout(() => {
        sound.play('dingdong');
        t = setTimeout(() => setPhase('type'), sound.on ? 1150 : 380);
      }, 60);
    } else if (phase === 'type') {
      const txt = ann.text;
      let i = 0;
      let n = 0;
      const step = () => {
        i += 1;
        setShown(i);
        if (i >= txt.length) { setPhase('done'); return; }
        const ch = txt[i - 1];
        if (ch.trim() && n++ % 3 === 0) sound.play('blip');
        t = setTimeout(step, pauseAfter(ch));
      };
      t = setTimeout(step, CHAR);
    } else if (phase === 'done') {
      if (!hold) t = setTimeout(() => setPhase('out'), holdFor(ann, reduced));
    } else if (phase === 'out') {
      t = setTimeout(() => {
        const c = clock.current;
        c.next = Date.now() + (c.cut ? RETRY : GAP[0] + Math.random() * (GAP[1] - GAP[0]));
        setAnn(null);
      }, 280);
    }
    return () => clearTimeout(t);
  }, [ann, phase, hold, sound, reduced]);

  if (!ann || busy) return null;

  const live = phase === 'gong' || phase === 'type';
  const onCard = () => {
    if (live) { setShown(ann.text.length); setPhase('done'); } else if (phase === 'done') setPhase('out');
  };
  const onGo = (e) => {
    e.stopPropagation();
    setPhase('out');
    onShow(ann.pid);
  };

  // Yazının tamamı baştan dizilir, görünmeyen kısım yer tutar: kart yazarken büyüyüp kaymaz
  const from = [];
  for (let i = 0, at = 0; i < ann.segs.length; at += ann.segs[i].t.length, i++) from.push(at);
  const body = ann.segs.map((s, i) => {
    const vis = Math.max(0, Math.min(s.t.length, shown - from[i]));
    return (
      <span key={i} className={s.k ? `is-${s.k}` : undefined}>
        {s.t.slice(0, vis)}
        {vis < s.t.length && <span className="s3-ann-ghost">{s.t.slice(vis)}</span>}
      </span>
    );
  });

  return (
    <div
      className={`s3-ann s3-glass${live ? ' is-live' : ''}${phase === 'done' ? ' is-done' : ''}${phase === 'out' ? ' is-out' : ''}${ann.pid != null ? ' has-go' : ''}`}
      role="status" key={ann.id} onClick={onCard}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHold(true); }}
      onPointerLeave={() => setHold(false)}
    >
      <span className="s3-ann-ico"><Speaker /></span>
      <div className="s3-ann-body">
        <span className="s3-ann-tag">{layout?.street ? 'Pazarcı Anonsu' : 'Mağaza Anonsu'}</span>
        <p className="s3-ann-txt" aria-hidden="true">{body}</p>
        <span className="s3-ann-sr">{ann.text}</span>
      </div>
      {ann.pid != null && (
        <button type="button" className="s3-ann-go" onClick={onGo} tabIndex={phase === 'done' ? 0 : -1}><Pin /> Yerini Göster</button>
      )}
      {phase === 'done' && !hold && <i className="s3-ann-time" style={{ animationDuration: `${holdFor(ann, reduced)}ms` }} aria-hidden="true" />}
    </div>
  );
}
