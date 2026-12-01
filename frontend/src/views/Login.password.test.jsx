// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Login from './Login.jsx'
import { api, passwordLogin, sendVerificationCode } from '../lib/api.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

/* The sign-in screen with password sign-in (#118) using the unified 5-screen Rit V8 flow. */
const mocks = vi.hoisted(() => {
  const state = { webauthn: true, config: null, sheets: [] }
  state.snapshot = () => ({
    config: state.config, S: {},
    setUser: vi.fn(), adoptProfile: vi.fn(), setGuest: vi.fn(), loadConfig: vi.fn(async () => state.config),
    pushState: vi.fn(), pullState: vi.fn(),
  })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector ? selector(mocks.snapshot()) : mocks.snapshot()
  useStore.getState = mocks.snapshot
  return { useStore, hasData: () => false }
})
vi.mock('../store/useUI.js', () => {
  const snap = () => ({ toast: vi.fn(), openSheet: render => { mocks.sheets.push(render); return {} } })
  const useUI = selector => selector ? selector(snap()) : snap()
  useUI.getState = snap
  return { useUI }
})
vi.mock('../lib/api.js', () => ({
  webauthnOK: () => mocks.webauthn, passkeyLogin: vi.fn(), passkeyRegister: vi.fn(), BIO: 'your fingerprint', bio: () => 'your fingerprint',
  api: vi.fn(async () => ({})), passkeyAssertion: vi.fn(), passwordLogin: vi.fn(), passwordRegister: vi.fn(),
  passwordResetRedeem: vi.fn(), sendVerificationCode: vi.fn(async () => ({ verificationRequired: true, challengeId: 'ch-1', maskedEmail: 'al***@exemplo.com' })),
}))
vi.mock('../lib/demo.js', () => ({ DEMO: false, REPO: 'https://example.invalid' }))
vi.mock('../sheets.jsx', () => ({ askAddDeviceData: vi.fn(), confirmSheet: vi.fn() }))

const mounted = []
function mount(el) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push({ root, host })
  act(() => root.render(el))
  return host
}
const buttons = host => [...host.querySelectorAll('button')].map(b => b.textContent.trim())
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)
function setInputValue(input, val) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, val)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

beforeEach(() => {
  mocks.webauthn = true
  mocks.config = null
  mocks.sheets.length = 0
  api.mockImplementation(async () => ({}))
  passwordLogin.mockReset()
  sendVerificationCode.mockClear()
})
afterEach(() => { act(() => { mounted.splice(0).forEach(({ root, host }) => { root.unmount(); host.remove() }) }) })

