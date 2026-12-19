import { useCallback, useEffect, useState } from 'react';

const fetchRows = async (tabId) => {
  const data = await fetch(`/api/fiyatlar/liste?fiyat_tanimi_id=${tabId}`).then((r) => (r.ok ? r.json() : []));
  const map = {};
  if (Array.isArray(data)) data.forEach((f) => { (map[f.urun_id] ||= []).push(f); });
  return map;
};

// Seçili fiyat listesinin ürün başına fiyat satırlarını getirir
export default function usePriceList(tabId) {
  const [res, setRes] = useState({ tab: null, map: {} });
  const active = tabId !== 'standart';

  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    fetchRows(tabId).then((map) => { if (alive) setRes({ tab: tabId, map }); }).catch(() => { if (alive) setRes({ tab: tabId, map: {} }); });
    return () => { alive = false; };
  }, [tabId, active]);

  const refresh = useCallback(async () => {
    const map = await fetchRows(tabId);
    setRes({ tab: tabId, map });
  }, [tabId]);

  return {
    loading: active && res.tab !== tabId,
    map: res.tab === tabId ? res.map : {},
    refresh,
  };
}
