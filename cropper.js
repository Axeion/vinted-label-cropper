import * as pdfjsLib from './lib/pdf.min.mjs';
import { PDFDocument, degrees } from './lib/pdf-lib.esm.min.js';
import { detectLabel } from './detect.js';
import { addCard, PRESETS, DEFAULT_CARD, presetFields } from './card.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./lib/pdf.worker.min.mjs', import.meta.url).href;

const OUT_W = 288; // 4 in, in PDF points
const OUT_H = 432; // 6 in
const RASTER_DPI = 406; // 2x the RP425's 203 dpi, used only if vector mode fails

const $ = (id) => document.getElementById(id);
const hasChromeStorage = typeof chrome !== 'undefined' && !!chrome.storage?.local;

const state = {
  bytes: null,     // original PDF bytes
  name: 'label',
  pdf: null,       // pdf.js document
  lib: null,       // pdf-lib document (vector output)
  pageNum: 1,
  page: null,
  view: null,      // { w, h } of the page as displayed, in points
  crop: null,      // { x, y, w, h } in displayed points, top-left origin
  rot: 0,          // extra clockwise rotation: 0, 90, 180, 270
  fit: true,
  outBytes: null,
  dispScale: 1,    // CSS px per point in the editor
  card: { ...DEFAULT_CARD }, // thank-you card settings
};

// ---------- storage ----------
const store = {
  async get(key, def) {
    if (hasChromeStorage) {
      const o = await chrome.storage.local.get(key);
      return o[key] ?? def;
    }
    const v = localStorage.getItem(key);
    return v == null ? def : JSON.parse(v);
  },
  async set(key, val) {
    if (hasChromeStorage) return chrome.storage.local.set({ [key]: val });
    localStorage.setItem(key, JSON.stringify(val));
  },
  async remove(key) {
    if (hasChromeStorage) return chrome.storage.local.remove(key);
    localStorage.removeItem(key);
  },
};

// ---------- status / screens ----------
function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', isError);
}
function showDrop(msg = '') {
  $('drop').hidden = false;
  $('editor').hidden = true;
  $('dropMsg').textContent = msg;
  setStatus('');
}
function showEditor() {
  $('drop').hidden = true;
  $('editor').hidden = false;
}

// ---------- loading ----------
function isPdf(bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
  return head.includes('%PDF-');
}

function nameFrom(str) {
  try {
    const last = decodeURIComponent(new URL(str).pathname.split('/').pop() || '');
    return last.replace(/\.pdf$/i, '') || 'label';
  } catch { return 'label'; }
}

function readFileUrl(url) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url);
    xhr.responseType = 'arraybuffer';
    xhr.onload = () => (xhr.response && xhr.response.byteLength ? resolve(xhr.response) : reject(new Error('empty file')));
    xhr.onerror = () => reject(new Error('no file access'));
    xhr.send();
  });
}

async function fetchBytes(url) {
  if (url.startsWith('file:')) return new Uint8Array(await readFileUrl(url));
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function loadFromParams() {
  const p = new URLSearchParams(location.search);
  const sources = [p.get('file'), p.get('src')].filter(Boolean);
  if (!sources.length) return showDrop();
  setStatus('Reading label…');
  let lastErr = null;
  for (const src of sources) {
    try {
      const bytes = await fetchBytes(src);
      if (!isPdf(bytes)) { lastErr = new Error('not a PDF'); continue; }
      return await loadBytes(bytes, nameFrom(src));
    } catch (e) { lastErr = e; }
  }
  if (p.get('fromTab') && lastErr?.message === 'not a PDF') {
    return showDrop('');
  }
  const triedFile = sources.some((s) => s.startsWith('file:'));
  const noFileAccess = triedFile && !(await fileAccessAllowed());
  if (noFileAccess) {
    showDrop('The label downloaded, but this extension isn\'t allowed to read files yet. ' +
      'Click the button below, turn on "Allow access to file URLs", then download the label again. ' +
      'For now, drop the PDF here.');
    $('fileAccessBtn').hidden = false;
    return;
  }
  showDrop(`Couldn't open that label automatically (${lastErr?.message || 'unknown error'}). Drop the PDF here instead.`);
}

async function fileAccessAllowed() {
  try { return await chrome.extension.isAllowedFileSchemeAccess(); } catch { return true; }
}

async function showAutoInfo() {
  const last = await store.get('lastAuto', null);
  let text = 'Auto-open: nothing from Vinted seen yet. After you reload the extension, download a label to test it.';
  if (last) {
    const mins = Math.round((Date.now() - last.time) / 60000);
    const when = mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : new Date(last.time).toLocaleString();
    text = `Last auto-open check (${when}): ${last.opened ? 'opened' : 'skipped'}. ${last.reason}.`;
  }
  if (!(await fileAccessAllowed())) {
    text += ' "Allow access to file URLs" is off, so labels that only exist as a download can\'t be read.';
  }
  document.querySelectorAll('.autoInfo').forEach((el) => { el.textContent = text; });
}

async function loadFile(file) {
  if (!file) return;
  setStatus('Reading label…');
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isPdf(bytes)) throw new Error('that file is not a PDF');
    await loadBytes(bytes, file.name.replace(/\.pdf$/i, '') || 'label');
  } catch (e) {
    showDrop(`Couldn't read that file: ${e.message}`);
  }
}

