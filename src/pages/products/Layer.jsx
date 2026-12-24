import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

// Açık katmanlar yığını: Esc yalnızca en üstteki katmanı kapatır
const stack = [];
let listening = false;
let lockCount = 0;

function onKey(e) {
  if (e.key !== 'Escape' || stack.length === 0) return;
  if (document.querySelector('.pr-pop')) return;
  if (document.activeElement?.closest('.pr-mrow input, .pr-iskedit input')) return;
  e.stopPropagation();
  stack[stack.length - 1].current?.();
}

/**
 * Gövdeye taşınan tam ekran katman (pencere / çekmece / alt sayfa).
 * Gövdeye taşınır çünkü yüzen menü kabukta daha yüksek bir yığın bağlamında durur.
 * variant: 'sheet' (ortada, telefonda alttan) · 'center' (her yerde ortada) · 'drawer' (sağdan çekmece, telefonda alttan)
 */
export default function Layer({ onClose, variant = 'sheet', children }) {
  const closeRef = useRef(onClose);

  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    stack.push(closeRef);
    if (!listening) { document.addEventListener('keydown', onKey, true); listening = true; }
    if (lockCount++ === 0) {
      const gap = window.innerWidth - document.documentElement.clientWidth;
      document.documentElement.style.overflow = 'hidden';
      if (gap > 0) document.body.style.paddingRight = `${gap}px`;
    }
    return () => {
      stack.splice(stack.indexOf(closeRef), 1);
      if (stack.length === 0 && listening) { document.removeEventListener('keydown', onKey, true); listening = false; }
      if (--lockCount === 0) {
        document.documentElement.style.overflow = '';
        document.body.style.paddingRight = '';
      }
    };
  }, []);

  return createPortal(
    <div className={`pr-layer${variant === 'center' ? ' is-center' : ''}${variant === 'drawer' ? ' is-drawer' : ''}`}>
      <div className="adm-scrim" onClick={() => closeRef.current?.()} />
      {children}
    </div>,
    document.body
  );
}
