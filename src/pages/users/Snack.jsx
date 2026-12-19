import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { I } from './icons';

/** Alt ortada beliren kısa bildirim; isteğe bağlı "Geri al" eylemiyle */
export default function Snack({ tone, msg, actionLabel, onAction, onDone, ms = 5200 }) {
  useEffect(() => {
    const t = setTimeout(onDone, ms);
    return () => clearTimeout(t);
  }, [msg, ms, onDone]);

  return createPortal(
    <div className="us-snack" role="status" aria-live="polite">
      <span className={`us-snack-ok${tone === 'err' ? ' is-err' : ''}`}>{tone === 'err' ? <I.alert size={16} stroke={2.4} /> : <I.check size={14} stroke={2.6} />}</span>
      <span className="us-snack-t">{msg}</span>
      {actionLabel && (
        <button type="button" className="us-snack-a" onClick={() => { onAction?.(); onDone(); }}>
          <I.undo size={15} />{actionLabel}
        </button>
      )}
    </div>,
    document.body
  );
}
