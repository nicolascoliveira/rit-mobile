import React, { useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { portalApi } from '../lib/api.js';

const DEFAULT_PLATFORM = {
  legalEntityName: 'TreinerIT — Plataforma de Gestão de Treinos',
  legalTaxId: '',
  legalCityUf: '',
  legalDpoEmail: 'contato@treinerit.com.br'
};

export default function LegalView({
  doc = 'terms',
  onSwitchDoc,
  onBack,
  theme = 'dark',
  onToggleTheme
}) {
  const [platform, setPlatform] = useState(DEFAULT_PLATFORM);

  useEffect(() => {
    let active = true;
    portalApi('/api/saas/public/platform', { tenantId: '' })
      .then(res => {
        if (!active || !res?.platform) return;
        setPlatform({
          legalEntityName: res.platform.legalEntityName || DEFAULT_PLATFORM.legalEntityName,
          legalTaxId: res.platform.legalTaxId || '',
          legalCityUf: res.platform.legalCityUf || '',
          legalDpoEmail: res.platform.legalDpoEmail || DEFAULT_PLATFORM.legalDpoEmail
        });
      })
      .catch(() => { /* fallback honesto já carregado */ });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = doc === 'privacy'
        ? 'Política de Privacidade & LGPD — TreinerIT'
        : 'Termos de Uso & DPA — TreinerIT';
    }
  }, [doc]);

  const isPrivacy = doc === 'privacy';
  const entityLabel = platform.legalEntityName;
  const dpoEmail = platform.legalDpoEmail;
  const idLine = [
    entityLabel,
    platform.legalTaxId ? `CPF/CNPJ: ${platform.legalTaxId}` : null,
    platform.legalCityUf || null
  ].filter(Boolean).join(' · ');

  const termsSections = [
    {
      title: '1. Identificação da Plataforma e Objeto SaaS B2B',
      paragraphs: [
        `Estes Termos de Uso regulam o licenciamento de software como serviço (SaaS B2B) da plataforma TreinerIT (treinerit.com.br), operada por ${idLine}.`,
        'A TreinerIT oferece painel administrativo para academias, estúdios e personal trainers (Contratante), com gestão de alunos, prescrição de fichas de treino, acompanhamento de frequência, integração opcional de mensageria e aplicativo web/PWA e nativo para alunos.'
      ]
    },
    {
      title: '2. Responsabilidade Técnica e Cadastros',
      paragraphs: [
        'A academia ou personal trainer Contratante é integralmente responsável pela veracidade dos dados cadastrados, pelo vínculo contratual com seus alunos e pela supervisão técnica por profissional devidamente habilitado (CREF) na prescrição de exercícios físicos e avaliações.',
        'Cada conta Contratante opera em ambiente multi-tenant logicamente isolado por tenantId, sendo vedado compartilhar credenciais administrativas ou tentar acessar dados de outras unidades.'
      ]
    },
    {
      title: '3. Planos, Cobrança Recorrente, PIX e Direito de Arrependimento',
      paragraphs: [
        'Novas contas contam com período de degustação gratuita de 14 dias. Após o período de teste ou ao término do ciclo pago, o Contratante pode escolher entre: (a) Assinatura Recorrente no Cartão via Mercado Pago (/preapproval), com renovação automática mensal ou anual; ou (b) Pagamento Avulso via PIX, sem cobrança automática.',
        'Em caso de inadimplência após o vencimento, aplica-se régua progressiva: carência integral de 5 dias (D+1 a D+5); modo somente leitura por 10 dias (D+6 a D+15), em que alunos seguem visualizando fichas sem novas edições ou uploads; e bloqueio operacional a partir de D+16, preservando o acesso do gestor ao faturamento e à exportação integral dos dados (LGPD).',
        'Para primeiras contratações realizadas à distância, assegura-se o direito de arrependimento em até 7 (sete) dias corridos da contratação inicial (Art. 49 do Código de Defesa do Consumidor), com estorno integral mediante solicitação para ' + dpoEmail + '.'
      ]
    },
    {
      title: '4. Cancelamento Self-Service e Retenção',
      paragraphs: [
        'Não há multa de fidelidade. O gestor pode cancelar a renovação diretamente na aba Minha Assinatura do painel a qualquer momento, mantendo o acesso até o fim do ciclo já pago.',
        'Após o encerramento ou cancelamento, o Contratante dispõe de 30 (trinta) dias para exportar seus dados em formato estruturado JSON (/api/gym/export). Decorrido o prazo operacional e observadas obrigações fiscais aplicáveis, dados de operação serão definitivamente eliminados ou anonimizados em até 90 (noventa) dias.'
      ]
    },
    {
      title: '5. Dados Sensíveis de Saúde (Art. 11 da LGPD) e Anexo DPA',
      paragraphs: [
        'As partes reconhecem que informações de peso corporal, medidas antropométricas, avaliações físicas, histórico de treinos e vídeos de execução podem constituir dados pessoais ligados à saúde e bem-estar físico (Art. 11 da Lei nº 13.709/2018 — LGPD).',
        'Anexo DPA (Controlador vs. Operadora): A academia ou personal trainer atua como Controlador(a) dos dados pessoais e sensíveis de seus alunos, cabendo-lhe assegurar base legal adequada e informação transparente ao titular. A TreinerIT atua exclusivamente como Operadora desses dados, tratando-os segundo instruções da Contratante, com criptografia em trânsito (TLS/HTTPS), derivação segura de senhas (scrypt), proteção de segredos em repouso e registro de aceite de termos (versão 2026-11-v2).'
      ]
    },
    {
      title: '6. Suboperadores e Contato Oficial',
      paragraphs: [
        'Para viabilizar a prestação do serviço, a TreinerIT utiliza suboperadores essenciais sob estrito vínculo contratual e segurança: Oracle Cloud Infrastructure — OCI (hospedagem e infraestrutura em nuvem), Mercado Pago (processamento de cobranças PIX e assinaturas recorrentes), provedor de e-mail transacional (envio de códigos OTP e notificações financeiras) e Evolution API / WhatsApp (quando configurado para alertas operacionais).',
        `Dúvidas contratuais, solicitações legais ou contato com o Encarregado (DPO): ${dpoEmail}.`
      ]
    }
  ];

  const privacySections = [
    {
      title: '1. Escopo e Identificação do Operador',
      paragraphs: [
        `Esta Política de Privacidade descreve como a plataforma TreinerIT (${idLine}) coleta, armazena e protege dados pessoais em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD).`,
        'Aplica-se tanto aos gestores e treinadores que utilizam o Rit Painel (B2B) quanto aos alunos que acessam o aplicativo TreinerIT.'
      ]
    },
    {
      title: '2. Cláusula Específica de Dados Sensíveis de Saúde (Art. 11 LGPD)',
      paragraphs: [
        'Ao utilizar o aplicativo para registrar treinos, evolução de cargas, peso corporal, medidas, avaliações físicas e vídeos de execução técnica, tais registros são tratados como dados pessoais sensíveis relacionados à saúde e condição física (Art. 11 da LGPD).',
        'O tratamento ocorre mediante consentimento explícito registrado no cadastro/primeiro acesso (com data, hora do servidor e versão 2026-11-v2) e/ou para execução regular de serviços de acompanhamento físico conduzidos pela academia ou personal trainer responsável.'
      ]
    },
    {
      title: '3. Papéis LGPD: Controlador vs. Operadora (DPA)',
      paragraphs: [
        'Para os dados dos alunos vinculados a uma unidade ou consultoria, a academia ou personal trainer contratante é o(a) Controlador(a), definindo finalidades de treino e avaliando solicitações diretas de seus alunos.',
        'A TreinerIT atua como Operadora tecnológica, garantindo isolamento lógico entre tenants, sem comercialização, aluguel ou uso publicitário de dados de alunos ou professores.'
      ]
    },
    {
      title: '4. Dados Coletados, Segurança e Suboperadores',
      paragraphs: [
        'Coletamos apenas o estritamente necessário: nome, e-mail, telefone/WhatsApp (para códigos de verificação 2FA/OTP e alertas do treinador), registros de treino, peso corporal, avaliações e logs de auditoria administrativa.',
        'Utilizamos autenticação reforçada (Passkeys FIDO2/WebAuthn, OTP por e-mail/WhatsApp, tokens assinados por HMAC), criptografia de credenciais de integração por tenant e proteção contra acesso cruzado.',
        'Suboperadores autorizados: Oracle Cloud Infrastructure — OCI (hospedagem em nuvem), Mercado Pago (pagamentos PIX e assinaturas), provedor SMTP/API de e-mail transacional e Evolution API / WhatsApp (mensageria transacional).'
      ]
    },
    {
      title: '5. Retenção, Portabilidade e Exclusão (30d / 90d)',
      paragraphs: [
        'O titular ou gestor pode exercer a portabilidade de dados a qualquer momento pelo painel (/api/gym/export em formato JSON) ou solicitar exclusão da conta.',
        'Encerrado o contrato da unidade ou solicitada a exclusão definitiva, os dados permanecem disponíveis para exportação por até 30 (trinta) dias e são permanentemente eliminados ou anonimizados dos backups ativos em até 90 (noventa) dias, ressalvadas hipóteses legais de guarda fiscal.'
      ]
    },
    {
      title: '6. Direitos do Titular e Canal do Encarregado (DPO)',
      paragraphs: [
        'Nos termos do Art. 18 da LGPD, você tem direito a confirmar a existência de tratamento, acessar, corrigir dados incompletos, solicitar portabilidade, revogar consentimento e pedir eliminação.',
        `Canal oficial do Encarregado pelo Tratamento de Dados (DPO): ${dpoEmail}.`
      ]
    }
  ];

  const sections = isPrivacy ? privacySections : termsSections;

  return (
    <div
      style={{
        minHeight: '100vh',
        background: theme === 'light' ? '#F5F6F8' : '#0A0A0B',
        color: theme === 'light' ? '#111216' : '#F4F5F7',
        fontFamily: 'inherit'
      }}
    >
      <header
        style={{
          borderBottom: theme === 'light' ? '1px solid #E2E4E9' : '1px solid #22252C',
          background: theme === 'light' ? '#FFFFFF' : '#111216'
        }}
      >
        <div
          style={{
            maxWidth: 920,
            margin: '0 auto',
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              onClick={onBack}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                minHeight: 40,
                padding: '8px 14px',
                borderRadius: 10,
                border: theme === 'light' ? '1px solid #D4D7DF' : '1px solid #2B2F38',
                background: 'transparent',
                color: 'inherit',
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              <Icon name="arrowLeft" size={16} />
              <span>Voltar</span>
            </button>
            <img
              src={theme === 'light' ? '/rit-logo-light.png' : '/rit-logo.png'}
              alt="TreinerIT"
              style={{ height: 28, width: 'auto' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => onSwitchDoc?.('terms')}
              style={{
                minHeight: 40,
                padding: '8px 14px',
                borderRadius: 10,
                border: '1px solid ' + (!isPrivacy ? '#D0FF00' : (theme === 'light' ? '#D4D7DF' : '#2B2F38')),
                background: !isPrivacy ? '#D0FF00' : 'transparent',
                color: !isPrivacy ? '#0A0A0B' : 'inherit',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Termos de Uso &amp; DPA
            </button>
            <button
              type="button"
              onClick={() => onSwitchDoc?.('privacy')}
              style={{
                minHeight: 40,
                padding: '8px 14px',
                borderRadius: 10,
                border: '1px solid ' + (isPrivacy ? '#D0FF00' : (theme === 'light' ? '#D4D7DF' : '#2B2F38')),
                background: isPrivacy ? '#D0FF00' : 'transparent',
                color: isPrivacy ? '#0A0A0B' : 'inherit',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Privacidade &amp; LGPD
            </button>
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label="Alternar tema"
                style={{
                  minHeight: 40,
                  minWidth: 40,
                  padding: 8,
                  borderRadius: 10,
                  border: theme === 'light' ? '1px solid #D4D7DF' : '1px solid #2B2F38',
                  background: 'transparent',
                  color: 'inherit',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer'
                }}
              >
                <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
              </button>
            )}
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 920, margin: '0 auto', padding: '32px 20px 56px' }}>
        <div
          style={{
            display: 'inline-block',
            padding: '5px 12px',
            borderRadius: 999,
            background: '#D0FF00',
            color: '#0A0A0B',
            fontSize: 14,
            fontWeight: 800,
            marginBottom: 14
          }}
        >
          Versão 2026-11-v2 · Lei 13.709/2018 (LGPD)
        </div>

        <h1 style={{ fontSize: 30, lineHeight: 1.2, margin: '0 0 10px', fontWeight: 800 }}>
          {isPrivacy ? 'Política de Privacidade e Proteção de Dados (LGPD)' : 'Termos de Uso e Acordo de Tratamento de Dados (DPA)'}
        </h1>

        <p
          style={{
            fontSize: 15,
            lineHeight: 1.6,
            color: theme === 'light' ? '#4B505C' : '#A4A9B4',
            margin: '0 0 28px'
          }}
        >
          Operador: <strong style={{ color: 'inherit' }}>{idLine}</strong> · Encarregado (DPO):{' '}
          <a href={`mailto:${dpoEmail}`} style={{ color: theme === 'light' ? '#111216' : '#D0FF00', fontWeight: 600 }}>
            {dpoEmail}
          </a>
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {sections.map(sec => (
            <section
              key={sec.title}
              style={{
                padding: '22px 22px',
                borderRadius: 14,
                background: theme === 'light' ? '#FFFFFF' : '#121316',
                border: theme === 'light' ? '1px solid #E2E4E9' : '1px solid #22252C'
              }}
            >
              <h2 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 12px', lineHeight: 1.35 }}>
                {sec.title}
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {sec.paragraphs.map((p, idx) => (
                  <p
                    key={idx}
                    style={{
                      margin: 0,
                      fontSize: 15,
                      lineHeight: 1.65,
                      color: theme === 'light' ? '#2F333C' : '#D0D4DD'
                    }}
                  >
                    {p}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <footer
          style={{
            marginTop: 32,
            paddingTop: 20,
            borderTop: theme === 'light' ? '1px solid #E2E4E9' : '1px solid #22252C',
            fontSize: 12,
            lineHeight: 1.6,
            color: theme === 'light' ? '#5C6270' : '#8B919E'
          }}
        >
          © {new Date().getFullYear()} {idLine}. Canal de privacidade e DPO: {dpoEmail}.
        </footer>
      </main>
    </div>
  );
}
