import { useState, useRef, useEffect } from 'react'
import { useStore, hasData } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import {
  api,
  webauthnOK,
  passkeyLogin,
  passkeyRegister,
  passkeyError,
  bio,
  passwordLogin,
  passwordRegister,
  passwordResetRedeem,
  sendVerificationCode
} from '../lib/api.js'
import { t } from '../lib/i18n.js'
import { DEMO } from '../lib/demo.js'
import { guestAllowed } from '../lib/guest.js'
import Icon from '../components/Icon.jsx'
import { Button, Segmented } from '../components/ui.jsx'
import { askAddDeviceData } from '../sheets.jsx'
import {
  passwordOn,
  PasswordRegisterForm,
  MIN_PASSWORD,
  looksLikeEmail,
  looksLikePhone,
  formatPhoneInput,
  passwordError,
  describeOtpChannel
} from '../components/PasswordAuth.jsx'
import OtpCodeInput from '../components/OtpCodeInput.jsx'
import { openDeviceLinkRedeem } from '../components/Passkeys.jsx'
import { openLostAccess } from '../components/LostAccess.jsx'
import { useBranding } from '../lib/branding.js'
import { MOBILE } from '../lib/mobile.js'
import {
  buildAndroidAppIntentUrl,
  getOrCreateDeviceId,
  getTrustedDeviceToken,
  redirectStaffToPortal,
  RIT_PORTAL_URL
} from '../lib/rit-native.js'
import { isFullSurfaceEnabled } from '../lib/mvp-flags.js'
import InstallPwaBanner from '../components/InstallPwaBanner.jsx'

function readInviteCodeFromUrl() {
  if (typeof window === 'undefined') return ''
  try {
    const sp = new URLSearchParams(window.location.search)
    const raw = sp.get('convite') || sp.get('invite') || sp.get('code') || ''
    return String(raw).trim().toUpperCase().slice(0, 40)
  } catch {
    return ''
  }
}

function clearInviteFromUrl() {
  if (typeof window === 'undefined' || !window.history?.replaceState) return
  try {
    const u = new URL(window.location.href)
    u.searchParams.delete('convite')
    u.searchParams.delete('invite')
    u.searchParams.delete('code')
    if (/\/cadastro\/?$/i.test(u.pathname)) {
      u.pathname = u.pathname.replace(/cadastro\/?$/i, '') || '/'
    }
    window.history.replaceState({}, '', u.pathname + u.search + u.hash)
  } catch { /* ignore */ }
}

