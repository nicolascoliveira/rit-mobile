/**
 * api/email-templates.js (V2 — Editorial Big-Player Edition)
 *
 * Sistema de e-mails transacionais do Ecossistema Rit.
 * Referências: BRIX Agency (Figma), Stripe, Linear, Apple, Notion e Strava.
 *
 * Princípios visuais:
 *   - Papel branco limpo (#FFFFFF sobre #F7F7F8), respiro generoso e hierarquia tipográfica real.
 *   - Zero cabeçalhos pretos repetitivos, zero badges duplicadas e zero pilhas de caixas cinzas.
 *   - Cada família de e-mail tem seu próprio ritmo visual (boas-vindas editorial com preview real do produto,
 *     OTP compacto com 6 tiles, recibo estilo Stripe, convite de app com ícone quadrado, segurança estilo Apple).
 *   - 100% table-based com CSS inline (compatível com Gmail, Apple Mail, Outlook e Mailcow/SOGo),
 *     preheader oculto, zero dependências externas e sanitização estrita contra XSS.
 *
 * Backup da versão anterior preservado em: docs/archive/email-templates-v1.js
 */

export const RIT_LOGO_LIGHT_URL = 'https://treinerit.com.br/rit-logo-light.png';
export const RIT_LOGO_DARK_URL = 'https://treinerit.com.br/landing/rit-logo-neon.png';
export const RIT_ICON_DARK_URL = 'https://treinerit.com.br/landing/rit-icon-dark.png';
export const RIT_PRODUCT_HERO_URL = 'https://treinerit.com.br/landing/og-rit.jpg';
export const RIT_SITE_URL = 'https://treinerit.com.br';
export const RIT_PORTAL_URL = 'https://painel.treinerit.com.br';
export const RIT_APP_URL = 'https://app.treinerit.com.br';
export const RIT_SUPPORT_EMAIL = 'contato@treinerit.com.br';

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace";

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

/**
 * Linhas abertas sobre fundo branco (estilo recibo Stripe / Apple).
 */
function renderOpenRows(rows = []) {
  const clean = (rows || []).filter(r => Array.isArray(r) && r.length >= 2 && String(r[1] ?? '').trim() !== '');
  if (!clean.length) return '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:24px 0;">
    ${clean.map(([label, val, tone], idx) => {
      const borderTop = idx === 0 ? 'border-top:1px solid #ECEEF2;' : '';
      const valColor = tone === 'danger'
        ? '#BE123C'
        : tone === 'success'
          ? '#059669'
          : tone === 'warning'
            ? '#B45309'
            : '#111315';
      return `<tr>
        <td style="padding:13px 0;font-family:${FONT};font-size:14px;color:#6B7280;${borderTop}border-bottom:1px solid #ECEEF2;">${escapeHtml(label)}</td>
        <td align="right" style="padding:13px 0;font-family:${FONT};font-size:14px;font-weight:600;color:${valColor};text-align:right;${borderTop}border-bottom:1px solid #ECEEF2;">${escapeHtml(val)}</td>
      </tr>`;
    }).join('')}
  </table>`;
}

/**
 * Botão refinado (auto-width editorial, full-width ou outline calmo).
 */
function renderButton(label, url, { style = 'solid', align = 'left', fullWidth = false } = {}) {
  const safeUrl = url ? safeHttpUrl(url, '') : '';
  if (!safeUrl || !label) return '';
  const isOutline = style === 'outline';
  const bg = isOutline ? '#FFFFFF' : '#111315';
  const color = isOutline ? '#111315' : '#FFFFFF';
  const border = isOutline ? '1.5px solid #D1D5DB' : '1.5px solid #111315';
  const display = fullWidth ? 'block;width:100%;box-sizing:border-box' : 'inline-block';
  const padding = fullWidth ? '14px 24px' : '13px 26px';

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 8px;">
    <tr>
      <td align="${align}">
        <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" style="display:${display};background:${bg};color:${color};border:${border};font-family:${FONT};font-size:15px;font-weight:600;text-decoration:none;text-align:center;padding:${padding};border-radius:10px;letter-spacing:-0.01em;">
          ${escapeHtml(label)}
        </a>
      </td>
    </tr>
  </table>`;
}

/**
 * Cabeçalho limpo branco (BRIX / Linear / Stripe): logo à esquerda + meta sutil à direita.
 */
