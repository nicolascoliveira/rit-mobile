/**
 * api/email-templates.js
 *
 * Design system de e-mails transacionais do Ecossistema Rit.
 * Inspirado nos padrões de grandes SaaS (Stripe, Linear, Apple, Nubank) e na
 * biblioteca BRIX Agency:
 *   - Layout 100% table-based com CSS inline (compatível com Gmail, Apple Mail,
 *     Outlook Web/Desktop e Mailcow/SOGo, sem dependências externas).
 *   - Moldura clara de alta legibilidade (#FFFFFF sobre #F3F4F6) com cabeçalho
 *     assinatura escuro Rit (#0A0B0D + faixa superior #D0FF00 + logo oficial).
 *   - Preheader oculto em todos os e-mails para resumo limpo na caixa de entrada.
 *   - Escaping estrito contra XSS e validação de URLs HTTP/HTTPS.
 */

export const RIT_LOGO_URL = 'https://treinerit.com.br/landing/rit-logo-neon.png';
export const RIT_SITE_URL = 'https://treinerit.com.br';
export const RIT_PORTAL_URL = 'https://painel.treinerit.com.br';
export const RIT_APP_URL = 'https://app.treinerit.com.br';
export const RIT_SUPPORT_EMAIL = 'contato@treinerit.com.br';

const FONT_STACK = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const MONO_STACK = "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace";

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[ch]);
}

export function safeHttpUrl(rawUrl, fallback = RIT_PORTAL_URL) {
  const candidate = String(rawUrl || '').trim();
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch { /* ignore */ }
  return fallback;
}

export function formatBrlAmount(amountBrl) {
  const num = Number(amountBrl);
  if (!Number.isFinite(num)) return String(amountBrl || 'R$ 0,00');
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(num);
}

export function formatDatePtBr(dateValue) {
  if (!dateValue) return '';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return String(dateValue);
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Sao_Paulo'
  }).format(d);
}

export function formatDateTimePtBr(dateValue) {
  const d = dateValue ? new Date(dateValue) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo'
  }).format(d);
}

function firstNameOf(rawName, fallback = 'Cliente') {
  const clean = String(rawName || fallback).trim() || fallback;
  return clean.split(/\s+/)[0] || clean;
}

function badgePalette(tone = 'neutral') {
  switch (tone) {
    case 'lime':
      return { bg: '#181C0E', border: '#3A4A10', text: '#D0FF00', dot: '#D0FF00' };
    case 'success':
      return { bg: '#ECFDF5', border: '#A7F3D0', text: '#065F46', dot: '#10B981' };
    case 'warning':
      return { bg: '#FFFBEB', border: '#FDE68A', text: '#92400E', dot: '#F59E0B' };
    case 'danger':
      return { bg: '#FFF1F2', border: '#FECDD3', text: '#BE123C', dot: '#E11D48' };
    case 'info':
      return { bg: '#EFF6FF', border: '#BFDBFE', text: '#1D4ED8', dot: '#2563EB' };
    default:
      return { bg: '#F3F4F6', border: '#E5E7EB', text: '#374151', dot: '#6B7280' };
  }
}

function renderStatusPill(label, tone = 'neutral') {
  if (!label) return '';
  const p = badgePalette(tone);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;">
    <tr>
      <td style="background:${p.bg};border:1px solid ${p.border};border-radius:999px;padding:5px 12px;font-family:${FONT_STACK};font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${p.text};line-height:1.2;">
        <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${p.dot};vertical-align:middle;margin-right:6px;"></span>${escapeHtml(label)}
      </td>
    </tr>
  </table>`;
}

function renderHeaderBadge(label, tone = 'dark') {
  if (!label) return '';
  const map = {
    lime: { bg: '#21290C', border: '#465814', text: '#D0FF00' },
    danger: { bg: '#3B1119', border: '#7F1D1D', text: '#FDA4AF' },
    warning: { bg: '#332207', border: '#78350F', text: '#FCD34D' },
    success: { bg: '#082F22', border: '#065F46', text: '#6EE7B7' },
    dark: { bg: '#181A1F', border: '#2C303A', text: '#D4D4D8' }
  };
  const s = map[tone] || map.dark;
  return `<span style="display:inline-block;white-space:nowrap;background:${s.bg};border:1px solid ${s.border};border-radius:999px;padding:5px 10px;font-family:${FONT_STACK};font-size:10px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:${s.text};line-height:1.2;">${escapeHtml(label)}</span>`;
}

function renderKeyValueCard(rows = []) {
  const cleanRows = (rows || []).filter(r => Array.isArray(r) && r.length >= 2 && String(r[1] ?? '').trim() !== '');
  if (!cleanRows.length) return '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;border-spacing:0;background:#F8FAFC;border:1px solid #E5E7EB;border-radius:12px;margin:20px 0 22px;overflow:hidden;">
    ${cleanRows.map(([label, val, highlight], idx) => {
      const borderBottom = idx < cleanRows.length - 1 ? 'border-bottom:1px solid #E5E7EB;' : '';
      const valColor = highlight === 'danger'
        ? '#BE123C'
        : highlight === 'success'
          ? '#065F46'
          : highlight === 'warning'
            ? '#92400E'
            : '#0A0B0D';
      return `<tr>
        <td width="40%" valign="top" style="padding:12px 14px;font-family:${FONT_STACK};font-size:13px;color:#6B7280;${borderBottom}">${escapeHtml(label)}</td>
        <td width="60%" align="right" valign="top" style="padding:12px 14px;font-family:${FONT_STACK};font-size:14px;font-weight:700;color:${valColor};text-align:right;word-break:break-word;overflow-wrap:anywhere;${borderBottom}">${escapeHtml(val)}</td>
      </tr>`;
    }).join('')}
  </table>`;
}

