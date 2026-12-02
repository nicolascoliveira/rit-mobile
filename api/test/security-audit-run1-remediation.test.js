/**
 * Regressão dos achados da Auditoria de Segurança RIT (run-1).
 * Cobre invariantes de Auth/OTP, anti-enumeração, revogação de pareamento,
 * ciclo de vida de tenant (suspended/soft_locked), integridade de PUT /api/data,
 * trava de WhatsApp test/engagement, idempotência sem senha em texto claro,
 * escopo superadmin e SSRF do Coach IA, assetlinks.json e watch-zepp.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getSqliteInstance } from '../sqlite.js';
import { cleanServer } from '../../watch-zepp/lib/relay-client.js';
import { fetchFor } from '../coach/node-fetch.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API_DIR = path.resolve(__dirname, '..');

function waitForPort(child, getLog) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Server start timeout:\n${getLog()}`)), 20000);
    const onData = chunk => {
      const m = String(chunk).match(/on :(\d+)/);
      if (m) {
        clearTimeout(timer);
        child.stdout.off('data', onData);
        child.stderr.off('data', onData);
        resolve(Number(m[1]));
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', code => {
      clearTimeout(timer);
      reject(new Error(`Server exited early (${code}):\n${getLog()}`));
    });
  });
}

test('Auditoria run-1: regressão end-to-end dos controles endurecidos na API', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rit-sec-run1-'));
  const origin = 'https://app.treinerit.com.br';
  const setupToken = 'setup-token-audit-run1';

  // Mock Evolution API para validar travas de WhatsApp
  const evoSent = [];
  const evoSrv = http.createServer((req, res) => {
    let raw = '';
    req.on('data', d => { raw += d; });
    req.on('end', () => {
      evoSent.push({ url: req.url, body: raw });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ key: { id: 'mock-msg-1' } }));
    });
  });
  await new Promise(r => evoSrv.listen(0, '127.0.0.1', r));
  const evoPort = evoSrv.address().port;

  let log = '';
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PORT: '0',
      DATA_DIR: dataDir,
      ORIGIN: origin,
      PORTAL_URL: 'https://painel.treinerit.com.br',
      RP_ID: 'app.treinerit.com.br',
      PASSWORD_LOGIN: '1',
      TRUST_PROXY: '1',
      NODE_ENV: 'development',
      ALLOW_DEV_OTP_ECHO: '1',
      SAAS_DEMO: '0',
      SAAS_AUTO_SEED: '0',
      SETUP_ADMIN_TOKEN: setupToken,
      EVOLUTION_API_URL: `http://127.0.0.1:${evoPort}`,
      EVOLUTION_API_KEY: 'evo-mock-key',
      ANDROID_APP_SHA256_CERT_FINGERPRINTS: ''
    }
  });
  child.stdout.on('data', d => { log += d; });
  child.stderr.on('data', d => { log += d; });

  t.after(() => {
    try { child.kill(); } catch { /* ignore */ }
    try { evoSrv.close(); } catch { /* ignore */ }
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  const port = await waitForPort(child, () => log);
  const base = `http://127.0.0.1:${port}`;
  let ipSeq = 20;

  const req = async (method, urlPath, { body, token, cookie, headers = {} } = {}) => {
    const r = await fetch(`${base}${urlPath}`, {
      method,
      headers: {
        'X-Forwarded-For': `198.51.100.${++ipSeq}`,
        'X-Forwarded-Proto': 'https',
        Origin: origin,
        'Sec-Fetch-Site': 'same-origin',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = text; }
    const setCookie = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
    const cookieVal = setCookie.map(c => c.split(';')[0]).filter(Boolean).join('; ');
    return { status: r.status, body: data, cookie: cookieVal, headers: r.headers };
  };

  // 1. assetlinks.json não expõe mais impressão digital pública de debug.keystore
  const assetLinks = await req('GET', '/.well-known/assetlinks.json');
  assert.equal(assetLinks.status, 200);
  assert.deepEqual(assetLinks.body, [], 'assetlinks.json deve retornar [] sem ANDROID_APP_SHA256_CERT_FINGERPRINTS');

  // 2. Setup superadmin + criação de tenant com Idempotency-Key sem persistir initialOwnerPassword no SQLite
  const setup = await req('POST', '/api/saas/auth/setup-admin', {
    headers: { 'X-Setup-Token': setupToken },
    body: { name: 'Super Audit', email: 'super@audit.test', password: 'SuperAuditPassword!2026' }
  });
  assert.equal(setup.status, 200, JSON.stringify(setup.body));
  const superToken = setup.body.token;

  const idemKey = '11111111-2222-4333-8444-555555555555';
  const createdTenant = await req('POST', '/api/saas/admin/tenants', {
    token: superToken,
    headers: { 'Idempotency-Key': idemKey },
    body: { id: 'gym-audit', name: 'Academia Audit', ownerEmail: 'dono@audit.test', planId: 'starter' }
  });
  assert.equal(createdTenant.status, 201, JSON.stringify(createdTenant.body));
  assert.ok(createdTenant.body.initialOwnerPassword, 'Resposta imediata pode exibir senha inicial uma única vez');

  const sqlDb = getSqliteInstance(dataDir);
  const idemRow = sqlDb.db.prepare('SELECT response_body FROM api_idempotency_keys').get();
  assert.ok(idemRow && idemRow.response_body, 'Registro de idempotência deve existir');
  assert.equal(idemRow.response_body.includes('initialOwnerPassword'), false, 'initialOwnerPassword nunca deve ser persistido em api_idempotency_keys');

  // 3. Conta trial recém-criada NÃO pode usar POST /api/gym/whatsapp/test via gateway central nem enviar a número arbitrário
  const trialReg = await req('POST', '/api/saas/auth/register', {
    body: {
      gymName: 'Trial Spam Gym',
      ownerName: 'Dono Trial',
      email: 'trial@audit.test',
      phone: '11988887777',
      password: 'TrialPassword!2026',
      accountType: 'personal',
      planId: 'personal',
      termsAccepted: true
    }
  });
  assert.equal(trialReg.status, 201, JSON.stringify(trialReg.body));
  const trialToken = trialReg.body.token;

  const waForeign = await req('POST', '/api/gym/whatsapp/test', {
    token: trialToken,
    body: { phone: '21999990000' }
  });
  assert.equal(waForeign.status, 403);
  assert.equal(waForeign.body.code, 'recipient-not-enrolled');

  const waTrialOwn = await req('POST', '/api/gym/whatsapp/test', {
    token: trialToken,
    body: { phone: '11988887777' }
  });
  assert.equal(waTrialOwn.status, 403);
  assert.equal(waTrialOwn.body.code, 'trial-whatsapp-restricted');
  assert.equal(evoSent.length, 0, 'Nenhuma mensagem deve ser enviada ao gateway Evolution');

  // 4. POST /api/gym/coach/suggest respeita features.aiCoach === false (plano personal)
  const coachDenied = await req('POST', '/api/gym/coach/suggest', {
    token: trialToken,
    body: { objective: 'hipertrofia', daysPerWeek: 3 }
  });
  assert.equal(coachDenied.status, 403);
  assert.equal(coachDenied.body.code, 'ai-coach-disabled');

  // 5. Aluno cadastrado com OTP verificado NÃO consegue burlar OTP omitindo requireEmailOtp em novo dispositivo
  const loginOwner = await req('POST', '/api/saas/auth/login', {
    body: { email: 'dono@audit.test', password: createdTenant.body.initialOwnerPassword }
  });
  assert.equal(loginOwner.status, 200);
  const ownerToken = loginOwner.body.token;

  const invRes = await req('POST', '/api/gym/invites', { token: ownerToken, body: {} });
  assert.equal(invRes.status, 201);
  const invCode = invRes.body.invite.code;

  const otpRegSend = await req('POST', '/api/auth/verification/send', {
    body: { purpose: 'register', email: 'aluno@audit.test', name: 'Aluno Audit', password: 'AlunoPassword!2026', code: invCode, channel: 'email' }
  });
  assert.equal(otpRegSend.status, 200, JSON.stringify(otpRegSend.body));

  const regStu = await req('POST', '/api/register/password?tenant=gym-audit', {
    body: {
      name: 'Aluno Audit',
      email: 'aluno@audit.test',
      password: 'AlunoPassword!2026',
      code: invCode,
      challengeId: otpRegSend.body.challengeId,
      otpCode: otpRegSend.body.devOtpCode,
      deviceId: 'dev-1',
      requireEmailOtp: true,
      termsAccepted: true
    }
  });
  assert.equal(regStu.status, 200, JSON.stringify(regStu.body));
  const stuCookie = regStu.cookie;
  const stuId = regStu.body.user.id;

  // Tentativa de login em novo dispositivo OMITINDO requireEmailOtp deve exigir OTP (sem bypass!)
  const bypassLogin = await req('POST', '/api/login/password?tenant=gym-audit', {
    body: { name: 'aluno@audit.test', password: 'AlunoPassword!2026', deviceId: 'dev-atacante' }
  });
  assert.equal(bypassLogin.status, 200);
  assert.equal(bypassLogin.body.verificationRequired, true, 'Conta com emailVerified=true deve exigir OTP mesmo omitindo requireEmailOtp');
  assert.equal(bypassLogin.body.trustedDeviceToken, undefined);

  // 6. Reutilizar challengeId em POST /api/auth/verification/send (purpose='login') não burla cota 5/10min
  let currentCid = bypassLogin.body.challengeId;
  for (let i = 0; i < 4; i++) {
    const resend = await req('POST', '/api/auth/verification/send', {
      body: { purpose: 'login', email: 'aluno@audit.test', challengeId: currentCid, channel: 'email' }
    });
    assert.equal(resend.status, 200, `Reenvio ${i + 1} deveria passar`);
    assert.notEqual(resend.body.challengeId, currentCid, 'Reenvio deve emitir novo challengeId');
    currentCid = resend.body.challengeId;
  }
  const quotaExceeded = await req('POST', '/api/auth/verification/send', {
    body: { purpose: 'login', email: 'aluno@audit.test', challengeId: currentCid, channel: 'email' }
  });
  assert.equal(quotaExceeded.status, 429);
  assert.equal(quotaExceeded.body.code, 'otp-rate-limited');

  // 7. Reset não autenticado retorna resposta uniforme sem vazar existência ou telefone mascarado
  const resetUnknown = await req('POST', '/api/auth/verification/send', {
    body: { purpose: 'reset', email: 'naoexiste@audit.test', channel: 'email' }
  });
  assert.equal(resetUnknown.status, 200);
  assert.equal(resetUnknown.body.maskedPhone, null);
  assert.equal(resetUnknown.body.hasPhone, false);
  assert.equal(resetUnknown.body.devOtpCode, undefined);

  // 8. Aluno com estado vazio não consegue forjar assessments, videoReviews, routineArchive, prescriptionNotice nem prescribedBy via PUT /api/data
  const forgePut = await req('PUT', '/api/data', {
    cookie: stuCookie,
    body: {
      state: {
        routines: [{ id: 'r1', name: 'Forjada', days: [], prescribedBy: { id: 'prof-falso', name: 'Prof Falso' } }],
        workouts: [],
        assessments: [{ id: 'a1', weightKg: 70 }],
        videoReviews: { fake: { status: 'approved' } },
        routineArchive: [{ id: 'old1', name: 'Arquivada' }],
        prescriptionNotice: { id: 'n1', message: 'Aviso falso' }
      }
    }
  });
  assert.equal(forgePut.status, 200, JSON.stringify(forgePut.body));
  const afterForge = await req('GET', '/api/data', { cookie: stuCookie });
  assert.equal(afterForge.status, 200);
  assert.equal(afterForge.body.state.assessments, undefined);
  assert.equal(afterForge.body.state.videoReviews, undefined);
  assert.equal(afterForge.body.state.routineArchive, undefined);
  assert.equal(afterForge.body.state.prescriptionNotice, undefined);
  assert.equal(afterForge.body.state.routines[0].prescribedBy, undefined);

  // 9. Redefinição de senha pelo professor revoga código de pareamento pendente
  const pairCreate = await req('POST', '/api/pair/create', {
    cookie: stuCookie,
    body: { current: 'AlunoPassword!2026' }
  });
  assert.equal(pairCreate.status, 200, JSON.stringify(pairCreate.body));
  const pairCode = pairCreate.body.code;

  const pwResetByGym = await req('POST', '/api/gym/students/password', {
    token: ownerToken,
    body: { id: stuId, password: 'NovaSenhaAluno!2026' }
  });
  assert.equal(pwResetByGym.status, 200, JSON.stringify(pwResetByGym.body));

  const pairRedeemAfterReset = await req('POST', '/api/pair/redeem', {
    body: { code: pairCode }
  });
  assert.equal(pairRedeemAfterReset.status, 400);
  assert.equal(pairRedeemAfterReset.body.code, 'pair-invalid');

  // 10. Admin escopado a tenant não pode acessar /api/admin/coach (usando um 2º aluno cujo limite OTP não foi esgotado no passo 6)
  const invRes2 = await req('POST', '/api/gym/invites', { token: ownerToken, body: {} });
  assert.equal(invRes2.status, 201);
  const regStu2 = await req('POST', '/api/register/password?tenant=gym-audit', {
    body: {
      name: 'Aluno Admin Tenant',
      password: 'AlunoAdminPassword!2026',
      code: invRes2.body.invite.code,
      termsAccepted: true
    }
  });
  assert.equal(regStu2.status, 200, JSON.stringify(regStu2.body));
  const stu2Id = regStu2.body.user.id;
  const stu2Cookie = regStu2.cookie;

  const promoteTenantAdmin = await req('POST', '/api/admin/user/role', {
    token: superToken,
    body: { id: stu2Id, admin: true }
  });
  assert.equal(promoteTenantAdmin.status, 200);
  const tenantAdminCoach = await req('GET', '/api/admin/coach', { cookie: stu2Cookie });
  assert.equal(tenantAdminCoach.status, 403, 'Admin restrito a tenant deve receber 403 em /api/admin/coach');

  // 11. Watch relay rejeita tenant suspenso
  const watchPair = await req('POST', '/api/watch/pair', { cookie: stu2Cookie });
  assert.equal(watchPair.status, 200);
  const watchRedeem = await req('POST', '/api/watch/redeem', { body: { code: watchPair.body.code, name: 'Amazfit' } });
  assert.equal(watchRedeem.status, 200);
  const watchToken = watchRedeem.body.token;

  const suspRes = await req('POST', '/api/saas/admin/tenants/status', {
    token: superToken,
    body: { id: 'gym-audit', status: 'suspended' }
  });
  assert.equal(suspRes.status, 200);

  const watchBoxAfterSusp = await req('GET', '/api/watch/box', {
    headers: { Authorization: `Bearer ${watchToken}` }
  });
  assert.equal(watchBoxAfterSusp.status, 401, 'Watch token de tenant suspenso deve ser rejeitado');
});

