import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSuperAdminOverview } from '../saas-routes.js';

test('computeSuperAdminOverview separa MRR Ativo de MRR em Risco, calcula mrrSeries por faturas pagas, churn, conversão, funil, WAU e trials <= 4d', () => {
  const nowMs = Date.UTC(2026, 10, 25, 12, 0, 0); // 2026-11-25
  const isoDaysAgo = d => new Date(nowMs - d * 86400000).toISOString();
  const isoDaysAhead = d => new Date(nowMs + d * 86400000).toISOString();

  const tenants = [
    {
      id: 'gym-active',
      name: 'Academia Ativa',
      planId: 'pro',
      planName: 'Pro',
      status: 'active',
      mrr: 269,
      trainerCount: 2,
      invoices: [
        { id: 'inv_1', status: 'paid', amount: 269, paidAt: '2026-11-05T10:00:00.000Z' },
        { id: 'inv_2', status: 'paid', amount: 269, paidAt: '2026-10-05T10:00:00.000Z' }
      ]
    },
    {
      id: 'gym-softlock',
      name: 'Academia SoftLock',
      planId: 'starter',
      planName: 'Estúdio',
      status: 'active',
      mrr: 169,
      trainerCount: 1,
      invoices: [{ id: 'inv_3', status: 'pending', amount: 169 }]
    },
    {
      id: 'gym-pastdue',
      name: 'Academia PastDue',
      planId: 'starter',
      planName: 'Estúdio',
      status: 'past_due',
      mrr: 169,
      trainerCount: 1,
      invoices: []
    },
    {
      id: 'gym-trial-soon',
      name: 'Personal Trial Vencendo',
      ownerName: 'Lucas Personal',
      phone: '11999998888',
      planId: 'personal',
      planName: 'Personal',
      status: 'trial',
      mrr: 49,
      trainerCount: 1,
      trialEndsAt: isoDaysAhead(2),
      invoices: []
    },
    {
      id: 'gym-churned',
      name: 'Academia Cancelada',
      planId: 'starter',
      planName: 'Estúdio',
      status: 'suspended',
      mrr: 169,
      trainerCount: 1,
      canceledAt: isoDaysAgo(10),
      invoices: []
    }
  ];

  const users = [
    { id: 'tr_1', tenantId: 'gym-active', saasRole: 'gym_owner', role: 'trainer', lastLoginAt: isoDaysAgo(2) },
    { id: 'tr_2', tenantId: 'gym-active', saasRole: 'trainer', role: 'trainer', lastLoginAt: isoDaysAgo(20) },
    { id: 'tr_3', tenantId: 'gym-trial-soon', saasRole: 'gym_owner', role: 'trainer' }
  ];

  const studentsByTenant = {
    'gym-active': [
      { id: 'st_1', routineCount: 1, workoutsLast7d: 3, workoutsLast30d: 10, workoutCount: 20, lastPrescribedAt: nowMs - 2 * 86400000, assignedTrainerId: 'tr_1' }
    ],
    'gym-softlock': [
      { id: 'st_2', routineCount: 1, workoutsLast7d: 0, workoutsLast30d: 2, workoutCount: 5 }
    ],
    'gym-trial-soon': [
      { id: 'st_3', routineCount: 0, workoutsLast7d: 0, workoutsLast30d: 0, workoutCount: 0 }
    ]
  };

  const out = computeSuperAdminOverview({
    tenants,
    plans: [
      { id: 'pro', name: 'Pro', priceMonthly: 269 },
      { id: 'starter', name: 'Estúdio', priceMonthly: 169 },
      { id: 'personal', name: 'Personal', priceMonthly: 49 }
    ],
    users,
    auditEvents: [{ uid: 'tr_3', t: isoDaysAgo(1) }],
    getAccessState: t => {
      if (t.id === 'gym-softlock') return { accessStage: 'soft_locked' };
      if (t.id === 'gym-pastdue') return { accessStage: 'hard_blocked' };
      return { accessStage: 'active' };
    },
    getGymStudents: t => studentsByTenant[t.id] || [],
    nowMs
  });

  // MRR ativo vs em risco
  assert.equal(out.metrics.activeMrr, 269);
  assert.equal(out.metrics.mrr, 269);
  assert.equal(out.metrics.atRiskMrr, 338); // 169 soft_locked + 169 past_due
  assert.equal(out.metrics.softLockedGyms, 1);

  // mrrSeries usa faturas pagas reais (2026-10 = 269, 2026-11 = 269, outros = 0)
  const nov = out.mrrSeries.find(p => p.label === '2026-11');
  const oct = out.mrrSeries.find(p => p.label === '2026-10');
  const sep = out.mrrSeries.find(p => p.label === '2026-09');
  assert.equal(nov?.value, 269);
  assert.equal(oct?.value, 269);
  assert.equal(sep?.value, 0);

  // Churn 30d: 1 churned / (1 active + 2 at-risk + 1 churned) = 25%
  assert.equal(out.metrics.churn30dCount, 1);
  assert.equal(out.metrics.churn30dPct, 25);

  // Conversão trial -> pago: 3 converted / (3 + 1 trial + 1 suspended without paid) = 60%
  assert.equal(out.metrics.convertedPaidGyms, 3);
  assert.equal(out.metrics.trialConversionPct, 60);

  // Funil de ativação (5 tenants): >=1 aluno: 3 (60%), >=1 ficha: 2 (40%), >=1 treino 7d: 1 (20%)
  assert.equal(out.activationFunnel.withStudentCount, 3);
  assert.equal(out.activationFunnel.withStudentPct, 60);
  assert.equal(out.activationFunnel.withRoutineCount, 2);
  assert.equal(out.activationFunnel.withRoutinePct, 40);
  assert.equal(out.activationFunnel.withWorkout7dCount, 1);
  assert.equal(out.activationFunnel.withWorkout7dPct, 20);

  // WAU: 1 aluno (st_1) e 2 treinadores (tr_1 via login, tr_3 via audit)
  assert.equal(out.metrics.wauStudents, 1);
  assert.equal(out.metrics.wauTrainers, 2);

  // Trials vencendo em <= 4 dias
  assert.equal(out.expiringTrials.length, 1);
  assert.equal(out.expiringTrials[0].id, 'gym-trial-soon');
  assert.equal(out.expiringTrials[0].daysLeft, 2);
});
