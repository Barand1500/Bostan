/*
 * Code 128 barkod (kütüphanesiz): sipariş numarası gibi serbest metinler için.
 * Çift haneli rakam dizileri Code C ile (kısa barkod), diğerleri Code B ile kodlanır.
 * code128Bars('000123') → { bars: [{ x, w }], modules } ; kodlanamazsa null.
 */
const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
const START_B = 104;
const START_C = 105;
const STOP = 106;

function codes(text) {
  const s = String(text ?? '');
  if (!s) return null;
  if (/^(\d\d)+$/.test(s)) {
    const out = [START_C];
    for (let i = 0; i < s.length; i += 2) out.push(Number(s.slice(i, i + 2)));
    return out;
  }
  const out = [START_B];
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 126) return null;
    out.push(c - 32);
  }
  return out;
}

export function code128Bars(text) {
  const list = codes(text);
  if (!list) return null;
  let check = list[0];
  for (let i = 1; i < list.length; i++) check += list[i] * i;
  const all = [...list, check % 103, STOP];
  const bars = [];
  let x = 0;
  for (const v of all) {
    const widths = PATTERNS[v];
    for (let i = 0; i < widths.length; i++) {
      const w = Number(widths[i]);
      if (i % 2 === 0) bars.push({ x, w });
      x += w;
    }
  }
  return { bars, modules: x };
}
