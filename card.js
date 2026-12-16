// Thank-you card: a 4x6 page drawn with pdf-lib's built-in fonts, so the text
// stays vector and sharp on a thermal printer. Pure black and white.
import { StandardFonts, rgb } from './lib/pdf-lib.esm.min.js';

const W = 288; // 4 in
const H = 432; // 6 in
const BLACK = rgb(0, 0, 0);
const WHITE = rgb(1, 1, 1);

export const PRESETS = [
  { id: 'thanks', group: 'Sincere', name: 'Thank you (classic)', design: 'classic', title: 'Thank you',
    msg: 'Thank you so much for your order! I hope you love it as much as I did. Every purchase gives clothes a second life, and that matters.',
    sign: 'With love,', items: '' },
  { id: 'small', group: 'Sincere', name: 'Thanks for shopping small (postcard)', design: 'postcard', title: 'Thanks for shopping small',
    msg: 'A real person packed this parcel, and your order made their day. Thank you for choosing second-hand.',
    sign: 'Warmly,', items: '' },
  { id: 'bold', group: 'Sincere', name: 'THANK YOU (big letters)', design: 'bold', title: 'THANK YOU',
    msg: 'for your order. I hope it fits perfectly and gets worn a lot.',
    sign: 'Enjoy it,', items: '' },
  { id: 'receipt', group: 'Funny', name: 'Order receipt', design: 'receipt', title: 'ORDER RECEIPT',
    msg: 'No returns on good vibes. Thank you for shopping second-hand!',
    sign: 'THANK YOU, COME AGAIN',
    items: 'Your item = 1\nPacked with care = YES\nTissue paper = PREMIUM\nPet hair = 0 (WE TRIED)\nGood vibes = INCLUDED\nTOTAL = 1 HAPPY SELLER' },
  { id: 'adopted', group: 'Funny', name: 'Adopted! (big letters)', design: 'bold', title: 'ADOPTED!',
    msg: 'This piece has officially found a new home. Please give it lots of wear and the occasional wash. It is used to being loved.',
    sign: 'Proud previous owner,', items: '' },
  { id: 'preloved', group: 'Funny', name: 'Pre-loved, now yours', design: 'classic', title: 'Pre-loved, now yours',
    msg: 'It was loved before. Now it is your turn. Please treat it well; it has been told all about you.',
    sign: 'Handle with love,', items: '' },
  { id: 'wardrobe', group: 'Funny', name: 'Greetings from my wardrobe (postcard)', design: 'postcard', title: 'Greetings from my wardrobe',
    msg: 'Your new item has moved out of my wardrobe and into yours. It says the view is better there. Thank you for giving it a second life!',
    sign: 'Wish it well,', items: '' },
];

const pick = (p) => ({ preset: p.id, design: p.design, title: p.title, msg: p.msg, sign: p.sign, items: p.items });
export const presetFields = (id) => pick(PRESETS.find((p) => p.id === id) || PRESETS[0]);

export const DEFAULT_CARD = {
  on: false,
  shop: '',
  review: 'Happy with your order? A quick review on Vinted means a lot.',
  ...pick(PRESETS[0]),
};

// The standard PDF fonts only cover Windows-1252. Anything else (emoji, CJK)
// would throw inside pdf-lib, so it becomes "?".
const EXTRA = new Set([0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152,
  0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178]);
export function clean(s) {
  return Array.from(String(s ?? '').replace(/\r/g, '').replace(/\t/g, ' ').replace(/[★☆]/g, '*'))
    .map((ch) => {
      const c = ch.codePointAt(0);
      return ch === '\n' || (c >= 32 && c <= 126) || (c >= 160 && c <= 255) || EXTRA.has(c) ? ch : '?';
    }).join('');
}

const HEART = 'M20 35S4 25 4 14c0-5 4-9 8-9 4 0 7 3 8 6 1-3 4-6 8-6 4 0 8 4 8 9 0 11-16 21-16 21z';
const noUndef = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const f1 = (n) => n.toFixed(1);

