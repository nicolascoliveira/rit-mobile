export const SUPER_NAV_IDS = ['overview', 'tenants', 'billing', 'settings'];

export const GYM_NAV_IDS = [
  'dashboard',
  'students',
  'templates',
  'team',
  'onboarding',
  'billing',
  'settings'
];

const LANDING_SECTION_ANCHORS = new Set([
  'top',
  'ecossistema',
  'solucoes',
  'planos',
  'por-que-escolher',
  'telas',
  'faq'
]);

const KNOWN_AUTH_ROUTES = new Set([
  'site',
  'login',
  'entrar',
  'cadastro',
  'criar-conta',
  'signup',
  'recuperar-senha',
  'esqueci-senha',
  'painel',
  'setup-superadmin'
]);

export function parsePortalRoute(input = null) {
  const hasWindow = typeof window !== 'undefined';
  if (!input && !hasWindow) {
    return {
      isLoginRoute: false,
      isNotFound: false,
      authMode: 'login',
      signupAccountType: 'gym',
      tab: '',
      legalDoc: null
    };
  }

  const native = input && typeof input.isNative === 'boolean'
    ? input.isNative
    : (hasWindow && Boolean(window.Capacitor?.isNativePlatform?.() || window.__RIT_NATIVE_PORTAL__));
  const hostname = String(input?.hostname ?? (hasWindow ? window.location.hostname : '') ?? '');
  const pathname = String(input?.pathname ?? (hasWindow ? window.location.pathname : '') ?? '');
  const hashRaw = String(input?.hash ?? (hasWindow ? window.location.hash : '') ?? '');
  const searchRaw = String(input?.search ?? (hasWindow ? window.location.search : '') ?? '');

  const isPortalSubdomain = /^(painel|portal|admin|gestao)\./i.test(hostname);
  const cleanedPath = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  const rawPath = (native || cleanedPath === 'index.html') ? '' : cleanedPath;

  const isHashRoute = hashRaw.startsWith('#/') || hashRaw.startsWith('#');
  const rawHash = isHashRoute ? hashRaw.replace(/^#\/?/, '').toLowerCase() : '';
  const hashUsedAsRoute = Boolean(rawHash) && (
    hashRaw.startsWith('#/') ||
    native ||
    !LANDING_SECTION_ANCHORS.has(rawHash)
  );

  const sp = new URLSearchParams(searchRaw);
  const searchMode = (sp.get('mode') || '').toLowerCase();
  const searchType = (sp.get('tipo') || sp.get('type') || '').toLowerCase();

  if (rawPath === 'termos' || (hashUsedAsRoute && rawHash === 'termos')) {
    return {
      isLoginRoute: false,
      isNotFound: false,
      authMode: 'login',
      signupAccountType: 'gym',
      tab: '',
      legalDoc: 'terms'
    };
  }
  if (rawPath === 'privacidade' || (hashUsedAsRoute && rawHash === 'privacidade')) {
    return {
      isLoginRoute: false,
      isNotFound: false,
      authMode: 'login',
      signupAccountType: 'gym',
      tab: '',
      legalDoc: 'privacy'
    };
  }

  const effectiveTarget = rawPath || (hashUsedAsRoute ? rawHash : '');
  let route = effectiveTarget;
  if (route.startsWith('painel/')) {
    route = route.slice('painel/'.length);
  }
  if (route === 'branding' || route === 'configuracoes' || route === 'configuracao') {
    route = 'settings';
  }

  const isKnownTab = Boolean(route) && (SUPER_NAV_IDS.includes(route) || GYM_NAV_IDS.includes(route));
  const isKnownAuth = Boolean(effectiveTarget) && KNOWN_AUTH_ROUTES.has(effectiveTarget);
  const isNotFound = Boolean(effectiveTarget) && !isKnownTab && !isKnownAuth;

  if (isNotFound) {
    return {
      isLoginRoute: false,
      isNotFound: true,
      authMode: 'login',
      signupAccountType: searchType === 'personal' ? 'personal' : 'gym',
      tab: '',
      legalDoc: null
    };
  }

  const isSignupRoute =
    effectiveTarget === 'cadastro' ||
    effectiveTarget === 'criar-conta' ||
    effectiveTarget === 'signup' ||
    searchMode === 'signup' ||
    searchMode === 'cadastro';

  const isForgotRoute =
    effectiveTarget === 'recuperar-senha' ||
    effectiveTarget === 'esqueci-senha' ||
    searchMode === 'forgot' ||
    searchMode === 'recuperar';

  const isLoginRoute =
    native ||
    isSignupRoute ||
    isForgotRoute ||
    effectiveTarget === 'login' ||
    effectiveTarget === 'entrar' ||
    effectiveTarget === 'painel' ||
    effectiveTarget === 'setup-superadmin' ||
    isKnownTab ||
    (isPortalSubdomain && effectiveTarget !== 'site');

  return {
    isLoginRoute,
    isNotFound: false,
    authMode: isSignupRoute ? 'signup' : (isForgotRoute ? 'forgot' : 'login'),
    signupAccountType: searchType === 'personal' ? 'personal' : 'gym',
    tab: isKnownTab ? route : '',
    legalDoc: null
  };
}
