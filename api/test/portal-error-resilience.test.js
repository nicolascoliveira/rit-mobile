import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePortalRoute } from '../../portal/src/lib/portal-route.js';
import { restorePortalSession } from '../../portal/src/lib/portal-session.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORTAL_PUBLIC = path.join(ROOT_DIR, 'portal', 'public');

test('parsePortalRoute identifica isNotFound=true em rotas inválidas e false em rotas conhecidas', () => {
  const invalidCases = [
    { hostname: 'treinerit.com.br', pathname: '/rota-inexistente', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/painel/aba-falsa', hash: '', search: '' },
    { hostname: 'painel.treinerit.com.br', pathname: '/rota-inexistente', hash: '', search: '' },
    { hostname: 'painel.treinerit.com.br', pathname: '/painel/aba-falsa', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/', hash: '#/rota-inexistente', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/', hash: '#/painel/aba-falsa', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/index.html', hash: '#/nao-existe', search: '', isNative: true }
  ];

  for (const input of invalidCases) {
    const parsed = parsePortalRoute(input);
    assert.equal(parsed.isNotFound, true, `Esperava 404 para ${JSON.stringify(input)}`);
    assert.equal(parsed.isLoginRoute, false, `404 não deve abrir tela de login para ${JSON.stringify(input)}`);
  }

  const validCases = [
    { hostname: 'treinerit.com.br', pathname: '/', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/site', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/termos', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/privacidade', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/login', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/entrar', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/cadastro', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/criar-conta', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/signup', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/recuperar-senha', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/esqueci-senha', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/painel', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/setup-superadmin', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/branding', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/configuracoes', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/configuracao', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/painel/billing', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/billing', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/dashboard', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/overview', hash: '', search: '' },
    { hostname: 'painel.treinerit.com.br', pathname: '/', hash: '', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/', hash: '#faq', search: '' },
    { hostname: 'treinerit.com.br', pathname: '/', hash: '#planos', search: '' }
  ];

  for (const input of validCases) {
    const parsed = parsePortalRoute(input);
    assert.equal(parsed.isNotFound, false, `Não esperava 404 para ${JSON.stringify(input)}`);
  }

  assert.equal(parsePortalRoute({ hostname: 'treinerit.com.br', pathname: '/termos' }).legalDoc, 'terms');
  assert.equal(parsePortalRoute({ hostname: 'treinerit.com.br', pathname: '/privacidade' }).legalDoc, 'privacy');
  assert.equal(parsePortalRoute({ hostname: 'treinerit.com.br', pathname: '/painel/billing' }).tab, 'billing');
  assert.equal(parsePortalRoute({ hostname: 'treinerit.com.br', pathname: '/branding' }).tab, 'settings');
});

test('restorePortalSession preserva token em erro 502/503/rede e só limpa sessão em 401/403', async () => {
  for (const status of [502, 503, 0]) {
    let clearedToken = false;
    let clearedOverride = false;
    const res = await restorePortalSession({
      fetchMe: async () => {
        if (status === 0) throw new TypeError('Failed to fetch');
        const err = new Error(`HTTP ${status}`);
        err.status = status;
        throw err;
      },
      clearToken: () => { clearedToken = true; },
      clearTenantOverride: () => { clearedOverride = true; }
    });
    assert.equal(res.ok, false);
    assert.equal(res.clearedSession, false);
    assert.equal(res.connectionError, true);
    assert.equal(clearedToken, false, `Token não deve ser apagado no erro ${status}`);
    assert.equal(clearedOverride, false, `Tenant override não deve ser apagado no erro ${status}`);
  }

  for (const status of [401, 403]) {
    let clearedToken = false;
    let clearedOverride = false;
    const res = await restorePortalSession({
      fetchMe: async () => {
        const err = new Error(`HTTP ${status}`);
        err.status = status;
        throw err;
      },
      clearToken: () => { clearedToken = true; },
      clearTenantOverride: () => { clearedOverride = true; }
    });
    assert.equal(res.ok, false);
    assert.equal(res.clearedSession, true);
    assert.equal(res.connectionError, false);
    assert.equal(clearedToken, true, `Token deve ser limpo em HTTP ${status}`);
    assert.equal(clearedOverride, true, `Tenant override deve ser limpo em HTTP ${status}`);
  }
});

test('offline.html respeita CSP sem script inline e sw.js inclui /offline.js no precache', () => {
  const offlineHtml = fs.readFileSync(path.join(PORTAL_PUBLIC, 'offline.html'), 'utf8');
  const offlineJs = fs.readFileSync(path.join(PORTAL_PUBLIC, 'offline.js'), 'utf8');
  const swJs = fs.readFileSync(path.join(PORTAL_PUBLIC, 'sw.js'), 'utf8');

  assert.doesNotMatch(offlineHtml, /<script(?![^>]*\bsrc=)[^>]*>/i, 'offline.html não pode conter script inline');
  assert.match(offlineHtml, /<script\s+src="\/offline\.js"\s+defer><\/script>/i);
  assert.ok(offlineJs.includes("addEventListener('online'"));
  assert.ok(swJs.includes("'/offline.js'"));
});
