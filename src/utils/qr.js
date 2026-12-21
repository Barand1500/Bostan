/* QR kod yardımcıları: modül matrisi, SVG yolu ve PNG üretimi (qrcode-generator üzerine) */
import qrcode from 'qrcode-generator';

/** Metni QR modül matrisine çevirir. Çok uzun metinde null döner. */
export function qrModules(text, level = 'M') {
  const value = String(text || '');
  if (!value) return null;
  try {
    const qr = qrcode(0, level);
    qr.addData(value, 'Byte');
    qr.make();
    const n = qr.getModuleCount();
    const rows = [];
    for (let r = 0; r < n; r++) {
      const row = [];
      for (let c = 0; c < n; c++) row.push(qr.isDark(r, c));
      rows.push(row);
    }
    return { n, rows };
  } catch {
    return null;
  }
}

/** Yan yana koyu modülleri tek dikdörtgende birleştirir (küçük, hızlı SVG yolu) */
export function qrPath(rows, margin = 0) {
  let d = '';
  rows.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      if (!row[c]) { c++; continue; }
      let e = c;
      while (e < row.length && row[e]) e++;
      d += `M${c + margin} ${r + margin}h${e - c}v1h${c - e}z`;
      c = e;
    }
  });
  return d;
}

/** PNG dosyası (Blob): baskıya uygun, beyaz zeminli, 4 modül sessiz bölge */
export function qrPng(text, { size = 1024, fg = '#171a24', bg = '#ffffff', quiet = 4 } = {}) {
  const m = qrModules(text);
  if (!m) return Promise.resolve(null);
  const total = m.n + quiet * 2;
  const scale = Math.max(1, Math.floor(size / total));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = total * scale;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = fg;
  m.rows.forEach((row, r) => row.forEach((dark, c) => {
    if (dark) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
  }));
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
