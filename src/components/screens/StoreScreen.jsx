import React, { useEffect, useMemo, useState } from 'react'
import { userAPI } from '../../services/api'
import { openTelegramInvoice } from '../../services/telegram'
import { getScopedStorageKey } from '../../utils/persistence'
import {
  buildTelegramStarsInvoicePayload,
  registerTelegramInvoice
} from '../../services/telegramAnalytics'
import TonIcon from '../TonIcon'

const CURRENCIES = ['coins', 'stars', 'ton']

const currencyLabel = {
  coins: 'Coins',
  stars: 'Stars',
  ton: 'TON'
}

const currencyIcon = (currency) => {
  if (currency === 'coins') return <span className="material-symbols-outlined text-amber-500 text-[18px]">monetization_on</span>
  if (currency === 'stars') return <span className="material-symbols-outlined text-fuchsia-500 text-[18px]">kid_star</span>
  return <TonIcon className="w-4 h-4 text-emerald-500" />
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const PENDING_TOPUP_STORAGE_KEY = 'storePendingStarsTopupV1'

const readPendingTopup = () => {
  try {
    const raw = localStorage.getItem(getScopedStorageKey(PENDING_TOPUP_STORAGE_KEY))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.payload) return null
    return parsed
  } catch {
    return null
  }
}

const savePendingTopup = (value) => {
  try {
    const storageKey = getScopedStorageKey(PENDING_TOPUP_STORAGE_KEY)
    if (!value) {
      localStorage.removeItem(storageKey)
      return
    }
    localStorage.setItem(storageKey, JSON.stringify(value))
  } catch {
    // ignore storage errors in UI flow
  }
}

