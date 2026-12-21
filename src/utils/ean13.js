/*
 * EAN-13 barkod çizimi için modül dizisi (kütüphanesiz).
 * ean13Modules('8681771360078') → 95 karakterlik '1'/'0' dizisi; kod 13 haneli değilse ya da
 * kontrol hanesi tutmuyorsa null (yanlış barkod çizmektense hiç çizmemek daha doğru).
 */
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

export function isEan13(code) {
  const s = String(code || '').trim();
  if (!/^\d{13}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(s[i]) * (i % 2 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(s[12]);
}

export function ean13Modules(code) {
  const s = String(code || '').trim();
  if (!isEan13(s)) return null;
  const parity = PARITY[Number(s[0])];
  let out = '101';
  for (let i = 1; i <= 6; i++) out += (parity[i - 1] === 'L' ? L : G)[Number(s[i])];
  out += '01010';
  for (let i = 7; i <= 12; i++) out += R[Number(s[i])];
  return out + '101';
}

/** Ardışık koyu modülleri tek dikdörtgende toplar: [{ x, w }] */
export function ean13Bars(code) {
  const m = ean13Modules(code);
  if (!m) return null;
  const bars = [];
  for (let i = 0; i < m.length; i++) {
    if (m[i] !== '1') continue;
    let w = 1;
    while (m[i + w] === '1') w++;
    bars.push({ x: i, w });
    i += w - 1;
  }
  return bars;
}
