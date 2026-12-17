/**
 * api/email.js
 *
 * Módulo de Verificação de Identidade Dual-Channel (E-mail + WhatsApp) e Dispositivo Confiável (OTP 6 dígitos)
 * para o Ecossistema Rit.
 *
 * Suporta envio de códigos de verificação de 6 dígitos por:
 *   1. Resend HTTP API (`RESEND_API_KEY` + `EMAIL_FROM`) — sem necessidade de servidor SMTP próprio.
 *   2. SMTP direto sobre TLS/STARTTLS (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) —
 *      compatível com Gmail (Senha de App), Hostinger, Titan, Zoho e Amazon SES sem dependências externas.
 *   3. WhatsApp via Evolution API (`dispatchWhatsAppWithRetry`) — entrega instantânea no celular do aluno.
 */

import crypto from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import { cleanWhatsAppPhone, dispatchWhatsAppWithRetry } from './whatsapp.js';
import {
  escapeHtml,
  buildEmailShell,
  buildVerificationEmail,
  buildB2bWelcomeEmail,
  buildB2bPaymentConfirmedEmail,
  buildB2bBillingReminderEmail,
  buildB2bSubscriptionCanceledEmail,
  buildStudentWelcomeInviteEmail,
  buildStaffWelcomeEmail,
  buildPasswordChangedEmail
} from './email-templates.js';

export {
  buildEmailShell,
  buildVerificationEmail,
  buildB2bWelcomeEmail,
  buildB2bPaymentConfirmedEmail,
  buildB2bBillingReminderEmail,
  buildB2bSubscriptionCanceledEmail,
  buildStudentWelcomeInviteEmail,
  buildStaffWelcomeEmail,
  buildPasswordChangedEmail
};

export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutos
export const MAX_OTP_ATTEMPTS = 5;
export const TRUSTED_DEVICE_DAYS = 90;

/**
 * Gera um código numérico criptograficamente seguro de 6 dígitos (100000..999999).
 */
export function generateOtpCode() {
  return String(crypto.randomInt(100000, 1000000));
}

/**
 * Calcula o hash HMAC-SHA256 do código OTP vinculado ao challengeId/email.
 */
export function hashOtpCode(code, secret, salt = '') {
  const clean = String(code || '').replace(/\D/g, '');
  return crypto
    .createHmac('sha256', String(secret || 'rit-otp-secret'))
    .update(`${salt}:${clean}`)
    .digest('hex');
}

/**
 * Compara o código OTP informado em tempo constante.
 */