test('Auditoria run-1: SSRF guard no Coach fetchFor e HTTPS obrigatório no watch-zepp', async () => {
  // watch-zepp exige HTTPS para hosts remotos
  assert.equal(cleanServer('http://evil.example.com'), '');
  assert.equal(cleanServer('https://app.treinerit.com.br/'), 'https://app.treinerit.com.br');
  assert.equal(cleanServer('http://localhost:3000/'), 'http://localhost:3000');

  // Coach fetchFor bloqueia loopback/metadata em modo estrito e bloqueia redirects 302
  const prevStrict = process.env.COACH_STRICT_SSRF;
  process.env.COACH_STRICT_SSRF = '1';
  try {
    await assert.rejects(
      fetchFor(5000)('http://127.0.0.1:8080/v1/models'),
      e => e.code === 'ERR_SSRF_BLOCKED'
    );
    await assert.rejects(
      fetchFor(5000)('http://169.254.169.254/latest/meta-data/'),
      e => e.code === 'ERR_SSRF_BLOCKED'
    );
  } finally {
    if (prevStrict === undefined) delete process.env.COACH_STRICT_SSRF;
    else process.env.COACH_STRICT_SSRF = prevStrict;
  }

  // Redirect 302 sempre bloqueado mesmo fora do modo estrito
  const srv = http.createServer((_req, res) => {
    res.writeHead(302, { Location: 'http://127.0.0.1:1/internal' });
    res.end();
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  try {
    const p = srv.address().port;
    await assert.rejects(fetchFor(5000)(`http://127.0.0.1:${p}/v1/models`));
  } finally {
    srv.close();
  }
});
