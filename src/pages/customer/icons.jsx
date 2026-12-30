/* eslint-disable react-refresh/only-export-components -- yalnızca ikon bileşenlerinden oluşan nesne */
/* Müşteri portalı ikonları — tek çizgi kalınlığında, sade */
const S = ({ children, size = 20, className, stroke = 2 }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

export const Ico = {
  search: (p) => <S {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></S>,
  x: (p) => <S {...p}><path d="M18 6 6 18M6 6l12 12" /></S>,
  ban: (p) => <S {...p}><circle cx="12" cy="12" r="8.5" /><path d="M6 6l12 12" /></S>,
  grid: (p) => <S {...p}><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></S>,
  list: (p) => <S {...p}><path d="M8 6h13M8 12h13M8 18h13" /><circle cx="3.5" cy="6" r=".6" fill="currentColor" /><circle cx="3.5" cy="12" r=".6" fill="currentColor" /><circle cx="3.5" cy="18" r=".6" fill="currentColor" /></S>,
  layers: (p) => <S {...p}><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></S>,
  cube: (p) => <S {...p}><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z" /><path d="M4 7.5 12 12l8-4.5M12 12v9" /></S>,
  sliders: (p) => <S {...p}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></S>,
  user: (p) => <S {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></S>,
  home: (p) => <S {...p}><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /></S>,
  refresh: (p) => <S {...p}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></S>,
  chev: (p) => <S {...p}><path d="m9 6 6 6-6 6" /></S>,
  down: (p) => <S {...p}><path d="m6 9 6 6 6-6" /></S>,
  up: (p) => <S {...p}><path d="M12 19V5M6 11l6-6 6 6" /></S>,
  check: (p) => <S size={14} stroke={3} {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></S>,
  alert: (p) => <S size={16} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.01" /></S>,
  lock: (p) => <S size={17} {...p}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 1 1 8 0v3" /></S>,
  logout: (p) => <S size={17} {...p}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5M5 12h11" /></S>,
  tag: (p) => <S {...p}><path d="M3 12V4h8l10 10-8 8L3 12Z" /><circle cx="7.5" cy="8.5" r="1.5" /></S>,
  // Künye fiyat etiketleri: KDV hariç (delikli boş etiket), KDV dahil (dolu, onaylı), iskonto (% etiket)
  tagOut: (p) => <S {...p}><path d="M3 12V4.8C3 3.8 3.8 3 4.8 3H12l9 9-9 9-9-9Z" /><circle cx="8" cy="8" r="1.4" /></S>,
  tagIn: (p) => <S {...p}><path fill="currentColor" fillOpacity=".14" d="M3 12V4.8C3 3.8 3.8 3 4.8 3H12l9 9-9 9-9-9Z" /><path d="M9.6 12.9l2.3 2.3 4.1-4.1" /></S>,
  sale: (p) => <S {...p}><path d="M3 12V4.8C3 3.8 3.8 3 4.8 3H12l9 9-9 9-9-9Z" /><path d="M14.5 9.5l-5 5" /><circle cx="9.6" cy="9.8" r="1.1" /><circle cx="14.4" cy="14.2" r="1.1" /></S>,
  coin: (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M10 8v8M10 12h3a2 2 0 0 0 0-4h-3" /></S>,
  sort: (p) => <S {...p}><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" /></S>,
  building: (p) => <S {...p}><path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3" /></S>,
  mail: (p) => <S {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></S>,
  phone: (p) => <S {...p}><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1Z" /></S>,
  plus: (p) => <S {...p}><path d="M12 5v14M5 12h14" /></S>,
  minus: (p) => <S {...p}><path d="M5 12h14" /></S>,
  trash: (p) => <S {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></S>,
  send: (p) => <S {...p}><path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z" /></S>,
  basket: (p) => <S {...p}><path d="M3 10h18l-2 10H5L3 10Z" /><path d="m8 10 4-6 4 6M9 14v3M15 14v3M12 14v3" /></S>,
  whatsapp: ({ size = 20, className }) => (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  ),
  bag: (p) => <S {...p}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></S>,
  /* Ürün bilgisi ikonları: her alanın ne olduğu ilk bakışta anlaşılsın */
  hash: (p) => <S {...p}><path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16" /></S>,
  mic: (p) => <S {...p}><rect x="9" y="3" width="6" height="11.5" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></S>,
  pen: (p) => <S {...p}><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></S>,
  barcode: (p) => <S {...p}><path d="M4 6v12M7.5 6v12M11 6v12M13.5 6v12M17 6v12M20 6v12" /></S>,
  box: (p) => <S {...p}><path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" /><path d="m3 8 9 5 9-5M12 13v8" /></S>,
  // Tek parça (adet): üstten görünen silindir; koli ise kutu (box)
  piece: (p) => <S {...p}><ellipse cx="12" cy="6" rx="6" ry="2.6" /><path d="M6 6v11.4c0 1.5 2.7 2.6 6 2.6s6-1.1 6-2.6V6" /></S>,
  scale: (p) => <S {...p}><path d="M12 4v16M7 20h10M5 8h14" /><path d="m5 8-2.5 6a2.5 2.5 0 0 0 5 0L5 8ZM19 8l-2.5 6a2.5 2.5 0 0 0 5 0L19 8Z" /></S>,
  percent: (p) => <S {...p}><path d="M19 5 5 19" /><circle cx="7" cy="7" r="2.4" /><circle cx="17" cy="17" r="2.4" /></S>,
  clock: (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></S>,
  note: (p) => <S {...p}><path d="M6 3h9l4 4v14H6V3Z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></S>,
  receipt: (p) => <S {...p}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" /><path d="M9 8h6M9 12h6M9 16h3" /></S>,
  zoom: (p) => <S {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5M11 8v6M8 11h6" /></S>,
  copy: (p) => <S {...p}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></S>,
  info: (p) => <S {...p}><path d="M12 10.5V17M12 6.8v.01" /></S>,
  /* İndirim oku: fiyat düştü, aşağıdaki yeni fiyatı gösterir */
  drop: (p) => <S {...p}><path d="M7 7l10 10M17 8.5V17H8.5" /></S>,
  /* Markalar: tescilli marka işareti (®) */
  brand: (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M9.5 16.5v-9h3.1a2.6 2.6 0 0 1 0 5.2H9.5M12.4 12.7l3 3.8" /></S>,
  open: (p) => <S {...p}><path d="M14 4h6v6M20 4l-8.5 8.5" /><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" /></S>,
  turn: (p) => <S {...p}><path d="M4 11a8 8 0 0 1 14-4l2 2M20 13a8 8 0 0 1-14 4l-2-2" /><path d="M20 4v5h-5M4 20v-5h5" /></S>,
  apple: (p) => <S {...p}><path d="M12 7c-1.5-1.6-4-1.9-5.8-.6-1.9 1.4-2.6 4-1.9 6.9.7 3 2.6 6.2 4.9 6.2 1.1 0 1.7-.6 2.8-.6s1.7.6 2.8.6c2.3 0 4.2-3.2 4.9-6.2.7-2.9 0-5.5-1.9-6.9C16 5.1 13.5 5.4 12 7Z" /><path d="M12 7c0-1.7.7-3.1 2.2-4" /></S>,
};
