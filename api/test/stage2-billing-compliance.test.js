import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { boundPort } from './helpers.mjs';
import {
  getSqliteInstance,
  closeSqliteInstance,
  upsertUserSqlite,
  registerWebhookEventSqlite
} from '../sqlite.js';
import {
  createTenant,
  getTenant,
  getTenantAccessState,
  reservePixCheckoutInvoice,
  finalizePixCheckoutInvoice
} from '../tenants.js';
import {
  createRecurringSubscription,
  getRecurringSubscription,
  cancelRecurringSubscription
} from '../mercadopago.js';
import {
  flushWebhookQueue,
  reconcilePendingPixInvoices,
  warnIfWebhookSecretMissingInProd
} from '../webhook-worker.js';
import { runBillingDunningTick } from '../billing-dunning.js';
import { hashPassword } from '../password.js';

const API_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_SECRET = 'e'.repeat(64);
const WEBHOOK_SECRET = 'whsec_stage2_test_secret_2026';

function makeTempDir(prefix = 'rit-stage2-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  fs.writeFileSync(path.join(dir, 'secret'), TEST_SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ users: [], creds: [], subs: [], invites: [] }));
  return dir;
}

function cleanupTempDir(dir) {
  try { closeSqliteInstance(dir); } catch { /* ignore */ }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
}

function mintSession(uid, sv = 0, kind = 'b') {
  const payload = `${uid}:${Date.now() + 86400000}:${sv}:${kind}`;
  return payload + '.' + crypto.createHmac('sha256', TEST_SECRET).update(payload).digest('base64url');
}

function spawnTestServer(dataDir, extraEnv = {}) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PORT: '0',
      DATA_DIR: dataDir,
      ORIGIN: 'https://example.test',
      PORTAL_URL: 'https://painel.example.test',
      RP_ID: 'example.test',
      PASSWORD_LOGIN: '1',
      TRUST_PROXY: '1',
      INVITE_ONLY: '0',
      SAAS_DEMO: '1',
      SAAS_AUTO_SEED: '0',
      ...extraEnv
    }
  });
  let log = '';
  child.stdout.on('data', d => { log += d; });
  child.stderr.on('data', d => { log += d; });
  return { child, getLog: () => log };
}

