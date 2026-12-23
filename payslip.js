/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   Reads a German payslip (Entgeltabrechnung) from its PDF, on this device, and compares it with Verdiento's calculation.
   1. text():    the words of a PDF with their places on the page. Only text is read; nothing inside the file is run.
   2. find():    which number is the gross pay, the wage tax, the health insurance … Payslips have no common format, so every
                 label offers several numbers, and the combination that adds up (gross minus deductions = net) wins.
                 Then what the gross is made of (hours, overtime, holiday, bonuses, time account), if that adds up too.
   3. compare(): the same month worked out by Verdiento, line by line, and which setting would explain a difference.
   Free of anything tied to a page, so tests can run it. */
(function (root) {
  "use strict";
  const MAX = 10 * 1024 * 1024, r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const problem = (code) => Object.assign(new Error(code), { code });

  /* ---------------- 1. the words of a PDF ---------------- */
  const latin = (b) => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };
  const bytesOf = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };
  class Name { constructor(v) { this.v = v; } } class Ref { constructor(n) { this.n = n; } } class Op { constructor(v) { this.v = v; } } class Str { constructor(v) { this.v = v; } }

  // Reads PDF values from a string: numbers, names, strings, lists, dictionaries, references, operators.
  function reader(s, at = 0) {
    const WS = "\0\t\n\f\r ", END = WS + "()<>[]{}/%";
    let i = at;
    const skip = () => { for (;;) { while (i < s.length && WS.includes(s[i])) i++; if (s[i] === "%") { while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i++; } else return; } };
    const word = () => { const a = i; while (i < s.length && !END.includes(s[i])) i++; return s.slice(a, i); };
    function string() {
      let out = "", deep = 1; i++;
      while (i < s.length) {
        const c = s[i++];
        if (c === "\\") { const e = s[i++]; if (/[0-7]/.test(e)) { let o = e; while (o.length < 3 && /[0-7]/.test(s[i] || "")) o += s[i++]; out += String.fromCharCode(parseInt(o, 8) & 255); } else if (e === "\r") { if (s[i] === "\n") i++; } else if (e !== "\n") out += { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }[e] ?? e; continue; }
        if (c === "(") deep++; if (c === ")" && !--deep) break; out += c;
      }
      return new Str(out);
    }
    function value(depth = 0) {
      if (depth > 60) throw problem("unreadable");
      skip(); if (i >= s.length) return undefined;
      const c = s[i];
      if (c === "(") return string();
      if (c === "/") { i++; return new Name(word().replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))); }
      if (c === "<" && s[i + 1] === "<") { i += 2; const d = {}; for (;;) { skip(); if (i >= s.length) return d; if (s[i] === ">") { i += 2; return d; } const k = value(depth + 1); if (!(k instanceof Name)) { if (k === undefined) return d; continue; } d[k.v] = value(depth + 1); } }
      if (c === "<") { const z = s.indexOf(">", i), h = s.slice(i + 1, z < 0 ? s.length : z).replace(/[^0-9a-f]/gi, ""); i = z < 0 ? s.length : z + 1; let o = ""; for (let k = 0; k < h.length; k += 2) o += String.fromCharCode(parseInt((h[k] + (h[k + 1] || "0")), 16)); return new Str(o); }
      if (c === "[") { i++; const l = []; for (;;) { skip(); if (i >= s.length) return l; if (s[i] === "]") { i++; return l; } l.push(value(depth + 1)); } }
      if (c === "]" || c === ">" || c === ")" || c === "{" || c === "}") { i++; return new Op(c); }
      const w = word();
      if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(w)) { const m = /^\d+$/.test(w) && /^\s+\d+\s+R(?![\w])/.exec(s.slice(i, i + 24)); if (m) { i += m[0].length; return new Ref(+w); } return Number(w); }
      return w === "true" ? true : w === "false" ? false : w === "null" ? null : new Op(w);
    }
    return { value, skip, get at() { return i; }, set at(v) { i = v; } };
  }

  async function inflate(b, room) {
    const chunks = [], r = new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
    let n = 0;
    // Some files have extra bytes after the packed part: what came before them is complete.
    try { for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > room) { r.cancel().catch(() => {}); throw problem("big"); } chunks.push(value); } } catch (e) { if (e.code === "big" || !chunks.length) throw e; }
    const out = new Uint8Array(n); let at = 0; chunks.forEach((c) => { out.set(c, at); at += c.length; }); return out;
  }
  function unpredict(b, p) {
    if (!p || !(p.Predictor > 1)) return b;
    const bpp = Math.max(1, ((p.Colors || 1) * (p.BitsPerComponent || 8)) >> 3), w = Math.ceil(((p.Colors || 1) * (p.BitsPerComponent || 8) * (p.Columns || 1)) / 8);
    if (p.Predictor < 10) return b;
    const rows = Math.floor(b.length / (w + 1)), out = new Uint8Array(rows * w);
    for (let y = 0; y < rows; y++) for (let x = 0, f = b[y * (w + 1)]; x < w; x++) {
      const v = b[y * (w + 1) + 1 + x], a = x >= bpp ? out[y * w + x - bpp] : 0, u = y ? out[(y - 1) * w + x] : 0, c = y && x >= bpp ? out[(y - 1) * w + x - bpp] : 0, q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c);
      out[y * w + x] = v + (f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? u : c) : 0);
    }
    return out;
  }
  function ascii85(s) {
    const out = []; let g = []; s = s.replace(/\s/g, "").replace(/^<~/, "").replace(/~>.*$/, "");
    const put = (n) => { let v = 0; for (let k = 0; k < 5; k++) v = v * 85 + (g[k] ?? 84); for (let k = 0; k < n; k++) out.push(Math.floor(v / 256 ** (3 - k)) & 255); g = []; };
    for (const c of s) { if (c === "z" && !g.length) { out.push(0, 0, 0, 0); continue; } g.push(c.charCodeAt(0) - 33); if (g.length === 5) put(4); }
    if (g.length > 1) put(g.length - 1); return Uint8Array.from(out);
  }

  // Letters by their PDF names, for fonts that list them that way.
  const GLYPH = { space: " ", exclam: "!", quotedbl: '"', numbersign: "#", dollar: "$", percent: "%", ampersand: "&", quotesingle: "'", quoteright: "’", parenleft: "(", parenright: ")", asterisk: "*", plus: "+", comma: ",", hyphen: "-", minus: "-", period: ".", slash: "/", zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", colon: ":", semicolon: ";", less: "<", equal: "=", greater: ">", question: "?", at: "@", underscore: "_", bar: "|", endash: "–", emdash: "—", bullet: "•", Euro: "€", section: "§", degree: "°", adieresis: "ä", odieresis: "ö", udieresis: "ü", Adieresis: "Ä", Odieresis: "Ö", Udieresis: "Ü", germandbls: "ß", eacute: "é", egrave: "è", agrave: "à", ccedilla: "ç", nbspace: " " };
  const WIN = new TextDecoder("windows-1252"), glyph = (g) => GLYPH[g] ?? (g.length === 1 ? g : /^uni([0-9A-F]{4})/.test(g) ? String.fromCharCode(parseInt(g.slice(3, 7), 16)) : "");
  const code = (s) => { let n = 0; for (let k = 0; k < s.length; k++) n = n * 256 + s.charCodeAt(k); return n; };
  const wide = (s) => { let o = ""; for (let k = 0; k + 1 < s.length; k += 2) o += String.fromCharCode(s.charCodeAt(k) * 256 + s.charCodeAt(k + 1)); return o; };
  function cmap(t) {
    const map = new Map(), r = reader(t); let stack = [], len = 0;
    for (let v = r.value(), n = 0; v !== undefined && n < 400000; v = r.value(), n++) {
      if (!(v instanceof Op)) { stack.push(v); continue; }
      const l = stack; stack = [];
      if (v.v === "endcodespacerange") l.forEach((x) => { if (x instanceof Str) len = Math.max(len, x.v.length); });
      if (v.v === "endbfchar") for (let k = 0; k + 1 < l.length; k += 2) if (l[k + 1] instanceof Str) map.set(code(l[k].v), wide(l[k + 1].v));
      if (v.v === "endbfrange") for (let k = 0; k + 2 < l.length; k += 3) {
        const a = code(l[k].v), z = Math.min(code(l[k + 1].v), a + 65535), to = l[k + 2];
        for (let c = a; c <= z; c++) { if (Array.isArray(to)) { if (to[c - a]) map.set(c, wide(to[c - a].v)); } else { const w = wide(to.v); map.set(c, w.slice(0, -1) + String.fromCharCode(w.charCodeAt(w.length - 1) + c - a)); } }
      }
    }
    return { map, len };
  }

  /** The words of a PDF: [{ page, y, size, cells: [{ t, x1, x2 }] }], from top to bottom. Throws with a `code`: big, notpdf, locked, picture, unreadable. */
  async function text(input) {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (b.length > MAX) throw problem("big");
    const s = latin(b); if (!s.slice(0, 1024).includes("%PDF-")) throw problem("notpdf");
    const objects = new Map(); let room = 60 * 1024 * 1024;
    const get = (v, n = 0) => (v instanceof Ref && n < 20 ? get(objects.get(v.n) && objects.get(v.n).value, n + 1) : v);
    // Every object in the file, wherever it is: works for damaged tables of contents too. A later version replaces an earlier one.
    const re = /(?:^|[^\d])(\d{1,8})\s+\d{1,5}\s+obj\b/g; let m, count = 0;
    while ((m = re.exec(s))) {
      if (++count > 60000) throw problem("big");
      const r = reader(s, re.lastIndex); let v; try { v = r.value(); } catch { continue; }
      r.skip(); const o = { value: v };
      if (s.startsWith("stream", r.at)) { o.from = r.at + 6 + (s.startsWith("\r\n", r.at + 6) ? 2 : /[\r\n]/.test(s[r.at + 6] || "") ? 1 : 0); const z = s.indexOf("endstream", o.from), len = v && v.Length; o.to = z < 0 ? s.length : z; if (typeof len === "number" && /^\s*endstream/.test(s.slice(o.from + len, o.from + len + 14))) o.to = o.from + len; re.lastIndex = o.to; }
      objects.set(+m[1], o);
    }
    if (/\/Encrypt\b/.test(s)) { const tail = [...s.matchAll(/trailer/g)].some((t) => { try { return !!reader(s, t.index + 7).value().Encrypt; } catch { return false; } }) || [...objects.values()].some((o) => o.value && o.value.Encrypt && o.value.Type && o.value.Type.v === "XRef"); if (tail) throw problem("locked"); }
    async function data(o) {
      let d = b.subarray(o.from, o.to); const f = [].concat(get(o.value.Filter) ?? []).map((x) => get(x).v), p = [].concat(get(o.value.DecodeParms) ?? []).map((x) => get(x));
      for (let k = 0; k < f.length; k++) {
        if (f[k] === "FlateDecode" || f[k] === "Fl") { d = unpredict(await inflate(d, room), p[k]); room -= d.length; } else if (f[k] === "ASCII85Decode" || f[k] === "A85") d = ascii85(latin(d)); else if (f[k] === "ASCIIHexDecode" || f[k] === "AHx") d = bytesOf(reader(`<${latin(d)}>`).value().v); else throw problem("unreadable");
      }
      return d;
    }
    for (const o of [...objects.values()]) if (o.from && o.value && o.value.Type && o.value.Type.v === "ObjStm") {
      try {
        const t = latin(await data(o)), r = reader(t), n = Math.min(get(o.value.N) || 0, 20000), first = get(o.value.First), heads = []; for (let k = 0; k < n; k++) heads.push([r.value(), r.value()]);
        heads.forEach(([num, off]) => { if (!objects.has(num) || !objects.get(num).from) objects.set(num, { value: reader(t, first + off).value() }); });
      } catch (e) { if (e.code === "big") throw e; }
    }
    const stream = (v) => { const o = v instanceof Ref ? objects.get(v.n) : null; return o && o.from ? o : null; };

    const fonts = new Map();
    async function font(ref) {
      const id = ref instanceof Ref ? ref.n : ref; if (fonts.has(id)) return fonts.get(id);
      const f = get(ref) || {}, two = f.Subtype && f.Subtype.v === "Type0", out = { two, map: null, widths: new Map(), dw: two ? 1000 : 500 }; fonts.set(id, out);
      if (stream(f.ToUnicode)) try { const c = cmap(latin(await data(stream(f.ToUnicode)))); if (c.map.size) { out.map = c.map; if (two && c.len === 1) out.one = true; } } catch (e) { if (e.code === "big") throw e; }
      if (two) {
        const d = get((get(f.DescendantFonts) || [])[0]) || {}; out.dw = get(d.DW) ?? 1000; const w = get(d.W) || [];
        for (let k = 0; k < w.length;) { const a = get(w[k]), n = get(w[k + 1]); if (Array.isArray(n)) { n.forEach((x, q) => out.widths.set(a + q, get(x))); k += 2; } else { for (let c = a; c <= Math.min(n, a + 65535); c++) out.widths.set(c, get(w[k + 2])); k += 3; } }
      } else {
        (get(f.Widths) || []).forEach((x, k) => out.widths.set((get(f.FirstChar) || 0) + k, get(x)));
        const e = get(f.Encoding), names = new Map(); if (e && e.Differences) { let c = 0; get(e.Differences).forEach((x) => { if (typeof x === "number") c = x; else if (x instanceof Name) names.set(c++, glyph(x.v)); }); }
        out.names = names;
        const base = get(f.BaseFont); if (!out.widths.size) out.dw = base && /Courier/.test(base.v) ? 600 : 520;
      }
      return out;
    }
    const letters = (f, str) => {
      const out = [], step = f.two && !f.one ? 2 : 1;
      for (let k = 0; k + step <= str.length; k += step) { const c = code(str.slice(k, k + step)); let t = f.map ? f.map.get(c) : undefined; if (t === undefined) t = f.two ? "" : f.names && f.names.get(c) !== undefined ? f.names.get(c) : WIN.decode(Uint8Array.of(c)); out.push([t, (f.widths.get(c) ?? f.dw) / 1000, step === 1 && c === 32]); }
      return out;
    };
    const mul = (a, c) => [a[0] * c[0] + a[1] * c[2], a[0] * c[1] + a[1] * c[3], a[2] * c[0] + a[3] * c[2], a[2] * c[1] + a[3] * c[3], a[4] * c[0] + a[5] * c[2] + c[4], a[4] * c[1] + a[5] * c[3] + c[5]];

    const bits = []; let steps = 0;
    async function run(t, res, ctm, page, deep) {
      const r = reader(t), st = []; let a = [], g = { ctm, f: null, size: 1, tc: 0, tw: 0, tz: 1, tl: 0, rise: 0 }, tm = [1, 0, 0, 1, 0, 0], lm = tm;
      const show = (str) => {
        if (!g.f) return;
        for (const [ch, w, space] of letters(g.f, str)) {
          const at = mul([g.size * g.tz, 0, 0, g.size, 0, g.rise], mul(tm, g.ctm)), go = (w * g.size + g.tc + (space ? g.tw : 0)) * g.tz, size = Math.hypot(at[2], at[3]);
          if (ch && Math.abs(at[1]) < Math.abs(at[0]) * .2) bits.push({ page, t: ch, x: at[4], y: at[5], w: w * Math.hypot(at[0], at[1]), size });
          tm = mul([1, 0, 0, 1, go, 0], tm);
        }
      };
      const line = (x, y) => { lm = mul([1, 0, 0, 1, x, y], lm); tm = lm; };
      for (let v = r.value(); v !== undefined; v = r.value()) {
        if (++steps > 3e6) throw problem("big");
        if (!(v instanceof Op)) { if (a.length < 64) a.push(v); continue; }
        const o = v.v, n = a.map((x) => (typeof x === "number" ? x : 0));
        if (o === "q") st.push({ ...g }); else if (o === "Q") { if (st.length) g = st.pop(); }
        else if (o === "cm" && a.length >= 6) g.ctm = mul(n, g.ctm);
        else if (o === "BT") { tm = lm = [1, 0, 0, 1, 0, 0]; }
        else if (o === "Tf" && a[0] instanceof Name) { const fs = get(res.Font) || {}; g.f = fs[a[0].v] ? await font(fs[a[0].v]) : null; g.size = n[1] || 1; }
        else if (o === "Td") line(n[0], n[1]); else if (o === "TD") { g.tl = -n[1]; line(n[0], n[1]); } else if (o === "Tm" && a.length >= 6) { tm = lm = n.slice(0, 6); } else if (o === "T*") line(0, -g.tl);
        else if (o === "Tc") g.tc = n[0]; else if (o === "Tw") g.tw = n[0]; else if (o === "Tz") g.tz = n[0] / 100 || 1; else if (o === "TL") g.tl = n[0]; else if (o === "Ts") g.rise = n[0];
        else if (o === "Tj" && a[0] instanceof Str) show(a[0].v); else if (o === "'" && a[0] instanceof Str) { line(0, -g.tl); show(a[0].v); } else if (o === '"' && a[2] instanceof Str) { g.tw = n[0]; g.tc = n[1]; line(0, -g.tl); show(a[2].v); }
        else if (o === "TJ" && Array.isArray(a[0])) a[0].forEach((x) => { if (x instanceof Str) show(x.v); else if (typeof x === "number") tm = mul([1, 0, 0, 1, (-x / 1000) * g.size * g.tz, 0], tm); });
        else if (o === "Do" && a[0] instanceof Name && deep < 8) { const x = stream((get(res.XObject) || {})[a[0].v]); if (x && x.value.Subtype && x.value.Subtype.v === "Form") await run(latin(await data(x)), get(x.value.Resources) || res, mul(get(x.value.Matrix) || [1, 0, 0, 1, 0, 0], g.ctm), page, deep + 1); }
        else if (o === "BI") { const z = t.slice(r.at).search(/[\s]EI[\s]/); r.at = z < 0 ? t.length : r.at + z + 3; }
        a = [];
      }
    }
    const pages = [], seen = new Set();
    (function walk(v, res) { const id = v instanceof Ref ? v.n : 0; if (id && seen.has(id)) return; seen.add(id); const p = get(v); if (!p || pages.length > 12) return; const own = get(p.Resources) || res; if (p.Kids) get(p.Kids).forEach((k) => walk(k, own)); else pages.push([p, own]); })((([...objects.values()].map((o) => o.value).filter((v) => v && v.Type && v.Type.v === "Catalog").pop()) || {}).Pages, {});
    if (!pages.length) [...objects.values()].forEach((o) => { if (o.value && o.value.Type && o.value.Type.v === "Page") pages.push([o.value, get(o.value.Resources) || {}]); });
    for (const [i, [p, res]] of pages.slice(0, 12).entries()) {
      let t = ""; for (const c of [].concat(p.Contents instanceof Ref && !stream(p.Contents) ? get(p.Contents) : p.Contents ?? [])) { const o = stream(c); if (o) t += latin(await data(o)) + "\n"; }
      await run(t, res || {}, [1, 0, 0, 1, 0, 0], i, 0);
    }
    if (bits.filter((x) => /\S/.test(x.t)).length < 40) throw problem("picture");
    return lines(bits);
  }

  function lines(bits) {
    const out = [];
    bits.sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
    for (const c of bits) { let l = null; for (let k = out.length - 1; k >= 0 && k > out.length - 4; k--) if (out[k].page === c.page && Math.abs(out[k].y - c.y) < Math.max(1.2, .35 * c.size)) { l = out[k]; break; } if (!l) out.push((l = { page: c.page, y: c.y, size: c.size, bits: [] })); l.bits.push(c); }
    return out.map((l) => {
      l.bits.sort((a, b) => a.x - b.x); const cells = []; let c = null, last = null;
      for (const x of l.bits) {
        if (last && x.t === last.t && Math.abs(x.x - last.x) < .12 * x.size) continue; // printed twice to look bold
        const gap = c ? x.x - c.x2 : 0;
        if (!c || gap > 1.1 * x.size) cells.push((c = { t: "", x1: x.x, x2: x.x, at: [] })); else if (gap > .17 * x.size && !/\s$/.test(c.t) && !/^\s/.test(x.t)) { c.t += " "; c.at.push(c.x2); }
        for (const ch of x.t) { c.t += ch; c.at.push(x.x); } c.x2 = Math.max(c.x2, x.x + x.w); last = x;
      }
      return { page: l.page, y: l.y, size: Math.max(...l.bits.map((x) => x.size)), cells: cells.filter((k) => k.t.trim()) };
    }).filter((l) => l.cells.length);
  }

  /* ---------------- 2. which number is what ---------------- */
  const LABELS = {
    gross: [/gesamt-?\s?brutto(?!.*jahr)/i, /brutto(lohn|gehalt|verdienst|bez(ü|ue)ge|entgelt)(?!.*jahr)/i, /summe\s+brutto|brutto\s*(gesamt|summe)/i, /steuer-?\s?brutto|sv-?\s?brutto|(kv|rv)-?\s?brutto/i, /^\s*brutto\b/i],
    wageTax: [/lohn-?steuer(?!\s?-?(klasse|brutto|frei|abzug|id|pflicht|bescheinigung|tabelle|tage|merkmal))/i, /^\s*lst\.?\b/i],
    solidarity: [/solidarit(ä|ae)ts?-?\s?zuschlag|solid?\.?-?\s?zuschl|^\s*solz?\.?(?!d)\b/i],
    church: [/kirchen-?steuer(?!\s?-?(merkmal|satz|abzug|pflicht))|^\s*kist\.?\b/i],
    health: [/kranken-?\s?vers(?:icherung\b|\.)(?!.*(zusatz|zuschuss))|kv-?\s?beitrag|^\s*kv(-an)?\b(?!-?\s?(brutto|zusatz))/i],
    healthExtra: [/zusatz-?\s?beitrag|kv-?\s?zusatz/i],
    care: [/pflege-?\s?vers(?:icherung\b|\.)(?!.*(zuschlag|zuschuss))|pv-?\s?beitrag(?!.*zuschlag)|^\s*pv(-an)?\b(?!-?\s?(brutto|zuschlag))/i],
    careExtra: [/pv-?\s?zuschlag|(beitrags)?-?zuschlag.*(kinderlos|pflege)|pflege.*zuschlag|kinderlosen?-?zuschlag/i],
    pension: [/renten-?\s?vers(?:icherung(?!s)|\.(?!\s?-?(nummer|nr)))|rv-?\s?beitrag|^\s*rv(-an)?\b(?!-?\s?brutto)/i],
    unemployment: [/arbeitslosen-?\s?vers(?:icherung|\.)|av-?\s?beitrag|^\s*(av|alv)(-an)?\b(?!-?\s?brutto)/i],
    net: [/netto-?\s?(verdienst|lohn|gehalt|bez(ü|ue)ge|entgelt)(?!.*jahr)|ges(?:etzl?)?(?:\.|liches)\s*netto/i, /^\s*(summe\s+)?netto\b/i],
    payout: [/aus(zu)?zahl(ungs|ender|bar)?-?\s?(betrag|ung)?\b|(ü|ue)berweisung(sbetrag)?|zahlbetrag/i],
    taxed: [/steuer-?\s?brutto(?!.*jahr)/i], insured: [/(rv|sv)-?\s?brutto(?!.*jahr)/i, /(kv|av|pv)-?\s?brutto(?!.*jahr)/i],
  };
  // The lines that make up the gross pay. The order matters: "Feiertagszuschlag" is a bonus, not a holiday.
  const PAY = [["account", /\b(azk|gzk)\b|zeitkonto|gleitzeit|stundenkonto|zeitguthaben|depot/i], ["bonus", /zuschl|zulage|pr(ä|ae)mie|bonus/i], ["other", /urlaubsgeld|weihnacht|sonderzahl|einmalzahl|fahrgeld|fahrtkosten|vwl|sachbezug/i], ["vacation", /urlaub/i], ["sick", /krank|entgeltfortz|lohnfortz/i], ["holiday", /feiertag/i], ["over", /mehrarbeit|(ü|ue)berstunden/i], ["work", /lohn|stunde|std|gehalt|arbeit|bez(ü|ue)ge/i]];
  const kindOf = (label) => (PAY.find(([, re]) => re.test(label)) || ["other"])[0];
  const DEDUCT = ["wageTax", "solidarity", "church", "health", "healthExtra", "care", "careExtra", "pension", "unemployment"];
  const MONTHS = ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];
  const NUM = /(?<![\d.,])-?\d{1,3}(?:\.\d{3})*,\d{2}-?(?![\d,])|(?<![\d.,])-?\d{4,6},\d{2}-?(?![\d,])/g;
  const value = (t) => Math.abs(Number(t.replace(/[-.]/g, "").replace(",", ".")));
  const YEARLY = /jahr|kumul|aufgelaufen|verdienstbescheinigung|seit\s+1\./i;

  /** From the words of a payslip: { month, gross, wageTax, …, net, payout, hours, rate, taxClass, adds }. Missing ones are absent.
      Also, when they add up to the gross: pay: [{ k, n, r, s }] (kind, hours, per hour, amount; signed) and worked (pay for hours worked);
      taxed and insured, when smaller than the gross; account: { before, plus, minus, after } in hours. */
  function find(ls) {
    const all = ls.map((l, i) => {
      const words = l.cells.map((c) => c.t).join("   "), nums = [];
      l.cells.forEach((c, k) => { for (const m of c.t.matchAll(NUM)) {
        // "9,30 %" is a rate, never an amount. A minus sign may stand after the number, even at a distance.
        const end = m.index + m[0].length, after = c.t.slice(end) || (l.cells[k + 1] && l.cells[k + 1].x1 - c.x2 < 3 * l.size ? l.cells[k + 1].t : ""); if (/^\s*%/.test(after)) continue;
        nums.push({ v: value(m[0]), minus: /^-|-$/.test(m[0]) || /^\s*[-−–]\s*(?!\S)/.test(after), x1: c.at[m.index] ?? c.x1, x2: end >= c.at.length ? c.x2 : c.at[end], line: i });
      } });
      return { ...l, i, words, nums, yearly: YEARLY.test(words) };
    });
    // A last column "Jahreswert": its numbers count for the year, those left of it for the month.
    const heading = (l) => /\b(betrag|monat|anzahl|lohnart|bezeichnung)\b/i.test(l.words) && l.cells.length > 2;
    all.forEach((h) => { const c = h.cells.find((x) => /jahres-?(wert|summe|betrag)|kumul|aufgelaufen/i.test(x.t)); if (!c || !heading(h)) return; h.columns = true; const at = c.t.search(/jahres|kumul|aufgelaufen/i), x1 = c.at[at] ?? c.x1; for (const l of all) if (l.i > h.i && l.page === h.page) l.nums.forEach((n) => { if (n.x2 > x1 && n.x1 > x1 - 25) n.year = true; }); });
    let yearlyFrom = Infinity; // everything below such a heading counts for the whole year
    all.forEach((l) => { if (!l.columns && /verdienstbescheinigung|jahres-?(summen|werte)|aufgelaufene/i.test(l.words) && l.i > 6) yearlyFrom = Math.min(yearlyFrom, l.i); });
    // A box on a form reaches to the next label beside it.
    const boxEnd = (l, c) => { const next = l.cells.find((k) => k.x1 > c.x2); return Math.min(next ? next.x1 : c.x2 + 60, c.x2 + 60); };
    const offers = {};
    for (const key in LABELS) {
      const got = [];
      all.forEach((l) => l.cells.forEach((c) => LABELS[key].forEach((re, rank) => {
        const m = re.exec(c.t.replace(/\s+/g, (x) => " ".repeat(x.length))); if (!m) return;
        const x1 = c.at[m.index] ?? c.x1, x2 = m.index + m[0].length >= c.at.length ? c.x2 : c.at[m.index + m[0].length], cost = rank * 3 + (l.yearly ? 6 : 0) + (l.i >= yearlyFrom ? 12 : 0);
        // To the right on the same line: the nearest counts most, except that rates and bases often come first.
        const right = l.nums.filter((n) => n.x1 >= x2 - 1 && !n.year); right.forEach((n, k) => got.push({ v: n.v, cost: cost + Math.min(k, right.length - 1 - k) * .8 + (k ? .3 : 0) }));
        // In the lines below, in the same column.
        for (let d = 1; d <= 4 && all[l.i + d]; d++) { const b = all[l.i + d]; if (b.page !== l.page || l.y - b.y > 5.5 * Math.max(l.size, 7)) break; b.nums.forEach((n) => { if (!n.year && n.x2 > x1 - 14 && n.x1 < Math.max(x2 + 14, boxEnd(l, c) - 4)) got.push({ v: n.v, cost: cost + .5 + d * .9 + Math.min(Math.abs(n.x2 - x2), Math.abs(n.x1 - x1)) / 40 + (right.length ? 1.5 : 0) }); }); }
      })));
      const best = new Map(); got.forEach((g) => { if (!best.has(g.v) || best.get(g.v) > g.cost) best.set(g.v, g.cost); });
      offers[key] = [...best].map(([v, cost]) => ({ v, cost })).sort((a, b) => a.cost - b.cost).slice(0, 6);
    }
    // The combination that adds up. Without one, the nearest numbers, marked as unsure.
    const opt = (k) => [...offers[k], { v: null, cost: offers[k].length ? 7 : 0 }];
    let best = null;
    const goal = [];
    offers.gross.forEach((g) => [...offers.net, ...offers.payout.map((p) => ({ ...p, cost: p.cost + 4 }))].forEach((n) => { if (n.v <= g.v && n.v > g.v * .35) goal.push({ g, n, left: Math.round((g.v - n.v) * 100), cost: g.cost + n.cost }); }));
    goal.sort((a, b) => a.cost - b.cost);
    let work = 0;
    for (const t of goal.slice(0, 24)) {
      const pick = {}, lists = DEDUCT.map((k) => opt(k).filter((o) => o.v === null || o.v < t.g.v * .5));
      (function go(i, left, cost) {
        if (left < 0 || ++work > 1.5e6 || (best && cost >= best.cost)) return;
        if (i === DEDUCT.length) { if (Math.abs(left) <= 1) best = { cost, gross: t.g.v, net: t.n.v, ...pick }; return; }
        for (const o of lists[i]) { pick[DEDUCT[i]] = o.v; go(i + 1, left - Math.round((o.v || 0) * 100), cost + o.cost); }
      })(0, t.left, t.cost);
    }
    const out = { adds: !!best }, first = (k) => (offers[k][0] ? offers[k][0].v : null), pickOf = best || Object.fromEntries(["gross", "net", ...DEDUCT].map((k) => [k, first(k)]));
    for (const k of ["gross", "wageTax", "solidarity", "church", "pension", "unemployment", "net"]) if (pickOf[k] != null) out[k] = pickOf[k];
    for (const [k, x] of [["health", "healthExtra"], ["care", "careExtra"]]) if (pickOf[k] != null || pickOf[x] != null) out[k] = r2((pickOf[k] || 0) + (pickOf[x] || 0));
    const paid = offers.payout.filter((p) => out.net == null || (p.v <= out.net * 1.5 && p.v > 0)).sort((a, b) => a.cost - b.cost)[0]; if (paid) out.payout = paid.v;

    // Free of tax or contributions: the part of the gross that isn't in "Steuerbrutto" or "SV-Brutto", such as a night bonus.
    if (out.gross) for (const k of ["taxed", "insured"]) { const v = first(k); if (v !== null && out.gross - v > .02 && v > out.gross * .4) out[k] = v; else if (k === "insured" && v === out.gross && out.taxed) out.insured = v; }

    // What the gross is made of: "46,51 x 15,33 = 713,00". Taken over only if the lines add up to the gross exactly.
    const last = out.gross ? all.find((l) => l.nums.some((n) => n.v === out.gross) && LABELS.gross.some((re) => re.test(l.words))) : null;
    if (last) {
      const rows = [], lone = [];
      for (const l of all) {
        if (l.i >= last.i || l.page !== last.page) continue; const v = l.nums.filter((n) => !n.year), label = l.cells[0].t.replace(NUM, ""); if (!v.length || !/[a-zäöü]{3}/i.test(label)) continue;
        let hit = null; for (const s of v) for (const r of v) for (const h of v) if (!hit && h !== r && r !== s && h !== s && h.x1 < r.x1 && r.x1 < s.x1 && h.v > 0 && h.v <= 400 && s.v > 0 && Math.abs(h.v * r.v - s.v) <= .06) hit = [h, r, s];
        const k = kindOf(label); if (hit) { const sign = hit[2].minus || hit[0].minus ? -1 : 1; rows.push({ k, n: sign * hit[0].v, r: hit[1].v, s: sign * hit[2].v }); } else { const s = v[v.length - 1]; if (s.v > 0) lone.push({ k, s: s.minus ? -s.v : s.v }); }
      }
      // "Nachtarbeit 9,00 x 3,83" is a bonus too: nobody works for a fraction of their hourly pay.
      const top = Math.max(0, ...rows.filter((x) => x.k === "work").map((x) => x.r)); rows.forEach((x) => { if (["work", "over", "holiday"].includes(x.k) && x.r < top * .7) x.k = "bonus"; });
      const sum = (x) => r2(x.reduce((a, y) => a + y.s, 0)), rest = () => r2(out.gross - sum(rows)), one = rows.length && Math.abs(rest()) > .05 ? lone.filter((x) => Math.abs(x.s - rest()) <= .05) : [];
      if (one.length === 1) rows.push(one[0]);
      if (rows.length && Math.abs(rest()) <= .05) { out.pay = rows; const mine = rows.filter((x) => x.k === "work" || x.k === "over"); if (mine.length) { out.worked = sum(mine); if (mine.every((x) => x.n)) { out.hours = r2(mine.reduce((a, x) => a + x.n, 0)); out.rate = mine[0].r; } } }
    }
    // The time account: hours worked and not paid yet. Its numbers are written with a comma or a point.
    for (const l of all) { const c = l.cells.filter((x) => /zeitkonto|stundenkonto|aufbau|abbau|zugang|abgang/i.test(x.t)); if (out.account || c.length < 2 || !/(zeit|stunden)konto/i.test(l.words) || !/neu\b/i.test(l.words)) continue;
      for (let d = 1; d <= 2 && all[l.i + d]; d++) { const v = [...all[l.i + d].words.matchAll(/(?<![\d.,])(-?\d{1,4}[.,]\d{2})(-?)(?![\d.,])/g)].map((x) => (x[2] ? -1 : 1) * Number(x[1].replace(",", "."))); if (v.length === 4 && c.length === 4) { const [before, plus, minus, after] = v; if (Math.abs(before + Math.abs(plus) - Math.abs(minus) - after) <= .02) out.account = { before, plus: Math.abs(plus), minus: Math.abs(minus), after }; break; } } }

    const whole = all.map((l) => l.words).join("\n"); let m;
    if ((m = new RegExp(`(${MONTHS.join("|").replace("märz", "m(?:ä|ae)rz")})\\s+(20\\d\\d)`, "i").exec(whole))) out.month = `${m[2]}-${String(MONTHS.findIndex((x) => x.slice(0, 1) === m[1].toLowerCase()[0] && x.slice(-2) === m[1].toLowerCase().slice(-2) && x.length - m[1].replace(/ae/i, "ä").length === 0) + 1).padStart(2, "0")}`;
    else if ((m = /(?:monat|zeitraum|abrechnung\w*|f(?:ü|ue)r)\D{0,24}(0[1-9]|1[0-2])\s?[./]\s?(20\d\d)/i.exec(whole)) || (m = /(?<![\d.])(0[1-9]|1[0-2])[/.](20\d\d)(?!\d)/.exec(whole))) out.month = `${m[2]}-${m[1]}`;
    for (const l of all) {
      if (out.hours === undefined && /stundenlohn|(?:arbeits|geleistete|normal)-?\s?stunden|std\.?\b/i.test(l.words) && !YEARLY.test(l.words)) {
        // "Stundenlohn 48,50 17,20 834,20": the two numbers whose product is the third.
        const v = l.nums;
        for (const h of v) for (const r of v) for (const sum of v) if (out.hours === undefined && h !== r && r !== sum && h !== sum && h.x1 < r.x1 && h.v >= 1 && h.v <= 400 && r.v >= 5 && r.v <= 400 && sum.v > 20 && Math.abs(h.v * r.v - sum.v) <= .06) { out.hours = h.v; out.rate = r.v; }
      }
    }
    if ((m = /(?:steuer-?\s?klasse|st\.?-?\s?kl\.?)\s*[:.]?\s*(?:\/?\s*faktor)?\s*([1-6])\b/i.exec(whole))) out.taxClass = Number(m[1]);
    else { const l = all.find((x) => /st\.?-?\s?kl|steuer-?\s?klasse/i.test(x.words)); if (l) { const c = l.cells.find((x) => /st\.?-?\s?kl|steuer-?\s?klasse/i.test(x.t)); for (let d = 1; d <= 2 && all[l.i + d] && !out.taxClass; d++) all[l.i + d].cells.forEach((k) => { if (/^\s*[1-6]\s*$/.test(k.t) && k.x2 > c.x1 - 10 && k.x1 < boxEnd(l, c) - 2) out.taxClass = Number(k.t); }); } }
    out.words = whole;
    return out;
  }

  /* ---------------- 3. the comparison ---------------- */
  const LINES = ["wageTax", "solidarity", "church", "health", "care", "pension", "unemployment"];
  const near = (k, g) => (k === "wageTax" ? Math.max(1, g * .0006) : k === "solidarity" || k === "church" ? .5 : Math.max(.06, g * .00005));
  /** slip: from find(), checked by the person. own: { gross, hours } from the shifts, or null. input: the settings for GermanPayroll.
      Shifts are compared with the pay for hours worked, if the payslip says how much that is: holiday, bonuses and the time account aren't shifts. */
  function compare(slip, own, input, rates, calc = root.GermanPayroll.calculate) {
    const out = { lines: [], reasons: [], own, slip };
    const num = (k) => Number(slip[k]) || 0, off = LINES.reduce((a, k) => a + num(k), 0);
    out.sum = r2(num("gross") - off); out.other = r2(out.sum - num("net")); // deductions that aren't tax or insurance
    const fine = own ? Math.max(.5, own.shifts * .02) : 0; out.workedOnly = !!own && num("worked") > 0 && Math.abs(num("worked") - num("gross")) > .02 && Math.abs(num("gross") - own.gross) > fine;
    if (own) { out.grossDiff = r2((out.workedOnly ? num("worked") : num("gross")) - own.gross); if (slip.hours) out.hoursDiff = r2(slip.hours - own.hours); out.grossOk = Math.abs(out.grossDiff) <= fine; }
    const free = (k) => (num(k) > 0 && num(k) < num("gross") ? r2(num("gross") - num(k)) : 0); out.taxFree = free("taxed"); out.insuranceFree = slip.insured == null ? out.taxFree : free("insured");
    if (!rates) { out.ok = null; return out; }
    const base = { ...input, gross: num("gross"), taxFree: out.taxFree, insuranceFree: out.insuranceFree }, a = calc(base, rates); out.calc = a;
    out.lines = LINES.map((k) => ({ key: k, slip: num(k), app: a.monthly[k], diff: r2(num(k) - a.monthly[k]), ok: Math.abs(num(k) - a.monthly[k]) <= near(k, base.gross) }));
    out.net = { key: "net", slip: num("net"), app: a.monthly.net, diff: r2(num("net") - a.monthly.net), ok: Math.abs(num("net") - a.monthly.net) <= Math.max(1.5, base.gross * .001) };
    out.ok = out.lines.every((l) => l.ok);
    if (!out.ok) out.reasons = explain(slip, base, rates, calc, a, out.lines);
    return out;
  }
  // Which settings would lead to exactly the payslip's figures? The fewest changes win.
  function explain(slip, base, rates, calc, a, ls) {
    const bad = new Set(ls.filter((l) => !l.ok).map((l) => l.key)), got = [], num = (k) => Number(slip[k]) || 0;
    const fits = (input, keys) => { let r; try { r = calc(input, rates); } catch { return null; } return keys.every((k) => Math.abs(num(k) - r.monthly[k]) <= near(k, base.gross)) ? r : null; };
    let input = { ...base };
    const SV = ["health", "care", "pension", "unemployment"];
    if (bad.has("pension") && a.appliedRules === "minijob" && !input.minijobPensionOptOut !== !!num("pension")) { input.minijobPensionOptOut = !num("pension"); got.push({ key: "optOut", app: !!base.minijobPensionOptOut, slip: input.minijobPensionOptOut }); }
    if (SV.some((k) => bad.has(k))) {
      // Full contributions although this pay is in the midijob range, or the other way round. The pension shows it: its rate is the same for everybody.
      const flip = { ...input, fullContributions: !input.fullContributions };
      if (num("pension") > 0 && !fits(input, ["pension"]) && fits(flip, ["pension"])) { input = flip; got.push({ key: "full", app: !flip.fullContributions, slip: flip.fullContributions }); }
      // The kind of job decides which insurances there are at all.
      const kinds = ["parttime", "student", "minijob", "apprentice"], shape = (k) => SV.map((x) => +(k(x) > 0)).join("");
      const want = shape(num); let ok = fits(input, SV);
      if (!ok && shape((k) => a.monthly[k]) !== want) { const c = kinds.find((k) => { try { return shape((x) => calc({ ...input, category: k }, rates).monthly[x]) === want; } catch { return false; } }); if (c && c !== base.category) { input.category = c; got.push({ key: "category", app: base.category, slip: c }); } }
      if (num("health") > 0 && !fits(input, ["health"])) { // the health insurer's own extra rate follows from the amount
        const r = calc(input, rates), b = Math.min(r.details.insuranceBase, rates.socialInsurance.health.ceilingMonthly); const extra = Math.round((num("health") / b * 2 - rates.socialInsurance.health.rate) * 10000) / 10000;
        if (extra >= 0 && extra < .06) { const was = r.input.healthAdditionalRate; input.healthAdditionalRate = extra; if (fits(input, ["health"]) && Math.abs(was - extra) > .00004) got.push({ key: "extraRate", app: was, slip: extra }); else input.healthAdditionalRate = base.healthAdditionalRate; }
      }
      if (num("care") > 0 && !fits(input, ["care"])) for (const t of [{ children: 1, childrenUnder25: 1 }, { children: 0, childrenUnder25: 0, age: Math.max(23, base.age || 25) }, { children: 2, childrenUnder25: 2 }, { children: 3, childrenUnder25: 3 }, { children: 4, childrenUnder25: 4 }, { children: 5, childrenUnder25: 5 }]) if (fits({ ...input, ...t }, ["care"])) { got.push({ key: "children", app: base.children || 0, slip: t.children }); input = { ...input, ...t }; break; }
    }
    if (["wageTax", "solidarity", "church"].some((k) => bad.has(k)) && !fits(input, ["wageTax", "solidarity", "church"])) {
      const church = num("church") > 0, cls = [slip.taxClass, base.taxClass, 1, 2, 3, 4, 5, 6].filter((c, i, l) => c && l.indexOf(c) === i); let hit = null;
      for (const c of cls) { if (fits({ ...input, taxClass: c, church }, ["wageTax"])) { hit = c; break; } }
      // With a midijob or a one-off payment the wage tax can differ although the class is right.
      if (hit && hit !== base.taxClass) got.push({ key: "taxClass", app: base.taxClass, slip: hit }); else if (!hit && slip.taxClass && slip.taxClass !== base.taxClass) got.push({ key: "taxClass", app: base.taxClass, slip: slip.taxClass });
      if (hit) input.taxClass = hit;
      if (church !== !!base.church) got.push({ key: "church", app: !!base.church, slip: church });
      input.church = church;
    }
    const end = fits(input, LINES); got.solved = !!end && got.length > 0;
    const full = got.find((x) => x.key === "full"); if (full && full.slip) { const reduced = calc({ ...input, fullContributions: false }, rates); if (reduced.appliedRules !== "minijob") full.more = r2(calc(input, rates).monthly.insurance - reduced.monthly.insurance); }
    return got;
  }
  root.PaydialSlip = { text, find, compare, LINES };
})(typeof window === "undefined" ? globalThis : window);
