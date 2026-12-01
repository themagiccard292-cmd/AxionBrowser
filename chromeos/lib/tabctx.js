// Reading the page the user is on (for "include this page" and the right-click actions).
export async function pageContext(tabId, max = 12000) {
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: (max) => {
      const sel = String(getSelection() || '').trim(); const root = document.querySelector('article') || document.querySelector('main') || document.body;
      let text = (root && root.innerText || '').replace(/\n{3,}/g, '\n\n').trim(); if (text.length < 400 && document.body) text = document.body.innerText.replace(/\n{3,}/g, '\n\n').trim();
      return { title: document.title, url: location.href, selection: sel.slice(0, 4000), text: text.slice(0, max) };
    }, args: [max] });
    return r && r.result || null;
  } catch { return null; }                                   // chrome:// pages, the Web Store, PDFs…
}
export const isRestricted = url => !url || /^(chrome|chrome-extension|edge|about|devtools|view-source):/i.test(url) || /^https:\/\/chromewebstore\.google\.com/i.test(url);
export async function targetTab(preferred) {
  if (preferred) { try { return await chrome.tabs.get(preferred); } catch { /* closed */ } }
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); return t || null;
}