async function apiReq(base, method, p, { body, rawBody, headers = {} } = {}) {
  const payload = rawBody !== undefined ? rawBody : (body === undefined ? undefined : JSON.stringify(body));
  const r = await fetch(`${base}${p}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'Sec-Fetch-Site': 'same-origin',
      ...headers
    },
    body: payload
  });
  const txt = await r.text();
  let parsed = null;
  try { parsed = JSON.parse(txt); } catch { parsed = txt; }
  return { status: r.status, body: parsed, headers: r.headers };
}

function signMpWebhook({ dataId, requestId = 'req-stage2-1', secret = WEBHOOK_SECRET, ts = Math.floor(Date.now() / 1000) }) {
  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const v1 = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  return {
    'x-request-id': requestId,
    'x-signature': `ts=${ts},v1=${v1}`
  };
}

test('T07: getTenantAccessState implementa D+2 grace_period, D+8 soft_locked e D+17 hard_blocked + HTTP enforcement', async t => {
  const dir = makeTempDir('rit-t07-stages-');
  const pwHash = await hashPassword('StrongPassword#2026');
  const now = Date.now();

  const makeUsers = (prefix, tenantId) => ([
    {
      id: `${prefix}_owner`,
      name: `${prefix} Owner`,
      email: `${prefix}.owner@test.com`,
      tenantId,
      saasRole: 'gym_owner',
      role: 'trainer',
      pw: { h: pwHash, set: new Date(now).toISOString() },
      sv: 0
    },
    {
      id: `${prefix}_stu`,
      name: `${prefix} Student`,
      email: `${prefix}.stu@test.com`,
      tenantId,
      saasRole: 'student',
      role: 'student',
      pw: { h: pwHash, set: new Date(now).toISOString() },
      sv: 0
    }
  ]);

  createTenant(dir, {
    id: 'gymgrace',
    name: 'Gym Grace D+2',
    planId: 'starter',
    status: 'active',
    nextBillingAt: new Date(now - 2 * 86400000).toISOString(),
    ownerEmail: 'grace@test.com'
  });
  createTenant(dir, {
    id: 'gymsoft',
    name: 'Gym Soft D+8',
    planId: 'starter',
    status: 'active',
    nextBillingAt: new Date(now - 8 * 86400000).toISOString(),
    ownerEmail: 'soft@test.com'
  });
  createTenant(dir, {
    id: 'gymhard',
    name: 'Gym Hard D+17',
    planId: 'starter',
    status: 'active',
    nextBillingAt: new Date(now - 17 * 86400000).toISOString(),
    ownerEmail: 'hard@test.com'
  });

  const allUsers = [
    ...makeUsers('grace', 'gymgrace'),
    ...makeUsers('soft', 'gymsoft'),
    ...makeUsers('hard', 'gymhard')
  ];
  for (const u of allUsers) upsertUserSqlite(dir, u, null);

  // Domain checks
  const stGrace = getTenantAccessState(dir, 'gymgrace', now);
  assert.equal(stGrace.blocked, false);
  assert.equal(stGrace.readOnly, false);
  assert.equal(stGrace.accessStage, 'grace_period');
  assert.equal(stGrace.daysOverdue, 2);

  const stSoft = getTenantAccessState(dir, 'gymsoft', now);
  assert.equal(stSoft.blocked, false);
  assert.equal(stSoft.readOnly, true);
  assert.equal(stSoft.allowBillingOnly, true);
  assert.equal(stSoft.accessStage, 'soft_locked');
  assert.equal(stSoft.daysOverdue, 8);

  const stHard = getTenantAccessState(dir, 'gymhard', now);
  assert.equal(stHard.blocked, true);
  assert.equal(stHard.allowBillingOnly, true);
  assert.equal(stHard.accessStage, 'hard_blocked');
  assert.equal(stHard.daysOverdue, 17);

  closeSqliteInstance(dir);

  const { child, getLog } = spawnTestServer(dir);
  t.after(() => {
    try { child.kill('SIGKILL'); } catch { /* ignore */ }
    cleanupTempDir(dir);
  });

  const port = await boundPort(child, getLog);
  const base = `http://127.0.0.1:${port}`;
  const portalOrigin = 'https://painel.example.test';
  const appOrigin = 'https://example.test';

  // D+2 Grace period: student + B2B mutations work normally
  const graceStuMe = await apiReq(base, 'GET', '/api/me', {
    headers: { Cookie: `gymsid=${mintSession('grace_stu')}`, Origin: appOrigin }
  });
  assert.equal(graceStuMe.status, 200);
  assert.equal(graceStuMe.body.accessStage, 'grace_period');
  assert.equal(Boolean(graceStuMe.body.tenantReadOnly), false);

  const graceDataPut = await apiReq(base, 'PUT', '/api/data', {
    headers: { Cookie: `gymsid=${mintSession('grace_stu')}`, Origin: appOrigin },
    body: { state: { workouts: [], routines: [], bw: [] } }
  });
  assert.equal(graceDataPut.status, 200);

  const graceAddStudent = await apiReq(base, 'POST', '/api/gym/students', {
    headers: { Authorization: `Bearer ${mintSession('grace_owner')}`, Origin: portalOrigin },
    body: { name: 'Aluno Grace', email: 'alunograce@test.com' }
  });
  assert.equal(graceAddStudent.status, 201);

  // D+8 Soft-lock: student reads OK with tenantReadOnly: true (not 401), writes return 402 tenant-soft-locked, LGPD export 200
  const softStuMe = await apiReq(base, 'GET', '/api/me', {
    headers: { Cookie: `gymsid=${mintSession('soft_stu')}`, Origin: appOrigin }
  });
  assert.equal(softStuMe.status, 200);
  assert.equal(softStuMe.body.tenantReadOnly, true);
  assert.equal(softStuMe.body.accessStage, 'soft_locked');

  const softStuRead = await apiReq(base, 'GET', '/api/data', {
    headers: { Cookie: `gymsid=${mintSession('soft_stu')}`, Origin: appOrigin }
  });
  assert.equal(softStuRead.status, 200);

  const softStuWrite = await apiReq(base, 'PUT', '/api/data', {
    headers: { Cookie: `gymsid=${mintSession('soft_stu')}`, Origin: appOrigin },
    body: { state: { workouts: [], routines: [], bw: [] } }
  });
  assert.equal(softStuWrite.status, 402);
  assert.equal(softStuWrite.body.code, 'tenant-soft-locked');

  const fakeHash = 'a'.repeat(64);
  const softMediaWrite = await apiReq(base, 'PUT', `/api/media/${fakeHash}`, {
    headers: { Cookie: `gymsid=${mintSession('soft_stu')}`, Origin: appOrigin, 'Content-Type': 'application/octet-stream' },
    rawBody: Buffer.from('not-allowed')
  });
  assert.equal(softMediaWrite.status, 402);
  assert.equal(softMediaWrite.body.code, 'tenant-soft-locked');

  const softB2bMutation = await apiReq(base, 'POST', '/api/gym/students', {
    headers: { Authorization: `Bearer ${mintSession('soft_owner')}`, Origin: portalOrigin },
    body: { name: 'Aluno Bloq', email: 'bloq@test.com' }
  });
  assert.equal(softB2bMutation.status, 402);
  assert.equal(softB2bMutation.body.code, 'tenant-soft-locked');

  const softExport = await apiReq(base, 'GET', '/api/gym/export', {
    headers: { Authorization: `Bearer ${mintSession('soft_owner')}`, Origin: portalOrigin }
  });
  assert.equal(softExport.status, 200);
  assert.equal(softExport.body.ok, true);

  // D+17 Hard block: student gets 401, owner billing & LGPD export stay accessible
  const hardStuMe = await apiReq(base, 'GET', '/api/me', {
    headers: { Cookie: `gymsid=${mintSession('hard_stu')}`, Origin: appOrigin }
  });
  assert.equal(hardStuMe.status, 401);

  const hardBilling = await apiReq(base, 'GET', '/api/saas/billing/status', {
    headers: { Authorization: `Bearer ${mintSession('hard_owner')}`, Origin: portalOrigin }
  });
  assert.equal(hardBilling.status, 200);
  assert.equal(hardBilling.body.accessBlocked, true);
  assert.equal(hardBilling.body.accessStage, 'hard_blocked');

  const hardExport = await apiReq(base, 'GET', '/api/gym/export', {
    headers: { Authorization: `Bearer ${mintSession('hard_owner')}`, Origin: portalOrigin }
  });
  assert.equal(hardExport.status, 200);
  assert.equal(hardExport.body.ok, true);
});

