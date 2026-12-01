import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

import {
  getSqliteInstance,
  backfillRelationalTables,
  saveCoreDbToSqlite,
  closeSqliteInstance
} from '../sqlite.js';
import {
  createTenant,
  updateTenant,
  getTenantAccessState,
  confirmTenantPayment
} from '../tenants.js';
import { createSaasRoutes } from '../saas-routes.js';
import { upsertUserSqlite, writeUserStateSqlite } from '../sqlite.js';
import {
  sendTransactionalEmail,
  buildB2bWelcomeEmail,
  buildB2bPaymentConfirmedEmail,
  buildB2bBillingReminderEmail,
  sendB2bWelcomeEmail,
  sendB2bPaymentConfirmedEmail,
  sendB2bBillingReminderEmail
} from '../email.js';

function makeLocalHarness({ tenantStatus = 'trial', tenantSettings = {} } = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rit-stage1b-'));
  const tenant = createTenant(tmpDir, {
    id: 'gym_stage1b',
    name: 'Academia Stage 1B',
    planId: 'pro',
    status: tenantStatus,
    ownerName: 'Gestor Teste',
    ownerEmail: 'gestor@stage1b.test',
    settings: tenantSettings
  });

  const owner = {
    id: 'u_owner_s1b',
    name: 'Gestor Teste',
    email: 'gestor@stage1b.test',
    phone: '11999990001',
    tenantId: tenant.id,
    saasRole: 'gym_owner',
    role: 'trainer',
    created: new Date().toISOString()
  };
  const trainerA = {
    id: 'u_tr_s1b_a',
    name: 'Prof. A',
    email: 'profa@stage1b.test',
    tenantId: tenant.id,
    saasRole: 'trainer',
    role: 'trainer',
    created: new Date().toISOString()
  };
  const trainerB = {
    id: 'u_tr_s1b_b',
    name: 'Prof. B',
    email: 'profb@stage1b.test',
    tenantId: tenant.id,
    saasRole: 'trainer',
    role: 'trainer',
    created: new Date().toISOString()
  };
  const stA = {
    id: 'u_st_s1b_a',
    name: 'Aluno Carteira A',
    email: 'alunoa@stage1b.test',
    phone: '11988880001',
    tenantId: tenant.id,
    saasRole: 'student',
    role: 'student',
    assignedTrainerId: trainerA.id,
    created: new Date(Date.now() - 20 * 86400000).toISOString(),
    pw: { h: 'x', set: new Date().toISOString() }
  };
  const stB = {
    id: 'u_st_s1b_b',
    name: 'Aluno Carteira B',
    email: 'alunob@stage1b.test',
    phone: '11988880002',
    tenantId: tenant.id,
    saasRole: 'student',
    role: 'student',
    assignedTrainerId: trainerB.id,
    created: new Date(Date.now() - 20 * 86400000).toISOString(),
    pw: { h: 'x', set: new Date().toISOString() }
  };

  const db = {
    users: [owner, trainerA, trainerB, stA, stB],
    subs: [],
    invites: []
  };
  for (const u of db.users) upsertUserSqlite(tmpDir, u, null);

  const oldIso = new Date(Date.now() - 10 * 86400000).toISOString();
  writeUserStateSqlite(tmpDir, stA.id, { workouts: [{ id: 'w1', at: oldIso }], routines: [] });
  writeUserStateSqlite(tmpDir, stB.id, { workouts: [{ id: 'w2', at: oldIso }], routines: [] });

  const routes = createSaasRoutes({
    json: (res, status, data, headers) => {
      res.status = status;
      res.data = data;
      res.headers = headers || {};
    },
    readBody: async req => req.body || {},
    readSession: req => req._actor || owner,
    isAdmin: () => false,
    db,
    saveDb: () => {},
    dataDir: tmpDir,
    audit: () => {},
    auditReader: () => [],
    sendPushFn: async () => {},
    stateOps: {}
  });

  const callRoute = async (routeKey, { actor = owner, body = {}, headers = {} } = {}) => {
    const req = { url: routeKey.split(' ')[1], headers: { ...headers }, body, _actor: actor };
    const res = { status: 200, data: null, headers: {} };
    await routes[routeKey](req, res);
    return res;
  };

  return {
    tmpDir,
    tenantId: tenant.id,
    owner,
    trainerA,
    trainerB,
    stA,
    stB,
    db,
    callRoute,
    cleanup: () => {
      closeSqliteInstance(tmpDir);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  };
}

test('T04: backfillRelationalTables executa apenas uma vez por instância e SQLITE_JSON_MIRROR=0 desliga espelho db.json', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rit-sqlite-t04-'));
  const prevMirror = process.env.SQLITE_JSON_MIRROR;
  process.env.SQLITE_JSON_MIRROR = '0';
  try {
    const inst = getSqliteInstance(tmpDir);
    assert.equal(inst._backfillDone, true, 'getSqliteInstance conclui backfill inicial marcando _backfillDone');

    // Intercepta db.exec para garantir que backfillRelationalTables não abra transação de escrita novamente
    let execCalls = 0;
    const origExec = inst.db.exec.bind(inst.db);
    inst.db.exec = sql => {
      execCalls++;
      return origExec(sql);
    };
    backfillRelationalTables(inst);
    assert.equal(execCalls, 0, 'backfillRelationalTables deve retornar imediatamente quando _backfillDone=true');
    inst.db.exec = origExec;

    saveCoreDbToSqlite(tmpDir, {
      users: [{ id: 'u1', name: 'Teste', saasRole: 'student', role: 'student' }],
      creds: [],
      subs: [],
      invites: [],
      deviceLinks: []
    });
    assert.equal(fs.existsSync(path.join(tmpDir, 'db.json')), false, 'db.json não deve ser criado quando SQLITE_JSON_MIRROR=0');
    assert.equal(inst.stmts.getKv.get('db_json_mirror_sha')?.value, 'SQLITE_AHEAD');

    // Mesmo sem SQLITE_JSON_MIRROR=0, em NODE_ENV=production o espelho JSON fica desligado
    delete process.env.SQLITE_JSON_MIRROR;
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      saveCoreDbToSqlite(tmpDir, {
        users: [{ id: 'u2', name: 'Prod User', saasRole: 'student', role: 'student' }],
        creds: [],
        subs: [],
        invites: [],
        deviceLinks: []
      });
      assert.equal(fs.existsSync(path.join(tmpDir, 'db.json')), false, 'db.json não deve ser criado em NODE_ENV=production');
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
    }
  } finally {
    if (prevMirror === undefined) delete process.env.SQLITE_JSON_MIRROR;
    else process.env.SQLITE_JSON_MIRROR = prevMirror;
    closeSqliteInstance(tmpDir);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('T04: getTenantAccessState usa fast-path SQLite 1-linha + cache 5s e invalida em escritas de tenant/fatura', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rit-access-cache-'));
  try {
    createTenant(tmpDir, {
      id: 'cache_gym',
      name: 'Cache Gym',
      planId: 'pro',
      status: 'active',
      ownerName: 'Dono',
      ownerEmail: 'dono@cache.test'
    });

    const inst = getSqliteInstance(tmpDir);

    // Conta chamadas ao statement de 1 linha (getTenantAccessRow) e garante que getAllTenants não seja chamado
    let singleRowCalls = 0;
    let fullScanCalls = 0;
    const origGetAccess = inst.stmts.getTenantAccessRow.get.bind(inst.stmts.getTenantAccessRow);
    const origGetAllTenants = inst.stmts.getAllTenants.all.bind(inst.stmts.getAllTenants);
    inst.stmts.getTenantAccessRow.get = (...args) => {
      singleRowCalls++;
      return origGetAccess(...args);
    };
    inst.stmts.getAllTenants.all = (...args) => {
      fullScanCalls++;
      return origGetAllTenants(...args);
    };

    const s1 = getTenantAccessState(tmpDir, 'cache_gym');
    const s2 = getTenantAccessState(tmpDir, 'cache_gym');
    const s3 = getTenantAccessState(tmpDir, 'cache_gym');

    assert.equal(s1.blocked, false);
    assert.equal(s2.blocked, false);
    assert.equal(s3.blocked, false);
    assert.equal(singleRowCalls, 1, 'Leituras repetidas dentro de 5s devem acertar o cache em memória');
    assert.equal(fullScanCalls, 0, 'getTenantAccessState não deve fazer full scan de loadSaasStore');

    // Escrita via updateTenant deve invalidar o cache imediatamente
    inst.stmts.getAllTenants.all = origGetAllTenants;
    updateTenant(tmpDir, 'cache_gym', { status: 'suspended' });

    const sSuspended = getTenantAccessState(tmpDir, 'cache_gym');
    assert.equal(sSuspended.blocked, true);
    assert.equal(sSuspended.reason, 'suspended');
    assert.equal(singleRowCalls, 2, 'Após updateTenant, leitura seguinte deve consultar SQLite 1-linha');

    // Escrita via confirmTenantPayment deve invalidar o cache imediatamente
    updateTenant(tmpDir, 'cache_gym', { status: 'past_due' });
    assert.equal(getTenantAccessState(tmpDir, 'cache_gym').reason, 'past_due');
    confirmTenantPayment(tmpDir, 'cache_gym', {
      planId: 'pro',
      amount: 199.9,
      method: 'pix',
      idempotencyKey: 'cache-inv-1'
    });
    const sPaid = getTenantAccessState(tmpDir, 'cache_gym');
    assert.equal(sPaid.blocked, false);
    assert.equal(sPaid.status, 'active');

    inst.stmts.getTenantAccessRow.get = origGetAccess;
  } finally {
    closeSqliteInstance(tmpDir);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('T05: churn-batch bloqueia trial sem WhatsApp próprio (403) e aplica rate-limit de lote quando ativo', async () => {
  const trialEnv = makeLocalHarness({ tenantStatus: 'trial' });
  try {
    const blockedRes = await trialEnv.callRoute('POST /api/gym/whatsapp/churn-batch', { body: {} });
    assert.equal(blockedRes.status, 403);
    assert.equal(blockedRes.data.error, 'trial-whatsapp-bulk-restricted');
  } finally {
    trialEnv.cleanup();
  }

  const activeEnv = makeLocalHarness({ tenantStatus: 'active' });
  const prevEvoUrl = process.env.EVOLUTION_API_URL;
  delete process.env.EVOLUTION_API_URL;
  try {
    // 5 chamadas consomem a janela de lote; a 6ª deve responder 429
    for (let i = 0; i < 5; i++) {
      const r = await activeEnv.callRoute('POST /api/gym/whatsapp/churn-batch', { body: {} });
      assert.equal(r.status, 200);
    }
    const rateLimited = await activeEnv.callRoute('POST /api/gym/whatsapp/churn-batch', { body: {} });
    assert.equal(rateLimited.status, 429);
    assert.equal(rateLimited.data.code, 'rate-limited');
  } finally {
    if (prevEvoUrl !== undefined) process.env.EVOLUTION_API_URL = prevEvoUrl;
    activeEnv.cleanup();
  }
});

test('T05: importação CSV gera hash de senha único por aluno e bloqueia disparo WhatsApp em massa no trial', async () => {
  const env = makeLocalHarness({ tenantStatus: 'trial' });
  try {
    const rawText = [
      'Nome;WhatsApp;E-mail;Objetivo',
      'Maria Silva;11977771001;maria@stage1b.test;Hipertrofia',
      'Joao Costa;11977771002;joao@stage1b.test;Força'
    ].join('\n');

    const res = await env.callRoute('POST /api/gym/students/import', {
      body: { rawText, sendWelcome: true }
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.createdCount, 2);
    assert.equal(res.data.queuedWhatsappCount, 0);
    assert.equal(res.data.whatsappBulkBlockedInTrial, true);

    const maria = env.db.users.find(u => u.email === 'maria@stage1b.test');
    const joao = env.db.users.find(u => u.email === 'joao@stage1b.test');
    assert.ok(maria?.pw?.h && joao?.pw?.h);
    assert.notEqual(maria.pw.h, joao.pw.h, 'Cada aluno importado deve receber hash de senha temporária individual');
    assert.equal(maria.welcomeWhatsapp?.queued, false);

    const inst = getSqliteInstance(env.tmpDir);
    const outbox = inst.db.prepare('SELECT * FROM whatsapp_outbox WHERE tenant_id = ?').all(env.tenantId);
    assert.equal(outbox.length, 0, 'Nenhuma mensagem WhatsApp deve ser enfileirada durante trial sem instância própria');
  } finally {
    env.cleanup();
  }
});

test('T05: GET /api/trainer/students aplica filterStudentsByPortfolio quando restrictTrainerToAssigned está ativo', async () => {
  const env = makeLocalHarness({
    tenantStatus: 'active',
    tenantSettings: { restrictTrainerToAssigned: true }
  });
  try {
    const trainerARes = await env.callRoute('GET /api/trainer/students', { actor: env.trainerA });
    assert.equal(trainerARes.status, 200);
    assert.deepEqual(trainerARes.data.students.map(s => s.id), [env.stA.id]);

    const ownerRes = await env.callRoute('GET /api/trainer/students', { actor: env.owner });
    assert.equal(ownerRes.status, 200);
    assert.equal(ownerRes.data.students.length, 2);
  } finally {
    env.cleanup();
  }
});

test('T06: templates transacionais PT-BR e sendTransactionalEmail via Resend API mock', async () => {
  const welcome = buildB2bWelcomeEmail({
    ownerName: '<script>alert(1)</script> Carlos',
    gymName: 'Studio Força & Saúde',
    portalUrl: 'javascript:alert(1)'
  });
  assert.match(welcome.subject, /Bem-vindo\(a\) ao Rit/);
  assert.ok(!welcome.html.includes('<script>'));
  assert.ok(!welcome.html.includes('javascript:alert'));
  assert.match(welcome.html, /https:\/\/painel\.treinerit\.com\.br/);

  const paid = buildB2bPaymentConfirmedEmail({
    ownerName: 'Ana Paula',
    planName: 'Pro',
    amountBrl: 199.9,
    nextBillingAt: '2026-12-25T12:00:00.000Z',
    portalUrl: 'https://painel.treinerit.com.br/faturamento'
  });
  assert.match(paid.subject, /Pagamento confirmado — Plano Pro/);
  assert.match(paid.text, /199,90/);

  const reminderTrial = buildB2bBillingReminderEmail({
    ownerName: 'Ana',
    gymName: 'Studio Rit',
    stage: 'trial_ending',
    daysRemainingOrOverdue: 3,
    billingUrl: 'https://painel.treinerit.com.br/billing'
  });
  assert.match(reminderTrial.subject, /3 dia\(s\)/);

  const reminderOverdue = buildB2bBillingReminderEmail({
    ownerName: 'Ana',
    gymName: 'Studio Rit',
    stage: 'overdue',
    daysRemainingOrOverdue: 5,
    billingUrl: 'https://painel.treinerit.com.br/billing'
  });
  assert.match(reminderOverdue.subject, /Fatura em atraso \(5 dia\(s\)\)/);

  // Sem provedor configurado retorna unconfigured
  const noProv = await sendTransactionalEmail({
    to: 'gestor@rit.test',
    subject: 'Teste',
    text: 'Olá',
    env: {}
  });
  assert.equal(noProv.ok, false);
  assert.equal(noProv.provider, 'unconfigured');

  // Envio real via mock HTTP da Resend API
  const sentPayloads = [];
  const srv = http.createServer((req, res) => {
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', () => {
      sentPayloads.push(JSON.parse(raw || '{}'));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: `re_mock_${sentPayloads.length}` }));
    });
  });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  try {
    const mockEnv = {
      RESEND_API_KEY: 're_live_mock_key',
      RESEND_API_URL: `http://127.0.0.1:${srv.address().port}/emails`,
      EMAIL_FROM: 'Rit <noreply@treinerit.com.br>'
    };
    const r1 = await sendB2bWelcomeEmail({
      to: 'dono@academia.com.br',
      ownerName: 'Marcos',
      gymName: 'Iron Rit',
      portalUrl: 'https://painel.treinerit.com.br',
      env: mockEnv
    });
    const r2 = await sendB2bPaymentConfirmedEmail({
      to: 'dono@academia.com.br',
      ownerName: 'Marcos',
      planName: 'Pro',
      amountBrl: 199.9,
      nextBillingAt: '2026-12-30T00:00:00.000Z',
      portalUrl: 'https://painel.treinerit.com.br',
      env: mockEnv
    });
    const r3 = await sendB2bBillingReminderEmail({
      to: 'dono@academia.com.br',
      ownerName: 'Marcos',
      gymName: 'Iron Rit',
      stage: 'due_soon',
      daysRemainingOrOverdue: 2,
      billingUrl: 'https://painel.treinerit.com.br/billing',
      env: mockEnv
    });

    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.equal(r3.ok, true);
    assert.equal(sentPayloads.length, 3);
    assert.equal(sentPayloads[0].to[0], 'dono@academia.com.br');
  } finally {
    await new Promise(resolve => srv.close(resolve));
  }
});
