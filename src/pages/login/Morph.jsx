import { useEffect, useRef } from 'react';

/*
 * Kartın yüksekliği, içeriği değişince (adım geçişi, hata mesajı) yumuşakça uyum sağlar.
 * İç kutu ölçülür, dış kutunun yüksekliği CSS geçişiyle ona taşınır.
 */
export default function Morph({ className = '', outerRef, children, ...rest }) {
  const outer = useRef(null);
  const inner = useRef(null);

  useEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i || typeof ResizeObserver === 'undefined') return undefined;
    let first = true;
    const ro = new ResizeObserver(() => {
      const h = i.offsetHeight;
      if (first) {
        first = false;
        o.style.transition = 'none';
        o.style.height = `${h}px`;
        void o.offsetHeight; // geçişi atlayarak ilk yüksekliği yerleştir
        o.style.transition = '';
        return;
      }
      o.style.height = `${h}px`;
    });
    ro.observe(i);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      className={`lx-morph ${className}`}
      ref={(el) => { outer.current = el; if (outerRef) outerRef.current = el; }}
      {...rest}
    >
      <div className="lx-morph-in" ref={inner}>{children}</div>
    </div>
  );
}
