// Opens the cropper three ways:
//  1. Toolbar button: crops the PDF open in the current tab.
//  2. Right-click a link: "Crop label to 4x6".
//  3. Automatically, when a PDF downloaded from Vinted finishes downloading.

function openCropper(params = {}) {
  const q = new URLSearchParams(params).toString();
  chrome.tabs.create({ url: chrome.runtime.getURL('cropper.html' + (q ? '?' + q : '')) });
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

chrome.downloads.onChanged.addListener(async (delta) => {
  if (delta.state?.current !== 'complete') return;
  const { autoOpen = true } = await chrome.storage.local.get('autoOpen');
  if (!autoOpen) return;
  const [item] = await chrome.downloads.search({ id: delta.id });
  if (!item) return;
  const isPdf = item.mime === 'application/pdf' || /\.pdf$/i.test(item.filename || '');
  const fromVinted = /vinted/i.test([item.url, item.finalUrl, item.referrer].join(' '));
  if (!isPdf || !fromVinted) return;

  const params = {};
  // The saved file is the exact label; reading it needs "Allow access to file URLs".
  if (item.filename) params.file = 'file:///' + encodeURI(item.filename.replace(/\\/g, '/'));
  // Fallback: download it again from the web address.
  const web = item.finalUrl || item.url;
  if (/^https?:/i.test(web)) params.src = web;
  openCropper(params);
});
