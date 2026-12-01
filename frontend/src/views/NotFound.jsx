import { useNavigate } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import { getBranding } from '../lib/branding.js'

function buildSupportWhatsAppUrl() {
  const branding = getBranding()
  const raw = String(branding?.contactPhone || '5591985561302').replace(/\D/g, '').replace(/^00/, '')
  const phone = (raw.length === 10 || raw.length === 11) ? `55${raw}` : (raw || '5591985561302')
  const msg = 'Olá! Abri um link que não foi encontrado no aplicativo Rit.'
  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
}

export default function NotFound() {
  const navigate = useNavigate()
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
        <div style={{ textAlign: 'center', marginBottom: 26 }}>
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
              <span>404 · Tela não encontrada</span>
            </span>
          </div>

          <div
            aria-hidden="true"
            style={{
              fontSize: 'clamp(48px, 11vw, 72px)',
              fontWeight: 800,
              lineHeight: 0.95,
              letterSpacing: '-0.05em',
              color: 'var(--acc-ink, var(--acc, #D0FF00))',
              marginBottom: 12
            }}
          >
            404
          </div>

          <h1
            style={{
              margin: '0 0 10px',
              fontSize: 'clamp(28px, 5vw, 38px)',
              fontWeight: 700,
              lineHeight: 1.12,
              letterSpacing: '-0.03em',
              color: 'var(--label)'
            }}
          >
            Esta tela não existe no Rit
          </h1>

          <p
            style={{
              margin: '0 auto 24px',
              maxWidth: 420,
              fontSize: 15.5,
              lineHeight: 1.55,
              color: 'var(--label-2)'
            }}
          >
            O endereço pode estar incorreto ou ter sido movido. Seus treinos, cargas e evolução continuam salvos com segurança.
          </p>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              maxWidth: 340,
              margin: '0 auto'
            }}
          >
            <button
              type="button"
              onClick={() => navigate('/home', { replace: true })}
              style={{
                width: '100%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '9px 10px 9px 20px',
                borderRadius: 999,
                border: 0,
                background: 'var(--acc, #D0FF00)',
                color: 'var(--on-acc, #000000)',
                fontFamily: 'inherit',
                fontSize: 16,
                fontWeight: 700,
                cursor: 'pointer',
                minHeight: 48
              }}
            >
              <span>Ir para Meus Treinos</span>
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  background: '#080808',
                  color: '#D0FF00',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <Icon name="arrowUp" size={15} style={{ transform: 'rotate(45deg)' }} />
              </span>
            </button>

            <a
              href={supportWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                width: '100%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '9px 10px 9px 20px',
                borderRadius: 999,
                background: 'var(--surface, var(--bg-el))',
                border: 'var(--hair, 1px) solid var(--sep)',
                color: 'var(--label)',
                fontSize: 14.5,
                fontWeight: 600,
                textDecoration: 'none',
                minHeight: 46
              }}
            >
              <span>Falar com a academia / suporte</span>
              <span
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  background: 'var(--acc, #D0FF00)',
                  color: 'var(--on-acc, #000000)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <Icon name="info" size={15} />
              </span>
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
              Sua ficha atual e cronograma seguem intactos.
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
              02 · Cargas protegidas
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--label-2)' }}>
              Recordes e histórico continuam sincronizados.
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