function buildWhatsappSupportUrl(contactPhone, text) {
  const digits = String(contactPhone || '5591985561302').replace(/\D/g, '').replace(/^00/, '')
  const full = (digits.length === 10 || digits.length === 11) ? `55${digits}` : (digits || '5591985561302')
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`
}

function resolveOtpTarget(challenge, fallbackEmail = '') {
  const { activeChannel } = describeOtpChannel(challenge)
  const target = activeChannel === 'whatsapp'
    ? (challenge?.maskedPhone || 'seu WhatsApp')
    : (challenge?.maskedEmail || fallbackEmail || 'seu e-mail')
  return { activeChannel, target }
}

function RegisterSheet({ close, initialCode = '' }) {
  const { setUser, pushState, pullState, loadConfig } = useStore()
  const config = useStore(s => s.config)
  const cleanInitialCode = String(initialCode || '').trim().toUpperCase()
  const [name, setName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteIssue, setInviteIssue] = useState('')
  const [code, setCode] = useState(cleanInitialCode)
  const inviteOnly = !!config?.invite_only
  const showCodeField = true
  const pwOn = passwordOn(config)
  const branding = useBranding()
  const hasInviteLinkCode = Boolean(cleanInitialCode)
  const [how, setHow] = useState(
    !webauthnOK() || ((branding.isCustomTenant || hasInviteLinkCode) && pwOn) ? 'password' : 'passkey'
  )
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const ref = useRef(null)
  useEffect(() => { setTimeout(() => ref.current?.focus(), 250) }, [])
  useEffect(() => { loadConfig() }, [loadConfig])
  useEffect(() => {
    if (!cleanInitialCode) return
    let active = true
    setInviteIssue('')
    Promise.resolve(api(`/api/invite/preview?code=${encodeURIComponent(cleanInitialCode)}`))
      .then(data => {
        if (!active) return
        if (data?.ok === false || data?.valid === false || data?.code === 'invite') {
          setInviteIssue(data?.error || 'Este código de convite não é válido, já foi utilizado ou expirou.')
          return
        }
        if (data?.studentName) setName(prev => prev || data.studentName)
        if (data?.studentEmail) setInviteEmail(prev => prev || data.studentEmail)
      })
      .catch(err => {
        if (!active) return
        const st = Number(err?.status || 0)
        if (st === 400 || st === 404 || st === 410 || err?.data?.code === 'invite') {
          setInviteIssue(err?.data?.error || 'Este código de convite não é válido, já foi utilizado ou expirou.')
        }
      })
    return () => { active = false }
  }, [cleanInitialCode])
  const go = async () => {
    if (busyRef.current) return
    const n = name.trim()
    if (!n) { useUI.getState().toast(t('Enter a name')); return }
    if (inviteOnly && !code.trim()) { useUI.getState().toast(t('An invite code is required')); return }
    if (!termsAccepted) { useUI.getState().toast('Aceite os Termos de Uso e a Política de Privacidade (LGPD) para continuar.'); return }
    busyRef.current = true
    setBusy(true)
    try {
      const u = await passkeyRegister(n, code.trim(), { termsAccepted: true })
      clearInviteFromUrl()
      setUser(u); close()
      if (hasData(useStore.getState().S)) { await pushState(); useUI.getState().toast(t('Profile created, and this device’s data moved into it')) }
      else { await pullState(); useUI.getState().toast(t('Welcome, {0}', u.name)) }
    } catch (e) { if (e.name !== 'NotAllowedError' && e.name !== 'AbortError') useUI.getState().toast(passkeyError(e, t('Registration failed'))) }
    finally { busyRef.current = false; setBusy(false) }
  }
  const inviteSupportUrl = buildWhatsappSupportUrl(
    branding.contactPhone,
    'Olá! Meu link de convite no Rit apresentou código inválido ou expirado.'
  )
  const inviteIssueBanner = inviteIssue && (
    <div
      role="alert"
      style={{
        marginBottom: 14,
        padding: '12px 14px',
        borderRadius: 12,
        background: 'rgba(255, 69, 58, 0.12)',
        border: '1px solid rgba(255, 69, 58, 0.35)',
        textAlign: 'start',
        fontSize: 14,
        lineHeight: 1.45
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 4 }}>Código de convite não reconhecido</div>
      <div style={{ marginBottom: 10 }}>{inviteIssue}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Button
          variant="tinted"
          onClick={() => {
            setCode('')
            setInviteIssue('')
            clearInviteFromUrl()
          }}
          style={{ fontSize: 14, minHeight: 38 }}
        >
          Tentar outro código
        </Button>
        <a
          href={inviteSupportUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn ghost"
          style={{ fontSize: 14, minHeight: 38, textDecoration: 'none' }}
        >
          Falar com a academia / personal
        </a>
      </div>
    </div>
  )
  const choose = !hasInviteLinkCode && pwOn && webauthnOK() && <>
    <Segmented options={[{ value: 'passkey', label: t('Passkey'), icon: 'fingerprint' }, { value: 'password', label: t('Password'), icon: 'key' }]}
      value={how} onChange={setHow} />
    <div style={{ height: 12 }} />
  </>
  if (pwOn && (how === 'password' || hasInviteLinkCode)) return <>
    <h3>{hasInviteLinkCode ? 'Ative sua conta com convite' : t('Create your profile')}</h3>
    {choose}
    {inviteIssueBanner}
    <div className="muted small" style={{ marginBottom: 14, fontSize: 14 }}>
      {hasInviteLinkCode
        ? 'Confirme seus dados e crie sua senha para acessar seus treinos no Rit.'
        : 'Crie sua conta com seu nome, e-mail, telefone (WhatsApp) e código de convite do professor.'}
    </div>
    <PasswordRegisterForm
      close={close}
      inviteOnly={inviteOnly}
      name={name}
      setName={setName}
      code={code}
      setCode={setCode}
      initialEmail={inviteEmail}
      forceShowCode={true}
      requireEmailOtp={true}
      onRegistered={clearInviteFromUrl}
    />
  </>
  return <>
    <h3>{t('Create your profile')}</h3>
    {choose}
    {inviteIssueBanner}
    <div className="muted small" style={{ marginBottom: 14, fontSize: 14 }}>{t('Pick a name, then confirm with {0}. The passkey lives on your device, so no password needed.', bio())}</div>
    <input ref={ref} className="input" placeholder={t('Your name')} maxLength={40} value={name} onChange={e => setName(e.target.value)} />
    {showCodeField && <>
      <div style={{ height: 10 }} />
      <input className="input" placeholder={t('Invite code')} maxLength={40} value={code}
        onChange={e => setCode(e.target.value.toUpperCase())} style={{ letterSpacing: '.14em', fontWeight: 600, textAlign: 'center' }} />
      <div className="dim small" style={{ marginTop: 6, fontSize: 14 }}>
        {inviteOnly ? t('This app is invite-only. Enter the code you were given.') : t('Invite code linked to your gym profile.')}
      </div>
    </>}
    <div style={{ height: 12 }} />
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, textAlign: 'start', fontSize: 14, lineHeight: 1.45, cursor: 'pointer', marginBottom: 12 }}>
      <input
        type="checkbox"
        name="terms-accepted"
        checked={termsAccepted}
        onChange={e => setTermsAccepted(e.target.checked)}
        style={{ width: 18, height: 18, marginTop: 2, accentColor: '#D0FF00', flexShrink: 0 }}
      />
      <span>
        Li e concordo com os{' '}
        <a href={`${RIT_PORTAL_URL}/termos`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--acc-ink, #D0FF00)', textDecoration: 'underline' }}>
          Termos de Uso
        </a>{' '}
        e a{' '}
        <a href={`${RIT_PORTAL_URL}/privacidade`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--acc-ink, #D0FF00)', textDecoration: 'underline' }}>
          Política de Privacidade (LGPD)
        </a>
        , autorizando o tratamento dos meus dados de treino, peso e avaliações físicas.
      </span>
    </label>
    <Button variant="primary" onClick={go} disabled={busy}>{t('Create passkey')}</Button>
  </>
}

export default function Login() {
  const { setUser, adoptProfile, setGuest, pushState, pullState } = useStore()
  const config = useStore(s => s.config)
  const canGuest = guestAllowed(config)
  const pwOn = passwordOn(config)
  const inviteOnly = !!config?.invite_only
  const branding = useBranding()
  const fullSurface = isFullSurfaceEnabled()

  const initialInvite = readInviteCodeFromUrl()
  const lastUser = typeof localStorage !== 'undefined' ? (localStorage.getItem('rit_last_username') || '') : ''

  // Inline 5-screen auth state (when pwOn === true)
  const [screen, setScreen] = useState(() => (initialInvite ? 'register' : 'login'))
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  const [moreAccessOpen, setMoreAccessOpen] = useState(false)

  // Screen 01: Login
  const [loginEmail, setLoginEmail] = useState(() => (looksLikeEmail(lastUser) ? lastUser : ''))
  const [loginPw, setLoginPw] = useState('')
  const [showLoginPw, setShowLoginPw] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)

  // Screen 02: Register
  const [regCode, setRegCode] = useState(initialInvite)
  const [regName, setRegName] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regPhone, setRegPhone] = useState('')
  const [regPw, setRegPw] = useState('')
  const [showRegPw, setShowRegPw] = useState(false)
  const [regTerms, setRegTerms] = useState(false)
  const [inviteIssue, setInviteIssue] = useState('')

  // Screen 03: Forgot
  const [forgotEmail, setForgotEmail] = useState(() => (looksLikeEmail(lastUser) ? lastUser : ''))

  // Screen 04: OTP Verify (login | register)
  const [otpPurpose, setOtpPurpose] = useState('login')
  const [otpChallenge, setOtpChallenge] = useState(null)
  const [otpCode, setOtpCode] = useState('')
  const [resendingChannel, setResendingChannel] = useState('')
  const [resendSeconds, setResendSeconds] = useState(0)

  // Screen 05: OTP Reset (new password)
  const [resetChallenge, setResetChallenge] = useState(null)
  const [resetOtpCode, setResetOtpCode] = useState('')
  const [resetPw, setResetPw] = useState('')
  const [resetPwAgain, setResetPwAgain] = useState('')
  const [showResetPw, setShowResetPw] = useState(false)

  const signInRef = useRef(false)
  const autoOpenedInviteRef = useRef(false)
  const previewedInviteRef = useRef('')

  // Passkey-only fallback: auto-open RegisterSheet if URL has ?convite=...
  useEffect(() => {
    if (DEMO || pwOn || autoOpenedInviteRef.current) return
    const urlInvite = readInviteCodeFromUrl()
    if (!urlInvite) return
    autoOpenedInviteRef.current = true
    useUI.getState().openSheet(close => <RegisterSheet close={close} initialCode={urlInvite} />)
  }, [pwOn])

  // Fetch invite preview once when arriving with ?convite=...
  useEffect(() => {
    if (DEMO || !pwOn || !initialInvite) return
    if (previewedInviteRef.current === initialInvite) return
    previewedInviteRef.current = initialInvite
    let active = true
    setInviteIssue('')
    Promise.resolve(api(`/api/invite/preview?code=${encodeURIComponent(initialInvite)}`))
      .then(data => {
        if (!active) return
        if (data?.ok === false || data?.valid === false || data?.code === 'invite') {
          setInviteIssue(data?.error || 'Este código de convite não é válido, já foi utilizado ou expirou.')
          return
        }
        if (data?.studentName) setRegName(prev => prev || data.studentName)
        if (data?.studentEmail) setRegEmail(prev => prev || data.studentEmail)
      })
      .catch(e => {
        if (!active) return
        const st = Number(e?.status || 0)
        if (st === 400 || st === 404 || st === 410 || e?.data?.code === 'invite') {
          setInviteIssue(e?.data?.error || 'Este código de convite não é válido, já foi utilizado ou expirou.')
        }
      })
    return () => { active = false }
  }, [pwOn, initialInvite])

  // Countdown for OTP resend
  useEffect(() => {
    if (resendSeconds <= 0) return
    const timer = setTimeout(() => setResendSeconds(s => Math.max(0, s - 1)), 1000)
    return () => clearTimeout(timer)
  }, [resendSeconds])

  const switchScreen = next => {
    setErr(null)
    if (next === 'forgot' && !forgotEmail && looksLikeEmail(loginEmail)) {
      setForgotEmail(loginEmail)
    }
    setScreen(next)
  }

  const completeSignIn = async (u, savedIdentifier = '') => {
    const idToStore = savedIdentifier || u?.name || ''
    if (rememberMe && idToStore) {
      try { localStorage.setItem('rit_last_username', idToStore) } catch { /* ignore */ }
    } else if (!rememberMe) {
      try { localStorage.removeItem('rit_last_username') } catch { /* ignore */ }
    }
    setUser(u, { adopt: true })
    await adoptProfile(askAddDeviceData)
    useUI.getState().toast(t('Welcome back, {0}', u.name))
  }

  const completeRegister = async u => {
    clearInviteFromUrl()
    if (u?.name) {
      try { localStorage.setItem('rit_last_username', u.name) } catch { /* ignore */ }
    }
    setUser(u)
    if (hasData(useStore.getState().S)) {
      await pushState()
      useUI.getState().toast(t('Profile created, and this device’s data moved into it'))
    } else {
      await pullState()
      useUI.getState().toast(t('Welcome, {0}', u.name))
    }
  }

  const handleAuthError = e => {
    const msg = passwordError(e)
    setErr(msg)
    if (e?.data?.code === 'staff-account') {
      useUI.getState().toast(msg)
      setTimeout(() => redirectStaffToPortal(e.data), 600)
    }
  }

  const signIn = async () => {
    if (signInRef.current) return
    signInRef.current = true
    setSigningIn(true)
    try {
      const u = await passkeyLogin()
      try { if (u?.name) localStorage.setItem('rit_last_username', u.name) } catch { /* ignore */ }
      setUser(u, { adopt: true })
      await adoptProfile(askAddDeviceData)
      useUI.getState().toast(t('Welcome back, {0}', u.name))
    } catch (e) {
      if (e?.data?.code === 'staff-account') {
        useUI.getState().toast('Esta conta é de Professor/Gestão. Redirecionando para o Rit Painel...')
        setTimeout(() => redirectStaffToPortal(e.data), 600)
      } else if (e.name !== 'NotAllowedError' && e.name !== 'AbortError') {
        useUI.getState().toast(passkeyError(e, t('Sign-in failed')))
      }
    } finally {
      signInRef.current = false
      setSigningIn(false)
    }
  }

  // Screen 01 submit
  const handleLoginSubmit = async ev => {
    ev.preventDefault()
    if (busy) return
    const mail = loginEmail.trim()
    if (!mail) { setErr('Informe seu e-mail cadastrado.'); return }
    if (!looksLikeEmail(mail)) { setErr(t('That is not an e-mail address.')); return }
    if (!loginPw) { setErr('Informe sua senha.'); return }

    setBusy(true)
    setErr(null)
    try {
      const res = await passwordLogin(mail, loginPw, {
        requireEmailOtp: true,
        deviceId: getOrCreateDeviceId(),
        trustedDeviceToken: getTrustedDeviceToken(mail) || undefined
      })
      if (res?.verificationRequired && res?.challengeId) {
        setOtpPurpose('login')
        setOtpChallenge(res)
        setOtpCode('')
        setResendSeconds(42)
        setScreen('otp-verify')
        return
      }
      await completeSignIn(res, mail)
    } catch (e) {
      handleAuthError(e)
    } finally {
      setBusy(false)
    }
  }

  // Screen 02 submit
  const handleRegisterSubmit = async ev => {
    ev.preventDefault()
    if (busy) return
    const cleanCode = regCode.trim().toUpperCase()
    const n = regName.trim()
    const mail = regEmail.trim()
    const tel = regPhone.trim()
    if (inviteOnly && !cleanCode) { setErr(t('An invite code is required')); return }
    if (!n) { setErr(t('Enter a name')); return }
    if (!mail || !looksLikeEmail(mail)) { setErr('Informe um e-mail válido para ativar sua conta.'); return }
    if (!looksLikePhone(tel)) { setErr('Informe um celular com DDD válido para receber avisos do seu professor.'); return }
    if (regPw.length < MIN_PASSWORD) { setErr(t('Pick a password of at least {0} characters', MIN_PASSWORD)); return }
    if (!regTerms) { setErr('Aceite os Termos de Uso e a Política de Privacidade (LGPD) para continuar.'); return }

    setBusy(true)
    setErr(null)
    try {
      const res = await sendVerificationCode({
        purpose: 'register',
        email: mail,
        phone: tel,
        requirePhone: true,
        name: n,
        password: regPw,
        code: cleanCode,
        channel: 'auto'
      })
      if (res?.verificationRequired && res?.challengeId) {
        setOtpPurpose('register')
        setOtpChallenge(res)
        setOtpCode('')
        setResendSeconds(42)
        setScreen('otp-verify')
        return
      }
      const u = await passwordRegister(n, regPw, cleanCode, mail, {
        requirePhone: true,
        phone: tel,
        termsAccepted: true
      })
      await completeRegister(u)
    } catch (e) {
      handleAuthError(e)
    } finally {
      setBusy(false)
    }
  }

  // Screen 03 submit
  const handleForgotSubmit = async (ev, channel = 'auto') => {
    if (ev) ev.preventDefault()
    if (busy) return
    const mail = forgotEmail.trim()
    if (!mail) { setErr('Informe seu e-mail cadastrado.'); return }
    if (!looksLikeEmail(mail)) { setErr(t('That is not an e-mail address.')); return }

    setBusy(true)
    setErr(null)
    try {
      const res = await sendVerificationCode({
        purpose: 'reset',
        email: mail,
        channel
      })
      if (res?.challengeId) {
        setResetChallenge(res)
        setResetOtpCode('')
        setResetPw('')
        setResetPwAgain('')
        setResendSeconds(42)
        setScreen('otp-reset')
        if (channel === 'whatsapp') {
          useUI.getState().toast('Código enviado para seu WhatsApp!')
        }
      }
    } catch (e) {
      handleAuthError(e)
    } finally {
      setBusy(false)
    }
  }

  // Screen 04 submit (login or register OTP)
  const handleVerifyOtpSubmit = async ev => {
    ev.preventDefault()
    if (busy || !otpChallenge) return
    const cleanOtp = otpCode.replace(/\D/g, '')
    if (cleanOtp.length !== 6) {
      setErr('Digite o código de verificação de 6 dígitos.')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      if (otpPurpose === 'register') {
        const u = await passwordRegister(
          regName.trim(),
          regPw,
          regCode.trim().toUpperCase(),
          regEmail.trim(),
          {
            requireEmailOtp: true,
            requirePhone: true,
            phone: regPhone.trim(),
            deviceId: getOrCreateDeviceId(),
            challengeId: otpChallenge.challengeId,
            otpCode: cleanOtp,
            termsAccepted: true
          }
        )
        await completeRegister(u)
      } else {
        const mail = loginEmail.trim()
        const u = await passwordLogin(mail, loginPw, {
          requireEmailOtp: true,
          deviceId: getOrCreateDeviceId(),
          challengeId: otpChallenge.challengeId,
          otpCode: cleanOtp
        })
        await completeSignIn(u, mail)
      }
    } catch (e) {
      handleAuthError(e)
    } finally {
      setBusy(false)
    }
  }

  // Resend OTP for Screen 04 or Screen 05
  const handleResendOtp = async (channel, purposeOverride = otpPurpose) => {
    const activeChallenge = purposeOverride === 'reset' ? resetChallenge : otpChallenge
    if (busy || resendingChannel || !activeChallenge) return
    setResendingChannel(channel)
    setErr(null)
    try {
      const payload = purposeOverride === 'register'
        ? {
          purpose: 'register',
          email: regEmail.trim(),
          phone: regPhone.trim(),
          requirePhone: true,
          name: regName.trim(),
          password: regPw,
          code: regCode.trim().toUpperCase(),
          channel
        }
        : purposeOverride === 'reset'
          ? {
            purpose: 'reset',
            email: forgotEmail.trim(),
            channel
          }
          : {
            purpose: 'login',
            email: loginEmail.trim(),
            password: loginPw,
            challengeId: activeChallenge.challengeId,
            channel
          }
      const res = await sendVerificationCode(payload)
      if (res?.challengeId) {
        if (purposeOverride === 'reset') setResetChallenge(res)
        else setOtpChallenge(res)
        setResendSeconds(42)
        useUI.getState().toast(
          channel === 'whatsapp'
            ? 'Código reenviado para seu WhatsApp!'
            : 'Código reenviado para seu e-mail!'
        )
      }
    } catch (e) {
      handleAuthError(e)
    } finally {
      setResendingChannel('')
    }
  }

  // Screen 05 submit (reset password with 6-digit OTP)
  const handleResetSubmit = async ev => {
    ev.preventDefault()
    if (busy || !resetChallenge) return
    const mail = forgotEmail.trim()
    const cleanOtp = resetOtpCode.replace(/\D/g, '')
    if (cleanOtp.length !== 6) { setErr('Digite o código de verificação de 6 dígitos.'); return }
    if (resetPw.length < MIN_PASSWORD) { setErr(t('Pick a password of at least {0} characters', MIN_PASSWORD)); return }
    if (resetPw !== resetPwAgain) { setErr(t('Those passwords don’t match')); return }

    setBusy(true)
    setErr(null)
    try {
      const u = await passwordResetRedeem(mail, '', resetPw, {
        challengeId: resetChallenge.challengeId,
        otpCode: cleanOtp,
        deviceId: getOrCreateDeviceId()
      })
      await completeSignIn(u, mail)
    } catch (e) {
      handleAuthError(e)
    } finally {
      setBusy(false)
    }
  }

  const registerPasskeyFlow = () => useUI.getState().openSheet(close => <RegisterSheet close={close} initialCode={readInviteCodeFromUrl()} />)

  const titleText = branding.isCustomTenant && branding.gymName ? branding.gymName : 'Rit'
  const subText = branding.isCustomTenant && branding.slogan ? branding.slogan : t('Your workouts. Your weights. Your profile.')
  const [isLightTheme, setIsLightTheme] = useState(
    () => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light'
  )
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return
    const sync = () => setIsLightTheme(document.documentElement.dataset.theme === 'light')
    sync()
    const obs = new MutationObserver(sync)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
  }, [])

  const brandHeader = (
    <div className="rit-auth-v8-logo">
      {branding.isCustomTenant && branding.logoUrl && !branding.logoUrl.startsWith('blob:') ? (
        <>
          <img src={branding.logoUrl} alt={titleText} className="tenant-logo-img" />
          <div className="rit-auth-v8-tenant-name">{titleText}</div>
        </>
      ) : !branding.isCustomTenant ? (
        <img
          src={isLightTheme ? './rit-logo-light.png' : './rit-logo.png'}
          alt="Rit"
          className="rit-logo-img"
        />
      ) : (
        <>
          <div style={{ color: 'var(--v8-link)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="dumbbell" size={38} />
          </div>
          <div className="rit-auth-v8-tenant-name">{titleText}</div>
        </>
      )}
    </div>
  )

  // Demo build: local guest profile only
  if (DEMO) {
    return (
      <div className="rit-auth-v8-stage">
        <div className="rit-auth-v8-card" style={{ textAlign: 'center' }}>
          <div>
            {brandHeader}
            <div className="rit-auth-v8-intro" style={{ textAlign: 'center' }}>
              <h1>{titleText}</h1>
              <p>{t('Live demo. Everything stays in this browser.')}</p>
            </div>
            <div className="rit-auth-v8-actions">
              <Button variant="primary" icon="play" onClick={() => setGuest(true)}>{t('Start the demo')}</Button>
            </div>
            <div className="rit-auth-v8-note" style={{ textAlign: 'start' }}>
              <span>{t('Ambiente de demonstração. Seus dados de treino ficam salvos no navegador para você testar todos os recursos do Rit.')}</span>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const isAndroidBrowser = !MOBILE && typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent || '')
  const hasUrlInviteOrTenant = typeof window !== 'undefined' && (
    Boolean(initialInvite) ||
    /\/cadastro/i.test(window.location.pathname || '') ||
    /[?&]tenant=/i.test(window.location.search || '')
  )

  const androidIntentBanner = fullSurface && isAndroidBrowser && hasUrlInviteOrTenant && (
    <div className="rit-auth-v8-note" style={{ flexDirection: 'column', alignItems: 'stretch', marginBottom: 14 }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--v8-ink)', textAlign: 'center' }}>
        Já tem o aplicativo Rit instalado no celular?
      </div>
      <a
        href={buildAndroidAppIntentUrl()}
        className="rit-auth-v8-primary"
      >
        Abrir direto no Aplicativo Rit
      </a>
    </div>
  )

  const inviteSupportUrl = buildWhatsappSupportUrl(
    branding.contactPhone,
    'Olá! Meu link de convite no Rit apresentou código inválido ou expirado.'
  )

  const inviteIssueBanner = inviteIssue && (
    <div
      role="alert"
      style={{
        marginBottom: 14,
        padding: '12px 14px',
        borderRadius: 12,
        background: 'rgba(255, 69, 58, 0.12)',
        border: '1px solid rgba(255, 69, 58, 0.35)',
        textAlign: 'start',
        fontSize: 14,
        lineHeight: 1.45,
        color: 'var(--v8-ink)'
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 4 }}>Código de convite não reconhecido</div>
      <div style={{ marginBottom: 10 }}>{inviteIssue}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Button
          variant="tinted"
          onClick={() => {
            setRegCode('')
            setInviteIssue('')
            clearInviteFromUrl()
          }}
          style={{ fontSize: 14, minHeight: 38 }}
        >
          Tentar outro código
        </Button>
        <a
          href={inviteSupportUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn ghost"
          style={{ fontSize: 14, minHeight: 38, textDecoration: 'none' }}
        >
          Falar com a academia / personal
        </a>
      </div>
    </div>
  )

  const errorBanner = err && (
    <div
      role="alert"
      style={{
        marginTop: 12,
        padding: '11px 14px',
        borderRadius: 10,
        background: 'rgba(255, 69, 58, 0.12)',
        border: '1px solid rgba(255, 69, 58, 0.35)',
        color: 'var(--v8-ink)',
        fontSize: 14,
        lineHeight: 1.45
      }}
    >
      {err}
    </div>
  )

  const portalProviderButton = (
    <a
      href={RIT_PORTAL_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="rit-auth-v8-provider"
    >
      <Icon name="layout" size={18} />
      <span>Entrar no Painel</span>
      <span className="rit-auth-v8-provider-sub">· Personal / Academia</span>
    </a>
  )

  // Passkey-only or no-password instances: preserve exact expected passkey flow inside V8 card
  if (!pwOn) {
    return (
      <div className="rit-auth-v8-stage">
        <div className="rit-auth-v8-card">
          <div>
            {brandHeader}
            <div className="rit-auth-v8-intro" style={{ textAlign: 'center' }}>
              <h1>{branding.isCustomTenant ? titleText : 'Entrar na sua conta'}</h1>
              <p>{subText}</p>
            </div>
            {androidIntentBanner}
            {webauthnOK() ? (
              <div className="rit-auth-v8-actions">
                <Button variant="primary" icon="fingerprint" onClick={signIn} disabled={signingIn}>
                  {t('Sign in with passkey')}
                </Button>
                <Button icon="plusCircle" onClick={registerPasskeyFlow}>
                  {t('Create new profile')}
                </Button>
                <Button variant="ghost" className="dim" icon="qr" onClick={openDeviceLinkRedeem} style={{ fontSize: 14 }}>
                  {t('Use a code from your other device')}
                </Button>
                <Button variant="ghost" className="dim" onClick={openLostAccess} style={{ fontSize: 14 }}>
                  {t('Lost access?')}
                </Button>
                {canGuest && (
                  <Button variant="ghost" className="dim" onClick={() => setGuest(true)} style={{ fontSize: 14 }}>
                    {t('Continue without account')}
                  </Button>
                )}
              </div>
            ) : (
              <div className="rit-auth-v8-actions">
                <div className="rit-auth-v8-note">
                  <span>
                    {canGuest
                      ? t("This browser doesn't do passkeys, but you can still use openGym locally on this device.").replace(/\bopenGym\b/g, 'Rit')
                      : t("This browser doesn't support passkeys, and this instance requires an account. Try a browser or device with passkey support.")}
                  </span>
                </div>
                {canGuest && (
                  <Button variant="ghost" className="dim" onClick={() => setGuest(true)} style={{ fontSize: 14 }}>
                    {t('Continue without account')}
                  </Button>
                )}
              </div>
            )}
          </div>
          <div className="rit-auth-v8-footer">
            <InstallPwaBanner compact />
            <div style={{ lineHeight: 1.5 }}>
              {t('Passkeys use {0}. No passwords to remember.', bio())}
              <br />
              {t('Each profile keeps its own plan, workouts & body weight.')}
            </div>
          </div>
        </div>
      </div>
    )
  }

  // 5 Approved V8 Screens (when pwOn === true)
  const otpVerifyTarget = resolveOtpTarget(otpChallenge, otpPurpose === 'register' ? regEmail : loginEmail)
  const resetVerifyTarget = resolveOtpTarget(resetChallenge, forgotEmail)

  return (
    <div className="rit-auth-v8-stage">
      <div className="rit-auth-v8-card">
        <div>
          {brandHeader}
          {androidIntentBanner}

          {screen === 'login' && (
            <>
              <div className="rit-auth-v8-intro">
                <h1>Entrar na sua conta</h1>
                <p>Informe seu e-mail e senha para acessar seus treinos</p>
              </div>
              <form onSubmit={handleLoginSubmit} noValidate>
                <div className="rit-auth-v8-fields">
                  <div className="rit-auth-v8-field">
                    <input
                      className="rit-auth-v8-input"
                      type="email"
                      inputMode="email"
                      name="username"
                      autoComplete="username"
                      placeholder="E-mail"
                      maxLength={254}
                      value={loginEmail}
                      onChange={e => setLoginEmail(e.target.value)}
                    />
                  </div>
                  <div className="rit-auth-v8-field">
                    <input
                      className="rit-auth-v8-input with-eye"
                      type={showLoginPw ? 'text' : 'password'}
                      name="password"
                      autoComplete="current-password"
                      placeholder="Senha"
                      value={loginPw}
                      onChange={e => setLoginPw(e.target.value)}
                    />
                    <button
                      type="button"
                      className={'rit-auth-v8-eye' + (showLoginPw ? ' active' : '')}
                      onClick={() => setShowLoginPw(s => !s)}
                      aria-label={showLoginPw ? t('Hide password') : t('Show password')}
                      title={showLoginPw ? t('Hide password') : t('Show password')}
                    >
                      <Icon name={showLoginPw ? 'eyeOff' : 'eye'} size={18} />
                    </button>
                  </div>
                </div>

                <div className="rit-auth-v8-options">
                  <label className="rit-auth-v8-check">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={e => setRememberMe(e.target.checked)}
                    />
                    <span>Manter conectado</span>
                  </label>
                  <button
                    type="button"
                    className="rit-auth-v8-link"
                    onClick={() => switchScreen('forgot')}
                  >
                    Esqueceu a senha?
                  </button>
                </div>

                {errorBanner}

                <div className="rit-auth-v8-actions">
                  <button type="submit" className="rit-auth-v8-primary" disabled={busy}>
                    {busy ? t('Connecting…') : 'Entrar'}
                  </button>
                  <div className="rit-auth-v8-divider">Ou</div>
                  {webauthnOK() && (
                    <button
                      type="button"
                      className="rit-auth-v8-provider"
                      onClick={signIn}
                      disabled={signingIn || busy}
                    >
                      <Icon name="fingerprint" size={18} />
                      <span>Entrar com chave de acesso</span>
                    </button>
                  )}
                  {portalProviderButton}
                </div>
              </form>
            </>
          )}

          {screen === 'register' && (
            <>
              <div className="rit-auth-v8-intro">
                <h1>{initialInvite ? 'Ative sua conta com convite' : 'Criar conta com convite'}</h1>
                <p>Confirme o código da sua academia ou personal para começar.</p>
              </div>
              {inviteIssueBanner}
              <form onSubmit={handleRegisterSubmit} noValidate>
                <div className="rit-auth-v8-fields">
                  <div className="rit-auth-v8-field">
                    <input
                      className="rit-auth-v8-input invite-code"
                      type="text"
                      name="invite-code"
                      placeholder="Código de convite"
                      maxLength={40}
                      value={regCode}
                      onChange={e => setRegCode(e.target.value.toUpperCase())}
                    />
                  </div>
                  <div className="rit-auth-v8-field">
                    <input
                      className="rit-auth-v8-input"
                      type="text"
                      name="full-name"
                      autoComplete="name"
                      placeholder="Nome completo"
                      maxLength={60}
                      value={regName}
                      onChange={e => setRegName(e.target.value)}
                    />
                  </div>
                  <div className="rit-auth-v8-field">
                    <input
                      className="rit-auth-v8-input"
                      type="email"
                      inputMode="email"
                      name="email"
                      autoComplete="email"
                      placeholder="E-mail"
                      maxLength={254}
                      value={regEmail}
                      onChange={e => setRegEmail(e.target.value)}
                    />
                  </div>
                  <div className="rit-auth-v8-field">
                    <input
                      className="rit-auth-v8-input"
                      type="tel"
                      inputMode="tel"
                      name="phone"
                      autoComplete="tel"
                      placeholder="WhatsApp com DDD"
                      maxLength={20}
                      value={regPhone}
                      onChange={e => setRegPhone(formatPhoneInput(e.target.value))}
                    />
                  </div>
                  <div className="rit-auth-v8-field">
                    <input
                      className="rit-auth-v8-input with-eye"
                      type={showRegPw ? 'text' : 'password'}
                      name="new-password"
                      autoComplete="new-password"
                      placeholder="Crie uma senha (mín. 10 caracteres)"
                      value={regPw}
                      onChange={e => setRegPw(e.target.value)}
                    />
                    <button
                      type="button"
                      className={'rit-auth-v8-eye' + (showRegPw ? ' active' : '')}
                      onClick={() => setShowRegPw(s => !s)}
                      aria-label={showRegPw ? t('Hide password') : t('Show password')}
                      title={showRegPw ? t('Hide password') : t('Show password')}
                    >
                      <Icon name={showRegPw ? 'eyeOff' : 'eye'} size={18} />
                    </button>
                  </div>
                </div>

                <div className="rit-auth-v8-options">
                  <label className="rit-auth-v8-check">
                    <input
                      type="checkbox"
                      name="terms-accepted"
                      checked={regTerms}
                      onChange={e => setRegTerms(e.target.checked)}
                    />
                    <span>
                      Li e concordo com os{' '}
                      <a href={`${RIT_PORTAL_URL}/termos`} target="_blank" rel="noopener noreferrer" className="rit-auth-v8-link">
                        Termos de Uso
                      </a>{' '}
                      e a{' '}
                      <a href={`${RIT_PORTAL_URL}/privacidade`} target="_blank" rel="noopener noreferrer" className="rit-auth-v8-link">
                        Política de Privacidade (LGPD)
                      </a>
                      , autorizando o tratamento dos meus dados de treino, peso e avaliações físicas.
                    </span>
                  </label>
                </div>

                {errorBanner}

                <div className="rit-auth-v8-actions">
                  <button type="submit" className="rit-auth-v8-primary" disabled={busy}>
                    {busy ? 'Enviando código…' : 'Criar conta e receber código'}
                  </button>
                  <div className="rit-auth-v8-divider">Ou</div>
                  {portalProviderButton}
                </div>
              </form>
            </>
          )}

          {screen === 'forgot' && (
            <>
              <div className="rit-auth-v8-intro">
                <h1>Recuperar senha</h1>
                <p>Informe seu e-mail cadastrado para receber o código de redefinição.</p>
              </div>
              <form onSubmit={e => handleForgotSubmit(e, 'auto')} noValidate>
                <div className="rit-auth-v8-fields">
                  <div className="rit-auth-v8-field">
                    <input
                      className="rit-auth-v8-input"
                      type="email"
                      inputMode="email"
                      name="forgot-email"
                      autoComplete="email"
                      placeholder="E-mail cadastrado"
                      maxLength={254}
                      value={forgotEmail}
                      onChange={e => setForgotEmail(e.target.value)}
                    />
                  </div>
                </div>
                <div className="rit-auth-v8-note">
                  <Icon name="info" size={18} />
                  <span>
                    Enviamos um código de 6 dígitos válido por <strong>10 minutos</strong> para você criar uma nova senha com segurança.
                  </span>
                </div>
                {errorBanner}
                <div className="rit-auth-v8-actions">
                  <button type="submit" className="rit-auth-v8-primary" disabled={busy}>
                    {busy ? 'Enviando código…' : 'Enviar código de verificação'}
                  </button>
                  <div className="rit-auth-v8-divider">Ou</div>
                  <button
                    type="button"
                    className="rit-auth-v8-provider"
                    disabled={busy}
                    onClick={() => handleForgotSubmit(null, 'whatsapp')}
                  >
                    <Icon name="chat" size={18} />
                    <span>Receber código pelo WhatsApp</span>
                  </button>
                  {portalProviderButton}
                </div>
              </form>
            </>
          )}

          {screen === 'otp-verify' && otpChallenge && (
            <>
              <div className="rit-auth-v8-intro">
                <h1>Digite o código de verificação</h1>
                <p>
                  Enviamos um código de 6 dígitos para{' '}
                  <span className="rit-otp-v8-pill">{otpVerifyTarget.target}</span>. Válido por 10 minutos.
                </p>
              </div>
              <form onSubmit={handleVerifyOtpSubmit} noValidate>
                <OtpCodeInput
                  value={otpCode}
                  onChange={setOtpCode}
                  disabled={busy}
                  autoFocus
                />
                <div className="rit-otp-v8-resend">
                  <span>
                    {otpVerifyTarget.activeChannel === 'whatsapp'
                      ? 'Não recebeu no WhatsApp?'
                      : 'Não recebeu o e-mail?'}
                  </span>
                  <button
                    type="button"
                    className="rit-auth-v8-link"
                    disabled={busy || Boolean(resendingChannel) || resendSeconds > 0}
                    onClick={() => handleResendOtp(otpVerifyTarget.activeChannel === 'whatsapp' ? 'whatsapp' : 'email', otpPurpose)}
                  >
                    {resendingChannel
                      ? 'Reenviando…'
                      : resendSeconds > 0
                        ? `Reenviar código (${resendSeconds}s)`
                        : 'Reenviar código'}
                  </button>
                </div>
                {errorBanner}
                <div className="rit-auth-v8-actions">
                  <button type="submit" className="rit-auth-v8-primary" disabled={busy}>
                    {busy
                      ? t('Connecting…')
                      : otpPurpose === 'register'
                        ? 'Confirmar código e criar conta'
                        : 'Confirmar código e entrar'}
                  </button>
                  <div className="rit-auth-v8-divider">Ou</div>
                  {otpVerifyTarget.activeChannel !== 'whatsapp' && (otpChallenge.hasPhone || otpPurpose === 'register') ? (
                    <button
                      type="button"
                      className="rit-auth-v8-provider"
                      disabled={busy || Boolean(resendingChannel)}
                      onClick={() => handleResendOtp('whatsapp', otpPurpose)}
                    >
                      <Icon name="chat" size={18} />
                      <span>{resendingChannel === 'whatsapp' ? 'Enviando pelo WhatsApp…' : 'Receber código pelo WhatsApp'}</span>
                    </button>
                  ) : otpVerifyTarget.activeChannel === 'whatsapp' ? (
                    <button
                      type="button"
                      className="rit-auth-v8-provider"
                      disabled={busy || Boolean(resendingChannel)}
                      onClick={() => handleResendOtp('email', otpPurpose)}
                    >
                      <Icon name="envelope" size={18} />
                      <span>{resendingChannel === 'email' ? 'Enviando por e-mail…' : 'Receber código por e-mail'}</span>
                    </button>
                  ) : null}
                  {portalProviderButton}
                </div>
              </form>
            </>
          )}

          {screen === 'otp-reset' && resetChallenge && (
            <>
              <div className="rit-auth-v8-intro">
                <h1>Defina sua nova senha</h1>
                <p>
                  Informe o código enviado para{' '}
                  <span className="rit-otp-v8-pill">{resetVerifyTarget.target}</span> (válido por 10 min) e escolha uma nova senha.
                </p>
              </div>
              <form onSubmit={handleResetSubmit} noValidate>
                <OtpCodeInput
                  idPrefix="rit-reset-otp"
                  name="reset-code"
                  value={resetOtpCode}
                  onChange={setResetOtpCode}
                  disabled={busy}
                  autoFocus
                />
                <div className="rit-auth-v8-fields">
                  <div className="rit-auth-v8-field">
                    <input
                      className="rit-auth-v8-input with-eye"
                      type={showResetPw ? 'text' : 'password'}
                      name="new-password"
                      autoComplete="new-password"
                      placeholder="Nova senha (mín. 10 caracteres)"
                      value={resetPw}
                      onChange={e => setResetPw(e.target.value)}
                    />
                    <button
                      type="button"
                      className={'rit-auth-v8-eye' + (showResetPw ? ' active' : '')}
                      onClick={() => setShowResetPw(s => !s)}
                      aria-label={showResetPw ? t('Hide password') : t('Show password')}
                      title={showResetPw ? t('Hide password') : t('Show password')}
                    >
                      <Icon name={showResetPw ? 'eyeOff' : 'eye'} size={18} />
                    </button>
                  </div>
                  <div className="rit-auth-v8-field">
                    <input
                      className="rit-auth-v8-input"
                      type={showResetPw ? 'text' : 'password'}
                      name="new-password-again"
                      autoComplete="new-password"
                      placeholder="Confirmar nova senha"
                      value={resetPwAgain}
                      onChange={e => setResetPwAgain(e.target.value)}
                    />
                  </div>
                </div>
                {errorBanner}
                <div className="rit-auth-v8-actions">
                  <button type="submit" className="rit-auth-v8-primary" disabled={busy}>
                    {busy ? t('Connecting…') : 'Salvar nova senha e entrar'}
                  </button>
                  <div className="rit-auth-v8-divider">Ou</div>
                  {resetChallenge.hasPhone ? (
                    <button
                      type="button"
                      className="rit-auth-v8-provider"
                      disabled={busy || Boolean(resendingChannel)}
                      onClick={() => handleResendOtp('whatsapp', 'reset')}
                    >
                      <Icon name="chat" size={18} />
                      <span>{resendingChannel === 'whatsapp' ? 'Enviando pelo WhatsApp…' : 'Receber código pelo WhatsApp'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="rit-auth-v8-provider"
                      disabled={busy || Boolean(resendingChannel) || resendSeconds > 0}
                      onClick={() => handleResendOtp('email', 'reset')}
                    >
                      <Icon name="envelope" size={18} />
                      <span>
                        {resendingChannel === 'email'
                          ? 'Enviando…'
                          : resendSeconds > 0
                            ? `Reenviar código (${resendSeconds}s)`
                            : 'Reenviar código por e-mail'}
                      </span>
                    </button>
                  )}
                </div>
              </form>
            </>
          )}
        </div>

        <div className="rit-auth-v8-footer">
          {screen === 'login' && (
            <>
              <div>
                Primeiro acesso?{' '}
                <button
                  type="button"
                  className="rit-auth-v8-link"
                  onClick={() => switchScreen('register')}
                >
                  Criar conta com convite
                </button>
              </div>
              <InstallPwaBanner compact />
              <button
                type="button"
                className="rit-auth-v8-link"
                aria-expanded={moreAccessOpen}
                onClick={() => setMoreAccessOpen(v => !v)}
              >
                {moreAccessOpen ? 'Ocultar outras opções de acesso' : 'Outras opções de acesso'}
              </button>
              {moreAccessOpen && (
                <div className="rit-auth-v8-more">
                  {webauthnOK() && (
                    <button
                      type="button"
                      className="rit-auth-v8-link"
                      onClick={openDeviceLinkRedeem}
                    >
                      Usar código de outro dispositivo
                    </button>
                  )}
                  <button
                    type="button"
                    className="rit-auth-v8-link"
                    onClick={openLostAccess}
                  >
                    {t('Lost access?')}
                  </button>
                  {canGuest && (
                    <button
                      type="button"
                      className="rit-auth-v8-link"
                      onClick={() => setGuest(true)}
                    >
                      {t('Continue without account')}
                    </button>
                  )}
                </div>
              )}
              {branding.isCustomTenant && branding.contactPhone && (
                <a
                  href={buildWhatsappSupportUrl(branding.contactPhone, 'Olá! Preciso de ajuda para acessar o Rit.')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rit-auth-v8-link"
                >
                  Dúvidas no acesso? Falar no WhatsApp
                </a>
              )}
            </>
          )}

          {screen === 'register' && (
            <div>
              Já tem uma conta?{' '}
              <button
                type="button"
                className="rit-auth-v8-link"
                onClick={() => switchScreen('login')}
              >
                Fazer login
              </button>
            </div>
          )}

          {(screen === 'forgot' || screen === 'otp-reset') && (
            <div>
              Lembrou sua senha?{' '}
              <button
                type="button"
                className="rit-auth-v8-link"
                onClick={() => switchScreen('login')}
              >
                Voltar para o login
              </button>
            </div>
          )}

          {screen === 'otp-verify' && (
            <div>
              E-mail incorreto?{' '}
              <button
                type="button"
                className="rit-auth-v8-link"
                onClick={() => switchScreen(otpPurpose === 'register' ? 'register' : 'login')}
              >
                Voltar e corrigir
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
