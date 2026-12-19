import { useState, useSyncExternalStore } from 'react';
import { useData } from '../../context/DataContext';
import { lower } from './helpers';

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

// Aranan kategori yoksa oradan hızlıca oluştur (üst kategori yok, ana kategori olarak eklenir) ve seçime kat
export function useCatCreate(q, flat, onCreated) {
  const { addCategory } = useData();
  const [creating, setCreating] = useState(false);
  const typed = q.trim();
  const canCreate = typed !== '' && !flat.some((c) => lower(c.name) === lower(typed));
  const create = async () => {
    if (creating || !canCreate) return;
    setCreating(true);
    try {
      const r = await addCategory(typed, null);
      if (r?.ok) onCreated(r.id);
    } finally { setCreating(false); }
  };
  return { typed, canCreate, creating, create };
}
