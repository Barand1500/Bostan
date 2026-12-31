/* eslint-disable react-refresh/only-export-components -- yalnızca ikon bileşenlerinden oluşan nesne */
/* Ayarlar sayfası ikonları: kabuk ikonlarıyla aynı çizgi stili (currentColor) */
import { A } from '../../components/admin/icons';

const S = ({ size = 20, stroke = 1.9, children, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {children}
  </svg>
);

export const I = {
  ...A,
  store: (p) => <S {...p}><path d="M4 9.5 5.6 4.5h12.8L20 9.5" /><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" /><path d="M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20" /></S>,
  cube: (p) => <S {...p}><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z" /><path d="M4 7.5 12 12l8-4.5M12 12v9" /></S>,
  layout: (p) => <S {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="2.8" /><path d="M3.5 9.5h17M9.5 9.5v10" /></S>,
  cart: (p) => <S {...p}><path d="M3.5 4.5h2.2l2 10.2a1.5 1.5 0 0 0 1.5 1.2h7.6a1.5 1.5 0 0 0 1.5-1.1l1.5-6.1H6.4" /><circle cx="9.5" cy="19.5" r="1.3" /><circle cx="16.5" cy="19.5" r="1.3" /></S>,
  coins: (p) => <S {...p}><circle cx="9" cy="9" r="5.5" /><path d="M14.6 6.2A5.5 5.5 0 1 1 9.4 14.4M9 6.8v4.4M7.3 8.4h2.8a1 1 0 0 1 0 2H8a1 1 0 0 0 0 2h2.8" /></S>,
  tag: (p) => <S {...p}><path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7a1 1 0 0 1 .7.3l7.6 7.6a1 1 0 0 1 0 1.4l-7.7 7.7a1 1 0 0 1-1.4 0l-7.6-7.6a1 1 0 0 1-.3-.7Z" /><circle cx="8.3" cy="8.3" r="1.3" /></S>,
  layers: (p) => <S {...p}><path d="m12 3.5 8.5 4.6L12 12.7 3.5 8.1 12 3.5Z" /><path d="m3.5 12.2 8.5 4.6 8.5-4.6M3.5 16.2l8.5 4.6 8.5-4.6" /></S>,
  folder: (p) => <S {...p}><path d="M3.5 7.2V18a1.8 1.8 0 0 0 1.8 1.8h13.4a1.8 1.8 0 0 0 1.8-1.8V9.5a1.8 1.8 0 0 0-1.8-1.8h-7L9.6 5H5.3a1.8 1.8 0 0 0-1.8 1.8v.4Z" /></S>,
  bookmark: (p) => <S {...p}><path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1Z" /></S>,
  image: (p) => <S {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="2.8" /><circle cx="9" cy="10" r="1.7" /><path d="m4 17.5 4.8-4.6a1.6 1.6 0 0 1 2.2 0l2 1.9 2.2-2.4a1.6 1.6 0 0 1 2.3 0l2.6 2.8" /></S>,
  database: (p) => <S {...p}><ellipse cx="12" cy="6" rx="7.5" ry="2.8" /><path d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8" /></S>,
  search: (p) => <S {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-3.6-3.6" /></S>,
  plus: (p) => <S {...p}><path d="M12 5v14M5 12h14" /></S>,
  edit: (p) => <S {...p}><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17l-1 3Z" /><path d="m14.5 7.5 3 3" /></S>,
  trash: (p) => <S {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.2A1.8 1.8 0 0 0 8.8 21h6.4a1.8 1.8 0 0 0 1.8-1.8L18 7M9 7V4.5h6V7" /></S>,
  refresh: (p) => <S {...p}><path d="M20 11a8 8 0 0 0-14.3-4.2L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14.3 4.2L20 15.5M20 20v-4.5h-4.5" /></S>,
  upload: (p) => <S {...p}><path d="M12 15.5V4M7.5 8.5 12 4l4.5 4.5M4.5 15v2.5A2 2 0 0 0 6.5 19.5h11a2 2 0 0 0 2-2V15" /></S>,
  download: (p) => <S {...p}><path d="M12 4v11.5M7.5 11 12 15.5 16.5 11M4.5 15v2.5A2 2 0 0 0 6.5 19.5h11a2 2 0 0 0 2-2V15" /></S>,
  back: (p) => <S {...p}><path d="m15 6-6 6 6 6" /></S>,
  down: (p) => <S {...p}><path d="m6 9 6 6 6-6" /></S>,
  up: (p) => <S {...p}><path d="m6 15 6-6 6 6" /></S>,
  grip: (p) => <S {...p} stroke={0}><circle cx="9" cy="6.5" r="1.5" fill="currentColor" /><circle cx="15" cy="6.5" r="1.5" fill="currentColor" /><circle cx="9" cy="12" r="1.5" fill="currentColor" /><circle cx="15" cy="12" r="1.5" fill="currentColor" /><circle cx="9" cy="17.5" r="1.5" fill="currentColor" /><circle cx="15" cy="17.5" r="1.5" fill="currentColor" /></S>,
  info: (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.8v.1" /></S>,
  lock: (p) => <S {...p}><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></S>,
  warn: (p) => <S {...p}><path d="M12 4 2.8 19.5a1 1 0 0 0 .9 1.5h16.6a1 1 0 0 0 .9-1.5L12 4Z" /><path d="M12 10v4.5M12 17.3v.1" /></S>,
  msg: (p) => <S {...p}><path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17H11l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5Z" /></S>,
  wa: ({ size = 18, className, ...p }) => (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...p}>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  ),
  note: (p) => <S {...p}><path d="M6 3.5h9l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V5A1.5 1.5 0 0 1 6.5 3.5Z" /><path d="M14.5 3.5V8H19M8.5 12.5h7M8.5 16h5" /></S>,
  package: (p) => <S {...p}><path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" /><path d="m3 8 9 5 9-5M12 13v8" /></S>,
  user: (p) => <S {...p}><circle cx="12" cy="8" r="3.6" /><path d="M4.5 20c.7-4 3.5-6 7.5-6s6.8 2 7.5 6" /></S>,
  apple: (p) => <S {...p}><path d="M12 8.2c-1.3-1.2-3-1.5-4.4-.9C5.6 8.2 5 10.6 5.7 13.2c.8 2.9 2.7 6.3 4.4 6.3.8 0 1.1-.5 1.9-.5s1.1.5 1.9.5c1.7 0 3.6-3.4 4.4-6.3.7-2.6.1-5-1.9-5.9-1.4-.6-3.1-.3-4.4.9Z" /><path d="M12 8.2c0-2 .9-3.6 2.7-4.4" /></S>,
  star: (p) => <S {...p}><path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.8Z" /></S>,
  clock: (p) => <S {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></S>,
  globe: (p) => <S {...p}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5s1.2-6.2 3.6-8.5Z" /></S>,
  bulb: (p) => <S {...p}><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z" /></S>,
  box: (p) => <S {...p}><rect x="3.5" y="4" width="17" height="5" rx="1.6" /><path d="M5 9v8.5A1.8 1.8 0 0 0 6.8 19.3h10.4A1.8 1.8 0 0 0 19 17.5V9M10 13h4" /></S>,
  spark: (p) => <S {...p}><path d="M12 3.5 14 9l5.5 2L14 13l-2 5.5L10 13l-5.5-2L10 9l2-5.5Z" /></S>,
  hash: (p) => <S {...p}><path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16" /></S>,
  barcode: (p) => <S {...p}><path d="M4 6v12M7 6v12M11 6v12M14 6v12M17 6v12M20 6v12" /></S>,
  scale: (p) => <S {...p}><path d="M6 8h12l2.2 11H3.8L6 8Z" /><circle cx="12" cy="5.5" r="2" /></S>,
  receipt: (p) => <S {...p}><path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8v-17Z" /><path d="M9.5 8.5h5M9.5 12h5" /></S>,
  stock: (p) => <S {...p}><path d="M4 20V10M10 20V5M16 20v-7M21 20H3" /></S>,
  text: (p) => <S {...p}><path d="M5 6h14M5 11h14M5 16h9" /></S>,
  phone: (p) => <S {...p}><path d="M6.6 3.5h2.7l1.4 4-1.8 1.3a11 11 0 0 0 5.8 5.8l1.3-1.8 4 1.4v2.7a2 2 0 0 1-2.2 2A15.5 15.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2Z" /></S>,
  calendar: (p) => <S {...p}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></S>,
  sort: (p) => <S {...p}><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" /></S>,
  cursor: (p) => <S {...p}><path d="m5 4 14 6.5-5.8 1.7L11 18 5 4Z" /></S>,
  qr: (p) => <S {...p}><rect x="4" y="4" width="6" height="6" rx="1.3" /><rect x="14" y="4" width="6" height="6" rx="1.3" /><rect x="4" y="14" width="6" height="6" rx="1.3" /><path d="M14 14h2.5v2.5M20 14v.1M14 20h.1M17 20h3v-3.5" /></S>,
  link: (p) => <S {...p}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></S>,
  copy: (p) => <S {...p}><rect x="8.5" y="8.5" width="11" height="11" rx="2.4" /><path d="M15.5 8.5V6.4a2 2 0 0 0-2-2H6.4a2 2 0 0 0-2 2v7.1a2 2 0 0 0 2 2h2.1" /></S>,
  ext: (p) => <S {...p}><path d="M14 4.5h5.5V10M19.5 4.5 11 13M17 14v3.5a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2H10" /></S>,
  printer: (p) => <S {...p}><path d="M7 9V4.5h10V9" /><rect x="4" y="9" width="16" height="8" rx="2.4" /><path d="M7 14.5h10V20H7z" /></S>,
  pin: (p) => <S {...p}><path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 0 0-13 0c0 5.4 6.5 11 6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></S>,
  megaphone: (p) => <S {...p}><path d="M3 11v2a1 1 0 0 0 1 1h2.5l4.5 4V6L6.5 10H4a1 1 0 0 0-1 1Z" /><path d="M15.5 8.5a4.5 4.5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12" /></S>,
};