const StoreScreen = ({ onBack, onBalancesUpdate }) => {
  const [loading, setLoading] = useState(true)
  const [quotes, setQuotes] = useState([])
  const [exchange, setExchange] = useState(null)
  const [currencyByItem, setCurrencyByItem] = useState({})
  const [buyingItemId, setBuyingItemId] = useState(null)
  const [pendingTopup, setPendingTopup] = useState(() => readPendingTopup())
  const [checkingPending, setCheckingPending] = useState(false)

  const fetchQuotes = async () => {
    setLoading(true)
    try {
      const quoteResponse = await userAPI.getPurchaseQuote()
      const nextQuotes = quoteResponse?.data?.quotes || []
      setQuotes(nextQuotes)
      setExchange(quoteResponse?.data?.exchange || null)

      setCurrencyByItem((prev) => {
        const next = { ...prev }
        nextQuotes.forEach((quote) => {
          if (!next[quote.itemId]) {
            next[quote.itemId] = quote.affordability?.coins
              ? 'coins'
              : quote.affordability?.stars
                ? 'stars'
                : 'ton'
          }
        })
        return next
      })
    } catch (error) {
      console.error('Store quote fetch failed:', error)
      alert(error?.response?.data?.message || 'Failed to load store')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchQuotes()
  }, [])

  const sortedQuotes = useMemo(() => {
    return [...quotes].sort((a, b) => a.title.localeCompare(b.title))
  }, [quotes])

  const pollTopupStatus = async (payload, maxAttempts = 10) => {
    let latest = null
    for (let index = 0; index < maxAttempts; index += 1) {
      const response = await userAPI.getStarsTopupStatus(payload)
      latest = response?.data || null
      if (latest?.topup?.status === 'paid') {
        return latest
      }
      await wait(1500)
    }
    return latest
  }

  const showGrantedAlert = (granted = {}) => {
    if (granted.tickets > 0) {
      alert(`Purchased successfully! +${granted.tickets} ticket(s)`)
    } else if (granted.boostMultiplier) {
      alert(`Boost activated: ${granted.boostMultiplier}x for ${granted.boostDurationMinutes} minutes`)
    } else {
      alert('Purchase successful')
    }
  }

  const applyPurchaseResponse = (response) => {
    const balances = response?.data?.balances
    if (balances && typeof onBalancesUpdate === 'function') {
      onBalancesUpdate(balances)
    }

    showGrantedAlert(response?.data?.granted || {})
  }

  const applyStarsPaymentResult = (topupResult) => {
    if (topupResult?.balances && typeof onBalancesUpdate === 'function') {
      onBalancesUpdate(topupResult.balances)
    }

    if (topupResult?.topup?.purpose === 'purchase') {
      showGrantedAlert(topupResult?.topup?.purchase?.granted || {})
    }
  }

  const updateQuotePricing = (itemId, pricing) => {
    if (!itemId || !pricing) return
    setQuotes((prev) => prev.map((quote) => (
      quote.itemId === itemId
        ? {
            ...quote,
            pricing: {
              ...quote.pricing,
              ...pricing
            }
          }
        : quote
    )))
  }

  const handleCheckPendingTopup = async () => {
    if (!pendingTopup?.payload || checkingPending) return
    setCheckingPending(true)
    try {
      const topupResult = await pollTopupStatus(pendingTopup.payload, 3)
      const status = topupResult?.topup?.status
      if (status === 'paid') {
        applyStarsPaymentResult(topupResult)
        setPendingTopup(null)
        savePendingTopup(null)

        await fetchQuotes()
        return
      }

      if (status === 'failed') {
        setPendingTopup(null)
        savePendingTopup(null)
        alert('Stars payment was received, but the purchase could not be completed. Please contact support.')
      }

      if (status === 'cancelled') {
        setPendingTopup(null)
        savePendingTopup(null)
      }
    } catch (error) {
      const code = error?.response?.status
      if (code === 404) {
        setPendingTopup(null)
        savePendingTopup(null)
      }
    } finally {
      setCheckingPending(false)
    }
  }

  const handleBuyStars = async (quote) => {
    const itemId = quote.itemId
    const selectedCurrency = currencyByItem[itemId] || 'stars'
    if (selectedCurrency !== 'stars') return

    const selectedPrice = Number(quote?.pricing?.stars || 0)

    setBuyingItemId(itemId)
    try {
      const invoiceResponse = await userAPI.createStarsPurchaseInvoice(itemId, selectedPrice, { source: 'store' })

      const invoiceLink = invoiceResponse?.data?.invoiceLink
      const payload = invoiceResponse?.data?.payload
      if (!invoiceLink || !payload) {
        throw new Error('Invalid invoice response')
      }

      const invoiceStars = Number(invoiceResponse?.data?.pricing?.stars || invoiceResponse?.data?.package?.stars || 0)
      if (invoiceStars !== selectedPrice) {
        updateQuotePricing(itemId, invoiceResponse?.data?.pricing)
        alert('Stars price updated. Please try again.')
        return
      }

      const packageInfo = invoiceResponse?.data?.package || {
        id: itemId,
        stars: selectedPrice,
        title: quote.title,
        description: `Buy ${quote.title} in One Move Game`
      }
      const telegramAnalyticsInvoice = buildTelegramStarsInvoicePayload({
        invoiceLink,
        invoicePayload: payload,
        packageInfo
      })
      await registerTelegramInvoice(telegramAnalyticsInvoice)

      const pendingValue = {
        payload,
        packageId: packageInfo.id,
        itemId,
        stars: packageInfo.stars,
        purpose: 'purchase',
        createdAt: Date.now()
      }
      setPendingTopup(pendingValue)
      savePendingTopup(pendingValue)

      const status = await openTelegramInvoice(invoiceLink)
      if (status === 'cancelled') {
        userAPI.cancelStarsPayment(payload).catch(() => {})
        setPendingTopup(null)
        savePendingTopup(null)
        return
      }

      if (status === 'failed') {
        setPendingTopup(null)
        savePendingTopup(null)
        alert('Stars purchase failed. Please try again.')
        return
      }

      const topupResult = await pollTopupStatus(payload)
      const topupStatus = topupResult?.topup?.status
      const paid = topupStatus === 'paid'
      if (topupStatus === 'failed') {
        alert('Stars payment was received, but the purchase could not be completed. Please contact support.')
        return
      }

      if (!paid) {
        alert('Payment is processing. Please retry in a few seconds.')
        return
      }

      applyStarsPaymentResult(topupResult)
      setPendingTopup(null)
      savePendingTopup(null)

      await fetchQuotes()
    } catch (error) {
      if (error?.response?.status === 409) {
        updateQuotePricing(itemId, error.response?.data?.pricing)
        alert('Stars price updated. Please try again.')
        return
      }

      const message = error?.response?.data?.message || error?.message || 'Failed to buy stars'
      alert(message)
    } finally {
      setBuyingItemId(null)
    }
  }

  const handleBuy = async (quote) => {
    const itemId = quote.itemId
    const currency = currencyByItem[itemId] || 'coins'
    setBuyingItemId(itemId)
    try {
      const response = await userAPI.purchaseItem(itemId, currency, { source: 'store' })
      applyPurchaseResponse(response)

      await fetchQuotes()
    } catch (error) {
      const message = error?.response?.data?.message || 'Purchase failed'
      const adAlternative = error?.response?.data?.adAlternativeAvailable
      alert(adAlternative ? `${message}. Watch ad option is available in gameplay flow.` : message)
    } finally {
      setBuyingItemId(null)
    }
  }

  return (
    <div className="relative flex h-full min-h-screen w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark pb-20">
      <div className="sticky top-0 z-20 bg-background-light dark:bg-background-dark border-b border-zinc-200 dark:border-white/10 px-6 py-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
          >
            <span className="material-symbols-outlined">arrow_back</span>
          </button>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">Store</h1>
        </div>
        {exchange && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-2">
            1 TON = {exchange.starsPerTon} stars • 1 star = {exchange.coinsPerStar} coins
          </p>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {pendingTopup?.payload ? (
          <div className="rounded-xl border border-amber-300 dark:border-amber-700/50 bg-amber-50 dark:bg-amber-900/20 p-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Payment pending</p>
                <p className="text-xs text-amber-700 dark:text-amber-200 mt-1">
                  A Stars purchase is pending confirmation. You can resume status checks after refresh.
                </p>
              </div>
              <button
                onClick={handleCheckPendingTopup}
                disabled={checkingPending}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 text-white disabled:opacity-60"
              >
                {checkingPending ? 'Checking...' : 'Check status'}
              </button>
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="text-center py-10 text-zinc-500 dark:text-zinc-400">Loading store...</div>
        ) : sortedQuotes.length === 0 ? (
          <div className="text-center py-10 text-zinc-500 dark:text-zinc-400">No store items yet</div>
        ) : sortedQuotes.map((quote) => {
          const selectedCurrency = currencyByItem[quote.itemId] || 'coins'
          const selectedPrice = quote.pricing?.[selectedCurrency]
          const isTelegramStars = selectedCurrency === 'stars'
          const canAfford = isTelegramStars || Boolean(quote.affordability?.[selectedCurrency])
          const isBuying = buyingItemId === quote.itemId

          return (
            <div
              key={quote.itemId}
              className="border rounded-xl p-4 transition-all bg-white dark:bg-surface-dark border-zinc-200 dark:border-white/10"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-zinc-900 dark:text-white text-sm">{quote.title}</h3>
                <span className="text-[10px] px-2 py-1 rounded-full bg-zinc-100 dark:bg-white/10 text-zinc-600 dark:text-zinc-300">
                  {quote.category}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                {CURRENCIES.map((currency) => (
                  <button
                    key={currency}
                    onClick={() => setCurrencyByItem((prev) => ({ ...prev, [quote.itemId]: currency }))}
                    className={`rounded-lg border px-2 py-2 text-xs text-left ${
                      selectedCurrency === currency
                        ? 'border-primary bg-primary/10'
                        : 'border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      {currencyIcon(currency)}
                      <span className="font-semibold text-zinc-700 dark:text-zinc-200">{currencyLabel[currency]}</span>
                    </div>
                    <div className="mt-1 text-zinc-600 dark:text-zinc-300">{quote.pricing?.[currency]}</div>
                  </button>
                ))}
              </div>

              <div className="mt-3 flex items-center justify-between">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Remaining today: {quote.limits?.remainingToday}
                </p>
                <button
                  onClick={() => (isTelegramStars ? handleBuyStars(quote) : handleBuy(quote))}
                  disabled={isBuying || quote.limits?.remainingToday <= 0 || !canAfford}
                  className={`px-4 py-2 rounded-lg font-semibold text-sm transition-all ${
                    isBuying || quote.limits?.remainingToday <= 0 || !canAfford
                      ? 'bg-zinc-200 dark:bg-white/10 text-zinc-400 dark:text-zinc-500 cursor-not-allowed'
                      : 'bg-primary hover:bg-[#0fd671] text-[#0d1b14]'
                  }`}
                >
                  {isBuying
                    ? 'Processing...'
                    : `Buy ${selectedPrice} ${currencyLabel[selectedCurrency]}`}
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default StoreScreen
