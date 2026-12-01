import { Component } from 'react'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { getBranding } from '../lib/branding.js'
import { markDiscarded } from '../lib/watch-sync.js'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'

function buildSupportWhatsAppUrl() {
  const branding = getBranding()
  const raw = String(branding?.contactPhone || '5591985561302').replace(/\D/g, '').replace(/^00/, '')
  const phone = (raw.length === 10 || raw.length === 11) ? `55${raw}` : (raw || '5591985561302')
  const msg = 'Olá! Preciso de ajuda no aplicativo Rit — ocorreu um erro ao carregar uma tela.'
  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
}

/**
 * Last line of defence: one bad render used to blank the whole app, with no way back —
 * a workout referencing an exercise the build doesn't know would white-screen and, since
 * the running workout is persisted, do it again on every reload.
 *
 * Sits inside #app so the tab bar stays usable; the shell keys this subtree on the route,
 * so switching tabs re-mounts it and clears the error by itself.
 */
export default class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false } }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(err) { console.error('Rit render error:', err) }

  render() {
    if (!this.state.failed) return this.props.children
    const active = useStore.getState().S.active
    const supportWaUrl = buildSupportWhatsAppUrl()
    return (
      <div
        style={{
          position: 'relative',
          overflow: 'hidden',
          padding: '28px 16px 40px',
          minHeight: 'calc(100dvh - 110px)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center'
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: -40,
            left: '50%',
            transform: 'translateX(-50%)',
            width: 680,
            height: 360,
            pointerEvents: 'none',
            background:
              'radial-gradient(210px 120px at 24% 38%, color-mix(in srgb, var(--acc, #D0FF00) 20%, transparent), transparent 65%), radial-gradient(210px 120px at 76% 38%, color-mix(in srgb, var(--acc, #D0FF00) 20%, transparent), transparent 65%)'
          }}
        />

        <div className="narrow" style={{ position: 'relative', zIndex: 1, width: '100%' }}>
          <div style={{ textAlign: 'center', marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '7px 16px',
                  borderRadius: 999,
                  fontSize: 14,
                  fontWeight: 500,
                  background: 'var(--surface, var(--bg-el))',
                  border: 'var(--hair, 1px) solid var(--sep)',
                  color: 'var(--label)'
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: 'var(--acc-ink, var(--acc, #D0FF00))',
                    display: 'inline-block'
                  }}
                />
                <span>Falha ao carregar tela</span>
              </span>
            </div>

            <h2
              style={{
                margin: '0 0 10px',
                fontSize: 'clamp(26px, 5vw, 34px)',
                fontWeight: 700,
                lineHeight: 1.14,
                letterSpacing: '-0.03em',
                color: 'var(--label)'
              }}
            >
              {t('Something went wrong')}
            </h2>

            <p
              style={{
                margin: '0 auto 22px',
                maxWidth: 420,
                fontSize: 15.5,
                lineHeight: 1.55,
                color: 'var(--label-2)'
              }}
            >
              {t('This screen could not be drawn. Your data is safe on this device.')}
            </p>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                maxWidth: 340,
                margin: '0 auto'
              }}
            >
              <Button
                variant="primary"
                icon="reset"
                onClick={() => location.reload()}
                style={{ fontSize: 16, minHeight: 48, borderRadius: 999 }}
              >
                {t('Reload Rit')}
              </Button>
              <Button
                variant="tinted"
                icon="house"
                onClick={() => {
                  this.setState({ failed: false })
                  window.location.hash = '#/'
                }}
                style={{ fontSize: 15, minHeight: 46, borderRadius: 999 }}
              >
                Voltar ao início
              </Button>
              {active && (
                <Button
                  variant="danger"
                  icon="trash"
                  onClick={() => {
                    // The watch hears it was discarded, not finished (#776).
                    markDiscarded(useStore.getState().S.active?.id)
                    useStore.getState().update(s => { s.active = null })
                    location.reload()
                  }}
                  style={{ fontSize: 15, minHeight: 46, borderRadius: 999 }}
                >
                  {t('Discard the running workout')}
                </Button>
              )}
              <a
                href={supportWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn ghost dim"
                style={{
                  textDecoration: 'none',
                  justifyContent: 'center',
                  fontSize: 14,
                  minHeight: 44,
                  borderRadius: 999
                }}
              >
                Suporte via WhatsApp
              </a>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 10
            }}
          >
            <div
              className="card"
              style={{
                padding: '14px 14px',
                borderRadius: 16,
                background: 'var(--surface, var(--bg-el))',
                border: 'var(--hair, 1px) solid var(--sep)',
                margin: 0
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--acc-ink, var(--acc, #D0FF00))', marginBottom: 4 }}>
                01 · Treinos salvos
              </div>
              <div style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--label-2)' }}>
                Seus dados continuam gravados neste dispositivo.
              </div>
            </div>

            <div
              className="card"
              style={{
                padding: '14px 14px',
                borderRadius: 16,
                background: 'var(--surface, var(--bg-el))',
                border: 'var(--hair, 1px) solid var(--sep)',
                margin: 0
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--acc-ink, var(--acc, #D0FF00))', marginBottom: 4 }}>
                02 · Recuperação rápida
              </div>
              <div style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--label-2)' }}>
                Recarregar ou voltar ao início restaura sua tela.
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }
}