function renderWhiteTopBar({ rightHtml = '', centered = false } = {}) {
  if (centered) {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;">
      <tr>
        <td align="center">
          <a href="${RIT_SITE_URL}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:#111315;font-family:${FONT};font-size:18px;font-weight:800;">
            <img src="${RIT_LOGO_LIGHT_URL}" alt="Rit" height="24" style="display:inline-block;height:24px;width:auto;border:0;" />
          </a>
        </td>
      </tr>
    </table>`;
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 32px;">
    <tr>
      <td align="left" valign="middle">
        <a href="${RIT_SITE_URL}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:#111315;font-family:${FONT};font-size:18px;font-weight:800;">
          <img src="${RIT_LOGO_LIGHT_URL}" alt="Rit" height="22" style="display:block;height:22px;width:auto;border:0;" />
        </a>
      </td>
      <td align="right" valign="middle" style="font-family:${FONT};font-size:13px;color:#868C98;">
        ${rightHtml}
      </td>
    </tr>
  </table>`;
}

function renderQuietPill(label, tone = 'neutral') {
  const palette = {
    danger: { bg: '#FFF1F2', color: '#BE123C' },
    warning: { bg: '#FFFBEB', color: '#B45309' },
    success: { bg: '#ECFDF5', color: '#059669' },
    neutral: { bg: '#F3F4F6', color: '#4B5563' }
  }[tone] || { bg: '#F3F4F6', color: '#4B5563' };
  return `<span style="display:inline-block;background:${palette.bg};color:${palette.color};font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;padding:5px 10px;border-radius:999px;line-height:1;">${escapeHtml(label)}</span>`;
}

/**
 * Moldura editorial minimalista (papel branco + rodapé discreto).
 */
export function buildEmailShell({
  preheader = '',
  title = 'Rit',
  maxWidth = 560,
  topAccent = false,
  contentHtml = '',
  footerNote = '',
  showLinks = true
} = {}) {
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="color-scheme" content="light only" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:#F5F6F8;color:#111315;font-family:${FONT};-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:#F5F6F8;">
    ${escapeHtml(preheader || title)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#F5F6F8;padding:36px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="${maxWidth}" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:${maxWidth}px;background:#FFFFFF;border:1px solid #EAECEF;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.04);">
          ${topAccent ? `<tr><td style="height:3px;background:#D0FF00;font-size:0;line-height:0;">&nbsp;</td></tr>` : ''}
          <tr>
            <td style="padding:38px 40px 32px;">
              ${contentHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 40px 30px;border-top:1px solid #F1F2F5;">
              ${footerNote ? `<p style="margin:0 0 12px;font-family:${FONT};font-size:13px;line-height:1.55;color:#6B7280;">${escapeHtml(footerNote)}</p>` : ''}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle" style="font-family:${FONT};font-size:12px;color:#9CA3AF;line-height:1.5;">
                    &copy; ${year} Rit &middot; treinerit.com.br
                  </td>
                  ${showLinks ? `<td align="right" valign="middle" style="font-family:${FONT};font-size:12px;color:#9CA3AF;line-height:1.5;">
                    <a href="${RIT_PORTAL_URL}" target="_blank" rel="noopener noreferrer" style="color:#6B7280;text-decoration:none;">Portal</a>
                    &nbsp;&middot;&nbsp;
                    <a href="${RIT_SITE_URL}/termos" target="_blank" rel="noopener noreferrer" style="color:#6B7280;text-decoration:none;">Termos</a>
                    &nbsp;&middot;&nbsp;
                    <a href="${RIT_SITE_URL}/privacidade" target="_blank" rel="noopener noreferrer" style="color:#6B7280;text-decoration:none;">Privacidade</a>
                  </td>` : ''}
                </tr>
              </table>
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
 * 1. Código OTP 6 dígitos — BRIX "2FA Code Display" + Apple / Linear
 * Ultra-limpo, compacto, leitura em 2 segundos, zero caixas redundantes.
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
  const digits = safeCode.replace(/\s+/g, '').split('');

  let heading = 'Seu código de acesso';
  let line = `Oi, ${firstName}. Digite o código abaixo para confirmar o login em ${gym}.`;
  let footnote = 'Se não foi você quem tentou entrar, pode ignorar este e-mail com segurança.';

  if (purpose === 'register') {
    heading = 'Confirme seu cadastro';
    line = `Oi, ${firstName}. Use o código abaixo para ativar sua conta em ${gym}.`;
    footnote = 'Nunca compartilhe este código. Nossa equipe jamais pede códigos por telefone ou mensagem.';
  } else if (purpose === 'reset') {
    heading = 'Redefina sua senha';
    line = `Oi, ${firstName}. Digite o código abaixo para escolher uma nova senha em ${gym}.`;
    footnote = 'Não pediu para trocar a senha? Pode ignorar este e-mail, sua senha atual continua segura.';
  }

  const subject = `${safeCode} é o seu código de verificação ${gym}`;
  const text = [
    `Oi, ${firstName}!`,
    ``,
    `Seu código de verificação em ${gym} (Rit) é: ${safeCode}`,
    ``,
    `Este código expira em 10 minutos.`,
    ``,
    `Equipe Rit`
  ].join('\n');

  const digitCells = digits.map(ch => `
    <td align="center" style="padding:0 4px;">
      <div style="width:44px;height:54px;line-height:54px;background:#FFFFFF;border:1px solid #E2E5EC;border-radius:10px;font-family:${MONO};font-size:25px;font-weight:700;color:#111315;text-align:center;box-shadow:0 1px 2px rgba(16,24,40,0.05);">
        ${escapeHtml(ch)}
      </div>
    </td>`).join('');

  const contentHtml = `
    ${renderWhiteTopBar({ rightHtml: 'treinerit.com.br' })}
    <div style="text-align:center;">
      <h1 style="margin:0 0 10px;font-family:${FONT};font-size:23px;font-weight:700;letter-spacing:-0.025em;color:#111315;line-height:1.25;">
        ${escapeHtml(heading)}
      </h1>
      <p style="margin:0 auto 28px;max-width:390px;font-family:${FONT};font-size:15px;line-height:1.6;color:#525866;">
        ${escapeHtml(line)}
      </p>

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#F8F9FB;border:1px solid #ECEEF2;border-radius:14px;margin:0 0 18px;">
        <tr>
          <td align="center" style="padding:18px 14px 10px;font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#868C98;">
            Código de verificação
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:2px 8px 22px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">
              <tr>${digitCells}</tr>
            </table>
          </td>
        </tr>
      </table>

      <p style="margin:0;font-family:${FONT};font-size:14px;color:#525866;">
        Este código expira em <strong style="color:#111315;">10 minutos</strong>.
      </p>
    </div>
  `;

  const html = buildEmailShell({
    preheader: `${safeCode} é seu código em ${gym}. Válido por 10 minutos.`,
    title: heading,
    maxWidth: 520,
    contentHtml,
    footerNote: footnote
  });

  return { subject, text, html };
}

/**
 * 2. Boas-Vindas B2B / Trial 14 dias — BRIX "Trial Started" + Notion / Linear
 * Visual editorial com imagem real do produto e 2 cartões laterais limpos.
 */
export function buildB2bWelcomeEmail({ ownerName = 'Gestor(a)', gymName = 'Sua Academia', portalUrl = '' } = {}) {
  const firstName = firstNameOf(ownerName, 'Gestor(a)');
  const gym = String(gymName || 'Sua Academia').trim() || 'Sua Academia';
  const url = safeHttpUrl(portalUrl);
  const subject = `Bem-vindo(a) ao Rit — ${gym}`;

  const text = [
    `Oi, ${firstName}!`,
    ``,
    `A conta de ${gym} no Rit foi criada com sucesso e seus 14 dias de teste gratuito já começaram.`,
    ``,
    `Primeiros passos no Portal de Gestão:`,
    `1. Personalize o logotipo e as cores da sua academia;`,
    `2. Cadastre ou importe seus alunos via CSV;`,
    `3. Prescreva fichas com +5.600 exercícios e acompanhe a frequência.`,
    ``,
    `Acesse o portal: ${url}`,
    ``,
    `Equipe Rit`
  ].join('\n');

  const contentHtml = `
    ${renderWhiteTopBar({ rightHtml: renderQuietPill('14 dias grátis', 'success') })}

    <h1 style="margin:0 0 12px;font-family:${FONT};font-size:26px;font-weight:800;letter-spacing:-0.03em;color:#111315;line-height:1.2;">
      Bem-vindo ao Rit, ${escapeHtml(firstName)}
    </h1>
    <p style="margin:0 0 24px;font-family:${FONT};font-size:15px;line-height:1.65;color:#525866;">
      A conta de <strong style="color:#111315;">${escapeHtml(gym)}</strong> já está ativa com 14 dias de acesso completo para montar fichas, acompanhar frequência e entregar o aplicativo com a sua marca.
    </p>

    <!-- Preview real do produto (zero arte fake de CSS) -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
      <tr>
        <td style="border-radius:12px;overflow:hidden;border:1px solid #E5E7EB;">
          <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="display:block;text-decoration:none;">
            <img src="${RIT_PRODUCT_HERO_URL}" alt="Painel e Aplicativo Rit" width="480" style="display:block;width:100%;height:auto;border:0;" />
          </a>
        </td>
      </tr>
    </table>

    <!-- 2 cartões lado a lado (BRIX Trial Started) -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px;">
      <tr>
        <td width="48%" valign="top" style="background:#F8F9FB;border:1px solid #ECEEF2;border-radius:12px;padding:18px;">
          <div style="font-family:${FONT};font-size:14px;font-weight:700;color:#111315;margin-bottom:6px;">Sua marca no app</div>
          <div style="font-family:${FONT};font-size:14px;line-height:1.5;color:#6B7280;">Suba seu logotipo e cor principal para o aluno treinar com a cara da sua operação.</div>
        </td>
        <td width="4%" style="font-size:0;line-height:0;">&nbsp;</td>
        <td width="48%" valign="top" style="background:#F8F9FB;border:1px solid #ECEEF2;border-radius:12px;padding:18px;">
          <div style="font-family:${FONT};font-size:14px;font-weight:700;color:#111315;margin-bottom:6px;">Alunos em minutos</div>
          <div style="font-family:${FONT};font-size:14px;line-height:1.5;color:#6B7280;">Importe sua planilha CSV ou envie convites automáticos pelo WhatsApp.</div>
        </td>
      </tr>
    </table>

    ${renderButton('Acessar Portal de Gestão', url, { fullWidth: true })}

    <p style="margin:18px 0 0;font-family:${FONT};font-size:14px;line-height:1.6;color:#6B7280;">
      Se quiser ajuda para configurar sua academia nos primeiros passos, basta responder este e-mail.
    </p>
  `;

  const html = buildEmailShell({
    preheader: `${gym} já está no ar com 14 dias grátis no Rit.`,
    title: `Bem-vindo ao Rit, ${firstName}`,
    topAccent: true,
    contentHtml
  });

  return { subject, text, html };
}

/**
 * 3. Recibo de Pagamento Confirmado — Stripe Receipt + Apple Pay
 * Papel branco limpo, valor tipográfico grande direto no branco, linhas finas sem caixas.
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
    `Oi, ${firstName}!`,
    ``,
    `Confirmamos o recebimento do seu pagamento referente ao plano ${plan} no Rit.`,
    `Valor pago: ${formattedAmount}`,
    ...(paymentMethod ? [`Forma de pagamento: ${paymentMethod}`] : []),
    ...(formattedNextBilling ? [`Próxima renovação: ${formattedNextBilling}`] : []),
    ``,
    `Sua assinatura segue ativa no portal:`,
    url,
    ``,
    `Equipe Rit`
  ].join('\n');

  const contentHtml = `
    ${renderWhiteTopBar({ rightHtml: 'Recibo de pagamento' })}

    <div style="text-align:center;padding:6px 0 12px;">
      <div style="display:inline-block;width:40px;height:40px;line-height:40px;border-radius:999px;background:#ECFDF5;color:#059669;font-family:${FONT};font-size:19px;font-weight:800;text-align:center;margin-bottom:14px;">
        &#10003;
      </div>
      <div style="font-family:${FONT};font-size:14px;font-weight:600;color:#059669;margin-bottom:6px;">
        Pagamento confirmado
      </div>
      <h1 style="margin:0 0 8px;font-family:${FONT};font-size:38px;font-weight:800;letter-spacing:-0.035em;color:#111315;line-height:1.1;">
        ${escapeHtml(formattedAmount)}
      </h1>
      <p style="margin:0;font-family:${FONT};font-size:15px;color:#6B7280;">
        Oi, ${escapeHtml(firstName)}. Sua assinatura do plano <strong style="color:#111315;">${escapeHtml(plan)}</strong> está ativa.
      </p>
    </div>

    ${renderOpenRows([
      ['Plano', plan],
      ['Valor pago', formattedAmount, 'success'],
      ...(paymentMethod ? [['Pagamento', paymentMethod]] : []),
      ...(formattedNextBilling ? [['Próxima renovação', formattedNextBilling]] : [])
    ])}

    ${renderButton('Ver fatura no portal', url, { align: 'center' })}
  `;

  const html = buildEmailShell({
    preheader: `Recibo Rit: ${formattedAmount} confirmado para o plano ${plan}.`,
    title: 'Pagamento confirmado',
    contentHtml,
    footerNote: 'Guarde este e-mail como comprovante. Seu histórico completo fica sempre disponível na aba Faturamento.'
  });

  return { subject, text, html };
}

/**
 * 4. Régua de Cobrança & Trial — BRIX "Trial Ending Soon" + Stripe Billing
 * Um único sinal visual limpo, sem badges repetidas, texto humano e direto.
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

  const dayWord = days === 1 ? 'dia' : 'dias';
  const restWord = days === 1 ? 'restante' : 'restantes';
  const faltaVerb = days === 1 ? 'Falta' : 'Faltam';

  let subject;
  let title;
  let bodyLine;
  let topRightHtml = '';
  let statusBadge;
  let ctaLabel = 'Abrir faturamento';
  let helperNote = '';
  let showTrialCards = false;

  if (isTrial && isOverdue) {
    subject = `Período de teste encerrado há ${days} dia(s) — ${gym}`;
    title = 'Seu período grátis terminou';
    bodyLine = `Oi, ${firstName}. Os 14 dias de teste de ${gym} encerraram há ${days} ${dayWord}, mas todos os seus alunos, fichas e configurações continuam salvos.`;
    statusBadge = `Encerrado há ${days} ${dayWord}`;
    topRightHtml = renderQuietPill('Teste encerrado', 'danger');
    ctaLabel = 'Reativar minha conta';
    helperNote = 'A liberação acontece na hora assim que o PIX ou o cartão recorrente for confirmado.';
  } else if (isTrial) {
    subject = days > 0
      ? `Seu período de teste do Rit termina em ${days} dia(s) — ${gym}`
      : `Seu período de teste do Rit termina hoje — ${gym}`;
    title = days > 0 ? `${faltaVerb} ${days} ${dayWord} para o fim do teste` : 'Hoje é o último dia do seu teste';
    bodyLine = `Oi, ${firstName}. Ative sua assinatura para continuar usando o painel da equipe e o aplicativo dos alunos em ${gym} sem nenhuma pausa.`;
    statusBadge = days > 0 ? `${days} ${dayWord} ${restWord}` : 'Expira hoje';
    topRightHtml = renderQuietPill(days > 0 ? `${days} ${dayWord} ${restWord}` : 'Último dia', days <= 1 ? 'danger' : 'warning');
    ctaLabel = 'Escolher plano e ativar';
    helperNote = 'Alguma dúvida antes de assinar? É só responder este e-mail que conversamos com você.';
    showTrialCards = true;
  } else if (isOverdue) {
    subject = `Fatura em atraso (${days} dia(s)) — Regularize a assinatura de ${gym}`;
    title = 'Não conseguimos confirmar sua renovação';
    bodyLine = `Oi, ${firstName}. A mensalidade de ${gym} está pendente há ${days} ${dayWord}. Regularize pelo portal para manter o acesso dos alunos funcionando normalmente.`;
    statusBadge = `${days} ${dayWord} em atraso`;
    topRightHtml = renderQuietPill(`${days} ${dayWord} em atraso`, 'danger');
    ctaLabel = 'Regularizar assinatura';
    helperNote = 'Você conta com carência amigável até o 5º dia. No 6º dia o sistema entra em modo leitura até a confirmação do pagamento.';
  } else if (isToday) {
    subject = `Sua assinatura Rit vence hoje — ${gym}`;
    title = 'Sua assinatura vence hoje';
    bodyLine = `Oi, ${firstName}. Passando para lembrar que a renovação de ${gym} vence hoje. Você pode gerar o PIX ou conferir sua assinatura direto no portal.`;
    statusBadge = 'Vence hoje';
    topRightHtml = renderQuietPill('Vence hoje', 'warning');
    ctaLabel = 'Conferir fatura no portal';
  } else {
    subject = `Lembrete de renovação em ${days} dia(s) — ${gym}`;
    title = `Sua assinatura renova em ${days} ${dayWord}`;
    bodyLine = `Oi, ${firstName}. ${faltaVerb} ${days} ${dayWord} para o próximo vencimento de ${gym}. Se preferir, já é possível adiantar o PIX pelo portal.`;
    statusBadge = `Vence em ${days} ${dayWord}`;
    topRightHtml = `Renovação`;
    ctaLabel = 'Ver detalhes no portal';
  }

  const text = [
    bodyLine,
    ``,
    `Unidade: ${gym}`,
    `Situação: ${statusBadge}`,
    ``,
    `Acessar faturamento: ${url}`,
    ``,
    `Equipe Rit`
  ].join('\n');

  const trialComparisonHtml = showTrialCards ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 8px;">
      <tr>
        <td width="48%" valign="top" style="background:#FFFFFF;border:1px solid #E5E7EB;border-radius:12px;padding:18px;">
          <div style="font-family:${FONT};font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#868C98;margin-bottom:8px;">Já configurado</div>
          <div style="font-family:${FONT};font-size:15px;font-weight:700;color:#111315;margin-bottom:10px;">${escapeHtml(gym)}</div>
          <div style="font-family:${FONT};font-size:14px;line-height:1.7;color:#525866;">
            &bull; Alunos e fichas salvos<br />
            &bull; Marca e cores aplicadas<br />
            &bull; Histórico preservado
          </div>
        </td>
        <td width="4%" style="font-size:0;line-height:0;">&nbsp;</td>
        <td width="48%" valign="top" style="background:#FAFAFB;border:1.5px solid #111315;border-radius:12px;padding:18px;">
          <div style="font-family:${FONT};font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#111315;margin-bottom:8px;">Plano ativo</div>
          <div style="font-family:${FONT};font-size:15px;font-weight:700;color:#111315;margin-bottom:10px;">Sem interrupções</div>
          <div style="font-family:${FONT};font-size:14px;line-height:1.7;color:#374151;">
            &bull; Liberação na hora via PIX<br />
            &bull; Cartão recorrente opcional<br />
            &bull; Suporte direto da equipe
          </div>
        </td>
      </tr>
    </table>` : renderOpenRows([
      ['Operação', gym],
      ['Situação', statusBadge, isOverdue ? 'danger' : isToday ? 'warning' : '']
    ]);

  const contentHtml = `
    ${renderWhiteTopBar({ rightHtml: topRightHtml })}
    <h1 style="margin:0 0 12px;font-family:${FONT};font-size:24px;font-weight:800;letter-spacing:-0.025em;color:#111315;line-height:1.22;">
      ${escapeHtml(title)}
    </h1>
    <p style="margin:0 0 8px;font-family:${FONT};font-size:15px;line-height:1.65;color:#525866;">
      ${escapeHtml(bodyLine)}
    </p>
    ${trialComparisonHtml}
    ${renderButton(ctaLabel, url, { fullWidth: true })}
    ${helperNote ? `<p style="margin:18px 0 0;font-family:${FONT};font-size:14px;line-height:1.6;color:#6B7280;">${escapeHtml(helperNote)}</p>` : ''}
  `;

  const html = buildEmailShell({
    preheader: `${gym}: ${statusBadge}.`,
    title,
    contentHtml
  });

  return { subject, text, html };
}

/**
 * 5. Assinatura Cancelada — Linear + BRIX "Subscription Cancelled"
 * Carta editorial serena, respeitosa, botão outline calmo.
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
    `Oi, ${firstName}.`,
    ``,
    `Confirmamos o cancelamento da renovação automática de ${gym} no Rit.`,
    ...(formattedUntil ? [`Seu acesso segue normal até ${formattedUntil}.`] : []),
    `Nenhuma nova cobrança será feita.`,
    ``,
    `Se mudar de ideia, você pode reativar pelo portal sem perder seus dados:`,
    url,
    ``,
    `Equipe Rit`
  ].join('\n');

  const contentHtml = `
    ${renderWhiteTopBar({ rightHtml: 'Assinatura' })}

    <h1 style="margin:0 0 12px;font-family:${FONT};font-size:24px;font-weight:800;letter-spacing:-0.025em;color:#111315;line-height:1.25;">
      Sua renovação foi cancelada
    </h1>
    <p style="margin:0 0 8px;font-family:${FONT};font-size:15px;line-height:1.65;color:#525866;">
      Oi, ${escapeHtml(firstName)}. A renovação automática de <strong style="color:#111315;">${escapeHtml(gym)}</strong> foi desativada${formattedUntil ? `, e você continua com acesso completo até <strong style="color:#111315;">${escapeHtml(formattedUntil)}</strong>` : ''}. Nenhuma nova cobrança será realizada.
    </p>

    ${renderOpenRows([
      ['Operação', gym],
      ...(formattedUntil ? [['Acesso garantido até', formattedUntil]] : []),
      ['Próximas cobranças', 'Nenhuma']
    ])}

    <p style="margin:0 0 6px;font-family:${FONT};font-size:14px;line-height:1.6;color:#6B7280;">
      Seus dados continuam disponíveis para exportação no portal. Se quiser voltar em qualquer momento, é só reativar em um clique.
    </p>

    ${renderButton('Reativar assinatura', url, { style: 'outline' })}
  `;

  const html = buildEmailShell({
    preheader: formattedUntil
      ? `Renovação de ${gym} cancelada. Acesso garantido até ${formattedUntil}.`
      : `Renovação de ${gym} cancelada sem novas cobranças.`,
    title: 'Sua renovação foi cancelada',
    contentHtml,
    footerNote: 'Se houver algo em que possamos melhorar, responda este e-mail. Lemos cada resposta pessoalmente.'
  });

  return { subject, text, html };
}

/**
 * 6. Convite / Boas-Vindas do Aluno — Strava / Whoop / Apple App Invite
 * Centralizado com o ícone oficial do app, código tracejado limpo (BRIX) e 1 CTA forte.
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
    `Oi, ${firstName}!`,
    ``,
    `${coach ? `${coach} (${gym})` : gym} liberou seu acesso ao aplicativo de treinos no Rit.`,
    ...(safeInvite ? [`Seu código de convite: ${safeInvite}`] : []),
    ``,
    `Ative sua conta: ${url}`,
    ``,
    `Bons treinos!`,
    gym
  ].join('\n');

  const inviteBlock = safeInvite ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#F8F9FB;border:1.5px dashed #CBD5E1;border-radius:12px;margin:24px 0 8px;">
      <tr>
        <td align="center" style="padding:18px 20px;">
          <div style="font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#868C98;margin-bottom:6px;">Código de convite</div>
          <div style="font-family:${MONO};font-size:26px;font-weight:800;letter-spacing:0.12em;color:#111315;">${escapeHtml(safeInvite)}</div>
        </td>
      </tr>
    </table>` : '';

  const contentHtml = `
    <div style="text-align:center;">
      <img src="${RIT_ICON_DARK_URL}" alt="Rit" width="52" height="52" style="display:inline-block;width:52px;height:52px;border-radius:14px;margin:0 0 22px;border:0;" />

      <h1 style="margin:0 0 12px;font-family:${FONT};font-size:25px;font-weight:800;letter-spacing:-0.03em;color:#111315;line-height:1.2;">
        Seu app de treinos está pronto
      </h1>
      <p style="margin:0 auto 4px;max-width:420px;font-family:${FONT};font-size:15px;line-height:1.65;color:#525866;">
        Oi, ${escapeHtml(firstName)}. ${coach ? `<strong style="color:#111315;">${escapeHtml(coach)}</strong> (${escapeHtml(gym)})` : `<strong style="color:#111315;">${escapeHtml(gym)}</strong>`} liberou seu acesso para acompanhar fichas, cargas e evolução pelo celular.
      </p>

      ${inviteBlock}
      ${renderButton('Ativar minha conta de treino', url, { fullWidth: true })}

      <p style="margin:18px 0 0;font-family:${FONT};font-size:13px;line-height:1.6;color:#868C98;">
        1. Abra o botão acima &nbsp;&middot;&nbsp; 2. Crie sua senha &nbsp;&middot;&nbsp; 3. Comece a treinar
      </p>
    </div>
  `;

  const html = buildEmailShell({
    preheader: `${gym} liberou seu acesso ao app de treinos${safeInvite ? ` (${safeInvite})` : ''}.`,
    title: 'Seu app de treinos está pronto',
    topAccent: true,
    maxWidth: 520,
    contentHtml,
    footerNote: `Convite enviado por ${gym} através do Rit.`
  });

  return { subject, text, html };
}

/**
 * 7. Boas-Vindas Professor / Equipe — Figma / Linear / Slack Team Invite
 * Sem caixas de aviso azuis, foco total no convite humano e limpo.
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
    `Oi, ${firstName}!`,
    ``,
    `${inviter ? `${inviter} adicionou você` : 'Você foi adicionado(a)'} à equipe de ${gym} no Portal Rit como ${roleLabel}.`,
    ...(memberEmail ? [`E-mail de acesso: ${memberEmail}`] : []),
    ``,
    `Entre pelo link abaixo com a senha informada pela gestão ou clique em "Esqueci minha senha" para definir sua senha pessoal:`,
    url,
    ``,
    `Equipe Rit`
  ].join('\n');

  const contentHtml = `
    <div style="text-align:center;">
      <img src="${RIT_ICON_DARK_URL}" alt="Rit" width="46" height="46" style="display:inline-block;width:46px;height:46px;border-radius:12px;margin:0 0 20px;border:0;" />
      <h1 style="margin:0 0 12px;font-family:${FONT};font-size:23px;font-weight:800;letter-spacing:-0.025em;color:#111315;line-height:1.25;">
        Você entrou para a equipe de ${escapeHtml(gym)}
      </h1>
      <p style="margin:0 auto 22px;max-width:420px;font-family:${FONT};font-size:15px;line-height:1.65;color:#525866;">
        Oi, ${escapeHtml(firstName)}. ${inviter ? `<strong style="color:#111315;">${escapeHtml(inviter)}</strong> adicionou você` : 'Seu acesso foi liberado'} ao Portal Rit como <strong style="color:#111315;">${escapeHtml(roleLabel)}</strong>.
      </p>
    </div>

    ${renderOpenRows([
      ['Academia', gym],
      ['Função', roleLabel],
      ...(memberEmail ? [['E-mail de acesso', memberEmail]] : [])
    ])}

    ${renderButton('Entrar no Portal Rit', url, { fullWidth: true })}

    <p style="margin:18px 0 0;font-family:${FONT};font-size:13px;line-height:1.6;color:#6B7280;text-align:center;">
      Por segurança, não enviamos senhas por e-mail. Use a senha informada pela gestão ou clique em <strong style="color:#111315;">Esqueci minha senha</strong> na tela de login.
    </p>
  `;

  const html = buildEmailShell({
    preheader: `${inviter || gym} adicionou você à equipe no Portal Rit.`,
    title: `Bem-vindo à equipe de ${gym}`,
    maxWidth: 520,
    contentHtml
  });

  return { subject, text, html };
}

/**
 * 8. Alerta de Senha Alterada — Apple / GitHub / Google Security
 * Minimalismo máximo: sem botão gigante desnecessário, sem caixa rosa berrante.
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
    `Oi, ${firstName}.`,
    ``,
    `Passando para confirmar que a senha da sua conta em ${gym} foi alterada${formattedWhen ? ` em ${formattedWhen} (BRT)` : ''}.`,
    `Todas as sessões anteriores em outros aparelhos foram encerradas por segurança.`,
    ``,
    `Se foi você, não precisa fazer nada.`,
    `Se não reconhece essa alteração, fale agora com ${RIT_SUPPORT_EMAIL}.`,
    ``,
    `Equipe Rit`
  ].join('\n');

  const contentHtml = `
    ${renderWhiteTopBar({ rightHtml: 'Segurança' })}

    <h1 style="margin:0 0 12px;font-family:${FONT};font-size:23px;font-weight:800;letter-spacing:-0.025em;color:#111315;line-height:1.25;">
      Sua senha foi alterada
    </h1>
    <p style="margin:0 0 4px;font-family:${FONT};font-size:15px;line-height:1.65;color:#525866;">
      Oi, ${escapeHtml(firstName)}. Confirmamos que uma nova senha foi definida na sua conta e que sessões anteriores em outros aparelhos foram desconectadas.
    </p>

    ${renderOpenRows([
      ['Conta', gym],
      ...(formattedWhen ? [['Horário', `${formattedWhen} (BRT)`]] : []),
      ['Sessões anteriores', 'Encerradas por segurança', 'success']
    ])}

    <p style="margin:0 0 14px;font-family:${FONT};font-size:14px;line-height:1.6;color:#525866;">
      Se foi você quem fez a troca, pode ignorar este aviso.
    </p>
    <p style="margin:0;font-family:${FONT};font-size:14px;line-height:1.6;color:#525866;">
      Não reconhece essa alteração?
      <a href="mailto:${RIT_SUPPORT_EMAIL}?subject=Alteracao%20de%20senha%20nao%20reconhecida" style="color:#BE123C;font-weight:600;text-decoration:none;">Fale com nosso suporte &rarr;</a>
    </p>
  `;

  const html = buildEmailShell({
    preheader: `Aviso de segurança: a senha da sua conta em ${gym} foi alterada.`,
    title: 'Sua senha foi alterada',
    maxWidth: 520,
    contentHtml,
    footerNote: 'Aviso automático de segurança enviado sempre que a senha da conta é modificada.'
  });

  return { subject, text, html };
}
