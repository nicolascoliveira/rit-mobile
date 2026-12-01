import React, { Component, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import Icon from './components/Icon.jsx';
import { Button, StatusPill, ToastHost } from './components/ui.jsx';
import PortalTour from './components/PortalTour.jsx';
import LandingView from './views/LandingView.jsx';
import AuthView from './views/AuthView.jsx';
import LegalView from './views/LegalView.jsx';
import StatusView from './views/StatusView.jsx';
import {
  InstallPortalPwaButton,
  IosInstallHintCard,
  OfflineStatusBanner
} from './components/InstallPortalPwa.jsx';
import {
  clearPortalTourProgress
} from './lib/portal-tour.js';
import { isFullSurfaceEnabled } from './lib/mvp-flags.js';
import { parsePortalRoute } from './lib/portal-route.js';
import { restorePortalSession } from './lib/portal-session.js';
import {
  portalApi,
  getStoredToken,
  setStoredToken,
  getTenantOverride,
  setTenantOverride,
  getStoredTheme,
  setStoredTheme,
  applyPortalAccent,
  getStudentAppUrl,
  buildWhatsAppUrl,
  toast
} from './lib/api.js';
import {
  isNativePortalApp,
  nativePortalHttpRequest,
  openStudentNativeApp,
  rememberPortalNativeMode,
  resolvePortalApiUrl,
  sendPortalNativeNotification
} from './lib/native.js';

const lazyWithRetry = importer => lazy(async () => {
  try {
    return await importer();
  } catch (err) {
    if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
      const key = 'rit_chunk_reloaded_at';
      const last = Number(sessionStorage.getItem(key) || 0);
      if (Date.now() - last > 15000) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
        return new Promise(() => { });
      }
    }
    throw err;
  }
});

class PortalErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.error('[PortalErrorBoundary]', error, info);
  }
  render() {
    if (this.state.hasError) {
      const msg = String(this.state.error?.message || '');
      const isChunkError =
        this.state.error?.name === 'ChunkLoadError' ||
        /Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(msg);

      const currentTheme = typeof document !== 'undefined' && document.documentElement?.dataset?.theme === 'light'
        ? 'light'
        : getStoredTheme();

      return (
        <StatusView
          kind={isChunkError ? 'chunk-update' : 'runtime-error'}
          theme={currentTheme}
          hasSession={Boolean(getStoredToken())}
          supportPhone={this.props.supportPhone || '5591985561302'}
          onRetry={() => window.location.reload()}
          onBackToPanel={isChunkError ? undefined : () => {
            this.setState({ hasError: false, error: null });
            if (isNativePortalApp()) {
              window.location.assign('./index.html#/painel');
            } else {
              window.location.assign('/painel');
            }
          }}
          onGoHome={() => {
            this.setState({ hasError: false, error: null });
            if (isNativePortalApp()) {
              window.location.assign('./index.html#/');
            } else {
              window.location.assign('/');
            }
          }}
        />
      );
    }
    return this.props.children;
  }
}

const SuperAdminPanel = lazyWithRetry(() => import('./views/SuperAdminPanel.jsx'));
const GymPanel = lazyWithRetry(() => import('./views/GymPanel.jsx'));

const SUPER_NAV = [
  { id: 'overview', label: 'Visão Executiva', icon: 'chartLine' },
  { id: 'tenants', label: 'Academias & Personais', icon: 'building', badgeKey: 'totalGyms' },
  { id: 'billing', label: 'Planos & Faturamento', icon: 'creditCard', badgeKey: 'pastDueGyms', dangerBadge: true },
  { id: 'settings', label: 'Plataforma & Auditoria', icon: 'shield' }
];

const GYM_NAV = [
  { id: 'dashboard', label: 'Visão & Anti-Evasão', icon: 'activity', badgeKey: 'atRiskCount', dangerBadge: true },
  { id: 'students', label: 'Alunos & Matrículas', icon: 'users', badgeKey: 'totalStudents' },
  { id: 'templates', label: 'Modelos de Fichas', icon: 'dumbbell' },
  { id: 'team', label: 'Equipe & Professores', icon: 'personCircle' },
  { id: 'onboarding', label: 'QR Code & Convites', icon: 'qr' },
  { id: 'billing', label: 'Minha Assinatura', icon: 'creditCard' },
  { id: 'settings', label: 'Configurações', icon: 'gear' }
];

