/**
 * Gestão real de consentimento (Google Consent Mode v2 + Cookiebot CMP) e analytics.
 * Quando VITE_GA4_ID, VITE_META_PIXEL_ID e VITE_COOKIEBOT_ID estão vazios,
 * este módulo executa no-op total (zero scripts injetados, zero banner exibido).
 */

export function readConsentAnalyticsConfig(envOverride = null) {
  const env = envOverride || (typeof import.meta !== 'undefined' ? import.meta.env : null) || {};
  const read = key => String(env?.[key] || (typeof process !== 'undefined' ? process.env?.[key] : '') || '').trim();
  return {
    ga4Id: read('VITE_GA4_ID'),
    metaPixelId: read('VITE_META_PIXEL_ID'),
    cookiebotId: read('VITE_COOKIEBOT_ID')
  };
}

export function hasConsentAnalyticsConfig(cfg) {
  return Boolean(cfg && (cfg.ga4Id || cfg.metaPixelId || cfg.cookiebotId));
}

function injectScript(doc, attrs) {
  if (!doc?.createElement || !doc?.head) return null;
  const s = doc.createElement('script');
  for (const [k, v] of Object.entries(attrs)) {
    if (v === true) s[k] = true;
    else if (v != null && v !== false) s.setAttribute(k, String(v));
  }
  doc.head.appendChild(s);
  return s;
}

export function initConsentAnalytics({ env = null, win = typeof window !== 'undefined' ? window : null, doc = typeof document !== 'undefined' ? document : null } = {}) {
  const cfg = readConsentAnalyticsConfig(env);
  if (!hasConsentAnalyticsConfig(cfg) || !win || !doc) {
    return { initialized: false, reason: 'unconfigured' };
  }
  if (win.__ritConsentInit) {
    return { initialized: true, reason: 'already_initialized', cfg };
  }
  win.__ritConsentInit = true;

  win.dataLayer = win.dataLayer || [];
  function gtag() {
    win.dataLayer.push(arguments);
  }
  win.gtag = win.gtag || gtag;

  win.gtag('consent', 'default', {
    ad_storage: 'denied',
    analytics_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    wait_for_update: 500
  });

  let ga4Loaded = false;
  let pixelLoaded = false;

  const loadGa4 = () => {
    if (ga4Loaded || !cfg.ga4Id) return;
    ga4Loaded = true;
    injectScript(doc, {
      async: true,
      src: `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(cfg.ga4Id)}`
    });
    win.gtag('js', new Date());
    win.gtag('config', cfg.ga4Id, { anonymize_ip: true });
  };

  const loadMetaPixel = () => {
    if (pixelLoaded || !cfg.metaPixelId) return;
    pixelLoaded = true;
    if (!win.fbq) {
      const n = function () {
        if (n.callMethod) n.callMethod.apply(n, arguments);
        else n.queue.push(arguments);
      };
      if (!win._fbq) win._fbq = n;
      n.push = n;
      n.loaded = true;
      n.version = '2.0';
      n.queue = [];
      win.fbq = n;
    }
    injectScript(doc, {
      async: true,
      src: 'https://connect.facebook.net/en_US/fbevents.js'
    });
    win.fbq('init', cfg.metaPixelId);
    win.fbq('track', 'PageView');
  };

  const applyCookiebotConsent = () => {
    const consent = win.Cookiebot?.consent || {};
    const analyticsGranted = Boolean(consent.statistics);
    const adsGranted = Boolean(consent.marketing);

    win.gtag('consent', 'update', {
      analytics_storage: analyticsGranted ? 'granted' : 'denied',
      ad_storage: adsGranted ? 'granted' : 'denied',
      ad_user_data: adsGranted ? 'granted' : 'denied',
      ad_personalization: adsGranted ? 'granted' : 'denied'
    });

    if (analyticsGranted) loadGa4();
    if (adsGranted) loadMetaPixel();
  };

  if (cfg.cookiebotId) {
    win.addEventListener?.('CookiebotOnAccept', applyCookiebotConsent);
    win.addEventListener?.('CookiebotOnDecline', applyCookiebotConsent);
    injectScript(doc, {
      id: 'Cookiebot',
      src: 'https://consent.cookiebot.com/uc.js',
      'data-cbid': cfg.cookiebotId,
      'data-blockingmode': 'auto',
      async: true
    });
    if (win.Cookiebot?.consent) {
      applyCookiebotConsent();
    }
  }

  return { initialized: true, cfg };
}