function renderNumberedStepsCard(heading, steps = []) {
  if (!steps.length) return '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#F8FAFC;border:1px solid #E5E7EB;border-radius:12px;margin:20px 0 24px;">
    <tr>
      <td style="padding:20px 20px 8px;font-family:${FONT_STACK};font-size:15px;font-weight:700;color:#0A0B0D;">
        ${escapeHtml(heading)}
      </td>
    </tr>
    ${steps.map((step, idx) => {
      const isFirst = idx === 0;
      const numBg = isFirst ? '#0A0B0D' : '#E5E7EB';
      const numColor = isFirst ? '#D0FF00' : '#4B5563';
      const padBottom = idx === steps.length - 1 ? '20px' : '14px';
      return `<tr>
        <td style="padding:6px 20px ${padBottom};">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td width="34" valign="top" style="padding-top:2px;">
                <div style="width:24px;height:24px;border-radius:999px;background:${numBg};color:${numColor};font-family:${FONT_STACK};font-size:12px;font-weight:800;line-height:24px;text-align:center;">
                  ${idx + 1}
                </div>
              </td>
              <td valign="top" style="font-family:${FONT_STACK};">
                <div style="font-size:14px;font-weight:700;color:#0A0B0D;line-height:1.4;margin:0 0 2px;">${escapeHtml(step.title)}</div>
                <div style="font-size:14px;color:#4B5563;line-height:1.5;margin:0;">${escapeHtml(step.description)}</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>`;
    }).join('')}
  </table>`;
}

function renderCalloutBox(textHtml, tone = 'info') {
  if (!textHtml) return '';
  const p = badgePalette(tone);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:${p.bg};border:1px solid ${p.border};border-radius:10px;margin:18px 0 22px;">
    <tr>
      <td style="padding:13px 16px;font-family:${FONT_STACK};font-size:14px;line-height:1.55;color:${p.text};">
        ${textHtml}
      </td>
    </tr>
  </table>`;
}

function renderPrimaryCta(label, url, { variant = 'lime', sublinkText = '' } = {}) {
  const safeUrl = url ? safeHttpUrl(url, '') : '';
  if (!safeUrl || !label) return '';
  const isLime = variant !== 'dark';
  const bg = isLime ? '#D0FF00' : '#0A0B0D';
  const border = isLime ? '#B8E000' : '#272A33';
  const color = isLime ? '#0A0B0D' : '#FFFFFF';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;margin:24px 0 18px;">
    <tr>
      <td align="center" bgcolor="${bg}" style="background:${bg};border:1px solid ${border};border-radius:10px;">
        <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" style="display:block;padding:15px 20px;font-family:${FONT_STACK};font-size:15px;font-weight:800;color:${color};text-decoration:none;text-align:center;letter-spacing:-0.01em;">
          ${escapeHtml(label)}
        </a>
      </td>
    </tr>
    ${sublinkText ? `<tr>
      <td align="center" style="padding-top:12px;font-family:${FONT_STACK};font-size:13px;color:#6B7280;line-height:1.5;">
        ${sublinkText}
      </td>
    </tr>` : ''}
  </table>`;
}

function renderOtpTiles(code, caption = 'CÓDIGO DE VERIFICAÇÃO') {
  const digits = String(code || '').replace(/\s+/g, '').split('');
  const cells = digits.map(ch => `
    <td align="center" style="padding:0 3px;">
      <div style="width:38px;height:48px;line-height:48px;background:#FFFFFF;border:1.5px solid #D1D5DB;border-radius:10px;font-family:${MONO_STACK};font-size:22px;font-weight:800;color:#0A0B0D;text-align:center;box-shadow:0 1px 2px rgba(10,11,13,0.06);">
        ${escapeHtml(ch)}
      </div>
    </td>`).join('');

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#F8FAFC;border:1px solid #E5E7EB;border-radius:14px;margin:22px 0 18px;">
    <tr>
      <td align="center" style="padding:18px 12px 10px;font-family:${FONT_STACK};font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#6B7280;">
        ${escapeHtml(caption)}
      </td>
    </tr>
    <tr>
      <td align="center" style="padding:4px 8px 20px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">
          <tr>${cells}</tr>
        </table>
      </td>
    </tr>
  </table>`;
}

/**
 * Shell mestre de e-mail do Ecossistema Rit (BRIX + Stripe + Linear).
 */