function pushPortalRoute(path, replace = false) {
  if (typeof window === 'undefined') return;
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (isNativePortalApp()) {
    const nextHash = `#${clean}`;
    if (window.location.hash === nextHash) return;
    const base = `${window.location.pathname}${window.location.search}`;
    if (replace) window.history.replaceState(null, '', `${base}${nextHash}`);
    else window.history.pushState(null, '', `${base}${nextHash}`);
    return;
  }
  if (window.location.pathname !== clean || window.location.hash) {
    if (replace) window.history.replaceState(null, '', clean);
    else window.history.pushState(null, '', clean);
  }
}

function PortalApp() {
  const [theme, setTheme] = useState(() => setStoredTheme(getStoredTheme()));
  const [legalDoc, setLegalDoc] = useState(() => parsePortalRoute().legalDoc);
  const [isNotFound, setIsNotFound] = useState(() => parsePortalRoute().isNotFound);
  const [showLogin, setShowLogin] = useState(() => parsePortalRoute().isLoginRoute);
  const [authMode, setAuthMode] = useState(() => parsePortalRoute().authMode);
  const [signupAccountType, setSignupAccountType] = useState(() => parsePortalRoute().signupAccountType);
  const [tourSession, setTourSession] = useState(null);
  const [booting, setBooting] = useState(() => Boolean(!parsePortalRoute().legalDoc && !parsePortalRoute().isNotFound && (parsePortalRoute().isLoginRoute || getStoredToken())));
  const [bootConnectionError, setBootConnectionError] = useState(false);
  const [bootAttempt, setBootAttempt] = useState(0);
  const [bootstrap, setBootstrap] = useState(null);
  const [user, setUser] = useState(null);
  const [activeTenant, setActiveTenant] = useState(null);
  const isPortalSubdomain = typeof window !== 'undefined' && /^(painel|portal|admin|gestao)\./i.test(window.location.hostname || '');

  const [superTab, setSuperTab] = useState(() => {
    const { tab } = parsePortalRoute();
    return SUPER_NAV.some(i => i.id === tab) ? tab : 'overview';
  });
  const [gymTab, setGymTab] = useState(() => {
    const { tab } = parsePortalRoute();
    return GYM_NAV.some(i => i.id === tab) ? tab : 'dashboard';
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  const [superMetrics, setSuperMetrics] = useState({});
  const [gymKpis, setGymKpis] = useState({});

  const selectSuperTab = useCallback(tab => {
    setIsNotFound(false);
    setSuperTab(tab);
    const nextPath = tab === 'overview' ? '/painel' : `/painel/${tab}`;
    pushPortalRoute(nextPath, true);
  }, []);

  const selectGymTab = useCallback(tab => {
    setIsNotFound(false);
    setGymTab(tab);
    const nextPath = tab === 'dashboard' ? '/painel' : `/painel/${tab}`;
    pushPortalRoute(nextPath, true);
  }, []);

  const mobileOpenRef = useRef(false);
  mobileOpenRef.current = mobileOpen;

  useEffect(() => {
    if (!isNativePortalApp() || typeof window === 'undefined') return undefined;
    rememberPortalNativeMode();
    const appPlugin = window.Capacitor?.Plugins?.App;
    if (!appPlugin?.addListener) return undefined;
    let handlePromise = null;
    let disposed = false;
    try {
      handlePromise = appPlugin.addListener('backButton', () => {
        if (mobileOpenRef.current) {
          setMobileOpen(false);
          return;
        }
        openStudentNativeApp();
      });
    } catch {
      return undefined;
    }
    return () => {
      disposed = true;
      Promise.resolve(handlePromise)
        .then(h => {
          if (disposed && typeof h?.remove === 'function') h.remove();
        })
        .catch(() => { });
    };
  }, []);

  useEffect(() => {
    const syncFromUrl = () => {
      const { isLoginRoute, isNotFound: nextNotFound, authMode: nextMode, signupAccountType: nextType, tab, legalDoc: nextLegal } = parsePortalRoute();
      setIsNotFound(Boolean(nextNotFound));
      setLegalDoc(nextLegal || null);
      setShowLogin(isLoginRoute);
      setAuthMode(nextMode);
      setSignupAccountType(nextType);
      if (SUPER_NAV.some(i => i.id === tab)) setSuperTab(tab);
      if (GYM_NAV.some(i => i.id === tab)) setGymTab(tab);
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('hashchange', syncFromUrl);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('hashchange', syncFromUrl);
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isLandingVisible = !isNotFound && !bootConnectionError && !booting && !user && !showLogin && !isPortalSubdomain;
    if (isNotFound) {
      document.title = 'Página não encontrada (404) — Rit';
    } else if (bootConnectionError) {
      document.title = 'Reconectando ao servidor — Rit';
    } else {
      document.title = isLandingVisible
        ? 'Rit — Gestão de Treinos e Alunos para Academias e Personal Trainers'
        : 'Rit — Central de Gestão (Academias & Personal Trainers)';
    }
    const robotsMeta = document.querySelector('meta[name="robots"]');
    if (robotsMeta) {
      robotsMeta.setAttribute(
        'content',
        isLandingVisible
          ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
          : 'noindex, nofollow'
      );
    }
  }, [isNotFound, bootConnectionError, booting, user, showLogin, isPortalSubdomain]);

  const refreshBootstrap = useCallback(async () => {
    try {
      const res = await portalApi('/api/saas/bootstrap', { tenantId: '' });
      setBootstrap(res);
      return res;
    } catch {
      return null;
    }
  }, []);

  const retryBoot = useCallback(() => {
    setBootConnectionError(false);
    setBooting(true);
    setBootAttempt(n => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await refreshBootstrap();
      const token = getStoredToken();
      if (token) {
        const session = await restorePortalSession({
          fetchMe: () => portalApi('/api/saas/auth/me'),
          clearToken: () => setStoredToken(''),
          clearTenantOverride: () => setTenantOverride('')
        });
        if (!cancelled) {
          if (session.ok && session.data?.user) {
            const me = session.data;
            setBootConnectionError(false);
            setUser(me.user);
            if (me.user.saasRole === 'superadmin') {
              const savedOverride = getTenantOverride();
              if (savedOverride && me.tenant) {
                setActiveTenant(me.tenant);
              } else {
                setTenantOverride('');
                setActiveTenant(null);
              }
            } else {
              setActiveTenant(me.tenant || null);
              if (me.billingOnly || me.tenant?.accessBlocked) {
                setGymTab('billing');
              }
            }
          } else if (session.connectionError) {
            setBootConnectionError(true);
          } else {
            setBootConnectionError(false);
          }
        }
      }
      if (!cancelled) setBooting(false);
    })();
    return () => { cancelled = true; };
  }, [refreshBootstrap, bootAttempt]);

  const isSuperUser = user?.saasRole === 'superadmin';
  const isGymMode = Boolean(user && (!isSuperUser || activeTenant));
  const lastAtRiskNotifiedRef = useRef(0);

  useEffect(() => {
    if (!isNativePortalApp() || !isGymMode) return;
    const risk = Number(gymKpis?.atRiskCount || 0);
    if (risk <= 0 || risk === lastAtRiskNotifiedRef.current) return;
    lastAtRiskNotifiedRef.current = risk;
    sendPortalNativeNotification({
      id: 4201,
      title: 'Rit Painel · Alerta Anti-Evasão',
      body: risk === 1
        ? '1 aluno precisa de atenção para evitar evasão.'
        : `${risk} alunos estão em risco de evasão e precisam de atenção.`,
      interactive: true
    }).catch(() => { });
  }, [isGymMode, gymKpis?.atRiskCount]);

  // Sincroniza cor de destaque (Lime padrão no Super Admin, cor White-Label da academia no Painel da Academia)
  useEffect(() => {
    if (isGymMode && activeTenant?.branding?.primaryColor) {
      applyPortalAccent(activeTenant.branding.primaryColor, theme);
    } else {
      applyPortalAccent(null, theme);
    }
  }, [isGymMode, activeTenant?.branding?.primaryColor, theme]);

  useEffect(() => {
    // Desativamos a abertura automática do tour de 11 passos no 1º login:
    // o dashboard já exibe o Checklist de Ativação em 3 passos e mantém "Tour Guiado" na topbar.
    pendingNewSignupRef.current = false;
    autoTourCheckedRef.current = true;
  }, [isGymMode, isSuperUser]);

  const handleToggleTheme = () => {
    const next = setStoredTheme(theme === 'dark' ? 'light' : 'dark');
    setTheme(next);
  };

  const autoTourCheckedRef = useRef(false);
  const pendingNewSignupRef = useRef(false);

  const openAuthPortal = useCallback((mode = 'login', accountType = 'gym') => {
    const nextMode = mode === 'signup' ? 'signup' : 'login';
    const nextType = accountType === 'personal' ? 'personal' : 'gym';
    setIsNotFound(false);
    setAuthMode(nextMode);
    setSignupAccountType(nextType);
    const targetUrl = nextMode === 'signup'
      ? (nextType === 'personal' ? '/cadastro?tipo=personal' : '/cadastro')
      : '/login';
    pushPortalRoute(targetUrl, false);
    setShowLogin(true);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleAuthenticated = res => {
    if (!res?.token || !res?.user) return;
    setIsNotFound(false);
    setBootConnectionError(false);
    setStoredToken(res.token);
    setUser(res.user);
    if (res.user.saasRole === 'superadmin') {
      setTenantOverride('');
      setActiveTenant(null);
      selectSuperTab('overview');
      toast(`Bem-vindo ao Painel do Dono do Sistema, ${res.user.name}!`);
    } else {
      setTenantOverride(res.user.tenantId || '');
      setActiveTenant(res.tenant || null);
      if (res.isNewSignup) {
        clearPortalTourProgress();
        pendingNewSignupRef.current = true;
      }
      autoTourCheckedRef.current = false;
      if (res.billingOnly || res.tenant?.accessBlocked) {
        selectGymTab('billing');
        toast('Regularize sua assinatura via PIX para liberar todos os módulos da academia.');
      } else {
        selectGymTab('dashboard');
        toast(res.isNewSignup
          ? `Conta criada! Bem-vindo ao painel da ${res.tenant?.name || 'sua unidade'}!`
          : `Bem-vindo ao painel da ${res.tenant?.name || 'academia'}!`);
      }
    }
  };

  const clearSessionAndOpenLogin = useCallback(() => {
    setMobileOpen(false);
    setStoredToken('');
    setTenantOverride('');
    setUser(null);
    setActiveTenant(null);
    setTourSession(null);
    autoTourCheckedRef.current = false;
    pendingNewSignupRef.current = false;
    setAuthMode('login');
    applyPortalAccent(null, theme);
    pushPortalRoute('/login', false);
    setShowLogin(true);
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onUnauthorized = () => {
      clearSessionAndOpenLogin();
    };
    window.addEventListener('rit:unauthorized', onUnauthorized);
    return () => window.removeEventListener('rit:unauthorized', onUnauthorized);
  }, [clearSessionAndOpenLogin]);

  const handleLogout = () => {
    const tokenSnapshot = getStoredToken();
    clearSessionAndOpenLogin();
    if (tokenSnapshot && typeof fetch === 'function') {
      nativePortalHttpRequest(resolvePortalApiUrl('/api/logout'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenSnapshot}`
        },
        body: '{}'
      }).catch(() => { });
    }
    refreshBootstrap();
  };

  const handleStartImpersonation = useCallback(tenant => {
    if (!tenant?.id) return;
    setTenantOverride(tenant.id);
    setActiveTenant(tenant);
    setGymKpis({});
    selectGymTab('dashboard');
    setMobileOpen(false);
    toast(`Inspecionando painel da unidade: ${tenant.name}`);
  }, [selectGymTab]);

  const handleStopImpersonation = useCallback(() => {
    setTenantOverride('');
    setActiveTenant(null);
    setGymKpis({});
    selectSuperTab('overview');
    setMobileOpen(false);
    applyPortalAccent(null, theme);
  }, [theme, selectSuperTab]);

  const handleTenantUpdated = useCallback(updatedTenant => {
    setActiveTenant(prev => {
      // Se não há tenant ativo (ex: Super Admin clicou em Voltar ao Painel SaaS), ignora resposta tardia
      if (!prev) return null;
      if (updatedTenant?.id && prev.id && updatedTenant.id !== prev.id) return prev;
      return updatedTenant;
    });
  }, []);

  const handleSuperDataChanged = useCallback(ov => {
    setSuperMetrics(ov?.metrics || {});
    if (ov?.platform) {
      setBootstrap(prev => (prev ? { ...prev, platform: ov.platform } : prev));
    }
  }, []);

  const openLegalRoute = useCallback(doc => {
    const nextDoc = doc === 'privacy' ? 'privacy' : 'terms';
    setIsNotFound(false);
    setLegalDoc(nextDoc);
    pushPortalRoute(nextDoc === 'privacy' ? '/privacidade' : '/termos', false);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  if (legalDoc) {
    return (
      <>
        <LegalView
          doc={legalDoc}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onSwitchDoc={nextDoc => openLegalRoute(nextDoc)}
          onBack={() => {
            setLegalDoc(null);
            if (typeof window !== 'undefined' && window.history.length > 1) {
              window.history.back();
            } else {
              pushPortalRoute('/', true);
            }
          }}
        />
        <ToastHost />
      </>
    );
  }

  if (isNotFound) {
    const hasPortalSession = Boolean(user || getStoredToken());
    return (
      <>
        <StatusView
          kind="404"
          theme={theme}
          hasSession={hasPortalSession}
          platform={bootstrap?.platform || null}
          supportPhone={bootstrap?.platform?.supportPhone || '5591985561302'}
          onBackToPanel={() => {
            setIsNotFound(false);
            pushPortalRoute('/painel', false);
            if (!user) setShowLogin(true);
          }}
          onGoHome={() => {
            setIsNotFound(false);
            if (isNativePortalApp()) {
              openStudentNativeApp();
              return;
            }
            if (isPortalSubdomain && typeof window !== 'undefined') {
              const rootHost = window.location.hostname.replace(/^(painel|portal|admin|gestao)\./i, '');
              window.location.href = `${window.location.protocol}//${rootHost}/`;
              return;
            }
            setShowLogin(false);
            pushPortalRoute('/', false);
          }}
        />
        <ToastHost />
      </>
    );
  }

  if (booting) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="muted" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img
            src={theme === 'light' ? '/rit-logo-light.png' : '/rit-logo.png'}
            alt="Rit"
            style={{ height: 28, width: 'auto' }}
          />
          <span>Inicializando plataforma Rit...</span>
        </div>
        <ToastHost />
      </div>
    );
  }

  if (bootConnectionError && !user) {
    return (
      <>
        <StatusView
          kind="connection-error"
          theme={theme}
          hasSession={Boolean(getStoredToken())}
          platform={bootstrap?.platform || null}
          supportPhone={bootstrap?.platform?.supportPhone || '5591985561302'}
          onRetry={retryBoot}
          onGoHome={() => {
            setBootConnectionError(false);
            setIsNotFound(false);
            setShowLogin(false);
            pushPortalRoute('/', false);
          }}
        />
        <ToastHost />
      </>
    );
  }

  if (!user) {
    if (!showLogin) {
      return (
        <>
          <LandingView
            platform={bootstrap?.platform}
            onOpenLegal={openLegalRoute}
            onOpenLogin={() => openAuthPortal('login', 'gym')}
            onOpenSignup={({ accountType = 'gym' } = {}) => openAuthPortal('signup', accountType)}
          />
          <ToastHost />
        </>
      );
    }
    return (
      <>
        <AuthView
          bootstrap={bootstrap}
          onOpenLegal={openLegalRoute}
          onAuthenticated={handleAuthenticated}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onRefreshBootstrap={refreshBootstrap}
          initialMode={authMode}
          initialAccountType={signupAccountType}
          onBackToLanding={() => {
            if (isNativePortalApp()) {
              openStudentNativeApp();
              return;
            }
            if (isPortalSubdomain && typeof window !== 'undefined') {
              const rootHost = window.location.hostname.replace(/^(painel|portal|admin|gestao)\./i, '');
              window.location.href = `${window.location.protocol}//${rootHost}`;
              return;
            }
            window.history.pushState(null, '', '/');
            setShowLogin(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
        <ToastHost />
      </>
    );
  }

  const isPersonalTenant = isGymMode && (activeTenant?.accountType === 'personal' || String(activeTenant?.planId || '').startsWith('personal'));
  const maxTrainers = Number(activeTenant?.limits?.maxTrainers ?? (isPersonalTenant ? 1 : 99));
  const hideTeamTab = !isFullSurfaceEnabled() && maxTrainers === 1;
  const isTenantBillingLocked = Boolean(
    isGymMode &&
    !isSuperUser &&
    (activeTenant?.accessBlocked ||
      activeTenant?.status === 'past_due' ||
      (activeTenant?.status === 'trial' &&
        activeTenant?.trialEndsAt &&
        Date.parse(activeTenant.trialEndsAt) <= Date.now()))
  );
  const navItems = isGymMode
    ? GYM_NAV
        .filter(item => !(hideTeamTab && item.id === 'team'))
        .map(item =>
          isPersonalTenant && item.id === 'team'
            ? { ...item, label: 'Perfil & Equipe' }
            : isPersonalTenant && item.id === 'students'
              ? { ...item, label: 'Alunos & Consultoria' }
              : item
        )
    : SUPER_NAV;
  const effectiveGymTab = hideTeamTab && gymTab === 'team' ? 'dashboard' : gymTab;
  const currentTab = isGymMode ? effectiveGymTab : superTab;
  const badgeSource = isGymMode ? gymKpis : superMetrics;

  const sidebarTitle = isGymMode
    ? (activeTenant?.branding?.gymName || activeTenant?.name || (isPersonalTenant ? 'Painel do Personal' : 'Painel da Academia'))
    : (bootstrap?.platform?.name || 'Rit Cloud');

  const sidebarSub = isGymMode
    ? `${isPersonalTenant ? 'Personal Trainer' : 'Painel da Academia'} · Plano ${activeTenant?.planName || (isPersonalTenant ? 'Personal' : 'Pro')}`
    : 'Painel Dono do Sistema (Rit)';

  const roleLabel = isSuperUser
    ? 'Dono do Sistema · Rit'
    : isPersonalTenant
      ? 'Personal Trainer Titular'
      : user.saasRole === 'gym_owner'
        ? 'Proprietário da Academia'
        : user.saasRole === 'gym_manager'
          ? 'Coordenador'
          : 'Professor';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Barra de Inspeção (visível EXCLUSIVAMENTE para o Super Admin quando inspeciona uma academia) */}
      {isSuperUser && activeTenant && (
        <div className="b2b-impersonate-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Icon name="eye" size={17} />
            <span>
              Modo Inspeção (visível só para você): visualizando <b>{activeTenant.name}</b> (<code>{activeTenant.id}</code>)
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {isNativePortalApp() ? (
              <button
                type="button"
                onClick={() => openStudentNativeApp(activeTenant.id)}
                className="btn ghost sm"
                style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.35)' }}
              >
                <Icon name="phoneScreen" size={14} />
                <span>App Aluno</span>
              </button>
            ) : (
              <a
                href={getStudentAppUrl(activeTenant.id)}
                target="_blank"
                rel="noreferrer"
                className="btn ghost sm"
                style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.35)' }}
              >
                <Icon name="phoneScreen" size={14} />
                <span>App Aluno</span>
              </a>
            )}
            <Button
              variant="plain"
              size="sm"
              icon="arrowLeft"
              onClick={handleStopImpersonation}
              style={{ background: '#ffffff', color: '#000000', fontWeight: 700 }}
            >
              Voltar à Central Rit
            </Button>
          </div>
        </div>
      )}

      <div className="portal-layout" style={{ flex: 1 }}>
        {/* Backdrop Mobile */}
        {mobileOpen && (
          <div
            onClick={() => setMobileOpen(false)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 110 }}
          />
        )}

        {/* Sidebar Lateral Nativa */}
        <aside className={'portal-sidebar' + (mobileOpen ? ' open' : '')}>
          <div className="portal-sidebar-logo">
            {!isGymMode ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <img
                  src={theme === 'light' ? '/rit-logo-light.png' : '/rit-logo.png'}
                  alt="Rit"
                  style={{ height: 30, width: 'auto', objectFit: 'contain', alignSelf: 'flex-start' }}
                />
                <div className="portal-logo-sub">{sidebarSub}</div>
              </div>
            ) : (
              <>
                <div className="portal-logo-icon" style={{ overflow: 'hidden' }}>
                  {activeTenant?.branding?.logoUrl && !activeTenant.branding.logoUrl.startsWith('blob:') ? (
                    <img
                      src={activeTenant.branding.logoUrl}
                      alt=""
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <Icon name="dumbbell" size={20} />
                  )}
                </div>
                <div className="portal-logo-meta">
                  <div className="portal-logo-title">{sidebarTitle}</div>
                  <div className="portal-logo-sub">{sidebarSub}</div>
                </div>
              </>
            )}
          </div>

          <div className="portal-nav-group-lbl">
            {isGymMode ? (isPersonalTenant ? 'Gestão da Consultoria' : 'Gestão da Academia') : 'Administração Rit'}
          </div>

          <nav className="portal-nav">
            {navItems.map(item => {
              const rawBadge = item.badgeKey ? badgeSource?.[item.badgeKey] : null;
              const showBadge = rawBadge !== null && rawBadge !== undefined && Number(rawBadge) > 0;
              return (
                <button
                  type="button"
                  key={item.id}
                  className={'portal-nav-btn' + (currentTab === item.id ? ' active' : '')}
                  onClick={() => {
                    if (isGymMode) {
                      if (isTenantBillingLocked && item.id !== 'billing') {
                        selectGymTab('billing');
                        toast('Assinatura vencida ou degustação encerrada. Regularize via PIX para liberar este módulo.');
                      } else {
                        selectGymTab(item.id);
                      }
                    } else {
                      selectSuperTab(item.id);
                    }
                    setMobileOpen(false);
                  }}
                >
                  <Icon name={item.icon} size={19} />
                  <span>{item.label}</span>
                  {showBadge && (
                    <span className={'portal-nav-badge num' + (item.dangerBadge ? ' danger' : '')}>
                      {rawBadge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="portal-sidebar-foot">
            <InstallPortalPwaButton sidebarMode label="Instalar App / Painel" />

            {isGymMode && activeTenant?.id && (
              isNativePortalApp() ? (
                <button
                  type="button"
                  onClick={() => openStudentNativeApp(activeTenant.id)}
                  className="portal-nav-btn"
                >
                  <Icon name="phoneScreen" size={18} />
                  <span>Aplicativo do Aluno</span>
                  <Icon name="chevronRight" size={14} style={{ marginLeft: 'auto', opacity: 0.6 }} />
                </button>
              ) : (
                <a
                  href={getStudentAppUrl(activeTenant.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="portal-nav-btn"
                  style={{ textDecoration: 'none' }}
                >
                  <Icon name="phoneScreen" size={18} />
                  <span>Aplicativo do Aluno</span>
                  <Icon name="externalLink" size={14} style={{ marginLeft: 'auto', opacity: 0.6 }} />
                </a>
              )
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 8px 2px' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user.name}
                </div>
                <div className="muted small" style={{ fontSize: 14 }}>{roleLabel}</div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="b2b-icon-btn"
                  onClick={handleToggleTheme}
                  title={theme === 'dark' ? 'Tema Claro' : 'Tema Escuro'}
                >
                  <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
                </button>
                <button
                  type="button"
                  className="b2b-icon-btn"
                  onClick={handleLogout}
                  title="Sair da conta"
                  style={{ color: 'var(--red)' }}
                >
                  <Icon name="signOut" size={16} />
                </button>
              </div>
            </div>
            <div className="muted rit-footer-legal" style={{ fontSize: 12, padding: '2px 8px 0', opacity: 0.7 }}>
              Rit · Desenvolvido por Nicolas Oliveira
            </div>
          </div>
        </aside>

        {/* Área Principal */}
        <div className="portal-content">
          <header className="portal-topbar">
            <div className="portal-topbar-l">
              <button
                type="button"
                className="portal-mobile-btn"
                onClick={() => setMobileOpen(v => !v)}
                aria-label="Abrir menu"
              >
                <Icon name="menu" size={20} />
              </button>
              <StatusPill tone="ok" icon={isGymMode ? 'dumbbell' : 'crown'} className="portal-topbar-pill">
                {isGymMode ? (isPersonalTenant ? 'Painel do Personal' : 'Painel da Academia') : 'Administração Rit'}
              </StatusPill>
              {(() => {
                const activeNav = navItems.find(i => i.id === currentTab);
                if (!activeNav) return null;
                return (
                  <div className="portal-topbar-crumb">
                    <Icon name="chevronRight" size={14} className="muted" />
                    <Icon name={activeNav.icon} size={15} style={{ color: 'var(--acc-ink)' }} />
                    <span>{activeNav.label}</span>
                  </div>
                );
              })()}
            </div>

            <div className="portal-topbar-r">
              <InstallPortalPwaButton variant="tinted" label="Instalar Painel" />
              {isGymMode && activeTenant?.id && (
                isNativePortalApp() ? (
                  <button
                    type="button"
                    onClick={() => openStudentNativeApp(activeTenant.id)}
                    className="btn ghost sm portal-topbar-app-link"
                    title="Abrir Aplicativo do Aluno"
                  >
                    <Icon name="phoneScreen" size={15} />
                    <span>App do Aluno</span>
                  </button>
                ) : (
                  <a
                    href={getStudentAppUrl(activeTenant.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="btn ghost sm portal-topbar-app-link"
                    title="Abrir Aplicativo do Aluno"
                  >
                    <Icon name="phoneScreen" size={15} />
                    <span>App do Aluno</span>
                  </a>
                )
              )}
              {isGymMode && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon="info"
                  onClick={() => window.dispatchEvent(new CustomEvent('rit:open-support'))}
                  title="Ajuda rápida e suporte via WhatsApp"
                  style={{ fontSize: 14 }}
                >
                  Ajuda / Suporte
                </Button>
              )}
              {isGymMode && !isTenantBillingLocked && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon="sparkles"
                  data-tour="topbar-tour-btn"
                  onClick={() => setTourSession({ kind: 'hub' })}
                  title="Abrir Tour Guiado e Tutoriais do Painel"
                  style={{ fontSize: 14 }}
                >
                  Tour Guiado
                </Button>
              )}
              <button
                type="button"
                className="b2b-icon-btn"
                onClick={handleToggleTheme}
                title={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              >
                <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
              </button>
              <Button variant="ghost" size="sm" icon="signOut" className="portal-topbar-logout" onClick={handleLogout} title="Sair da conta" aria-label="Sair da conta">
                Sair
              </Button>
            </div>
          </header>

          <OfflineStatusBanner />

          <main className="portal-main">
            <IosInstallHintCard />
            <Suspense fallback={<div className="muted" style={{ padding: 32 }}>Carregando painel...</div>}>
              {isGymMode ? (
                <GymPanel
                  key={activeTenant?.id || user?.tenantId || 'default'}
                  activeTab={isTenantBillingLocked ? 'billing' : effectiveGymTab}
                  onChangeTab={selectGymTab}
                  user={user}
                  tenantSlug={activeTenant?.id || user?.tenantId || 'default'}
                  onTenantUpdated={handleTenantUpdated}
                  onStatsLoaded={setGymKpis}
                  demoAllowed={Boolean(bootstrap?.demoAllowed)}
                  billingLocked={isTenantBillingLocked}
                  platform={bootstrap?.platform || null}
                />
              ) : (
                <SuperAdminPanel
                  activeTab={superTab}
                  onChangeTab={selectSuperTab}
                  onImpersonate={handleStartImpersonation}
                  onDataChanged={handleSuperDataChanged}
                />
              )}
            </Suspense>
          </main>
        </div>
      </div>

      {isGymMode && !isTenantBillingLocked && (
        <PortalTour
          session={tourSession}
          onSetSession={setTourSession}
          onClose={() => setTourSession(null)}
          currentTab={gymTab}
          onSelectTab={selectGymTab}
          isPersonal={isPersonalTenant}
        />
      )}

      <ToastHost />
    </div>
  );
}

export default function App() {
  return (
    <PortalErrorBoundary>
      <PortalApp />
    </PortalErrorBoundary>
  );
}