describe('Login with password sign-in (V8 inline 5-screen flow)', () => {
  it('an instance without password_login keeps the passkey-only flow', () => {
    const page = mount(<Login />)
    expect(buttons(page)).not.toContain('Entrar')
    expect(page.textContent).toContain('Passkeys use your fingerprint. No passwords to remember.')
    mocks.webauthn = false
    const noPasskeys = mount(<Login />)
    expect(noPasskeys.textContent).toContain("This browser doesn't do passkeys, but you can still use Rit locally on this device.")
    expect(buttons(noPasskeys)).not.toContain('Entrar')
  })

  it('shows the unified V8 login card with primary CTA, passkey & portal providers, and "Outras opções de acesso"', () => {
    mocks.config = { password_login: true, allow_guest: true }
    const page = mount(<Login />)
    expect(page.querySelector('h1')?.textContent).toBe('Entrar na sua conta')
    expect(page.querySelector('input[name="username"]')).toBeTruthy()
    expect(page.querySelector('input[autocomplete="current-password"]')).toBeTruthy()
    expect(buttons(page)).toContain('Entrar')
    expect(buttons(page)).toContain('Entrar com chave de acesso')
    expect(page.querySelector('a.rit-auth-v8-provider')?.textContent).toContain('Entrar no Painel')
    expect(buttons(page)).toContain('Criar conta com convite')
    expect(buttons(page)).toContain('Outras opções de acesso')
    expect(buttons(page)).not.toContain('Lost access?')

    act(() => button(page, 'Outras opções de acesso').click())
    expect(buttons(page)).toContain('Usar código de outro dispositivo')
    expect(buttons(page)).toContain('Lost access?')
    expect(buttons(page)).toContain('Continue without account')
  })

  it('a browser without passkeys hides passkey provider and still shows password login and recovery under "Outras opções de acesso"', () => {
    mocks.webauthn = false
    mocks.config = { password_login: true, allow_guest: false }
    const page = mount(<Login />)
    expect(buttons(page)).toContain('Entrar')
    expect(buttons(page)).not.toContain('Entrar com chave de acesso')
    expect(buttons(page)).toContain('Criar conta com convite')
    expect(buttons(page)).toContain('Outras opções de acesso')
    act(() => button(page, 'Outras opções de acesso').click())
    expect(buttons(page)).toContain('Lost access?')
    expect(buttons(page)).not.toContain('Usar código de outro dispositivo')
  })

  it('transitions cleanly across Register, Forgot, and 6-box OTP Verification screens', async () => {
    mocks.config = { password_login: true, invite_only: true }
    const page = mount(<Login />)

    // Go to Register
    act(() => button(page, 'Criar conta com convite').click())
    expect(page.querySelector('h1')?.textContent).toBe('Criar conta com convite')
    expect(page.querySelector('input[name="invite-code"]')).toBeTruthy()
    expect(page.querySelector('input[name="full-name"]')).toBeTruthy()
    expect(page.querySelector('input[name="phone"]')).toBeTruthy()
    expect(page.querySelector('input[name="terms-accepted"]')).toBeTruthy()

    // Back to Login, then Forgot
    act(() => button(page, 'Fazer login').click())
    expect(page.querySelector('h1')?.textContent).toBe('Entrar na sua conta')
    act(() => button(page, 'Esqueceu a senha?').click())
    expect(page.querySelector('h1')?.textContent).toBe('Recuperar senha')
    expect(page.textContent).toContain('10 minutos')
    expect(buttons(page)).toContain('Receber código pelo WhatsApp')

    // Back to Login and trigger OTP Verify screen
    act(() => button(page, 'Voltar para o login').click())
    passwordLogin.mockResolvedValueOnce({
      verificationRequired: true,
      challengeId: 'ch-login-1',
      maskedEmail: 'al***@exemplo.com',
      primaryChannel: 'email',
      hasPhone: true
    })
    act(() => {
      setInputValue(page.querySelector('input[name="username"]'), 'aluno@exemplo.com')
      setInputValue(page.querySelector('input[name="password"]'), 'minhaSenha123')
    })
    await act(async () => {
      page.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(page.querySelector('h1')?.textContent).toBe('Digite o código de verificação')
    expect(page.textContent).toContain('al***@exemplo.com')
    const otpBoxes = [...page.querySelectorAll('.rit-otp-v8-box')]
    expect(otpBoxes).toHaveLength(6)
    act(() => {
      setInputValue(otpBoxes[0], '482915')
    })
    expect(otpBoxes.map(b => b.value).join('')).toBe('482915')
  })

  it('auto-opens inline activation screen when URL has ?convite=RIT123 and keeps LGPD checkbox', () => {
    mocks.config = { password_login: true, invite_only: false }
    const origSearch = window.location.search
    window.history.replaceState({}, '', '/?tenant=academia-teste&convite=rit123')
    try {
      const page = mount(<Login />)
      expect(page.querySelector('h1')?.textContent).toBe('Ative sua conta com convite')
      expect(page.querySelector('input[name="invite-code"]')?.value).toBe('RIT123')
      expect(page.querySelector('input[name="terms-accepted"]')).toBeTruthy()
      expect(buttons(page)).toContain('Criar conta e receber código')
    } finally {
      window.history.replaceState({}, '', '/' + (origSearch || ''))
    }
  })

  it('shows clear human banner with Tentar outro código when ?convite=CODIGO_INVALIDO fails preview (404)', async () => {
    mocks.config = { password_login: true, invite_only: true }
    api.mockRejectedValueOnce(Object.assign(new Error('Convite inválido, expirado ou já utilizado.'), {
      status: 404,
      data: { ok: false, code: 'invite', error: 'Convite inválido, expirado ou já utilizado.' }
    }))
    const origSearch = window.location.search
    window.history.replaceState({}, '', '/?tenant=academia-teste&convite=CODIGO_INVALIDO')
    try {
      const page = mount(<Login />)
      await act(async () => { await new Promise(r => setTimeout(r, 0)) })
      expect(page.textContent).toContain('Código de convite não reconhecido')
      expect(page.textContent).toContain('Convite inválido, expirado ou já utilizado.')
      expect(buttons(page)).toContain('Tentar outro código')
      expect(page.querySelector('a[href*="wa.me/"]')?.textContent).toContain('Falar com a academia / personal')
      act(() => button(page, 'Tentar outro código').click())
      expect(page.querySelector('input[name="invite-code"]')?.value).toBe('')
      expect(page.textContent).not.toContain('Código de convite não reconhecido')
    } finally {
      window.history.replaceState({}, '', '/' + (origSearch || ''))
    }
  })
})
