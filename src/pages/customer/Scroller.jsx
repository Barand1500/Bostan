import { useEffect, useRef, useState } from 'react';
import { Ico } from './icons';

/*
 * Yatay kayan şerit. Oklar kartların üstünde değil, başlık satırının sağındadır (kartı örtüp tıklamayı
 * kaçırmasın); yalnızca kaydırılacak yer varken görünür, uçta olan ok sönük durur.
 * Dokunmatikte parmakla, masaüstünde okla / trackpad ile / Shift+tekerlekle kayar.
 *   head:      başlık satırının içeriği (başlık, sayı, "Tümü")
 *   headClass: başlık satırına eklenecek sınıf
 */
export default function Scroller({ children, className = '', label, head, headClass = '' }) {
  const ref = useRef(null);
  const trackRef = useRef(null);
  const [edge, setEdge] = useState({ start: true, end: true });

  useEffect(() => {
    const el = ref.current;
    const track = trackRef.current;
    if (!el || !track) return undefined;
    let raf = 0;
    const update = () => {
      raf = 0;
      const start = el.scrollLeft <= 4;
      const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
      setEdge(prev => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
    el.addEventListener('scroll', schedule, { passive: true });
    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    ro.observe(track);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      el.removeEventListener('scroll', schedule);
      ro.disconnect();
    };
  }, []);

  const go = (dir) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * Math.max(160, el.clientWidth * 0.82), behavior: 'smooth' });
  };
  const scrollable = !(edge.start && edge.end);

  return (
    <div className={`cp-scroller${className ? ` ${className}` : ''}`}>
      {(head || scrollable) && (
        <div className={`cp-rail-head${headClass ? ` ${headClass}` : ''}`}>
          {head}
          {scrollable && (
            <div className="cp-arrows">
              <button type="button" onClick={() => go(-1)} disabled={edge.start} tabIndex={-1} aria-label="Geri kaydır"><Ico.chev size={17} stroke={2.3} className="cp-flip" /></button>
              <button type="button" onClick={() => go(1)} disabled={edge.end} tabIndex={-1} aria-label="İleri kaydır"><Ico.chev size={17} stroke={2.3} /></button>
            </div>
          )}
        </div>
      )}
      <div className="cp-scroller-view" ref={ref} role="group" aria-label={label}>
        <div className="cp-scroller-track" ref={trackRef}>{children}</div>
      </div>
    </div>
  );
}