export function buildEmailShell({
  preheader = '',
  brandLabel = '',
  headerBadge = '',
  headerBadgeTone = 'dark',
  statusPill = '',
  statusTone = 'neutral',
  title = '',
  subtitleHtml = '',
  bodyHtml = '',
  fallbackUrl = '',
  footerNote = 'Dúvidas? Responda este e-mail ou fale com nosso suporte em contato@treinerit.com.br.',
  showLegalLinks = true
} = {}) {
  const safePreheader = escapeHtml(preheader || title);
  const safeFallbackUrl = fallbackUrl ? safeHttpUrl(fallbackUrl, '') : '';
  const year = new Date().getFullYear();
  const brandSub = brandLabel && brandLabel.toLowerCase() !== 'rit'
    ? `<div style="font-family:${FONT_STACK};font-size:12px;font-weight:600;color:#9CA3AF;margin-top:4px;">${escapeHtml(brandLabel)}</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="color-scheme" content="light only" />
  <title>${escapeHtml(title || 'Rit')}</title>
</head>
<body style="margin:0;padding:0;background:#F3F4F6;color:#111827;font-family:${FONT_STACK};-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:#F3F4F6;">
    ${safePreheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#F3F4F6;padding:20px 10px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;overflow:hidden;box-shadow:0 6px 24px rgba(10,11,13,0.06);">
          <!-- Faixa superior Rit Volt Lime -->
          <tr>
            <td style="height:4px;background:#D0FF00;font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Cabeçalho escuro de assinatura -->
          <tr>
            <td style="background:#0A0B0D;padding:20px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle" style="padding-right:10px;">
                    <a href="${RIT_SITE_URL}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:#D0FF00;font-family:${FONT_STACK};font-size:20px;font-weight:800;letter-spacing:-0.02em;">
                      <img src="${RIT_LOGO_URL}" alt="Rit" height="24" style="display:block;height:24px;width:auto;border:0;" />
                    </a>
                    ${brandSub}
                  </td>
                  <td align="right" valign="middle" style="white-space:nowrap;">
                    ${renderHeaderBadge(headerBadge, headerBadgeTone)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Conteúdo principal -->
          <tr>
            <td style="padding:28px 24px 20px;background:#FFFFFF;">
              ${renderStatusPill(statusPill, statusTone)}
              ${title ? `<h1 style="margin:0 0 12px;font-family:${FONT_STACK};font-size:23px;font-weight:800;line-height:1.25;letter-spacing:-0.025em;color:#0A0B0D;">${escapeHtml(title)}</h1>` : ''}
              ${subtitleHtml ? `<p style="margin:0 0 18px;font-family:${FONT_STACK};font-size:15px;line-height:1.6;color:#4B5563;">${subtitleHtml}</p>` : ''}
              ${bodyHtml}
            </td>
          </tr>

          ${safeFallbackUrl ? `<!-- Link alternativo clicável -->
          <tr>
            <td style="padding:0 24px 22px;background:#FFFFFF;">
              <div style="background:#F8FAFC;border:1px solid #E5E7EB;border-radius:10px;padding:12px 14px;font-family:${FONT_STACK};font-size:12px;line-height:1.5;color:#6B7280;word-break:break-all;">
                Se o botão acima não abrir, copie e cole este link no navegador:<br />
                <a href="${escapeHtml(safeFallbackUrl)}" target="_blank" rel="noopener noreferrer" style="color:#0A0B0D;font-weight:600;text-decoration:underline;">${escapeHtml(safeFallbackUrl)}</a>
              </div>
            </td>
          </tr>` : ''}

          <!-- Rodapé institucional -->
          <tr>
            <td style="padding:20px 24px 26px;background:#F9FAFB;border-top:1px solid #E5E7EB;">
              <p style="margin:0 0 10px;font-family:${FONT_STACK};font-size:13px;line-height:1.55;color:#6B7280;">
                ${escapeHtml(footerNote)}
              </p>
              ${showLegalLinks ? `<p style="margin:0 0 10px;font-family:${FONT_STACK};font-size:12px;line-height:1.5;color:#9CA3AF;">
                <a href="${RIT_PORTAL_URL}" target="_blank" rel="noopener noreferrer" style="color:#4B5563;text-decoration:none;font-weight:600;">Portal Rit</a>
                &nbsp;&middot;&nbsp;
                <a href="${RIT_SITE_URL}/termos" target="_blank" rel="noopener noreferrer" style="color:#6B7280;text-decoration:none;">Termos de Uso</a>
                &nbsp;&middot;&nbsp;
                <a href="${RIT_SITE_URL}/privacidade" target="_blank" rel="noopener noreferrer" style="color:#6B7280;text-decoration:none;">Privacidade</a>
                &nbsp;&middot;&nbsp;
                <a href="mailto:${RIT_SUPPORT_EMAIL}" style="color:#6B7280;text-decoration:none;">Suporte</a>
              </p>` : ''}
              <p style="margin:0;font-family:${FONT_STACK};font-size:12px;line-height:1.5;color:#9CA3AF;">
                &copy; ${year} Rit &middot; treinerit.com.br &middot; Gestão inteligente de treinos e alunos
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * 1. E-mail de Código de Verificação OTP (6 dígitos)
 * Inspirado no BRIX "2FA Code Display" + Apple/Linear.
 * Cobre 3 fluxos: 'register', 'login' e 'reset'.
 */
export function buildVerificationEmail({
  code,
  studentName = 'Aluno(a)',
  tenantName = 'Rit',
  purpose = 'login'
} = {}) {
  const firstName = firstNameOf(studentName, 'Aluno(a)');
  const gym = String(tenantName || 'Rit').trim() || 'Rit';
  const safeCode = String(code || '').trim();

  let headerBadge = 'Código de segurança';
  let statusPill = 'Verificação de acesso';
  let statusTone = 'info';
  let title = 'Confirme seu acesso neste aparelho';
  let intro = `Olá, <strong style="color:#0A0B0D;">${escapeHtml(firstName)}</strong>. Detectamos uma tentativa de acesso em um novo aparelho. Digite o código abaixo para continuar:`;
  let securityTip = 'Se você não tentou entrar agora, ignore este e-mail e considere atualizar sua senha no aplicativo.';
  let preheader = `${safeCode} é seu código de acesso ${gym}. Expira em 10 minutos.`;

  if (purpose === 'register') {
    headerBadge = 'Confirmação';
    statusPill = 'Novo cadastro';
    statusTone = 'success';
    title = 'Confirme seu cadastro';
    intro = `Olá, <strong style="color:#0A0B0D;">${escapeHtml(firstName)}</strong>. Falta só confirmar seu e-mail para ativar sua conta em <strong style="color:#0A0B0D;">${escapeHtml(gym)}</strong>. Digite o código de 6 dígitos abaixo:`;
    securityTip = 'Nunca compartilhe este código com ninguém. Nossa equipe jamais pede códigos por telefone ou mensagem.';
    preheader = `${safeCode} é seu código para confirmar o cadastro em ${gym}.`;
  } else if (purpose === 'reset') {
    headerBadge = 'Recuperação';
    statusPill = 'Redefinição de senha';
    statusTone = 'warning';
    title = 'Redefina a senha da sua conta';
    intro = `Olá, <strong style="color:#0A0B0D;">${escapeHtml(firstName)}</strong>. Recebemos um pedido para criar uma nova senha na sua conta. Use o código de 6 dígitos abaixo para prosseguir:`;
    securityTip = 'Não solicitou a troca de senha? Pode ignorar esta mensagem com tranquilidade, sua senha atual continua protegida.';
    preheader = `${safeCode} é seu código para redefinir sua senha no ${gym}.`;
  }

  const subject = `${safeCode} é o seu código de verificação ${gym}`;
  const text = [
    `Olá, ${firstName}!`,
    ``,
    `Seu código de verificação em ${gym} (Rit) é: ${safeCode}`,
    ``,
    `Este código expira em 10 minutos. Por segurança, não compartilhe este código com ninguém.`,
    ``,
    `Equipe Rit`
  ].join('\n');

  const bodyHtml = [
    renderOtpTiles(safeCode, 'CÓDIGO DE 6 DÍGITOS'),
    `<p style="margin:0 0 18px;font-family:${FONT_STACK};font-size:14px;color:#4B5563;text-align:center;">
      Este código expira em <strong style="color:#0A0B0D;">10 minutos</strong>.
    </p>`,
    renderCalloutBox(escapeHtml(securityTip), purpose === 'reset' ? 'warning' : 'neutral')
  ].join('');

  const html = buildEmailShell({
    preheader,
    brandLabel: gym !== 'Rit' ? `${gym} · Aplicativo Rit` : '',
    headerBadge,
    headerBadgeTone: purpose === 'reset' ? 'warning' : 'lime',
    statusPill,
    statusTone,
    title,
    subtitleHtml: intro,
    bodyHtml,
    footerNote: 'E-mail automático de segurança. Nunca compartilhe códigos de verificação.'
  });

  return { subject, text, html };
}

/**
 * 2. E-mail de Boas-Vindas B2B / Trial de 14 Dias Iniciado
 * Inspirado diretamente no BRIX "Trial Started" (node 18672-5121) + Linear/Notion.
 */
export function buildB2bWelcomeEmail({ ownerName = 'Gestor(a)', gymName = 'Sua Academia', portalUrl = '' } = {}) {
  const firstName = firstNameOf(ownerName, 'Gestor(a)');
  const gym = String(gymName || 'Sua Academia').trim() || 'Sua Academia';
  const url = safeHttpUrl(portalUrl);
  const subject = `Bem-vindo(a) ao Rit — ${gym}`;

  const text = [
    `Olá, ${firstName}!`,
    ``,
    `A conta de ${gym} no Rit foi criada com sucesso e seus 14 dias de teste gratuito já começaram.`,
    ``,
    `Primeiros passos recomendados no Portal de Gestão:`,
    `1. Personalize o nome, logotipo e cores da sua academia;`,
    `2. Cadastre ou importe sua base de alunos via CSV;`,
    `3. Conecte seu WhatsApp para notificações e acompanhamento automático.`,
    ``,
    `Acesse o portal: ${url}`,
    ``,
    `Equipe Rit`
  ].join('\n');

  const trialHighlight = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#0A0B0D;border-radius:12px;margin:18px 0 20px;">
    <tr>
      <td style="padding:18px 20px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td valign="middle">
              <div style="font-family:${FONT_STACK};font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#D0FF00;margin-bottom:4px;">Período de teste liberado</div>
              <div style="font-family:${FONT_STACK};font-size:16px;font-weight:700;color:#FFFFFF;">Acesso completo por 14 dias grátis</div>
            </td>
            <td align="right" valign="middle" width="76">
              <div style="display:inline-block;width:54px;height:54px;line-height:54px;border-radius:999px;border:2px solid #D0FF00;color:#D0FF00;font-family:${FONT_STACK};font-size:22px;font-weight:800;text-align:center;">
                14
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>`;

  const bodyHtml = [
    trialHighlight,
    renderKeyValueCard([
      ['Unidade / Operação', gym],
      ['Período de teste', '14 dias gratuitos', 'success']
    ]),
    renderNumberedStepsCard('O que fazer nos primeiros 5 minutos', [
      {
        title: 'Personalize a identidade da sua marca',
        description: 'Suba seu logotipo e escolha sua cor principal para entregar um aplicativo com a cara da sua operação.'
      },
      {
        title: 'Cadastre ou importe seus alunos',
        description: 'Adicione alunos individualmente ou importe sua planilha CSV em segundos com convite automático.'
      },
      {
        title: 'Prescreva fichas e acompanhe a frequência',
        description: 'Use mais de 5.600 exercícios ilustrados e receba alertas anti-evasão em tempo real.'
      }
    ]),
    renderPrimaryCta('Acessar Portal de Gestão', url)
  ].join('');

  const html = buildEmailShell({
    preheader: `Sua operação ${gym} está no ar com 14 dias grátis no Rit. Veja por onde começar.`,
    headerBadge: '14 dias grátis',
    headerBadgeTone: 'lime',
    statusPill: 'Teste ativo · 14 dias restantes',
    statusTone: 'success',
    title: `Tudo pronto para começar em ${gym}`,
    subtitleHtml: `Olá, <strong style="color:#0A0B0D;">${escapeHtml(firstName)}</strong>. A conta de <strong style="color:#0A0B0D;">${escapeHtml(gym)}</strong> no Rit foi criada com sucesso e todos os recursos do seu período de teste já estão liberados.`,
    bodyHtml,
    fallbackUrl: url
  });

  return { subject, text, html };
}