function kit(page, F) {
  const Y = (y) => H - y; // all drawing below uses top-left coordinates
  const width = (t, font, size) => font.widthOfTextAtSize(t, size);

  function text(t, x, y, o) {
    t = clean(t).replace(/\n/g, ' ');
    if (!t.trim()) return;
    let size = o.size;
    if (o.maxW) { const w = width(t, o.font, size); if (w > o.maxW) size *= o.maxW / w; }
    const w = width(t, o.font, size);
    const dx = o.align === 'center' ? -w / 2 : o.align === 'right' ? -w : 0;
    page.drawText(t, { x: x + dx, y: Y(y), size, font: o.font, color: o.color || BLACK });
  }
  function wrap(t, font, size, maxW) {
    const out = [];
    for (const para of clean(t).split('\n')) {
      const words = para.split(/\s+/).filter(Boolean);
      if (!words.length) { out.push(''); continue; }
      let line = '';
      for (const w of words) {
        const next = line ? `${line} ${w}` : w;
        if (line && width(next, font, size) > maxW) { out.push(line); line = w; } else line = next;
      }
      out.push(line);
    }
    return out;
  }
  // Wraps text into a box, shrinking it until it fits. Returns the box's used bottom edge.
  function block(t, o) {
    const lh = o.lh || 1.35;
    let size = o.max, L = [];
    for (; size >= o.min; size -= 0.5) {
      L = wrap(t, o.font, size, o.w);
      if (L.length * size * lh <= o.h) break;
    }
    if (size < o.min) {
      size = o.min;
      L = wrap(t, o.font, size, o.w).slice(0, Math.max(1, Math.floor(o.h / (size * lh))));
    }
    const used = L.length * size * lh;
    const top = o.middle ? o.y + Math.max(0, (o.h - used) / 2) : o.y;
    let y = top + size * 0.85;
    for (const l of L) { text(l, o.x, y, { font: o.font, size, align: o.align, maxW: o.w }); y += size * lh; }
    return top + used;
  }
  const rect = (x, y, w, h, o = {}) => page.drawRectangle(noUndef({
    x, y: Y(y + h), width: w, height: h, color: o.fill, borderColor: o.stroke, borderWidth: o.stroke ? (o.sw || 1) : undefined,
  }));
  const line = (x1, y1, x2, y2, sw = 1, dash) => page.drawLine(noUndef({
    start: { x: x1, y: Y(y1) }, end: { x: x2, y: Y(y2) }, thickness: sw, color: BLACK, dashArray: dash,
  }));
  const path = (d, x, y, o = {}) => page.drawSvgPath(d, noUndef({
    x, y: Y(y), scale: o.scale, color: o.fill, borderColor: o.stroke, borderWidth: o.stroke ? (o.sw || 1) : undefined,
  }));
  const circle = (cx, cy, r, o = {}) => page.drawCircle(noUndef({
    x: cx, y: Y(cy), size: r, color: o.fill, borderColor: o.stroke, borderWidth: o.stroke ? (o.sw || 1) : undefined,
  }));
  return { F, text, block, rect, line, path, circle, width };
}

// ---------- shared ornaments ----------
function starD(cx, cy, R, r, n = 5) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2, rr = i % 2 ? r : R;
    d += `${i ? 'L' : 'M'}${f1(cx + rr * Math.cos(a))} ${f1(cy + rr * Math.sin(a))}`;
  }
  return `${d}Z`;
}
const stars = (k, cx, y, r = 5, gap = 15) => {
  for (let i = -2; i <= 2; i++) k.path(starD(cx + i * gap, y, r, r * 0.42), 0, 0, { fill: BLACK });
};
const heart = (k, cx, cy, scale) => k.path(HEART, cx - 20 * scale, cy - 20 * scale, { scale, fill: BLACK });
function ornament(k, cx, y) {
  k.line(cx - 48, y, cx - 10, y, 0.8);
  k.line(cx + 10, y, cx + 48, y, 0.8);
  k.path(`M${cx} ${y - 4}L${cx + 4} ${y}L${cx} ${y + 4}L${cx - 4} ${y}Z`, 0, 0, { fill: BLACK });
}
function laurel(k, cx, cy, R) {
  const P = (deg) => [cx + R * Math.cos((deg * Math.PI) / 180), cy + R * Math.sin((deg * Math.PI) / 180)];
  const [ax, ay] = P(200), [bx, by] = P(-20);
  k.path(`M${f1(ax)} ${f1(ay)}A${R} ${R} 0 1 0 ${f1(bx)} ${f1(by)}`, 0, 0, { stroke: BLACK, sw: 1 });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const deg = side < 0 ? 200 - i * 15 : -20 + i * 15;
      const [x, y] = P(deg);
      const th = ((deg + 90 + (side < 0 ? 22 : -22)) * Math.PI) / 180;
      let d = '';
      for (let s = 0; s < 16; s++) {
        const t = (s / 16) * Math.PI * 2, ex = 7 * Math.cos(t), ey = 2.8 * Math.sin(t);
        d += `${s ? 'L' : 'M'}${f1(x + ex * Math.cos(th) - ey * Math.sin(th))} ${f1(y + ex * Math.sin(th) + ey * Math.cos(th))}`;
      }
      k.path(`${d}Z`, 0, 0, { fill: BLACK });
    }
  }
}
function reviewLine(k, c, y, align = 'center', x = W / 2) {
  if (!clean(c.review).trim()) return;
  stars(k, align === 'center' ? x : x + 30, y, 4.6, 13);
  k.text(c.review, x, y + 15, { font: k.F.sans, size: 8, align, maxW: 244 });
}
function signature(k, c, y, align = 'center', x = W / 2) {
  k.text(c.sign, x, y, { font: k.F.serifI, size: 11.5, align, maxW: 244 });
  if (clean(c.shop).trim()) k.text(c.shop, x, y + 23, { font: k.F.serifBI, size: 18, align, maxW: 244 });
}
const hasReview = (c) => !!clean(c.review).trim();