async function loadBytes(bytes, name) {
  state.bytes = bytes;
  state.name = name;
  if (state.pdf) state.pdf.destroy();
  state.pdf = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  state.lib = null;
  try {
    state.lib = await PDFDocument.load(bytes, { ignoreEncryption: true });
  } catch (e) {
    console.warn('pdf-lib could not read this PDF; using image mode', e);
  }
  showEditor();
  $('pager').hidden = state.pdf.numPages < 2;
  await openPage(1);
}

// ---------- page ----------
function layoutKey() {
  return `crop:${Math.round(state.view.w)}x${Math.round(state.view.h)}`;
}
function layoutName() {
  const w = state.view.w / 72, h = state.view.h / 72;
  const known = [[8.5, 11, 'Letter'], [8.27, 11.69, 'A4'], [4, 6, '4×6'], [4.13, 5.83, 'A6']];
  for (const [a, b, n] of known) {
    if ((Math.abs(w - a) < 0.1 && Math.abs(h - b) < 0.1) || (Math.abs(w - b) < 0.1 && Math.abs(h - a) < 0.1)) return `${n} pages`;
  }
  return `${w.toFixed(1)}×${h.toFixed(1)} in pages`;
}

async function openPage(n) {
  state.pageNum = n;
  state.page = await state.pdf.getPage(n);
  const vp = state.page.getViewport({ scale: 1 });
  state.view = { w: vp.width, h: vp.height };
  $('pageInfo').textContent = `Page ${n} of ${state.pdf.numPages}`;
  $('prevPage').disabled = n <= 1;
  $('nextPage').disabled = n >= state.pdf.numPages;
  $('layoutName').textContent = layoutName();

  await renderSource();

  const saved = await store.get(layoutKey(), null);
  $('rememberChk').checked = !!saved;
  if (saved) {
    const { w, h } = state.view;
    state.crop = { x: saved.x * w, y: saved.y * h, w: saved.w * w, h: saved.h * h };
    state.rot = saved.rot;
    state.fit = saved.fit;
    $('fitChk').checked = state.fit;
    updateOverlay();
    setStatus(`Using your saved crop for ${layoutName()}.`);
    schedulePreview(0);
  } else {
    await autoDetect();
  }
}

async function renderSource() {
  const area = $('srcArea');
  const maxW = area.clientWidth - 4;
  const maxH = Math.max(300, area.clientHeight - 4);
  const scale = Math.min(maxW / state.view.w, maxH / state.view.h);
  state.dispScale = scale;
  const dpr = window.devicePixelRatio || 1;
  const vp = state.page.getViewport({ scale: scale * dpr });
  const canvas = $('srcCanvas');
  canvas.width = Math.ceil(vp.width);
  canvas.height = Math.ceil(vp.height);
  canvas.style.width = `${state.view.w * scale}px`;
  canvas.style.height = `${state.view.h * scale}px`;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await state.page.render({ canvasContext: ctx, viewport: vp }).promise;
  updateOverlay();
}