/**
 * 3. E-mail de Pagamento Confirmado / Recibo B2B
 * Inspirado no BRIX "Payment Successful" + Recibos Stripe.
 */
export function buildB2bPaymentConfirmedEmail({
  ownerName = 'Gestor(a)',
  planName = 'Pro',
  amountBrl = 0,
  nextBillingAt = '',
  portalUrl = '',
  paymentMethod = ''
} = {}) {
  const firstName = firstNameOf(ownerName, 'Gestor(a)');
  const plan = String(planName || 'Pro').trim() || 'Pro';
  const formattedAmount = formatBrlAmount(amountBrl);
  const formattedNextBilling = formatDatePtBr(nextBillingAt);
  const url = safeHttpUrl(portalUrl);
  const subject = `Pagamento confirmado — Plano ${plan} no Rit`;

  const text = [
    `Olá, ${firstName}!`,
    ``,
    `Confirmamos o recebimento do seu pagamento referente ao plano ${plan} no Rit.`,
    `Valor pago: ${formattedAmount}`,
    ...(paymentMethod ? [`Forma de pagamento: ${paymentMethod}`] : []),
    ...(formattedNextBilling ? [`Próxima renovação: ${formattedNextBilling}`] : []),
    ``,
    `Sua assinatura está ativa e todos os recursos do plano seguem liberados no portal:`,
    url,
    ``,
    `Equipe Rit`
  ].join('\n');

  const amountBox = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#F8FAFC;border:1px solid #E5E7EB;border-radius:14px;margin:18px 0 20px;">
    <tr>
      <td align="center" style="padding:22px 20px;">
        <div style="font-family:${FONT_STACK};font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6B7280;margin-bottom:6px;">Valor confirmado</div>
        <div style="font-family:${FONT_STACK};font-size:34px;font-weight:800;letter-spacing:-0.03em;color:#0A0B0D;line-height:1.1;">${escapeHtml(formattedAmount)}</div>
        <div style="font-family:${FONT_STACK};font-size:13px;font-weight:600;color:#065F46;margin-top:8px;">Assinatura ativa sem interrupções</div>
      </td>
    </tr>
  </table>`;

  const bodyHtml = [
    amountBox,
    renderKeyValueCard([
      ['Plano contratado', plan],
      ['Valor pago', formattedAmount, 'success'],
      ...(paymentMethod ? [['Forma de pagamento', paymentMethod]] : []),
      ...(formattedNextBilling ? [['Próxima renovação', formattedNextBilling]] : []),
      ['Status', 'Pago e ativo', 'success']
    ]),
    renderPrimaryCta('Abrir Portal Rit', url)
  ].join('');

  const html = buildEmailShell({
    preheader: `Pagamento de ${formattedAmount} confirmado para o plano ${plan} no Rit.`,
    headerBadge: 'Fatura paga',
    headerBadgeTone: 'success',
    statusPill: 'Pagamento confirmado',
    statusTone: 'success',
    title: 'Recebemos o seu pagamento',
    subtitleHtml: `Olá, <strong style="color:#0A0B0D;">${escapeHtml(firstName)}</strong>. Obrigado por confiar no Rit. Sua assinatura do plano <strong style="color:#0A0B0D;">${escapeHtml(plan)}</strong> está confirmada e totalmente ativa.`,
    bodyHtml,
    fallbackUrl: url,
    footerNote: 'Guarde este e-mail como comprovante. Você pode consultar todo o histórico financeiro na aba Faturamento do Portal Rit.'
  });

  return { subject, text, html };
}

/**
 * 4. E-mail de Régua de Cobrança e Vencimento de Trial B2B
 * Inspirado no BRIX "Trial Ending Soon" e "Payment Failed".
 * Estados: trial_due_soon, trial_overdue, due_soon, due_today, overdue.
 */
export function buildB2bBillingReminderEmail({
  ownerName = 'Gestor(a)',
  gymName = 'Sua Academia',
  stage = 'due_soon',
  daysRemainingOrOverdue = 3,
  billingUrl = ''
} = {}) {
  const firstName = firstNameOf(ownerName, 'Gestor(a)');
  const gym = String(gymName || 'Sua Academia').trim() || 'Sua Academia';
  const rawStage = String(stage || 'due_soon').trim().toLowerCase();
  const days = Math.max(0, Math.abs(Math.trunc(Number(daysRemainingOrOverdue) || 0)));
  const url = safeHttpUrl(billingUrl);

  const isTrial = rawStage.includes('trial');
  const isOverdue = rawStage.includes('overdue') || rawStage.startsWith('d+') || rawStage === 'past_due';
  const isToday = rawStage === 'due_today' || rawStage === 'd0' || days === 0;

  let subject;
  let title;
  let bodyLine;
  let statusBadge;
  let headerBadge;
  let headerBadgeTone;
  let pillTone;
  let valueTone = '';
  let ctaLabel = 'Acessar Faturamento no Portal';
  let extraCallout = '';

  const dayWord = days === 1 ? 'dia' : 'dias';
  const restWord = days === 1 ? 'restante' : 'restantes';
  const faltaVerb = days === 1 ? 'Falta' : 'Faltam';

  if (isTrial && isOverdue) {
    subject = `Período de teste encerrado há ${days} dia(s) — ${gym}`;
    title = 'Seu período de teste foi encerrado';
    bodyLine = `O período gratuito de ${gym} terminou há ${days} ${dayWord}. Seus alunos, fichas e histórico continuam salvos com segurança. Ative sua assinatura no portal para liberar o acesso novamente na hora.`;
    statusBadge = `Encerrado há ${days} ${dayWord}`;
    headerBadge = 'Teste encerrado';
    headerBadgeTone = 'danger';
    pillTone = 'danger';
    valueTone = 'danger';
    ctaLabel = 'Ativar Assinatura Agora';
    extraCallout = 'Assim que o PIX ou a assinatura recorrente for confirmada, todos os professores e alunos voltam a acessar automaticamente.';
  } else if (isTrial) {
    subject = days > 0
      ? `Seu período de teste do Rit termina em ${days} dia(s) — ${gym}`
      : `Seu período de teste do Rit termina hoje — ${gym}`;
    title = days > 0 ? `${faltaVerb} ${days} ${dayWord} para o fim do teste` : 'Último dia do seu período de teste';
    bodyLine = `O período gratuito de ${gym} está chegando ao fim. Ative sua assinatura pelo portal para manter o painel da equipe, as fichas e o aplicativo dos alunos funcionando sem pausas.`;
    statusBadge = days > 0 ? `${days} ${dayWord} ${restWord}` : 'Expira hoje';
    headerBadge = days > 0 ? `${days} ${dayWord} ${restWord}` : 'Expira hoje';
    headerBadgeTone = days <= 1 ? 'danger' : 'warning';
    pillTone = days <= 1 ? 'danger' : 'warning';
    valueTone = days <= 1 ? 'danger' : 'warning';
    ctaLabel = 'Escolher Plano e Ativar';
    extraCallout = 'Ativação instantânea via PIX ou cartão recorrente pelo Mercado Pago, sem perda de dados dos seus alunos.';
  } else if (isOverdue) {
    subject = `Fatura em atraso (${days} dia(s)) — Regularize a assinatura de ${gym}`;
    title = 'Regularize a assinatura da sua operação';
    bodyLine = `Identificamos uma pendência financeira há ${days} ${dayWord} na conta de ${gym}. Efetue o pagamento no portal para manter sua operação ativa e evitar qualquer interrupção para os alunos.`;
    statusBadge = `${days} ${dayWord} em atraso`;
    headerBadge = `${days}d em atraso`;
    headerBadgeTone = 'danger';
    pillTone = 'danger';
    valueTone = 'danger';
    ctaLabel = 'Regularizar Assinatura Agora';
    extraCallout = 'Política transparente: oferecemos carência amigável até o 5º dia. A partir do 6º dia a conta entra em modo leitura e no 16º dia ocorre suspensão temporária até a quitação.';
  } else if (isToday) {
    subject = `Sua assinatura Rit vence hoje — ${gym}`;
    title = 'Sua assinatura vence hoje';
    bodyLine = `A mensalidade de ${gym} vence hoje. Gere o PIX ou confira sua assinatura recorrente no portal para manter a academia e o aplicativo dos alunos 100% ativos.`;
    statusBadge = 'Vence hoje';
    headerBadge = 'Vence hoje';
    headerBadgeTone = 'warning';
    pillTone = 'warning';
    valueTone = 'warning';
    ctaLabel = 'Pagar ou Conferir Fatura';
  } else {
    subject = `Lembrete de renovação em ${days} dia(s) — ${gym}`;
    title = `Sua assinatura renova em ${days} ${dayWord}`;
    bodyLine = `${faltaVerb} ${days} ${dayWord} para o vencimento da assinatura de ${gym}. Se quiser, você já pode realizar a renovação antecipada via PIX ou revisar seu plano no portal.`;
    statusBadge = `Vence em ${days} ${dayWord}`;
    headerBadge = `Renova em ${days}d`;
    headerBadgeTone = 'dark';
    pillTone = 'info';
    ctaLabel = 'Acessar Cobrança / PIX';
  }

  const text = [
    `Olá, ${firstName}!`,
    ``,
    bodyLine,
    ``,
    `Unidade: ${gym}`,
    `Situação: ${statusBadge}`,
    ``,
    `Regularizar ou conferir fatura no portal: ${url}`,
    ``,
    `Equipe Rit`
  ].join('\n');

  const bodyHtml = [
    renderKeyValueCard([
      ['Unidade', gym],
      ['Situação', statusBadge, valueTone]
    ]),
    extraCallout ? renderCalloutBox(escapeHtml(extraCallout), pillTone) : '',
    renderPrimaryCta(ctaLabel, url)
  ].join('');

  const html = buildEmailShell({
    preheader: `${gym}: ${statusBadge}. Acesse o portal Rit para manter sua operação ativa.`,
    headerBadge,
    headerBadgeTone,
    statusPill: statusBadge,
    statusTone: pillTone,
    title,
    subtitleHtml: `Olá, <strong style="color:#0A0B0D;">${escapeHtml(firstName)}</strong>. ${escapeHtml(bodyLine)}`,
    bodyHtml,
    fallbackUrl: url
  });

  return { subject, text, html };
}

/**
 * 5. E-mail de Confirmação de Cancelamento de Assinatura B2B
 * Inspirado no BRIX "Subscription Cancelled" + Stripe/Linear.
 */
export function buildB2bSubscriptionCanceledEmail({
  ownerName = 'Gestor(a)',
  gymName = 'Sua Academia',
  accessUntil = '',
  billingUrl = ''
} = {}) {
  const firstName = firstNameOf(ownerName, 'Gestor(a)');
  const gym = String(gymName || 'Sua Academia').trim() || 'Sua Academia';
  const formattedUntil = formatDatePtBr(accessUntil);
  const url = safeHttpUrl(billingUrl || `${RIT_PORTAL_URL}/painel/billing`);
  const subject = `Cancelamento confirmado — ${gym} no Rit`;

  const text = [
    `Olá, ${firstName}!`,
    ``,
    `Confirmamos o cancelamento da renovação automática da assinatura de ${gym} no Rit.`,
    ...(formattedUntil ? [`Seu acesso completo permanece liberado até: ${formattedUntil}`] : []),
    `Nenhuma nova cobrança será feita após este ciclo.`,
    ``,
    `Seus dados permanecem disponíveis para exportação LGPD no portal e você pode reativar a assinatura quando quiser:`,
    url,
    ``,
    `Equipe Rit`
  ].join('\n');

  const bodyHtml = [
    renderKeyValueCard([
      ['Unidade', gym],
      ['Renovação', 'Cancelada', 'warning'],
      ...(formattedUntil ? [['Acesso até', formattedUntil]] : []),
      ['Cobranças', 'Nenhuma']
    ]),
    renderCalloutBox(
      'Se mudar de ideia, você pode reativar sua assinatura em um clique pelo portal sem perder alunos, fichas ou histórico.',
      'neutral'
    ),
    renderPrimaryCta('Gerenciar ou Reativar Assinatura', url)
  ].join('');

  const html = buildEmailShell({
    preheader: formattedUntil
      ? `Renovação de ${gym} cancelada. Seu acesso segue normal até ${formattedUntil}.`
      : `Renovação automática de ${gym} cancelada com sucesso.`,
    headerBadge: 'Cancelamento',
    headerBadgeTone: 'dark',
    statusPill: 'Renovação cancelada',
    statusTone: 'neutral',
    title: 'Confirmamos o cancelamento da renovação',
    subtitleHtml: `Olá, <strong style="color:#0A0B0D;">${escapeHtml(firstName)}</strong>. A renovação automática da conta de <strong style="color:#0A0B0D;">${escapeHtml(gym)}</strong> foi desativada${formattedUntil ? `, e você continua com acesso normal até <strong style="color:#0A0B0D;">${escapeHtml(formattedUntil)}</strong>` : ''}.`,
    bodyHtml,
    fallbackUrl: url,
    footerNote: 'Se houver algo em que possamos melhorar, responda este e-mail. Lemos cada mensagem pessoalmente.'
  });

  return { subject, text, html };
}

/**
 * 6. E-mail de Convite / Boas-Vindas do Aluno (White-label)
 * Inspirado no BRIX "Welcome / Invite" + apps fitness de referência.
 */
export function buildStudentWelcomeInviteEmail({
  studentName = 'Aluno(a)',
  gymName = 'Sua Academia',
  trainerName = '',
  inviteCode = '',
  signupUrl = '',
  appUrl = ''
} = {}) {
  const firstName = firstNameOf(studentName, 'Aluno(a)');
  const gym = String(gymName || 'Sua Academia').trim() || 'Sua Academia';
  const coach = String(trainerName || '').trim();
  const safeInvite = String(inviteCode || '').trim().toUpperCase();
  const url = safeHttpUrl(signupUrl || appUrl || RIT_APP_URL, RIT_APP_URL);
  const subject = `${gym} convidou você para o seu app de treinos`;

  const text = [
    `Olá, ${firstName}!`,
    ``,
    `${coach ? `${coach} da ` : ''}${gym} liberou o seu acesso ao aplicativo de treinos no Rit.`,
    ...(safeInvite ? [`Seu código de convite: ${safeInvite}`] : []),
    ``,
    `Ative sua conta e veja sua ficha de treino:`,
    url,
    ``,
    `Bons treinos!`,
    `${gym} · Rit`
  ].join('\n');

  const inviteBox = safeInvite
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#0A0B0D;border-radius:12px;margin:20px 0;">
        <tr>
          <td align="center" style="padding:18px 20px;">
            <div style="font-family:${FONT_STACK};font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#9CA3AF;margin-bottom:6px;">SEU CÓDIGO DE CONVITE</div>
            <div style="font-family:${MONO_STACK};font-size:26px;font-weight:800;letter-spacing:0.14em;color:#D0FF00;">${escapeHtml(safeInvite)}</div>
          </td>
        </tr>
      </table>`
    : '';

  const bodyHtml = [
    inviteBox,
    renderNumberedStepsCard('Como ativar sua conta em 1 minuto', [
      {
        title: 'Abra o link de ativação abaixo',
        description: 'Seu código de convite já vem preenchido automaticamente pelo botão.'
      },
      {
        title: 'Crie sua senha e confirme seu código',
        description: 'Finalize o cadastro rápido para sincronizar suas fichas com segurança.'
      },
      {
        title: 'Acompanhe seus treinos e evolução',
        description: 'Veja execuções ilustradas, registre cargas e acompanhe sua frequência semanal.'
      }
    ]),
    renderPrimaryCta('Ativar Minha Conta de Treino', url)
  ].join('');

  const html = buildEmailShell({
    preheader: `${gym} liberou seu acesso ao app de treinos${safeInvite ? `. Código: ${safeInvite}` : ''}.`,
    brandLabel: `${gym} · Aplicativo Rit`,
    headerBadge: 'Convite liberado',
    headerBadgeTone: 'lime',
    statusPill: 'Seu acesso chegou',
    statusTone: 'success',
    title: `Seu app de treinos em ${gym} está pronto`,
    subtitleHtml: `Olá, <strong style="color:#0A0B0D;">${escapeHtml(firstName)}</strong>. ${coach ? `<strong style="color:#0A0B0D;">${escapeHtml(coach)}</strong> (${escapeHtml(gym)})` : `<strong style="color:#0A0B0D;">${escapeHtml(gym)}</strong>`} preparou o seu acesso para acompanhar fichas, cargas e evolução direto pelo celular.`,
    bodyHtml,
    fallbackUrl: url,
    footerNote: `Convite enviado por ${gym} através da plataforma Rit.`
  });

  return { subject, text, html };
}

