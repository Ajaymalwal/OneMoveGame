let telegramAnalytics = null
let telegramAnalyticsReady = false
let telegramAnalyticsInitPromise = null

const TELEGRAM_ANALYTICS_ENVIRONMENTS = new Set(['STG', 'PROD'])
const TELEGRAM_ANALYTICS_PLACEHOLDERS = new Set([
  'your_telegram_analytics_token_here',
  'your_telegram_analytics_app_name_here',
  'your_bot_username_here'
])

const getEnvValue = (key) => {
  try {
    return import.meta.env?.[key]
  } catch {
    return undefined
  }
}

const isDev = () => {
  try {
    return Boolean(import.meta.env?.DEV)
  } catch {
    return false
  }
}

const normalizeAnalyticsEnv = (value) => {
  const nextValue = String(value || 'PROD').trim().toUpperCase()
  return TELEGRAM_ANALYTICS_ENVIRONMENTS.has(nextValue) ? nextValue : 'PROD'
}

const getTelegramAnalyticsConfig = (overrides = {}) => {
  const rawToken = String(
    overrides.token || getEnvValue('VITE_TELEGRAM_ANALYTICS_TOKEN') || ''
  ).trim()
  const rawAppName = String(
    overrides.appName
      || getEnvValue('VITE_TELEGRAM_ANALYTICS_APP_NAME')
      || getEnvValue('VITE_TELEGRAM_BOT_USERNAME')
      || 'one-move-game'
  ).trim()
  const token = TELEGRAM_ANALYTICS_PLACEHOLDERS.has(rawToken) ? '' : rawToken
  const appName = TELEGRAM_ANALYTICS_PLACEHOLDERS.has(rawAppName) ? '' : rawAppName
  const env = normalizeAnalyticsEnv(
    overrides.env || getEnvValue('VITE_TELEGRAM_ANALYTICS_ENV')
  )

  return { token, appName, env }
}

export const initTelegramAnalytics = (overrides = {}) => {
  if (telegramAnalyticsInitPromise) {
    return telegramAnalyticsInitPromise
  }

  telegramAnalyticsInitPromise = (async () => {
    if (typeof window === 'undefined') {
      return { ok: false, reason: 'not_browser' }
    }

    const config = getTelegramAnalyticsConfig(overrides)
    if (!config.token || !config.appName) {
      if (isDev()) {
        console.warn(
          'Telegram Analytics is not configured. Set VITE_TELEGRAM_ANALYTICS_TOKEN and VITE_TELEGRAM_ANALYTICS_APP_NAME.'
        )
      }
      return { ok: false, reason: 'not_configured' }
    }

    try {
      const module = await import('@telegram-apps/analytics')
      telegramAnalytics = module.default
      await telegramAnalytics.init(config)
      telegramAnalyticsReady = true
      return { ok: true }
    } catch (error) {
      telegramAnalyticsReady = false
      console.error('Telegram Analytics init failed:', error)
      return { ok: false, reason: error?.message || 'init_failed' }
    }
  })()

  return telegramAnalyticsInitPromise
}

export const extractTelegramInvoiceSlug = (invoiceLink) => {
  if (!invoiceLink) return null

  try {
    const url = new URL(invoiceLink)
    const match = url.pathname.match(/^\/(?:\$|invoice\/)([A-Za-z0-9\-_=]+)$/)
    return match?.[1] || null
  } catch {
    return null
  }
}

export const buildTelegramStarsInvoicePayload = ({ invoiceLink, invoicePayload, packageInfo }) => {
  const slug = extractTelegramInvoiceSlug(invoiceLink)
  const title = String(packageInfo?.title || `Stars x${packageInfo?.stars || ''}`).trim()
  const description = String(
    packageInfo?.description || `Top up ${packageInfo?.stars || ''} Telegram Stars`
  ).trim()
  const amount = Number.parseInt(String(packageInfo?.stars || 0), 10)

  if (!slug || !invoicePayload || !title || !description || !Number.isFinite(amount) || amount < 1) {
    return null
  }

  return {
    slug,
    title,
    description,
    payload: invoicePayload,
    currency: 'XTR',
    prices: [
      {
        label: title,
        amount
      }
    ]
  }
}

export const registerTelegramInvoice = async (invoicePayload) => {
  if (!invoicePayload) return false

  try {
    if (telegramAnalyticsInitPromise) {
      await telegramAnalyticsInitPromise
    }

    if (!telegramAnalyticsReady || typeof telegramAnalytics?.registerInvoice !== 'function') {
      return false
    }

    telegramAnalytics.registerInvoice(invoicePayload)
    return true
  } catch (error) {
    console.error('Telegram Analytics invoice registration failed:', error)
    return false
  }
}
