// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Draws a QR code as an SVG, by ISO/IEC 18004: bytes, error correction M, up to 106 characters. No packages needed.
const PLAN = [null, [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]]; // per size: correction bytes, blocks, data bytes per block

const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function correction(data, n) {
  let g = [1];
  for (let i = 0; i < n; i++) { const h = [...g, 0]; g.forEach((c, j) => { h[j + 1] ^= mul(c, EXP[i]); }); g = h; }
  const r = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) g.forEach((c, j) => { r[i + j] ^= mul(c, f); }); }
  return r.slice(data.length);
}

const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => ((y >> 1) + Math.floor(x / 3)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];

/** The code as rows of true (dark) and false. `mask` picks one of the eight patterns; without it the calmest one is used. */
export function qr(text, mask) {
  const bytes = [...new TextEncoder().encode(text)];
  const v = PLAN.findIndex((p) => p && p[1] * p[2] - 2 >= bytes.length);
  if (v < 1) throw new Error("This text is too long for the QR code.");
  const [ecc, blocks, per] = PLAN[v], size = 17 + 4 * v;
  let bits = "0100" + bytes.length.toString(2).padStart(8, "0") + bytes.map((b) => b.toString(2).padStart(8, "0")).join("");
  bits += "0".repeat(Math.min(4, blocks * per * 8 - bits.length)); bits += "0".repeat((8 - (bits.length % 8)) % 8);
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; data.length < blocks * per; i++) data.push(i % 2 ? 0x11 : 0xec);
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * per, (i + 1) * per)), fix = parts.map((p) => correction(p, ecc)), all = [];
  for (let i = 0; i < per; i++) parts.forEach((p) => all.push(p[i]));
  for (let i = 0; i < ecc; i++) fix.forEach((p) => all.push(p[i]));

  const at = Array.from({ length: size }, () => Array(size).fill(false)), fixed = at.map((r) => r.slice());
  const set = (x, y, dark) => { if (x >= 0 && y >= 0 && x < size && y < size) { at[y][x] = !!dark; fixed[y][x] = true; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  if (v > 1) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(size - 7 + x, size - 7 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  const format = (m) => {
    let r = m; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537);
    const f = ((m << 10) | r) ^ 0x5412, bit = (i) => (f >> i) & 1;
    for (let i = 0; i < 6; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);
  let n = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) for (const x of [right, right - 1]) {
      const y = ((right + 1) & 2) === 0 ? size - 1 - i : i;
      if (!fixed[y][x] && n < all.length * 8) { at[y][x] = !!((all[n >> 3] >> (7 - (n & 7))) & 1); n++; }
    }
  }
  const free = fixed.map((r) => r.slice());
  const draw = (m) => { format(m); return at.map((r, y) => r.map((d, x) => (free[y][x] ? d : d !== (MASKS[m](x, y) === 0)))); };
  if (mask !== undefined) return draw(mask);
  return [0, 1, 2, 3, 4, 5, 6, 7].map(draw).map((c) => [noise(c), c]).reduce((a, b) => (b[0] < a[0] ? b : a))[1];
}

// How hard a pattern is to read: long runs, blocks, shapes like the corner marks, too much of one colour.
function noise(c) {
  const size = c.length, lines = [...c, ...c.map((_, x) => c.map((r) => r[x]))]; let sum = 0, dark = 0;
  for (const l of lines) {
    const s = l.map((d) => (d ? "1" : "0")).join("");
    for (const run of s.match(/0{5,}|1{5,}/g) || []) sum += run.length - 2;
    for (let i = 0; i + 11 <= size; i++) { const w = s.slice(i, i + 11); if (w === "10111010000" || w === "00001011101") sum += 40; }
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { if (c[y][x]) dark++; if (x && y && c[y][x] === c[y - 1][x] && c[y][x] === c[y][x - 1] && c[y][x] === c[y - 1][x - 1]) sum += 3; }
  return sum + 10 * Math.floor(Math.abs((dark * 20) / (size * size) - 10));
}

export function svg(text) {
  const c = qr(text), size = c.length + 8;
  const path = c.map((r, y) => { let d = "", x = 0; while (x < r.length) { let to = x; while (to < r.length && r[to] === r[x]) to++; if (r[x]) d += `M${x + 4} ${y + 4}h${to - x}v1H${x + 4}z`; x = to; } return d; }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path d="${path}"/></svg>\n`;
}