/**
 * 7. E-mail de Boas-Vindas para Professor / Gerente adicionado à equipe B2B
 * Inspirado no BRIX "Team Invite" + Linear/Notion.
 * Nunca inclui senha em texto puro no e-mail por segurança.
 */
export function buildStaffWelcomeEmail({
  memberName = 'Profissional',
  memberEmail = '',
  gymName = 'Sua Academia',
  role = 'trainer',
  invitedByName = '',
  portalUrl = ''
} = {}) {
  const firstName = firstNameOf(memberName, 'Profissional');
  const gym = String(gymName || 'Sua Academia').trim() || 'Sua Academia';
  const roleLabel = role === 'gym_manager' ? 'Gerente da Academia' : 'Professor / Personal';
  const inviter = String(invitedByName || '').trim();
  const url = safeHttpUrl(portalUrl || RIT_PORTAL_URL);
  const subject = `Você foi adicionado(a) à equipe de ${gym} no Rit`;

  const text = [
    `Olá, ${firstName}!`,
    ``,
    `${inviter ? `${inviter} adicionou você` : 'Você foi adicionado(a)'} à equipe de ${gym} no Portal Rit como ${roleLabel}.`,
    ...(memberEmail ? [`E-mail de acesso: ${memberEmail}`] : []),
    ``,
    `Para entrar, acesse o portal com a senha informada pela gestão ou clique em "Esqueci minha senha" para definir sua senha pessoal com código de 6 dígitos:`,
    url,
    ``,
    `Equipe Rit`
  ].join('\n');

  const bodyHtml = [
    renderKeyValueCard([
      ['Unidade', gym],
      ['Função', roleLabel],
      ...(memberEmail ? [['E-mail', memberEmail]] : [])
    ]),
    renderCalloutBox(
      'Por segurança, não enviamos senhas por e-mail. Use a senha provisória compartilhada pelo gestor ou selecione <strong style="color:#0A0B0D;">Esqueci minha senha</strong> na tela de login para criar sua senha pessoal.',
      'info'
    ),
    renderPrimaryCta('Entrar no Portal Rit', url)
  ].join('');

  const html = buildEmailShell({
    preheader: `Seu acesso como ${roleLabel} em ${gym} já está pronto no Portal Rit.`,
    brandLabel: `${gym} · Portal Rit`,
    headerBadge: 'Equipe',
    headerBadgeTone: 'lime',
    statusPill: 'Acesso à equipe',
    statusTone: 'info',
    title: `Bem-vindo(a) à equipe de ${gym}`,
    subtitleHtml: `Olá, <strong style="color:#0A0B0D;">${escapeHtml(firstName)}</strong>. ${inviter ? `<strong style="color:#0A0B0D;">${escapeHtml(inviter)}</strong> liberou` : 'Foi liberado'} o seu acesso ao Portal Rit para prescrever treinos e acompanhar alunos de <strong style="color:#0A0B0D;">${escapeHtml(gym)}</strong>.`,
    bodyHtml,
    fallbackUrl: url
  });

  return { subject, text, html };
}

