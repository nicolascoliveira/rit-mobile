// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { isFullSurfaceEnabled as isFrontendFullSurface } from './mvp-flags.js'
import { isFullSurfaceEnabled as isPortalFullSurface } from '../../../portal/src/lib/mvp-flags.js'
import { initConsentAnalytics, readConsentAnalyticsConfig } from '../../../portal/src/lib/consent-analytics.js'

afterEach(() => {
  delete process.env.VITE_FULL_SURFACE
  delete process.env.VITE_GA4_ID
  delete process.env.VITE_META_PIXEL_ID
  delete process.env.VITE_COOKIEBOT_ID
})

describe('MVP feature flags (frontend & portal)', () => {
  it('returns false by default and true only when VITE_FULL_SURFACE === "1"', () => {
    expect(isFrontendFullSurface()).toBe(false)
    expect(isPortalFullSurface()).toBe(false)

    expect(isFrontendFullSurface({ VITE_FULL_SURFACE: '0' })).toBe(false)
    expect(isPortalFullSurface({ VITE_FULL_SURFACE: '0' })).toBe(false)

    expect(isFrontendFullSurface({ VITE_FULL_SURFACE: '1' })).toBe(true)
    expect(isPortalFullSurface({ VITE_FULL_SURFACE: '1' })).toBe(true)
  })
})

describe('Portal consent-analytics (Google Consent Mode v2 + Cookiebot)', () => {
  it('performs total no-op when VITE_GA4_ID, VITE_META_PIXEL_ID and VITE_COOKIEBOT_ID are empty', () => {
    const appended = []
    const fakeDoc = { createElement: () => ({ setAttribute() {} }), head: { appendChild: el => appended.push(el) } }
    const fakeWin = {}

    const cfg = readConsentAnalyticsConfig({ VITE_GA4_ID: '', VITE_META_PIXEL_ID: '', VITE_COOKIEBOT_ID: '' })
    expect(cfg).toEqual({ ga4Id: '', metaPixelId: '', cookiebotId: '' })

    const res = initConsentAnalytics({
      env: { VITE_GA4_ID: '', VITE_META_PIXEL_ID: '', VITE_COOKIEBOT_ID: '' },
      win: fakeWin,
      doc: fakeDoc
    })
    expect(res).toEqual({ initialized: false, reason: 'unconfigured' })
    expect(appended).toHaveLength(0)
    expect(fakeWin.dataLayer).toBeUndefined()
    expect(fakeWin.gtag).toBeUndefined()
    expect(fakeWin.fbq).toBeUndefined()
  })

  it('defaults Consent Mode v2 to denied, loads Cookiebot, and only loads GA4/Meta Pixel after consent is granted', () => {
    const appended = []
    const listeners = {}
    const fakeDoc = {
      createElement: () => {
        const el = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v } }
        return el
      },
      head: { appendChild: el => appended.push(el) }
    }
    const fakeWin = {
      addEventListener(ev, fn) { listeners[ev] = fn }
    }

    const res = initConsentAnalytics({
      env: { VITE_GA4_ID: 'G-TEST123', VITE_META_PIXEL_ID: 'PX999', VITE_COOKIEBOT_ID: 'CB-ABC' },
      win: fakeWin,
      doc: fakeDoc
    })
    expect(res.initialized).toBe(true)
    // Only Cookiebot script is injected before consent
    expect(appended).toHaveLength(1)
    expect(appended[0].attrs.src).toContain('consent.cookiebot.com/uc.js')
    expect(appended[0].attrs['data-cbid']).toBe('CB-ABC')

    // Consent default must be denied for all 4 Consent Mode v2 signals
    const consentDefaultCall = [...fakeWin.dataLayer[0]]
    expect(consentDefaultCall[0]).toBe('consent')
    expect(consentDefaultCall[1]).toBe('default')
    expect(consentDefaultCall[2]).toMatchObject({
      ad_storage: 'denied',
      analytics_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    })
    expect(fakeWin.fbq).toBeUndefined()

    // Grant statistics + marketing via CookiebotOnAccept
    fakeWin.Cookiebot = { consent: { statistics: true, marketing: true } }
    listeners.CookiebotOnAccept()
    expect(appended).toHaveLength(3)
    expect(appended[1].attrs.src).toContain('googletagmanager.com/gtag/js?id=G-TEST123')
    expect(appended[2].attrs.src).toContain('connect.facebook.net/en_US/fbevents.js')
  })
})