async function autoDetect() {
  setStatus('Finding the label…');
  const ppi = 100;
  const vp = state.page.getViewport({ scale: ppi / 72 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(vp.width);
  canvas.height = Math.ceil(vp.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await state.page.render({ canvasContext: ctx, viewport: vp }).promise;
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const gray = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) {
    gray[j] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
  }
  const box = detectLabel(gray, canvas.width, canvas.height, ppi);
  console.log('detect:', box.reason, box);
  const k = 72 / ppi;
  state.crop = { x: box.x * k, y: box.y * k, w: box.w * k, h: box.h * k };
  state.rot = state.crop.w > state.crop.h ? 90 : 0;
  updateOverlay();
  const inW = (state.crop.w / 72).toFixed(1), inH = (state.crop.h / 72).toFixed(1);
  setStatus(`Label found (${inW}×${inH} in). Adjust the box if it's off, then print.`);
  schedulePreview(0);
}

// ---------- crop box ----------
function updateOverlay() {
  const c = state.crop;
  const box = $('cropBox');
  if (!c) { box.hidden = true; return; }
  box.hidden = false;
  const s = state.dispScale;
  box.style.left = `${c.x * s}px`;
  box.style.top = `${c.y * s}px`;
  box.style.width = `${c.w * s}px`;
  box.style.height = `${c.h * s}px`;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function toPts(e) {
  const r = $('srcCanvas').getBoundingClientRect();
  return {
    x: clamp((e.clientX - r.left) / state.dispScale, 0, state.view.w),
    y: clamp((e.clientY - r.top) / state.dispScale, 0, state.view.h),
  };
}

function setupCropDrag() {
  const wrap = $('srcWrap');
  wrap.addEventListener('pointerdown', (e) => {
    if (!state.page || e.button !== 0) return;
    e.preventDefault();
    const mode = e.target.dataset.h || (e.target === $('cropBox') ? 'move' : 'new');
    const p0 = toPts(e);
    const start = { ...state.crop };
    const { w: W, h: H } = state.view;
    wrap.setPointerCapture(e.pointerId);

    const onMove = (ev) => {
      const p = toPts(ev);
      const dx = p.x - p0.x, dy = p.y - p0.y;
      if (mode === 'move') {
        state.crop = { ...start, x: clamp(start.x + dx, 0, W - start.w), y: clamp(start.y + dy, 0, H - start.h) };
      } else if (mode === 'new') {
        state.crop = { x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(dx), h: Math.abs(dy) };
      } else {
        let x0 = start.x, y0 = start.y, x1 = start.x + start.w, y1 = start.y + start.h;
        if (mode.includes('w')) x0 = clamp(x0 + dx, 0, W);
        if (mode.includes('e')) x1 = clamp(x1 + dx, 0, W);
        if (mode.includes('n')) y0 = clamp(y0 + dy, 0, H);
        if (mode.includes('s')) y1 = clamp(y1 + dy, 0, H);
        state.crop = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
      }
      updateOverlay();
    };
    const onUp = () => {
      wrap.removeEventListener('pointermove', onMove);
      wrap.removeEventListener('pointerup', onUp);
      wrap.removeEventListener('pointercancel', onUp);
      if (state.crop.w < 18 || state.crop.h < 18) {
        state.crop = start; // a click, not a drag
        updateOverlay();
        return;
      }
      if (mode === 'new') state.rot = state.crop.w > state.crop.h ? 90 : 0;
      cropChanged();
    };
    wrap.addEventListener('pointermove', onMove);
    wrap.addEventListener('pointerup', onUp);
    wrap.addEventListener('pointercancel', onUp);
  });
}

async function cropChanged() {
  if ($('rememberChk').checked) await saveLayout();
  schedulePreview();
}

async function saveLayout() {
  const { w, h } = state.view;
  const c = state.crop;
  await store.set(layoutKey(), { x: c.x / w, y: c.y / h, w: c.w / w, h: c.h / h, rot: state.rot, fit: state.fit });
}

// ---------- output ----------
// Places an object of size wU x hU (points, unrotated) in the center of the
// 4x6 page, turned clockwise by cwDeg, scaled to fit.
function placement(wU, hU, cwDeg) {
  const swap = cwDeg % 180 !== 0;
  const fw = swap ? hU : wU;
  const fh = swap ? wU : hU;
  let s = Math.min(OUT_W / fw, OUT_H / fh);
  if (!state.fit) s = Math.min(1, s);
  const ccw = (360 - cwDeg) % 360;
  const t = (ccw * Math.PI) / 180;
  const a = (wU * s) / 2, b = (hU * s) / 2;
  const ox = a * Math.cos(t) - b * Math.sin(t);
  const oy = a * Math.sin(t) + b * Math.cos(t);
  return { x: OUT_W / 2 - ox, y: OUT_H / 2 - oy, width: wU * s, height: hU * s, rotate: degrees(ccw) };
}

async function buildVector() {
  const c = state.crop;
  const vp = state.page.getViewport({ scale: 1 });
  const corners = [[c.x, c.y], [c.x + c.w, c.y], [c.x, c.y + c.h], [c.x + c.w, c.y + c.h]]
    .map(([x, y]) => vp.convertToPdfPoint(x, y));
  const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
  const box = { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) };
  const out = await PDFDocument.create();
  const page = out.addPage([OUT_W, OUT_H]);
  const emb = await out.embedPage(state.lib.getPage(state.pageNum - 1), box);
  const cw = ((state.page.rotate || 0) + state.rot) % 360;
  page.drawPage(emb, placement(box.right - box.left, box.top - box.bottom, cw));
  return out.save();
}

async function buildRaster() {
  const c = state.crop;
  const k = RASTER_DPI / 72;
  const vp = state.page.getViewport({ scale: k, offsetX: -c.x * k, offsetY: -c.y * k });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(c.w * k);
  canvas.height = Math.ceil(c.h * k);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await state.page.render({ canvasContext: ctx, viewport: vp }).promise;
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const out = await PDFDocument.create();
  const page = out.addPage([OUT_W, OUT_H]);
  const png = await out.embedPng(new Uint8Array(await blob.arrayBuffer()));
  page.drawImage(png, placement(c.w, c.h, state.rot));
  return out.save();
}

async function buildLabel() {
  if (state.lib) {
    try { return await buildVector(); } catch (e) { console.warn('Vector crop failed, using image mode', e); }
  }
  return buildRaster();
}

// The label, plus the thank-you card as page 2 when it is switched on.
async function buildOutput() {
  const label = await buildLabel();
  if (!state.card.on) return label;
  const doc = await PDFDocument.load(label);
  await addCard(doc, state.card);
  return doc.save();
}

async function buildCardOnly() {
  const doc = await PDFDocument.create();
  await addCard(doc, state.card);
  return doc.save();
}

async function renderPage(doc, n, canvas) {
  const page = await doc.getPage(n);
  const dpr = window.devicePixelRatio || 1;
  const vp = page.getViewport({ scale: (240 / OUT_W) * dpr });
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
}

let previewTimer = 0;
let previewToken = 0;
function schedulePreview(delay = 150) {
  clearTimeout(previewTimer);
  setButtons(false);
  previewTimer = setTimeout(refreshPreview, delay);
}

async function refreshPreview() {
  const token = ++previewToken;
  try {
    const bytes = await buildOutput();
    if (token !== previewToken) return;
    state.outBytes = bytes;
    const doc = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    await renderPage(doc, 1, $('preview'));
    if (state.card.on && doc.numPages > 1) await renderPage(doc, doc.numPages, $('cardPreview'));
    doc.destroy();
    if (token === previewToken) setButtons(true);
  } catch (e) {
    console.error(e);
    setStatus(`Couldn't build the 4×6 label: ${e.message}`, true);
  }
}

function setButtons(on) {
  $('printBtn').disabled = !on;
  $('downloadBtn').disabled = !on;
}

function outUrl(bytes = state.outBytes) {
  return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
}

function printLabel() {
  if (!state.outBytes) return;
  printBytes(state.outBytes);
}

function printBytes(bytes) {
  const url = outUrl(bytes);
  const frame = $('printFrame');
  frame.onload = () => {
    setTimeout(() => {
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch {
        window.open(url, '_blank');
      }
    }, 300);
  };
  frame.src = url;
}

function downloadLabel() {
  if (!state.outBytes) return;
  const a = document.createElement('a');
  a.href = outUrl();
  a.download = `${state.name}-4x6.pdf`;
  a.click();
}

// ---------- thank-you card ----------
const CARD_FIELDS = { cardShop: 'shop', cardTitle: 'title', cardMsg: 'msg', cardItems: 'items', cardSign: 'sign', cardReview: 'review' };

function fillCard() {
  const c = state.card;
  $('cardChk').checked = c.on;
  $('cardFields').hidden = !c.on;
  $('cardPreset').value = c.preset;
  for (const [id, key] of Object.entries(CARD_FIELDS)) $(id).value = c[key] ?? '';
  $('cardItemsFld').hidden = c.design !== 'receipt';
  $('printBtn').textContent = c.on ? 'Print label + card' : 'Print label';
}

let cardSaveTimer = 0;
function cardChanged() {
  clearTimeout(cardSaveTimer);
  cardSaveTimer = setTimeout(() => store.set('card', state.card), 300);
  if (state.page) schedulePreview(250);
}

async function setupCard() {
  const groups = [...new Set(PRESETS.map((p) => p.group))];
  for (const g of groups) {
    const og = document.createElement('optgroup');
    og.label = g;
    for (const p of PRESETS.filter((x) => x.group === g)) og.append(new Option(p.name, p.id));
    $('cardPreset').append(og);
  }
  state.card = { ...DEFAULT_CARD, ...(await store.get('card', {})) };
  fillCard();

  $('cardChk').onchange = (e) => { state.card.on = e.target.checked; fillCard(); cardChanged(); };
  $('cardPreset').onchange = (e) => { Object.assign(state.card, presetFields(e.target.value)); fillCard(); cardChanged(); };
  $('cardResetBtn').onclick = () => { Object.assign(state.card, presetFields(state.card.preset)); fillCard(); cardChanged(); };
  for (const [id, key] of Object.entries(CARD_FIELDS)) {
    $(id).addEventListener('input', (e) => { state.card[key] = e.target.value; cardChanged(); });
  }
  $('cardOnlyBtn').onclick = async () => {
    try { printBytes(await buildCardOnly()); } catch (e) { setStatus(`Couldn't build the card: ${e.message}`, true); }
  };
}

// ---------- wiring ----------
function setup() {
  for (const id of ['fileInput', 'fileInput2']) {
    $(id).addEventListener('change', (e) => { loadFile(e.target.files[0]); e.target.value = ''; });
  }
  document.addEventListener('dragover', (e) => { e.preventDefault(); $('drop').classList.add('over'); });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('drop').classList.remove('over'); });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    $('drop').classList.remove('over');
    loadFile(e.dataTransfer.files[0]);
  });

  $('prevPage').onclick = () => state.pageNum > 1 && openPage(state.pageNum - 1);
  $('nextPage').onclick = () => state.pageNum < state.pdf.numPages && openPage(state.pageNum + 1);
  $('rotateBtn').onclick = () => { state.rot = (state.rot + 90) % 360; cropChanged(); };
  $('detectBtn').onclick = async () => { await autoDetect(); if ($('rememberChk').checked) await saveLayout(); };
  $('fitChk').onchange = (e) => { state.fit = e.target.checked; cropChanged(); };
  $('rememberChk').onchange = async (e) => {
    if (e.target.checked) { await saveLayout(); setStatus(`Saved. ${layoutName()} will use this crop from now on.`); }
    else { await store.remove(layoutKey()); setStatus('Back to auto-detect for this page size.'); }
  };
  $('printBtn').onclick = printLabel;
  $('downloadBtn').onclick = downloadLabel;

  store.get('autoOpen', true).then((v) => { $('autoOpenChk').checked = v; });
  $('autoOpenChk').onchange = (e) => store.set('autoOpen', e.target.checked);
  $('fileAccessBtn').onclick = () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
  showAutoInfo();

  // Ctrl+P prints the label, not this page.
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p' && state.outBytes && !$('editor').hidden) {
      e.preventDefault();
      printLabel();
    }
  });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => state.page && renderSource(), 150);
  });

  setupCropDrag();
  setButtons(false);
}

globalThis.__cropper = state; // for debugging in DevTools

setup();
setupCard().finally(loadFromParams);
