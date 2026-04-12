const waitForTelegramAnalyticsReady = (timeoutMs = 2500) => {
  if (typeof window === 'undefined') return Promise.resolve(false)
  if (window.__telegramAnalyticsReady) return Promise.resolve(true)

  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => {
      window.removeEventListener('telegramAnalyticsReady', handleReady)
      resolve(Boolean(window.__telegramAnalyticsReady))
    }, timeoutMs)

    const handleReady = () => {
      window.clearTimeout(timeout)
      resolve(true)
    }

    window.addEventListener('telegramAnalyticsReady', handleReady, { once: true })
  })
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
    await waitForTelegramAnalyticsReady()

    if (typeof window === 'undefined' || typeof window.telegramAnalytics?.registerInvoice !== 'function') {
      return false
    }

    window.telegramAnalytics.registerInvoice(invoicePayload)
    return true
  } catch (error) {
    console.error('Telegram Analytics invoice registration failed:', error)
    return false
  }
}
