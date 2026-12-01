import React, { useEffect, useState } from 'react';
import '../landing.css';
import Icon from '../components/Icon.jsx';
import { buildWhatsAppUrl, getStudentAppUrl } from '../lib/api.js';

const KIND_CONFIG = {
  '404': {
    code: '404',
    badge: 'Erro 404 • Página não encontrada',
    title: 'Este endereço não faz parte do ecossistema Rit',
    description:
      'O link pode estar incompleto ou ter sido movido. Seus treinos, alunos e dados continuam salvos com segurança na plataforma.',
    primaryLabel: 'Voltar para o Início',
    secondaryLabel: 'Ir para o Painel',
    secondaryIcon: 'activity'
  },
  'connection-error': {
    code: '503',
    badge: 'Código 503 • Reconectando ao servidor',
    title: 'Conexão temporariamente indisponível',
    description:
      'Estamos restabelecendo a comunicação com o servidor. Sua sessão foi mantida e seus treinos, alunos e dados estão 100% seguros.',
    primaryLabel: 'Tentar reconectar agora',
    secondaryLabel: 'Falar com especialista',
    secondaryIcon: 'chat'
  },
  'runtime-error': {
    code: '',
    badge: 'Falha ao carregar tela',
    title: 'Algo não carregou como esperado',
    description:
      'Não foi possível desenhar esta tela agora. Seus treinos, alunos e dados continuam salvos com segurança — tente recarregar o painel.',
    primaryLabel: 'Recarregar Painel',
    secondaryLabel: 'Falar com especialista',
    secondaryIcon: 'chat'
  },
  'chunk-update': {
    code: '',
    badge: 'Atualização disponível',
    title: 'Nova versão do Rit disponível',
    description:
      'Publicamos melhorias no painel. Recarregue para carregar os arquivos mais recentes com segurança — seus treinos, alunos e dados estão preservados.',
    primaryLabel: 'Atualizar e Recarregar',
    secondaryLabel: 'Falar com especialista',
    secondaryIcon: 'chat'
  },
  maintenance: {
    code: '',
    badge: 'Manutenção programada',
    title: 'Painel em atualização rápida',
    description:
      'Estamos aplicando melhorias rápidas no servidor. Seus treinos, alunos e cadastros continuam salvos com segurança.',
    primaryLabel: 'Verificar agora',
    secondaryLabel: 'Falar com especialista',
    secondaryIcon: 'chat'
  }
};

function ArrowUpRight({ size = 14 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="7" y1="17" x2="17" y2="7" />
      <polyline points="7 7 17 7 17 17" />
    </svg>
  );
}