// ---------- designs ----------
function classic(k, c) {
  k.rect(10, 10, 268, 412, { stroke: BLACK, sw: 1.2 });
  k.rect(15, 15, 258, 402, { stroke: BLACK, sw: 0.6 });
  laurel(k, W / 2, 66, 30);
  heart(k, W / 2, 68, 0.55);
  let y = k.block(c.title, { font: k.F.serifI, x: W / 2, y: 112, w: 236, h: 66, max: 34, min: 16, lh: 1.08, align: 'center' });
  y += 14;
  ornament(k, W / 2, y);
  y += 16;
  const limit = hasReview(c) ? 318 : 340;
  k.block(c.msg, { font: k.F.serif, x: W / 2, y, w: 226, h: limit - y, max: 15.5, min: 8, lh: 1.45, align: 'center', middle: true });
  signature(k, c, hasReview(c) ? 342 : 364);
  reviewLine(k, c, 392);
}

function bold(k, c) {
  k.rect(8, 8, 272, 416, { stroke: BLACK, sw: 3 });
  const words = clean(c.title).trim().split(/\s+/).filter(Boolean);
  let L = words;
  if (words.length > 3) {
    const per = Math.ceil(words.length / 3);
    L = [];
    for (let i = 0; i < words.length; i += per) L.push(words.slice(i, i + per).join(' '));
  }
  const sizes = L.map((l) => Math.min(84, 244 / Math.max(1, k.width(l, k.F.sansB, 1))));
  const tot = sizes.reduce((a, s) => a + s * 0.86, 0);
  const f = tot > 190 ? 190 / tot : 1;
  let y = 24;
  L.forEach((l, i) => {
    const s = sizes[i] * f;
    y += s * 0.73;
    k.text(l, W / 2, y, { font: k.F.sansB, size: s, align: 'center', maxW: 248 });
    y += s * 0.15;
  });
  y += 12;
  stars(k, W / 2, y, 4.5, 16);
  y += 18;
  const limit = hasReview(c) ? 318 : 340;
  k.block(c.msg, { font: k.F.sans, x: W / 2, y, w: 236, h: limit - y, max: 17, min: 8, lh: 1.4, align: 'center', middle: true });
  signature(k, c, hasReview(c) ? 342 : 364);
  reviewLine(k, c, 392);
}

function receipt(k, c) {
  let top = 'M0 0', bot = `M0 ${H}`;
  for (let x = 0; x < W; x += 8) { top += `L${x + 4} 5L${x + 8} 0`; bot += `L${x + 4} ${H - 5}L${x + 8} ${H}`; }
  k.path(`${top}Z`, 0, 0, { fill: BLACK });
  k.path(`${bot}Z`, 0, 0, { fill: BLACK });
  const { mono, monoB } = k.F;
  let y = k.block(c.title, { font: monoB, x: W / 2, y: 20, w: 250, h: 46, max: 20, min: 11, lh: 1.1, align: 'center' });
  y += 13;
  k.text('SECOND-HAND, FIRST CLASS', W / 2, y, { font: mono, size: 8, align: 'center' });
  y += 17;
  if (clean(c.shop).trim()) { k.text(`SELLER: ${clean(c.shop).toUpperCase()}`, 18, y, { font: monoB, size: 9, maxW: 252 }); y += 12; }
  k.text(`DATE: ${new Date().toLocaleDateString()}`, 18, y, { font: mono, size: 9 });
  k.text('REG 01', 270, y, { font: mono, size: 9, align: 'right' });
  y += 9;
  const dash = (yy) => k.line(18, yy, 270, yy, 1, [4, 3]);
  dash(y);
  y += 15;
  const rows = clean(c.items).split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 10);
  for (const r of rows) {
    const i = r.lastIndexOf('=');
    const name = (i >= 0 ? r.slice(0, i) : r).trim().toUpperCase();
    const val = (i >= 0 ? r.slice(i + 1) : '').trim().toUpperCase();
    if (/^TOTAL\b/.test(name)) {
      y += 5;
      dash(y - 12); dash(y - 9);
      y += 8;
      k.text(name, 18, y, { font: monoB, size: 14, maxW: 80 });
      k.text(val, 270, y, { font: monoB, size: 14, align: 'right', maxW: 170 });
      y += 22;
    } else {
      k.text(name, 18, y, { font: mono, size: 10.5, maxW: val ? 165 : 252 });
      if (val) k.text(val, 270, y, { font: monoB, size: 10.5, align: 'right', maxW: 82 });
      y += 17;
    }
  }
  dash(y - 4);
  y += 8;
  k.block(c.msg, { font: mono, x: W / 2, y, w: 248, h: Math.max(12, 330 - y), max: 11.5, min: 7, lh: 1.35, align: 'center' });
  // Decorative barcode, seeded so it stays the same for the same shop.
  let seed = 7;
  for (const ch of clean(c.shop + c.title)) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let x = 54; x < 234;) {
    const bw = 1 + Math.floor(rnd() * 2.5);
    if (rnd() < 0.55) k.rect(x, 338, bw, 26, { fill: BLACK });
    x += bw + 1;
  }
  reviewLine(k, c, 382);
  k.text(`* ${clean(c.sign || 'THANK YOU').toUpperCase()} *`, W / 2, 414, { font: monoB, size: 9, align: 'center', maxW: 250 });
}

