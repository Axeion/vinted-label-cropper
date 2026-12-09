// Finds the shipping label on a rendered label page.
//
// gray: Uint8Array of luminance (0 = black, 255 = white), w x h pixels,
// ppi: pixels per inch of the render.
// Returns { x, y, w, h } in pixels, plus a `reason` string for debugging.
//
// How it works:
//  1. Mark dark pixels, then erase dashed "cut here" lines so they don't
//     glue the label to the instructions.
//  2. Group ink into blocks: anything closer than ~4 mm joins one block.
//  3. Pick the block with the most ink (barcodes and logos are heavy).
//  4. Grow it with nearby blocks while the result still fits a 4x6 label,
//     so labels with blank gaps inside are not cut in half.

const DARK = 160;

export function detectLabel(gray, w, h, ppi) {
  const pageW = w / ppi;
  const pageH = h / ppi;
  if (Math.max(pageW, pageH) <= 6.6 && Math.min(pageW, pageH) <= 4.6) {
    return { x: 0, y: 0, w, h, reason: 'page is already label-sized' };
  }

  const dark = new Uint8Array(w * h);
  let total = 0;
  for (let i = 0; i < w * h; i++) {
    if (gray[i] < DARK) { dark[i] = 1; total++; }
  }
  if (total === 0) return { x: 0, y: 0, w, h, reason: 'blank page' };

  eraseDashedLines(dark, w, h, ppi);

  // Ink per ~1 mm cell.
  const cell = Math.max(2, Math.round(ppi / 25.4));
  const cw = Math.ceil(w / cell);
  const ch = Math.ceil(h / cell);
  const ink = new Uint32Array(cw * ch);
  for (let y = 0; y < h; y++) {
    const row = ((y / cell) | 0) * cw;
    for (let x = 0; x < w; x++) {
      if (dark[y * w + x]) ink[row + ((x / cell) | 0)]++;
    }
  }

  // Dilate by 2 cells: bridges gaps up to ~4 mm.
  const occ = new Uint8Array(cw * ch);
  for (let i = 0; i < occ.length; i++) occ[i] = ink[i] > 0 ? 1 : 0;
  const grown = dilate(occ, cw, ch, 2);

  const comps = components(grown, ink, cw, ch);
  if (!comps.length) return { x: 0, y: 0, w, h, reason: 'no ink after cleanup' };

  const minInk = total * 0.002;
  const blocks = comps
    .filter((c) => c.ink >= minInk)
    .map((c) => ({
      x0: c.x0 * cell, y0: c.y0 * cell,
      x1: Math.min(w, (c.x1 + 1) * cell), y1: Math.min(h, (c.y1 + 1) * cell),
      ink: c.ink,
    }));
  blocks.sort((a, b) => b.ink - a.ink);

  const best = blocks[0];
  let box = { x0: best.x0, y0: best.y0, x1: best.x1, y1: best.y1 };
  const used = new Set([0]);

  const maxLong = 6.3 * ppi;
  const maxShort = 4.3 * ppi;
  const fits = (b) => {
    const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
    return Math.max(bw, bh) <= maxLong && Math.min(bw, bh) <= maxShort;
  };
  let merged = 0;
  if (fits(box)) {
    for (;;) {
      let pick = -1, pickGap = Infinity, pickBox = null;
      blocks.forEach((b, i) => {
        if (used.has(i)) return;
        const u = union(box, b);
        const g = gap(box, b);
        if (g <= 1.75 * ppi && fits(u) && g < pickGap) { pick = i; pickGap = g; pickBox = u; }
      });
      if (pick < 0) break;
      used.add(pick);
      box = pickBox;
      merged++;
    }
  }

  const pad = Math.round(0.06 * ppi);
  const x0 = Math.max(0, box.x0 - pad);
  const y0 = Math.max(0, box.y0 - pad);
  const x1 = Math.min(w, box.x1 + pad);
  const y1 = Math.min(h, box.y1 + pad);
  return {
    x: x0, y: y0, w: x1 - x0, h: y1 - y0,
    reason: `${blocks.length} blocks, picked heaviest, merged ${merged} nearby`,
  };
}