export default function StatusView({
  kind = '404',
  theme = 'dark',
  hasSession = false,
  supportPhone = '5591985561302',
  platform = null,
  onRetry,
  onBackToPanel,
  onGoHome,
  title,
  message,
  retryLabel
}) {
  const legalEntityName = platform?.legalEntityName || 'RIT Tecnologia — Plataforma de Gestão de Treinos';
  const cfg = KIND_CONFIG[kind] || KIND_CONFIG['404'];
  const [countdown, setCountdown] = useState(6);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (kind !== 'connection-error' || typeof onRetry !== 'function') return undefined;
    setCountdown(6);
    const timer = window.setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          Promise.resolve(onRetry()).catch(() => {});
          return 6;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [kind, onRetry]);

  const goHome = () => {
    if (typeof onGoHome === 'function') {
      onGoHome();
      return;
    }
    if (typeof window !== 'undefined') window.location.assign('/');
  };

  const goPanel = () => {
    if (typeof onBackToPanel === 'function') {
      onBackToPanel();
      return;
    }
    if (typeof window !== 'undefined') window.location.assign('/painel');
  };

  const handlePrimaryClick = async () => {
    if (kind === '404') {
      goHome();
      return;
    }
    if (typeof onRetry === 'function') {
      setRetrying(true);
      setCountdown(6);
      try {
        await onRetry();
      } finally {
        setRetrying(false);
      }
      return;
    }
    if (typeof window !== 'undefined') window.location.reload();
  };

  const supportWaUrl =
    buildWhatsAppUrl(
      supportPhone || '5591985561302',
      `Olá! Preciso de ajuda no Rit (${cfg.badge}).`
    ) || 'https://wa.me/5591985561302';

  const studentAppUrl = getStudentAppUrl();
  const isLight = theme === 'light';
  const primaryBtnText = retryLabel || cfg.primaryLabel;

  return (
    <div className={'rit-landing-root rit-status-page' + (isLight ? ' rit-status-light' : '')}>
      <header className="rit-navbar">
        <div className="rit-container rit-navbar-inner">
          <a
            href="/"
            className="rit-brand"
            aria-label="Rit Home"
            onClick={e => {
              if (typeof onGoHome === 'function') {
                e.preventDefault();
                onGoHome();
              }
            }}
          >
            <img
              src={isLight ? '/rit-logo-light.png' : '/landing/rit-logo-neon.png'}
              alt="Rit — Tecnologia para o treinamento físico"
            />
          </a>

          <div className="rit-nav-actions">
            <a href={studentAppUrl} className="btn-dark-pill rit-status-hide-xs">
              <Icon name="phoneScreen" size={15} style={{ color: isLight ? '#15803d' : '#D0FF00' }} />
              <span>App do Aluno</span>
            </a>
            <button type="button" onClick={goPanel} className="btn-lime-glow">
              <span>{hasSession ? 'Painel' : 'Painel / Entrar'}</span>
              <span className="btn-circle-icon">
                <ArrowUpRight />
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="rit-status-hero">
        <div className="rit-container rit-status-hero-wrap">
          <div className="rit-hero-wings" aria-hidden="true" />
          <img src="/landing/rit-mark-neon.png" alt="" className="rit-hero-wing-mark left" aria-hidden="true" />
          <img src="/landing/rit-mark-neon.png" alt="" className="rit-hero-wing-mark right" aria-hidden="true" />

          <div className="rit-hero-center">
            <div className="rit-hero-pill">
              <span className="rit-status-dot-live" aria-hidden="true" />
              <span>{cfg.badge}</span>
            </div>

            {cfg.code && (
              <div className="rit-status-code" aria-hidden="true">
                {cfg.code}
              </div>
            )}

            <h1 className="rit-hero-title">{title || cfg.title}</h1>

            <p className="rit-hero-sub">{message || cfg.description}</p>

            {kind === 'connection-error' && (
              <p className="rit-status-live-note" aria-live="polite">
                {retrying
                  ? 'Tentando reconectar agora...'
                  : `Nova tentativa automática em ${countdown}s • Sessão preservada`}
              </p>
            )}

            <div className="rit-hero-ctas" style={{ marginBottom: 16 }}>
              <button
                type="button"
                className="btn-lime-glow"
                disabled={retrying}
                onClick={handlePrimaryClick}
              >
                <span>{primaryBtnText}</span>
                <span className="btn-circle-icon">
                  <ArrowUpRight />
                </span>
              </button>

              {kind === '404' ? (
                <button type="button" onClick={goPanel} className="btn-dark-specialist">
                  <span>{cfg.secondaryLabel}</span>
                  <span className="btn-circle-lime">
                    <Icon name={cfg.secondaryIcon} size={15} />
                  </span>
                </button>
              ) : (
                <a
                  href={supportWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-dark-specialist"
                >
                  <span>{cfg.secondaryLabel}</span>
                  <span className="btn-circle-lime">
                    <Icon name={cfg.secondaryIcon} size={15} />
                  </span>
                </a>
              )}
            </div>
          </div>
        </div>
      </main>

      <section className="rit-status-bento-section" aria-label="Atalhos e garantias da plataforma Rit">
        <div className="rit-container">
          {kind === '404' ? (
            <div className="rit-status-bento-grid">
              <a
                href="/"
                className="rit-status-card"
                onClick={e => {
                  if (typeof onGoHome === 'function') {
                    e.preventDefault();
                    onGoHome();
                  }
                }}
              >
                <div className="rit-status-card-top">
                  <span className="rit-num-pill">01</span>
                  <span className="rit-status-card-icon">
                    <Icon name="globe" size={20} />
                  </span>
                </div>
                <div>
                  <h2>Site Oficial</h2>
                  <p>Conheça os planos, recursos de prescrição e telas reais do ecossistema Rit.</p>
                </div>
                <span className="rit-status-card-cta">
                  <span>Visitar página inicial</span>
                  <ArrowUpRight />
                </span>
              </a>

              <button type="button" onClick={goPanel} className="rit-status-card">
                <div className="rit-status-card-top">
                  <span className="rit-num-pill">02</span>
                  <span className="rit-status-card-icon">
                    <Icon name="building" size={20} />
                  </span>
                </div>
                <div>
                  <h2>Painel do Personal &amp; Academia</h2>
                  <p>Acesse fichas, biblioteca de exercícios, convites e radar anti-evasão.</p>
                </div>
                <span className="rit-status-card-cta">
                  <span>Abrir painel de gestão</span>
                  <ArrowUpRight />
                </span>
              </button>

              <a href={studentAppUrl} className="rit-status-card">
                <div className="rit-status-card-top">
                  <span className="rit-num-pill">03</span>
                  <span className="rit-status-card-icon">
                    <Icon name="phoneScreen" size={20} />
                  </span>
                </div>
                <div>
                  <h2>Aplicativo do Aluno</h2>
                  <p>Entre no app para acompanhar sua rotina, cargas e evolução dos treinos.</p>
                </div>
                <span className="rit-status-card-cta">
                  <span>Acessar App do Aluno</span>
                  <ArrowUpRight />
                </span>
              </a>
            </div>
          ) : (
            <div className="rit-status-bento-grid">
              <div className="rit-status-card">
                <div className="rit-status-card-top">
                  <span className="rit-num-pill">01</span>
                  <span className="rit-status-card-icon">
                    <Icon name="shield" size={20} />
                  </span>
                </div>
                <div>
                  <h2>Seus dados estão seguros</h2>
                  <p>Treinos, alunos, fichas e histórico permanecem salvos e protegidos no servidor.</p>
                </div>
                <span className="rit-status-card-cta">
                  <span>Integridade preservada</span>
                </span>
              </div>

              <div className="rit-status-card">
                <div className="rit-status-card-top">
                  <span className="rit-num-pill">02</span>
                  <span className="rit-status-card-icon">
                    <Icon name="refresh" size={20} />
                  </span>
                </div>
                <div>
                  <h2>Reconexão inteligente</h2>
                  <p>
                    {kind === 'connection-error'
                      ? `Sua sessão foi mantida e o painel tenta reconectar em ${countdown}s automaticamente.`
                      : 'Recarregar aplica a versão mais recente da interface sem perder seu acesso.'}
                  </p>
                </div>
                <span className="rit-status-card-cta">
                  <span>{kind === 'connection-error' ? `Tentativa em ${countdown}s` : 'Pronto para atualizar'}</span>
                </span>
              </div>

              <a
                href={supportWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rit-status-card"
              >
                <div className="rit-status-card-top">
                  <span className="rit-num-pill">03</span>
                  <span className="rit-status-card-icon">
                    <Icon name="chat" size={20} />
                  </span>
                </div>
                <div>
                  <h2>Suporte direto no WhatsApp</h2>
                  <p>Se a instabilidade continuar, fale direto com nossa equipe técnica pelo WhatsApp.</p>
                </div>
                <span className="rit-status-card-cta">
                  <span>Abrir atendimento</span>
                  <ArrowUpRight />
                </span>
              </a>
            </div>
          )}
        </div>
      </section>

      <footer className="rit-footer rit-status-footer">
        <div className="rit-container">
          <div className="rit-status-footer-top">
            <div className="rit-footer-brand">
              <img
                src={isLight ? '/rit-logo-light.png' : '/landing/rit-logo-neon.png'}
                alt="Rit"
              />
              <span className="dot">•</span>
              <span className="tagline">Seu treino, no seu ritmo.</span>
            </div>

            <div className="rit-status-footer-links">
              <a href="/">Página Inicial</a>
              <a href="/termos">Termos de Uso &amp; DPA</a>
              <a href="/privacidade">Política de Privacidade (LGPD)</a>
            </div>
          </div>

          <div className="rit-footer-bottom" style={{ paddingTop: 22 }}>
            <div className="rit-footer-legal">
              <b>© 2026 {legalEntityName}</b>
              <span>treinerit.com.br • Seus treinos, alunos e dados protegidos</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