/**
 * 8. E-mail de Alerta de Segurança — Senha Alterada
 * Inspirado no BRIX "Security Alert" + Apple/Google/GitHub.
 */
export function buildPasswordChangedEmail({
  userName = 'Usuário(a)',
  tenantName = 'Rit',
  changedAt = new Date(),
  accountType = 'student',
  portalUrl = ''
} = {}) {
  const firstName = firstNameOf(userName, 'Usuário(a)');
  const gym = String(tenantName || 'Rit').trim() || 'Rit';
  const formattedWhen = formatDateTimePtBr(changedAt);
  const targetUrl = safeHttpUrl(
    portalUrl || (accountType === 'b2b' ? RIT_PORTAL_URL : RIT_APP_URL),
    accountType === 'b2b' ? RIT_PORTAL_URL : RIT_APP_URL
  );
  const subject = `Sua senha no ${gym === 'Rit' ? 'Rit' : `${gym} (Rit)`} foi alterada`;

  const text = [
    `Olá, ${firstName}!`,
    ``,
    `Confirmamos que a senha da sua conta em ${gym} foi alterada${formattedWhen ? ` em ${formattedWhen} (horário de Brasília)` : ''}.`,
    `Por segurança, todas as sessões anteriores em outros aparelhos foram encerradas automaticamente.`,
    ``,
    `Se foi você quem fez esta alteração, não é preciso fazer nada.`,
    `Se você não reconhece esta atividade, redefina sua senha imediatamente ou entre em contato com ${RIT_SUPPORT_EMAIL}.`,
    ``,
    `Equipe Rit`
  ].join('\n');

  const bodyHtml = [
    renderKeyValueCard([
      ['Conta', gym],
      ...(formattedWhen ? [['Horário', `${formattedWhen} (BRT)`]] : []),
      ['Sessões', 'Encerradas por segurança', 'success']
    ]),
    renderCalloutBox(
      `Se foi você quem alterou a senha, pode ignorar este aviso. Caso não reconheça esta ação, recupere sua conta agora mesmo ou fale com <a href="mailto:${RIT_SUPPORT_EMAIL}" style="color:#BE123C;font-weight:700;text-decoration:underline;">${RIT_SUPPORT_EMAIL}</a>.`,
      'danger'
    ),
    renderPrimaryCta(accountType === 'b2b' ? 'Acessar Portal Rit' : 'Abrir Aplicativo Rit', targetUrl)
  ].join('');

  const html = buildEmailShell({
    preheader: `Aviso de segurança: a senha da sua conta em ${gym} foi alterada.`,
    brandLabel: gym !== 'Rit' ? `${gym} · Rit` : '',
    headerBadge: 'Segurança',
    headerBadgeTone: 'warning',
    statusPill: 'Senha atualizada',
    statusTone: 'warning',
    title: 'A senha da sua conta foi alterada',
    subtitleHtml: `Olá, <strong style="color:#0A0B0D;">${escapeHtml(firstName)}</strong>. Este é um aviso automático confirmando que uma nova senha foi definida na sua conta e que dispositivos anteriores foram desconectados.`,
    bodyHtml,
    fallbackUrl: targetUrl,
    footerNote: 'Notificação automática de segurança da conta. Este aviso sempre é enviado quando a senha é modificada.'
  });

  return { subject, text, html };
}
