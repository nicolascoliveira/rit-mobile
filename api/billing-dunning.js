/**
 * api/billing-dunning.js
 *
 * Régua automática de cobrança B2B (D-5, D-1, D+1, D+3) para vencimento de trial
 * (`trialEndsAt`) e assinatura (`nextBillingAt`), com deduplicação idempotente
 * em SQLite (`billing_dunning_log`) por `(tenant_id, reference_date, stage)`.
 */

import { getSqliteInstance } from './sqlite.js';
import { listTenants, resolveTenantEvolutionSettings } from './tenants.js';
import { sendB2bBillingReminderEmail, isEmailDeliveryConfigured } from './email.js';
import { dispatchWhatsAppWithRetry } from './whatsapp.js';

const DUNNING_OFFSETS = new Map([
  [5, 'd-5'],
  [1, 'd-1'],
  [-1, 'd+1'],
  [-3, 'd+3']
]);

function utcDayStartMs(dateInput) {
  const iso = dateInput instanceof Date
    ? dateInput.toISOString().slice(0, 10)
    : String(dateInput || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return NaN;
  return Date.parse(`${iso}T00:00:00.000Z`);
}

function resolvePortalBillingUrl(env = process.env) {
  const base = String(env?.PORTAL_URL || env?.VITE_PORTAL_URL || 'https://painel.treinerit.com.br')
    .trim()
    .replace(/\/+$/, '');
  return `${base}/painel/billing`;
}

function buildDunningWhatsAppMessage({ tenant, kind, deltaDays, billingUrl }) {
  const name = String(tenant.ownerName || tenant.name || 'Gestor(a)').trim();
  const firstName = name.split(/\s+/)[0] || name;
  const gym = String(tenant.name || 'sua unidade').trim();
  const absDays = Math.abs(deltaDays);

  if (kind === 'trial') {
    if (deltaDays > 0) {
      return [
        `⏱️ *Rit — Lembrete do Período de Teste*`,
        ``,
        `Olá, *${firstName}*!`,
        `Faltam *${absDays} dia(s)* para o fim do período gratuito de *${gym}*.`,
        `Ative sua assinatura pelo portal para manter alunos e professores sem interrupções:`,
        billingUrl
      ].join('\n');
    }
    return [
      `⚠️ *Rit — Período de Teste Encerrado*`,
      ``,
      `Olá, *${firstName}*!`,
      `O período gratuito de *${gym}* expirou há *${absDays} dia(s)*.`,
      `Regularize sua assinatura no portal para liberar imediatamente todos os acessos:`,
      billingUrl
    ].join('\n');
  }

  if (deltaDays > 0) {
    return [
      `📅 *Rit — Lembrete de Renovação*`,
      ``,
      `Olá, *${firstName}*!`,
      `Faltam *${absDays} dia(s)* para o vencimento da assinatura de *${gym}*.`,
      `Confira ou renove antecipadamente no portal:`,
      billingUrl
    ].join('\n');
  }

  return [
    `⚠️ *Rit — Assinatura em Carência (${absDays} dia(s))*`,
    ``,
    `Olá, *${firstName}*!`,
    `Identificamos uma pendência financeira há *${absDays} dia(s)* na conta de *${gym}*.`,
    `Regularize no portal para evitar o modo somente leitura (D+6) ou bloqueio (D+16):`,
    billingUrl
  ].join('\n');
}

/**
 * Executa um ciclo da régua de cobrança para todos os tenants elegíveis.
 */
export async function runBillingDunningTick({
  dataDir,
  nowMs = Date.now(),
  sendEmailFn = sendB2bBillingReminderEmail,
  dispatchWhatsAppFn = dispatchWhatsAppWithRetry,
  audit = () => {},
  env = process.env
} = {}) {
  if (!dataDir) return { checked: 0, sent: 0, skipped: 0 };

  const inst = getSqliteInstance(dataDir);
  const todayStr = new Date(nowMs).toISOString().slice(0, 10);
  const todayStartMs = utcDayStartMs(todayStr);
  const billingUrl = resolvePortalBillingUrl(env);
  const emailEnabled = sendEmailFn !== sendB2bBillingReminderEmail || isEmailDeliveryConfigured(env);

  const tenants = listTenants(dataDir);
  let checked = 0;
  let sent = 0;
  let skipped = 0;

  for (const tenant of tenants) {
    if (!tenant || tenant.status === 'suspended') continue;
    checked++;

    const targets = [];
    if (tenant.status === 'trial' && tenant.trialEndsAt) {
      targets.push({ kind: 'trial', iso: tenant.trialEndsAt });
    }
    if ((tenant.status === 'active' || tenant.status === 'past_due') && tenant.nextBillingAt) {
      // Se o cliente cancelou a renovação voluntariamente, não envia lembretes pré-vencimento
      const targetMs = utcDayStartMs(tenant.nextBillingAt);
      const isBeforeDue = Number.isFinite(targetMs) && targetMs > todayStartMs;
      if (!(tenant.cancelAtPeriodEnd && isBeforeDue)) {
        targets.push({ kind: 'billing', iso: tenant.nextBillingAt });
      }
    }

    for (const target of targets) {
      const targetStr = String(target.iso || '').slice(0, 10);
      const targetDayMs = utcDayStartMs(targetStr);
      if (!Number.isFinite(targetDayMs)) continue;

      const deltaDays = Math.round((targetDayMs - todayStartMs) / 86400000);
      const stageKey = DUNNING_OFFSETS.get(deltaDays);
      if (!stageKey) continue;

      const referenceDate = `${target.kind}:${targetStr}`;
      const channels = [];
      if (tenant.ownerEmail && emailEnabled) channels.push('email');
      if (tenant.phone) channels.push('whatsapp');
      if (channels.length === 0) {
        skipped++;
        continue;
      }

      const ins = inst.stmts.insertBillingDunningIgnore.run(
        tenant.id,
        referenceDate,
        stageKey,
        channels.join('+'),
        nowMs
      );
      if (ins.changes !== 1) {
        skipped++;
        continue;
      }

      const emailStage = target.kind === 'trial'
        ? (deltaDays > 0 ? 'trial_due_soon' : 'trial_overdue')
        : (deltaDays > 0 ? 'due_soon' : 'overdue');

      let deliveredAny = false;
      if (tenant.ownerEmail && emailEnabled) {
        try {
          const emailRes = await sendEmailFn({
            to: tenant.ownerEmail,
            ownerName: tenant.ownerName || tenant.name,
            gymName: tenant.name,
            stage: emailStage,
            daysRemainingOrOverdue: Math.abs(deltaDays),
            billingUrl,
            env
          });
          if (emailRes?.ok !== false) deliveredAny = true;
        } catch (err) {
          console.error(`Dunning email error (${tenant.id} ${stageKey}):`, err?.message || err);
        }
      }

      const targetPhone = tenant.phone || tenant.branding?.contactPhone || '';
      if (targetPhone) {
        try {
          const evolution = resolveTenantEvolutionSettings(dataDir, tenant.id);
          const waMsg = buildDunningWhatsAppMessage({
            tenant,
            kind: target.kind,
            deltaDays,
            billingUrl
          });
          const waRes = await dispatchWhatsAppFn({
            dataDir,
            tenantId: tenant.id,
            tenantSettings: { ...(tenant.settings || {}), ...evolution },
            kind: 'manual',
            recipientName: tenant.ownerName || tenant.name,
            phone: targetPhone,
            message: waMsg,
            dedupKey: `dunning:${tenant.id}:${referenceDate}:${stageKey}`
          });
          if (waRes?.ok && !waRes?.skipped) deliveredAny = true;
        } catch (err) {
          console.error(`Dunning WhatsApp error (${tenant.id} ${stageKey}):`, err?.message || err);
        }
      }

      if (deliveredAny) {
        sent++;
        audit(null, 'saas.billing.dunning_sent', {
          tenantId: tenant.id,
          msg: `${tenant.id} ${referenceDate} ${stageKey} (${channels.join('+')})`
        });
      }
    }
  }

  return { checked, sent, skipped };
}

/**
 * Inicia o job diário de régua de cobrança (`.unref()` para não prender shutdown).
 */
export function startBillingDunningJob({
  dataDir,
  audit = () => {},
  intervalMs = 24 * 60 * 60 * 1000,
  env = process.env
} = {}) {
  const timer = setInterval(() => {
    runBillingDunningTick({ dataDir, audit, env }).catch(err => {
      console.error('billing dunning tick:', err?.message || err);
    });
  }, Math.max(1000, Number(intervalMs) || 24 * 60 * 60 * 1000));
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}
