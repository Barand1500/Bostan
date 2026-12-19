import { useSyncExternalStore } from 'react';

// Telefon düzeni mi? (kabuktaki alt menü eşiğiyle aynı: 860px)
export function useIsMobile(max = 860) {
  const query = `(max-width: ${max}px)`;
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false
  );
}
