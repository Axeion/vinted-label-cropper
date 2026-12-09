// Opens the cropper four ways:
//  1. Toolbar button: crops the PDF open in the current tab.
//  2. Right-click a link: "Crop label to 4x6".
//  3. Automatically, when a PDF from Vinted finishes downloading.
//  4. Automatically, when a PDF from Vinted opens in a tab instead of downloading.
// Every automatic decision is saved as `lastAuto` so the cropper page can show why.

const recent = new Map(); // url -> time opened, so one label doesn't open twice

function openCropper(params = {}) {
  const q = new URLSearchParams(params).toString();
  chrome.tabs.create({ url: chrome.runtime.getURL('cropper.html' + (q ? '?' + q : '')) });
}

function logAuto(kind, opened, reason, url = '') {
  const shortUrl = url.length > 120 ? url.slice(0, 117) + '...' : url;
  chrome.storage.local.set({ lastAuto: { time: Date.now(), kind, opened, reason, url: shortUrl } });
}

function seenRecently(url) {
  const now = Date.now();
  for (const [u, t] of recent) if (now - t > 20000) recent.delete(u);
  if (recent.has(url)) return true;
  recent.set(url, now);
  return false;
}

async function autoOpenOn() {
  const { autoOpen = true } = await chrome.storage.local.get('autoOpen');
  return autoOpen;
}

async function activeTabIsVinted() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return /vinted/i.test(tab?.url || tab?.pendingUrl || '');
  } catch { return false; }
}

async function tabOrOpenerIsVinted(tabId) {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (/vinted/i.test(tab.url || tab.pendingUrl || '')) return true;
    if (tab.openerTabId != null) {
      const opener = await chrome.tabs.get(tab.openerTabId);
      return /vinted/i.test(opener.url || '');
    }
  } catch { /* tab closed */ }
  return false;
}

chrome.runtime.onInstalled.addListener(async () => {
  chrome.contextMenus.create({ id: 'crop-link', title: 'Crop label to 4x6', contexts: ['link'] });
  const { autoOpen } = await chrome.storage.local.get('autoOpen');
  if (autoOpen === undefined) await chrome.storage.local.set({ autoOpen: true });
});

chrome.action.onClicked.addListener((tab) => {
  const url = tab?.url || '';
  openCropper(/^(https?|file):/i.test(url) ? { src: url, fromTab: '1' } : {});
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === 'crop-link' && info.linkUrl) openCropper({ src: info.linkUrl });
});

// ---- 3. Downloaded PDFs ----
chrome.downloads.onChanged.addListener(async (delta) => {
  if (delta.state?.current !== 'complete') return;
  if (!(await autoOpenOn())) return;
  const [item] = await chrome.downloads.search({ id: delta.id });
  if (!item) return;
  const web = item.finalUrl || item.url || '';
  const isPdf = item.mime === 'application/pdf' || /\.pdf$/i.test(item.filename || '');
  if (!isPdf) return;
  // Our own "Download 4x6 PDF" button: never reopen that.
  if (web.includes(chrome.runtime.id)) return;

  const fromVinted = /vinted/i.test([item.url, item.finalUrl, item.referrer].join(' ')) || (await activeTabIsVinted());
  if (!fromVinted) return logAuto('download', false, 'PDF download did not come from a Vinted page', web);
  if (seenRecently(web)) return;

  const params = {};
  // The saved file is the exact label; reading it needs "Allow access to file URLs".
  if (item.filename) params.file = 'file:///' + encodeURI(item.filename.replace(/\\/g, '/'));
  // Fallback: download it again from the web address.
  if (/^https?:/i.test(web)) params.src = web;
  params.auto = 'download';
  logAuto('download', true, 'Vinted PDF downloaded', web);
  openCropper(params);
});

// ---- 4. PDFs that open in a tab instead of downloading ----
chrome.webRequest.onHeadersReceived.addListener(
  (d) => {
    if (d.tabId < 0) return;
    const header = (name) => d.responseHeaders?.find((h) => h.name.toLowerCase() === name)?.value || '';
    if (!/application\/pdf/i.test(header('content-type'))) return;
    if (/attachment/i.test(header('content-disposition'))) return; // a download: handled above
    handleTabPdf(d);
  },
  { urls: ['<all_urls>'], types: ['main_frame', 'sub_frame', 'object'] },
  ['responseHeaders'],
);

async function handleTabPdf(d) {
  if (!(await autoOpenOn())) return;
  const fromVinted = /vinted/i.test([d.url, d.initiator, d.documentUrl].join(' ')) || (await tabOrOpenerIsVinted(d.tabId));
  if (!fromVinted) return; // ordinary PDFs elsewhere: stay quiet, don't log
  if (d.method && d.method !== 'GET') {
    return logAuto('tab', false, `Vinted opened the label with a ${d.method} request, which can't be re-read. Click the toolbar icon on the label tab instead`, d.url);
  }
  if (seenRecently(d.url)) return;
  logAuto('tab', true, 'Vinted PDF opened in a tab', d.url);
  openCropper({ src: d.url, auto: 'tab' });
}
