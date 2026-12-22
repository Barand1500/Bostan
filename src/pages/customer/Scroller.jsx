import { useEffect, useRef, useState } from 'react';
import { Ico } from './icons';

/*
 * Yatay kayan şerit: kenarlarda yalnızca kaydırılacak yer varken görünen oklar,
 * dokunmatikte parmakla, masaüstünde okla / trackpad ile / Shift+tekerlekle kayar.
 */
export default function Scroller({ children, className = '', label }) {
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

  return (
    <div className={`cp-scroller${edge.start ? ' at-start' : ''}${edge.end ? ' at-end' : ''}${className ? ` ${className}` : ''}`}>
      <div className="cp-scroller-view" ref={ref} role="group" aria-label={label}>
        <div className="cp-scroller-track" ref={trackRef}>{children}</div>
      </div>
      <button type="button" className="cp-arrow is-prev" onClick={() => go(-1)} tabIndex={-1} aria-label="Geri kaydır"><Ico.chev size={20} className="cp-flip" /></button>
      <button type="button" className="cp-arrow is-next" onClick={() => go(1)} tabIndex={-1} aria-label="İleri kaydır"><Ico.chev size={20} /></button>
    </div>
  );
}
