'use strict';
/** Request filtering: ad + tracker blocking, HTTPS-only upgrades, DNT, third-party cookie blocking. */
const { hostOf, siteKey } = require('./util');

const ADS = `doubleclick.net googlesyndication.com googleadservices.com googletagservices.com adservice.google.com pagead2.googlesyndication.com
adnxs.com adsrvr.org taboola.com outbrain.com criteo.com criteo.net pubmatic.com rubiconproject.com openx.net casalemedia.com amazon-adsystem.com
moatads.com adsafeprotected.com serving-sys.com 2mdn.net yieldmo.com media.net bidswitch.net smartadserver.com advertising.com adform.net teads.tv
zedo.com mathtag.com sharethrough.com triplelift.com gumgum.com 33across.com indexww.com sovrn.com lijit.com contextweb.com adcolony.com
popads.net propellerads.com exoclick.com trafficjunky.com adsterra.com revcontent.com mgid.com content.ad onetag-sys.com adtelligent.com
ads.pubmatic.com ib.adnxs.com tapad.com exelator.com adsymptotic.com ads-twitter.com ads.linkedin.com ads.tiktok.com`.split(/\s+/);

const TRACKERS = `google-analytics.com googletagmanager.com analytics.google.com scorecardresearch.com quantserve.com quantcount.com hotjar.com hotjar.io
mixpanel.com segment.io segment.com amplitude.com heap.io heapanalytics.com fullstory.com mouseflow.com crazyegg.com clarity.ms
bat.bing.com demdex.net omtrdc.net everesttech.net krxd.net bluekai.com chartbeat.com chartbeat.net parsely.com newrelic.com nr-data.net
analytics.twitter.com analytics.tiktok.com ct.pinterest.com snap.licdn.com px.ads.linkedin.com connect.facebook.net pixel.facebook.com
facebook.com/tr stats.wp.com matomo.cloud statcounter.com yandex.ru/metrika mc.yandex.ru branch.io app-measurement.com adjust.com appsflyer.com
sentry.io/api/embed outbrain.com/utm optimizely.com cdn.optimizely.com bugsnag.com`.split(/\s+/).filter(x => !x.includes('/'));

const adSet = new Set(ADS), trSet = new Set(TRACKERS);
function inSet(set, host) {
  for (let h = host; h; h = h.includes('.') ? h.slice(h.indexOf('.') + 1) : '') { if (set.has(h)) return true; if (!h.includes('.')) break; }
  return false;
}
function classify(host) { return inSet(adSet, host) ? 'ad' : inSet(trSet, host) ? 'tracker' : ''; }

/**
 * Installs one set of listeners on a session. `cfg()` returns current browsing settings,
 * `onBlocked(webContentsId, url, kind)` lets the UI count blocks per tab.
 */
function install(ses, cfg, onBlocked, isExempt) {
  const cache = new Map();
  ses.webRequest.onBeforeRequest((d, cb) => {
    const s = cfg();
    let u; try { u = new URL(d.url); } catch { return cb({}); }
    if (u.protocol === 'ax:' || u.protocol === 'file:' || u.protocol === 'devtools:' || u.protocol === 'data:' || u.protocol === 'blob:') return cb({});
    const host = u.hostname;
    if (d.resourceType === 'mainFrame') {
      if (s.httpsOnly && u.protocol === 'http:' && !/^(localhost|127\.|\[::1\]|10\.|192\.168\.)/i.test(host) && !s._httpAllowed?.has(host)) {
        u.protocol = 'https:'; return cb({ redirectURL: u.toString() });
      }
      return cb({});
    }
    if (s.blockAds || s.blockTrackers) {
      let k = cache.get(host);
      if (k === undefined) { k = classify(host); if (cache.size > 5000) cache.clear(); cache.set(host, k); }
      if (k && isExempt && d.webContentsId != null && isExempt(d.webContentsId)) return cb({});    // user turned blocking off for this site
      if ((k === 'ad' && s.blockAds) || (k === 'tracker' && s.blockTrackers)) {
        onBlocked && d.webContentsId != null && onBlocked(d.webContentsId, d.url, k);
        return cb({ cancel: true });
      }
    }
    cb({});
  });

  const third = d => {
    const ref = d.referrer || d.requestHeaders?.Referer || d.requestHeaders?.Origin; if (!ref || d.resourceType === 'mainFrame') return false;
    return siteKey(hostOf(ref)) !== siteKey(hostOf(d.url)) && !/^(ax|file):/.test(ref);
  };
  ses.webRequest.onBeforeSendHeaders((d, cb) => {
    const s = cfg(); const h = d.requestHeaders;
    if (s.dnt && !d.url.startsWith('ax:')) { h.DNT = '1'; h['Sec-GPC'] = '1'; }
    if (s.blockThirdPartyCookies && third(d)) delete h.Cookie;
    cb({ requestHeaders: h });
  });
  ses.webRequest.onHeadersReceived((d, cb) => {
    const s = cfg();
    if (s.blockThirdPartyCookies && third(d) && d.responseHeaders) {
      for (const k of Object.keys(d.responseHeaders)) if (k.toLowerCase() === 'set-cookie') delete d.responseHeaders[k];
    }
    cb({ responseHeaders: d.responseHeaders });
  });
}

module.exports = { install, classify, ADS, TRACKERS };
