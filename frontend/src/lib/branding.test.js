// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyGymBranding } from './branding.js'

const CUSTOM_VARS = ['--acc', '--acc-2', '--on-acc', '--acc-ink', '--knob-ring']

describe('applyGymBranding accent handling', () => {
  beforeEach(() => {
    const root = document.documentElement
    root.dataset.theme = 'light'
    delete root.dataset.accent
    for (const k of CUSTOM_VARS) root.style.removeProperty(k)
  })

  afterEach(() => {
    const root = document.documentElement
    delete root.dataset.theme
    delete root.dataset.accent
    for (const k of CUSTOM_VARS) root.style.removeProperty(k)
  })

  it('usa o preset oficial lime sem inline --acc escurecido quando primaryColor é #D0FF00 no tema claro', () => {
    applyGymBranding(
      { primaryColor: '#D0FF00', gymName: 'Personal Teste' },
      'light',
      { tenantId: 'personal1', isCustomTenant: true }
    )

    const root = document.documentElement
    expect(root.dataset.accent).toBe('lime')
    for (const k of CUSTOM_VARS) {
      expect(root.style.getPropertyValue(k)).toBe('')
    }
  })

  it('mantém data-accent="custom" com variáveis inline para cores customizadas como #3b82f6 e limpa ao voltar para #D0FF00', () => {
    applyGymBranding(
      { primaryColor: '#3b82f6', gymName: 'Academia Azul' },
      'light',
      { tenantId: 'azul', isCustomTenant: true }
    )

    const root = document.documentElement
    expect(root.dataset.accent).toBe('custom')
    expect(root.style.getPropertyValue('--acc')).toMatch(/^#[0-9a-f]{6}$/i)
    expect(root.style.getPropertyValue('--acc-ink')).toMatch(/^#[0-9a-f]{6}$/i)

    applyGymBranding(
      { primaryColor: '#D0FF00', gymName: 'Personal Teste' },
      'light',
      { tenantId: 'personal1', isCustomTenant: true }
    )

    expect(root.dataset.accent).toBe('lime')
    for (const k of CUSTOM_VARS) {
      expect(root.style.getPropertyValue(k)).toBe('')
    }
  })
})