export function verifyOtpCode(inputCode, expectedHash, secret, salt = '') {
  const clean = String(inputCode || '').replace(/\D/g, '');
  if (clean.length !== 6 || !expectedHash) return false;
  const actualHash = hashOtpCode(clean, secret, salt);
  const a = Buffer.from(actualHash, 'utf8');
  const b = Buffer.from(String(expectedHash), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Emite um token criptografado de Dispositivo Confiável (`trustedDeviceToken`)
 * vinculado ao ID do usuário, ao `deviceId` do aparelho e ao `sessionVersion` (`user.sv`).
 * Se o aluno trocar a senha ou encerrar todas as sessões, `user.sv` muda e invalida o token.
 */
export function makeTrustedDeviceToken(user, deviceId, secret) {
  if (!user?.id || !secret) return null;
  const cleanDev = String(deviceId || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'default';
  const ver = Number(user.sv || 0);
  const exp = Date.now() + TRUSTED_DEVICE_DAYS * 86400000;
  const payload = `td.${user.id}.${cleanDev}.${ver}.${exp}`;
  const mac = crypto.createHmac('sha256', String(secret)).update(payload).digest('base64url');
  return `${payload}.${mac}`;
}

/**
 * Verifica se o `trustedDeviceToken` apresentado pelo aparelho é válido para o usuário atual.
 */
export function verifyTrustedDeviceToken(token, user, deviceId, secret) {
  if (!token || typeof token !== 'string' || !user?.id || !secret) return false;
  const lastDot = token.lastIndexOf('.');
  if (lastDot < 0) return false;
  const payload = token.slice(0, lastDot);
  const mac = token.slice(lastDot + 1);
  const expectedMac = crypto.createHmac('sha256', String(secret)).update(payload).digest('base64url');
  try {
    const a = Buffer.from(mac, 'utf8');
    const b = Buffer.from(expectedMac, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  } catch {
    return false;
  }
  const parts = payload.split('.');
  if (parts.length !== 5 || parts[0] !== 'td') return false;
  const [, uid, dev, verStr, expStr] = parts;
  const cleanDev = String(deviceId || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'default';
  if (uid !== String(user.id)) return false;
  if (dev !== cleanDev) return false;
  if (Number(verStr) !== Number(user.sv || 0)) return false;
  if (Number(expStr) <= Date.now()) return false;
  return true;
}

/**
 * Mascara um e-mail para exibição segura na tela (ex.: `jo***@gmail.com`).
 */
export function maskEmailAddress(email) {
  const clean = String(email || '').trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

/**
 * Mascara um telefone para exibição segura na tela (ex.: `(11) 9****-4321`).
 */
export function maskPhoneNumber(phone) {
  const digits = cleanWhatsAppPhone(phone);
  if (!digits || digits.length < 8) return '';
  const last4 = digits.slice(-4);
  if (digits.startsWith('55') && digits.length >= 12) {
    const ddd = digits.slice(2, 4);
    return `(${ddd}) 9****-${last4}`;
  }
  return `****-${last4}`;
}

/**
 * Verifica se há provedor de e-mail transacional configurado (Resend API ou SMTP).
 */
export function isEmailProviderConfigured(env = process.env) {
  const resendKey = String(env?.RESEND_API_KEY || '').trim();
  if (resendKey && !/^(test|mock|changeme|placeholder)$/i.test(resendKey)) return true;
  const smtpUser = String(env?.SMTP_USER || '').trim();
  const smtpPass = String(env?.SMTP_PASS || '').trim();
  if (smtpUser && smtpPass) return true;
  return false;
}
export const isEmailDeliveryConfigured = isEmailProviderConfigured;

/**
 * Formata a mensagem de WhatsApp com o código de verificação de 6 dígitos.
 */
export function formatVerificationWhatsAppMessage({
  code,
  studentName = 'Aluno(a)',
  tenantName = 'Rit',
  purpose = 'login'
} = {}) {
  const firstName = String(studentName || 'Aluno(a)').trim().split(/\s+/)[0] || 'Aluno(a)';
  const gym = String(tenantName || 'Rit').trim() || 'Rit';
  const actionLabel = purpose === 'register'
    ? 'confirmar a criação da sua conta'
    : purpose === 'reset'
      ? 'redefinir a senha da sua conta'
      : 'autorizar o acesso neste aparelho';

  return [
    `🔐 *Código de Verificação — ${gym}*`,
    ``,
    `Olá, *${firstName}*!`,
    `Use o código de 6 dígitos abaixo para ${actionLabel} no aplicativo *Rit*:`,
    ``,
    `*${code}*`,
    ``,
    `⏳ _Este código expira em 10 minutos. Por segurança, nunca compartilhe este código._`
  ].join('\n');
}

/**
 * Envia e-mail via SMTP TLS direto (porta 465) ou STARTTLS (porta 587/25) usando `node:net` e `node:tls`
 * (compatível com OCI Email Delivery, Mailcow, Gmail App Password, Titan, Hostinger, Zoho e Amazon SES).
 */
export function sendSmtpTlsMail({
  host,
  port = 465,
  user,
  pass,
  from,
  to,
  subject,
  html,
  textBody,
  timeoutMs = 12000,
  useStartTls: useStartTlsOpt = null,
  _connectPlain = net.connect,
  _connectTls = tls.connect
}) {
  return new Promise((resolve) => {
    let settled = false;
    const numericPort = Number(port) || 465;
    const useStartTls = typeof useStartTlsOpt === 'boolean' ? useStartTlsOpt : (numericPort === 587 || numericPort === 25);
    let activeSocket = null;

    const finish = res => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };

    const timer = setTimeout(() => {
      try { activeSocket?.destroy(); } catch { /* ignore */ }
      finish({ ok: false, provider: 'smtp', error: 'Tempo esgotado ao conectar ao servidor SMTP' });
    }, timeoutMs);

    let step = useStartTls ? -2 : 0;
    let buf = '';
    let authMechs = '';
    const sendLine = line => activeSocket?.write(String(line || '').replace(/[\r\n]+/g, ' ') + '\r\n');
    const cleanHeaderName = v => String(v || '').replace(/[\r\n\x00-\x1f\x7f<>\\"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Rit';
    const cleanAddr = v => {
      const s = String(v || '').replace(/[\r\n\x00-\x1f\x7f<>]/g, '').trim();
      return s && s.length <= 254 && !/\s/.test(s) && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) ? s : '';
    };
    const rawFrom = String(from || '').replace(/[\r\n\x00-\x1f\x7f]/g, ' ').trim();
    const angleMatch = /<([^<>]+)>\s*$/.exec(rawFrom);
    const fromAddr = cleanAddr(angleMatch ? angleMatch[1] : rawFrom) || cleanAddr(user);
    const fromHeader = angleMatch && fromAddr
      ? `${cleanHeaderName(rawFrom.slice(0, angleMatch.index))} <${fromAddr}>`
      : (fromAddr ? `Rit <${fromAddr}>` : '');
    const fromDomain = (fromAddr.split('@')[1] || 'treinerit.com.br').replace(/[^a-zA-Z0-9.-]/g, '') || 'treinerit.com.br';
    const toAddr = cleanAddr(to);
    if (!fromAddr || !toAddr) {
      finish({ ok: false, provider: 'smtp', error: 'Endereço de remetente ou destinatário SMTP inválido' });
      return;
    }
    const dotStuff = s => String(s || '').replace(/\r\n|\r|\n/g, '\r\n').replace(/(^|\n)\./g, '$1..');

    const handleError = err => {
      finish({ ok: false, provider: 'smtp', error: err?.message || 'Erro de conexão SMTP' });
    };

    const handleData = chunk => {
      buf += chunk.toString('utf8');
      const lines = buf.split('\r\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (/^250[- ]AUTH[ =]/i.test(line)) {
          authMechs += ' ' + line.toUpperCase();
        }
        if (!/^\d{3} /.test(line)) continue;
        const code = Number(line.slice(0, 3));
        if (code >= 400) {
          try { sendLine('QUIT'); activeSocket?.end(); } catch { /* ignore */ }
          finish({ ok: false, provider: 'smtp', error: `SMTP ${line}` });
          return;
        }
        if (step === -2 && code === 220) {
          step = -1;
          authMechs = '';
          sendLine(`EHLO ${fromDomain}`);
        } else if (step === -1 && code === 250) {
          step = -0.5;
          sendLine('STARTTLS');
        } else if (step === -0.5 && code === 220) {
          step = 1;
          authMechs = '';
          const plainSocket = activeSocket;
          plainSocket.removeListener('data', handleData);
          plainSocket.removeListener('error', handleError);
          buf = '';
          const tlsSocket = _connectTls({
            socket: plainSocket,
            servername: host,
            rejectUnauthorized: true
          });
          activeSocket = tlsSocket;
          tlsSocket.on('error', handleError);
          tlsSocket.on('data', handleData);
          tlsSocket.once('secureConnect', () => {
            sendLine(`EHLO ${fromDomain}`);
          });
          return;
        } else if (step === 0 && code === 220) {
          step = 1;
          authMechs = '';
          sendLine(`EHLO ${fromDomain}`);
        } else if (step === 1 && code === 250) {
          if (/\bPLAIN\b/.test(authMechs) || !/\bLOGIN\b/.test(authMechs)) {
            step = 4;
            const plainToken = Buffer.from(`\u0000${String(user)}\u0000${String(pass)}`, 'utf8').toString('base64');
            sendLine(`AUTH PLAIN ${plainToken}`);
          } else {
            step = 2;
            sendLine('AUTH LOGIN');
          }
        } else if (step === 2 && code === 334) {
          step = 3;
          sendLine(Buffer.from(String(user), 'utf8').toString('base64'));
        } else if (step === 3 && code === 334) {
          step = 4;
          sendLine(Buffer.from(String(pass), 'utf8').toString('base64'));
        } else if (step === 4 && code === 235) {
          step = 5;
          sendLine(`MAIL FROM:<${fromAddr}>`);
        } else if (step === 5 && code === 250) {
          step = 6;
          sendLine(`RCPT TO:<${toAddr}>`);
        } else if (step === 6 && code === 250) {
          step = 7;
          sendLine('DATA');
        } else if (step === 7 && code === 354) {
          step = 8;
          const boundary = 'rit_mime_' + crypto.randomBytes(8).toString('hex');
          const msgId = `<${crypto.randomBytes(12).toString('hex')}@${fromDomain}>`;
          const cleanSubj = String(subject || '').replace(/[\r\n]+/g, ' ').trim();
          const msg = [
            `From: ${fromHeader}`,
            `To: <${toAddr}>`,
            `Date: ${new Date().toUTCString()}`,
            `Message-ID: ${msgId}`,
            `Subject: =?UTF-8?B?${Buffer.from(cleanSubj, 'utf8').toString('base64')}?=`,
            `MIME-Version: 1.0`,
            `Content-Type: multipart/alternative; boundary="${boundary}"`,
            ``,
            `--${boundary}`,
            `Content-Type: text/plain; charset=UTF-8`,
            `Content-Transfer-Encoding: 8bit`,
            ``,
            dotStuff(textBody),
            `--${boundary}`,
            `Content-Type: text/html; charset=UTF-8`,
            `Content-Transfer-Encoding: 8bit`,
            ``,
            dotStuff(html),
            `--${boundary}--`,
            `.`
          ].join('\r\n');
          activeSocket?.write(msg + '\r\n');
        } else if (step === 8 && code === 250) {
          step = 9;
          try { sendLine('QUIT'); activeSocket?.end(); } catch { /* ignore */ }
          finish({ ok: true, provider: 'smtp' });
        }
      }
    };

    activeSocket = useStartTls
      ? _connectPlain({ host, port: numericPort })
      : _connectTls({ host, port: numericPort, servername: host, rejectUnauthorized: true });

    activeSocket.on('error', handleError);
    activeSocket.on('data', handleData);
  });
}

/**
 * Envia qualquer e-mail transacional via Resend API ou SMTP TLS/STARTTLS (zero dependências externas).
 */
export async function sendTransactionalEmail({
  to,
  subject,
  text = '',
  html = '',
  senderName = 'Rit',
  env = process.env
} = {}) {
  const cleanTo = String(to || '').trim().toLowerCase();
  if (!cleanTo || !cleanTo.includes('@')) {
    return { ok: false, provider: 'none', error: 'E-mail de destino inválido' };
  }

  const cleanSubject = String(subject || '').trim();
  if (!cleanSubject) {
    return { ok: false, provider: 'none', error: 'Assunto do e-mail é obrigatório' };
  }

  const textBody = String(text || '').trim() || String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const htmlBody = String(html || '').trim()
    || `<!DOCTYPE html><html lang="pt-BR"><body style="font-family:sans-serif;white-space:pre-wrap;">${escapeHtml(textBody)}</body></html>`;

  const sender = String(senderName || 'Rit')
    .replace(/[\r\n\x00-\x1f\x7f<>\\"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'Rit';
  const resendKey = String(env?.RESEND_API_KEY || '').trim();
  const fromAddress = String(env?.EMAIL_FROM || env?.SMTP_FROM || `${sender} <noreply@treinerit.com.br>`).trim();

  if (resendKey && !/^(test|mock|changeme|placeholder)$/i.test(resendKey)) {
    try {
      const res = await fetch(String(env?.RESEND_API_URL || 'https://api.resend.com/emails'), {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${resendKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [cleanTo],
          subject: cleanSubject,
          html: htmlBody,
          text: textBody
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        return { ok: true, provider: 'resend', id: data?.id || null };
      }
      return { ok: false, provider: 'resend', error: data?.message || `HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, provider: 'resend', error: err?.message || 'Falha de rede Resend API' };
    }
  }

  const smtpUser = String(env?.SMTP_USER || '').trim();
  const smtpPass = String(env?.SMTP_PASS || '').trim();
  if (smtpUser && smtpPass) {
    const smtpHost = String(env?.SMTP_HOST || 'smtp.gmail.com').trim();
    const smtpPort = Number(env?.SMTP_PORT || 465);
    const smtpFrom = String(env?.SMTP_FROM || env?.EMAIL_FROM || `${sender} <${smtpUser}>`).trim();
    return sendSmtpTlsMail({
      host: smtpHost,
      port: smtpPort,
      user: smtpUser,
      pass: smtpPass,
      from: smtpFrom,
      to: cleanTo,
      subject: cleanSubject,
      html: htmlBody,
      textBody
    });
  }

  return { ok: false, provider: 'unconfigured', error: 'Provedor de e-mail não configurado no servidor' };
}

/**
 * Envia o e-mail de boas-vindas B2B.
 */
export async function sendB2bWelcomeEmail({ to, ownerName, gymName, portalUrl, env = process.env } = {}) {
  const tpl = buildB2bWelcomeEmail({ ownerName, gymName, portalUrl });
  return sendTransactionalEmail({ to, ...tpl, senderName: 'Rit', env });
}

/**
 * Envia o e-mail de confirmação de pagamento B2B.
 */
export async function sendB2bPaymentConfirmedEmail({
  to,
  ownerName,
  planName,
  amountBrl,
  nextBillingAt,
  portalUrl,
  paymentMethod = '',
  env = process.env
} = {}) {
  const tpl = buildB2bPaymentConfirmedEmail({ ownerName, planName, amountBrl, nextBillingAt, portalUrl, paymentMethod });
  return sendTransactionalEmail({ to, ...tpl, senderName: 'Rit', env });
}

/**
 * Envia o e-mail de lembrete/régua de cobrança B2B.
 */
export async function sendB2bBillingReminderEmail({
  to,
  ownerName,
  gymName,
  stage,
  daysRemainingOrOverdue,
  billingUrl,
  env = process.env
} = {}) {
  const tpl = buildB2bBillingReminderEmail({ ownerName, gymName, stage, daysRemainingOrOverdue, billingUrl });
  return sendTransactionalEmail({ to, ...tpl, senderName: 'Rit', env });
}

/**
 * Envia o e-mail de confirmação de cancelamento de assinatura B2B.
 */
export async function sendB2bSubscriptionCanceledEmail({
  to,
  ownerName,
  gymName,
  accessUntil = '',
  billingUrl = '',
  env = process.env
} = {}) {
  const tpl = buildB2bSubscriptionCanceledEmail({ ownerName, gymName, accessUntil, billingUrl });
  return sendTransactionalEmail({ to, ...tpl, senderName: 'Rit', env });
}

/**
 * Envia o e-mail de convite e boas-vindas ao aluno recém-matriculado.
 */
export async function sendStudentWelcomeInviteEmail({
  to,
  studentName,
  gymName,
  trainerName = '',
  inviteCode = '',
  signupUrl = '',
  appUrl = '',
  env = process.env
} = {}) {
  const gym = String(gymName || 'Rit').trim() || 'Rit';
  const tpl = buildStudentWelcomeInviteEmail({ studentName, gymName: gym, trainerName, inviteCode, signupUrl, appUrl });
  return sendTransactionalEmail({ to, ...tpl, senderName: gym, env });
}

/**
 * Envia o e-mail de boas-vindas para professor/gerente adicionado à equipe.
 */
export async function sendStaffWelcomeEmail({
  to,
  memberName,
  memberEmail = '',
  gymName,
  role = 'trainer',
  invitedByName = '',
  portalUrl = '',
  env = process.env
} = {}) {
  const tpl = buildStaffWelcomeEmail({ memberName, memberEmail: memberEmail || to, gymName, role, invitedByName, portalUrl });
  return sendTransactionalEmail({ to, ...tpl, senderName: 'Rit', env });
}

/**
 * Envia o alerta de segurança informando que a senha da conta foi alterada.
 */
export async function sendPasswordChangedEmail({
  to,
  userName,
  tenantName = 'Rit',
  changedAt = new Date(),
  accountType = 'student',
  portalUrl = '',
  env = process.env
} = {}) {
  const gym = String(tenantName || 'Rit').trim() || 'Rit';
  const tpl = buildPasswordChangedEmail({ userName, tenantName: gym, changedAt, accountType, portalUrl });
  return sendTransactionalEmail({ to, ...tpl, senderName: gym, env });
}

/**
 * Envia o e-mail de verificação via Resend API ou SMTP TLS.
 */
export async function sendVerificationEmail({
  to,
  code,
  studentName = 'Aluno(a)',
  tenantName = 'Rit',
  purpose = 'login',
  env = process.env
} = {}) {
  const gym = String(tenantName || 'Rit').trim() || 'Rit';
  const tpl = buildVerificationEmail({ code, studentName, tenantName: gym, purpose });
  return sendTransactionalEmail({
    to,
    ...tpl,
    senderName: gym,
    env
  });
}

/**
 * Dispara o código de verificação de 6 dígitos em CANAL ÚNICO por tentativa (padrão grandes apps):
 * - Se `channel === 'auto'` (1ª tentativa): envia PRIMEIRO apenas por E-mail (quando configurado).
 *   Só faz fallback automático para o WhatsApp se o envio por E-mail não estiver configurado ou falhar.
 * - Se `channel === 'email'`: envia apenas por E-mail (com fallback para WhatsApp só se E-mail não estiver configurado).
 * - Se `channel === 'whatsapp'`: envia apenas por WhatsApp (Evolution API), exigindo entrega confirmada (`waRes.ok === true`).
 */
export async function dispatchDualChannelVerification({
  dataDir,
  tenant = null,
  tenantId = 'default',
  tenantName = '',
  tenantSettings = null,
  email = '',
  phone = '',
  studentName = 'Aluno(a)',
  code,
  purpose = 'login',
  channel = 'auto',
  preferredChannel = '',
  env = process.env
} = {}) {
  const effectiveChannel = preferredChannel || channel || 'auto';
  const effectiveTenantName = tenantName || tenant?.name || 'Rit';
  const effectiveTenantSettings = tenantSettings || tenant?.settings || {};
  const cleanPhone = cleanWhatsAppPhone(phone);
  const emailConfigured = isEmailProviderConfigured(env);
  const channelsSent = [];
  const errors = [];

  const trySendEmail = async () => {
    if (!email || !emailConfigured) return false;
    const emailRes = await sendVerificationEmail({
      to: email,
      code,
      studentName,
      tenantName: effectiveTenantName,
      purpose,
      env
    });
    if (emailRes.ok) {
      channelsSent.push('email');
      return true;
    }
    if (emailRes.error) errors.push(`email: ${emailRes.error}`);
    return false;
  };

  const trySendWhatsApp = async () => {
    if (!cleanPhone) {
      errors.push('whatsapp: Telefone não cadastrado');
      return false;
    }
    try {
      const waMsg = formatVerificationWhatsAppMessage({
        code,
        studentName,
        tenantName: effectiveTenantName,
        purpose
      });
      const waRes = await dispatchWhatsAppWithRetry({
        dataDir,
        tenantId,
        kind: 'auth_otp',
        recipientName: studentName,
        phone: cleanPhone,
        message: waMsg,
        tenantSettings: effectiveTenantSettings
      });
      if (waRes.ok) {
        channelsSent.push('whatsapp');
        return true;
      }
      if (waRes.error) {
        errors.push(`whatsapp: ${waRes.error}`);
      } else {
        errors.push('whatsapp: WhatsApp indisponível no momento');
      }
      return false;
    } catch (err) {
      errors.push(`whatsapp: ${err?.message || 'erro'}`);
      return false;
    }
  };

  if (effectiveChannel === 'whatsapp') {
    await trySendWhatsApp();
  } else if (effectiveChannel === 'email') {
    const emailOk = await trySendEmail();
    if (!emailOk && !emailConfigured && cleanPhone) {
      await trySendWhatsApp();
    }
  } else {
    // 'auto': padrão de mercado — envia APENAS no E-mail primeiro;
    // só faz fallback automático para o WhatsApp se o e-mail não estiver configurado ou falhar.
    const emailOk = await trySendEmail();
    if (!emailOk && cleanPhone) {
      await trySendWhatsApp();
    }
  }

  // Se nenhum provedor externo estiver configurado (ex.: ambiente local de desenvolvimento/teste),
  // marca o canal virtual 'email' como simulado para permitir fluxo completo de UX.
  if (channelsSent.length === 0 && env?.NODE_ENV !== 'production' && effectiveChannel !== 'whatsapp') {
    channelsSent.push(cleanPhone && !emailConfigured ? 'whatsapp' : 'email');
  }

  return {
    ok: channelsSent.length > 0,
    primaryChannel: channelsSent[0] || null,
    channelsSent,
    maskedEmail: maskEmailAddress(email),
    maskedPhone: maskPhoneNumber(cleanPhone),
    hasPhone: Boolean(cleanPhone),
    emailConfigured,
    errors
  };
}