test('T07: billing-dunning envia D-5, D-1, D+1 e D+3 com deduplicação idempotente por (tenant_id, reference_date, stage)', async () => {
  const dir = makeTempDir('rit-t07-dunning-');
  try {
    const baseDay = Date.parse('2026-11-20T12:00:00.000Z');
    const isoOffset = days => new Date(baseDay + days * 86400000).toISOString();

    createTenant(dir, { id: 'dun_t_d5', name: 'Trial D-5', status: 'trial', trialEndsAt: isoOffset(5), ownerEmail: 'd5@test.com', phone: '11999990001' });
    createTenant(dir, { id: 'dun_t_d1', name: 'Trial D-1', status: 'trial', trialEndsAt: isoOffset(1), ownerEmail: 'd1@test.com', phone: '11999990002' });
    createTenant(dir, { id: 'dun_b_d1', name: 'Billing D+1', status: 'active', nextBillingAt: isoOffset(-1), ownerEmail: 'p1@test.com', phone: '11999990003' });
    createTenant(dir, { id: 'dun_b_d3', name: 'Billing D+3', status: 'active', nextBillingAt: isoOffset(-3), ownerEmail: 'p3@test.com', phone: '11999990004' });

    const emailsSent = [];
    const waSent = [];
    const sendEmailFn = async payload => { emailsSent.push(payload); return { ok: true }; };
    const dispatchWhatsAppFn = async payload => { waSent.push(payload); return { ok: true }; };

    const first = await runBillingDunningTick({
      dataDir: dir,
      nowMs: baseDay,
      sendEmailFn,
      dispatchWhatsAppFn
    });
    assert.equal(first.sent, 4);
    assert.equal(emailsSent.length, 4);
    assert.equal(waSent.length, 4);

    // Re-run on the same day -> strictly deduplicated
    const second = await runBillingDunningTick({
      dataDir: dir,
      nowMs: baseDay + 3600_000,
      sendEmailFn,
      dispatchWhatsAppFn
    });
    assert.equal(second.sent, 0);
    assert.equal(emailsSent.length, 4);
    assert.equal(waSent.length, 4);

    const inst = getSqliteInstance(dir);
    assert.equal(inst.stmts.getBillingDunningForTenant.all('dun_t_d5', 10).length, 1);
    assert.equal(inst.stmts.getBillingDunningForTenant.all('dun_b_d3', 10)[0].stage, 'd+3');
  } finally {
    cleanupTempDir(dir);
  }
});

