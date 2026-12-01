// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ErrorBoundary from './ErrorBoundary.jsx'
import { DEF, useStore } from '../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

function Boom() {
  throw new Error('boom')
}

const mounted = []
function mount(el) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push({ root, host })
  act(() => root.render(el))
  return host
}

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach(({ root, host }) => {
      root.unmount()
      host.remove()
    })
  })
  useStore.setState({ S: JSON.parse(JSON.stringify(DEF)) })
  vi.restoreAllMocks()
})

describe('ErrorBoundary', () => {
  it('renderiza fallback com Recarregar, Voltar ao início e Suporte via WhatsApp sem treino ativo', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const host = mount(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    )

    const buttons = [...host.querySelectorAll('button')].map(b => b.textContent)
    expect(buttons).toContain('Reload Rit')
    expect(buttons).toContain('Voltar ao início')
    expect(buttons).not.toContain('Discard the running workout')

    const waLink = host.querySelector('a[href*="wa.me/"]')
    expect(waLink?.textContent).toContain('Suporte via WhatsApp')
  })

  it('mostra opção de descartar treino em andamento quando há S.active', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    useStore.setState({
      S: {
        ...JSON.parse(JSON.stringify(DEF)),
        active: { id: 'w-err-1', exercises: [] }
      }
    })

    const host = mount(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    )

    const buttons = [...host.querySelectorAll('button')].map(b => b.textContent)
    expect(buttons).toContain('Discard the running workout')
  })
})
