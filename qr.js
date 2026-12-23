/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   Draws a QR code (ISO/IEC 18004: bytes, error correction M, up to version 13, which is what a bank transfer code may use).
   Made on the device, so no account number ever goes to a website that draws codes. */
(function (root) {
  "use strict";
  const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9];
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256); for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  function rs(data, n) {
    let g = [1]; for (let i = 0; i < n; i++) { const h = new Array(g.length + 1).fill(0); g.forEach((c, k) => { h[k] ^= c; h[k + 1] ^= mul(c, EXP[i]); }); g = h; }
    const r = [...data, ...new Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) for (let k = 0; k < g.length; k++) r[i + k] ^= mul(g[k], f); } return r.slice(data.length);
  }
  const marks = (v) => { if (v === 1) return []; const n = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, out = [6]; for (let p = v * 4 + 10; out.length < n; p -= step) out.splice(1, 0, p); return out; };
  const room = (v) => { const a = marks(v).length; return Math.floor(((16 * v + 128) * v + 64 - (a ? (25 * a - 10) * a - 55 : 0) - (v > 6 ? 36 : 0)) / 8); };

  /** The code as rows of true (dark) and false. Throws if the text is too long. */
  function matrix(text) {
    const bytes = [...new TextEncoder().encode(text)]; let v = 1; const fits = (n) => room(n) - ECC[n] * BLOCKS[n];
    while (v < 14 && bytes.length + (v < 10 ? 2 : 3) > fits(v)) v++; if (v > 13) throw new Error("too long");
    let bits = "0100" + bytes.length.toString(2).padStart(v < 10 ? 8 : 16, "0") + bytes.map((b) => b.toString(2).padStart(8, "0")).join(""); const all = fits(v) * 8;
    bits += "0".repeat(Math.min(4, all - bits.length)); bits += "0".repeat((8 - (bits.length % 8)) % 8);
    const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2)); for (let p = 0xec; data.length < all / 8; p ^= 0xec ^ 0x11) data.push(p);
    const n = BLOCKS[v], short = n - (room(v) % n), size = Math.floor(room(v) / n) - ECC[v], blocks = []; for (let i = 0, at = 0; i < n; i++) { const d = data.slice(at, (at += size + (i < short ? 0 : 1))); blocks.push([d, rs(d, ECC[v])]); }
    const words = []; for (let i = 0; i <= size; i++) blocks.forEach(([d]) => { if (i < d.length) words.push(d[i]); }); for (let i = 0; i < ECC[v]; i++) blocks.forEach(([, e]) => words.push(e[i]));

    const w = v * 4 + 17, m = Array.from({ length: w }, () => new Array(w).fill(null)), put = (y, x, d) => { if (y >= 0 && x >= 0 && y < w && x < w) m[y][x] = d; };
    for (let i = 0; i < w; i++) { m[6][i] = m[i][6] = i % 2 === 0; }
    [[3, 3], [3, w - 4], [w - 4, 3]].forEach(([y, x]) => { for (let a = -4; a < 5; a++) for (let b = -4; b < 5; b++) { const d = Math.max(Math.abs(a), Math.abs(b)); put(y + a, x + b, d !== 2 && d !== 4); } });
    const al = marks(v); al.forEach((y, i) => al.forEach((x, k) => { if ((!i && !k) || (!i && k === al.length - 1) || (i === al.length - 1 && !k)) return; for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) m[y + a][x + b] = Math.max(Math.abs(a), Math.abs(b)) !== 1; }));
    const format = (mask) => { let r = mask; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537); const f = ((mask << 10) | r) ^ 0x5412, bit = (i) => ((f >> i) & 1) === 1; // level M is 00
      for (let i = 0; i < 6; i++) m[i][8] = bit(i); m[7][8] = bit(6); m[8][8] = bit(7); m[8][7] = bit(8); for (let i = 9; i < 15; i++) m[8][14 - i] = bit(i);
      for (let i = 0; i < 8; i++) m[8][w - 1 - i] = bit(i); for (let i = 8; i < 15; i++) m[w - 15 + i][8] = bit(i); m[w - 8][8] = true; };
    if (v > 6) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >> 11) * 0x1f25); const f = (v << 12) | r; for (let i = 0; i < 18; i++) { const d = ((f >> i) & 1) === 1, a = w - 11 + (i % 3), b = Math.floor(i / 3); m[b][a] = d; m[a][b] = d; } }
    format(0); const free = m.map((r) => r.map((c) => c === null)), stream = words.map((b) => b.toString(2).padStart(8, "0")).join(""); let k = 0;
    for (let x = w - 1; x > 0; x -= 2) { if (x === 6) x = 5; for (let s = 0; s < w; s++) for (let j = 0; j < 2; j++) { const up = ((x + 1) & 2) === 0, y = up ? w - 1 - s : s; if (free[y][x - j]) m[y][x - j] = stream[k++] === "1"; } }

    const MASK = [(y, x) => (y + x) % 2, (y) => y % 2, (y, x) => x % 3, (y, x) => (y + x) % 3, (y, x) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2, (y, x) => ((y * x) % 2) + ((y * x) % 3), (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2, (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2];
    const flip = (i) => { for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) if (free[y][x] && MASK[i](y, x) === 0) m[y][x] = !m[y][x]; };
    const bad = () => { let p = 0, dark = 0; const lines = [...m, ...m.map((_, x) => m.map((r) => r[x]))];
      lines.forEach((l) => { let run = 1; for (let i = 1; i <= w; i++) { if (i < w && l[i] === l[i - 1]) run++; else { if (run > 4) p += run - 2; run = 1; } } const s = l.map((c) => (c ? 1 : 0)).join(""); for (let i = 0; i + 11 <= w; i++) { const q = s.substr(i, 11); if (q === "10111010000" || q === "00001011101") p += 40; } });
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { if (m[y][x]) dark++; if (y && x && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3; }
      return p + Math.floor(Math.abs((dark * 20) / (w * w) - 10)) * 10; };
    let best = 0, least = Infinity; for (let i = 0; i < 8; i++) { flip(i); format(i); const b = bad(); if (b < least) { least = b; best = i; } flip(i); }
    flip(best); format(best); return m;
  }
  /** As one SVG path in a square of `size + 8` modules (four free ones on every side). */
  function path(text) { const m = matrix(text); return { size: m.length + 8, d: m.map((r, y) => r.map((c, x) => (c ? `M${x + 4} ${y + 4}h1v1h-1z` : "")).join("")).join("") }; }
  root.PaydialQr = { matrix, path };
})(typeof window === "undefined" ? globalThis : window);