test('T07: reconcilePendingPixInvoices confirma fatura PIX pendente das últimas 48h e warnIfWebhookSecretMissingInProd alerta em prod', async () => {
  const dir = makeTempDir('rit-t07-reconcile-');
  try {
    createTenant(dir, {
      id: 'gymrec',
      name: 'Gym Reconcile',
      planId: 'starter',
      status: 'past_due',
      ownerEmail: 'rec@test.com',
      phone: '11999998888'
    });
    const res = reservePixCheckoutInvoice(dir, 'gymrec', {
      planId: 'starter',
      cycle: 'monthly',
      amount: 169,
      gatewayIdempotencyKey: crypto.randomUUID()
    });
    finalizePixCheckoutInvoice(dir, 'gymrec', res.invoice.id, {
      mpPaymentId: '987654321'
    });

    const emails = [];
    const origSend = process.env.RESEND_API_KEY;
    const origErr = console.error;
    let criticalLogged = false;
    console.error = (...args) => {
      if (String(args[0] || '').includes('[CRITICAL]')) criticalLogged = true;
    };
    const warned = warnIfWebhookSecretMissingInProd({
      NODE_ENV: 'production',
      MERCADO_PAGO_ACCESS_TOKEN: 'APP_USR-real-token-123456',
      MERCADO_PAGO_WEBHOOK_SECRET: ''
    });
    console.error = origErr;
    assert.equal(warned, true);
    assert.equal(criticalLogged, true);

    const rec = await reconcilePendingPixInvoices(dir, {
      fetchPayment: async pid => {
        assert.equal(pid, '987654321');
        return {
          id: '987654321',
          status: 'approved',
          transaction_amount: 169,
          date_approved: new Date().toISOString()
        };
      },
      dispatchWhatsApp: async () => ({ ok: true }),
      sendConfirmedEmail: async p => { emails.push(p); return { ok: true }; }
    });
    assert.equal(rec.checked, 1);
    assert.equal(rec.updated, 1);
    assert.equal(emails.length, 1);
    assert.equal(getTenant(dir, 'gymrec').status, 'active');

    if (origSend !== undefined) process.env.RESEND_API_KEY = origSend;
  } finally {
    cleanupTempDir(dir);
  }
});