function postcard(k, c) {
  k.rect(8, 8, 272, 416, { stroke: BLACK, sw: 1.5 });
  // stamp
  const sx = 212, sy = 18, sw = 60, sh = 74;
  k.rect(sx, sy, sw, sh, { fill: BLACK });
  for (let x = sx + 4; x <= sx + sw - 3; x += 7.5) { k.circle(x, sy, 2.6, { fill: WHITE }); k.circle(x, sy + sh, 2.6, { fill: WHITE }); }
  for (let y = sy + 4; y <= sy + sh - 3; y += 7.5) { k.circle(sx, y, 2.6, { fill: WHITE }); k.circle(sx + sw, y, 2.6, { fill: WHITE }); }
  k.rect(sx + 6, sy + 6, sw - 12, sh - 12, { fill: WHITE });
  k.rect(sx + 9, sy + 9, sw - 18, sh - 18, { stroke: BLACK, sw: 0.7 });
  k.text('THANKS', sx + sw / 2, sy + 21, { font: k.F.sansB, size: 6.5, align: 'center' });
  heart(k, sx + sw / 2, sy + 44, 0.6);
  // postmark and cancellation waves
  k.circle(192, 82, 24, { fill: WHITE, stroke: BLACK, sw: 1.6 });
  k.circle(192, 82, 19, { stroke: BLACK, sw: 0.7 });
  k.text('SENT WITH', 192, 78, { font: k.F.sansB, size: 5.6, align: 'center' });
  k.text('LOVE', 192, 86.5, { font: k.F.sansB, size: 7, align: 'center' });
  k.text(new Date().toLocaleDateString(), 192, 94, { font: k.F.sans, size: 5, align: 'center', maxW: 30 });
  for (let i = 0; i < 3; i++) {
    let d = `M218 ${80 + i * 6}`;
    for (let x = 218; x < 268; x += 10) d += 'q2.5 -3.5 5 0t5 0';
    k.path(d, 0, 0, { stroke: BLACK, sw: 1.2 });
  }
  k.block(c.title, { font: k.F.serifBI, x: 20, y: 24, w: 146, h: 104, max: 32, min: 15, lh: 1.05 });
  k.rect(20, 138, 248, 1.6, { fill: BLACK });
  const limit = hasReview(c) ? 318 : 340;
  k.block(c.msg, { font: k.F.serif, x: 20, y: 154, w: 248, h: limit - 154, max: 16.5, min: 8, lh: 1.5 });
  signature(k, c, hasReview(c) ? 342 : 364, 'right', 268);
  reviewLine(k, c, 392);
}

const DESIGNS = { classic, bold, receipt, postcard };

// Adds one 4x6 thank-you page to a pdf-lib document.
export async function addCard(doc, cfg) {
  const c = { ...DEFAULT_CARD, ...cfg };
  const F = {
    sans: await doc.embedFont(StandardFonts.Helvetica),
    sansB: await doc.embedFont(StandardFonts.HelveticaBold),
    serif: await doc.embedFont(StandardFonts.TimesRoman),
    serifI: await doc.embedFont(StandardFonts.TimesRomanItalic),
    serifBI: await doc.embedFont(StandardFonts.TimesRomanBoldItalic),
    mono: await doc.embedFont(StandardFonts.Courier),
    monoB: await doc.embedFont(StandardFonts.CourierBold),
  };
  const page = doc.addPage([W, H]);
  (DESIGNS[c.design] || classic)(kit(page, F), c);
  return page;
}
