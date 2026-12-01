// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import NotFound from './NotFound.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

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
  window.location.hash = '#/'
})

describe('NotFound view (404)', () => {
  it('exibe mensagem clara de 404 e navega para /home ao clicar em Ir para Meus Treinos', () => {
    window.location.hash = '#/rota-desconhecida-xyz'
    const host = mount(
      <HashRouter>
        <Routes>
          <Route path="/home" element={<div data-home="1">Meus Treinos</div>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </HashRouter>
    )

    expect(host.textContent).toContain('404 · Tela não encontrada')
    expect(host.textContent).toContain('Seus treinos, cargas e evolução continuam salvos com segurança.')
    const btn = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Ir para Meus Treinos'))
    expect(btn).toBeTruthy()

    act(() => btn.click())
    expect(host.querySelector('[data-home="1"]')).toBeTruthy()
    expect(window.location.hash).toBe('#/home')
  })
})