test('T08: Mercado Pago /preapproval (create/get/cancel), /subscribe, webhook subscription_preapproval + authorized_payment e /cancel self-service', async t => {
  const dir = makeTempDir('rit-t08-sub-');
  const pwHash = await hashPassword('StrongPassword#2026');
  const mpCalls = [];
  let preStatus = 'pending';

  // Mock HTTP Mercado Pago server
  const mpServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body = null;
      try { body = raw ? JSON.parse(raw) : null; } catch { body = null; }
      mpCalls.push({ method: req.method, url: req.url, headers: req.headers, body });
      res.setHeader('Content-Type', 'application/json');

      if (req.method === 'POST' && req.url === '/preapproval') {
        res.writeHead(201);
        res.end(JSON.stringify({
          id: 'pre_mp_001',
          status: 'pending',
          init_point: 'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=pre_mp_001',
          external_reference: body?.external_reference || '',
          auto_recurring: body?.auto_recurring || {}
        }));
        return;
      }
      if (req.method === 'GET' && req.url === '/preapproval/pre_mp_001') {
        res.writeHead(200);
        res.end(JSON.stringify({
          id: 'pre_mp_001',
          status: preStatus,
          external_reference: 'rit:gymsub:sub_init:monthly:pro',
          auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: 269, currency_id: 'BRL' }
        }));
        return;
      }
      if (req.method === 'PUT' && req.url === '/preapproval/pre_mp_001') {
        preStatus = body?.status || 'cancelled';
        res.writeHead(200);
        res.end(JSON.stringify({ id: 'pre_mp_001', status: preStatus }));
        return;
      }
      if (req.method === 'GET' && req.url === '/authorized_payments/authpay_002') {
        res.writeHead(200);
        res.end(JSON.stringify({
          id: 'authpay_002',
          preapproval_id: 'pre_mp_001',
          status: 'processed',
          transaction_amount: 269,
          external_reference: 'rit:gymsub:sub_init:monthly:pro'
        }));
        return;
      }
      res.writeHead(404);
      res.end(JSON.stringify({ error: 'not found' }));
    });
  });
  await new Promise(resolve => mpServer.listen(0, '127.0.0.1', resolve));
  const mpPort = mpServer.address().port;
  const mpBase = `http://127.0.0.1:${mpPort}`;

  const prevBase = process.env.MERCADO_PAGO_API_BASE;
  const prevTok = process.env.MERCADO_PAGO_ACCESS_TOKEN;
  process.env.MERCADO_PAGO_API_BASE = mpBase;
  process.env.MERCADO_PAGO_ACCESS_TOKEN = 'APP_USR-test-preapproval-token-123456';

  createTenant(dir, {
    id: 'gymsub',
    name: 'Gym Sub',
    planId: 'pro',
    status: 'trial',
    ownerName: 'Dono Sub',
    ownerEmail: 'sub@test.com'
  });
  upsertUserSqlite(dir, {
    id: 'u_sub_owner',
    name: 'Dono Sub',
    email: 'sub@test.com',
    tenantId: 'gymsub',
    saasRole: 'gym_owner',
    role: 'trainer',
    pw: { h: pwHash, set: new Date().toISOString() },
    sv: 0
  }, null);
  closeSqliteInstance(dir);

  const { child, getLog } = spawnTestServer(dir, {
    MERCADO_PAGO_API_BASE: mpBase,
    MERCADO_PAGO_ACCESS_TOKEN: 'APP_USR-test-preapproval-token-123456',
    MERCADO_PAGO_WEBHOOK_SECRET: WEBHOOK_SECRET,
    SAAS_DEMO: '0'
  });
  t.after(async () => {
    if (prevBase !== undefined) process.env.MERCADO_PAGO_API_BASE = prevBase; else delete process.env.MERCADO_PAGO_API_BASE;
    if (prevTok !== undefined) process.env.MERCADO_PAGO_ACCESS_TOKEN = prevTok; else delete process.env.MERCADO_PAGO_ACCESS_TOKEN;
    try { child.kill('SIGKILL'); } catch { /* ignore */ }
    await new Promise(resolve => mpServer.close(resolve));
    cleanupTempDir(dir);
  });

  // Direct mercadopago.js helpers check
  const directCreate = await createRecurringSubscription({
    reason: 'Rit - Pro',
    payerEmail: 'sub@test.com',
    transactionAmount: 269,
    frequency: 1,
    frequencyType: 'months',
    externalReference: 'rit:gymsub:sub_direct:monthly:pro',
    backUrl: 'https://painel.example.test/painel/billing'
  });
  assert.equal(directCreate.id, 'pre_mp_001');
  assert.ok(directCreate.initPoint.includes('preapproval_id=pre_mp_001'));
  const createCall = mpCalls.find(c => c.method === 'POST' && c.url === '/preapproval');
  assert.ok(createCall.headers['x-idempotency-key']);
  assert.equal(createCall.body.auto_recurring.currency_id, 'BRL');

  const directGet = await getRecurringSubscription('pre_mp_001');
  assert.equal(directGet.id, 'pre_mp_001');

  const port = await boundPort(child, getLog);
  const base = `http://127.0.0.1:${port}`;
  const ownerHeaders = { Authorization: `Bearer ${mintSession('u_sub_owner')}`, Origin: 'https://painel.example.test' };

  // 1) POST /api/saas/billing/subscribe
  const subRes = await apiReq(base, 'POST', '/api/saas/billing/subscribe', {
    headers: { ...ownerHeaders, 'Idempotency-Key': 'sub-key-1' },
    body: { planId: 'pro', cycle: 'monthly' }
  });
  assert.equal(subRes.status, 200);
  assert.equal(subRes.body.preapprovalId, 'pre_mp_001');
  assert.ok(subRes.body.initPoint.includes('pre_mp_001'));

  // 2) Webhook subscription_preapproval (authorized) activates tenant & sets mp_subscription
  preStatus = 'authorized';
  const whRaw1 = JSON.stringify({ id: 'evt_pre_1', type: 'subscription_preapproval', data: { id: 'pre_mp_001' } });
  const wh1 = await apiReq(base, 'POST', '/api/saas/billing/webhook?data.id=pre_mp_001&type=subscription_preapproval', {
    rawBody: whRaw1,
    headers: signMpWebhook({ dataId: 'pre_mp_001', requestId: 'req-pre-1' })
  });
  assert.equal(wh1.status, 200);
  assert.equal(wh1.body.queued, true);

  // Poll until worker updates tenant
  let statusAfterPre = null;
  for (let i = 0; i < 30; i++) {
    const st = await apiReq(base, 'GET', '/api/saas/billing/status', { headers: ownerHeaders });
    if (st.body?.status === 'active' && st.body?.billingMethod === 'mp_subscription') {
      statusAfterPre = st.body;
      break;
    }
    await new Promise(r => setTimeout(r, 80));
  }
  assert.ok(statusAfterPre, 'Tenant deve ficar active com billingMethod mp_subscription');
  assert.equal(statusAfterPre.mpPreapprovalId, 'pre_mp_001');
  const nextAfterInit = statusAfterPre.nextBillingAt;

  // 3) Webhook subscription_authorized_payment within initial checkout window does not double-advance,
  //    while direct worker test on a separate renewal id advances nextBillingAt
  const whRaw2 = JSON.stringify({ id: 'evt_auth_1', type: 'subscription_authorized_payment', data: { id: 'authpay_002' } });
  const wh2 = await apiReq(base, 'POST', '/api/saas/billing/webhook?data.id=authpay_002&type=subscription_authorized_payment', {
    rawBody: whRaw2,
    headers: signMpWebhook({ dataId: 'authpay_002', requestId: 'req-auth-1' })
  });
  assert.equal(wh2.status, 200);
  await new Promise(r => setTimeout(r, 200));
  const statusAfterAuth = await apiReq(base, 'GET', '/api/saas/billing/status', { headers: ownerHeaders });
  assert.equal(statusAfterAuth.body.nextBillingAt, nextAfterInit);

  // 4) POST /api/saas/billing/cancel cancels /preapproval on MP, marks cancelAtPeriodEnd, keeps access until nextBillingAt
  const cancelRes = await apiReq(base, 'POST', '/api/saas/billing/cancel', {
    headers: { ...ownerHeaders, 'Idempotency-Key': 'cancel-key-1' },
    body: { reason: 'Fechamento temporário' }
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.body.cancelAtPeriodEnd, true);
  assert.equal(cancelRes.body.cancelReason, 'Fechamento temporário');
  assert.equal(cancelRes.body.mpCancelled, true);
  assert.equal(cancelRes.body.accessUntil, nextAfterInit);
  const putCancelCall = mpCalls.find(c => c.method === 'PUT' && c.url === '/preapproval/pre_mp_001');
  assert.equal(putCancelCall?.body?.status, 'cancelled');

  // Verify cancelRecurringSubscription direct helper too
  const directCancel = await cancelRecurringSubscription('pre_mp_001');
  assert.equal(directCancel.status, 'cancelled');

  // Also test worker handling subscription_authorized_payment on a fresh renewal scenario
  const subDir = makeTempDir('rit-t08-worker-');
  try {
    createTenant(subDir, {
      id: 'gymren',
      name: 'Gym Renewal',
      planId: 'pro',
      status: 'active',
      mpPreapprovalId: 'pre_ren_9',
      billingMethod: 'mp_subscription',
      ownerEmail: 'ren@test.com'
    });
    const emails = [];
    registerWebhookEventSqlite(subDir, {
      eventId: 'evt_ren_1',
      provider: 'mercadopago',
      actionType: 'subscription_authorized_payment',
      resourceId: 'authpay_ren_1',
      payloadHash: 'hash1',
      rawPayload: JSON.stringify({ type: 'subscription_authorized_payment', data: { id: 'authpay_ren_1' } })
    });
    await flushWebhookQueue(subDir, {
      fetchAuthorizedPayment: async () => ({
        id: 'authpay_ren_1',
        preapproval_id: 'pre_ren_9',
        status: 'processed',
        transaction_amount: 269
      }),
      dispatchWhatsApp: async () => ({ ok: true }),
      sendConfirmedEmail: async p => { emails.push(p); return { ok: true }; }
    });
    assert.equal(emails.length, 1);
    assert.equal(getTenant(subDir, 'gymren').billingMethod, 'mp_subscription');
  } finally {
    cleanupTempDir(subDir);
  }
});

