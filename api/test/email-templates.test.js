import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildVerificationEmail,
  buildB2bWelcomeEmail,
  buildB2bPaymentConfirmedEmail,
  buildB2bBillingReminderEmail,
  buildB2bSubscriptionCanceledEmail,
  buildStudentWelcomeInviteEmail,
  buildStaffWelcomeEmail,
  buildPasswordChangedEmail
} from '../email.js';

const ALL_COMMON_CHECKS = (tpl, name) => {
  assert.ok(tpl.subject && tpl.subject.length > 5, `${name}: subject obrigatório`);
  assert.ok(tpl.text && tpl.text.length > 20, `${name}: text fallback obrigatório`);
  assert.ok(tpl.html && tpl.html.includes('<!DOCTYPE html>'), `${name}: HTML completo obrigatório`);
  assert.ok(tpl.html.includes('https://treinerit.com.br/landing/rit-logo-neon.png'), `${name}: logo oficial Rit`);
  assert.ok(tpl.html.includes('#D0FF00'), `${name}: destaque oficial Rit #D0FF00`);
  assert.ok(tpl.html.includes('role="presentation"'), `${name}: layout table-based compatível com clientes de e-mail`);
  assert.ok(tpl.html.includes('display:none;max-height:0;overflow:hidden'), `${name}: preheader oculto presente`);
  assert.ok(!tpl.html.includes('<script>'), `${name}: sem script XSS`);
  assert.ok(!tpl.html.includes('javascript:'), `${name}: sem link javascript:`);
};

test('Design system de e-mails Rit: OTP (register, login, reset) gera 6 caixas de dígitos e escapa XSS', () => {
  for (const purpose of ['register', 'login', 'reset']) {
    const tpl = buildVerificationEmail({
      code: '482915',
      studentName: '<script>alert(1)</script> Lucas',
      tenantName: 'Iron Power',
      purpose
    });
    ALL_COMMON_CHECKS(tpl, `otp:${purpose}`);
    assert.match(tpl.subject, /482915/);
    for (const d of ['4', '8', '2', '9', '1', '5']) {
      assert.ok(tpl.html.includes(`>\n        ${d}\n      </div>`), `otp:${purpose} contém dígito ${d}`);
    }
    assert.match(tpl.html, /10 minutos/);
  }
});

test('Design system de e-mails Rit: Boas-vindas B2B (Trial 14 dias) inclui stepper de 3 passos e sanitiza URL', () => {
  const tpl = buildB2bWelcomeEmail({
    ownerName: '<b>Carlos</b> Silva',
    gymName: 'Academia Força & Ritmo',
    portalUrl: 'javascript:alert(1)'
  });
  ALL_COMMON_CHECKS(tpl, 'b2b_welcome');
  assert.match(tpl.subject, /Bem-vindo\(a\) ao Rit/);
  assert.match(tpl.html, /14 dias/);
  assert.match(tpl.html, /O que fazer nos primeiros 5 minutos/);
  assert.match(tpl.html, /https:\/\/painel\.treinerit\.com\.br/);
});

test('Design system de e-mails Rit: Pagamento confirmado exibe recibo BRL formatado', () => {
  const tpl = buildB2bPaymentConfirmedEmail({
    ownerName: 'Ana Paula',
    planName: 'Pro',
    amountBrl: 269,
    paymentMethod: 'PIX',
    nextBillingAt: '2026-12-28T12:00:00.000Z',
    portalUrl: 'https://painel.treinerit.com.br/painel/billing'
  });
  ALL_COMMON_CHECKS(tpl, 'b2b_payment');
  assert.match(tpl.subject, /Pagamento confirmado — Plano Pro/);
  assert.match(tpl.text, /269,00/);
  assert.match(tpl.html, /269,00/);
  assert.match(tpl.html, /PIX/);
  assert.match(tpl.html, /28\/12\/2026/);
});

test('Design system de e-mails Rit: Régua de cobrança cobre todos os 5 estágios visuais', () => {
  const cases = [
    { stage: 'trial_due_soon', days: 5, subjectRe: /5 dia\(s\)/ },
    { stage: 'trial_due_soon', days: 1, subjectRe: /1 dia\(s\)/, htmlRe: /Falta 1 dia para o fim do teste/ },
    { stage: 'trial_due_soon', days: 0, subjectRe: /termina hoje/ },
    { stage: 'trial_overdue', days: 1, subjectRe: /encerrado há 1 dia\(s\)/ },
    { stage: 'due_soon', days: 5, subjectRe: /Lembrete de renovação em 5 dia\(s\)/ },
    { stage: 'due_today', days: 0, subjectRe: /vence hoje/ },
    { stage: 'overdue', days: 3, subjectRe: /Fatura em atraso \(3 dia\(s\)\)/ }
  ];
  for (const c of cases) {
    const tpl = buildB2bBillingReminderEmail({
      ownerName: 'Nicolas',
      gymName: 'Studio Rit',
      stage: c.stage,
      daysRemainingOrOverdue: c.days,
      billingUrl: 'https://painel.treinerit.com.br/painel/billing'
    });
    ALL_COMMON_CHECKS(tpl, `billing:${c.stage}:${c.days}`);
    assert.match(tpl.subject, c.subjectRe);
    if (c.htmlRe) assert.match(tpl.html, c.htmlRe);
  }
});

test('Design system de e-mails Rit: Cancelamento, Convite Aluno, Equipe (sem senha) e Alerta de Senha', () => {
  const canceled = buildB2bSubscriptionCanceledEmail({
    ownerName: 'Mariana',
    gymName: 'Box Norte',
    accessUntil: '2026-12-30T12:00:00.000Z',
    billingUrl: 'https://painel.treinerit.com.br/painel/billing'
  });
  ALL_COMMON_CHECKS(canceled, 'b2b_canceled');
  assert.match(canceled.html, /30\/12\/2026/);
  assert.match(canceled.html, /Nenhuma/);

  const stuInvite = buildStudentWelcomeInviteEmail({
    studentName: 'João Pedro',
    gymName: 'Iron Power Matriz',
    trainerName: 'Carlos Eduardo',
    inviteCode: 'RIT-9988',
    signupUrl: 'https://app.treinerit.com.br/?invite=RIT-9988'
  });
  ALL_COMMON_CHECKS(stuInvite, 'student_invite');
  assert.match(stuInvite.html, /RIT-9988/);
  assert.match(stuInvite.html, /Iron Power Matriz/);

  const staff = buildStaffWelcomeEmail({
    memberName: 'Fernanda Costa',
    memberEmail: 'fernanda@ironpower.com.br',
    gymName: 'Iron Power Matriz',
    role: 'gym_manager',
    invitedByName: 'Carlos Eduardo',
    portalUrl: 'https://painel.treinerit.com.br'
  });
  ALL_COMMON_CHECKS(staff, 'staff_welcome');
  assert.match(staff.html, /Gerente da Academia/);
  assert.match(staff.html, /não enviamos senhas por e-mail/i);

  const pwChanged = buildPasswordChangedEmail({
    userName: 'Rafael Costa',
    tenantName: 'Iron Power Matriz',
    changedAt: '2026-11-28T14:30:00.000Z',
    accountType: 'student'
  });
  ALL_COMMON_CHECKS(pwChanged, 'password_changed');
  assert.match(pwChanged.html, /28\/11\/2026/);
  assert.match(pwChanged.html, /Encerradas por segurança/);
});