function union(a, b) {
  return {
    x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1),
  };
}

function gap(a, b) {
  const dx = Math.max(0, b.x0 - a.x1, a.x0 - b.x1);
  const dy = Math.max(0, b.y0 - a.y1, a.y0 - b.y1);
  return Math.max(dx, dy);
}

function dilate(src, w, h, r) {
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!src[y * w + x]) continue;
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) tmp[y * w + k] = 1;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!tmp[y * w + x]) continue;
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) out[k * w + x] = 1;
    }
  }
  return out;
}

function components(grown, ink, w, h) {
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  const comps = [];
  for (let start = 0; start < w * h; start++) {
    if (!grown[start] || seen[start]) continue;
    let sp = 0;
    stack[sp++] = start;
    seen[start] = 1;
    const c = { x0: Infinity, y0: Infinity, x1: -1, y1: -1, ink: 0 };
    while (sp) {
      const i = stack[--sp];
      const x = i % w, y = (i / w) | 0;
      if (ink[i]) {
        c.ink += ink[i];
        if (x < c.x0) c.x0 = x;
        if (x > c.x1) c.x1 = x;
        if (y < c.y0) c.y0 = y;
        if (y > c.y1) c.y1 = y;
      }
      if (x > 0 && grown[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack[sp++] = i - 1; }
      if (x < w - 1 && grown[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack[sp++] = i + 1; }
      if (y > 0 && grown[i - w] && !seen[i - w]) { seen[i - w] = 1; stack[sp++] = i - w; }
      if (y < h - 1 && grown[i + w] && !seen[i + w]) { seen[i + w] = 1; stack[sp++] = i + w; }
    }
    if (c.ink > 0) comps.push(c);
  }
  return comps;
}

// Erase thin, page-spanning dashed or dotted lines (horizontal and vertical).
function eraseDashedLines(dark, w, h, ppi) {
  scanLines(dark, h, w, (line, i) => line * w + i, ppi); // rows
  scanLines(dark, w, h, (line, i) => i * w + line, ppi); // columns
}

function scanLines(dark, lines, len, at, ppi) {
  const isDash = new Uint8Array(lines);
  const count = new Uint32Array(lines);
  const span = new Int32Array(lines * 2);
  const maxDash = 0.4 * ppi;
  for (let l = 0; l < lines; l++) {
    const runs = [];
    let run = 0, first = -1, last = -1, n = 0;
    for (let i = 0; i < len; i++) {
      if (dark[at(l, i)]) {
        run++; n++;
        if (first < 0) first = i;
        last = i;
      } else if (run) { runs.push(run); run = 0; }
    }
    if (run) runs.push(run);
    count[l] = n;
    span[l * 2] = first;
    span[l * 2 + 1] = last;
    if (runs.length < 8 || last - first < 0.4 * len) continue;
    const mean = n / runs.length;
    if (mean > maxDash) continue;
    let v = 0;
    for (const r of runs) v += (r - mean) ** 2;
    const cv = Math.sqrt(v / runs.length) / mean;
    // Dashes are uniform and leave gaps; a solid rule is one long run.
    if (cv < 0.6 && n < 0.85 * (last - first + 1)) isDash[l] = 1;
  }

  const maxBand = Math.max(2, Math.round(ppi * 0.035));
  for (let l = 0; l < lines; ) {
    if (!isDash[l]) { l++; continue; }
    let e = l;
    while (e + 1 < lines && isDash[e + 1]) e++;
    const band = e - l + 1;
    const peak = Math.max(...Array.from(count.subarray(l, e + 1)));
    const before = l - 2 >= 0 ? count[l - 2] : 0;
    const after = e + 2 < lines ? count[e + 2] : 0;
    // Thin band with nearly empty neighbours = a cut line, not a line of text.
    if (band <= maxBand && before < 0.15 * peak && after < 0.15 * peak) {
      for (let k = Math.max(0, l - 1); k <= Math.min(lines - 1, e + 1); k++) {
        for (let i = 0; i < len; i++) dark[at(k, i)] = 0;
      }
    }
    l = e + 1;
  }
}