test('T09: /api/saas/public/platform + aceite LGPD obrigatório (B2B & Aluno) com termsVersion 2026-11-v2', async t => {
  const dir = makeTempDir('rit-t09-lgpd-');
  const { child, getLog } = spawnTestServer(dir, {
    LEGAL_ENTITY_NAME: 'TreinerIT MEI Teste',
    LEGAL_TAX_ID: '12.345.678/0001-00',
    LEGAL_CITY_UF: 'Belém/PA',
    LEGAL_DPO_EMAIL: 'dpo@treinerit.com.br'
  });
  t.after(() => {
    try { child.kill('SIGKILL'); } catch { /* ignore */ }
    cleanupTempDir(dir);
  });

  const port = await boundPort(child, getLog);
  const base = `http://127.0.0.1:${port}`;

  // 1) GET /api/saas/public/platform reads env vars honestly
  const pubRes = await apiReq(base, 'GET', '/api/saas/public/platform');
  assert.equal(pubRes.status, 200);
  assert.equal(pubRes.body.platform.legalEntityName, 'TreinerIT MEI Teste');
  assert.equal(pubRes.body.platform.legalTaxId, '12.345.678/0001-00');
  assert.equal(pubRes.body.platform.legalCityUf, 'Belém/PA');
  assert.equal(pubRes.body.platform.legalDpoEmail, 'dpo@treinerit.com.br');

  // 2) Student registration with termsAccepted: false -> 400 terms-acceptance-required
  const stuNoTerms = await apiReq(base, 'POST', '/api/register/password', {
    headers: { Origin: 'https://example.test' },
    body: {
      name: 'Aluno Sem Aceite',
      password: 'StudentStrongPassword123',
      termsAccepted: false
    }
  });
  assert.equal(stuNoTerms.status, 400);
  assert.equal(stuNoTerms.body.code, 'terms-acceptance-required');

  // 3) Student registration with termsAccepted: true -> 200 & persists server termsAcceptedAt + termsVersion
  const stuOk = await apiReq(base, 'POST', '/api/register/password', {
    headers: { Origin: 'https://example.test' },
    body: {
      name: 'Aluno Com Aceite',
      email: 'aluno.aceite@test.com',
      password: 'StudentStrongPassword123',
      termsAccepted: true
    }
  });
  assert.equal(stuOk.status, 200);
  const inst = getSqliteInstance(dir);
  const stuRow = JSON.parse(inst.stmts.getUser.get(stuOk.body.user.id).data);
  assert.ok(stuRow.termsAcceptedAt && Number.isFinite(Date.parse(stuRow.termsAcceptedAt)));
  assert.equal(stuRow.termsVersion, '2026-11-v2');
});
